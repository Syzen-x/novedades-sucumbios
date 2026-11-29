import { Hono } from "hono";
import { base, ajustes } from "./db.js";
import { config, sitio } from "./config.js";
import { escapar as e, slug, textoAHtml, textoPlano, fechaLarga, idYoutube } from "./util.js";
import { registrarVisita, hoy } from "./estadisticas.js";
import { enMedia } from "./archivos.js";

export const paginas = new Hono();

const POR_PAGINA = 12;
const cantonDeSlug = (s) => config.cantones.find((c) => slug(c) === s);
const seccionDeSlug = (s) => config.secciones.find((c) => slug(c) === s);
const urlNoticia = (n) => `/noticia/${n.slug}`;
const urlSeccion = (s) => `/seccion/${slug(s)}`;
const urlCanton = (c) => `/canton/${slug(c)}`;
const PUBLICADAS = "estado = 'publicada' AND publicada_en <= strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

/* ---------------- Datos que usan todas las páginas ---------------- */
async function comunes(c) {
  const b = base(c.env);
  const dia = hoy();
  const [aj, urgentes, recientes, anuncios, vivo, proxima, masLeidas] = await Promise.all([
    ajustes(c.env),
    b.todos(`SELECT slug, titulo, canton, seccion FROM noticias WHERE ${PUBLICADAS} AND urgente = 1 ORDER BY publicada_en DESC LIMIT 8`),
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
  const img = d.abs(imagen || "/assets/portada.jpg");
  const canon = d.abs(canonica || "/");
  return `<!doctype html>
<html lang="es-EC">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(t)}</title>
  <meta name="description" content="${e(desc)}">
  <link rel="canonical" href="${e(canon)}">
  <meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}">
  <meta name="theme-color" content="#103D30">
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
  <link rel="icon" href="/assets/favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="/assets/logo-512.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="alternate" type="application/rss+xml" title="${e(config.nombre)}" href="/rss.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@75..100,400..800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700;8..60,800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/estilos.css?v=7">
  <script>try{if(sessionStorage.getItem("intro-vista")||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("sin-intro")}catch(e){document.documentElement.classList.add("sin-intro")}</script>
  ${jsonld.map((j) => `<script type="application/ld+json">${jsonSeguro(j)}</script>`).join("\n  ")}
</head>`;
}

const fechaHoy = () => new Date().toLocaleDateString("es-EC", { timeZone: "America/Guayaquil", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/* ---------------- Cabecera visible: marca, última hora y menú ---------------- */
function encabezado(d, actual = "") {
  const enlace = (href, texto, clave) => `<a href="${href}"${actual === clave ? ' aria-current="page"' : ""}>${texto}</a>`;
  const cinta = (n, oculto) => `<a href="${urlNoticia(n)}"${oculto ? ' tabindex="-1" aria-hidden="true"' : ""}><span>${e(n.seccion || n.canton)}</span>${e(n.titulo)}</a>`;
  return `<a class="saltar" href="#contenido">Ir al contenido</a>
  <header class="sitio">
    <div class="marca-barra">
      <div class="envoltura marca-fila">
        <a class="logo" href="/" aria-label="${e(config.nombre)}, inicio">
          <span class="marca marca--cabecera" aria-hidden="true"><img src="/assets/logo.webp" alt="" width="60" height="60"><span class="marca-brillo"></span></span>
          <span class="logo-texto"><strong>Novedades Sucumbíos</strong><small>${e(config.lema)}</small></span>
        </a>
        <div class="marca-lado">
          <span class="fecha-hoy">${e(fechaHoy())}</span>
          <form class="buscador" action="/buscar" role="search"><label class="oculto" for="q">Buscar noticias</label>
            <input id="q" name="q" type="search" placeholder="Buscar noticias" autocomplete="off"></form>
          <a class="boton-vivo${d.vivo ? " boton-vivo--activo" : ""}" href="/en-vivo"><span class="punto" aria-hidden="true"></span>${d.vivo ? "En vivo ahora" : "En vivo"}</a>
        </div>
      </div>
    </div>
    ${d.vivo && actual !== "vivo" ? `<a class="barra-vivo" href="/en-vivo"><span class="vivo-sello"><span class="punto" aria-hidden="true"></span>Transmitiendo ahora</span>
      <span class="barra-vivo-titulo">${e(d.vivo.titulo)}</span><span class="barra-vivo-ver">Ver transmisión</span></a>` : ""}
    <div class="ultima" role="region" aria-label="Última hora">
      <span class="ultima-tag"><span class="punto" aria-hidden="true"></span>Última hora</span>
      <div class="ultima-cinta"><div class="ultima-pista" style="--duracion:${Math.max(28, d.cinta.length * 10)}s">${d.cinta.map((n) => cinta(n)).join("")}${d.cinta.map((n) => cinta(n, true)).join("")}</div></div>
    </div>
  </header>
  <nav class="menu" aria-label="Secciones">
    <div class="envoltura menu-fila">
      ${enlace("/", "Inicio", "")}
      <details class="menu-cantones${config.cantones.includes(actual) ? " es-actual" : ""}">
        <summary>Cantones</summary>
        <div class="menu-desplegable">${config.cantones.map((ct) => enlace(urlCanton(ct), e(ct), ct)).join("")}</div>
      </details>
      ${config.secciones.filter((s) => s !== "Actualidad").map((s) => enlace(urlSeccion(s), e(s), s)).join("")}
      <a class="menu-vivo" href="/en-vivo"${actual === "vivo" ? ' aria-current="page"' : ""}>${d.vivo ? '<span class="punto" aria-hidden="true"></span>' : ""}En vivo</a>
    </div>
  </nav>`;
}

const anuncio = (espacio, clase = espacio) =>
  `<div class="espacio-anuncio espacio-anuncio--${clase}"><p class="espacio-etiqueta">Publicidad</p><aside class="anuncio anuncio--${clase}" data-espacio="${espacio}" aria-label="Publicidad"></aside></div>`;

/* ---------------- Tarjetas de noticias ---------------- */
const tiempo = (iso) => `<time datetime="${e(iso)}" data-relativo>${e(fechaLarga(iso))}</time>`;

function foto(n, { prioridad = false } = {}) {
  if (n.imagen) return `<img src="${e(n.imagen)}" alt="${e(n.imagen_texto || "")}"${prioridad ? ' fetchpriority="high"' : ' loading="lazy"'}>`;
  return `<span class="foto-vacia"><img src="/assets/logo.webp" alt="" loading="lazy"><span>${e(n.seccion || "Actualidad")}</span></span>`;
}

function antetitulo(n) {
  const sec = n.seccion && n.seccion !== "Actualidad" ? `<a href="${urlSeccion(n.seccion)}">${e(n.seccion)}</a>` : "";
  return `<p class="antetitulo">${sec}${sec ? '<span aria-hidden="true">·</span>' : ""}<a class="antetitulo-canton" href="${urlCanton(n.canton)}">${e(n.canton)}</a>${n.urgente ? '<span class="sello-urgente">Última hora</span>' : ""}</p>`;
}

function tarjeta(n, { encabezado: nivel = "h3" } = {}) {
  return `<article class="tarjeta">
      <a class="tarjeta-foto" href="${urlNoticia(n)}" tabindex="-1" aria-hidden="true">${foto(n)}${n.video ? '<span class="sello-video">Video</span>' : ""}</a>
      ${antetitulo(n)}
      <${nivel} class="tarjeta-titulo"><a href="${urlNoticia(n)}">${e(n.titulo)}</a></${nivel}>
      <p class="tarjeta-meta">${tiempo(n.publicada_en)}</p>
    </article>`;
}

function rejilla(noticias, vacio, { anuncioCada = 4 } = {}) {
  if (!noticias.length) return `<p class="vacio">${vacio}</p>`;
  return `<div class="tarjetas">${noticias.map((n, i) => tarjeta(n) + ((i + 1) % anuncioCada === 0 && i < noticias.length - 1 && i < 8 ? `<div class="tarjetas-anuncio">${anuncio("entreNoticias", "entre")}</div>` : "")).join("")}</div>`;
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
      ${anuncio("lateral")}
      ${leidas}
      <section class="fb-tarjeta" aria-labelledby="fb-titulo">
        <div class="fb-portada"><img src="/assets/portada.webp" alt="" loading="lazy"></div>
        <img class="fb-logo" src="/assets/logo.webp" alt="" width="64" height="64" loading="lazy">
        <h2 id="fb-titulo">Síguenos en Facebook</h2>
        <p><strong>${e(d.seguidores)}</strong> personas reciben nuestras noticias y transmisiones en vivo.</p>
        <a class="boton boton--fb" href="${config.facebook}" target="_blank" rel="noopener">Seguir la página</a>
      </section>
    </div></aside>`;
}

/* ---------------- Pie de página ---------------- */
function pie(d) {
  return `<section class="anunciate" id="anunciate" aria-labelledby="anunciate-titulo">
      <div class="envoltura anunciate-grid">
        <div>
          <h2 id="anunciate-titulo">Pon tu negocio frente a toda la provincia</h2>
          <p>Publicamos tu anuncio en imagen, GIF o video, en los espacios más vistos de la web. Tú eliges dónde sale y por cuántos días.</p>
          <div class="anunciate-acciones">
            <a class="boton boton--claro" href="mailto:${config.correo}?subject=${encodeURIComponent("Quiero anunciar en Novedades Sucumbíos")}">Escribir por correo</a>
            ${d.whatsapp ? `<a class="boton boton--linea-claro" href="https://wa.me/${e(d.whatsapp)}?text=${encodeURIComponent("Hola, quiero anunciar en Novedades Sucumbíos")}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ""}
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
    <div class="envoltura pie-grid">
      <div class="pie-marca">
        <a class="logo" href="/"><span class="marca marca--cabecera" aria-hidden="true"><img src="/assets/logo.webp" alt="" width="60" height="60" loading="lazy"><span class="marca-brillo"></span></span>
          <span class="logo-texto"><strong>Novedades Sucumbíos</strong><small>${e(config.lema)}</small></span></a>
        <p>Noticias de Nueva Loja y toda la provincia de Sucumbíos, Ecuador.</p>
      </div>
      <nav aria-label="Secciones"><h2>Secciones</h2>${config.secciones.map((s) => `<a href="${urlSeccion(s)}">${e(s)}</a>`).join("")}<a href="/en-vivo">En vivo</a></nav>
      <nav aria-label="Cantones"><h2>Cantones</h2>${config.cantones.map((ct) => `<a href="${urlCanton(ct)}">${e(ct)}</a>`).join("")}</nav>
      <nav aria-label="Redes y contacto"><h2>Síguenos</h2>
        <a href="${config.facebook}" target="_blank" rel="noopener">Facebook</a>
        <a href="${config.telegram}" target="_blank" rel="noopener">Telegram</a>
        <a href="${config.tiktok}" target="_blank" rel="noopener">TikTok</a>
        <a href="/rss.xml">RSS</a>
        <a href="mailto:${config.correo}">${config.correo}</a>
      </nav>
    </div>
    <p class="envoltura pie-final">© ${new Date().getFullYear()} ${e(config.nombre)} · ${e(config.lema)}</p>
  </footer>
  <aside class="flotante" id="flotante" aria-label="Publicidad" hidden>
    <button class="flotante-cerrar" type="button" aria-label="Cerrar anuncio">×</button>
    <div class="anuncio anuncio--flotante" data-espacio="flotante"></div>
  </aside>
  <script>window.ANUNCIOS = ${jsonSeguro(d.anuncios)};</script>
  <script src="/js/app.js?v=7" defer></script>
</body>
</html>`;
}

const intro = () => `<div class="intro" id="intro" aria-hidden="true">
    <div class="marca marca--intro"><img src="/assets/logo.webp" alt=""><span class="marca-brillo"></span></div>
  </div>`;

const organizacion = (d) => ({
  "@context": "https://schema.org",
  "@type": "NewsMediaOrganization",
  "@id": `${d.sitio}/#organizacion`,
  name: config.nombre,
  alternateName: "Novedades Sucumbios",
  slogan: config.lema,
  url: d.sitio + "/",
  logo: { "@type": "ImageObject", url: d.abs("/assets/logo-512.png"), width: 512, height: 512 },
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
  const texto = d.vivo ? `En vivo ahora: ${e(d.vivo.titulo)}` : d.proxima ? `Próxima transmisión: ${e(d.proxima.titulo)} · ${e(fechaLarga(d.proxima.programada_para))}` : "Novedades Sucumbíos en vivo";
  return `<a class="banda-vivo" href="/en-vivo"><span class="envoltura banda-vivo-fila"><span class="punto" aria-hidden="true"></span><strong>${texto}</strong><span class="banda-vivo-ver">${d.vivo ? "Ver ahora" : "Ver transmisiones"}</span></span></a>`;
}

/* ---------------- Portada ---------------- */
paginas.get("/", async (c) => {
  const b = base(c.env);
  const pagina = Math.max(1, Number(c.req.query("pagina")) || 1);
  const [d, cabecera, total] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} ORDER BY destacada DESC, publicada_en DESC LIMIT 3`),
    b.uno(`SELECT COUNT(*) AS n FROM noticias WHERE ${PUBLICADAS}`),
  ]);
  const excluir = cabecera.map((n) => n.id);
  while (excluir.length < 3) excluir.push(0);
  const [lista, ...porSeccion] = await Promise.all([
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND id NOT IN (?, ?, ?) ORDER BY publicada_en DESC LIMIT ? OFFSET ?`, ...excluir, POR_PAGINA, (pagina - 1) * POR_PAGINA),
    ...(pagina === 1 ? config.secciones.filter((s) => s !== "Actualidad").map((s) =>
      b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND seccion = ? ORDER BY publicada_en DESC LIMIT 3`, s)) : []),
  ]);
  registrarVisita(c, "/");
  const [principal, ...secundarias] = cabecera;
  const bloquesSeccion = config.secciones.filter((s) => s !== "Actualidad")
    .map((s, i) => ({ s, lista: porSeccion[i] || [] })).filter((x) => x.lista.length).slice(0, 4);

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
    ${pagina === 1 && d.vivo ? bloqueVivo(d.vivo) : ""}
    ${pagina === 1 && principal ? `<section class="envoltura destacadas" aria-label="Noticias destacadas">
      <article class="destacada">
        <a class="destacada-foto" href="${urlNoticia(principal)}" tabindex="-1" aria-hidden="true">${foto(principal, { prioridad: true })}${principal.video ? '<span class="sello-video">Video</span>' : ""}</a>
        ${antetitulo(principal)}
        <h2 class="destacada-titulo"><a href="${urlNoticia(principal)}">${e(principal.titulo)}</a></h2>
        ${principal.resumen ? `<p class="destacada-resumen">${e(principal.resumen)}</p>` : ""}
        <p class="tarjeta-meta">${tiempo(principal.publicada_en)}</p>
      </article>
      <div class="destacadas-lado">${secundarias.map((n) => tarjeta(n, { encabezado: "h2" })).join("")}</div>
    </section>` : pagina > 1 ? `<div class="envoltura cabeza-seccion"><p class="titulo-seccion">Noticias de Sucumbíos <small>Página ${pagina}</small></p></div>` : ""}
    <div class="envoltura">${anuncio("cabecera")}</div>
    <div class="envoltura columnas">
      <section aria-labelledby="ultimas">
        <h2 id="ultimas" class="titulo-bloque">Últimas noticias</h2>
        ${rejilla(lista, "Todavía no hay más noticias publicadas.")}
        ${paginacion("/", pagina, Math.max(0, total.n - 3))}
      </section>
      ${lateral(d)}
    </div>
    ${pagina === 1 ? bandaVivo(d) : ""}
    ${pagina === 1 ? `<section class="franja" aria-label="Publicidad">${anuncio("franja")}</section>` : ""}
    ${bloquesSeccion.map(({ s, lista: l }) => `<section class="envoltura bloque-seccion" aria-labelledby="sec-${slug(s)}">
      <div class="bloque-cabeza"><h2 id="sec-${slug(s)}" class="titulo-bloque">${e(s)}</h2><a href="${urlSeccion(s)}">Ver todo</a></div>
      <div class="tarjetas tarjetas--tres">${l.map((n) => tarjeta(n)).join("")}</div>
    </section>`).join("")}
  ${pie(d)}`);
});

paginas.get("/index.html", (c) => c.redirect("/", 301));

/* ---------------- Listados por cantón y por sección ---------------- */
async function listado(c, { titulo, descripcion, raiz, filtro, valor, actual }) {
  const b = base(c.env);
  const pagina = Math.max(1, Number(c.req.query("pagina")) || 1);
  const [d, noticias, total] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND ${filtro} = ? ORDER BY publicada_en DESC LIMIT ? OFFSET ?`, valor, POR_PAGINA, (pagina - 1) * POR_PAGINA),
    b.uno(`SELECT COUNT(*) AS n FROM noticias WHERE ${PUBLICADAS} AND ${filtro} = ?`, valor),
  ]);
  registrarVisita(c, raiz);
  return html(c, `${cabeza(d, {
    titulo: titulo + (pagina > 1 ? `, página ${pagina}` : ""), descripcion,
    canonica: pagina > 1 ? `${raiz}?pagina=${pagina}` : raiz,
    jsonld: [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: d.sitio + "/" },
      { "@type": "ListItem", position: 2, name: valor, item: d.sitio + raiz },
    ] }],
  })}
<body class="listado">
  ${encabezado(d, actual)}
  <main id="contenido">
    <div class="envoltura cabeza-seccion">
      <nav class="migas" aria-label="Estás en"><a href="/">Inicio</a><span aria-hidden="true">/</span><span>${e(valor)}</span></nav>
      <h1 class="titulo-seccion">${e(titulo)}</h1>
    </div>
    <div class="envoltura">${anuncio("cabecera")}</div>
    <div class="envoltura columnas">
      <section aria-label="Noticias">
        ${rejilla(noticias, `Todavía no hay noticias en esta sección. <a href="/">Ver todas las noticias</a>`)}
        ${paginacion(raiz, pagina, total.n)}
      </section>
      ${lateral(d)}
    </div>
  ${pie(d)}`);
}

paginas.get("/canton/:canton", async (c) => {
  const canton = cantonDeSlug(c.req.param("canton"));
  if (!canton) return noEncontrada(c);
  const titulo = canton === "Provincia" ? "Noticias de toda la provincia" : `Noticias de ${canton}`;
  return listado(c, { titulo, valor: canton, filtro: "canton", actual: canton, raiz: urlCanton(canton),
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
  registrarVisita(c, "/en-vivo");
  const v = d.vivo;
  const evento = (t) => ({
    "@context": "https://schema.org", "@type": "VideoObject", name: t.titulo, description: t.descripcion || t.titulo,
    thumbnailUrl: d.abs("/assets/portada.jpg"), uploadDate: t.inicio || t.creado_en, embedUrl: t.enlace,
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
    <div class="envoltura cabeza-seccion">
      <nav class="migas" aria-label="Estás en"><a href="/">Inicio</a><span aria-hidden="true">/</span><span>En vivo</span></nav>
      ${v ? `<span class="vivo-sello vivo-sello--grande"><span class="punto" aria-hidden="true"></span>En vivo ahora</span>
      <h1 class="titulo-seccion">${e(v.titulo)}</h1>` : `<h1 class="titulo-seccion">Transmisiones en vivo</h1>`}
    </div>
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
      <p>${d.proxima ? `La próxima transmisión es <strong>${e(d.proxima.titulo)}</strong>, el ${e(fechaLarga(d.proxima.programada_para))}.` : "Ahora mismo no estamos transmitiendo."} Cuando salgamos en vivo, la transmisión aparece aquí y en la portada.</p>
      <div class="vivo-acciones">
        <a class="boton boton--fb" href="${config.facebook}" target="_blank" rel="noopener">Seguir en Facebook para recibir el aviso</a>
        <a class="boton boton--linea" href="${config.telegram}" target="_blank" rel="noopener">Avisos por Telegram</a>
      </div>
    </div>`}
    ${programadas.length && v ? `<section class="envoltura vivo-lista"><h2 class="titulo-bloque">Próximas transmisiones</h2><ul>${programadas.map((t) => `<li><strong>${e(t.titulo)}</strong> <span>${e(fechaLarga(t.programada_para))}</span></li>`).join("")}</ul></section>` : ""}
    ${anteriores.length ? `<section class="envoltura vivo-anteriores" aria-labelledby="anteriores"><h2 id="anteriores" class="titulo-bloque">Transmisiones anteriores</h2>
      <div class="vivo-anteriores-grid">${anteriores.map((t) => `<article>
        <div class="medio medio--video">${reproductor(t.enlace, t.titulo, { perezoso: true })}</div>
        <h3>${e(t.titulo)}</h3><p class="tarjeta-meta">${tiempo(t.inicio || t.creado_en)}</p></article>`).join("")}</div></section>` : ""}
    <div class="envoltura">${anuncio("cabecera")}</div>
  ${pie(d)}`);
});

/* ---------------- Detalle de noticia ---------------- */
function videoHtml(n) {
  if (!n.video) return "";
  if (idYoutube(n.video) || /facebook\.com|fb\.watch/.test(n.video)) return `<div class="medio medio--video">${reproductor(n.video, n.titulo, { perezoso: true })}</div>`;
  return `<div class="medio medio--video"><video controls playsinline preload="metadata"${n.imagen ? ` poster="${e(n.imagen)}"` : ""} src="${e(n.video)}"></video></div>`;
}

function insertarAnuncio(cuerpo) {
  let cuenta = 0;
  const conAnuncio = cuerpo.replace(/<\/p>/g, (m) => (++cuenta === 2 ? m + anuncio("entreNoticias", "entre") : m));
  return cuenta >= 2 ? conAnuncio : cuerpo + anuncio("entreNoticias", "entre");
}

function compartir(d, n) {
  const enlace = d.abs(urlNoticia(n));
  const url = encodeURIComponent(enlace);
  const texto = encodeURIComponent(n.titulo);
  return `<div class="compartir" aria-label="Compartir esta noticia">
    <a class="compartir-wa" href="https://wa.me/?text=${texto}%20${url}" target="_blank" rel="noopener">WhatsApp</a>
    <a class="compartir-fb" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener">Facebook</a>
    <a class="compartir-tg" href="https://t.me/share/url?url=${url}&text=${texto}" target="_blank" rel="noopener">Telegram</a>
    <button type="button" class="compartir-copiar" data-url="${e(enlace)}">Copiar enlace</button>
  </div>`;
}

paginas.get("/noticia/:slug", async (c) => {
  const b = base(c.env);
  const n = await b.uno("SELECT n.*, u.nombre AS autor FROM noticias n LEFT JOIN usuarios u ON u.id = n.autor_id WHERE n.slug = ?", c.req.param("slug"));
  const visible = n && n.estado === "publicada" && new Date(n.publicada_en) <= new Date();
  if (!n || (!visible && !c.get("usuario"))) return noEncontrada(c);
  if (visible) registrarVisita(c, urlNoticia(n), n.id);

  const [d, relacionadas] = await Promise.all([
    comunes(c),
    b.todos(`SELECT * FROM noticias WHERE ${PUBLICADAS} AND id != ? ORDER BY (seccion = ?) + (canton = ?) DESC, publicada_en DESC LIMIT 6`, n.id, n.seccion, n.canton),
  ]);
  const galeria = JSON.parse(n.galeria || "[]");
  const cuerpo = insertarAnuncio(textoAHtml(n.contenido || n.resumen));
  const descripcion = textoPlano(n.resumen || n.contenido, 158);
  const medio = n.video ? videoHtml(n) : n.imagen
    ? `<figure class="medio"><img src="${e(n.imagen)}" alt="${e(n.imagen_texto || n.titulo)}" fetchpriority="high">${n.imagen_texto ? `<figcaption>${e(n.imagen_texto)}</figcaption>` : ""}</figure>`
    : "";
  const actualizada = new Date(n.actualizada_en) - new Date(n.publicada_en) > 60e3;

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
        image: [d.abs(n.imagen || "/assets/portada.jpg")],
        datePublished: n.publicada_en, dateModified: n.actualizada_en, articleSection: n.seccion, keywords: [n.canton, "Sucumbíos", n.seccion].join(", "), inLanguage: "es-EC",
        contentLocation: { "@type": "Place", name: `${n.canton}, Sucumbíos, Ecuador` },
        author: n.autor ? { "@type": "Person", name: n.autor } : { "@type": "Organization", name: config.nombre, url: d.sitio + "/" },
        publisher: { "@type": "NewsMediaOrganization", name: config.nombre, logo: { "@type": "ImageObject", url: d.abs("/assets/logo-512.png") } },
        ...(n.video && n.video.startsWith("/subidas/") ? { video: { "@type": "VideoObject", name: n.titulo, description: descripcion,
          contentUrl: d.abs(n.video), thumbnailUrl: d.abs(n.imagen || "/assets/portada.jpg"), uploadDate: n.publicada_en } } : {}) },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Inicio", item: d.sitio + "/" },
        { "@type": "ListItem", position: 2, name: n.seccion, item: d.sitio + urlSeccion(n.seccion) },
        { "@type": "ListItem", position: 3, name: n.titulo },
      ] },
    ],
  })}
<body class="detalle">
  ${encabezado(d, n.seccion)}
  <main id="contenido">
    ${!visible ? `<p class="aviso-borrador envoltura">Vista previa: esta noticia ${n.estado === "borrador" ? "es un borrador" : "está programada"} y el público todavía no la ve.</p>` : ""}
    <article class="articulo">
      <header class="envoltura articulo-cabeza">
        <nav class="migas" aria-label="Estás en"><a href="/">Inicio</a><span aria-hidden="true">/</span><a href="${urlSeccion(n.seccion)}">${e(n.seccion)}</a><span aria-hidden="true">/</span><a href="${urlCanton(n.canton)}">${e(n.canton)}</a></nav>
        <h1>${e(n.titulo)}</h1>
        ${n.resumen ? `<p class="articulo-resumen">${e(n.resumen)}</p>` : ""}
        <div class="articulo-meta">
          ${n.urgente ? '<span class="sello-urgente">Última hora</span>' : ""}
          <span>${n.autor ? `Por <strong>${e(n.autor)}</strong> · ` : ""}${tiempo(n.publicada_en)}</span>
          ${actualizada ? `<span>Actualizada: <time datetime="${e(n.actualizada_en)}">${e(fechaLarga(n.actualizada_en))}</time></span>` : ""}
        </div>
        ${compartir(d, n)}
      </header>
      <div class="envoltura columnas">
        <div class="articulo-principal">
          ${medio ? `<div class="articulo-medio">${medio}</div>` : ""}
          <div class="articulo-cuerpo">
            ${cuerpo}
            ${n.video && n.imagen ? `<figure class="medio medio--secundario"><img src="${e(n.imagen)}" alt="${e(n.imagen_texto || n.titulo)}" loading="lazy">${n.imagen_texto ? `<figcaption>${e(n.imagen_texto)}</figcaption>` : ""}</figure>` : ""}
            ${galeria.length ? `<section class="galeria" aria-label="Galería de fotos"><h2>Fotos</h2><div class="galeria-grid">${galeria.map((g, i) => `<a href="${e(g)}" data-galeria="${i}"><img src="${e(g)}" alt="Foto ${i + 1} de ${galeria.length}" loading="lazy"></a>`).join("")}</div></section>` : ""}
            ${n.enlace_facebook ? `<p class="articulo-fb"><a class="boton boton--fb" href="${e(n.enlace_facebook)}" target="_blank" rel="noopener">Comentar en Facebook</a></p>` : ""}
            ${compartir(d, n)}
          </div>
        </div>
        ${lateral(d)}
      </div>
    </article>
    <div class="envoltura">${anuncio("cabecera")}</div>
    ${relacionadas.length ? `<section class="envoltura bloque-seccion" aria-labelledby="relacionadas"><h2 id="relacionadas" class="titulo-bloque">Más noticias</h2>
      <div class="tarjetas tarjetas--tres">${relacionadas.map((r) => tarjeta(r)).join("")}</div></section>` : ""}
  ${pie(d)}`);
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
  ${encabezado(d, "-")}
  <main id="contenido">
    <div class="envoltura cabeza-seccion">
      <h1 class="titulo-seccion">${termino ? `Resultados para “${e(termino)}”` : "Buscar noticias"}</h1>
      <form class="buscador buscador--grande" action="/buscar" role="search"><label class="oculto" for="q2">Buscar noticias</label>
        <input id="q2" name="q" type="search" value="${e(termino)}" placeholder="Escribe un tema, un lugar o un nombre"><button class="boton boton--verde">Buscar</button></form>
    </div>
    <div class="envoltura columnas">
      <section aria-label="Resultados">${termino ? rejilla(resultados, `No encontramos noticias con “${e(termino)}”. Prueba con otra palabra.`) : ""}</section>
      ${lateral(d)}
    </div>
  ${pie(d)}`);
});

/* ---------------- Fotos y videos: están en el VPS ---------------- */
paginas.get("/subidas/*", (c) => {
  const destino = enMedia(c.env, new URL(c.req.url).pathname);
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
  background_color: "#FFFFFF", theme_color: "#103D30",
  icons: [{ src: "/assets/favicon.png", sizes: "192x192", type: "image/png" }, { src: "/assets/logo-512.png", sizes: "512x512", type: "image/png" }],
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
      <h1>Esta página no existe o la noticia fue retirada</h1>
      <p>Revisa el enlace o vuelve a la portada para ver lo último de la provincia.</p>
      <a class="boton boton--verde" href="/">Ir a la portada</a>
    </section>
    <section class="envoltura bloque-seccion" aria-label="Lo último"><h2 class="titulo-bloque">Lo último</h2><div class="tarjetas tarjetas--tres">${recientes.map((n) => tarjeta(n)).join("")}</div></section>
  ${pie(d)}`, 404);
}
