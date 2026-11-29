export const config = {
  nombre: "Novedades Sucumbíos",
  descripcion: "Noticias de Nueva Loja, Lago Agrio, Shushufindi, Cascales, Putumayo, Cuyabeno y toda la provincia de Sucumbíos.",
  facebook: "https://www.facebook.com/novedadessucumbios",
  telegram: "https://t.me/novedadessucumbios",
  tiktok: "https://www.tiktok.com/@novedadesucumbio",
  correo: "sucumbiosaldia1@gmail.com",
  seguidores: "763K",
  lema: "La voz de nuestra Amazonía",
  voz: "Tratamos de ser la voz de muchos.",
  secciones: ["Actualidad", "Seguridad", "Política", "Economía", "Deportes", "Comunidad"],
  cantones: ["Lago Agrio", "Shushufindi", "Cascales", "Gonzalo Pizarro", "Putumayo", "Sucumbíos", "Cuyabeno", "Provincia"],
  /* Identidad gráfica de cada cantón: color, motivo del dibujo y una línea que lo presenta */
  identidad: {
    "Lago Agrio": { color: "#B4531A", motivo: "lago", lema: "Nueva Loja, la capital provincial" },
    "Shushufindi": { color: "#3F7D20", motivo: "palma", lema: "Tierra de petróleo y palma" },
    "Cascales": { color: "#1E6A8A", motivo: "rio", lema: "El Dorado de Cascales y sus ríos" },
    "Gonzalo Pizarro": { color: "#8A3B2E", motivo: "volcan", lema: "Lumbaquí y la tierra del Reventador" },
    "Putumayo": { color: "#0F766E", motivo: "canoa", lema: "Puerto El Carmen, a orillas del Putumayo" },
    "Sucumbíos": { color: "#5B4B8A", motivo: "montana", lema: "La Bonita y la parte alta de la provincia" },
    "Cuyabeno": { color: "#B03A68", motivo: "laguna", lema: "Lagunas, reserva y comunidades" },
    "Provincia": { color: "#103D30", motivo: "hoja", lema: "Todo lo que pasa en Sucumbíos" },
  },
};

/** Dirección pública del sitio: la variable SITIO_URL o, en pruebas, el host de la solicitud */
export function sitio(c) {
  const url = new URL(c.req.url);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname.endsWith(".workers.dev")) return url.origin;
  return (c.env.SITIO_URL || url.origin).replace(/\/$/, "");
}
