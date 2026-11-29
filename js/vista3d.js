/* vista3d.js — Escena Three.js (r128). Unidades en metros. */
(function (g) {
  'use strict';
  const M = g.Modelo, D = g.Datos, N = M.N;
  const EXAG = 400; // metros de altura dibujados por cada 1 m/s (representa viento, no relieve)
  const alturaV = v => 30 + (v - D.referencia.min) * EXAG;
  const aX = c => (c - (N - 1) / 2) * M.DX, aZ = r => (r - (N - 1) / 2) * M.DY; // norte = -Z
  /* Relieve real (CEM 4.0, INEGI, 15 m): elevación media por celda GWA, verificada
     el 28 nov 2026. Exageración ×3 para que se note (el desnivel real es de 119 m). */
  let modoRelieve = false;
  const EXAG_R = 3, ELEV_MIN = D.elevacionRef.min;
  const bilinealMat = (mat, r, c) => {
    const r0 = Math.max(0, Math.min(N - 2, Math.floor(r))), c0 = Math.max(0, Math.min(N - 2, Math.floor(c)));
    const fr = Math.max(0, Math.min(1, r - r0)), fc = Math.max(0, Math.min(1, c - c0));
    return mat[r0][c0] * (1 - fr) * (1 - fc) + mat[r0][c0 + 1] * (1 - fr) * fc + mat[r0 + 1][c0] * fr * (1 - fc) + mat[r0 + 1][c0 + 1] * fr * fc;
  };
  const alturaRelieve = (X, Z) => (bilinealMat(D.elevacion, Z / M.DY + (N - 1) / 2, X / M.DX + (N - 1) / 2) - ELEV_MIN) * EXAG_R;
  const alturaEn = (X, Z) => modoRelieve ? alturaRelieve(X, Z) : alturaV(g.Mapa2D.bilineal(Z / M.DY + (N - 1) / 2, X / M.DX + (N - 1) / 2));

  function crear(cont, api) {
    const T = g.THREE;
    if (!T) return null;
    let renderer;
    try { renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
    catch (e) { console.warn('WebGL no disponible:', e.message); return null; }
    renderer.setPixelRatio(Math.min(2, g.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    cont.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    const escena = new T.Scene();
    escena.background = new T.Color(0x9fcbea);
    escena.fog = new T.Fog(0x9fcbea, 4500, 11000);
    const camara = new T.PerspectiveCamera(50, 1, 2, 20000);
    camara.position.set(0, 5200, 10);
    const controles = T.OrbitControls ? new T.OrbitControls(camara, renderer.domElement) : null;
    if (controles) { controles.enableDamping = true; controles.maxPolarAngle = 1.52; controles.maxDistance = 8000; }
    const objetivo = controles ? controles.target : new T.Vector3();
    escena.add(new T.HemisphereLight(0xdfefff, 0x55664a, 0.75));
    const sol = new T.DirectionalLight(0xfff2d0, 0.8);
    sol.position.set(-1500, 2500, 1200); sol.castShadow = true;
    Object.assign(sol.shadow.camera, { left: -2200, right: 2200, top: 2200, bottom: -2200, near: 100, far: 6000 });
    sol.shadow.mapSize.set(2048, 2048);
    escena.add(sol);
    const mat = c => new T.MeshLambertMaterial({ color: c });

    /* Terreno: superficie con la misma escala de color que el mapa 2D.
       Su altura se repinta al cambiar de modo (viento / relieve real). */
    const ancho = N * M.DX, largo = N * M.DY, SEG = 55;
    const geo = new T.PlaneGeometry(ancho, largo, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) {
      const X = pos.getX(i), Z = pos.getZ(i);
      const r = Math.max(0, Math.min(N - 1, Math.round(Z / M.DY + 5))), c = Math.max(0, Math.min(N - 1, Math.round(X / M.DX + 5)));
      const rgb = g.Mapa2D.rampa((D.matriz[r][c] - D.referencia.min) / (D.referencia.max - D.referencia.min));
      col.push(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    function pintarTerreno() {
      for (let i = 0; i < pos.count; i++) pos.setY(i, alturaEn(pos.getX(i), pos.getZ(i)));
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
    pintarTerreno();
    const terreno = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }));
    terreno.receiveShadow = true;
    escena.add(terreno);
    /* Vista real del territorio: foto satelital Esri sobre el terreno, con el mapa de
       calor del viento encima (semi-transparente). Si las imágenes no cargan, queda
       el terreno de colores de antes. La ALTURA representa la velocidad del viento
       salvo en modo relieve, donde usa la elevación real del CEM 4.0 (×3). */
    (function texturaSatelite() {
      const Z = 15, n = Math.pow(2, Z);
      const px = lon => (lon + 180) / 360 * 256 * n;
      const py = lat => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 256 * n;
      const lonMin = -98.793924, lonMax = -98.765386, latMin = 19.013554, latMax = 19.040534;
      const x0 = Math.floor(px(lonMin) / 256), x1 = Math.floor(px(lonMax) / 256);
      const y0 = Math.floor(py(latMax) / 256), y1 = Math.floor(py(latMin) / 256);
      const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S;
      const cx = cv.getContext('2d');
      const pxMin = px(lonMin), pxMax = px(lonMax), pyMin = py(latMax), pyMax = py(latMin);
      let pendientes = 0, fallos = 0;
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        pendientes++;
        const img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = () => {
          cx.drawImage(img, (tx * 256 - pxMin) / (pxMax - pxMin) * S, (ty * 256 - pyMin) / (pyMax - pyMin) * S,
            256 / (pxMax - pxMin) * S, 256 / (pyMax - pyMin) * S);
          if (--pendientes === 0) aplicar();
        };
        img.onerror = () => { fallos++; if (--pendientes === 0 && fallos < (x1 - x0 + 1) * (y1 - y0 + 1)) aplicar(); };
        img.src = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + Z + '/' + ty + '/' + tx;
      }
      function aplicar() {
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { // viento encima, semi-transparente
          const rgb = g.Mapa2D.rampa((D.matriz[r][c] - D.referencia.min) / (D.referencia.max - D.referencia.min));
          cx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.5)';
          cx.fillRect(c / N * S, r / N * S, S / N + 1, S / N + 1);
        }
        const tex = new T.CanvasTexture(cv);
        tex.anisotropy = 4;
        terreno.material.map = tex;
        terreno.material.vertexColors = false;
        terreno.material.needsUpdate = true;
      }
    })();
    /* Faldas (extrusión) y base — se repintan al cambiar de modo */
    const w = ancho / 2, l = largo / 2, base = -20;
    let mallaFaldas = null;
    function pintarFaldas() {
      const lados = [];
      const borde = (ax, az, bx, bz) => {
        for (let i = 0; i < SEG; i++) {
          const p = t => [ax + (bx - ax) * t, az + (bz - az) * t];
          const [x1, z1] = p(i / SEG), [x2, z2] = p((i + 1) / SEG), h1 = alturaEn(x1, z1), h2 = alturaEn(x2, z2);
          lados.push(x1, base, z1, x2, base, z2, x2, h2, z2, x1, base, z1, x2, h2, z2, x1, h1, z1);
        }
      };
      borde(-w, -l, w, -l); borde(w, -l, w, l); borde(w, l, -w, l); borde(-w, l, -w, -l);
      const gl = new T.BufferGeometry(); gl.setAttribute('position', new T.Float32BufferAttribute(lados, 3)); gl.computeVertexNormals();
      if (mallaFaldas) { escena.remove(mallaFaldas); mallaFaldas.geometry.dispose(); }
      mallaFaldas = new T.Mesh(gl, new T.MeshLambertMaterial({ color: 0x5b4a3a, side: T.DoubleSide }));
      escena.add(mallaFaldas);
    }
    pintarFaldas();
    /* Polígono GeoJSON — se apoya sobre la superficie en el modo actual */
    const anillo = D.area.geometry.coordinates[0];
    const lineaPoligono = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xf5a800 }));
    function pintarPoligono() {
      const pts = [];
      for (let k = 0; k + 1 < anillo.length; k++) for (let q = 0; q <= 40; q++) { // densificado y apoyado sobre la superficie
        const lon = anillo[k][0] + (anillo[k + 1][0] - anillo[k][0]) * q / 40, lat = anillo[k][1] + (anillo[k + 1][1] - anillo[k][1]) * q / 40;
        const X = (lon - M.lon0) * M.MLON, Z = -(lat - M.lat0) * M.MLAT;
        pts.push(new T.Vector3(X, alturaEn(X, Z) + 6, Z));
      }
      lineaPoligono.geometry.dispose();
      lineaPoligono.geometry = new T.BufferGeometry().setFromPoints(pts);
    }
    pintarPoligono();
    escena.add(lineaPoligono);

    /* Referencias de escala: árboles de 10 m y Universidad Politécnica de Atlautla (edificio de 7 m).
       Ubicación real del plantel: lat 19.034713, lon -98.7869 (coordenadas públicas aproximadas).
       En la malla cae cerca de la celda (r=2, c=2), v = 4.1339 m/s. */
    const escX = (D.escuela.lon - M.lon0) * M.MLON, escZ = -(D.escuela.lat - M.lat0) * M.MLAT;
    const tronco = new T.CylinderGeometry(0.5, 0.7, 4, 6), copa = new T.ConeGeometry(3.5, 7, 8);
    const apoyados = []; // {malla, X, Z, dy} — se recolocan al cambiar de modo
    const apoyar = (malla, X, Z, dy) => { apoyados.push({ malla, X, Z, dy }); malla.position.set(X, alturaEn(X, Z) + dy, Z); };
    const arbol = (X, Z) => {
      const a = new T.Mesh(tronco, mat(0x6b4a2b)), b = new T.Mesh(copa, mat(0x1f5c32));
      b.castShadow = true; apoyar(a, X, Z, 2); apoyar(b, X, Z, 6.5); escena.add(a, b);
    };
    for (let i = 0; i < 45; i++) arbol(((i * 733) % 2600) - 1300, ((i * 1291) % 2800) - 1400);
    for (let i = 0; i < 6; i++) arbol(30 + i * 9, 40);
    const escuela = new T.Mesh(new T.BoxGeometry(40, 7, 18), mat(0xd9c9a8));
    escuela.castShadow = true; apoyar(escuela, escX, escZ, 3.5); escena.add(escuela);
    const techo = new T.Mesh(new T.BoxGeometry(42, 1.5, 20), mat(0xa33b2b));
    apoyar(techo, escX, escZ, 7.7); escena.add(techo);
    /* Marcador de la escuela, para encontrarla desde la vista aérea */
    const mastil = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 45, 8), mat(0xf5a800));
    apoyar(mastil, escX, escZ, 22); escena.add(mastil);
    const bandera = new T.Mesh(new T.SphereGeometry(6, 12, 10), mat(0xf5a800));
    apoyar(bandera, escX, escZ, 46); escena.add(bandera);
    function recolocarObjetos() { for (const o of apoyados) o.malla.position.y = alturaEn(o.X, o.Z) + o.dy; }

    /* Marcador de celda seleccionada */
    const marca = new T.Mesh(new T.BoxGeometry(M.DX * 0.9, 6, M.DY * 0.9), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    marca.visible = false; escena.add(marca);

    /* Turbinas */
    const turbs = new Map(), grupo = new T.Group(); escena.add(grupo);
    const blanco = mat(0xf4f6f8), gris = mat(0x8a8f94), rojo = mat(0xc62828), ambar = mat(0xf5a800);
    let firma = '';
    function turbina(hub, Dm) {
      const t = new T.Group();
      const torre = new T.Mesh(new T.CylinderGeometry(1.4, 2.8, hub, 14), blanco);
      torre.position.y = hub / 2;
      const cabeza = new T.Group(); cabeza.position.y = hub;
      const gondola = new T.Mesh(new T.BoxGeometry(4, 4, 9), blanco);
      const rotor = new T.Group(); rotor.position.z = 5.5;
      const R = Dm / 2, forma = new T.Shape();
      forma.moveTo(-0.8, 0); forma.quadraticCurveTo(R * 0.14, R * 0.25, 0.3, R); forma.lineTo(-0.3, R); forma.lineTo(-0.8, 0);
      const aspa = new T.ExtrudeGeometry(forma, { depth: 0.5, bevelEnabled: false });
      for (let k = 0; k < 3; k++) { const a = new T.Mesh(aspa, blanco); a.rotation.z = k * 2 * Math.PI / 3; a.castShadow = true; if (k === 0) a.userData.marca = true; rotor.add(a); }
      rotor.add(new T.Mesh(new T.SphereGeometry(2.2, 12, 10), mat(0xf5a800)));
      cabeza.add(gondola, rotor); t.add(torre, cabeza);
      torre.castShadow = gondola.castShadow = true;
      t.userData = { rotor, cabeza, partes: [torre, gondola, ...rotor.children.slice(0, 3)] };
      return t;
    }
    function sincronizar() {
      const E = api.estado(), f = E.p.hub + '|' + E.p.D;
      if (f !== firma) { turbs.forEach(t => grupo.remove(t)); turbs.clear(); firma = f; }
      for (const [id, t] of turbs) if (!E.ids.includes(id)) { grupo.remove(t); turbs.delete(id); }
      for (const id of E.ids) if (!turbs.has(id)) {
        const c = M.CELDAS[id], t = turbina(E.p.hub, E.p.D);
        t.position.set(aX(c.c), alturaEn(aX(c.c), aZ(c.r)), aZ(c.r)); t.userData.id = id; turbs.set(id, t); grupo.add(t);
      }
      for (const [id, t] of turbs) { const c = M.CELDAS[id]; t.position.y = alturaEn(aX(c.c), aZ(c.r)); }
    }

    /* Partículas de viento */
    const NP = 600, parr = new Float32Array(NP * 3), alt = new Float32Array(NP);
    let semilla = M.SEMILLA; const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < NP; i++) { parr[i * 3] = (rnd() - 0.5) * ancho; parr[i * 3 + 2] = (rnd() - 0.5) * largo; alt[i] = 20 + rnd() * 150; }
    const gp = new T.BufferGeometry(); gp.setAttribute('position', new T.BufferAttribute(parr, 3));
    const nube = new T.Points(gp, new T.PointsMaterial({ color: 0xffffff, size: 7, transparent: true, opacity: 0.75 }));
    nube.frustumCulled = false; escena.add(nube);

    /* Cámara con transición suave */
    const vistas = () => ({
      aerea: [[-1900, 1500, 2300], [0, 80, 0]],
      suelo: [[-650, alturaEn(-650, -200) + 12, -200], [-1200, 260, -1200]],
      escuela: [[escX + 40, alturaEn(escX, escZ) + 12, escZ + 90], [0, 200, 0]],
      cenital: [[0, 4300, 5], [0, 0, 0]]
    });
    let vuelo = null;
    function vista(nombre, dur = 1.6) {
      const [p, o] = vistas()[nombre];
      vuelo = { t: 0, dur, p0: camara.position.clone(), o0: objetivo.clone(), p1: new T.Vector3(...p), o1: new T.Vector3(...o) };
    }

    /* Interacción: tocar terreno = agregar, arrastrar turbina = mover, doble toque = eliminar */
    const rayo = new T.Raycaster(), raton = new T.Vector2();
    function apuntar(e) {
      const b = renderer.domElement.getBoundingClientRect();
      raton.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1);
      rayo.setFromCamera(raton, camara);
    }
    function celdaApuntada() {
      const h = rayo.intersectObject(terreno)[0];
      if (!h) return null;
      const c = Math.round(h.point.x / M.DX + 5), r = Math.round(h.point.z / M.DY + 5);
      return r >= 0 && r < N && c >= 0 && c < N ? r * N + c : null;
    }
    let toque = null, ultimo = { t: 0, id: -1 };
    cont.addEventListener('pointerdown', e => {
      apuntar(e);
      const h = rayo.intersectObjects(grupo.children, true)[0];
      let o = h && h.object; while (o && o.userData.id === undefined) o = o.parent;
      toque = { x: e.clientX, y: e.clientY, de: o ? o.userData.id : null };
      if (o && controles) controles.enabled = false;
      vuelo = null;
    }, true);
    g.addEventListener('pointerup', e => {
      if (!toque) return;
      const t = toque; toque = null;
      if (controles) controles.enabled = true;
      if (e.target !== renderer.domElement) return;
      apuntar(e);
      const movido = Math.hypot(e.clientX - t.x, e.clientY - t.y) > 6, id = celdaApuntada(), ahora = performance.now();
      if (t.de !== null) {
        if (movido) { if (id !== null) api.mover(t.de, id); }
        else { if (ultimo.id === t.de && ahora - ultimo.t < 450) api.eliminar(t.de); ultimo = { t: ahora, id: t.de }; }
      } else if (!movido && id !== null) api.agregar(id);
    });

    let fase = 0;
    function dibujar(dt) {
      const wpx = cont.clientWidth, hpx = cont.clientHeight;
      if (!wpx || !hpx) return;
      const tam = renderer.getSize(new T.Vector2());
      if (tam.x !== wpx || tam.y !== hpx) { renderer.setSize(wpx, hpx, false); camara.aspect = wpx / hpx; camara.updateProjectionMatrix(); }
      sincronizar();
      const E = api.estado(), viento = api.viento(), sim = E.play3d ? dt * E.vel3d : 0;
      const rad = viento.dir * Math.PI / 180, ux = -Math.sin(rad), uz = Math.cos(rad);
      const malas = new Set(); M.violaciones(E.ids, E.p).forEach(v => { malas.add(v.a); malas.add(v.b); });
      for (const tb of api.turbinas()) {
        const t = turbs.get(tb.id); if (!t) continue;
        const gira = tb.v >= E.p.vIn && tb.v <= E.p.vOut;
        t.userData.cabeza.rotation.y = Math.atan2(-ux, -uz); // el rotor mira hacia donde viene el viento
        // El rotor gira a velocidad proporcional al viento (ω = v · 1.2): a 4.2 m/s da ~0.8 vueltas/s.
        // Una aspa es ámbar para que el giro se vea desde lejos; sin viento gira despacio.
        t.userData.rotor.rotation.z -= sim * (gira ? tb.v * 1.2 : tb.v * 0.025);
        const m = malas.has(tb.id) ? rojo : gira ? blanco : gris;
        t.userData.partes.forEach(p => { p.material = p.userData.marca ? ambar : m; });
      }
      fase += sim;
      for (let i = 0; i < NP; i++) {
        let X = parr[i * 3], Z = parr[i * 3 + 2];
        const v = g.Mapa2D.bilineal(Z / M.DY + 5, X / M.DX + 5) * viento.escala;
        X += ux * v * sim * 45; Z += uz * v * sim * 45;
        if (X > w) X -= ancho; if (X < -w) X += ancho; if (Z > l) Z -= largo; if (Z < -l) Z += largo;
        parr[i * 3] = X; parr[i * 3 + 2] = Z; parr[i * 3 + 1] = alturaEn(X, Z) + alt[i] + Math.sin(fase * 2 + i) * 4;
      }
      gp.attributes.position.needsUpdate = true;
      marca.visible = E.sel !== null;
      if (marca.visible) { const c = M.CELDAS[E.sel]; marca.position.set(aX(c.c), alturaEn(aX(c.c), aZ(c.r)) + 4, aZ(c.r)); }
      if (vuelo) {
        vuelo.t = Math.min(1, vuelo.t + dt / vuelo.dur);
        const s = vuelo.t * vuelo.t * (3 - 2 * vuelo.t);
        camara.position.lerpVectors(vuelo.p0, vuelo.p1, s); objetivo.lerpVectors(vuelo.o0, vuelo.o1, s);
        if (vuelo.t === 1) vuelo = null;
      }
      if (controles) controles.update();
      camara.lookAt(objetivo);
      renderer.render(escena, camara);
    }
    function entrar() { camara.position.set(0, 4300, 5); objetivo.set(0, 0, 0); vista('aerea', 2.2); } // transición 2D → 3D
    const captura = () => { renderer.render(escena, camara); return renderer.domElement.toDataURL('image/png'); };
    /* Cambio de modo: altura = viento (predeterminado) o relieve real (CEM 4.0).
       Repinta terreno, faldas y polígono, recoloca árboles, escuela, marcador y
       turbinas (estas últimas se recolocan en cada cuadro por sincronizar()). */
    function relieve(on) {
      if (!!on === modoRelieve) return modoRelieve;
      modoRelieve = !!on;
      pintarTerreno(); pintarFaldas(); pintarPoligono(); recolocarObjetos();
      return modoRelieve;
    }
    return { dibujar, vista, entrar, captura, relieve, esRelieve: () => modoRelieve };
  }
  g.Vista3D = { crear };
})(window);
