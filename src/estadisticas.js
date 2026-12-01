import { base } from "./db.js";
import { config } from "./config.js";
import { slug } from "./util.js";

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|preview|headless|lighthouse|curl|wget|python|axios|monitor/i;

export const esBot = (c) => BOTS.test(c.req.header("user-agent") || "");

export function hoy() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
}

/* Servidores de nube y centros de datos: desde ahí no navega la gente, sino robots */
const NUBE = /amazon|aws|google|microsoft|azure|digitalocean|ovh|hetzner|linode|akamai|vultr|choopa|oracle|alibaba|tencent|huawei cloud|contabo|leaseweb|m247|datacamp|cloudflare|fastly|scaleway|ionos|hostinger|godaddy|hosting|datacenter|data center|server|colocation|vps/i;
const desdeNube = (c) => NUBE.test(c.req.raw.cf?.asOrganization || "");

function origen(c, ref) {
  let host = "";
  try { host = new URL(ref).hostname.replace(/^www\./, ""); } catch { return "Directo"; }
  if (!host || host === new URL(c.req.url).hostname.replace(/^www\./, "")) return "Directo";
  if (/facebook\.com$|fb\.com$|fb\.me$/.test(host)) return "Facebook";
  if (/google\./.test(host)) return "Google";
  if (/t\.me$|telegram/.test(host)) return "Telegram";
  if (/tiktok/.test(host)) return "TikTok";
  if (/whatsapp/.test(host)) return "WhatsApp";
  if (/instagram/.test(host)) return "Instagram";
  if (/bing\.|duckduckgo|yahoo/.test(host)) return "Otros buscadores";
  return host;
}

