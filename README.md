# Parque Eólico Atlautla — Simulador (Ejercicio 20)

## Objetivo
Ubicar aerogeneradores en Atlautla, Estado de México, para maximizar la potencia total (y con ello el factor de planta) y reducir el LCOE (costo nivelado de energía).

**Resultado honesto:** es un sitio de viento bajo. Con 6 turbinas genéricas de 727 kW y la densidad estimada del sitio (ρ ≈ 0.91 kg/m³, ERA5 + CEM 4.0): ≈ 2,401 MWh/año, factor de planta ≈ 6.28 %, LCOE ≈ 9.16 MXN/kWh frente a un precio supuesto de 2.00, recuperación ≈ 124 años, 1,066 t CO₂/año, 1,334 hogares, inversión ≈ 157.11 millones MXN (Weibull k = 1.7). **No es viable:** no pasa ninguno de los tres criterios (FP ≥ 20 %, LCOE ≤ 2.00, recuperación ≤ 20 años); se necesitarían ≈ 6.55 m/s de media y hay 4.02. A nivel del mar (ρ = 1.225) serían 3,177 MWh/año, 8.31 % y 6.92 MXN/kWh; esa cifra es solo la comparación. **La propuesta es medir el viento 12 meses, no construir.** Con k = 2.0 (sensibilidad conservadora) sería 2,018 MWh/año, 5.28 %, 10.90 MXN/kWh.

## Datos reales (paquete `Paquete_datos_iniciales_Atlautla.zip`)
- Global Wind Atlas 4.0, 100 m, malla 11×11: media 4.0157, mediana 4.0211, desviación (poblacional) 0.1008, mínimo 3.7576, máximo 4.2111 m/s.
- ERA5, **solo 2023-01-01**, 96 registros, 4 puntos a 0.25°: media 2.189 m/s. **No es climatología y no se promedia con GWA.**
- Capa de 10 m excluida: hay `u10` pero falta `v10`.
- Polígono: `data/area.geojson`.
- `data/*.csv` y `area.geojson` son copias exactas. `wind_grid_11x11.json` es la matriz a 4 decimales. La app usa los mismos valores embebidos en `js/datos.js`.

**Nota sobre dimensiones:** 0.0025° equivale a ≈ 263 m (E-O) × 278 m (N-S), así que la malla mide ≈ 2.89 × 3.06 km, no exactamente 2.75 × 2.75 km (eso sale de suponer 250 m nominales). La app usa las distancias calculadas a partir de las coordenadas.

## Cómo ejecutar
1. Descomprima y abra la carpeta en Visual Studio Code.
2. Instale la extensión **Live Server**.
3. Clic derecho en `index.html` → *Open with Live Server*.

Leaflet, Chart.js y Three.js se cargan por CDN (jsDelivr, con respaldo en unpkg). Sin internet y sin caché previa funcionan el mapa 2D propio y las gráficas propias; no la vista 3D.

## Vistas
- **Inicio:** 4 cifras clave y miniatura.
- **Mapa 2D:** toque agrega, arrastre mueve, doble toque elimina (queda mínimo 1; «Limpiar» vacía). Capas, parámetros, rosa de vientos, optimización paso a paso.
- **3D:** órbita, zoom, paneo, 4 cámaras, mismas acciones sobre el terreno, captura PNG. La altura del terreno es **velocidad de viento, no relieve**; el botón **Relieve real** cambia a la elevación verdadera del CEM 4.0 (exagerada ×3).
- **Modelo:** fórmulas, curva, Weibull, P(x,y), ∇P, validación, tabla de 121 píxeles.
- **Tiempo ERA5:** 24 horas, rosa y potencia horaria.
- **Resultados:** KPIs, tornado, escenarios, comparador, «¿qué pasaría si?», energía por turbina, resultados por número de turbinas, viabilidad, especies, antes/después, temporadas y exportación.
- **Modo Presentación:** pitch de 10 diapositivas como máximo, temporizador de 5 min, con guion y demostración en vivo; flechas del teclado y Esc. Cada diapositiva lleva su imagen (portada con el Izta-Popo, impacto del pueblo al atardecer, el modelo con el viento, los datos en capas, antes/después, teporingo, torre de medición), barra de progreso y entrada animada por diapositiva. La diapositiva 2 es la del impacto para la región (energía, hogares, CO₂, todo en vivo). **Presentación de resultados:** 6 diapositivas solo con los resultados, sin temporizador. **Pitch 5 diapositivas:** la versión corta que se presenta (5 diapositivas, 1 min cada una: portada, por qué importa, solución, resultados y viabilidad, demo en vivo), con los mismos videos y cifras en vivo; el pitch de 10 queda guardado en «Modo Presentación».
- **Imágenes y videos del pitch (`img/`, `video/`):** son ilustraciones conceptuales para la presentación (el parque aún no existe); las imágenes reales del sitio son el satélite Esri del simulador. Videos: `video/parque-eolico.mp4` (Wikimedia Commons, CC BY-SA 4.0, Cjp24) y `video/turbina.mp4` (Wikimedia Commons, CC0).

