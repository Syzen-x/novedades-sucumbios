import { Hono } from "hono";
import { base, ajustes } from "./db.js";
import { config, sitio } from "./config.js";
import { escapar as e, slug, textoAHtml, textoPlano, fechaLarga, idYoutube } from "./util.js";
import { hoy } from "./estadisticas.js";
import { enMedia } from "./archivos.js";

export const paginas = new Hono();

const POR_PAGINA = 12;
const VERSION = 13;
const cantonDeSlug = (s) => config.cantones.find((c) => slug(c) === s);
const seccionDeSlug = (s) => config.secciones.find((c) => slug(c) === s);
const urlNoticia = (n) => `/noticia/${n.slug}`;
const urlSeccion = (s) => `/seccion/${slug(s)}`;
const urlCanton = (c) => `/canton/${slug(c)}`;
const PUBLICADAS = "estado = 'publicada' AND publicada_en <= strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const ZONA = { timeZone: "America/Guayaquil" };
const HORAS_URGENTE = 24;
const esUrgente = (n) => n.urgente && Date.now() - new Date(n.publicada_en) < HORAS_URGENTE * 36e5;

/* ---------------- Iconos y motivos de cada cantón ---------------- */
const ICONOS = {
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  luna: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  inicio: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  mapa: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  vivo: '<circle cx="12" cy="12" r="2.2"/><path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6"/>',
  compartir: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
};
const icono = (n, clase = "icono") => `<svg class="${clase}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONOS[n]}</svg>`;

const MOTIVOS = {
  lago: '<circle cx="32" cy="20" r="8"/><path d="M6 38c6-3 10 3 16 0s10-3 16 0 10 3 16 0 6-1 6 0"/><ellipse cx="32" cy="48" rx="22" ry="5"/><ellipse cx="32" cy="48" rx="11" ry="2"/>',
  palma: '<path d="M30 60c0-14 2-25 6-33"/><path d="M36 27C30 19 20 17 11 21M36 27c3-9 11-14 21-12M36 27c-10-1-18 5-20 14M36 27c9-2 17 3 19 12M36 27c-1-9-7-15-15-17"/>',
  rio: '<path d="M4 18c10-6 18 6 28 0s18-6 28 0"/><path d="M4 32c10-6 18 6 28 0s18-6 28 0"/><path d="M4 46c10-6 18 6 28 0s18-6 28 0"/>',
  volcan: '<path d="M4 56 24 25h16l20 31"/><path d="M24 25c4 3 12 3 16 0"/><path d="M29 19c-3-5 2-8 0-13M35 19c3-4-1-8 2-12"/>',
  canoa: '<path d="M6 34h52c-4 8-12 12-26 12S10 42 6 34z"/><path d="M42 34 28 12"/><path d="M4 56c8-4 14 4 22 0s14-4 22 0 10 2 12 0"/>',
  montana: '<path d="M2 54 22 22l12 18 8-10 20 24z"/><path d="M16 31.5 22 22l6 9"/><path d="M44 18c2-4 8-4 10 0 3 0 4 4 1 5H43c-3-1-2-5 1-5z"/>',
  laguna: '<path d="M32 32V8M32 14l-8 6M32 18l8-6M32 23l-10 6M32 26l10-5"/><path d="M4 34h56"/><path d="M32 37v12M32 44l-6 4M32 41l6 3" opacity=".5"/><path d="M10 42h12M42 42h12M18 52h28"/>',
  hoja: '<path d="M10 54C10 26 28 10 56 8c-2 28-18 46-46 46z"/><path d="M10 54 40 24M22 42h12M28 36V26"/>',
};
const identidad = (ct) => config.identidad[ct] || config.identidad.Provincia;
const cc = (ct) => `--cc:${identidad(ct).color}`;
const motivo = (ct, clase = "motivo") => `<svg class="${clase}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${MOTIVOS[identidad(ct).motivo]}</svg>`;

/* ---------------- Datos que usan todas las páginas ---------------- */
async function comunes(c) {
  const b = base(c.env);
  const dia = hoy();
  const [aj, urgentes, recientes, anuncios, vivo, proxima, masLeidas] = await Promise.all([
    ajustes(c.env),
    b.todos(`SELECT slug, titulo, canton, seccion FROM noticias WHERE ${PUBLICADAS} AND urgente = 1 AND publicada_en >= ? ORDER BY publicada_en DESC LIMIT 8`, new Date(Date.now() - HORAS_URGENTE * 36e5).toISOString()),
    b.todos(`SELECT slug, titulo, canton, seccion FROM noticias WHERE ${PUBLICADAS} ORDER BY publicada_en DESC LIMIT 5`),
    b.todos("SELECT * FROM anuncios WHERE activo = 1 ORDER BY espacio, orden, id"),
    b.uno("SELECT * FROM transmisiones WHERE estado = 'en_vivo' ORDER BY inicio DESC LIMIT 1"),
    b.uno("SELECT * FROM transmisiones WHERE estado = 'programada' AND programada_para > ? ORDER BY programada_para LIMIT 1", new Date().toISOString()),
    b.todos(`SELECT n.slug, n.titulo, n.seccion FROM noticias n JOIN (SELECT noticia_id, COUNT(*) AS c FROM visitas WHERE dia >= ? AND noticia_id IS NOT NULL
      GROUP BY noticia_id) v ON v.noticia_id = n.id WHERE n.estado = 'publicada' ORDER BY v.c DESC LIMIT 5`, new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)),
  ]);
  const espacios = {};
  for (const a of anuncios) {
    if ((a.desde && dia < a.desde) || (a.hasta && dia > a.hasta)) continue;
    (espacios[a.espacio] ||= []).push({ id: a.id, tipo: a.tipo, src: a.src, srcMovil: a.src_movil, poster: a.poster,
      enlace: a.enlace, html: a.html, duracion: a.duracion || 0, texto: a.nombre });
  }
  const s = sitio(c);
  return {
    sitio: s,
    abs: (u) => { u = enMedia(c.env, u); return !u ? "" : /^https?:\/\//.test(u) ? u : s + (u.startsWith("/") ? u : "/" + u); },
    seguidores: aj.seguidores || config.seguidores,
    whatsapp: aj.whatsapp || "",
    cinta: urgentes.length ? urgentes : recientes,
    cintaUrgente: urgentes.length > 0,
    anuncios: { rotacion: 9, contacto: { correo: config.correo, whatsapp: aj.whatsapp || "" }, espacios },
    vivo, proxima, masLeidas,
  };
}

