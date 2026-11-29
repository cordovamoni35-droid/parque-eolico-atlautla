/* mapa2d.js — Mapa 2D en canvas, con Leaflet como mapa base opcional. */
(function (g) {
  'use strict';
  const M = g.Modelo, D = g.Datos, N = M.N;
  const ESTOPS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  const VMIN = D.referencia.min, VMAX = D.referencia.max;
  function rampa(t) { // escala viridis
    t = Math.max(0, Math.min(1, t)) * 4;
    const i = Math.min(3, Math.floor(t)), f = t - i;
    return ESTOPS[i].map((a, k) => Math.round(a + (ESTOPS[i + 1][k] - a) * f));
  }
  const color = (v, a = 1) => `rgba(${rampa((v - VMIN) / (VMAX - VMIN))},${a})`;
  /* Interpolación bilineal: SOLO visual. fr, fc en índices de fila y columna. */
  function bilineal(fr, fc) {
    fr = Math.max(0, Math.min(N - 1, fr)); fc = Math.max(0, Math.min(N - 1, fc));
    const r = Math.min(N - 2, Math.floor(fr)), c = Math.min(N - 2, Math.floor(fc)), a = fr - r, b = fc - c, m = D.matriz;
    return m[r][c] * (1 - a) * (1 - b) + m[r + 1][c] * a * (1 - b) + m[r][c + 1] * (1 - a) * b + m[r + 1][c + 1] * a * b;
  }
  function flecha(x, x0, y0, dx, dy) {
    const a = Math.atan2(dy, dx), L = Math.hypot(dx, dy);
    x.beginPath(); x.moveTo(x0 - dx / 2, y0 - dy / 2); x.lineTo(x0 + dx / 2, y0 + dy / 2); x.stroke();
    x.save(); x.translate(x0 + dx / 2, y0 + dy / 2); x.rotate(a); x.beginPath();
    const s = Math.min(6, L * 0.45); x.moveTo(0, 0); x.lineTo(-s, -s * 0.6); x.lineTo(-s, s * 0.6); x.closePath(); x.fill(); x.restore();
  }

  /* api: { estado(), turbinas(), viento(), agregar(id), mover(de,a), eliminar(id) } */
  function crear(canvas, api, opc = {}) {
    const x = canvas.getContext('2d');
    const capas = { calor: true, suave: false, curvas: true, flechas: true, particulas: true, grad: false, base: true };
    let leaf = null, W = 0, H = 0, zoom = 1, arrastre = null, ultimo = { t: 0, id: -1 };
    const rnd = (() => { let s = M.SEMILLA; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const part = Array.from({ length: opc.mini ? 60 : 180 }, () => ({ u: rnd() * N, v: rnd() * N, vida: rnd() * 3 }));
    const angulos = new Map();
    const W0 = D.longitudes[0] - D.paso / 2, N0 = D.latitudes[0] + D.paso / 2, EXT = D.paso * N;

    function proy(lat, lon) {
      if (leaf) { const p = leaf.latLngToContainerPoint([lat, lon]); return [p.x, p.y]; }
      const s = Math.min(W / (EXT * M.MLON), H / (EXT * M.MLAT)) * 0.92 * zoom;
      return [W / 2 + (lon - (W0 + EXT / 2)) * M.MLON * s, H / 2 - (lat - (N0 - EXT / 2)) * M.MLAT * s];
    }
    function marco() { // rectángulo de la malla en píxeles
      const [x0, y0] = proy(N0, W0), [x1, y1] = proy(N0 - EXT, W0 + EXT);
      return { x0, y0, cw: (x1 - x0) / N, ch: (y1 - y0) / N };
    }
    const centro = (m, r, c) => [m.x0 + (c + 0.5) * m.cw, m.y0 + (r + 0.5) * m.ch];

    function activarBase(div) {
      if (!g.L || !div || leaf) return;
      try {
        leaf = g.L.map(div, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
          touchZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25, zoomAnimation: false });
        leaf.setView([19.027, -98.78], 14);
        /* Historial del mapa base: tile.openstreetmap.org devolvía "Access blocked"
           y basemaps.cartocdn.com ahora pide API KEY (marca de agua "API KEY REQUIRED").
           Se usa Esri World Imagery (satélite real, sin llave): es la vista real del
           territorio de Atlautla. OJO: Esri usa el orden /tile/{z}/{y}/{x}, no {z}/{x}/{y}. */
        const capa = g.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' });
        let errores = 0;
        capa.on('tileerror', () => {
          errores++;
          if (errores >= 3 && leaf) { /* sin mapa base: queda el mapa propio, que ya funciona */
            leaf.removeLayer(capa);
            const casilla = document.querySelector('input[data-capa="base"]');
            if (casilla) casilla.checked = false;
            console.warn('Mapa base no disponible: se usa solo el mapa propio.');
          }
        });
        capa.addTo(leaf);
        W = 0; // obliga a reencuadrar
      } catch (e) { leaf = null; console.warn('Leaflet no disponible:', e.message); }
    }
    function ajustar() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      const dpr = Math.min(2, g.devicePixelRatio || 1);
      if (w !== W || h !== H || canvas.width !== Math.round(w * dpr)) {
        W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        if (leaf) { leaf.invalidateSize(); leaf.setView([19.027, -98.78], leaf.getBoundsZoom([[N0 - EXT, W0], [N0, W0 + EXT]]) + (zoom - 1) * 2); }
      }
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }
    function acercar(d) { zoom = Math.max(0.6, Math.min(2.2, zoom + d)); W = 0; }

    function curvas(m) { // marching squares sobre los centros de píxel
      x.lineWidth = 1.2; x.font = '10px system-ui';
      for (let nivel = 3.8; nivel < 4.21; nivel += 0.05) {
        let etiquetado = false;
        x.strokeStyle = 'rgba(255,255,255,.9)'; x.beginPath();
        let pos = null;
        for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
          const esq = [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]], pts = [];
          for (let k = 0; k < 4; k++) {
            const [a, b] = esq[k], [d, e] = esq[(k + 1) % 4], va = D.matriz[a][b], vb = D.matriz[d][e];
            if ((va >= nivel) !== (vb >= nivel)) { const t = (nivel - va) / (vb - va); pts.push(centro(m, a + (d - a) * t, b + (e - b) * t)); }
          }
          for (let k = 0; k + 1 < pts.length; k += 2) { x.moveTo(...pts[k]); x.lineTo(...pts[k + 1]); if (!etiquetado && r >= 4) { pos = pts[k]; etiquetado = true; } }
        }
        x.stroke();
        if (pos && !opc.mini) { x.fillStyle = '#000'; x.fillRect(pos[0] - 12, pos[1] - 7, 26, 12); x.fillStyle = '#fff'; x.fillText(nivel.toFixed(2), pos[0] - 10, pos[1] + 3); }
      }
    }

    function dibujar(dt, t) {
      if (!ajustar()) return;
      const E = api.estado(), m = marco(), viento = api.viento();
      x.clearRect(0, 0, W, H);
      if (leaf) leaf.getContainer().style.visibility = capas.base ? 'visible' : 'hidden';
      const alfa = leaf && capas.base ? 0.6 : 1;
      if (capas.calor) {
        const sub = capas.suave ? 4 : 1;
        for (let i = 0; i < N * sub; i++) for (let j = 0; j < N * sub; j++) {
          const v = capas.suave ? bilineal((i + 0.5) / sub - 0.5, (j + 0.5) / sub - 0.5) : D.matriz[i][j];
          x.fillStyle = color(v, alfa);
          x.fillRect(m.x0 + j * m.cw / sub, m.y0 + i * m.ch / sub, m.cw / sub + 0.6, m.ch / sub + 0.6);
        }
      }
      x.strokeStyle = 'rgba(255,255,255,.25)'; x.lineWidth = 1;
      for (let i = 0; i <= N; i++) {
        x.beginPath(); x.moveTo(m.x0, m.y0 + i * m.ch); x.lineTo(m.x0 + N * m.cw, m.y0 + i * m.ch);
        x.moveTo(m.x0 + i * m.cw, m.y0); x.lineTo(m.x0 + i * m.cw, m.y0 + N * m.ch); x.stroke();
      }
      if (capas.curvas) curvas(m);
      x.strokeStyle = '#f5a800'; x.lineWidth = 3; x.beginPath();
      D.area.geometry.coordinates[0].forEach(([lon, lat], i) => x[i ? 'lineTo' : 'moveTo'](...proy(lat, lon))); x.stroke();

      const rad = viento.dir * Math.PI / 180, ux = -Math.sin(rad), uy = Math.cos(rad); // pantalla: y hacia abajo
      const esc = viento.escala; // v mostrada = v píxel × escala
      if (capas.flechas && !opc.mini) {
        x.strokeStyle = x.fillStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 1.3;
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
          const L = Math.min(m.cw, m.ch) * 0.7 * Math.min(1, D.matriz[r][c] * esc / 5);
          flecha(x, ...centro(m, r, c), ux * L, uy * L);
        }
      }
      if (capas.particulas) {
        x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1.5; x.beginPath();
        for (const q of part) {
          const paso = bilineal(q.v - 0.5, q.u - 0.5) * esc * dt * 0.4;
          q.u += ux * paso; q.v += uy * paso; q.vida -= dt;
          if (q.u < 0 || q.u > N || q.v < 0 || q.v > N || q.vida < 0) { q.u = rnd() * N; q.v = rnd() * N; q.vida = 1 + rnd() * 3; }
          const px = m.x0 + q.u * m.cw, py = m.y0 + q.v * m.ch;
          x.moveTo(px, py); x.lineTo(px - ux * 9, py - uy * 9);
        }
        x.stroke();
      }
      if (capas.grad && !opc.mini) {
        const G = api.gradiente(), max = Math.max(...G.map(q => q.mag)) || 1;
        x.strokeStyle = x.fillStyle = '#ff2d55'; x.lineWidth = 2;
        for (const q of G) { const c = M.CELDAS[q.id], L = m.cw * 0.85; flecha(x, ...centro(m, c.r, c.c), q.gx / max * L, -q.gy / max * L); }
      }
      if (E.sel !== null) { const c = M.CELDAS[E.sel]; x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(m.x0 + c.c * m.cw, m.y0 + c.r * m.ch, m.cw, m.ch); x.strokeStyle = '#c62828'; x.lineWidth = 2; x.strokeRect(m.x0 + c.c * m.cw, m.y0 + c.r * m.ch, m.cw, m.ch); }

      const malas = new Set(); M.violaciones(E.ids, E.p).forEach(v => { malas.add(v.a); malas.add(v.b); });
      const R = Math.max(7, Math.min(m.cw, m.ch) * 0.48);
      for (const tb of api.turbinas()) {
        const c = M.CELDAS[tb.id], [px, py] = arrastre && arrastre.de === tb.id ? arrastre.pos : centro(m, c.r, c.c);
        const gira = tb.v >= E.p.vIn && tb.v <= E.p.vOut;
        let a = angulos.get(tb.id) ?? (tb.id % 7);
        // Las aspas giran a una velocidad proporcional al viento de cada turbina (ω = v · 1.6):
        // a 4.2 m/s dan ~1 vuelta por segundo, así el giro se ve a simple vista. Sin viento giran despacio.
        a += dt * (gira ? tb.v * 1.6 : tb.v * 0.05); angulos.set(tb.id, a);
        x.fillStyle = malas.has(tb.id) ? '#c62828' : gira ? '#0b2a4a' : '#777';
        x.beginPath(); x.arc(px, py, R, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke();
        x.fillStyle = gira ? '#fff' : '#ddd';
        for (let k = 0; k < 3; k++) { x.save(); x.translate(px, py); x.rotate(a + k * 2.0944); x.beginPath(); x.moveTo(0, -3.5); x.quadraticCurveTo(R * 0.55, -R * 0.32, R * 0.95, 0); x.lineTo(0, 3.5); x.fill(); x.restore(); }
        // Una aspa ámbar marca el giro: si no se ve moverse, no está girando.
        x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = '#f5a800'; x.beginPath(); x.moveTo(0, -3.5); x.quadraticCurveTo(R * 0.55, -R * 0.32, R * 0.95, 0); x.lineTo(0, 3.5); x.fill(); x.restore();
        x.beginPath(); x.arc(px, py, 2.5, 0, 7); x.fillStyle = '#f5a800'; x.fill();
      }
      if (!opc.mini) { // barra de escala y norte
        const px = 500 / M.DX * m.cw; x.fillStyle = '#000a'; x.fillRect(10, H - 34, px + 20, 26); x.fillStyle = '#fff'; x.fillRect(20, H - 15, px, 3); x.font = '12px system-ui'; x.fillText('500 m · N ↑', 20, H - 20);
      }
    }

    /* ---------- interacción ---------- */
    function celdaEn(px, py) {
      const m = marco(), c = Math.floor((px - m.x0) / m.cw), r = Math.floor((py - m.y0) / m.ch);
      return r >= 0 && r < N && c >= 0 && c < N ? r * N + c : null;
    }
    const posDe = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    if (!opc.mini) {
      canvas.addEventListener('pointerdown', e => {
        const pos = posDe(e), id = celdaEn(...pos);
        if (id === null) return;
        const ocupada = api.estado().ids.includes(id);
        arrastre = { de: ocupada ? id : null, inicio: pos, pos, movido: false };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', e => {
        const pos = posDe(e);
        if (arrastre) { arrastre.pos = pos; if (Math.hypot(pos[0] - arrastre.inicio[0], pos[1] - arrastre.inicio[1]) > 6) arrastre.movido = true; }
        api.sobre(arrastre ? null : celdaEn(...pos), pos);
      });
      canvas.addEventListener('pointerup', e => {
        if (!arrastre) return;
        const a = arrastre, id = celdaEn(...posDe(e)); arrastre = null;
        if (a.movido) { if (a.de !== null && id !== null) api.mover(a.de, id); return; }
        if (id === null) return;
        const ahora = performance.now();
        if (a.de !== null) { if (ultimo.id === id && ahora - ultimo.t < 450) api.eliminar(id); else api.sobre(id, a.pos); }
        else api.agregar(id);
        ultimo = { t: ahora, id };
      });
      canvas.addEventListener('pointercancel', () => { arrastre = null; });
      canvas.addEventListener('pointerleave', () => api.sobre(null));
    }
    return { dibujar, capas, activarBase, acercar };
  }
  g.Mapa2D = { crear, color, rampa, bilineal, flecha };
})(window);
