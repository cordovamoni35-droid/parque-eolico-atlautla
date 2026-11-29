/* modelo.js — Física y cálculo. No toca el DOM (se puede probar con Node). */
(function (g) {
  'use strict';
  const D0 = g.Datos;
  const N = 11, SEMILLA = 2026;

  /* Parámetros editables. Todo lo marcado S es "Supuesto — por validar". */
  const BASE = {
    vMedia: D0.referencia.media, // GWA; editable solo para sensibilidad
    nTurb: 6,
    D: 50,          // diámetro de rotor (m) S
    hub: 100,       // altura de buje (m); los datos son a 100 m
    sepD: 5,        // separación mínima (en diámetros)
    dir: 210,       // dirección DESDE (grados) S: tomada de un solo día ERA5
    rho: 0.91,      // kg/m3: densidad ESTIMADA del sitio (ERA5 1,272 h + CEM 4.0, 28 nov 2026).
                    // 1.225 es el valor a nivel del mar y solo se usa como comparación.
    cp: 0.35, vIn: 3, vNom: 12, vOut: 25,
    alfa: 0.20,     // exponente ley de potencia S
    k: 1.7,         // forma de Weibull: BASE respaldada por datos (ERA5 oct–nov 2026 ajusta k = 1.698; GWC 1.69–1.72).
                    // k = 2.0 queda como SENSIBILIDAD CONSERVADORA (supuesto del modelo, no dato). Para revertir: cambiar esta línea a 2.0.
    ct: 0.8, kw: 0.075, // estela de Jensen S
    perdidas: 10,   // % disponibilidad, eléctricas, etc. S
    capexUSD: 2000, // USD/kW instalado S
    opexUSD: 45,    // USD/kW-año S
    tasa: 10,       // % descuento real S
    vida: 20,       // años S
    fx: 18,         // MXN por USD S
    precio: 2.0,    // MXN/kWh evitado S
    hogar: 1800,    // kWh/hogar-año S
    fe: 0.444       // tCO2e/MWh, SEN 2024 (verificado: Aviso FESEN 2024, 28 feb 2025)
  };

  /* ---------- geometría ---------- */
  const R = 6371008.8, RAD = Math.PI / 180;
  const lat0 = 19.0275, lon0 = -98.78;
  const MLAT = R * RAD, MLON = R * RAD * Math.cos(lat0 * RAD);
  const DX = D0.paso * MLON, DY = D0.paso * MLAT; // tamaño real del píxel (m)
  const CELDAS = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const lat = D0.latitudes[r], lon = D0.longitudes[c];
    CELDAS.push({ id: r * N + c, r, c, lat, lon, v: D0.matriz[r][c],
      x: (lon - lon0) * MLON, y: (lat - lat0) * MLAT });
  }
  const anillo = D0.area.geometry.coordinates[0];
  function dentroPoligono(lon, lat) {
    let d = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  const VALIDAS = CELDAS.filter(q => dentroPoligono(q.lon, q.lat)).map(q => q.id);
  const distancia = (a, b) => Math.hypot(CELDAS[a].x - CELDAS[b].x, CELDAS[a].y - CELDAS[b].y);

  /* ---------- estadística ---------- */
  function estadisticos() {
    const v = CELDAS.map(q => q.v), n = v.length;
    const media = v.reduce((a, b) => a + b, 0) / n;
    const o = [...v].sort((a, b) => a - b);
    return { n, media, mediana: o[(n - 1) / 2], min: o[0], max: o[n - 1],
      desv: Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / n) };
  }

  /* ---------- viento y potencia ---------- */
  const area = D => Math.PI * (D / 2) ** 2;
  /* Corrección tras la 1ª revisión (27 nov 2026): la potencia nominal es de placa y
     NO depende de la densidad del aire. Una turbina real sigue siendo de 727 kW a
     2,358 m de altitud; lo que baja con ρ es la potencia que entrega el viento,
     no su nominal. Por eso la nominal se define con la densidad de referencia
     (1.225 kg/m³, nivel del mar) y potencia(v) sí usa la ρ real del sitio. */
  const RHO_REF = 1.225;
  const potNominal = p => 0.5 * RHO_REF * area(p.D) * p.cp * p.vNom ** 3 / 1000; // kW, fija
  /* Curva de potencia genérica tipo NREL (kW). v = velocidad instantánea. */
  function potencia(v, p) {
    if (!(v >= p.vIn) || v > p.vOut) return 0;
    return Math.min(0.5 * p.rho * area(p.D) * p.cp * v ** 3 / 1000, potNominal(p));
  }
  /* Velocidad media local con corrección de altura y escala de sensibilidad. */
  const factorV = p => (p.vMedia / D0.referencia.media) * Math.pow(p.hub / 100, p.alfa);
  const vLocal = (id, p) => CELDAS[id].v * factorV(p);

  /* ---------- Weibull ---------- */
  function gamma(z) { // Lanczos
    if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    z -= 1;
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
    const t = z + 7.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }
  const escalaC = (media, k) => media / gamma(1 + 1 / k);
  const pdfWeibull = (v, k, c) => v <= 0 ? 0 : (k / c) * (v / c) ** (k - 1) * Math.exp(-((v / c) ** k));
  /* Potencia media (kW) = integral de P(v)·f(v) dv, por intervalos con probabilidad exacta. */
  function potenciaMedia(vm, p) {
    if (!(vm > 0)) return 0;
    const c = escalaC(vm, p.k), F = v => 1 - Math.exp(-((v / c) ** p.k)), h = 0.1;
    let s = 0;
    for (let v = p.vIn; v < p.vOut - 1e-9; v += h) {
      const b = Math.min(v + h, p.vOut);
      s += potencia((v + b) / 2, p) * (F(b) - F(v));
    }
    return s;
  }
  /* Velocidad media necesaria para un factor de planta objetivo (después de pérdidas, sin estela). */
  function velocidadParaFP(fp, p) {
    const f = v => potenciaMedia(v, p) * (1 - p.perdidas / 100) / potNominal(p);
    let a = 1, b = 14;
    if (f(b) < fp) return null;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) < fp) a = m; else b = m; }
    return b;
  }

  /* ---------- efecto estela (Jensen, traslape de áreas, suma cuadrática) ---------- */
  function traslape(d, R1, r) { // fracción del rotor (radio r) cubierta por la estela (radio R1)
    if (d >= R1 + r) return 0;
    if (d <= R1 - r) return 1;
    const a = Math.acos(Math.min(1, Math.max(-1, (d * d + r * r - R1 * R1) / (2 * d * r))));
    const b = Math.acos(Math.min(1, Math.max(-1, (d * d + R1 * R1 - r * r) / (2 * d * R1))));
    const k = 0.5 * Math.sqrt(Math.max(0, (-d + r + R1) * (d + r - R1) * (d - r + R1) * (d + r + R1)));
    return (r * r * a + R1 * R1 * b - k) / (Math.PI * r * r);
  }
  function deficit(i, ids, dirDesde, p) { // fracción de velocidad perdida en la turbina i
    const t = dirDesde * RAD, ux = -Math.sin(t), uy = -Math.cos(t); // hacia donde va el viento
    const r0 = p.D / 2; let s = 0;
    for (const j of ids) {
      if (j === i) continue;
      const dx = CELDAS[i].x - CELDAS[j].x, dy = CELDAS[i].y - CELDAS[j].y;
      const x = dx * ux + dy * uy;
      if (x <= 0) continue;
      const lat = Math.abs(dx * uy - dy * ux), Rw = r0 + p.kw * x;
      const d = (1 - Math.sqrt(1 - p.ct)) * (r0 / Rw) ** 2 * traslape(lat, Rw, r0);
      s += d * d;
    }
    return Math.sqrt(s);
  }
  /* Rosa simplificada alrededor de la dirección dominante (S). */
  const SECTORES = [[-20, 0.1], [-10, 0.2], [0, 0.4], [10, 0.2], [20, 0.1]];

  /* ---------- evaluación de un diseño ---------- */
  const memo = new Map(); let firma = '';
  function pm(v, p) { // potencia media memorizada
    const f = [p.D, p.rho, p.cp, p.vIn, p.vNom, p.vOut, p.k].join();
    if (f !== firma) { memo.clear(); firma = f; }
    const q = Math.round(v * 1000);
    if (!memo.has(q)) memo.set(q, potenciaMedia(q / 1000, p));
    return memo.get(q);
  }
  function evaluarTurbina(i, ids, p) {
    const v = vLocal(i, p);
    let P = 0, def = 0, libre = pm(v, p);
    for (const [o, w] of SECTORES) {
      const d = deficit(i, ids, p.dir + o, p);
      def += w * d; P += w * pm(v * (1 - d), p);
    }
    let cercana = Infinity;
    for (const j of ids) if (j !== i) cercana = Math.min(cercana, distancia(i, j));
    return { id: i, v, vEstela: v * (1 - def), deficit: def, kW: P, kWlibre: libre,
      perdidaEstela: libre > 0 ? Math.max(0, 1 - P / libre) : 0, kWenMedia: potencia(v * (1 - def), p), cercana };
  }
  /* Objetivo: suma de potencia media esperada con estela (kW). */
  const objetivo = (ids, p) => ids.reduce((s, i) => s + evaluarTurbina(i, ids, p).kW, 0);

  function violaciones(ids, p) {
    const m = p.sepD * p.D, out = [];
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const d = distancia(ids[a], ids[b]);
      if (ids[a] === ids[b] || d < m - 1e-6) out.push({ a: ids[a], b: ids[b], d, minimo: m });
    }
    return out;
  }
  const factible = (id, otros, p) => VALIDAS.includes(id) &&
    otros.every(j => j !== id && distancia(id, j) >= p.sepD * p.D - 1e-6);

  function evaluar(ids, p) {
    const turbinas = ids.map(i => evaluarTurbina(i, ids, p));
    const n = ids.length, instaladaMW = n * potNominal(p) / 1000;
    const eta = 1 - p.perdidas / 100;
    const kWbruta = turbinas.reduce((s, t) => s + t.kW, 0);
    const kWmedia = kWbruta * eta;
    const energia = kWmedia * 8760 / 1000; // MWh/año
    const fp = n ? kWmedia / (n * potNominal(p)) : 0;
    const capexUSD = instaladaMW * 1000 * p.capexUSD, opexUSD = instaladaMW * 1000 * p.opexUSD;
    const i = p.tasa / 100;
    const frc = i === 0 ? 1 / p.vida : i * (1 + i) ** p.vida / ((1 + i) ** p.vida - 1);
    const lcoeUSD = energia > 0 ? (capexUSD * frc + opexUSD) / (energia * 1000) : null;
    const ahorroMXN = energia * 1000 * p.precio, netoMXN = ahorroMXN - opexUSD * p.fx;
    return { turbinas, n, instaladaMW, kWmedia, kWenMedia: turbinas.reduce((s, t) => s + t.kWenMedia, 0),
      energia, fp, capexMXN: capexUSD * p.fx, opexMXN: opexUSD * p.fx, ahorroMXN, netoMXN,
      recuperacion: netoMXN > 0 ? capexUSD * p.fx / netoMXN : null,
      lcoeUSD, lcoeMXN: lcoeUSD === null ? null : lcoeUSD * p.fx,
      hogares: energia * 1000 / p.hogar, co2: energia * p.fe,
      estela: kWbruta > 0 ? Math.max(0, 1 - kWbruta / turbinas.reduce((s, t) => s + t.kWlibre, 0)) : 0,
      violaciones: violaciones(ids, p) };
  }

  /* ---------- distribuciones iniciales ---------- */
  function azar(semilla) { // mulberry32
    let a = semilla >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function rellenar(orden, n, p) {
    const s = [];
    for (const id of orden) { if (s.length >= n) break; if (factible(id, s, p)) s.push(id); }
    return s;
  }
  function aleatoria(n, p, semilla = SEMILLA) {
    const rnd = azar(semilla), o = [...VALIDAS];
    for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    return rellenar(o, n, p);
  }
  function cuadricula(n, p) {
    const cols = Math.ceil(Math.sqrt(n)), filas = Math.ceil(n / cols), s = [];
    for (let k = 0; k < n; k++) {
      const r = Math.round((Math.floor(k / cols) + 0.5) * N / filas - 0.5);
      const c = Math.round((k % cols + 0.5) * N / cols - 0.5);
      const orden = [...VALIDAS].sort((a, b) =>
        Math.hypot(CELDAS[a].r - r, CELDAS[a].c - c) - Math.hypot(CELDAS[b].r - r, CELDAS[b].c - c));
      const libre = orden.find(id => factible(id, s, p));
      if (libre !== undefined) s.push(libre);
    }
    return s;
  }

  /* ---------- optimización: voraz + ascenso discreto por "gradiente" ---------- */
  function voraz(n, p) {
    const s = [];
    while (s.length < n) {
      let mejor = null, val = -Infinity;
      for (const id of VALIDAS) if (factible(id, s, p)) {
        const f = objetivo([...s, id], p);
        if (f > val) { val = f; mejor = id; }
      }
      if (mejor === null) break;
      s.push(mejor);
    }
    return s;
  }
  function ascenso(inicio, p) {
    let s = [...inicio], val = objetivo(s, p);
    const pasos = [];
    for (let it = 0; it < 200; it++) {
      let mejor = null, mv = val + 1e-6;
      s.forEach((de, k) => {
        const otros = s.filter((_, q) => q !== k);
        for (const a of VALIDAS) if (a !== de && factible(a, otros, p)) {
          const c = [...s]; c[k] = a; const f = objetivo(c, p);
          if (f > mv) { mv = f; mejor = { ids: c, de, a }; }
        }
      });
      if (!mejor) break;
      pasos.push({ ids: mejor.ids, valor: mv, ganancia: mv - val, texto: 'Mueve turbina de ' + nombre(mejor.de) + ' a ' + nombre(mejor.a) });
      s = mejor.ids; val = mv;
    }
    return { ids: s, valor: val, pasos };
  }
  const nombre = id => '(' + CELDAS[id].r + ',' + CELDAS[id].c + ')';
  /* Devuelve el historial para animar. Parte del diseño actual (reparado si viola restricciones). */
  function optimizar(actual, n, p) {
    let ini = rellenar(actual, n, p);
    if (ini.length < n) ini = rellenar([...ini, ...aleatoria(121, p), ...VALIDAS], n, p);
    if (ini.length < n) ini = voraz(n, p);
    const hist = [{ ids: ini, valor: objetivo(ini, p), texto: 'Diseño inicial' }];
    const a = ascenso(ini, p); hist.push(...a.pasos);
    const b = ascenso(voraz(n, p), p);
    if (b.valor > a.valor + 1e-6) hist.push({ ids: b.ids, valor: b.valor, texto: 'Segundo arranque (voraz) encuentra un diseño mejor' });
    return { historial: hist, ids: hist[hist.length - 1].ids };
  }

  /* ---------- campos para el laboratorio ---------- */
  /* Gradiente numérico de P(v(x,y)) en kW por 100 m (diferencias centrales). */
  function gradiente(p) {
    const P = (r, c) => potenciaMedia(vLocal(r * N + c, p), p);
    return CELDAS.map(q => {
      const c1 = Math.max(0, q.c - 1), c2 = Math.min(N - 1, q.c + 1);
      const r1 = Math.max(0, q.r - 1), r2 = Math.min(N - 1, q.r + 1);
      const gx = (P(q.r, c2) - P(q.r, c1)) / ((c2 - c1) * DX) * 100;
      const gy = (P(r1, q.c) - P(r2, q.c)) / ((r2 - r1) * DY) * 100; // +y = norte
      return { id: q.id, P: P(q.r, q.c), gx, gy, mag: Math.hypot(gx, gy) };
    });
  }
  /* Integral de superficie discreta: flujo eólico, NO es potencia extraíble. */
  function integral(p) {
    const dS = DX * DY;
    let suma = 0;
    for (const q of CELDAS) suma += 0.5 * p.rho * vLocal(q.id, p) ** 3 * dS;
    return { dS, area: dS * CELDAS.length, MW: suma / 1e6, densidad: suma / (dS * CELDAS.length) };
  }

  /* ---------- ERA5 (solo 2023-01-01) ---------- */
  const velUV = (u, v) => Math.sqrt(u * u + v * v);
  const dirDesde = (u, v) => ((270 - Math.atan2(v, u) / RAD) % 360 + 360) % 360;
  const horas = Array.from({ length: 24 }, (_, h) => {
    const f = D0.era5.filter(e => e[0] === h);
    const u = f.reduce((s, e) => s + e[3], 0) / f.length, v = f.reduce((s, e) => s + e[4], 0) / f.length;
    return { h, vel: f.reduce((s, e) => s + velUV(e[3], e[4]), 0) / f.length, dir: dirDesde(u, v), n: f.length };
  });
  /* Escenario ilustrativo de una hora: se aplica la velocidad horaria regional a todas las
     turbinas (NO se mezcla con GWA) y se usa la curva de potencia instantánea. */
  function evaluarHora(h, ids, p) {
    const o = horas[h], v = o.vel * Math.pow(p.hub / 100, p.alfa);
    const turbinas = ids.map(i => {
      const d = deficit(i, ids, o.dir, p);
      return { id: i, v, deficit: d, kW: potencia(v * (1 - d), p) };
    });
    return { h, v, dir: o.dir, turbinas, kW: turbinas.reduce((s, t) => s + t.kW, 0) * (1 - p.perdidas / 100) };
  }

  g.Modelo = { N, SEMILLA, BASE, CELDAS, VALIDAS, DX, DY, MLAT, MLON, lat0, lon0, dentroPoligono, distancia,
    estadisticos, area, potencia, potNominal, factorV, vLocal, gamma, escalaC, pdfWeibull, potenciaMedia,
    velocidadParaFP, deficit, evaluarTurbina, objetivo, violaciones, factible, evaluar, aleatoria, cuadricula,
    voraz, optimizar, gradiente, integral, velUV, dirDesde, horas, evaluarHora };
})(typeof window !== 'undefined' ? window : globalThis);