/* ---------------- Reproductor de Facebook o YouTube ---------------- */
function reproductor(enlace, titulo, { auto = false, perezoso = false } = {}) {
  const lazy = perezoso ? ' loading="lazy"' : "";
  const yt = idYoutube(enlace);
  if (yt) {
    return `<iframe${lazy} src="https://www.youtube-nocookie.com/embed/${yt}?rel=0${auto ? "&autoplay=1&mute=1" : ""}" title="${e(titulo)}"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  }
  if (/facebook\.com|fb\.watch/.test(enlace)) {
    return `<iframe${lazy} src="https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(enlace)}&show_text=false&width=1280${auto ? "&autoplay=true&mute=true" : ""}"
      title="${e(titulo)}" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe>`;
  }
  return `<video controls playsinline preload="metadata" src="${e(enlace)}"></video>`;
}
const plataforma = (enlace) => (idYoutube(enlace) ? "Comentar en YouTube" : "Comentar en Facebook");

/* ---------------- Cabecera del documento ---------------- */
function cabeza(d, { titulo, descripcion, canonica, imagen, tipo = "website", jsonld = [], noindex = false, extra = "" }) {
  const t = titulo ? `${titulo} | ${config.nombre}` : `${config.nombre}: noticias de Nueva Loja y toda la provincia`;
  const desc = descripcion || config.descripcion;
  const img = d.abs(imagen || "/assets/compartir.jpg");
  const canon = d.abs(canonica || "/");
  return `<!doctype html>
<html lang="es-EC">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${e(t)}</title>
  <meta name="description" content="${e(desc)}">
  <link rel="canonical" href="${e(canon)}">
  <meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#F8F7F2" id="color-tema">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Novedades">
  <meta property="og:site_name" content="${e(config.nombre)}">
  <meta property="og:locale" content="es_EC">
  <meta property="og:type" content="${tipo}">
  <meta property="og:title" content="${e(titulo || config.nombre)}">
  <meta property="og:description" content="${e(desc)}">
  <meta property="og:url" content="${e(canon)}">
  <meta property="og:image" content="${e(img)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${e(titulo || config.nombre)}">
  <meta name="twitter:description" content="${e(desc)}">
  <meta name="twitter:image" content="${e(img)}">
  ${extra}
  <link rel="icon" href="/assets/icono.png" type="image/png">
  <link rel="apple-touch-icon" href="/assets/icono-512.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="alternate" type="application/rss+xml" title="${e(config.nombre)}" href="/rss.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&family=Newsreader:ital,opsz,wght@0,6..72,400..800;1,6..72,400..600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/estilos.css?v=${VERSION}">
  <script>(function(h){h.classList.add("js");try{var t=localStorage.getItem("tema");if(t==="oscuro"||t==="claro")h.setAttribute("data-tema",t);if(sessionStorage.getItem("intro-vista")||matchMedia("(prefers-reduced-motion: reduce)").matches)h.classList.add("sin-intro")}catch(e){h.classList.add("sin-intro")}})(document.documentElement)</script>
  ${jsonld.map((j) => `<script type="application/ld+json">${jsonSeguro(j)}</script>`).join("\n  ")}
</head>`;
}

const fechaHoy = () => new Date().toLocaleDateString("es-EC", { ...ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric" });
function horaCorta(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  if (d.toLocaleDateString("es-EC", ZONA) === new Date().toLocaleDateString("es-EC", ZONA)) {
    return d.toLocaleTimeString("es-EC", { ...ZONA, hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return d.toLocaleDateString("es-EC", { ...ZONA, day: "numeric", month: "short" }).replace(".", "");
}

/* ---------------- Cabecera visible ---------------- */
const botonVivo = (d) => `<a class="boton-vivo${d.vivo ? " boton-vivo--activo" : ""}" href="/en-vivo"${d.vivo ? ` title="${e(d.vivo.titulo)}"` : ""}>
  <span class="senal" aria-hidden="true"><i></i><i></i><i></i></span><span class="boton-vivo-texto">En vivo</span>${d.vivo ? '<span class="boton-vivo-ahora">Ahora</span>' : ""}</a>`;

const mosaicoCantones = (actual, clase = "cantones-mosaico") => `<div class="${clase}">${config.cantones.map((ct) => `<a class="canton-ficha" style="${cc(ct)}" href="${urlCanton(ct)}"${actual === ct ? ' aria-current="page"' : ""}>
    ${motivo(ct)}<strong>${e(ct)}</strong><small>${e(identidad(ct).lema)}</small></a>`).join("")}</div>`;

function encabezado(d, actual = "") {
  const enlace = (href, texto, clave) => `<a href="${href}"${actual === clave ? ' aria-current="page"' : ""}>${texto}</a>`;
  const cinta = (n, oculto) => `<a href="${urlNoticia(n)}"${oculto ? ' tabindex="-1" aria-hidden="true"' : ""}><span>${e(n.seccion || n.canton)}</span>${e(n.titulo)}</a>`;
  return `<a class="saltar" href="#contenido">Ir al contenido</a>
  <header class="cabecera">
    <div class="envoltura cabecera-fila">
      <a class="logo" href="/" aria-label="${e(config.nombre)}, inicio">
        <span class="marca marca--cabecera" aria-hidden="true"><img class="solo-claro" src="/assets/isotipo.webp" alt="" width="58" height="39"><img class="solo-oscuro" src="/assets/isotipo-oscuro.webp" alt="" width="58" height="39"><span class="marca-brillo"></span></span>
        <span class="logo-texto"><strong><span>Novedades</span> <span>Sucumbíos</span></strong><small>${e(config.voz)}</small></span>
      </a>
      <div class="herramientas">
        <details class="busca">
          <summary aria-label="Buscar noticias">${icono("buscar")}</summary>
          <form class="busca-panel" action="/buscar" role="search"><label class="oculto" for="q">Buscar noticias</label>
            <input id="q" name="q" type="search" placeholder="Buscar noticias, lugares, nombres…" autocomplete="off"><button class="boton boton--verde">Buscar</button></form>
        </details>
        <button class="tema-boton" type="button" data-tema-boton aria-label="Activar modo oscuro">${icono("luna", "icono icono-luna")}${icono("sol", "icono icono-sol")}</button>
        ${botonVivo(d)}
      </div>
    </div>
  </header>
  <nav class="menu" aria-label="Secciones">
    <div class="envoltura menu-fila">
      ${enlace("/", "Portada", "")}
      <details class="menu-cantones${config.cantones.includes(actual) ? " es-actual" : ""}">
        <summary>Cantones</summary>
        <div class="menu-desplegable">${mosaicoCantones(actual)}</div>
      </details>
      ${config.secciones.filter((s) => s !== "Actualidad").map((s) => enlace(urlSeccion(s), e(s), s)).join("")}
      <a class="menu-vivo" href="/en-vivo"${actual === "vivo" ? ' aria-current="page"' : ""}><span class="punto${d.vivo ? "" : " punto--quieto"}" aria-hidden="true"></span>En vivo</a>
    </div>
  </nav>
  ${d.vivo && actual !== "vivo" ? `<a class="barra-vivo" href="/en-vivo"><span class="envoltura barra-vivo-fila"><span class="vivo-sello"><span class="punto" aria-hidden="true"></span>Transmitiendo ahora</span>
    <span class="barra-vivo-titulo">${e(d.vivo.titulo)}</span><span class="barra-vivo-ver">Ver ${icono("flecha")}</span></span></a>` : ""}
  ${d.cinta.length ? `<div class="ultima" role="region" aria-label="${d.cintaUrgente ? "Última hora" : "Lo último"}">
    <span class="ultima-tag${d.cintaUrgente ? "" : " ultima-tag--normal"}"><span class="punto${d.cintaUrgente ? "" : " punto--quieto"}" aria-hidden="true"></span>${d.cintaUrgente ? "Última hora" : "Lo último"}</span>
    <div class="ultima-cinta"><div class="ultima-pista" style="--duracion:${Math.max(30, d.cinta.length * 11)}s">${d.cinta.map((n) => cinta(n)).join("")}${d.cinta.map((n) => cinta(n, true)).join("")}</div></div>
  </div>` : ""}`;
}

const anuncio = (d, espacio, clase = espacio) => !(d.anuncios.espacios[espacio] || []).length ? "" :
  `<div class="espacio-anuncio espacio-anuncio--${clase}"><p class="espacio-etiqueta"><span>Publicidad</span><a href="#anunciate">Anúnciate aquí</a></p><aside class="anuncio anuncio--${clase}" data-espacio="${espacio}" aria-label="Publicidad"></aside></div>`;

/* ---------------- Tarjetas de noticias ---------------- */
const tiempo = (iso) => `<time datetime="${e(iso)}" data-relativo>${e(fechaLarga(iso))}</time>`;

function foto(n, { prioridad = false } = {}) {
  if (n.imagen) return `<img src="${e(n.imagen)}" alt="${e(n.imagen_texto || "")}"${prioridad ? ' fetchpriority="high"' : ' loading="lazy"'}>`;
  // sin foto: la identidad gráfica del cantón ocupa el lugar de la imagen
  return `<span class="foto-vacia">${motivo(n.canton)}<span>${e(n.canton)}</span></span>`;
}

function antetitulo(n) {
  const sec = n.seccion && n.seccion !== "Actualidad" ? `<a class="antetitulo-seccion" href="${urlSeccion(n.seccion)}">${e(n.seccion)}</a>` : "";
  return `<p class="antetitulo">${esUrgente(n) ? '<span class="sello-urgente">Última hora</span>' : ""}${sec}<a class="antetitulo-canton" href="${urlCanton(n.canton)}">${e(n.canton)}</a></p>`;
}

function tarjeta(n, { nivel = "h3", variante = "", prioridad = false, resumen = false } = {}) {
  const conFoto = variante !== "texto";
  return `<article class="tarjeta${variante ? ` tarjeta--${variante}` : ""} revelar" style="${cc(n.canton)}">
      ${conFoto ? `<a class="tarjeta-foto" href="${urlNoticia(n)}" tabindex="-1" aria-hidden="true">${foto(n, { prioridad })}${n.video ? `<span class="sello-video">${icono("play")}Video</span>` : ""}</a>` : ""}
      <div class="tarjeta-cuerpo">
        ${antetitulo(n)}
        <${nivel} class="tarjeta-titulo"><a href="${urlNoticia(n)}">${e(n.titulo)}</a></${nivel}>
        ${resumen && n.resumen ? `<p class="tarjeta-resumen">${e(n.resumen)}</p>` : ""}
        <p class="tarjeta-meta">${tiempo(n.publicada_en)}</p>
      </div>
    </article>`;
}

/* Mosaico asimétrico: cada noticia toma un tamaño distinto según su lugar */
const PATRON = ["ancha", "", "", "", "superpuesta", "texto", "media", "media", "", "", "", "ancha"];
const CON_RESUMEN = new Set(["ancha", "superpuesta", "texto"]);
function mosaico(d, noticias, vacio) {
  if (!noticias.length) return `<p class="vacio">${vacio}</p>`;
  return `<div class="mosaico">${noticias.map((n, i) => {
    const variante = PATRON[i % PATRON.length];
    const pieza = tarjeta(n, { variante, resumen: CON_RESUMEN.has(variante) });
    const publicidad = (i === 3 || i === 7) && i < noticias.length - 1 ? anuncio(d, "entreNoticias", "entre") : "";
    return pieza + (publicidad ? `<div class="mosaico-anuncio">${publicidad}</div>` : "");
  }).join("")}</div>`;
}

function paginacion(raiz, pagina, total) {
  const paginas = Math.ceil(total / POR_PAGINA);
  if (paginas <= 1) return "";
  const url = (p) => (p === 1 ? raiz : `${raiz}?pagina=${p}`);
  return `<nav class="paginacion" aria-label="Más noticias">
    ${pagina > 1 ? `<a href="${url(pagina - 1)}" rel="prev">Más recientes</a>` : "<span></span>"}
    <span>Página ${pagina} de ${paginas}</span>
    ${pagina < paginas ? `<a href="${url(pagina + 1)}" rel="next">Más antiguas</a>` : "<span></span>"}
  </nav>`;
}

/* ---------------- Columna lateral ---------------- */
function lateral(d) {
  const leidas = d.masLeidas.length ? `<section class="mas-leidas" aria-labelledby="mas-leidas"><h2 id="mas-leidas" class="titulo-bloque">Lo más leído</h2>
    <ol>${d.masLeidas.map((m) => `<li><a href="${urlNoticia(m)}">${e(m.titulo)}</a></li>`).join("")}</ol></section>` : "";
  return `<aside class="lateral"><div class="lateral-fijo">
      ${anuncio(d, "lateral")}
      ${leidas}
      <section class="fb-tarjeta" aria-labelledby="fb-titulo">
        <div class="fb-portada"><img src="/assets/compartir.webp" alt="" loading="lazy"></div>
        <img class="fb-logo" src="/assets/isotipo.webp" alt="" width="64" height="64" loading="lazy">
        <h2 id="fb-titulo">Síguenos en Facebook</h2>
        <p><strong>${e(d.seguidores)}</strong> personas reciben nuestras noticias y transmisiones en vivo.</p>
        <a class="boton boton--fb" href="${config.facebook}" target="_blank" rel="noopener">Seguir la página</a>
      </section>
    </div></aside>`;
}

/* ---------------- Pie de página, barra de app y menú del celular ---------------- */
function pie(d, actual = "") {
  const redes = `<a href="${config.facebook}" target="_blank" rel="noopener">Facebook</a>
        <a href="${config.telegram}" target="_blank" rel="noopener">Telegram</a>
        <a href="${config.tiktok}" target="_blank" rel="noopener">TikTok</a>`;
  return `<section class="anunciate" id="anunciate" aria-labelledby="anunciate-titulo">
      <div class="envoltura anunciate-grid">
        <div>
          <p class="sobretitulo">Publicidad</p>
          <h2 id="anunciate-titulo">Pon tu negocio frente a toda la provincia</h2>
          <p>Publicamos tu anuncio en imagen, GIF o video, en los espacios más vistos de la web. Tú eliges dónde sale y por cuántos días.</p>
          <div class="anunciate-acciones">
            <a class="boton boton--verde" href="mailto:${config.correo}?subject=${encodeURIComponent("Quiero anunciar en Novedades Sucumbíos")}">Escribir por correo</a>
            ${d.whatsapp ? `<a class="boton boton--linea" href="https://wa.me/${e(d.whatsapp)}?text=${encodeURIComponent("Hola, quiero anunciar en Novedades Sucumbíos")}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ""}
          </div>
        </div>
        <ul class="anunciate-lista">
          <li><strong>Banner principal</strong><span>Debajo de las noticias destacadas y al final de cada nota</span></li>
          <li><strong>Lateral fijo</strong><span>Visible todo el tiempo mientras la gente lee</span></li>
          <li><strong>Entre noticias</strong><span>En medio de la lista y dentro de cada nota</span></li>
          <li><strong>Franja de video</strong><span>A todo lo ancho en la portada</span></li>
          <li><strong>Flotante</strong><span>Ventanita en la esquina de la pantalla</span></li>
        </ul>
      </div>
    </section>
  </main>
  <footer class="pie">
    <div class="envoltura">
      <div class="pie-voz">
        <img src="/assets/logo-completo-oscuro.webp" alt="${e(config.nombre)}: ${e(config.voz)}" width="900" height="684" loading="lazy">
        <p>${e(config.lema)}.<br>Noticias de Nueva Loja y toda la provincia, al momento.</p>
      </div>
      <div class="pie-grid">
        <div class="pie-marca">
          <strong>Novedades Sucumbíos</strong>
          <p>Noticias de Nueva Loja y toda la provincia de Sucumbíos, Ecuador. ${e(d.seguidores)} seguidores en Facebook.</p>
        </div>
        <nav aria-label="Secciones" id="secciones-pie"><h2>Secciones</h2>${config.secciones.map((s) => `<a href="${urlSeccion(s)}">${e(s)}</a>`).join("")}<a href="/en-vivo">En vivo</a></nav>
        <nav aria-label="Cantones" id="cantones-pie"><h2>Cantones</h2>${config.cantones.map((ct) => `<a href="${urlCanton(ct)}" style="${cc(ct)}"><span class="punto-canton" aria-hidden="true"></span>${e(ct)}</a>`).join("")}</nav>
        <nav aria-label="Redes y contacto"><h2>Síguenos</h2>${redes}
          <a href="/rss.xml">RSS</a>
          <a href="mailto:${config.correo}">${config.correo}</a>
        </nav>
      </div>
      <p class="pie-final">© ${new Date().getFullYear()} ${e(config.nombre)} · ${e(config.lema)}</p>
    </div>
  </footer>
  <nav class="barra-app" aria-label="Navegación rápida">
    <a href="/"${actual === "" ? ' aria-current="page"' : ""}>${icono("inicio")}<span>Portada</span></a>
    <a href="#cantones-pie" data-hoja="cantones"${config.cantones.includes(actual) ? ' aria-current="page"' : ""}>${icono("mapa")}<span>Cantones</span></a>
    <a class="barra-app-vivo${d.vivo ? " activo" : ""}" href="/en-vivo"${actual === "vivo" ? ' aria-current="page"' : ""}><span class="barra-app-vivo-boton">${icono("vivo")}</span><span>En vivo</span></a>
    <a href="/buscar"${actual === "buscar" ? ' aria-current="page"' : ""}>${icono("buscar")}<span>Buscar</span></a>
    <a href="#secciones-pie" data-hoja="secciones"${config.secciones.includes(actual) ? ' aria-current="page"' : ""}>${icono("menu")}<span>Secciones</span></a>
  </nav>
  <dialog class="hoja" id="hoja" aria-label="Menú">
    <div class="hoja-cabeza"><span class="hoja-asa" aria-hidden="true"></span><button class="hoja-cerrar" type="button" aria-label="Cerrar menú">${icono("cerrar")}</button></div>
    <section id="hoja-secciones" aria-labelledby="hoja-secciones-t"><h2 id="hoja-secciones-t">Secciones</h2>
      <div class="hoja-chips">${config.secciones.map((s) => `<a href="${urlSeccion(s)}"${actual === s ? ' aria-current="page"' : ""}>${e(s)}</a>`).join("")}</div></section>
    <section id="hoja-cantones" aria-labelledby="hoja-cantones-t"><h2 id="hoja-cantones-t">Cantones</h2>${mosaicoCantones(actual, "cantones-mosaico cantones-mosaico--hoja")}</section>
    <div class="hoja-pie">
      <button class="hoja-tema" type="button" data-tema-boton>${icono("luna", "icono icono-luna")}${icono("sol", "icono icono-sol")}<span data-tema-texto>Modo oscuro</span></button>
      <div class="hoja-redes">${redes}</div>
    </div>
  </dialog>
  <aside class="flotante" id="flotante" aria-label="Publicidad" hidden>
    <button class="flotante-cerrar" type="button" aria-label="Cerrar anuncio">×</button>
    <div class="anuncio anuncio--flotante" data-espacio="flotante"></div>
  </aside>
  <script>window.ANUNCIOS = ${jsonSeguro(d.anuncios)};</script>
  <script src="/js/app.js?v=${VERSION}" defer></script>
</body>
</html>`;
}

const intro = () => `<div class="intro" id="intro" aria-hidden="true">
    <div class="marca marca--intro"><img class="solo-claro" src="/assets/logo-completo.webp" alt=""><img class="solo-oscuro" src="/assets/logo-completo-oscuro.webp" alt=""></div>
  </div>`;

const organizacion = (d) => ({
  "@context": "https://schema.org",
  "@type": "NewsMediaOrganization",
  "@id": `${d.sitio}/#organizacion`,
  name: config.nombre,
  alternateName: "Novedades Sucumbios",
  slogan: config.voz,
  url: d.sitio + "/",
  logo: { "@type": "ImageObject", url: d.abs("/assets/icono-512.png"), width: 512, height: 512 },
  sameAs: [config.facebook, config.telegram, config.tiktok],
  email: config.correo,
  address: { "@type": "PostalAddress", addressLocality: "Nueva Loja", addressRegion: "Sucumbíos", addressCountry: "EC" },
});

const html = (c, contenido, estado = 200) => {
  c.header("Cache-Control", "no-cache");
  // las fotos y videos subidos se sirven desde el VPS (media.…), no desde este servidor
  const media = (c.env.MEDIA_URL || "").replace(/\/$/, "");
  return c.html(media ? contenido.replaceAll('"/subidas/', `"${media}/subidas/`) : contenido, estado);
};

/* ---------------- Transmisión en vivo en la portada ---------------- */
function bloqueVivo(v) {
  return `<section class="vivo-portada" aria-labelledby="vivo-titulo">
    <div class="envoltura vivo-portada-grid">
      <div class="vivo-reproductor">${reproductor(v.enlace, v.titulo, { auto: true })}</div>
      <div class="vivo-info">
        <span class="vivo-sello"><span class="punto" aria-hidden="true"></span>En vivo ahora</span>
        <h2 id="vivo-titulo">${e(v.titulo)}</h2>
        ${v.descripcion ? `<p>${e(v.descripcion)}</p>` : ""}
        <p class="vivo-desde">Empezó ${tiempo(v.inicio)}</p>
        <div class="vivo-acciones">
          <a class="boton boton--rojo" href="/en-vivo">Ver en pantalla grande</a>
          <a class="boton boton--linea-claro" href="${e(v.enlace)}" target="_blank" rel="noopener">${plataforma(v.enlace)}</a>
        </div>
      </div>
    </div>
  </section>`;
}

function bandaVivo(d) {
  const titulo = d.vivo ? e(d.vivo.titulo) : d.proxima ? e(d.proxima.titulo) : "Novedades Sucumbíos en vivo";
  const detalle = d.vivo ? "Estamos transmitiendo ahora mismo" : d.proxima ? `Próxima transmisión: ${e(fechaLarga(d.proxima.programada_para))}` : "Motocaravanas, eventos y sucesos de la provincia, en directo";
  return `<a class="banda-vivo revelar${d.vivo ? " banda-vivo--activa" : ""}" href="/en-vivo">
    <span class="envoltura banda-vivo-fila">
      <span class="banda-vivo-icono">${icono("vivo")}</span>
      <span class="banda-vivo-texto"><small>${d.vivo ? "En vivo ahora" : "Transmisiones"}</small><strong>${titulo}</strong><span>${detalle}</span></span>
      <span class="banda-vivo-ver">${d.vivo ? "Ver ahora" : "Ver transmisiones"} ${icono("flecha")}</span>
    </span></a>`;
}

/* ---------------- Portada ---------------- */
paginas.get("/", async (c) => {
  const b = base(c.env);
  const pagina = Math.max(1, Number(c.req.query("pagina")) || 1);
  const [d, cabecera, total, porCanton] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} ORDER BY destacada DESC, publicada_en DESC LIMIT 3`),
    b.uno(`SELECT COUNT(*) AS n FROM noticias WHERE ${PUBLICADAS}`),
    pagina === 1 ? b.todos(`SELECT slug, titulo, canton FROM noticias WHERE ${PUBLICADAS} ORDER BY publicada_en DESC LIMIT 80`) : [],
  ]);
  const excluir = cabecera.map((n) => n.id);
  while (excluir.length < 3) excluir.push(0);
  const [lista, ...porSeccion] = await Promise.all([
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND id NOT IN (?, ?, ?) ORDER BY publicada_en DESC LIMIT ? OFFSET ?`, ...excluir, POR_PAGINA, (pagina - 1) * POR_PAGINA),
    ...(pagina === 1 ? config.secciones.filter((s) => s !== "Actualidad").map((s) =>
      b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND seccion = ? ORDER BY publicada_en DESC LIMIT 3`, s)) : []),
  ]);
  const [principal, ...secundarias] = cabecera;
  const bloquesSeccion = config.secciones.filter((s) => s !== "Actualidad")
    .map((s, i) => ({ s, lista: porSeccion[i] || [] })).filter((x) => x.lista.length).slice(0, 4);
  const ultimaDe = {};
  for (const n of porCanton) ultimaDe[n.canton] ||= n;

  const primera = principal ? `<section class="envoltura primera" aria-label="Noticias destacadas">
      <article class="principal revelar" style="${cc(principal.canton)}">
        <a class="principal-foto" href="${urlNoticia(principal)}" tabindex="-1" aria-hidden="true">${foto(principal, { prioridad: true })}${principal.video ? `<span class="sello-video">${icono("play")}Video</span>` : ""}</a>
        ${antetitulo(principal)}
        <h2 class="principal-titulo"><a href="${urlNoticia(principal)}">${e(principal.titulo)}</a></h2>
        ${principal.resumen ? `<p class="principal-resumen">${e(principal.resumen)}</p>` : ""}
        <p class="tarjeta-meta">${tiempo(principal.publicada_en)}</p>
      </article>
      <div class="primera-lado">${secundarias.map((n) => tarjeta(n, { nivel: "h2", variante: "lado" })).join("")}</div>
      <aside class="al-minuto revelar" aria-labelledby="al-minuto">
        <h2 id="al-minuto" class="titulo-bloque"><span class="punto" aria-hidden="true"></span>Al minuto</h2>
        <ol>${[...lista.slice(0, 6)].map((n) => `<li style="${cc(n.canton)}"><time datetime="${e(n.publicada_en)}">${e(horaCorta(n.publicada_en))}</time>
          <a href="${urlNoticia(n)}">${e(n.titulo)}</a><span>${e(n.canton)}</span></li>`).join("")}</ol>
        <a class="al-minuto-mas" href="#ultimas">Todas las noticias ${icono("flecha")}</a>
      </aside>
    </section>` : "";

  const bloques = bloquesSeccion.map(({ s, lista: l }, i) => `<section class="envoltura bloque-seccion bloque-seccion--${i % 2 || l.length < 2 ? "tres" : "lider"}" aria-labelledby="sec-${slug(s)}">
      <div class="bloque-cabeza"><h2 id="sec-${slug(s)}" class="titulo-bloque">${e(s)}</h2><a href="${urlSeccion(s)}">Ver todo ${icono("flecha")}</a></div>
      <div class="bloque-rejilla">${l.map((n, j) => { const lider = !(i % 2) && l.length > 1; return tarjeta(n, { variante: !lider ? (l.length === 1 ? "ancha" : "") : j === 0 ? "superpuesta" : "compacta", resumen: lider ? j === 0 : l.length === 1 }); }).join("")}</div>
    </section>`).join("");

  return html(c, `${cabeza(d, {
    canonica: pagina > 1 ? `/?pagina=${pagina}` : "/",
    titulo: pagina > 1 ? `Noticias, página ${pagina}` : "",
    jsonld: [organizacion(d), { "@context": "https://schema.org", "@type": "WebSite", "@id": `${d.sitio}/#sitio`, url: d.sitio + "/",
      name: config.nombre, alternateName: ["Novedades Sucumbios", "Novedades Sucumbíos Nueva Loja", "novedadessucumbios.com"],
      inLanguage: "es-EC", publisher: { "@id": `${d.sitio}/#organizacion` },
      potentialAction: { "@type": "SearchAction", target: `${d.sitio}/buscar?q={q}`, "query-input": "required name=q" } }],
  })}
<body class="inicio">
  ${pagina === 1 && !d.vivo ? intro() : ""}
  ${encabezado(d, "")}
  <main id="contenido">
    <h1 class="oculto">${e(config.nombre)}: noticias de Nueva Loja y toda la provincia de Sucumbíos</h1>
    ${pagina === 1 ? `<div class="envoltura edicion"><span class="edicion-fecha">${e(fechaHoy())}</span><em>${e(config.lema)}</em><span>Nueva Loja · Sucumbíos · Ecuador</span></div>` : ""}
    ${pagina === 1 && d.vivo ? bloqueVivo(d.vivo) : ""}
    ${pagina === 1 ? primera : `<div class="envoltura cabeza-seccion"><p class="titulo-seccion">Noticias de Sucumbíos <small>Página ${pagina}</small></p></div>`}
    ${anuncio(d, "cabecera") ? `<div class="envoltura">${anuncio(d, "cabecera")}</div>` : ""}
    <div class="envoltura columnas">
      <section aria-labelledby="ultimas">
        <h2 id="ultimas" class="titulo-bloque">Últimas noticias</h2>
        ${mosaico(d, lista, "Todavía no hay más noticias publicadas.")}
        ${paginacion("/", pagina, Math.max(0, total.n - 3))}
      </section>
      ${lateral(d)}
    </div>
    ${pagina === 1 ? bandaVivo(d) : ""}
    ${pagina === 1 ? `<section class="manifiesto" aria-label="Nuestra voz"><div class="envoltura revelar">
      <p class="sobretitulo">Periodismo local</p>
      <p class="manifiesto-frase">La Amazonía tiene<br> su propia voz.</p>
      <p class="manifiesto-firma">Novedades Sucumbíos</p>
    </div></section>` : ""}
    ${pagina === 1 ? `<section class="envoltura cantones-portada" aria-labelledby="cantones-titulo">
      <div class="bloque-cabeza"><h2 id="cantones-titulo" class="titulo-bloque">Sucumbíos, cantón por cantón</h2></div>
      <div class="cantones-portada-grid">${config.cantones.map((ct) => {
        const u = ultimaDe[ct];
        return `<a class="canton-tarjeta revelar" style="${cc(ct)}" href="${urlCanton(ct)}"><img class="canton-tarjeta-foto" src="/assets/cantones/${slug(ct)}.webp?v=1" alt="" width="720" height="720" loading="lazy" decoding="async">
          <small>${ct === "Provincia" ? "Toda la provincia" : "Cantón"}</small><strong>${e(ct)}</strong><span class="canton-tarjeta-lema">${e(identidad(ct).lema)}</span>
          ${u ? `<span class="canton-tarjeta-ultima">${e(u.titulo)}</span>` : ""}</a>`;
      }).join("")}</div>
    </section>` : ""}
    ${pagina === 1 && anuncio(d, "franja") ? `<section class="franja" aria-label="Publicidad">${anuncio(d, "franja")}</section>` : ""}
    ${bloques}
  ${pie(d, "")}`);
});

paginas.get("/index.html", (c) => c.redirect("/", 301));

/* ---------------- Listados por cantón y por sección ---------------- */
async function listado(c, { titulo, descripcion, raiz, filtro, valor, actual, canton }) {
  const b = base(c.env);
  const pagina = Math.max(1, Number(c.req.query("pagina")) || 1);
  const [d, noticias, total] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND ${filtro} = ? ORDER BY publicada_en DESC LIMIT ? OFFSET ?`, valor, POR_PAGINA, (pagina - 1) * POR_PAGINA),
    b.uno(`SELECT COUNT(*) AS n FROM noticias WHERE ${PUBLICADAS} AND ${filtro} = ?`, valor),
  ]);
  const cuenta = total.n === 1 ? "1 noticia publicada" : `${total.n} noticias publicadas`;
  const migas = `<nav class="migas" aria-label="Estás en"><a href="/">Portada</a><span aria-hidden="true">/</span><span>${e(valor)}</span></nav>`;
  const portada = canton
    ? `<header class="portada-canton" style="${cc(valor)}">
      <div class="envoltura portada-canton-fila">
        <div class="portada-canton-texto">
          ${migas}
          <p class="sobretitulo">${valor === "Provincia" ? "Sucumbíos" : "Cantón"}</p>
          <h1>${e(titulo)}</h1>
          <p class="portada-canton-lema">${e(identidad(valor).lema)}</p>
          <p class="portada-canton-dato">${cuenta}</p>
        </div>
        ${motivo(valor, "motivo motivo--grande")}
      </div>
    </header>
    <nav class="envoltura otros" aria-label="Otros cantones">${config.cantones.filter((x) => x !== valor).map((x) => `<a href="${urlCanton(x)}" style="${cc(x)}"><span class="punto-canton" aria-hidden="true"></span>${e(x)}</a>`).join("")}</nav>`
    : `<header class="envoltura cabeza-seccion">
      ${migas}
      <p class="sobretitulo">Sección</p>
      <h1 class="titulo-seccion">${e(titulo)}</h1>
      <p class="cabeza-seccion-dato">${cuenta} · Nueva Loja y toda la provincia</p>
      <nav class="otros otros--secciones" aria-label="Otras secciones">${config.secciones.filter((x) => x !== valor).map((x) => `<a href="${urlSeccion(x)}">${e(x)}</a>`).join("")}</nav>
    </header>`;
  return html(c, `${cabeza(d, {
    titulo: titulo + (pagina > 1 ? `, página ${pagina}` : ""), descripcion,
    canonica: pagina > 1 ? `${raiz}?pagina=${pagina}` : raiz,
    jsonld: [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: d.sitio + "/" },
      { "@type": "ListItem", position: 2, name: valor, item: d.sitio + raiz },
    ] }],
  })}
<body class="listado${canton ? " listado--canton" : ""}">
  ${encabezado(d, actual)}
  <main id="contenido">
    ${portada}
    ${anuncio(d, "cabecera") ? `<div class="envoltura">${anuncio(d, "cabecera")}</div>` : ""}
    <div class="envoltura columnas">
      <section aria-label="Noticias">
        ${mosaico(d, noticias, `Todavía no hay noticias aquí. <a href="/">Ver todas las noticias</a>`)}
        ${paginacion(raiz, pagina, total.n)}
      </section>
      ${lateral(d)}
    </div>
  ${pie(d, actual)}`);
}