## Modelo matemático
| Concepto | Implementación |
|---|---|
| Potencia | `P = ½ρA·Cp·v³`, tope en nominal; 0 si v < 3 o v > 25 m/s |
| Aerogenerador | Genérico tipo NREL (no comercial): D = 50 m, Cp = 0.35, nominal a 12 m/s = 727 kW, ρ del sitio ≈ 0.91 (1.225 solo como comparación a nivel del mar) |
| Weibull | k = 1.7 (base: ajuste ERA5 1.698, GWC 1.69–1.72; k = 2.0 es la sensibilidad conservadora), `c = v̄/Γ(1+1/k)`; potencia media `∫P(v)f(v)dv` |
| Altura | `v(h) = v100·(h/100)^α`, α = 0.20 |
| Estela | Jensen, Ct = 0.8, kw = 0.075, traslape de áreas, suma cuadrática; 5 direcciones en ±20° |
| Objetivo | `max Σ E[P(v(x_i,y_i))]` con estela |
| Optimización | Ascenso discreto (mejor movimiento de una turbina) + segundo arranque voraz |
| Gradiente | Diferencias centrales (unilaterales en bordes), kW por 100 m |
| Integral | `Σ ½ρv³ΔS` ≈ 351 MW sobre 8.84 km²: índice del recurso, **no** potencia extraíble |
| Energía | `8760·η·ΣE[P]` |
| LCOE | `(Inversión·FRC + O&M)/Energía` |

**Función objetivo:** el planteamiento es `Σ P(v_i)`. Como el dato es una velocidad *media* y P depende de v³, se usa la esperanza con Weibull; `P(v media)` se muestra aparte (tabla en «Modelo»). Evaluar solo en la media daría aproximadamente la mitad.

**∇P = 0:** en una malla acotada y discreta, la app se detiene cuando ningún movimiento de una turbina mejora el total. Es un óptimo local; no garantiza el global. El máximo del campo está en el borde noroeste, donde el gradiente continuo no se anula.

### Por qué el diseño optimizado pone las turbinas ahí
El optimizador (voraz + ascenso discreto) maximiza la energía **total**, no el viento de cada turbina por separado. El diseño de 6 turbinas es: (0,0) 4.211, (2,0) 4.207, (7,3) 4.199, (3,1) 4.169, (7,2) 4.162 y (7,4) 4.154 m/s — las del noroeste y el oeste, donde hay más viento.
¿Por qué no simplemente las 6 celdas con más viento? Las 6 con más viento serían (0,0), (2,0), (7,3), (1,0), (0,1) y (4,0), pero con el viento dominante desde 210° (suroeste) las estelas van hacia el noreste: (1,0) quedaría detrás de (2,0) y (0,1) detrás de (0,0), y perderían energía. Comprobado con el propio modelo: las 6 con más viento dan 2,322 MWh/año con 3.89 % de pérdida por estela, mientras el diseño optimizado da **2,401 MWh/año con 0.00 % de pérdida por estela** (79 MWh/año más). Cada turbina del diseño tiene 0.00 % de estela. La separación mínima es 5 diámetros (250 m); el par más cercano del diseño está a 263 m ((7,2)–(7,3)).

## Supuestos — por validar
D 50 m · altura 100 m · dirección dominante 210° (tomada de un solo día) · k = 1.7 (k = 2.0 como sensibilidad) · α = 0.20 · Ct, kw · pérdidas 10 % · inversión 2,000 USD/kW · O&M 45 USD/kW-año · descuento 10 % · 20 años · 18 MXN/USD · precio 2.00 MXN/kWh · hogar 1,800 kWh/año · ubicación de la escuela: Universidad Politécnica de Atlautla, Carretera Atlautla-Ozumba No. 12, Barrio San Jacinto, C.P. 56970 (lat 19.0347, lon -98.7869; coordenadas públicas aproximadas, verificar en Google Maps) · ρ del sitio ≈ 0.91 (estimada) · escenarios.

