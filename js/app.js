/* app.js — Estado, interfaz, gráficas, reproductores, exportación y pitch. */
(function () {
  'use strict';
  const M = window.Modelo, D = window.Datos, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const fmt = (v, d = 0) => v === null || !isFinite(v) ? '—' : v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
  const E = { p: { ...M.BASE }, ids: [], vista: 'inicio', sel: null, hora: 0, modo: 'clima', playHora: false, relojHora: 0,
    play3d: true, vel3d: 1, mio: null, optimo: null, opt: null, res: null, grad: null };
  let mapa, mini, mapaPitch, v3d = null, estado3d = 'pendiente';

  function aviso(txt, ms = 4000) {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = txt;
    $('#avisos').appendChild(d); setTimeout(() => d.remove(), ms);
  }

  /* ================= Librerías por CDN con respaldo ================= */
  function script(urls) {
    return new Promise(ok => {
      const intenta = i => {
        if (i >= urls.length) return ok(false);
        const s = document.createElement('script'); s.src = urls[i];
        const t = setTimeout(() => { s.onload = s.onerror = null; s.remove(); intenta(i + 1); }, 8000);
        s.onload = () => { clearTimeout(t); ok(true); };
        s.onerror = () => { clearTimeout(t); s.remove(); intenta(i + 1); };
        document.head.appendChild(s);
      };
      intenta(0);
    });
  }
  const JSD = 'https://cdn.jsdelivr.net/npm/', UNP = 'https://unpkg.com/';
  const cdn = r => [JSD + r, UNP + r];
  async function cargarLibrerias() {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = JSD + 'leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    script(cdn('leaflet@1.9.4/dist/leaflet.js')).then(ok => ok ? mapa.activarBase($('#leaflet')) : aviso('Sin Leaflet (CDN): se usa el mapa propio, sin mapa base.', 6000));
    script(cdn('chart.js@4.4.1/dist/chart.umd.js')).then(ok => { if (ok) render(); else aviso('Sin Chart.js (CDN): se usan gráficas propias.', 6000); });
    const three = await script(cdn('three@0.128.0/build/three.min.js'));
    if (three) await script(cdn('three@0.128.0/examples/js/controls/OrbitControls.js'));
    estado3d = three ? 'lista' : 'falló';
    if (!three) aviso('Sin Three.js (CDN): la vista 3D no está disponible; el resto funciona.', 6000);
    if (E.vista === 'sim3d') iniciar3d();
  }
  function iniciar3d() {
    if (v3d) { v3d.entrar(); return; }
    if (estado3d === 'lista') {
      $('#caja3d').innerHTML = '';
      try { v3d = window.Vista3D.crear($('#caja3d'), api); } catch (e) { console.warn(e); v3d = null; }
      if (v3d) { v3d.entrar(); return; }
      estado3d = 'falló';
    }
    $('#caja3d').innerHTML = '<p style="padding:24px;color:#0e2238">' + (estado3d === 'pendiente' ? 'Cargando vista 3D…' : 'Vista 3D no disponible (sin Three.js o sin WebGL). Use el mapa 2D: el modelo y los resultados son los mismos.') + '</p>';
  }

  /* ================= Estado derivado ================= */
  const horaActual = () => M.evaluarHora(E.hora, E.ids, E.p);
  const api = {
    estado: () => E,
    turbinas() {
      if (E.modo === 'hora') return horaActual().turbinas;
      return E.res.turbinas.map(t => ({ id: t.id, v: t.vEstela, kW: t.kW }));
    },
    viento() {
      if (E.modo === 'hora') { const h = M.horas[E.hora]; return { dir: h.dir, escala: h.vel * Math.pow(E.p.hub / 100, E.p.alfa) / D.referencia.media }; }
      return { dir: E.p.dir, escala: M.factorV(E.p) };
    },
    gradiente: () => E.grad || (E.grad = M.gradiente(E.p)),
    agregar(id) {
      if (E.ids.includes(id)) return;
      if (E.ids.length >= 12) return aviso('Máximo 12 turbinas.');
      if (!M.VALIDAS.includes(id)) return aviso('Fuera del polígono.');
      detenerOpt(); E.ids = [...E.ids, id]; cambio();
    },
    mover(de, a) {
      if (de === a) return;
      if (E.ids.includes(a)) return aviso('Solo una turbina por píxel.');
      detenerOpt(); E.ids = E.ids.map(i => i === de ? a : i); cambio();
    },
    eliminar(id) {
      if (E.ids.length <= 1) return aviso('Debe haber al menos 1 turbina (use Limpiar para empezar de cero).');
      detenerOpt(); E.ids = E.ids.filter(i => i !== id); $('#tip').hidden = true; cambio();
    },
    sobre(id, pos) {
      const tip = $('#tip');
      if (id === null || id === undefined) { tip.hidden = true; return; }
      const c = M.CELDAS[id], t = E.res.turbinas.find(q => q.id === id);
      let h = `<b>Píxel (${c.r},${c.c})</b><br>v GWA = ${c.v.toFixed(4)} m/s`;
      if (t) {
        h = `<b>Turbina (${c.r},${c.c})</b><br>v(x,y) a ${E.p.hub} m: ${fmt(t.v, 3)} m/s<br>Potencia media: ${fmt(t.kW, 1)} kW<br>P a velocidad media: ${fmt(t.kWenMedia, 1)} kW<br>Pérdida por estela: ${fmt(t.perdidaEstela * 100, 2)} %<br>Vecina más cercana: ${isFinite(t.cercana) ? fmt(t.cercana) + ' m' : '—'}`;
        if (E.modo === 'hora') h += `<br>Hora ${hh(E.hora)}: ${fmt(horaActual().turbinas.find(q => q.id === id).kW, 1)} kW`;
      }
      tip.innerHTML = h; tip.hidden = false;
      tip.style.left = Math.min(pos[0] + 14, $('#cajaMapa').clientWidth - 236) + 'px';
      tip.style.top = Math.max(4, Math.min(pos[1] + 14, $('#cajaMapa').clientHeight - 170)) + 'px';
    }
  };

  function cambio() { E.res = M.evaluar(E.ids, E.p); E.grad = null; render(); }

  /* ================= KPIs ================= */
  function kpis(el, lista) {
    if (!el) return;
    if (el.children.length !== lista.length) el.innerHTML = lista.map(() => '<div class="kpi"><b>0</b><span></span></div>').join('');
    lista.forEach(([etq, val, dec], i) => {
      const k = el.children[i], b = k.firstChild;
      k.lastChild.textContent = etq;
      if (typeof val !== 'number') { b.textContent = val; b._v = 0; return; }
      const de = b._v || 0, t0 = performance.now(); b._v = val; b._anim = t0;
      const paso = t => { if (b._anim !== t0) return; const s = Math.min(1, (t - t0) / 600); b.textContent = fmt(de + (val - de) * s, dec); if (s < 1) requestAnimationFrame(paso); };
      requestAnimationFrame(paso);
      setTimeout(() => { if (b._anim === t0) b.textContent = fmt(val, dec); }, 700);
    });
  }
  const principales = r => [['Energía anual (MWh/año)', r.energia, 0], ['Factor de planta (%)', r.fp * 100, 1], ['Hogares abastecidos', r.hogares, 0], ['CO₂ evitado (t/año)', r.co2, 0]];
  const años = (x, vida) => fmt(x, Math.abs(x - vida) < 1 ? 2 : 0); // cerca del límite de 20 años se ven 2 decimales: 20.03 NO pasa
  const recup = r => r.recuperacion === null ? 'No se recupera' : r.recuperacion > E.p.vida ? `> vida útil (${años(r.recuperacion, E.p.vida)} años)` : fmt(r.recuperacion, 1) + ' años';
  const completos = r => [['Turbinas', r.n, 0], ['Potencia instalada (MW)', r.instaladaMW, 2], ['Potencia media (kW)', r.kWmedia, 0], ...principales(r).slice(0, 2),
    ['LCOE (MXN/kWh)', r.lcoeMXN === null ? '—' : r.lcoeMXN, 2], ['LCOE (USD/kWh)', r.lcoeUSD === null ? '—' : r.lcoeUSD, 3], ['Inversión (millones MXN)', r.capexMXN / 1e6, 1],
    ['Recuperación simple', recup(r)], ['Ahorro anual (millones MXN)', r.ahorroMXN / 1e6, 2], ['Pérdida por estela (%)', r.estela * 100, 2], ...principales(r).slice(2)];

  /* ================= Gráficas (Chart.js o respaldo propio) ================= */
  const graficas = new Map();
  const tinta = () => getComputedStyle(document.documentElement).getPropertyValue('--texto').trim() || '#000';
  function grafica(sel, o) {
    const cv = $(sel); if (!cv || !cv.offsetParent) return;
    if (window.Chart) {
      let ch = graficas.get(sel);
      if (ch) ch.destroy();
      const ejes = { x: { title: { display: true, text: o.x }, ticks: { color: tinta() }, stacked: !!o.apilado }, y: { title: { display: true, text: o.y }, ticks: { color: tinta() } } };
      if (o.horizontal) { ejes.x.title.text = o.y; ejes.y.title.text = o.x; ejes.y.stacked = true; ejes.x.stacked = false; }
      window.Chart.defaults.color = tinta();
      graficas.set(sel, new window.Chart(cv, { type: o.tipo, data: { labels: o.labels, datasets: o.series.map(s => ({ label: s.nombre, data: s.datos, borderColor: s.color, backgroundColor: s.color, pointRadius: s.puntos ?? 2, showLine: !s.soloPuntos })) },
        options: { indexAxis: o.horizontal ? 'y' : 'x', animation: false, maintainAspectRatio: false, scales: ejes } }));
      return;
    }
    const W = cv.clientWidth, H = cv.clientHeight, x = cv.getContext('2d');
    cv.width = W * 2; cv.height = H * 2; x.setTransform(2, 0, 0, 2, 0, 0);
    const todos = o.series.flatMap(s => s.datos).filter(v => v !== null);
    let min = Math.min(0, ...todos), max = Math.max(0, ...todos); if (max === min) max = min + 1; max += (max - min) * 0.08;
    const c = tinta(), n = o.labels.length;
    x.font = '11px system-ui'; x.fillStyle = c; x.strokeStyle = c;
    o.series.forEach((s, i) => { x.fillStyle = s.color; x.fillRect(60 + i * 150, 4, 10, 10); x.fillStyle = c; x.fillText(s.nombre, 74 + i * 150, 13); });
    if (o.horizontal) {
      const L = 100, R = 16, T = 24, B = 34, a = Math.max(...todos.map(Math.abs)) * 1.15 || 1, X = v => L + (v + a) / (2 * a) * (W - L - R), h = (H - T - B) / n;
      o.labels.forEach((l, i) => {
        x.fillStyle = c; x.textAlign = 'right'; x.fillText(l, L - 6, T + h * (i + 0.6));
        o.series.forEach(s => { x.fillStyle = s.color; x.fillRect(Math.min(X(0), X(s.datos[i])), T + h * i + h * 0.2, Math.abs(X(s.datos[i]) - X(0)), h * 0.6); });
      });
      x.textAlign = 'center'; x.fillStyle = c;
      [-a, -a / 2, 0, a / 2, a].forEach(v => x.fillText(fmt(v, a < 10 ? 1 : 0), X(v), H - 20));
      x.fillText(o.y, (L + W) / 2, H - 5); x.textAlign = 'left';
      x.beginPath(); x.moveTo(X(0), T); x.lineTo(X(0), H - B); x.stroke();
      return;
    }
    const L = 56, R = 10, T = 22, B = 36, Y = v => T + (max - v) / (max - min) * (H - T - B), X = i => L + (i + 0.5) / n * (W - L - R);
    x.textAlign = 'right';
    for (let k = 0; k <= 4; k++) {
      const v = min + (max - min) * k / 4;
      x.fillStyle = c; x.fillText(fmt(v, max < 2 ? 2 : max < 20 ? 1 : 0), L - 4, Y(v) + 4);
      x.globalAlpha = 0.15; x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(W - R, Y(v)); x.stroke(); x.globalAlpha = 1;
    }
    x.textAlign = 'center';
    const salto = Math.ceil(n / Math.max(1, (W - L) / 38));
    o.labels.forEach((l, i) => { if (i % salto === 0) x.fillText(l, X(i), H - 20); });
    x.fillText(o.x, (L + W) / 2, H - 4);
    x.save(); x.translate(11, H / 2); x.rotate(-Math.PI / 2); x.fillText(o.y, 0, 0); x.restore(); x.textAlign = 'left';
    for (const s of o.series) {
      x.strokeStyle = x.fillStyle = s.color; x.lineWidth = 2;
      if (o.tipo === 'bar') s.datos.forEach((v, i) => x.fillRect(X(i) - (W - L) / n * 0.35, Math.min(Y(v), Y(0)), (W - L) / n * 0.7, Math.abs(Y(v) - Y(0))));
      else {
        if (!s.soloPuntos) { x.beginPath(); s.datos.forEach((v, i) => x[i ? 'lineTo' : 'moveTo'](X(i), Y(v))); x.stroke(); }
        if (s.puntos !== 0) s.datos.forEach((v, i) => { if (v === null) return; x.beginPath(); x.arc(X(i), Y(v), s.puntos || 2.5, 0, 7); x.fill(); });
      }
    }
  }

  /* ================= Controles ================= */
  const CONTROLES = [
    ['vMedia', 'Velocidad media (sensibilidad)', 3, 8, 0.0001, 'm/s', 4], ['nTurb', 'Número de turbinas', 1, 12, 1, '', 0],
    ['hub', 'Altura de buje', 50, 120, 5, 'm', 0], ['D', 'Diámetro del rotor', 30, 80, 2, 'm', 0], ['sepD', 'Separación mínima', 3, 10, 0.5, 'D', 1]];
  function armarControles() {
    $('#controles').innerHTML = '<h3>Parámetros</h3>' + CONTROLES.map(([k, t, a, b, s]) =>
      `<div class="control"><label for="c-${k}">${t}<output id="o-${k}"></output></label><input type="range" id="c-${k}" min="${a}" max="${b}" step="${s}"></div>`).join('') +
      '<button id="btnGWA">Restaurar valor GWA (4.0157)</button><p class="nota" id="notaCtl"></p>';
    CONTROLES.forEach(([k]) => $('#c-' + k).addEventListener('input', e => {
      detenerOpt();
      const v = +e.target.value;
      if (k === 'nTurb') ajustarN(v); else E.p[k] = v;
      cambio();
    }));
    $('#btnGWA').onclick = () => { E.p.vMedia = D.referencia.media; cambio(); };
  }
  function ajustarN(n) {
    let ids = E.ids.slice(0, n);
    while (ids.length < n) {
      const libres = M.VALIDAS.filter(i => M.factible(i, ids, E.p)).sort((a, b) => M.CELDAS[b].v - M.CELDAS[a].v);
      if (!libres.length) { aviso('No caben más turbinas con esa separación.'); break; }
      ids.push(libres[0]);
    }
    E.ids = ids; E.p.nTurb = ids.length;
  }
  function pintarControles() {
    CONTROLES.forEach(([k, , , , , u, d]) => {
      const v = k === 'nTurb' ? E.ids.length : E.p[k];
      if (document.activeElement !== $('#c-' + k)) $('#c-' + k).value = v;
      $('#o-' + k).textContent = fmt(v, d) + ' ' + u;
    });
    $('#notaCtl').textContent = `Potencia nominal: ${fmt(M.potNominal(E.p))} kW por turbina. Separación: ${fmt(E.p.sepD * E.p.D)} m.` +
      (Math.abs(E.p.vMedia - D.referencia.media) > 0.001 ? ' ⚠ Velocidad modificada: ya no es el dato real.' : '');
  }

  /* ================= Rosa de los vientos ================= */
  function rosa(cv, dir, conteos) {
    const x = cv.getContext('2d'), W = cv.width, c = W / 2, R = c - 24, col = tinta();
    x.clearRect(0, 0, W, W); x.strokeStyle = col; x.fillStyle = col; x.globalAlpha = 0.35;
    [1, 0.66, 0.33].forEach(f => { x.beginPath(); x.arc(c, c, R * f, 0, 7); x.stroke(); });
    x.globalAlpha = 1; x.font = 'bold 14px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(([l, a]) => x.fillText(l, c + Math.sin(a * Math.PI / 180) * (R + 13), c - Math.cos(a * Math.PI / 180) * (R + 13)));
    if (conteos) {
      const max = Math.max(...conteos), act = Math.round(dir / 22.5) % 16;
      conteos.forEach((n, i) => {
        const a = (i * 22.5 - 90) * Math.PI / 180;
        x.fillStyle = i === act ? '#f5a800' : '#0f7a55'; x.beginPath(); x.moveTo(c, c); x.arc(c, c, R * n / max, a - 0.18, a + 0.18); x.fill();
      });
      x.fillStyle = col; x.font = '11px system-ui'; x.fillText(`máx. ${max} registros`, c, W - 5);
    }
    const t = dir * Math.PI / 180; // flecha desde el borde hacia el centro
    x.strokeStyle = x.fillStyle = '#c62828'; x.lineWidth = 3;
    window.Mapa2D.flecha(x, c + Math.sin(t) * R * 0.55, c - Math.cos(t) * R * 0.55, -Math.sin(t) * R * 0.7, Math.cos(t) * R * 0.7);
    x.lineWidth = 1; x.fillStyle = col; x.font = 'bold 13px system-ui'; x.fillText(Math.round(dir) + '°', c, c + R * 0.45);
  }

  /* ================= Reproductor ERA5 ================= */
  const hh = h => String(h).padStart(2, '0') + ':00 UTC';
  function armarReproductores() {
    ['#reproMapa', '#repro3d', '#reproClima'].forEach(s => {
      const el = $(s); el.classList.add('repro');
      el.innerHTML = `<h3>Reproductor ERA5 · 2023-01-01</h3><div class="barra"><button class="r-play">▶ Día completo</button><button class="r-clima">Volver a GWA</button><input type="range" min="0" max="23" step="1" value="0" aria-label="Hora UTC"></div><p class="r-txt" aria-live="polite"></p>`;
      el.querySelector('.r-play').onclick = () => { E.playHora = !E.playHora; E.modo = 'hora'; E.relojHora = 0; render(); };
      el.querySelector('.r-clima').onclick = () => { E.playHora = false; E.modo = 'clima'; render(); };
      el.querySelector('input').oninput = e => { E.hora = +e.target.value; E.modo = 'hora'; E.playHora = false; render(); };
    });
  }
  function pintarReproductores() {
    const h = horaActual();
    $$('.repro').forEach(el => {
      el.querySelector('input').value = E.hora;
      el.querySelector('.r-play').textContent = E.playHora ? '⏸ Pausa' : '▶ Día completo';
      el.querySelector('.r-txt').innerHTML = E.modo === 'hora'
        ? `<b>${hh(E.hora)}</b> · media regional ${fmt(M.horas[E.hora].vel, 3)} m/s · desde ${fmt(h.dir)}°<br>Parque: <b>${fmt(h.kW, 1)} kW</b> en esta hora (a ${E.p.hub} m).`
        : 'Mostrando la climatología GWA (resultado anual). Pulse reproducir para animar el día de prueba.';
    });
  }

  /* ================= Optimización animada ================= */
  function detenerOpt() { if (E.opt) { E.opt = null; $('#cajaOpt').hidden = true; } }
  function optimizar() {
    if (!E.ids.length) ajustarN(E.p.nTurb || 6);
    const r = M.optimizar(E.ids, E.ids.length, E.p);
    if (r.ids.length < E.ids.length) aviso('Solo caben ' + r.ids.length + ' turbinas con esa separación.');
    E.modo = 'clima'; E.playHora = false;
    E.opt = { hist: r.historial, i: 0, play: true, reloj: 0 };
    E.optimo = { ids: [...r.ids], p: { ...E.p } };
    $('#cajaOpt').hidden = false; pasoOpt(0);
  }
  function pasoOpt(i) {
    const o = E.opt; if (!o) return;
    o.i = Math.max(0, Math.min(o.hist.length - 1, i));
    E.ids = [...o.hist[o.i].ids]; cambio(); pintarOpt();
  }
  function pintarOpt() {
    const o = E.opt; if (!o) return;
    const h = o.hist[o.i], fin = o.i === o.hist.length - 1;
    $('#optPlay').textContent = o.play ? 'Pausa' : 'Reproducir';
    $('#optTxt').textContent = `Iteración ${o.i}/${o.hist.length - 1}: ${h.texto}. P_total = ${fmt(h.valor, 1)} kW` +
      (fin ? ` · ∇P ≈ 0: no hay movimiento que mejore. Ganancia: ${fmt((h.valor / o.hist[0].valor - 1) * 100, 1)} %` : '');
    grafica('#gOpt', { tipo: 'line', labels: o.hist.map((_, i) => i), x: 'Iteración', y: 'P_total (kW, antes de pérdidas)',
      series: [{ nombre: 'P_total', datos: o.hist.map((q, i) => i <= o.i ? +q.valor.toFixed(2) : null).slice(0, o.i + 1), color: '#0f7a55' }] });
  }

  /* ================= Laboratorio ================= */
  function mapaCampo(sel, G, flechas) {
    const cv = $(sel), x = cv.getContext('2d'), S = 484, cel = 40, m = 36; cv.width = cv.height = S + 8;
    const min = Math.min(...G.map(q => q.P)), max = Math.max(...G.map(q => q.P)), gm = Math.max(...G.map(q => q.mag)) || 1;
    x.clearRect(0, 0, S + 8, S + 8); x.font = '11px system-ui'; x.textAlign = 'center';
    for (const q of G) {
      const c = M.CELDAS[q.id], px = m + c.c * cel, py = 4 + c.r * cel;
      x.fillStyle = `rgb(${window.Mapa2D.rampa((q.P - min) / (max - min || 1))})`; x.fillRect(px, py, cel, cel);
      if (flechas) { x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 2; window.Mapa2D.flecha(x, px + cel / 2, py + cel / 2, q.gx / gm * cel * 0.9, -q.gy / gm * cel * 0.9); }
      else { x.fillStyle = (q.P - min) / (max - min || 1) > 0.55 ? '#000' : '#fff'; x.fillText(q.P.toFixed(1), px + cel / 2, py + cel / 2 + 4); }
    }
    x.fillStyle = tinta();
    for (let i = 0; i < 11; i++) { x.fillText('c' + i, m + i * cel + cel / 2, 4 + 11 * cel + 14); x.fillText('r' + i, 18, 4 + i * cel + cel / 2 + 4); }
    x.fillText(flechas ? `Flecha más larga: ${gm.toFixed(2)} kW por 100 m` : `Mín ${min.toFixed(1)} kW (oscuro) · máx ${max.toFixed(1)} kW (claro)`, S / 2 + 18, S);
  }
  function armarTabla() {
    $('#tabla').innerHTML = '<table><thead><tr><th>row</th><th>col</th><th>latitud</th><th>longitud</th><th>v (m/s)</th></tr></thead><tbody>' +
      M.CELDAS.map(c => `<tr data-id="${c.id}" tabindex="0"><td>${c.r}</td><td>${c.c}</td><td>${c.lat.toFixed(4)}</td><td>${c.lon.toFixed(4)}</td><td>${c.v.toFixed(4)}</td></tr>`).join('') + '</tbody></table>';
    const elegir = e => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      E.sel = +tr.dataset.id; $$('#tabla tr').forEach(q => q.classList.toggle('sel', q === tr));
      aviso(`Celda (${M.CELDAS[E.sel].r},${M.CELDAS[E.sel].c}) iluminada en 2D y 3D.`);
    };
    $('#tabla').addEventListener('click', elegir);
    $('#tabla').addEventListener('keydown', e => { if (e.key === 'Enter') elegir(e); });
  }
  function validaciones() {
    const s = M.estadisticos(), r = D.referencia, p = E.p;
    return [['v = 0 m/s → 0 kW', M.potencia(0, p) === 0], ['v = 2 m/s → 0 kW (bajo cut-in)', M.potencia(2, p) === 0], ['v = 26 m/s → 0 kW (paro de seguridad)', M.potencia(26, p) === 0],
      [`Media de la malla = ${s.media.toFixed(4)} m/s (esperada 4.0157)`, s.media.toFixed(4) === r.media.toFixed(4)],
      [`Mediana ${s.mediana.toFixed(4)} (4.0211)`, Math.abs(s.mediana - r.mediana) < 1e-4], [`Desviación poblacional ${s.desv.toFixed(4)} (0.1008)`, Math.abs(s.desv - r.desv) < 1e-4],
      [`Mín ${s.min.toFixed(4)} y máx ${s.max.toFixed(4)}`, s.min === r.min && s.max === r.max], ['121 píxeles y 96 registros ERA5', s.n === 121 && D.era5.length === 96],
      [`Media ERA5 del día = ${(D.era5.reduce((a, q) => a + M.velUV(q[3], q[4]), 0) / 96).toFixed(3)} m/s (2.189, NO anual)`, Math.abs(M.horas.reduce((a, h) => a + h.vel, 0) / 24 - r.era5Media) < 0.001]];
  }
  function pintarLab() {
    const p = E.p, s = M.estadisticos(), I = M.integral(p), vm = p.vMedia * Math.pow(p.hub / 100, p.alfa), c = M.escalaC(vm, p.k);
    $('#integralTxt').innerHTML = `ΔS = ${fmt(I.dS)} m², S = ${fmt(I.area / 1e6, 2)} km². Resultado: <b>${fmt(I.MW, 1)} MW</b> (${fmt(I.densidad, 1)} W/m²). Es un índice del recurso sobre un área en planta, <b>NO es la potencia que produciría un parque</b>.`;
    $('#weibTxt').textContent = `k = ${p.k} (Supuesto — por validar), v̄ = ${fmt(vm, 4)} m/s, c = ${fmt(c, 3)} m/s.`;
    $('#curvaTxt').textContent = `D = ${p.D} m, P nominal = ${fmt(M.potNominal(p))} kW, Cp = ${p.cp}, ρ = ${p.rho} kg/m³, cut-in 3, nominal 12, cut-out 25 m/s. No es un modelo comercial.`;
    const vs = Array.from({ length: 28 }, (_, i) => i);
    grafica('#gCurva', { tipo: 'line', labels: vs, x: 'Velocidad (m/s)', y: 'Potencia (kW)', series: [{ nombre: 'P(v)', datos: vs.map(v => +M.potencia(v, p).toFixed(1)), color: '#0f7a55' }] });
    const w = Array.from({ length: 29 }, (_, i) => i / 2);
    grafica('#gWeib', { tipo: 'line', labels: w, x: 'Velocidad (m/s)', y: 'Densidad de probabilidad (s/m)', series: [{ nombre: 'f(v)', datos: w.map(v => +M.pdfWeibull(v, p.k, c).toFixed(4)), color: '#2b6cb0' }] });
    const G = api.gradiente(); mapaCampo('#gPxy', G, false); mapaCampo('#gGrad', G, true);
    $('#validacion').innerHTML = validaciones().map(([t, ok]) => `<p class="${ok ? 'ok' : 'error'}">${ok ? '✔' : '✘ ERROR:'} ${t}</p>`).join('');
    $('#stats').innerHTML = `Media <b>${s.media.toFixed(4)}</b> · mediana <b>${s.mediana.toFixed(4)}</b> · desviación <b>${s.desv.toFixed(4)}</b> · mín <b>${s.min.toFixed(4)}</b> · máx <b>${s.max.toFixed(4)}</b> m/s`;
    $('#tablaTurb').innerHTML = '<table><tr><th>Píxel</th><th>v (m/s)</th><th>P(v media) kW</th><th>E[P] Weibull kW</th><th>Estela %</th></tr>' + E.res.turbinas.map(t =>
      `<tr><td>(${M.CELDAS[t.id].r},${M.CELDAS[t.id].c})</td><td>${fmt(t.v, 3)}</td><td>${fmt(t.kWenMedia, 2)}</td><td>${fmt(t.kW, 2)}</td><td>${fmt(t.perdidaEstela * 100, 2)}</td></tr>`).join('') + '</table>';
  }

  /* ================= Tiempo ERA5 ================= */
  function pintarClima(conGraficas) {
    const h = M.horas.map(q => hh(q.h).slice(0, 2));
    const conteo = Array(16).fill(0);
    D.era5.forEach(q => conteo[Math.round(M.dirDesde(q[3], q[4]) / 22.5) % 16]++);
    rosa($('#rosaDia'), M.horas[E.hora].dir, conteo);
    if (!conGraficas) return;
    const marca = d => ({ nombre: 'Hora actual', datos: d.map((v, i) => i === E.hora ? v : null), color: '#f5a800', puntos: 6, soloPuntos: true });
    const lineas = (sel, datos, y, nombre, color, soloPuntos) => grafica(sel, { tipo: 'line', labels: h, x: 'Hora UTC', y, series: [{ nombre, datos, color, soloPuntos }, marca(datos)] });
    lineas('#gVel', M.horas.map(q => +q.vel.toFixed(3)), 'm/s', 'Velocidad', '#2b6cb0');
    lineas('#gDir', M.horas.map(q => Math.round(q.dir)), 'Grados desde el norte', 'Dirección', '#7b4fb5', true);
    const pot = M.horas.map(q => +M.evaluarHora(q.h, E.ids, E.p).kW.toFixed(2));
    lineas('#gPot', pot, 'kW', 'Potencia del parque', '#0f7a55');
    $('#potTxt').textContent = `Energía ilustrativa del día: ${fmt(pot.reduce((a, b) => a + b, 0))} kWh con ${E.ids.length} turbinas. No se extrapola al año.`;
  }

  /* ================= Resultados ================= */
  function disenoPara(p) { return p.nTurb === E.ids.length ? E.ids : M.voraz(p.nTurb, p); }
  function tornado() {
    const base = M.evaluar(E.ids, E.p), n = E.ids.length;
    const vars = [['Viento', 'vMedia'], ['Núm. turbinas', 'nTurb'], ['Diámetro', 'D'], ['Altura buje', 'hub'], ['Precio', 'precio']];
    const res = vars.map(([nombre, k]) => [0.8, 1.2].map(f => {
      const p = { ...E.p, nTurb: n };
      p[k] = k === 'nTurb' ? Math.max(1, Math.min(12, Math.round(n * f))) : p[k] * f;
      const r = M.evaluar(disenoPara(p), p);
      return { nombre, dE: r.energia - base.energia, dF: (r.netoMXN - base.netoMXN) / 1000 };
    }));
    const orden = k => vars.map((_, i) => i).sort((i, j) => (Math.abs(res[j][1][k]) + Math.abs(res[j][0][k])) - (Math.abs(res[i][1][k]) + Math.abs(res[i][0][k])));
    const serie = (k, o) => [0, 1].map(l => ({ nombre: l ? '+20 %' : '−20 %', datos: o.map(i => +res[i][l][k].toFixed(1)), color: l ? '#0f7a55' : '#c05621' }));
    [['#gTorE', 'dE', 'Cambio de energía (MWh/año)'], ['#gTorF', 'dF', 'Cambio de flujo neto (miles MXN/año)']].forEach(([sel, k, y]) => {
      const o = orden(k);
      grafica(sel, { tipo: 'bar', horizontal: true, apilado: true, labels: o.map(i => vars[i][0]), x: 'Parámetro', y, series: serie(k, o) });
    });
  }
  function escenarios() {
    const p = E.p;
    return [['Conservador', { vMedia: p.vMedia * 0.9, rho: 0.91, perdidas: 15, capexUSD: p.capexUSD * 1.25, precio: p.precio * 0.8 }],
      ['Base', {}], ['Optimista', { vMedia: p.vMedia * 1.1, perdidas: 7, capexUSD: p.capexUSD * 0.8, precio: p.precio * 1.5 }]]
      .map(([n, c]) => { const q = { ...p, ...c }; return { nombre: n, p: q, r: M.evaluar(E.ids, q) }; });
  }
  function tablaEsc() {
    const s = escenarios();
    const filas = [['Velocidad media (m/s)', q => fmt(q.p.vMedia, 2)], ['Densidad del aire (kg/m³)', q => fmt(q.p.rho, 3)], ['Pérdidas (%)', q => fmt(q.p.perdidas)], ['Costo (USD/kW)', q => fmt(q.p.capexUSD)], ['Precio (MXN/kWh)', q => fmt(q.p.precio, 2)],
      ['Energía (MWh/año)', q => fmt(q.r.energia)], ['Factor de planta (%)', q => fmt(q.r.fp * 100, 1)], ['LCOE (MXN/kWh)', q => fmt(q.r.lcoeMXN, 2)], ['Recuperación', q => recup(q.r)]];
    return '<table><tr><th></th>' + s.map(q => `<th>${q.nombre}</th>`).join('') + '</tr>' + filas.map(([t, f]) => `<tr><td>${t}</td>${s.map(q => `<td>${f(q)}</td>`).join('')}</tr>`).join('') + '</table><p class="nota">Todos los escenarios son supuestos — por validar. Ninguno cambia los datos reales.</p>';
  }
  function comparador() {
    if (!E.mio || !E.optimo) return '<p>Guarde su diseño («Guardar como mi diseño») y luego pulse «Optimizar automáticamente».</p>';
    const a = M.evaluar(E.mio.ids, E.p), b = M.evaluar(E.optimo.ids, E.p);
    const f = (t, x, y, d) => `<tr><td>${t}</td><td>${fmt(x, d)}</td><td>${fmt(y, d)}</td><td>${y - x >= 0 ? '+' : ''}${fmt(y - x, d)}</td></tr>`;
    return '<table><tr><th></th><th>Mi diseño</th><th>Optimizado</th><th>Diferencia</th></tr>' + f('Turbinas', a.n, b.n, 0) + f('Energía (MWh/año)', a.energia, b.energia, 1) + f('Factor de planta (%)', a.fp * 100, b.fp * 100, 2) + f('LCOE (MXN/kWh)', a.lcoeMXN, b.lcoeMXN, 2) + '</table>' +
      (a.violaciones.length ? '<p class="error">Su diseño viola la separación mínima: no es comparable en igualdad.</p>' : '') + (a.n !== b.n ? '<p class="nota">Tienen distinto número de turbinas: compare sobre todo FP y LCOE.</p>' : '');
  }
  function queSi() {
    const sin = M.evaluar(E.ids.slice(0, 1), E.p).turbinas[0];
    return '<table><tr><th>Factor de planta objetivo</th><th>Velocidad media necesaria (m/s)</th><th>Veces la media GWA</th></tr>' + [0.2, 0.3].map(fp => {
      const v = M.velocidadParaFP(fp, E.p); return `<tr><td>${fp * 100} %</td><td>${fmt(v, 2)}</td><td>${v ? fmt(v / D.referencia.media, 2) + '×' : '—'}</td></tr>`;
    }).join('') + `</table><p class="nota">A la altura del buje, con k = ${E.p.k}, pérdidas ${E.p.perdidas} % y sin estela. Hoy el sitio tiene ${sin ? fmt(sin.v, 2) : '—'} m/s en la primera turbina.</p>`;
  }
  const ECON = [['capexUSD', 'Inversión (USD/kW)'], ['opexUSD', 'Operación y mant. (USD/kW-año)'], ['tasa', 'Tasa de descuento (%)'], ['vida', 'Vida útil (años)'], ['fx', 'Tipo de cambio (MXN/USD)'], ['precio', 'Precio evitado (MXN/kWh)'], ['hogar', 'Consumo por hogar (kWh/año)'], ['fe', 'Factor emisión (tCO₂e/MWh)'], ['perdidas', 'Pérdidas del parque (%)'], ['rho', 'Densidad del aire (kg/m³)'], ['k', 'Weibull k'], ['alfa', 'Exponente de altura α']];
  function armarEconomia() {
    $('#economia').innerHTML = ECON.map(([k, t]) => `<label>${t}<input type="number" step="any" min="0" id="e-${k}" value="${E.p[k]}"></label>`).join('');
    ECON.forEach(([k]) => $('#e-' + k).addEventListener('change', e => {
      const v = parseFloat(e.target.value), minimo = ['vida', 'fx', 'hogar', 'rho', 'k'].includes(k) ? 0.1 : 0;
      const maximo = k === 'perdidas' ? 100 : k === 'k' ? 5 : Infinity;
      if (!(v >= minimo && v <= maximo)) { e.target.value = E.p[k]; return aviso('Valor no válido.'); }
      detenerOpt(); E.p[k] = v; cambio();
    }));
  }
  function veredicto(r) {
    if (!r.n) return 'Agregue turbinas para ver resultados.';
    // Viabilidad = los tres criterios del profesor, con la densidad estimada del sitio (ρ ≈ 0.91).
    const okFP = r.fp >= 0.20, okLCOE = r.lcoeMXN !== null && r.lcoeMXN <= E.p.precio, okRec = r.recuperacion !== null && r.recuperacion <= E.p.vida;
    if (okFP && okLCOE && okRec) return `Viable con estos supuestos: factor de planta ${fmt(r.fp * 100, 1)} %, LCOE ${fmt(r.lcoeMXN, 2)} MXN/kWh y recuperación en ${fmt(r.recuperacion)} años. Verifique que no haya modificado los datos reales.`;
    const fallos = [];
    if (!okFP) fallos.push(`factor de planta ${fmt(r.fp * 100, 1)} % (pide ≥ 20 %)`);
    if (!okLCOE) fallos.push(`LCOE ${fmt(r.lcoeMXN, 2)} MXN/kWh (pide ≤ ${fmt(E.p.precio, 2)})`);
    if (!okRec) fallos.push(`recuperación ${r.recuperacion === null ? 'sin recuperación en la vida útil' : 'de ' + años(r.recuperacion, E.p.vida) + ' años (pide ≤ ' + E.p.vida + ')'}`);
    return `No es viable con estos supuestos: ${fallos.join('; ')}.`;
  }

  /* ---------- Paso 2 (28 nov 2026): energía por turbina, por número de turbinas y viabilidad ---------- */
  function tablaPorTurbina() {
    // Base = densidad estimada del sitio (ρ ≈ 0.91). La columna 1.225 es solo la comparación a nivel del mar.
    // Filas ordenadas por celda (fila, col) para que el orden T1–T6 sea siempre el mismo, en pantalla y en los documentos.
    const r = E.res, eta = 1 - E.p.perdidas / 100, mar = M.evaluar(E.ids, { ...E.p, rho: 1.225 });
    const en = t => t.kW * eta * 8760 / 1000;
    const pares = r.turbinas.map((t, i) => ({ c: M.CELDAS[t.id], t, x: mar.turbinas[i] })).sort((a, b) => a.c.r - b.c.r || a.c.c - b.c.c);
    const filas = pares.map(({ c, t, x }, i) =>
      `<tr><td>T${i + 1}</td><td>(${c.r},${c.c})</td><td>${fmt(t.v, 3)}</td><td>${fmt(t.kW, 1)}</td><td>${fmt(en(t), 1)}</td><td>${fmt(en(x), 1)}</td><td>${fmt(en(t) * 1000 / E.p.hogar, 0)}</td><td>${fmt(en(t) * E.p.fe, 0)}</td></tr>`).join('');
    const tot = `<tr><td><b>Total</b></td><td></td><td></td><td><b>${fmt(r.turbinas.reduce((s, t) => s + t.kW, 0), 1)}</b></td><td><b>${fmt(r.energia, 1)}</b></td><td><b>${fmt(mar.energia, 1)}</b></td><td><b>${fmt(r.hogares, 0)}</b></td><td><b>${fmt(r.co2, 0)}</b></td></tr>`;
    return '<table><tr><th>Turbina</th><th>Celda</th><th>Viento (m/s)</th><th>Pot. media (kW)</th><th>Energía ρ=0.91, sitio (MWh/año)</th><th>Energía ρ=1.225, nivel del mar (MWh/año)</th><th>Hogares ρ=0.91</th><th>CO₂ ρ=0.91 (t/año)</th></tr>' + filas + tot + '</table>';
  }
  /* [N, E ρ=1.225, E ρ=0.91, CO₂ ρ=0.91, hogares ρ=0.91, FP ρ=0.91 %, LCOE ρ=0.91, inversión M MXN]
     CASO BASE (k = 1.7, ρ = 0.91), recalculado en Node el 28 nov 2026 con js/modelo.js (optimizar: voraz + ascenso discreto).
     Tabla fija: NO se actualiza al mover los parámetros. Para regenerarla: node tools/verificar.js */
  const POR_NUMERO = [[1, 539.2, 407.9, 181, 227, 6.40, 8.99, 26.18], [2, 1077.0, 814.6, 362, 453, 6.39, 9.00, 52.37], [3, 1611.9, 1219.0, 541, 677, 6.38, 9.02, 78.55], [4, 2136.0, 1615.0, 717, 897, 6.34, 9.08, 104.74], [5, 2657.5, 2009.0, 892, 1116, 6.31, 9.12, 130.92], [6, 3176.6, 2401.0, 1066, 1334, 6.28, 9.16, 157.11], [8, 4204.1, 3177.0, 1411, 1765, 6.23, 9.23, 209.48], [10, 5220.1, 3943.8, 1751, 2191, 6.19, 9.29, 261.85]];
  function tablaPorNumero() {
    return '<table><tr><th>N° turbinas</th><th>Energía ρ=1.225 (MWh/año)</th><th>Energía ρ=0.91 (MWh/año)</th><th>CO₂ ρ=0.91 (t/año)</th><th>Hogares ρ=0.91</th><th>Factor de planta ρ=0.91 (%)</th><th>LCOE ρ=0.91 (MXN/kWh)</th><th>Inversión (millones MXN)</th></tr>' +
      POR_NUMERO.map(q => `<tr><td>${q[0] === 6 ? '<b>6</b>' : q[0]}</td><td>${fmt(q[1], 1)}</td><td>${fmt(q[2], 1)}</td><td>${fmt(q[3])}</td><td>${fmt(q[4])}</td><td>${fmt(q[5], 2)}</td><td>${fmt(q[6], 2)}</td><td>${fmt(q[7], 2)}</td></tr>`).join('') + '</table>';
  }
  function tablaViabilidad() {
    const alt = M.evaluar(E.ids, { ...E.p, rho: 0.91 });
    const v20 = M.velocidadParaFP(0.20, { ...E.p, rho: 0.91 });
    const k2 = M.evaluar(E.ids, { ...E.p, rho: 0.91, k: 2.0 });
    const fila = (c, u, v, ok) => `<tr><td>${c}</td><td>${u}</td><td>${v}</td><td>${ok ? '✔ Pasa' : '❌ No pasa'}</td></tr>`;
    return '<table><tr><th>Criterio para que fuera viable</th><th>Umbral</th><th>Resultado con ρ=0.91 (' + E.ids.length + ' turbinas)</th><th>¿Pasa?</th></tr>' +
      fila('Factor de planta', '≥ 20 %', fmt(alt.fp * 100, 2) + ' %', alt.fp >= 0.20) +
      fila('LCOE ≤ precio evitado', '≤ 2.00 MXN/kWh', fmt(alt.lcoeMXN, 2) + ' MXN/kWh (' + fmt(alt.lcoeMXN / E.p.precio, 1) + ' veces más caro)', alt.lcoeMXN !== null && alt.lcoeMXN <= E.p.precio) +
      fila('Recuperación ≤ vida útil', '≤ 20 años', alt.recuperacion === null ? 'No se recupera en la vida útil' : años(alt.recuperacion, E.p.vida) + ' años' + (alt.recuperacion > E.p.vida ? ' (no se recupera en la vida útil)' : ''), alt.recuperacion !== null && alt.recuperacion <= E.p.vida) +
      `<tr><td>Sensibilidad conservadora: k = 2.0</td><td>—</td><td>FP ${fmt(k2.fp * 100, 2)} % · LCOE ${fmt(k2.lcoeMXN, 2)} · ${k2.recuperacion === null ? 'sin recuperación' : fmt(k2.recuperacion) + ' años'}</td><td>Referencia, sin umbral</td></tr>` +
      `<tr><td>Viento medio para 20 % de factor de planta</td><td>—</td><td>${v20 === null ? '—' : fmt(v20, 2) + ' m/s (hoy: ' + fmt(D.referencia.media, 2) + ' m/s)'}</td><td>Referencia, sin umbral</td></tr>` +
      '</table><p class="nota"><b>Veredicto: NO VIABLE para construir con estos datos.</b> La propuesta es pedir 12 meses de medición de viento en el sitio, no construir. Base: k = 1.7 (ajuste ERA5 1.698; GWC 1.69–1.72); k = 2.0 es la sensibilidad conservadora.</p>';
  }
  function pintarResultados() {
    const r = E.res;
    kpis($('#kpisRes'), completos(r));
    $('#veredicto').textContent = veredicto(r);
    $('#escenarios').innerHTML = tablaEsc(); $('#comparador').innerHTML = comparador(); $('#queSi').innerHTML = queSi();
    const mar = M.evaluar(E.ids, { ...E.p, rho: 1.225 });
    $('#altitud').textContent = `La densidad del sitio es ρ ≈ 0.91 kg/m³ (estimada con ERA5 1,272 h + CEM 4.0, 28 nov 2026; Atlautla está a gran altitud: municipio entre 1,900 y 5,500 m, INEGI). Con esa densidad la energía es ${fmt(r.energia)} MWh/año; a nivel del mar (ρ = 1.225) sería ${fmt(mar.energia)} MWh/año (${fmt((mar.energia / r.energia - 1) * 100, 1)} % más). Todas las cifras del simulador usan ρ ≈ 0.91; 1.225 es solo la comparación.`;
    const rs = M.evaluar(E.ids, { ...E.p, rho: 0.91 }), n6 = E.ids.length;
    $('#adCab').textContent = `Después (${n6} turbinas)`; $('#adTorres').textContent = `${n6} (buje 100 m, rotor 50 m en el modelo genérico)`;
    $('#adEnergia').textContent = `${fmt(rs.energia)} MWh/año (${fmt(mar.energia)} a nivel del mar)`; $('#adCO2').textContent = `${fmt(rs.co2)} t/año (${fmt(mar.co2)} a nivel del mar)`;
    $('#adObras').textContent = `Se construyen para las ${n6} turbinas`; $('#adTxt').textContent = `las ${n6} turbinas`;
    $('#porTurbina').innerHTML = tablaPorTurbina(); $('#porNumero').innerHTML = tablaPorNumero(); $('#viabilidad').innerHTML = tablaViabilidad();
    tornado();
  }

  /* ================= Exportación ================= */
  function descargar(nombre, url) { const a = document.createElement('a'); a.href = url; a.download = nombre; a.click(); aviso('Exportado: ' + nombre); }
  const csv = (nombre, filas) => descargar(nombre, URL.createObjectURL(new Blob(['﻿' + filas.map(f => f.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })));
  function csvResultados() {
    const r = E.res;
    csv('resultados_atlautla.csv', [['indicador', 'valor'], ...completos(r).map(([t, v]) => [t, v]), ['velocidad media usada (m/s)', E.p.vMedia], ['semilla', M.SEMILLA], [], ['row', 'col', 'latitud', 'longitud', 'v_buje_m_s', 'kW_medios', 'estela_pct'],
      ...r.turbinas.map(t => { const c = M.CELDAS[t.id]; return [c.r, c.c, c.lat, c.lon, t.v.toFixed(4), t.kW.toFixed(3), (t.perdidaEstela * 100).toFixed(3)]; })]);
  }
  const png3d = () => v3d ? descargar('atlautla_3d.png', v3d.captura()) : aviso('Abra primero la vista 3D (requiere Three.js).');
  function pngGraficas() { ['gTorE', 'gTorF'].forEach(id => descargar(id + '.png', $('#' + id).toDataURL('image/png'))); }
  function fotoMapa() { try { return $('#mapaMini').toDataURL(); } catch (e) { return ''; } }
  function tablaKpi() { return '<table>' + completos(E.res).map(([t, v, d]) => `<tr><td>${t}</td><td>${typeof v === 'number' ? fmt(v, d) : v}</td></tr>`).join('') + '</table>'; }
  function imprimir(html) { $('#impresion').innerHTML = html; setTimeout(() => window.print(), 150); }
  function reporte() {
    const img = fotoMapa();
    imprimir(`<h1>Parque Eólico Atlautla — Reporte ejecutivo</h1><p>Sitio de viento bajo: media GWA 4.0157 m/s a 100 m. ${veredicto(E.res)}</p>${img ? `<img src="${img}" alt="Mapa del parque">` : ''}<h2>Indicadores</h2>${tablaKpi()}<h2>Escenarios</h2>${tablaEsc()}<h2>¿Qué viento se necesitaría?</h2>${queSi()}<h2>Recomendación</h2><p>No invertir todavía en aerogeneradores. Medir el viento en sitio al menos 12 meses y evaluar otros sitios.</p><p>Fuentes: Global Wind Atlas 4.0; ERA5 (solo 2023-01-01); curva genérica tipo NREL. Economía: supuestos por validar.</p>`);
  }
  function diapositivas() {
    // El PDF de diapositivas es el mismo mazo del pitch abierto (10 o 5 diapositivas, cifras con ρ ≈ 0.91), con sus imágenes.
    const lista = P.modo === 'pitch5' ? pasosPitch5() : pasosPitch();
    const d = lista.map(([t, c, , , , , , img]) => [t.replace(/ \(.*\)/, ''), c, img]);
    imprimir(`<h1>Parque Eólico Atlautla — Pitch (${d.length} diapositivas)</h1>` + d.map(([t, c, img]) => `<div class="diapo"><h2>${t}</h2>${img ? `<img src="${img.src}" alt="${img.alt}">` : ''}<p>${c}</p></div>`).join(''));
  }

  /* ================= Modo presentación =================
     Dos mazos, como pidió el profesor (Parte 3, lámina del proyecto):
     · Pitch: 10 diapositivas como máximo, 5–7 min, diseño limpio, sin párrafos largos.
       1 gancho · 2 por qué importa · 3–5 la solución en 3 diapositivas (modelo, simulador,
       datos reales) · 6 demo en vivo (1–2 min) · 7 resultados clave · 8 viabilidad ·
       9 especies y antes/después · 10 llamada a la acción y contacto. Temporizador de 5 min.
     · Resultados: solo las tablas y tarjetas de la sección Resultados, sin temporizador. */
  const P = { i: 0, resto: 300, corre: false, ultimo: 0, modo: 'pitch' };
  function pasosPitch() {
    const r = E.res, mar = M.evaluar(E.ids, { ...E.p, rho: 1.225 });
    const eta = 1 - E.p.perdidas / 100, enT = r.turbinas.map(t => t.kW * eta * 8760 / 1000);
    const mejor = Math.max(...enT), peor = Math.min(...enT);
    // Cada diapositiva lleva [título, frase, guion, acción, extra HTML, gráfica, visibilidad {kpis, mapa}, imagen].
    // Todo lo numérico se calcula en vivo del diseño actual: si cambia el número de turbinas, cambia el pitch.
    const crit = (nombre, pide, res, ok) => `<tr><td>${nombre}</td><td>${pide}</td><td>${res}</td><td>${ok ? '✔ Pasa' : '❌ No pasa'}</td></tr>`;
    const extraViab = `<table><tr><th>Criterio del profesor</th><th>Pide</th><th>Resultado hoy</th><th></th></tr>`
      + crit('Factor de planta', '≥ 20 %', fmt(r.fp * 100, 1) + ' %', r.fp >= 0.20)
      + crit('LCOE', '≤ 2.00 MXN/kWh', fmt(r.lcoeMXN, 2) + ' MXN/kWh', r.lcoeMXN !== null && r.lcoeMXN <= E.p.precio)
      + crit('Recuperación', '≤ 20 años', r.recuperacion === null ? 'No se recupera' : años(r.recuperacion, E.p.vida) + ' años', r.recuperacion !== null && r.recuperacion <= E.p.vida)
      + `</table><p class="nota">Fuentes (APA): Davis, N. N., et al. (2023). The Global Wind Atlas. <i>Bulletin of the American Meteorological Society, 104</i>(8), E1507–E1525. https://doi.org/10.1175/BAMS-D-21-0075.1 · Hersbach, H., et al. (2020). The ERA5 global reanalysis. <i>Quarterly Journal of the Royal Meteorological Society, 146</i>, 1999–2049. https://doi.org/10.1002/qj.3803 · Instituto Nacional de Estadística y Geografía. (2024). <i>Marco Geoestadístico</i> [Conjunto de datos vectoriales].</p>`;
    const extraModelo = `<div class="barra-viento"></div><div class="barra-viento-leyenda"><span>${fmt(D.referencia.min, 2)} m/s · sureste</span><span>media ${fmt(D.referencia.media, 2)} m/s</span><span>${fmt(D.referencia.max, 2)} m/s · noroeste</span></div><p class="nota">121 píxeles reales del Global Wind Atlas (11×11, 2.89 × 3.06 km). El viento es mayor al noroeste y menor al sureste: por eso las turbinas van ahí.</p>`;
    const inv = r.capexMXN / 1e6, ret = r.netoMXN > 0 ? r.netoMXN * E.p.vida / 1e6 : 0, mx = Math.max(inv, ret, 1);
    const extraPorQue = `<div class="barras-h"><div><span>Inversión</span><i class="b-inv" style="width:${(inv / mx * 100).toFixed(1)}%"></i><b>${fmt(inv, 0)} M MXN</b></div><div><span>Ahorro neto en ${E.p.vida} años</span><i class="b-ret" style="width:${Math.max(1, ret / mx * 100).toFixed(1)}%"></i><b>${fmt(ret, 0)} M MXN</b></div></div><p class="nota">Supuestos del modelo. La inversión se recuperaría en ${r.recuperacion === null ? 'más de una vida útil' : años(r.recuperacion, E.p.vida) + ' años'}: por eso primero se mide.</p>`;
    // Diapositiva 2: el impacto si el parque se construyera (cifras en vivo) + el contrapeso económico.
    const extraImpacto = `<p class="nota">Si el parque se construyera con este diseño (${r.n} turbinas):</p><div class="impacto"><div><b>${fmt(r.energia)}</b><span>MWh al año</span></div><div><b>${fmt(r.hogares, 0)}</b><span>hogares con luz</span></div><div><b>${fmt(r.co2)}</b><span>t de CO₂ evitadas al año</span></div></div>` + extraPorQue;
    // Diapositiva 5: las cuatro fuentes en una línea, con cifras en vivo.
    const extraDatos = `<div class="datos-chips"><span>GWA · <b>${fmt(D.referencia.media, 2)} m/s</b> a 100 m</span><span>ERA5 · <b>${fmt(D.era5OctNov.media53d, 2)} m/s</b> en 53 días</span><span>CEM 4.0 · <b>${fmt(D.elevacionRef.media, 1)} m</b> de media</span><span>ρ ≈ <b>${D.era5OctNov.rhoSitio}</b> estimada</span></div><p class="nota">Tres fuentes abiertas, un mismo territorio: nada inventado, todo con su fuente y su licencia.</p>`;
    // Diapositiva 9: el teporingo en miniatura junto al texto de fauna.
    const extraFauna = `<div class="fauna"><img src="img/teporingo.jpg" alt="Teporingo"><p><b>Teporingo, en peligro de extinción.</b> Vive en el zacatonal de los volcanes. Antes de construir: inventario de aves y murciélagos, nada en corredores de vuelo y MIA ante SEMARNAT.</p></div>`;
    const extraPeticion = `<div class="chips"><span>1 · Permiso para medir</span><span>2 · Contacto técnico</span><span>3 · Revisar resultados en 12 meses</span></div><p class="contacto">rectoria@upatlautla.edu.mx</p><p class="nota">Primera estación de medición universitaria de la región, hecha por sus estudiantes, con datos abiertos. Cordova Castillo Monica · Martínez Fuentes Xochiquetzally · Urbina Huerta Josué · Prof. Javier García Lara</p>`;
    return [
      ['Parque Eólico Atlautla (0:00–0:30)', 'Atlautla tiene viento… pero ¿alcanza para un parque eólico?', 'Presentarse: equipo de la Universidad Politécnica de Atlautla. El problema en una frase: queremos energía limpia cerca de la escuela, pero nadie ha medido si el viento alcanza. Hoy damos la respuesta con datos reales.', null, null, null, { k: false, m: false }, { src: 'img/portada.jpg', alt: 'Aerogeneradores en el campo de Atlautla con el Izta-Popo al fondo', cap: 'Video ilustrativo (Wikimedia Commons, CC BY-SA 4.0, Cjp24): así se vería un parque eólico en funcionamiento. En Atlautla el parque aún no existe: por eso primero se mide.', vid: 'video/parque-eolico.mp4' }],
      ['¿Por qué importa? (0:30–1:00)', `Decidir con datos evita gastar ${fmt(r.capexMXN / 1e6, 0)} millones en turbinas que no se pagan.`, `Si este parque se construyera, produciría ${fmt(r.energia)} MWh al año: luz para ${fmt(r.hogares, 0)} hogares y ${fmt(r.co2)} toneladas de CO₂ evitadas cada año. Esa es la importancia para la región: energía limpia, hecha aquí, sin quemar nada. Pero hoy el viento no alcanza: factor de planta ${fmt(r.fp * 100, 1)} % y cada kWh costaría ${fmt(r.lcoeMXN, 2)} pesos. Por eso primero se mide: un parque mal ubicado pierde dinero 20 años, y una universidad que mide su propio viento es la primera de la región en hacerlo, con sus estudiantes.`, null, extraImpacto, null, { k: false, m: false }, { src: 'img/impacto.jpg', alt: 'Pueblo al atardecer con las luces encendidas y aerogeneradores en los cerros', cap: 'Video ilustrativo (Wikimedia Commons, CC0): una turbina generando energía limpia para la región.', tam: 'chica', vid: 'video/turbina.mp4' }],
      ['La solución · 1 de 3: el modelo (1:00–1:35)', 'P_total = ∬ ½ρ|v|³ dS · ∇P = 0: la potencia crece con el cubo del viento.', 'El campo de viento viene del Global Wind Atlas; la curva de potencia es tipo NREL; la energía anual usa Weibull. El gradiente dice hacia dónde moverse y la estela dice cuánto se estorban las turbinas. La fórmula y el esquema completos están en la vista Modelo del simulador.', null, extraModelo, null, { k: false, m: false }, { src: 'img/modelo.jpg', alt: 'El viento fluyendo sobre los cerros hacia los aerogeneradores', cap: 'Ilustración conceptual: el viento empuja las aspas; la potencia crece con el cubo de su velocidad.', tam: 'chica' }],
      ['La solución · 2 de 3: el simulador (1:35–2:05)', 'Mapa 2D con satélite real, vista 3D con relieve verdadero (exagerado ×3) y parámetros que se pueden mover.', 'Todo se puede cambiar en vivo: número de turbinas, separación, dirección del viento y densidad del aire. El simulador recalcula la energía, el factor de planta y el LCOE al instante.', null, null, null, { k: false, m: true }],
      ['La solución · 3 de 3: los datos reales (2:05–2:35)', 'GWA 4.02 m/s · ERA5 de un solo día · relieve CEM 4.0 · densidad ρ ≈ 0.91 estimada.', 'Nada inventado: 121 píxeles reales del Global Wind Atlas, un día de ERA5 (no es clima anual y no se promedia con GWA) y la elevación real del polígono, 2,362.6 m de media. La densidad se estimó con los archivos ERA5 y CEM, no se supuso.', null, extraDatos, null, { k: false, m: false }, { src: 'img/datos.jpg', alt: 'Capas de datos sobre el territorio: viento, relieve y satélite', cap: 'Ilustración conceptual: las capas de datos (viento, relieve, satélite) sobre el mismo territorio.', tam: 'chica' }],
      ['Demostración en vivo (2:35–3:35)', `El algoritmo mueve las ${r.n} turbinas al noroeste y el oeste, donde hay más viento.`, 'Pulsar el botón para verlo en el Mapa 2D: la optimización coloca las turbinas una a una, en vivo. Un minuto de demo. Al terminar, el botón «Volver al pitch» regresa a esta diapositiva con el reloj corriendo.', { etiqueta: '▶ Ver demo en vivo', accion: demoEnVivo }, null, null, { k: false, m: true }],
      ['Resultados clave (3:35–4:10)', `${r.n} turbinas: ${fmt(r.energia)} MWh al año, factor de planta ${fmt(r.fp * 100, 1)} %, LCOE ${fmt(r.lcoeMXN, 2)} MXN/kWh.`, `Esta es la figura que importa: con viento de 4.02 m/s el parque produce poco y cada kWh cuesta ${fmt(r.lcoeMXN, 2)} pesos frente a 2.00 de referencia. A nivel del mar (ρ = 1.225) serían ${fmt(mar.energia)} MWh, pero en Atlautla la densidad estimada es 0.91. La mejor turbina da ${fmt(mejor, 0)} MWh al año y la peor ${fmt(peor, 0)}: el campo es parejo, no hay una turbina estrella. En el campo real, esta figura es la que decide: con ella, la universidad y el municipio ven antes de gastar que el parque no se paga solo, y que lo primero es medir.`, null, null, 'barras', { k: true, m: false }],
      ['Viabilidad (4:10–4:35)', 'Viable medir, no viable construir.', `GWA, ERA5 y CEM son datos abiertos y el código es MIT: el proyecto se puede repetir sin pagar licencias. El parque costaría ${fmt(r.capexMXN / 1e6, 0)} millones (supuesto del modelo); la medición de 12 meses es un estudio previo cuyo costo hay que cotizar. Criterios del profesor: factor de planta ${fmt(r.fp * 100, 1)} % (pide ≥ 20 %), LCOE ${fmt(r.lcoeMXN, 2)} (pide ≤ 2.00), recuperación de ${r.recuperacion === null ? 'más de una vida útil' : años(r.recuperacion, E.p.vida) + ' años'} (pide ≤ 20; no se recupera en la vida útil). Ninguno pasa.`, null, extraViab, null, { k: false, m: false }],
      ['Especies y antes / después (4:35–4:50)', `Antes: el territorio como hoy. Después: ${r.n} torres en el noroeste y el oeste, con estudio de fauna primero.`, 'El polígono está en la zona de influencia del Parque Nacional Izta-Popo y de la Reserva de la Biosfera Los Volcanes. Destaca el teporingo, en peligro de extinción, y hay registros de aguililla cola roja en la zona (eBird). Antes de decidir: inventario de aves y murciélagos, no ubicar en corredores de vuelo y MIA ante SEMARNAT. La turbina más cercana a la escuela quedaría a unos 408 m (coordenadas aproximadas; el modelo no tiene zonas de exclusión: ni casas ni escuela).', null, extraFauna, null, { k: false, m: false }, { src: 'img/antes-despues.jpg', alt: 'El mismo territorio antes y después de construir el parque', cap: 'Ilustración conceptual del antes y el después (el diseño exacto del simulador es de 6 torres).', tam: 'chica' }],
      ['Nuestra petición (4:50–5:00)', 'Apoyen 12 meses de medición de viento en Atlautla', 'Pedir tres cosas a la rectora: permiso para instalar un punto de medición, un contacto en el área técnica y revisar juntos los resultados en un año. Le conviene a la universidad: sería la primera estación de medición de viento universitaria de la región, hecha por sus propios estudiantes y con datos abiertos, y el costo de la medición está por cotizar. Equipo: Cordova Castillo Monica, Martínez Fuentes Xochiquetzally, Urbina Huerta Josué. Profesor: Javier García Lara. Universidad Politécnica de Atlautla.', null, extraPeticion, null, { k: false, m: false }, { src: 'img/torre-medicion.jpg', alt: 'Torre de medición con anemómetros en un cerro al amanecer', cap: 'Torre de medición con anemómetros: lo que se pide instalar — ilustración.', tam: 'chica' }]];
  }
  // Pitch corto en 5 diapositivas (2 dic 2026): el profesor dijo que 4 o 10 están bien y que
  // lo que manda son los 5 minutos, así que esta es la versión que se presenta — 1 min por
  // diapositiva: portada, por qué importa, solución, resultados y viabilidad, demo en vivo.
  // Mismas cifras y videos en vivo que el pitch de 10; ese mazo queda intacto.
  function pasosPitch5() {
    const r = E.res, mar = M.evaluar(E.ids, { ...E.p, rho: 1.225 });
    const eta = 1 - E.p.perdidas / 100, enT = r.turbinas.map(t => t.kW * eta * 8760 / 1000);
    const mejor = Math.max(...enT), peor = Math.min(...enT);
    const inv = r.capexMXN / 1e6, ret = r.netoMXN > 0 ? r.netoMXN * E.p.vida / 1e6 : 0, mx = Math.max(inv, ret, 1);
    const extraPorQue = `<div class="barras-h"><div><span>Inversión</span><i class="b-inv" style="width:${(inv / mx * 100).toFixed(1)}%"></i><b>${fmt(inv, 0)} M MXN</b></div><div><span>Ahorro neto en ${E.p.vida} años</span><i class="b-ret" style="width:${Math.max(1, ret / mx * 100).toFixed(1)}%"></i><b>${fmt(ret, 0)} M MXN</b></div></div><p class="nota">Supuestos del modelo. La inversión se recuperaría en ${r.recuperacion === null ? 'más de una vida útil' : años(r.recuperacion, E.p.vida) + ' años'}: por eso primero se mide.</p>`;
    const extraImpacto = `<p class="nota">Si el parque se construyera con este diseño (${r.n} turbinas):</p><div class="impacto"><div><b>${fmt(r.energia)}</b><span>MWh al año</span></div><div><b>${fmt(r.hogares, 0)}</b><span>hogares con luz</span></div><div><b>${fmt(r.co2)}</b><span>t de CO₂ evitadas al año</span></div></div>` + extraPorQue;
    const extraModelo5 = `<div class="barra-viento"></div><div class="barra-viento-leyenda"><span>${fmt(D.referencia.min, 2)} m/s · sureste</span><span>media ${fmt(D.referencia.media, 2)} m/s</span><span>${fmt(D.referencia.max, 2)} m/s · noroeste</span></div><p class="nota">121 píxeles reales del Global Wind Atlas (11×11, 2.89 × 3.06 km). El viento es mayor al noroeste y menor al sureste: por eso las turbinas van ahí.</p>`;
    const extraViab5 = `<p class="nota">Criterios del profesor: factor de planta ${fmt(r.fp * 100, 1)} % (pide ≥ 20 %) · LCOE ${fmt(r.lcoeMXN, 2)} (pide ≤ 2.00) · recuperación ${r.recuperacion === null ? 'más de una vida útil' : años(r.recuperacion, E.p.vida) + ' años'} (pide ≤ 20). Ninguno pasa. Fuentes (APA): Davis et al. (2023, GWA) · Hersbach et al. (2020, ERA5) · INEGI (2024).</p>`;
    return [
      ['Parque Eólico Atlautla (0:00–1:00)', 'Atlautla tiene viento… pero ¿alcanza para un parque eólico?', 'Presentarse: equipo de la Universidad Politécnica de Atlautla. El problema en una frase: queremos energía limpia cerca de la escuela, pero nadie ha medido si el viento alcanza. Hoy damos la respuesta con datos reales.', null, null, null, { k: false, m: false }, { src: 'img/portada.jpg', alt: 'Aerogeneradores en el campo de Atlautla con el Izta-Popo al fondo', cap: 'Video ilustrativo (Wikimedia Commons, CC BY-SA 4.0, Cjp24): así se vería un parque eólico en funcionamiento. En Atlautla el parque aún no existe: por eso primero se mide.', vid: 'video/parque-eolico.mp4' }],
      ['¿Por qué importa? (1:00–2:00)', `Decidir con datos evita gastar ${fmt(r.capexMXN / 1e6, 0)} millones en turbinas que no se pagan.`, `Si este parque se construyera, produciría ${fmt(r.energia)} MWh al año: luz para ${fmt(r.hogares, 0)} hogares y ${fmt(r.co2)} toneladas de CO₂ evitadas cada año. Esa es la importancia para la región: energía limpia, hecha aquí, sin quemar nada. Pero hoy el viento no alcanza: factor de planta ${fmt(r.fp * 100, 1)} % y cada kWh costaría ${fmt(r.lcoeMXN, 2)} pesos. Por eso primero se mide: un parque mal ubicado pierde dinero 20 años, y una universidad que mide su propio viento es la primera de la región en hacerlo, con sus estudiantes.`, null, extraImpacto, null, { k: false, m: false }, { src: 'img/impacto.jpg', alt: 'Pueblo al atardecer con las luces encendidas y aerogeneradores en los cerros', cap: 'Video ilustrativo (Wikimedia Commons, CC0): una turbina generando energía limpia para la región.', tam: 'chica', vid: 'video/turbina.mp4' }],
      ['La solución: modelo + simulador + datos (2:00–3:00)', 'P_total = ∬ ½ρ|v|³ dS · ∇P = 0: la potencia crece con el cubo del viento.', 'El campo de viento viene del Global Wind Atlas: 121 píxeles reales de 4.02 metros por segundo de media, más al noroeste y menos al sureste, por eso las turbinas van ahí. La curva de potencia es tipo NREL y la energía anual usa Weibull con k igual a 1.7, medido con los archivos ERA5. La densidad del aire es 0.91, estimada con ERA5 y la elevación real, no supuesta. El simulador mueve todo en vivo: número de turbinas, separación, dirección del viento y densidad, y recalcula la energía, el factor de planta y el costo al instante. Los datos son abiertos: un día de ERA5, que no es clima anual y no se promedia con el Atlas, y la elevación real del polígono, 2,362.6 metros de media.', null, extraModelo5, null, { k: false, m: true }],
      ['Resultados y viabilidad (3:00–4:00)', `${r.n} turbinas: ${fmt(r.energia)} MWh al año, factor de planta ${fmt(r.fp * 100, 1)} %, LCOE ${fmt(r.lcoeMXN, 2)} MXN/kWh.`, `Con viento de 4.02, el parque produce ${fmt(r.energia)} MWh al año y cada kWh cuesta ${fmt(r.lcoeMXN, 2)} pesos frente a 2.00 de referencia. A nivel del mar serían ${fmt(mar.energia)} MWh, pero aquí la densidad estimada es 0.91. La mejor da ${fmt(mejor, 0)} MWh al año y la peor ${fmt(peor, 0)}: el campo es parejo, no hay una turbina estrella. Los tres criterios no pasan: factor de planta ${fmt(r.fp * 100, 1)} % (pide ≥ 20 %), LCOE ${fmt(r.lcoeMXN, 2)} (pide ≤ 2.00), recuperación de ${r.recuperacion === null ? 'más de una vida útil' : años(r.recuperacion, E.p.vida) + ' años'} (pide ≤ 20). La aplicación real es medir en el campo: un punto de medición en la escuela, 12 meses de viento, y con eso decidir si se construye. Todo con datos abiertos y software libre, sin licencias, y con citas en APA. Falta el estudio de fauna: el teporingo, en peligro, vive aquí y no hay inventario del polígono.`, null, extraViab5, 'barras', { k: false, m: false }],
      ['Demostración en vivo (4:00–5:00)', `El algoritmo mueve las ${r.n} turbinas al noroeste y el oeste, donde hay más viento.`, 'Ahora lo vemos en vivo: al pulsar el botón, el algoritmo coloca las turbinas una a una donde más producen juntas. Al terminar, volvemos aquí. Y con esto pedimos tres cosas a la rectora: permiso para instalar un punto de medición, un contacto en el área técnica y revisar juntos los resultados en un año. Sería la primera estación universitaria de medición de viento de la región, hecha por sus estudiantes y con datos abiertos.', { etiqueta: '▶ Ver demo en vivo', accion: demoEnVivo }, null, null, { k: false, m: true }]];
  }
  function dibujarBarrasPitch() {
    // Figura de la diapositiva 7: energía por turbina, en vivo, ordenada por celda como la tabla de Resultados.
    const cv = $('#pGraf'); if (!cv) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const r = E.res, eta = 1 - E.p.perdidas / 100, mar = M.evaluar(E.ids, { ...E.p, rho: 1.225 });
    const pares = r.turbinas.map((t, i) => ({ c: M.CELDAS[t.id], a: t.kW * eta * 8760 / 1000, b: mar.turbinas[i].kW * eta * 8760 / 1000 })).sort((x, y) => x.c.r - y.c.r || x.c.c - y.c.c);
    if (!pares.length) return;
    const maxV = Math.max(...pares.map(p => p.b)) * 1.18, m = { l: 56, r: 16, t: 30, b: 46 }, plotW = W - m.l - m.r, plotH = H - m.t - m.b;
    ctx.fillStyle = '#fff'; ctx.font = '700 16px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Energía por turbina (MWh/año)', m.l, 20);
    ctx.strokeStyle = '#24507a'; ctx.fillStyle = '#bcd'; ctx.font = '12px sans-serif'; ctx.textAlign = 'right';
    [0, 0.5, 1].forEach(f => { const y = m.t + plotH - f * plotH, v = maxV * f; ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(W - m.r, y); ctx.stroke(); ctx.fillText(fmt(v, 0), m.l - 8, y + 4); });
    const n = pares.length, gw = plotW / n, bw = Math.min(36, gw * 0.30);
    pares.forEach((p, i) => {
      const x0 = m.l + i * gw + (gw - 2 * bw - 8) / 2, ha = p.a / maxV * plotH, hb = p.b / maxV * plotH;
      ctx.fillStyle = '#60a5fa'; ctx.fillRect(x0, m.t + plotH - ha, bw, ha);
      ctx.fillStyle = '#facc15'; ctx.fillRect(x0 + bw + 8, m.t + plotH - hb, bw, hb);
      ctx.fillStyle = '#fff'; ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(fmt(p.a, 0), x0 + bw / 2, m.t + plotH - ha - 6);
      ctx.fillText(fmt(p.b, 0), x0 + bw + 8 + bw / 2, m.t + plotH - hb - 6);
      ctx.fillStyle = '#cfe0ef'; ctx.font = '12px sans-serif';
      ctx.fillText('T' + (i + 1) + ' (' + p.c.r + ',' + p.c.c + ')', m.l + i * gw + gw / 2, H - 20);
    });
    ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = '#60a5fa'; ctx.fillRect(m.l, H - 14, 14, 12); ctx.fillStyle = '#fff'; ctx.fillText('En Atlautla (ρ ≈ 0.91)', m.l + 20, H - 4);
    ctx.fillStyle = '#facc15'; ctx.fillRect(m.l + 190, H - 14, 14, 12); ctx.fillStyle = '#fff'; ctx.fillText('A nivel del mar (ρ = 1.225)', m.l + 210, H - 4);
  }
  function pasosResultados() {
    return [
      ['Energía por turbina', tablaPorTurbina(), (() => { const eta = 1 - E.p.perdidas / 100, e = E.res.turbinas.map(t => t.kW * eta * 8760 / 1000), mx = Math.max(...e), mn = Math.min(...e); return `Guion · Cada turbina produce entre ${fmt(mn, 0)} y ${fmt(mx, 0)} MWh al año con la densidad real (ρ ≈ 0.91); la diferencia entre la mejor y la peor es de solo ${fmt(mx - mn, 0)} MWh: el viento es parejo y todas producen poco.`; })(), null],
      ['Resultados por número de turbinas', tablaPorNumero(), 'Guion · Cada turbina extra suma unos 400 MWh al año (caso base, k = 1.7), pero el factor de planta baja y el LCOE sube: añadir turbinas no arregla la viabilidad. La mejor siempre es la primera, en la celda (0,0), al noroeste.', null],
      ['Viabilidad', tablaViabilidad(), (() => { const q = M.evaluar(E.ids, { ...E.p, rho: 0.91 }), v = M.velocidadParaFP(0.20, { ...E.p, rho: 0.91 }); return `Guion · Ningún criterio pasa: factor de planta ${fmt(q.fp * 100, 2)} % frente a 20 % pedido, LCOE ${fmt(q.lcoeMXN, 2)} frente a 2.00, ${q.recuperacion === null ? 'sin recuperación' : años(q.recuperacion, E.p.vida) + ' años de recuperación'} frente a 20 de vida útil. Harían falta ${v === null ? '—' : fmt(v, 2)} m/s de media; hoy hay ${fmt(D.referencia.media, 2)}.`; })(), null],
      ['Especies y fauna', '<p>El polígono está en la zona de influencia del Parque Nacional Izta-Popo y de la Reserva de la Biosfera Los Volcanes. Destaca el teporingo (conejo de los volcanes, en peligro de extinción). Hay registros de aguililla cola roja en la zona (eBird). Medidas: inventario de aves y murciélagos antes de construir, no ubicar en corredores de vuelo, monitoreo de mortalidad y MIA ante SEMARNAT. Pendiente: no hay inventario del polígono exacto; falta un estudio de campo de al menos un año. La turbina más cercana a la escuela quedaría a unos 408 m (coordenadas aproximadas; sin zonas de exclusión modeladas).</p>', 'Guion · Sin inventario de campo no se puede decir que el sitio es seguro para la fauna: el estudio de un año es parte de lo que se pide.', null],
      ['Antes y después de construir el parque', `<p><b>Antes:</b> en el Mapa 2D, con el botón Limpiar, se ve el territorio tal como es hoy (satélite real, mapa de viento y curvas). <b>Después:</b> con Optimizar, las ${E.res.n} turbinas aparecen en el noroeste y el oeste, donde hay más viento. Lo mismo se puede comparar en la vista 3D. Cambios: ${E.res.n} torres, energía, CO₂ evitado, caminos, cimentaciones y línea eléctrica. El ruido y la sombra intermitente no están modelados.</p>`, 'Guion · La comparación antes/después se hace en vivo en el Mapa 2D: Limpiar es el antes, Optimizar es el después.', null],
      ['Temporadas del año', '<table><tr><th>Temporada</th><th>Viento (m/s)</th><th>Estado</th></tr><tr><td>Invierno</td><td>—</td><td>Sin datos</td></tr><tr><td>Primavera</td><td>—</td><td>Sin datos</td></tr><tr><td>Verano</td><td>—</td><td>Sin datos</td></tr><tr><td>Otoño</td><td>oct 2.33 · nov 1.75</td><td>Verificado (ERA5, 53 días)</td></tr></table><p class="nota">Verificado con el archivo ERA5 real del paquete (1,272 horas, nodo 19.0°N, -98.75°): media 2.09 m/s en los 53 días. El viento ya baja de octubre a noviembre, pero no se puede afirmar nada de las otras temporadas hasta tener el ERA5 de todo un año (o multianual). La energía anual sigue mandándola el GWA (4.02 m/s).</p>', 'Guion · Solo hay 53 días, así que de temporadas solo se puede mostrar este primer indicio de otoño. Para hablar de las cuatro temporadas falta el ERA5 de todo 2023.', null]];
  }
  function pasos() { return P.modo === 'resultados' ? pasosResultados() : P.modo === 'pitch5' ? pasosPitch5() : pasosPitch(); }
  function pintarPitch() {
    const l = pasos(), s = l[P.i], r = E.res, esRes = P.modo === 'resultados';
    $('#pModo').textContent = esRes ? 'Presentación de resultados' : P.modo === 'pitch5' ? 'Pitch 5 diapositivas · 5 minutos' : 'Pitch · 5 minutos';
    $('#pTitulo').textContent = s[0].replace(/ \(.*\)/, ''); $('#pFrase').innerHTML = s[1]; $('#pGuion').textContent = s[2];
    $('#pPaso').textContent = `${P.i + 1} / ${l.length}`;
    $('#pReloj').hidden = esRes; $('#pTimer').hidden = esRes;
    const acc = s[3];
    $('#pAccion').hidden = !acc;
    if (acc) $('#pAccion').textContent = acc.etiqueta;
    const esGraf = !esRes && s[5] === 'barras';
    // Cada diapositiva muestra solo lo que le toca (s[6] = {kpis, mapa}): la portada, los datos,
    // la viabilidad y la petición van limpias; el mapa solo en Simulador y Demo;
    // las cifras solo en Resultados. En la presentación de resultados no se muestra nada de esto.
    const vis = s[6] || { k: false, m: false };
    $('#pMapa').hidden = esRes || esGraf || !vis.m; $('#pGrafWrap').hidden = !esGraf; $('#pCifras').hidden = esRes || !vis.k;
    $('#pExtra').innerHTML = esRes ? '' : (s[4] || '');
    const img = esRes ? null : s[7];
    $('#pFigura').hidden = !img;
    $('#pFigura').classList.toggle('chica', !!(img && img.tam === 'chica'));
    const vid = $('#pVideo');
    if (img && img.vid) {
      // Diapositiva con video: se muestra el video (en bucle, sin sonido) y la imagen queda como póster.
      $('#pImg').hidden = true; vid.hidden = false;
      if (vid.dataset.src !== img.vid) { vid.src = img.vid; vid.poster = img.src; vid.dataset.src = img.vid; }
      vid.play().catch(() => {});
      $('#pImgCap').textContent = img.cap;
    } else {
      vid.pause(); vid.hidden = true; $('#pImg').hidden = false;
      if (img) { $('#pImg').src = img.src; $('#pImg').alt = img.alt; $('#pImgCap').textContent = img.cap; }
    }
    const prog = $('#pProgreso i'); if (prog) prog.style.width = ((P.i + 1) / l.length * 100).toFixed(1) + '%';
    // Entrada animada de cada diapositiva.
    ['#pTitulo', '#pFrase'].forEach(sel => { const el = $(sel); el.classList.remove('anim'); void el.offsetWidth; el.classList.add('anim'); });
    if (esGraf) dibujarBarrasPitch();
    if (!esRes && vis.k) kpis($('#pCifras'), [['m/s de viento medio (GWA, 100 m)', D.referencia.media, 2], ['MWh al año', r.energia, 0], ['% factor de planta', r.fp * 100, 1]]);
  }
  const reloj = () => { const s = Math.max(0, Math.ceil(P.resto)); $('#pReloj').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function abrirPitch(modo, continuar) {
    P.modo = modo || 'pitch';
    E.modo = 'clima'; E.playHora = false;
    if (continuar && P.vuelta) { P.i = P.vuelta.i; P.resto = P.vuelta.resto; P.corre = P.vuelta.corre; P.ultimo = Date.now(); }
    else { P.i = 0; P.resto = 300; P.corre = false; $('#pGuion').hidden = false; $('#pGuionBtn').textContent = 'Ocultar guion'; }
    $('#pTimer').textContent = P.corre ? 'Pausar' : 'Iniciar';
    $('#btnVolverPitch').hidden = true;
    $('#pitch').hidden = false; reloj(); pintarPitch();
    if ($('#pitch').requestFullscreen) $('#pitch').requestFullscreen().catch(() => aviso('Pantalla completa no permitida; use F11.'));
  }
  function cerrarPitch() { const v = $('#pVideo'); if (v) v.pause(); $('#pitch').hidden = true; if (document.fullscreenElement) document.exitFullscreen(); }
  function demoEnVivo() {
    // Guardar la diapositiva, el reloj y el mazo para volver al pitch sin perderlos.
    P.vuelta = { i: P.i, resto: P.resto, corre: P.corre, modo: P.modo };
    cerrarPitch(); ir('sim2d');
    $('#btnVolverPitch').hidden = false;
    // Empezar de un diseño al azar: si no, el diseño ya está optimizado y la animación no mueve nada.
    detenerOpt(); E.ids = M.aleatoria(E.p.nTurb || 6, E.p); cambio();
    setTimeout(optimizar, 350);
  }

  /* ================= Render y navegación ================= */
  function render() {
    const r = E.res;
    pintarControles(); pintarReproductores(); rosa($('#rosaCtl'), E.p.dir);
    const bad = r.violaciones;
    $('#violaciones').innerHTML = bad.map(v => `<p class="error">Restricción violada: turbinas (${M.CELDAS[v.a].r},${M.CELDAS[v.a].c}) y (${M.CELDAS[v.b].r},${M.CELDAS[v.b].c}) a ${fmt(v.d)} m; mínimo ${fmt(v.minimo)} m.</p>`).join('');
    $('#btnOptimo').disabled = bad.length > 0 || !r.n;
    if (E.vista === 'inicio') {
      kpis($('#kpisInicio'), principales(r));
      $('#notaInicio').textContent = `Estimación anual para ${r.n} turbinas de ${fmt(M.potNominal(E.p))} kW, con GWA ${fmt(E.p.vMedia, 4)} m/s, Weibull y pérdidas supuestas. Densidad del sitio ρ ≈ 0.91 kg/m³ (estimada con ERA5 + CEM); a nivel del mar (ρ = 1.225) la energía sería mayor (ver Resultados).`;
      $('#hallazgo').textContent = `Factor de planta de ${fmt(r.fp * 100, 1)} % y LCOE de ${fmt(r.lcoeMXN, 2)} MXN/kWh: hoy conviene medir, no construir.`;
    }
    if (E.vista === 'sim2d') { kpis($('#kpisSim'), completos(r).slice(1, 7)); pintarOpt(); }
    if (E.vista === 'sim3d') kpis($('#kpis3d'), completos(r));
    if (E.vista === 'lab') pintarLab();
    if (E.vista === 'clima') pintarClima(true);
    if (E.vista === 'resultados') pintarResultados();
    if (!$('#pitch').hidden) pintarPitch();
  }
  function ir(v) {
    E.vista = v;
    $$('.vista').forEach(s => s.classList.toggle('activa', s.id === 'v-' + v));
    $$('#nav button').forEach(b => b.classList.toggle('activa', b.dataset.vista === v));
    window.scrollTo(0, 0); render();
    if (v === 'sim3d') iniciar3d();
  }

  /* ================= Bucle de animación ================= */
  let antes = 0;
  function bucle(t) {
    const dt = Math.min(0.05, (t - antes) / 1000 || 0); antes = t;
    if (E.playHora) {
      E.relojHora += dt;
      if (E.relojHora > 1) { E.relojHora = 0; E.hora = (E.hora + 1) % 24; pintarReproductores(); if (E.vista === 'clima') pintarClima(true); }
    }
    if (E.opt && E.opt.play) {
      E.opt.reloj += dt;
      if (E.opt.reloj > 0.9) { E.opt.reloj = 0; if (E.opt.i < E.opt.hist.length - 1) pasoOpt(E.opt.i + 1); else { E.opt.play = false; pintarOpt(); } }
    }
    if (!$('#pitch').hidden) mapaPitch.dibujar(dt, t);
    else if (E.vista === 'inicio') mini.dibujar(dt, t);
    else if (E.vista === 'sim2d') mapa.dibujar(dt, t);
    else if (E.vista === 'sim3d' && v3d) v3d.dibujar(dt);
    if (P.corre && !$('#pitch').hidden) { const ahora = Date.now(); P.resto -= (ahora - P.ultimo) / 1000; P.ultimo = ahora; reloj(); if (P.resto <= 0) { P.corre = false; aviso('Tiempo terminado.'); } }
    requestAnimationFrame(bucle);
  }

  /* ================= Inicio ================= */
  function iniciar() {
    mapa = window.Mapa2D.crear($('#mapa'), api);
    mini = window.Mapa2D.crear($('#mapaMini'), api, { mini: true });
    mapaPitch = window.Mapa2D.crear($('#mapaPitch'), api, { mini: true });
    E.ids = M.aleatoria(E.p.nTurb, E.p); E.mio = { ids: [...E.ids] };
    const o = M.optimizar(E.ids, E.ids.length, E.p); E.ids = [...o.ids]; E.optimo = { ids: [...o.ids] };
    E.res = M.evaluar(E.ids, E.p);
    armarControles(); armarReproductores(); armarTabla(); armarEconomia();
    $$('.leyenda').forEach(el => el.innerHTML = `<i style="background:linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(f => 'rgb(' + window.Mapa2D.rampa(f) + ')').join(',')})"></i><div><span>3.76 m/s</span><span>Velocidad media GWA a 100 m (toda la escala abarca solo 0.45 m/s)</span><span>4.21 m/s</span></div>`);

    $$('#nav button').forEach(b => b.onclick = () => ir(b.dataset.vista));
    $$('[data-ir]').forEach(b => b.onclick = () => ir(b.dataset.ir));
    $('#btnTema').onclick = () => { const h = document.documentElement; h.dataset.tema = h.dataset.tema === 'claro' ? 'oscuro' : 'claro'; render(); };
    $('#btnOpt').onclick = optimizar;
    $('#btnLimpiar').onclick = () => { detenerOpt(); E.ids = []; cambio(); };
    $('#btnCuad').onclick = () => { detenerOpt(); E.ids = M.cuadricula(+$('#c-nTurb').value, E.p); cambio(); };
    $('#btnAzar').onclick = () => { detenerOpt(); E.ids = M.aleatoria(+$('#c-nTurb').value, E.p); cambio(); };
    $('#btnMio').onclick = () => { if (!E.ids.length) return aviso('No hay turbinas.'); E.mio = { ids: [...E.ids] }; aviso('Mi diseño guardado.'); };
    $('#btnOptimo').onclick = () => { E.optimo = { ids: [...E.ids] }; aviso('Guardado como diseño óptimo de referencia.'); };
    $('#btnComparar').onclick = () => { ir('resultados'); $('#comparador').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    $('#optPlay').onclick = () => { if (!E.opt) return; if (E.opt.i === E.opt.hist.length - 1) pasoOpt(0); E.opt.play = !E.opt.play; pintarOpt(); };
    $('#optAnt').onclick = () => { if (E.opt) { E.opt.play = false; pasoOpt(E.opt.i - 1); } };
    $('#optSig').onclick = () => { if (E.opt) { E.opt.play = false; pasoOpt(E.opt.i + 1); } };
    $$('#capas input').forEach(c => c.onchange = () => { mapa.capas[c.dataset.capa] = c.checked; });
    $('#zMas').onclick = () => mapa.acercar(0.2); $('#zMenos').onclick = () => mapa.acercar(-0.2);
    const girar = d => { detenerOpt(); E.p.dir = (Math.round(d) + 360) % 360; E.modo = 'clima'; E.playHora = false; cambio(); };
    const rc = $('#rosaCtl');
    rc.onpointerdown = e => { const b = rc.getBoundingClientRect(); girar(Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180 / Math.PI); };
    rc.onkeydown = e => { if (e.key === 'ArrowLeft') girar(E.p.dir - 10); if (e.key === 'ArrowRight') girar(E.p.dir + 10); };
    $$('[data-cam]').forEach(b => b.onclick = () => v3d ? v3d.vista(b.dataset.cam) : aviso('Vista 3D no disponible.'));
    $('#btnPlay3d').onclick = e => { E.play3d = !E.play3d; e.target.textContent = E.play3d ? 'Pausa' : 'Play'; };
    $('#btnRelieve').onclick = e => { const on = v3d && v3d.relieve(!v3d.esRelieve()); e.target.textContent = on ? 'Altura = viento' : 'Relieve real'; e.target.classList.toggle('ambar', !!on); aviso(on ? 'Relieve real (CEM 4.0, ×3). El color sigue siendo el viento.' : 'Altura = velocidad del viento.'); };
    $('#vel3d').onchange = e => { E.vel3d = +e.target.value; };
    $('#btnPng3d').onclick = png3d; $('#xPng3d').onclick = png3d;
    $('#xCsv').onclick = csvResultados; $('#xPng').onclick = pngGraficas; $('#xPdf').onclick = reporte; $('#xDiap').onclick = diapositivas;
    $('#xMalla').onclick = () => csv('malla_gwa_11x11.csv', [['row', 'col', 'latitude', 'longitude', 'wind_mean_100m_m_s'], ...M.CELDAS.map(c => [c.r, c.c, c.lat, c.lon, c.v])]);
    $('#btnPitch').onclick = () => abrirPitch('pitch'); $('#btnPitch5').onclick = () => abrirPitch('pitch5'); $('#btnResultados').onclick = () => abrirPitch('resultados'); $('#pSalir').onclick = cerrarPitch;
    $('#btnVolverPitch').onclick = () => abrirPitch((P.vuelta && P.vuelta.modo) || 'pitch', true);
    $('#pAccion').onclick = () => { const s = pasos()[P.i]; if (s[3]) s[3].accion(); };
    // Ocultar el guion al proyectar: las diapositivas quedan solo con título y figuras (rúbrica: sin párrafos).
    $('#pGuionBtn').onclick = () => { const g = $('#pGuion'); g.hidden = !g.hidden; $('#pGuionBtn').textContent = g.hidden ? 'Mostrar guion' : 'Ocultar guion'; };
    $('#pAnt').onclick = () => { P.i = Math.max(0, P.i - 1); pintarPitch(); };
    $('#pSig').onclick = () => { P.i = Math.min(pasos().length - 1, P.i + 1); pintarPitch(); };
    $('#pTimer').onclick = e => { P.corre = !P.corre; P.ultimo = Date.now(); e.target.textContent = P.corre ? 'Pausar' : 'Iniciar'; };
    document.addEventListener('keydown', e => {
      if ($('#pitch').hidden) return;
      if (e.key === 'Escape') cerrarPitch(); if (e.key === 'ArrowRight') $('#pSig').click(); if (e.key === 'ArrowLeft') $('#pAnt').click();
    });
    window.addEventListener('resize', () => { clearTimeout(window._rz); window._rz = setTimeout(render, 200); });

    ir('inicio');
    // La miniatura se necesita para reporte y diapositivas
    mini.dibujar(0, 0);
    if (!validaciones().every(v => v[1])) { aviso('ERROR de validación de datos: revise la vista Modelo.', 15000); $('#notaInicio').insertAdjacentHTML('afterend', '<p class="error">ERROR: los datos no coinciden con los valores de referencia.</p>'); }
    requestAnimationFrame(bucle);
    cargarLibrerias();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e.message));
  }
  iniciar();
})();