paginas.get("/canton/:canton", async (c) => {
  const canton = cantonDeSlug(c.req.param("canton"));
  if (!canton) return noEncontrada(c);
  const titulo = canton === "Provincia" ? "Toda la provincia" : canton;
  return listado(c, { titulo, valor: canton, filtro: "canton", actual: canton, raiz: urlCanton(canton), canton: true,
    descripcion: `Últimas noticias de ${canton}, Sucumbíos: sucesos, vías, comunidad, deportes y transmisiones en vivo.` });
});

paginas.get("/seccion/:seccion", async (c) => {
  const seccion = seccionDeSlug(c.req.param("seccion"));
  if (!seccion) return noEncontrada(c);
  return listado(c, { titulo: seccion, valor: seccion, filtro: "seccion", actual: seccion, raiz: urlSeccion(seccion),
    descripcion: `${seccion}: últimas noticias de Nueva Loja y toda la provincia de Sucumbíos.` });
});

/* ---------------- En vivo ---------------- */
paginas.get("/en-vivo", async (c) => {
  const b = base(c.env);
  const [d, anteriores, programadas] = await Promise.all([
    comunes(c),
    b.todos("SELECT * FROM transmisiones WHERE estado = 'terminada' ORDER BY inicio DESC LIMIT 12"),
    b.todos("SELECT * FROM transmisiones WHERE estado = 'programada' AND programada_para > ? ORDER BY programada_para LIMIT 5", new Date().toISOString()),
  ]);
  const v = d.vivo;
  const evento = (t) => ({
    "@context": "https://schema.org", "@type": "VideoObject", name: t.titulo, description: t.descripcion || t.titulo,
    thumbnailUrl: d.abs("/assets/compartir.jpg"), uploadDate: t.inicio || t.creado_en, embedUrl: t.enlace,
    publication: { "@type": "BroadcastEvent", isLiveBroadcast: true, startDate: t.inicio || t.programada_para },
  });
  return html(c, `${cabeza(d, {
    titulo: v ? `En vivo: ${v.titulo}` : "Transmisiones en vivo",
    descripcion: v ? textoPlano(v.descripcion || `Transmisión en vivo de ${config.nombre}: ${v.titulo}`, 158)
      : "Mira en vivo lo que pasa en Nueva Loja y toda la provincia de Sucumbíos: motocaravanas, eventos, sucesos y más.",
    canonica: "/en-vivo",
    jsonld: v ? [evento(v)] : [],
  })}
<body class="pagina-vivo">
  ${encabezado(d, "vivo")}
  <main id="contenido">
    <header class="vivo-cabeza${v ? " vivo-cabeza--activa" : ""}">
      <div class="envoltura">
        <nav class="migas" aria-label="Estás en"><a href="/">Portada</a><span aria-hidden="true">/</span><span>En vivo</span></nav>
        <span class="vivo-sello vivo-sello--grande"><span class="punto${v ? "" : " punto--quieto"}" aria-hidden="true"></span>${v ? "En vivo ahora" : "Fuera del aire"}</span>
        <h1 class="titulo-seccion">${v ? e(v.titulo) : "Transmisiones en vivo"}</h1>
      </div>
    </header>
    ${v ? `<div class="envoltura columnas">
      <div>
        <div class="medio medio--video vivo-grande">${reproductor(v.enlace, v.titulo, { auto: true })}</div>
        ${v.descripcion ? `<p class="vivo-descripcion">${e(v.descripcion)}</p>` : ""}
        <p class="vivo-desde">Empezó ${tiempo(v.inicio)}. Si no carga, <a href="${e(v.enlace)}" target="_blank" rel="noopener">mírala en ${idYoutube(v.enlace) ? "YouTube" : "Facebook"}</a>.</p>
        <div class="compartir">
          <a class="compartir-wa" href="https://wa.me/?text=${encodeURIComponent(`🔴 En vivo: ${v.titulo} ${d.sitio}/en-vivo`)}" target="_blank" rel="noopener">Avisar por WhatsApp</a>
          <a class="compartir-fb" href="${e(v.enlace)}" target="_blank" rel="noopener">${plataforma(v.enlace)}</a>
          <button type="button" class="compartir-copiar" data-url="${e(d.sitio)}/en-vivo">Copiar enlace</button>
        </div>
      </div>
      ${lateral(d)}
    </div>` : `<div class="envoltura vivo-vacio">
      <div class="vivo-pantalla" aria-hidden="true"><img src="/assets/isotipo-oscuro.webp" alt=""><span>Volvemos pronto</span></div>
      <div>
        <p>${d.proxima ? `La próxima transmisión es <strong>${e(d.proxima.titulo)}</strong>, el ${e(fechaLarga(d.proxima.programada_para))}.` : "Ahora mismo no estamos transmitiendo."} Cuando salgamos en vivo, la transmisión aparece aquí y en la portada.</p>
        <div class="vivo-acciones">
          <a class="boton boton--fb" href="${config.facebook}" target="_blank" rel="noopener">Seguir en Facebook para recibir el aviso</a>
          <a class="boton boton--linea" href="${config.telegram}" target="_blank" rel="noopener">Avisos por Telegram</a>
        </div>
      </div>
    </div>`}
    ${programadas.length && v ? `<section class="envoltura vivo-lista"><h2 class="titulo-bloque">Próximas transmisiones</h2><ul>${programadas.map((t) => `<li><strong>${e(t.titulo)}</strong> <span>${e(fechaLarga(t.programada_para))}</span></li>`).join("")}</ul></section>` : ""}
    ${anteriores.length ? `<section class="envoltura vivo-anteriores" aria-labelledby="anteriores"><h2 id="anteriores" class="titulo-bloque">Transmisiones anteriores</h2>
      <div class="vivo-anteriores-grid">${anteriores.map((t) => `<article class="revelar">
        <div class="medio medio--video">${reproductor(t.enlace, t.titulo, { perezoso: true })}</div>
        <h3>${e(t.titulo)}</h3><p class="tarjeta-meta">${tiempo(t.inicio || t.creado_en)}</p></article>`).join("")}</div></section>` : ""}
    ${anuncio(d, "cabecera") ? `<div class="envoltura">${anuncio(d, "cabecera")}</div>` : ""}
  ${pie(d, "vivo")}`);
});