async function huella(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Qué página se visitó: solo cuenta rutas reales de la web (y noticias publicadas) */
async function paginaValida(b, ruta) {
  ruta = String(ruta || "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (ruta.length > 200) return null;
  if (["/", "/en-vivo", "/buscar"].includes(ruta)) return { ruta, noticiaId: null };
  const [, tipo, valor, sobra] = ruta.split("/");
  if (sobra !== undefined || !valor) return null;
  if (tipo === "canton" && config.cantones.some((x) => slug(x) === valor)) return { ruta, noticiaId: null };
  if (tipo === "seccion" && config.secciones.some((x) => slug(x) === valor)) return { ruta, noticiaId: null };
  if (tipo === "noticia") {
    const n = await b.uno("SELECT id FROM noticias WHERE slug = ? AND estado = 'publicada' AND publicada_en <= strftime('%Y-%m-%dT%H:%M:%fZ','now')", valor);
    if (n) return { ruta, noticiaId: n.id };
  }
  return null;
}

/**
 * Registra una visita avisada por el navegador cuando la página ya se abrió.
 * Los robots casi nunca ejecutan JavaScript, así que no llegan a contarse.
 * No guarda la IP, solo una huella diaria anónima.
 */
export async function registrarVisita(c, datos) {
  if (c.get("usuario") || esBot(c) || desdeNube(c)) return;
  const b = base(c.env);
  const pagina = await paginaValida(b, datos.ruta);
  if (!pagina) return;
  const dia = hoy();
  const ua = c.req.header("user-agent") || "";
  const visitante = await huella(`${c.env.SECRETO}|${dia}|${c.req.header("cf-connecting-ip") || ""}|${ua}`);
  const dispositivo = /mobi|android|iphone/i.test(ua) ? "Celular" : /ipad|tablet/i.test(ua) ? "Tablet" : "Computadora";
  const sentencias = [["INSERT INTO visitas (dia, ruta, noticia_id, visitante, dispositivo, origen) VALUES (?, ?, ?, ?, ?, ?)",
    dia, pagina.ruta, pagina.noticiaId, visitante, dispositivo, origen(c, String(datos.ref || "").slice(0, 500))]];
  if (pagina.noticiaId) sentencias.push(["UPDATE noticias SET vistas = vistas + 1 WHERE id = ?", pagina.noticiaId]);
  await b.lote(sentencias);
}

export async function registrarEventoAnuncio(c, anuncioId, tipo) {
  if (c.get("usuario") || esBot(c) || desdeNube(c)) return;
  if (!["vista", "clic"].includes(tipo) || !Number.isInteger(anuncioId)) return;
  await base(c.env).correr("INSERT INTO eventos_anuncio (dia, anuncio_id, tipo) VALUES (?, ?, ?)", hoy(), anuncioId, tipo);
}

const restarDias = (dia, n) => new Date(Date.parse(dia) - n * 864e5).toISOString().slice(0, 10);
const entreDias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
/* Fecha de publicación en hora de Ecuador (las visitas se guardan con el día de Ecuador) */
const DIA_PUB = "date(n.publicada_en, '-5 hours')";
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesAnterior = (m) => {
  const [a, mm] = m.split("-").map(Number);
  return mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`;
};

/** Periodo pedido: ?mes=AAAA-MM o ?dias=N, con el periodo anterior de igual largo para comparar */
function periodo({ dias, mes } = {}) {
  const fin0 = hoy();
  if (MES_RE.test(mes || "") && `${mes}-01` <= fin0) {
    const inicio = `${mes}-01`;
    const [a, m] = mes.split("-").map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    const fin = ultimo < fin0 ? ultimo : fin0;
    return { mes, inicio, fin, dias: entreDias(inicio, fin), inicioPrevio: `${mesAnterior(mes)}-01`, finPrevio: restarDias(inicio, 1) };
  }
  dias = Math.min(Math.max(Number(dias) || 30, 1), 365);
  const inicio = restarDias(fin0, dias - 1);
  return { inicio, fin: fin0, dias, inicioPrevio: restarDias(inicio, dias), finPrevio: restarDias(inicio, 1) };
}

/** Días seguidos entre inicio y fin, rellenando con ceros los días sin visitas */
function serieDias(filas, inicio, fin) {
  const mapa = Object.fromEntries(filas.map((d) => [d.dia, d]));
  const serie = [];
  for (let d = inicio; d <= fin; d = restarDias(d, -1)) serie.push({ dia: d, visitas: mapa[d]?.visitas || 0, visitantes: mapa[d]?.visitantes || 0 });
  return serie;
}


/* Visitas por página: tipo de página y nombre legible de cada ruta */
const TIPO_RUTA = `CASE WHEN ruta = '/' THEN 'Portada' WHEN ruta LIKE '/noticia/%' THEN 'Noticias' WHEN ruta LIKE '/canton/%' THEN 'Cantones'
  WHEN ruta LIKE '/seccion/%' THEN 'Secciones' WHEN ruta = '/en-vivo' THEN 'En vivo' WHEN ruta = '/buscar' THEN 'Búsqueda' ELSE 'Otras' END`;
const FIJAS = { "/": "Portada", "/en-vivo": "En vivo", "/buscar": "Búsqueda" };
function nombrePagina(ruta) {
  if (FIJAS[ruta]) return { nombre: FIJAS[ruta], tipo: FIJAS[ruta] };
  const [, tipo, valor] = ruta.split("/");
  if (tipo === "canton") {
    const ct = config.cantones.find((x) => slug(x) === valor);
    return { nombre: ct === "Provincia" ? "Toda la provincia" : ct || valor, tipo: "Cantón" };
  }
  if (tipo === "seccion") return { nombre: config.secciones.find((x) => slug(x) === valor) || valor, tipo: "Sección" };
  return { nombre: ruta, tipo: "Otra" };
}
async function visitasPorPagina(b, inicio, fin) {
  const filtro = inicio ? "WHERE dia BETWEEN ? AND ?" : "";
  const p = inicio ? [inicio, fin] : [];
  const [tipos, paginas] = await Promise.all([
    b.todos(`SELECT ${TIPO_RUTA} AS nombre, COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes FROM visitas ${filtro}
      GROUP BY nombre ORDER BY visitas DESC`, ...p),
    b.todos(`SELECT ruta, COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes FROM visitas
      ${filtro ? filtro + " AND" : "WHERE"} ruta NOT LIKE '/noticia/%' GROUP BY ruta ORDER BY visitas DESC LIMIT 40`, ...p),
  ]);
  return { tipos, paginas: paginas.map((x) => ({ ...x, ...nombrePagina(x.ruta) })) };
}

export async function resumen(env, consulta = {}) {
  const b = base(env);
  const { inicio, fin, dias, mes, inicioPrevio, finPrevio } = periodo(consulta);
  const totales = "SELECT COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes FROM visitas WHERE dia BETWEEN ? AND ?";

  const [actual, previo, porDia, topNoticias, origenes, dispositivos, anuncios, publicadas, cantones, porPagina] = await Promise.all([
    b.uno(totales, inicio, fin),
    b.uno(totales, inicioPrevio, finPrevio),
    b.todos("SELECT dia, COUNT(*) AS visitas, COUNT(DISTINCT visitante) AS visitantes FROM visitas WHERE dia BETWEEN ? AND ? GROUP BY dia", inicio, fin),
    b.todos(`SELECT n.id, n.titulo, n.slug, n.canton, COUNT(v.id) AS visitas FROM visitas v JOIN noticias n ON n.id = v.noticia_id
      WHERE v.dia BETWEEN ? AND ? GROUP BY n.id ORDER BY visitas DESC LIMIT 10`, inicio, fin),
    b.todos("SELECT origen AS nombre, COUNT(*) AS visitas FROM visitas WHERE dia BETWEEN ? AND ? GROUP BY origen ORDER BY visitas DESC LIMIT 8", inicio, fin),
    b.todos("SELECT dispositivo AS nombre, COUNT(*) AS visitas FROM visitas WHERE dia BETWEEN ? AND ? GROUP BY dispositivo ORDER BY visitas DESC", inicio, fin),
    b.todos(`SELECT a.id, a.nombre, a.espacio, a.tipo, a.activo, SUM(e.tipo = 'vista') AS vistas, SUM(e.tipo = 'clic') AS clics
      FROM anuncios a LEFT JOIN eventos_anuncio e ON e.anuncio_id = a.id AND e.dia BETWEEN ? AND ? GROUP BY a.id ORDER BY vistas DESC`, inicio, fin),
    b.uno(`SELECT COUNT(*) AS n FROM noticias n WHERE n.estado = 'publicada' AND ${DIA_PUB} BETWEEN ? AND ?`, inicio, fin),
    b.todos(`SELECT n.canton AS nombre, COUNT(*) AS visitas FROM visitas v JOIN noticias n ON n.id = v.noticia_id
      WHERE v.dia BETWEEN ? AND ? GROUP BY n.canton ORDER BY visitas DESC`, inicio, fin),
    visitasPorPagina(b, inicio, fin),
  ]);

  return {
    dias, mes: mes || null, inicio, fin, actual, previo, serie: serieDias(porDia, inicio, fin), topNoticias, origenes, dispositivos, cantones, porPagina,
    anuncios: anuncios.map((a) => ({ ...a, vistas: a.vistas || 0, clics: a.clics || 0 })),
    publicadas: publicadas.n,
  };
}

/** Todo el histórico: totales, mes por mes, récords y lo más leído de siempre */
export async function historico(env) {
  const b = base(env);
  const [totales, noticias, meses, publicadasMes, anunciosMes, mejorDia, top, cantones, secciones, origenes, porPagina] = await Promise.all([
    b.uno("SELECT COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes, COUNT(DISTINCT dia) AS dias, MIN(dia) AS desde FROM visitas"),
    b.uno("SELECT COUNT(*) AS publicadas, COALESCE(SUM(vistas), 0) AS lecturas FROM noticias WHERE estado = 'publicada'"),
    b.todos(`SELECT substr(dia, 1, 7) AS mes, COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes,
      SUM(noticia_id IS NOT NULL) AS lecturas, COUNT(DISTINCT dia) AS dias FROM visitas GROUP BY mes ORDER BY mes DESC LIMIT 36`),
    b.todos(`SELECT substr(${DIA_PUB}, 1, 7) AS mes, COUNT(*) AS n FROM noticias n WHERE n.estado = 'publicada' GROUP BY mes`),
    b.todos("SELECT substr(dia, 1, 7) AS mes, SUM(tipo = 'vista') AS vistas, SUM(tipo = 'clic') AS clics FROM eventos_anuncio GROUP BY mes"),
    b.uno("SELECT dia, COUNT(*) AS visitas FROM visitas GROUP BY dia ORDER BY visitas DESC LIMIT 1"),
    b.todos(`SELECT n.id, n.titulo, n.slug, n.canton, n.publicada_en, n.vistas AS visitas FROM noticias n
      WHERE n.estado = 'publicada' AND n.vistas > 0 ORDER BY n.vistas DESC LIMIT 10`),
    b.todos("SELECT canton AS nombre, SUM(vistas) AS visitas, COUNT(*) AS noticias FROM noticias WHERE estado = 'publicada' GROUP BY canton ORDER BY visitas DESC"),
    b.todos("SELECT seccion AS nombre, SUM(vistas) AS visitas, COUNT(*) AS noticias FROM noticias WHERE estado = 'publicada' GROUP BY seccion ORDER BY visitas DESC"),
    b.todos("SELECT origen AS nombre, COUNT(*) AS visitas FROM visitas GROUP BY origen ORDER BY visitas DESC LIMIT 8"),
    visitasPorPagina(b),
  ]);
  const pub = Object.fromEntries(publicadasMes.map((m) => [m.mes, m.n]));
  const ads = Object.fromEntries(anunciosMes.map((m) => [m.mes, m]));
  const porMes = Object.fromEntries(meses.map((m) => [m.mes, m]));
  /* Meses seguidos, del actual hacia atrás, hasta el primero con datos (máximo 36) */
  const actual = hoy().slice(0, 7);
  const primero = [totales.desde && totales.desde.slice(0, 7), ...Object.keys(pub).filter((m) => m && m <= actual)].filter(Boolean).sort()[0] || actual;
  const lista = [];
  for (let m = actual; m >= primero && lista.length < 36; m = mesAnterior(m)) {
    const x = porMes[m] || {};
    lista.push({ mes: m, visitas: x.visitas || 0, visitantes: x.visitantes || 0, lecturas: x.lecturas || 0, dias: x.dias || 0,
      publicadas: pub[m] || 0, vistasAnuncios: ads[m]?.vistas || 0, clics: ads[m]?.clics || 0 });
  }
  const clics = anunciosMes.reduce((s, m) => s + (m.clics || 0), 0);
  const vistasAnuncios = anunciosMes.reduce((s, m) => s + (m.vistas || 0), 0);
  return { totales: { ...totales, ...noticias, clics, vistasAnuncios }, meses: lista, mejorDia, top, cantones, secciones, origenes, porPagina };
}

/** Todas las noticias publicadas con sus lecturas en el periodo y de siempre */
export async function rankingNoticias(env, consulta = {}) {
  const b = base(env);
  const { inicio, fin, dias, mes } = periodo(consulta);
  const q = `%${String(consulta.q || "").slice(0, 100).trim()}%`;
  const pagina = Math.max(1, Number(consulta.pagina) || 1);
  const porPagina = 30;
  const ordenes = { periodo: "periodo DESC, n.vistas DESC", total: "n.vistas DESC", recientes: "n.publicada_en DESC" };
  const orden = ordenes[consulta.orden] ? consulta.orden : "periodo";
  const [filas, total] = await Promise.all([
    b.todos(`SELECT n.id, n.titulo, n.slug, n.canton, n.seccion, n.imagen, n.publicada_en, n.vistas AS total,
        COALESCE(p.visitas, 0) AS periodo, COALESCE(p.visitantes, 0) AS visitantes
      FROM noticias n LEFT JOIN (SELECT noticia_id, COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes FROM visitas
        WHERE noticia_id IS NOT NULL AND dia BETWEEN ? AND ? GROUP BY noticia_id) p ON p.noticia_id = n.id
      WHERE n.estado = 'publicada' AND n.titulo LIKE ? ORDER BY ${ordenes[orden]} LIMIT ? OFFSET ?`,
      inicio, fin, q, porPagina, (pagina - 1) * porPagina),
    b.uno("SELECT COUNT(*) AS n FROM noticias WHERE estado = 'publicada' AND titulo LIKE ?", q),
  ]);
  return { inicio, fin, dias, mes: mes || null, orden, noticias: filas, total: total.n, pagina, paginas: Math.max(1, Math.ceil(total.n / porPagina)) };
}

/** Detalle de una noticia: lecturas por día desde que se publicó, de dónde llegaron y cómo le fue frente a las demás */
export async function detalleNoticia(env, id) {
  const b = base(env);
  const n = await b.uno(`SELECT n.id, n.titulo, n.slug, n.canton, n.seccion, n.imagen, n.estado, n.publicada_en, n.vistas, ${DIA_PUB} AS dia_pub,
      u.nombre AS autor FROM noticias n LEFT JOIN usuarios u ON u.id = n.autor_id WHERE n.id = ?`, id);
  if (!n) return null;
  const fin = hoy();
  /* Desde el día de publicación (o el primer día con lecturas), como máximo los últimos 120 días */
  const primera = await b.uno("SELECT MIN(dia) AS dia FROM visitas WHERE noticia_id = ?", id);
  let inicio = [n.dia_pub, primera && primera.dia].filter((d) => d && d <= fin).sort()[0] || fin;
  const recortado = entreDias(inicio, fin) > 120;
  if (recortado) inicio = restarDias(fin, 119);
  const publicada = n.estado === "publicada";
  const [tot, porDia, origenes, dispositivos, primerDia, semana, puesto, promedio, puestoCanton] = await Promise.all([
    b.uno("SELECT COUNT(*) AS visitas, COUNT(DISTINCT visitante || dia) AS visitantes FROM visitas WHERE noticia_id = ?", id),
    b.todos("SELECT dia, COUNT(*) AS visitas, COUNT(DISTINCT visitante) AS visitantes FROM visitas WHERE noticia_id = ? AND dia BETWEEN ? AND ? GROUP BY dia", id, inicio, fin),
    b.todos("SELECT origen AS nombre, COUNT(*) AS visitas FROM visitas WHERE noticia_id = ? GROUP BY origen ORDER BY visitas DESC LIMIT 8", id),
    b.todos("SELECT dispositivo AS nombre, COUNT(*) AS visitas FROM visitas WHERE noticia_id = ? GROUP BY dispositivo ORDER BY visitas DESC", id),
    b.uno("SELECT COUNT(*) AS visitas FROM visitas WHERE noticia_id = ? AND dia = ?", id, n.dia_pub),
    b.uno("SELECT COUNT(*) AS visitas FROM visitas WHERE noticia_id = ? AND dia BETWEEN ? AND ?", id, n.dia_pub, restarDias(n.dia_pub, -6)),
    b.uno("SELECT COUNT(*) + 1 AS n, (SELECT COUNT(*) FROM noticias WHERE estado = 'publicada') AS de FROM noticias WHERE estado = 'publicada' AND vistas > ?", n.vistas),
    b.uno("SELECT AVG(vistas) AS n FROM noticias WHERE estado = 'publicada'"),
    b.uno(`SELECT COUNT(*) + 1 AS n, (SELECT COUNT(*) FROM noticias WHERE estado = 'publicada' AND canton = ?) AS de
      FROM noticias WHERE estado = 'publicada' AND canton = ? AND vistas > ?`, n.canton, n.canton, n.vistas),
  ]);
  return {
    noticia: n, visitas: n.vistas, visitantes: tot.visitantes, registradas: tot.visitas,
    serie: serieDias(porDia, inicio, fin), recortado, origenes, dispositivos,
    primerDia: primerDia.visitas, primeraSemana: semana.visitas,
    puesto: publicada ? puesto : null, puestoCanton: publicada ? puestoCanton : null,
    promedio: Math.round(promedio.n || 0),
  };
}