Factor de emisión: 0.444 tCO₂e/MWh, **verificado** (Aviso del Factor de Emisión del Sistema Eléctrico Nacional 2024, 28 feb 2025: https://www.gob.mx/cms/uploads/attachment/file/981194/aviso_fesen_2024.pdf).

La recuperación es simple (inversión / (ahorro − O&M)), sin descontar. Con ρ ≈ 0.91 no se recupera en la vida útil (≈ 124 años).

## Limitaciones
- La densidad del sitio es ρ ≈ 0.91 (estimada con ERA5 1,272 h + CEM 4.0); a nivel del mar (ρ = 1.225) la energía sería ≈ 32 % mayor.
- El relieve real (CEM 4.0) está incorporado en la vista 3D. No se evaluaron uso de suelo, zona urbana, distancias a casas, ruido, aves (falta el estudio de campo), ceniza volcánica, red eléctrica, tenencia ni permisos. El modelo no tiene zonas de exclusión: la turbina más cercana a la escuela quedaría a unos 408 m.
- GWA es un modelo, no una medición en sitio.
- La vista horaria aplica el viento regional ERA5 a todas las turbinas: es ilustrativa.

## Verificar los números
```bash
node --check js/app.js && node --check js/modelo.js   # sintaxis
node tools/verificar.js 1.7                            # recalcula energía, FP, LCOE, por turbina y por número (k = 1.7)
node tools/verificar.js 2.0                            # sensibilidad conservadora
```
Semilla fija 2026 (`Modelo.SEMILLA`). Los resultados salen solo de `js/datos.js` y `js/modelo.js`; no hay datos personales ni claves.

## Publicar en GitHub Pages
Todas las rutas locales son relativas (`manifest.json`, `sw.js`, `css/`, `js/`, `data/`), así que funciona en `usuario.github.io/parque-eolico-atlautla/`. Leaflet, Chart.js y Three.js se cargan por CDN.

## Ruta a móvil
Ya es una PWA básica (manifest + service worker, red primero). Pendiente: probar en celular real y añadir captura de pantalla al manifest.

## Validación
v = 0, 2 y 26 m/s → 0 kW; media de la malla = 4.0157; la vista «Modelo» muestra un error visible si algo no coincide.

## Exportación
CSV de resultados y de la malla, PNG de tornados y vista 3D, reporte y diapositivas del pitch (10 o 5, según el pitch abierto) con *Imprimir → Guardar como PDF*.

## Cómo abrir la demo (2 minutos)
1. (0:00) Inicio: «4.02 m/s: es viento bajo y lo decimos de entrada».
2. (0:20) Mapa 2D: «Aleatoria» y luego «Optimizar automáticamente»; las turbinas buscan el noroeste y la gráfica sube hasta estabilizarse.
3. (0:55) Arrastre una turbina junto a otra: aparece en rojo (restricción).
4. (1:10) 3D: «Vista aérea» y «Vista desde la escuela»; aclare que la altura es viento (o «Relieve real» para la elevación verdadera).
5. (1:35) Resultados: LCOE contra precio y velocidad necesaria para 20 % (6.72 m/s con ρ ≈ 0.91).
6. (1:50) Cierre: pida la campaña de medición.

### Tres frases para la presidenta municipal
1. «Con los datos disponibles, el viento en esta zona es bajo y hoy un parque eólico no se pagaría».
2. «Antes de gastar en turbinas, conviene medir el viento aquí durante al menos 12 meses».
3. «Le pedimos apoyo para instalar esa medición y revisar juntos los resultados».

## Lista antes de presentar
- [ ] Consola (F12) sin errores, **con internet**.
- [ ] Aparecen mapa base, gráficas de Chart.js y vista 3D (no se probaron con las librerías reales al construirla).
- [ ] «Modelo → Validación» en verde: media 4.0157; casos límite en 0.
- [ ] Mover una turbina en 2D se refleja en 3D y viceversa.
- [ ] Aspas, partículas, reproductor y optimización se mueven.
- [ ] CSV, PNG y PDF se descargan.
- [ ] 2.189 m/s se presenta solo como el 1 de enero de 2023.
- [ ] Verificar el factor de emisión y los supuestos económicos.
- [x] Completar el contacto del pie de página. (Universidad Politécnica de Atlautla, Carretera Atlautla-Ozumba No. 12, Barrio San Jacinto, C.P. 56970 · Tel. (597) 976 11 30 · rectoria@upatlautla.edu.mx)

## Ruta a móvil (PWA / Capacitor)
**PWA:** publique la carpeta en un hosting HTTPS (por ejemplo GitHub Pages), ábrala en el teléfono y elija «Instalar» o «Agregar a inicio». Abra una vez con internet para guardar las librerías en caché.

**Capacitor:**
1. `npm init -y && npm i @capacitor/core && npm i -D @capacitor/cli`
2. Copie la app a una carpeta `www/`.
3. `npx cap init "Eólico Atlautla" mx.atlautla.eolico --web-dir=www`
4. `npm i @capacitor/android && npx cap add android && npx cap sync && npx cap open android`
5. Para funcionar sin conexión, descargue las librerías a `www/vendor/` y cambie las rutas en `cargarLibrerias()` (`js/app.js`). Para exportar archivos en el teléfono añada `@capacitor/filesystem` y `@capacitor/share`.

No cambian: `datos.js`, `modelo.js`, `mapa2d.js`, `vista3d.js`, estilos ni datos. Los scripts son módulos IIFE (no ES modules).

## Fuentes y licencia
[Global Wind Atlas](https://globalwindatlas.info) (CC BY 4.0) · [NREL](https://www.nrel.gov/wind/) · [Copernicus / ERA5](https://cds.climate.copernicus.eu) · [INEGI, Atlautla](https://www.inegi.org.mx/contenidos/app/mexicocifras/datos_geograficos/15/15015.pdf) · Videos del pitch: [parque eólico, Cjp24 (CC BY-SA 4.0)](https://commons.wikimedia.org/wiki/File:Wind_turbines,_E1-E6,_Pougny_(video).webm) y [turbina, MdeVicente (CC0)](https://commons.wikimedia.org/wiki/File:Aerogenerador_abla.webm) (Wikimedia Commons). Código bajo licencia MIT (`LICENSE`).