/* ---------------- Detalle de noticia ---------------- */
function videoHtml(n) {
  if (!n.video) return "";
  if (idYoutube(n.video) || /facebook\.com|fb\.watch/.test(n.video)) return `<div class="medio medio--video">${reproductor(n.video, n.titulo, { perezoso: true })}</div>`;
  return `<div class="medio medio--video"><video controls playsinline preload="metadata"${n.imagen ? ` poster="${e(n.imagen)}"` : ""} src="${e(n.video)}"></video></div>`;
}

function insertarAnuncio(d, cuerpo) {
  const publicidad = anuncio(d, "entreNoticias", "entre");
  if (!publicidad) return cuerpo;
  let cuenta = 0;
  const conAnuncio = cuerpo.replace(/<\/p>/g, (m) => (++cuenta === 2 ? m + publicidad : m));
  return cuenta >= 2 ? conAnuncio : cuerpo + publicidad;
}

function compartir(d, n) {
  const enlace = d.abs(urlNoticia(n));
  const url = encodeURIComponent(enlace);
  const texto = encodeURIComponent(n.titulo);
  return `<div class="compartir" aria-label="Compartir esta noticia">
    <button type="button" class="compartir-nativo" data-url="${e(enlace)}" data-titulo="${e(n.titulo)}" hidden>${icono("compartir")}Compartir</button>
    <a class="compartir-wa" href="https://wa.me/?text=${texto}%20${url}" target="_blank" rel="noopener">WhatsApp</a>
    <a class="compartir-fb" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener">Facebook</a>
    <a class="compartir-tg" href="https://t.me/share/url?url=${url}&text=${texto}" target="_blank" rel="noopener">Telegram</a>
    <button type="button" class="compartir-copiar" data-url="${e(enlace)}">Copiar enlace</button>
  </div>`;
}

