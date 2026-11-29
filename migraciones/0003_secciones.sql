-- Cada noticia pertenece a una sección temática (además de su cantón)
ALTER TABLE noticias ADD COLUMN seccion TEXT NOT NULL DEFAULT 'Actualidad';
CREATE INDEX noticias_seccion ON noticias(seccion, publicada_en DESC);

-- Secciones para las noticias de ejemplo
UPDATE noticias SET seccion = 'Política' WHERE slug = 'motocaravana-recorre-las-principales-calles-de-nueva-loja';
UPDATE noticias SET seccion = 'Economía' WHERE slug IN ('mercado-municipal-amplia-su-horario-los-fines-de-semana', 'precio-del-cacao-sube-y-productores-esperan-una-mejor-cosecha');
UPDATE noticias SET seccion = 'Comunidad' WHERE slug IN ('corte-de-energia-programado-para-el-martes-en-sectores-de-cascales', 'estudiantes-de-putumayo-ganan-feria-provincial-de-ciencias', 'comunidades-de-cuyabeno-reciben-brigada-medica-gratuita');
UPDATE noticias SET seccion = 'Deportes' WHERE slug = 'campeonato-barrial-la-final-se-juega-este-domingo-en-el-estadio';
