# Changelog

## v1.0.3 — 28 nov 2026
- Pitch: cada diapositiva ya explica con imagen lo que dice. Nuevas imágenes en `img/`: diapositiva 2 (impacto: pueblo al atardecer con turbinas), 3 (el modelo: el viento fluyendo hacia las aspas), 5 (los datos: capas de viento y relieve sobre el territorio) y 9 (antes/después en una sola imagen partida). Todas con pie de ilustración conceptual.
- Diapositiva 2 ahora es la del impacto: tres cifras en vivo (MWh al año, hogares con luz, t de CO₂ evitadas) + la comparación inversión vs ahorro; el guion explica la importancia para la región y el contrapeso honesto (hoy el viento no alcanza). La tira genérica de cifras se quitó de esa diapositiva.
- Diapositiva 5: tira de las cuatro fuentes con cifras en vivo (GWA, ERA5, CEM, ρ).
- Diapositiva 9 reorganizada: el mapa en vivo ya no va ahí (se cortaba y desordenaba la diapositiva; el mapa sigue en Simulador y Demo); la imagen partida muestra el antes/después y el teporingo queda en una tira con el texto de fauna.
- Imágenes en tamaño chico en las diapositivas con más contenido (2, 3, 5, 9, 10) para que nada se corte en pantalla.

## v1.0.2 — 28 nov 2026
- Pitch super wow: imágenes en las diapositivas 1 (portada: aerogeneradores con el Izta-Popo), 9 (teporingo) y 10 (torre de medición), cada una con su pie que aclara que es una ilustración conceptual; barra de progreso ámbar (diapositiva x/10) y entrada animada de cada diapositiva. Las imágenes también salen en el PDF de diapositivas. Las imágenes reales del sitio siguen siendo el satélite Esri del simulador.
- Las imágenes se guardan en `img/` y el service worker las incluye en caché (v1.0.2).

## v1.0.1 — 28 nov 2026
- Las aspas giran a velocidad proporcional al viento de cada turbina (2D: ω = v · 1.6, ~1 vuelta/s a 4.2 m/s; 3D: ω = v · 1.2) y una aspa es ámbar para que el giro se vea desde lejos.
- El pitch muestra las cifras y el mapa solo en la diapositiva que les toca (cifras en 2 y 7; mapa en 4, 6 y 9; portada, datos, viabilidad y petición van limpias), como pide el docente.
- La ubicación de las turbinas queda explicada en el README: el optimizador no toma las 6 celdas con más viento, sino las 6 que más producen juntas (las 6 con más viento pierden 79 MWh/año por estelas).

## v1.0.0 — 28 nov 2026
- Weibull k = 1.7 como base (ERA5 1.698; GWC 1.69–1.72); k = 2.0 queda como sensibilidad conservadora (fila en Viabilidad; se revierte cambiando una línea en `js/modelo.js`).
- Base ρ ≈ 0.91 en toda la app; 1.225 solo como comparación a nivel del mar.
- Todas las cifras recalculadas: 6 turbinas = 2,401 MWh/año, FP 6.28 %, LCOE 9.16, recuperación 124 años, 1,066 t CO₂, 1,334 hogares.
- Tabla fija por número de turbinas regenerada; guiones y tarjeta Antes/después ahora se calculan en vivo.
- Recuperación cerca del límite se muestra con 2 decimales (Optimista: 20.03 años, no pasa).
- Correcciones de la auditoría (C1–C9, M1–M10): veredicto con los tres criterios, conteos de fauna retirados, turbina a ~408 m de la escuela señalada.
- Pitch enriquecido: barra de viento (3), barras por turbina (7), criterios con ✔/❌ (8), inversión vs ahorro (2), petición con contacto visible (10).
- Demo en vivo desde un diseño al azar y botón «Volver al pitch» que conserva diapositiva y reloj.
- Repositorio listo para GitHub: LICENSE, .gitignore, rutas relativas, `tools/verificar.js`.