paginas.get("/noticia/:slug", async (c) => {
  const b = base(c.env);
  const n = await b.uno("SELECT n.* FROM noticias n WHERE n.slug = ?", c.req.param("slug"));
  const visible = n && n.estado === "publicada" && new Date(n.publicada_en) <= new Date();
  if (!n || (!visible && !c.get("usuario"))) return noEncontrada(c);

  const [d, relacionadas] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND id != ? ORDER BY (seccion = ?) + (canton = ?) DESC, publicada_en DESC LIMIT 6`, n.id, n.seccion, n.canton),
  ]);
  const galeria = JSON.parse(n.galeria || "[]");
  const cuerpo = insertarAnuncio(d, textoAHtml(n.contenido || n.resumen));
  const descripcion = textoPlano(n.resumen || n.contenido, 158);
  const palabras = textoPlano(n.contenido || n.resumen, 1e6).split(/\s+/).filter(Boolean).length;
  const lectura = Math.max(1, Math.round(palabras / 200));
  const medio = n.video ? videoHtml(n) : n.imagen
    ? `<figure class="medio"><img src="${e(n.imagen)}" alt="${e(n.imagen_texto || n.titulo)}" fetchpriority="high">${n.imagen_texto ? `<figcaption>${e(n.imagen_texto)}</figcaption>` : ""}</figure>`
    : "";
  const actualizada = new Date(n.actualizada_en) - new Date(n.publicada_en) > 60e3;
  const inicial = config.nombre.trim().charAt(0).toUpperCase(); // nunca se muestra quién publicó

  return html(c, `${cabeza(d, {
    titulo: n.titulo, descripcion, canonica: urlNoticia(n), imagen: n.imagen, tipo: "article", noindex: !visible,
    extra: `<meta property="article:published_time" content="${e(n.publicada_en)}">
  <meta property="article:modified_time" content="${e(n.actualizada_en)}">
  <meta property="article:section" content="${e(n.seccion)}">
  <meta property="article:tag" content="${e(n.canton)}">`,
    jsonld: [
      { "@context": "https://schema.org", "@type": "NewsArticle",
        mainEntityOfPage: { "@type": "WebPage", "@id": d.abs(urlNoticia(n)) },
        headline: n.titulo.slice(0, 110), description: descripcion,
        image: [d.abs(n.imagen || "/assets/compartir.jpg")],
        datePublished: n.publicada_en, dateModified: n.actualizada_en, articleSection: n.seccion, keywords: [n.canton, "Sucumbíos", n.seccion].join(", "), inLanguage: "es-EC",
        contentLocation: { "@type": "Place", name: `${n.canton}, Sucumbíos, Ecuador` },
        author: { "@type": "Organization", name: config.nombre, url: d.sitio + "/" },
        publisher: { "@type": "NewsMediaOrganization", name: config.nombre, logo: { "@type": "ImageObject", url: d.abs("/assets/icono-512.png") } },
        ...(n.video && n.video.startsWith("/subidas/") ? { video: { "@type": "VideoObject", name: n.titulo, description: descripcion,
          contentUrl: d.abs(n.video), thumbnailUrl: d.abs(n.imagen || "/assets/compartir.jpg"), uploadDate: n.publicada_en } } : {}) },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Inicio", item: d.sitio + "/" },
        { "@type": "ListItem", position: 2, name: n.seccion, item: d.sitio + urlSeccion(n.seccion) },
        { "@type": "ListItem", position: 3, name: n.titulo },
      ] },
    ],
  })}
