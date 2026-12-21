// Logo do PadStatus em 3D (o mesmo da lista lateral: placa azul com o contorno do controle em relevo branco),
// para o Início sem controle. Usa o renderizador compartilhado do pad3d.js e desenha num canvas 2D, como o Pad3D.
class Logo3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const sh = sharedRenderer();
    this.r = sh.r;
    this.scene = new THREE.Scene();
    this.scene.environment = sh.env;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 0.7); key.position.set(-1.5, 2, 3); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.35); rim.position.set(2, -1, -1); this.scene.add(rim);
    this.cam = new THREE.PerspectiveCamera(28, 1, 10, 20000);
    this.cam.position.set(0, 0, 2600); this.cam.lookAt(0, 0, 0);
    this.root = this.build();
    this.scene.add(this.root);
    this.dirty = true;
    this.t0 = performance.now();
  }

  // Coordenadas do ícone (1024 × 1024, y para baixo) para a cena (centro na origem, y para cima).
  static P(x, y) { return [x - 512, 512 - y]; }

  static roundRect(path, x0, y0, x1, y1, r) {
    const P = Logo3D.P;
    path.moveTo(...P(x0 + r, y0));
    path.lineTo(...P(x1 - r, y0)); path.quadraticCurveTo(...P(x1, y0), ...P(x1, y0 + r));
    path.lineTo(...P(x1, y1 - r)); path.quadraticCurveTo(...P(x1, y1), ...P(x1 - r, y1));
    path.lineTo(...P(x0 + r, y1)); path.quadraticCurveTo(...P(x0, y1), ...P(x0, y1 - r));
    path.lineTo(...P(x0, y0 + r)); path.quadraticCurveTo(...P(x0, y0), ...P(x0 + r, y0));
    return path;
  }

  static circle(path, cx, cy, r) {
    const [x, y] = Logo3D.P(cx, cy);
    path.moveTo(x + r, y); path.absarc(x, y, r, 0, Math.PI * 2, false);
    return path;
  }

  build() {
    const g = new THREE.Group();
    const blue = new THREE.MeshStandardMaterial({ color: 0x0078d7, roughness: 0.3, metalness: 0.05 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.35, metalness: 0 });
    // As cores do logo estão em sRGB; o renderizador trabalha em linear e converte na saída.
    blue.color.convertSRGBToLinear(); white.color.convertSRGBToLinear();

    // Placa azul (a mesma do logo da lista lateral).
    const tile = new THREE.ExtrudeGeometry(Logo3D.roundRect(new THREE.Shape(), 40, 40, 984, 984, 290),
      { depth: 90, bevelEnabled: true, bevelThickness: 26, bevelSize: 26, bevelSegments: 5, curveSegments: 32 });
    const plate = new THREE.Mesh(tile, blue); plate.position.z = -90; g.add(plate);

    // Contorno do controle (ícone gamepad-2 do Lucide, 24 × 24): o traço vira um tubo branco em relevo.
    // O caminho é amostrado pelo próprio SVG do navegador, então fica idêntico ao ícone da lista.
    const S = 1000 * 32 / 52 / 24, R = 0.8 * S, Z = 26 + R * 0.55;
    const at = (x, y) => new THREE.Vector3((x - 12) * S, (12 - y) * S, Z);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('d', 'M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z');
    const len = svg.getTotalLength(), pts = [];
    for (let i = 0; i < 240; i++) { const q = svg.getPointAtLength(len * i / 240); pts.push(at(q.x, q.y)); }
    const outline = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    g.add(new THREE.Mesh(new THREE.TubeGeometry(outline, 480, R, 20, true), white));

    // Direcional (dois traços com pontas redondas) e os dois botões (pontos).
    const ball = new THREE.SphereGeometry(R, 24, 16);
    const dot = (x, y) => { const m = new THREE.Mesh(ball, white); m.position.copy(at(x, y)); g.add(m); };
    const bar = (x0, y0, x1, y1) => {
      const a = at(x0, y0), b = at(x1, y1), mid = a.clone().add(b).multiplyScalar(0.5);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, a.distanceTo(b), 24), white);
      m.position.copy(mid);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(m); dot(x0, y0); dot(x1, y1);
    };
    bar(6, 11, 10, 11); bar(8, 9, 8, 13);
    const big = new THREE.SphereGeometry(R * 1.15, 24, 16);
    [[15, 12], [18, 10]].forEach(([x, y]) => { const m = new THREE.Mesh(big, white); m.position.copy(at(x, y)); g.add(m); });
    return g;
  }

  // Balança devagar de um lado para o outro (a placa tem costas lisas: não dá a volta inteira).
  tick() {
    const c = this.canvas;
    if (!c.offsetParent) return;
    const t = (performance.now() - this.t0) / 1000;
    this.root.rotation.y = Math.sin(t * 0.5) * 0.45;
    this.root.rotation.x = -0.12 + Math.sin(t * 0.37) * 0.06;
    this.root.position.y = Math.sin(t * 0.8) * 14;
    const rc = c.getBoundingClientRect();
    const bw = Math.round(rc.width * (devicePixelRatio || 1)), bh = Math.round(rc.height * (devicePixelRatio || 1));
    if (!bw || !bh) return;
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    this.cam.aspect = bw / bh; this.cam.updateProjectionMatrix();
    const ss = Math.max(1, Math.min(1.5, 4096 / Math.max(bw, bh)));
    const rw = Math.round(bw * ss), rh = Math.round(bh * ss);
    const size = this.r.getSize(new THREE.Vector2());
    if (size.x !== rw || size.y !== rh) this.r.setSize(rw, rh, false);
    this.r.render(this.scene, this.cam);
    this.ctx.clearRect(0, 0, bw, bh);
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(this.r.domElement, 0, 0, rw, rh, 0, 0, bw, bh);
  }
}