<body class="detalle">
  <div class="progreso" aria-hidden="true"><span></span></div>
  ${encabezado(d, n.seccion)}
  <main id="contenido">
    ${!visible ? `<p class="aviso-borrador envoltura">Vista previa: esta noticia ${n.estado === "borrador" ? "es un borrador" : "está programada"} y el público todavía no la ve.</p>` : ""}
    <article class="articulo" style="${cc(n.canton)}">
      <header class="envoltura articulo-cabeza">
        <nav class="migas" aria-label="Estás en"><a href="/">Portada</a><span aria-hidden="true">/</span><a href="${urlSeccion(n.seccion)}">${e(n.seccion)}</a><span aria-hidden="true">/</span><a href="${urlCanton(n.canton)}">${e(n.canton)}</a></nav>
        ${antetitulo(n)}
        <h1>${e(n.titulo)}</h1>
        ${n.resumen ? `<p class="articulo-resumen">${e(n.resumen)}</p>` : ""}
        <div class="articulo-meta">
          <span class="autor-inicial" aria-hidden="true">${e(inicial)}</span>
          <span class="articulo-meta-texto"><strong>Redacción Novedades Sucumbíos</strong>
            <span>${tiempo(n.publicada_en)} · ${lectura} min de lectura${actualizada ? ` · Actualizada: <time datetime="${e(n.actualizada_en)}">${e(fechaLarga(n.actualizada_en))}</time>` : ""}</span></span>
        </div>
      </header>
      ${medio ? `<div class="envoltura articulo-medio">${medio}</div>` : ""}
      <div class="envoltura columnas">
        <div class="articulo-principal">
          ${compartir(d, n)}
          <div class="articulo-cuerpo">
            ${cuerpo}
            ${n.video && n.imagen ? `<figure class="medio medio--secundario"><img src="${e(n.imagen)}" alt="${e(n.imagen_texto || n.titulo)}" loading="lazy">${n.imagen_texto ? `<figcaption>${e(n.imagen_texto)}</figcaption>` : ""}</figure>` : ""}
            ${galeria.length ? `<section class="galeria" aria-label="Galería de fotos"><h2>Fotos</h2><div class="galeria-grid">${galeria.map((g, i) => `<a href="${e(g)}" data-galeria="${i}"><img src="${e(g)}" alt="Foto ${i + 1} de ${galeria.length}" loading="lazy"></a>`).join("")}</div></section>` : ""}
            ${n.enlace_facebook ? `<p class="articulo-fb"><a class="boton boton--fb" href="${e(n.enlace_facebook)}" target="_blank" rel="noopener">Comentar en Facebook</a></p>` : ""}
          </div>
          <div class="articulo-cierre">
            <p>¿Te sirvió esta noticia? Compártela con tu gente.</p>
            ${compartir(d, n)}
          </div>
          <a class="articulo-canton" href="${urlCanton(n.canton)}" style="${cc(n.canton)}">${motivo(n.canton)}<span><small>Más noticias de</small><strong>${e(n.canton)}</strong></span>${icono("flecha")}</a>
        </div>
        ${lateral(d)}
      </div>
    </article>
    ${anuncio(d, "cabecera") ? `<div class="envoltura">${anuncio(d, "cabecera")}</div>` : ""}
    ${relacionadas.length ? `<section class="envoltura bloque-seccion bloque-seccion--tres" aria-labelledby="relacionadas"><div class="bloque-cabeza"><h2 id="relacionadas" class="titulo-bloque">Sigue leyendo</h2></div>
      <div class="bloque-rejilla">${relacionadas.map((r) => tarjeta(r)).join("")}</div></section>` : ""}
  ${pie(d, n.seccion)}`);
});

/* ---------------- Búsqueda ---------------- */
paginas.get("/buscar", async (c) => {
  const termino = String(c.req.query("q") || "").trim().slice(0, 80);
  const patron = `%${termino}%`;
  const [d, resultados] = await Promise.all([
    comunes(c),
    termino ? base(c.env).todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND (titulo LIKE ? OR resumen LIKE ? OR contenido LIKE ?)
      ORDER BY publicada_en DESC LIMIT 30`, patron, patron, patron) : [],
  ]);
  return html(c, `${cabeza(d, { titulo: termino ? `Resultados para "${termino}"` : "Buscar noticias", canonica: "/buscar", noindex: true })}
<body class="busqueda">
  ${encabezado(d, "buscar")}
  <main id="contenido">
    <header class="envoltura cabeza-seccion">
      <p class="sobretitulo">Buscar</p>
      <h1 class="titulo-seccion">${termino ? `Resultados para “${e(termino)}”` : "¿Qué estás buscando?"}</h1>
      <form class="buscador--grande" action="/buscar" role="search"><label class="oculto" for="q2">Buscar noticias</label>
        <input id="q2" name="q" type="search" value="${e(termino)}" placeholder="Escribe un tema, un lugar o un nombre"><button class="boton boton--verde">Buscar</button></form>
      ${termino ? "" : `<nav class="otros" aria-label="Explorar por cantón">${config.cantones.map((x) => `<a href="${urlCanton(x)}" style="${cc(x)}"><span class="punto-canton" aria-hidden="true"></span>${e(x)}</a>`).join("")}</nav>`}
    </header>
    <div class="envoltura columnas">
      <section aria-label="Resultados">${termino ? mosaico(d, resultados, `No encontramos noticias con “${e(termino)}”. Prueba con otra palabra.`) : ""}</section>
      ${lateral(d)}
    </div>
  ${pie(d, "buscar")}`);
});

/* ---------------- Fotos y videos: están en el VPS ---------------- */
paginas.get("/subidas/*", async (c) => {
  const ruta = new URL(c.req.url).pathname;
  if (c.env.ARCHIVOS) {
    const { value, metadata } = await c.env.ARCHIVOS.getWithMetadata(ruta.slice(1), { type: "stream", cacheTtl: 86400 });
    if (value) return c.body(value, 200, { "content-type": metadata?.tipo || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" });
  }
  const destino = enMedia(c.env, ruta);
  return destino.startsWith("http") ? c.redirect(destino, 302) : c.text("Archivo no encontrado", 404);
});

/* ---------------- SEO: robots, sitemaps, RSS, manifest ---------------- */
paginas.get("/robots.txt", (c) => {
  const s = sitio(c);
  return c.text(`User-agent: *\nAllow: /\nDisallow: /panel/\nDisallow: /api/\nDisallow: /buscar\n\nSitemap: ${s}/sitemap.xml\nSitemap: ${s}/sitemap-noticias.xml\n`);
});

const xml = (c, cuerpo, tipo = "application/xml") => c.body(cuerpo, 200, { "content-type": `${tipo}; charset=utf-8`, "cache-control": "public, max-age=600" });

paginas.get("/sitemap.xml", async (c) => {
  const s = sitio(c);
  const noticias = await base(c.env).todos(`SELECT slug, actualizada_en, imagen FROM noticias WHERE ${PUBLICADAS} ORDER BY publicada_en DESC LIMIT 45000`);
  const abs = (u) => { u = enMedia(c.env, u); return /^https?:/.test(u) ? u : s + u; };
  return xml(c, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>${s}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>
<url><loc>${s}/en-vivo</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>
${config.secciones.map((x) => `<url><loc>${s}${urlSeccion(x)}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`).join("\n")}
${config.cantones.map((x) => `<url><loc>${s}${urlCanton(x)}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`).join("\n")}
${noticias.map((n) => `<url><loc>${s}/noticia/${n.slug}</loc><lastmod>${n.actualizada_en}</lastmod>${n.imagen ? `<image:image><image:loc>${e(abs(n.imagen))}</image:loc></image:image>` : ""}</url>`).join("\n")}
</urlset>`);
});

paginas.get("/sitemap-noticias.xml", async (c) => {
  const s = sitio(c);
  const desde = new Date(Date.now() - 2 * 864e5).toISOString();
  const noticias = await base(c.env).todos(`SELECT slug, titulo, publicada_en FROM noticias WHERE ${PUBLICADAS} AND publicada_en >= ? ORDER BY publicada_en DESC LIMIT 1000`, desde);
  return xml(c, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${noticias.map((n) => `<url><loc>${s}/noticia/${n.slug}</loc><news:news><news:publication><news:name>${e(config.nombre)}</news:name><news:language>es</news:language></news:publication><news:publication_date>${n.publicada_en}</news:publication_date><news:title>${e(n.titulo)}</news:title></news:news></url>`).join("\n")}
</urlset>`);
});

paginas.get("/rss.xml", async (c) => {
  const s = sitio(c);
  const noticias = await base(c.env).todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} ORDER BY publicada_en DESC LIMIT 30`);
  const abs = (u) => { u = enMedia(c.env, u); return /^https?:/.test(u) ? u : s + u; };
  return xml(c, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>${e(config.nombre)}</title>
  <link>${s}/</link>
  <description>${e(config.descripcion)}</description>
  <language>es-EC</language>
  <atom:link href="${s}/rss.xml" rel="self" type="application/rss+xml"/>
${noticias.map((n) => `  <item>
    <title>${e(n.titulo)}</title>
    <link>${s}/noticia/${n.slug}</link>
    <guid isPermaLink="true">${s}/noticia/${n.slug}</guid>
    <pubDate>${new Date(n.publicada_en).toUTCString()}</pubDate>
    <category>${e(n.seccion)}</category>
    <category>${e(n.canton)}</category>
    <description>${e(textoPlano(n.resumen || n.contenido, 300))}</description>${n.imagen ? `\n    <media:content url="${e(abs(n.imagen))}" medium="image"/>` : ""}
  </item>`).join("\n")}
</channel>
</rss>`, "application/rss+xml");
});
paginas.get("/feed", (c) => c.redirect("/rss.xml", 301));

paginas.get("/manifest.webmanifest", (c) => c.body(JSON.stringify({
  name: config.nombre, short_name: "Novedades", lang: "es-EC", start_url: "/", display: "standalone",
  background_color: "#F8F7F2", theme_color: "#06452B",
  icons: [{ src: "/assets/icono.png", sizes: "192x192", type: "image/png" }, { src: "/assets/icono-512.png", sizes: "512x512", type: "image/png" }],
}), 200, { "content-type": "application/manifest+json" }));

/* ---------------- 404 ---------------- */
export async function noEncontrada(c) {
  const [d, recientes] = await Promise.all([
    comunes(c),
    base(c.env).todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} ORDER BY publicada_en DESC LIMIT 6`),
  ]);
  return html(c, `${cabeza(d, { titulo: "Página no encontrada", canonica: new URL(c.req.url).pathname, noindex: true })}
<body class="error">
  ${encabezado(d, "-")}
  <main id="contenido">
    <section class="envoltura no-encontrada">
      <p class="sobretitulo">Error 404</p>
      <h1>Esta página no existe o la noticia fue retirada</h1>
      <p>Revisa el enlace o vuelve a la portada para ver lo último de la provincia.</p>
      <a class="boton boton--verde" href="/">Ir a la portada</a>
    </section>
    <section class="envoltura bloque-seccion bloque-seccion--tres" aria-label="Lo último"><div class="bloque-cabeza"><h2 class="titulo-bloque">Lo último</h2></div><div class="bloque-rejilla">${recientes.map((n) => tarjeta(n)).join("")}</div></section>
  ${pie(d, "-")}`, 404);
}
