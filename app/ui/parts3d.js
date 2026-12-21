// Controles feitos em código (genérico, Switch Pro, Joy-Con), sem marca. Usa o THREE global: o app carrega
// este arquivo antes de pad3d.js, e o site (website/scripts/render-models.mjs) para fazer as imagens.
// Mesmo sistema dos OBJ (mm; x para a direita, frente em -y, topo em +z) e mesmos nomes de peça,
// para os botões acenderem, os analógicos inclinarem e os gatilhos girarem.
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };
// Peças viradas para a frente: o eixo dos cilindros (y) já aponta para fora da face.
const button = (r, h) => new THREE.CylinderGeometry(r, r, h, 40);
// Bloco de cantos arredondados: w × d na planta, h de altura (em z); para a face, deitado (altura em y).
function roundBox(w, d, h, r, front) {
  const b = Math.min(1.5, h / 4), x = w / 2 - b, y = d / 2 - b, k = Math.min(r, x, y);
  const s = new THREE.Shape();
  s.moveTo(-x + k, -y); s.lineTo(x - k, -y); s.absarc(x - k, -y + k, k, -Math.PI / 2, 0);
  s.lineTo(x, y - k); s.absarc(x - k, y - k, k, 0, Math.PI / 2);
  s.lineTo(-x + k, y); s.absarc(-x + k, y - k, k, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + k); s.absarc(-x + k, -y + k, k, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 12 });
  g.translate(0, 0, -(h - 2 * b) / 2);
  if (front) g.rotateX(Math.PI / 2);
  return g;
}
// Contorno (x, z) de meio controle, espelhado para fechar o outro lado (pontos de controle invertidos na volta).
function mirrored(half) {
  const sh = new THREE.Shape();
  sh.moveTo(...half[0]);
  const trace = (pts, sx) => pts.forEach((p) => (p.length === 2 ? sh.lineTo(sx * p[0], p[1])
    : sh.bezierCurveTo(sx * p[0], p[1], sx * p[2], p[3], sx * p[4], p[5])));
  trace(half.slice(1), 1);
  const back = [];
  for (let i = half.length - 1; i > 0; i--) {
    const p = half[i], prev = half[i - 1], end = prev.length === 2 ? prev : prev.slice(4);
    back.push(p.length === 2 ? end : [p[2], p[3], p[0], p[1], ...end]);
  }
  trace(back, -1);
  return sh;
}
// Corpo: contorno extrudado para trás, com borda arredondada; a face da frente fica em y = front.
function body(sh, front, depth, bt, bs, segs) {
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 8, curveSegments: segs });
  g.rotateX(Math.PI / 2);
  g.translate(0, front + depth + bt, 0);
  return g;
}
// Analógico: base em anel e capa torneada (perfil girado em volta do eixo y), k é a escala.
function stick(geos, side, x, z, face, k = 1) {
  const cap = [[0, -13], [9.5, -13], [11.5, -12], [11.5, -9], [6, -7.5], [4.5, 0], [0, 0]].map(([r, y]) => new THREE.Vector2(r * k, face + y * k));
  geos[side + 'StickClick'] = at(new THREE.LatheGeometry(cap, 48), x, 0, z);
  const ring = new THREE.TorusGeometry(12.5 * k, 2 * k, 16, 48);
  ring.rotateX(Math.PI / 2);
  geos['Joystick-' + side + '-Ring'] = at(ring, x, face - 0.5, z);
}
// Direcional em quatro peças (cada uma acende sozinha), com centro em (x, z).
const DIRS4 = [['DPadUp', 0, 1], ['DPadDown', 0, -1], ['DPadLeft', -1, 0], ['DPadRight', 1, 0]];

function genericParts() {
  const geos = {};
  // Frente em y = -26, costas em y = +8.
  geos.MainBody = body(mirrored([[0, 50], [56, 50], [86, 50, 98, 36, 99, 14], [101, -12, 99, -40, 86, -58], [74, -72, 54, -66, 46, -48], [40, -34, 32, -27, 20, -27], [0, -27]]), -26, 18, 8, 7, 40);
  [['B1', 62, 10], ['B2', 76, 24], ['B3', 48, 24], ['B4', 62, 38]].forEach(([n, x, z]) => { geos[n] = at(button(6, 6), x, -27, z); });
  DIRS4.forEach(([n, dx, dz]) => { geos[n] = at(roundBox(dx ? 11 : 9, dz ? 11 : 9, 6, 1.5, true), -62 + dx * 9.5, -27, 24 + dz * 9.5); });
  geos.Special = at(button(5.5, 5), 0, -26.5, 8);
  geos.Start = at(roundBox(9, 5, 4, 2.5, true), 22, -26, 32);
  geos.Back = at(roundBox(9, 5, 4, 2.5, true), -22, -26, 32);
  stick(geos, 'Left', -30, -10, -26);
  stick(geos, 'Right', 30, -10, -26);
  // Bumpers no topo e gatilhos atrás deles.
  for (const [n, t, x] of [['L1', 'Shoulder-Left-Trigger', -60], ['R1', 'Shoulder-Right-Trigger', 60]]) {
    geos[n] = at(roundBox(32, 14, 6, 6), x, -15, 57);
    geos[t] = at(roundBox(26, 16, 9, 6), x, 0, 58.5);
  }
  return geos;
}

// Controle no formato do Switch Pro: analógicos desencontrados (o esquerdo em cima, o direito embaixo),
// alças longas, poços escuros nos analógicos, botão de captura ao lado do Home. Sem letras nem marca.
function proParts() {
  const geos = {};
  // Mais largo que o genérico, com alças longas e abertas para fora e um vão fundo entre elas.
  geos.MainBody = body(mirrored([[0, 46], [50, 47], [84, 48, 104, 40, 108, 16], [112, -14, 110, -56, 98, -80], [88, -96, 64, -92, 58, -70], [52, -46, 40, -24, 24, -22], [0, -22]]), -26, 18, 8, 7, 48);
  [['B1', 66, 8], ['B2', 80, 22], ['B3', 52, 22], ['B4', 66, 36]].forEach(([n, x, z]) => { geos[n] = at(button(6.5, 6), x, -27, z); });
  DIRS4.forEach(([n, dx, dz]) => { geos[n] = at(roundBox(dx ? 11 : 9, dz ? 11 : 9, 6, 1.5, true), -34 + dx * 9.5, -27, -4 + dz * 9.5); });
  stick(geos, 'Left', -66, 22, -26);
  stick(geos, 'Right', 34, -4, -26);
  // Os poços escuros em volta dos analógicos e do direcional, a marca do desenho do Pro.
  [['Left', -66, 22], ['Right', 34, -4], ['DPad', -34, -4]].forEach(([n, x, z]) => { geos[n + 'Well'] = at(button(18, 1), x, -26.2, z); });
  geos.Special = at(button(4.5, 5), 15, -26.5, 14);
  const ring = new THREE.TorusGeometry(6.5, 0.9, 12, 40);
  ring.rotateX(Math.PI / 2);
  geos.HomeRing = at(ring, 15, -26.3, 14);
  geos.Capture = at(roundBox(8, 8, 4, 1.5, true), -15, -26, 14);
  geos.Start = at(roundBox(9, 4, 4, 2, true), 22, -26, 34);
  geos.Back = at(roundBox(9, 4, 4, 2, true), -22, -26, 34);
  // Bumpers longos, contornando os cantos de cima, e gatilhos atrás deles.
  for (const [n, t, x] of [['L1', 'Shoulder-Left-Trigger', -70], ['R1', 'Shoulder-Right-Trigger', 70]]) {
    geos[n] = at(roundBox(48, 14, 6, 7), x, -15, 52);
    geos[t] = at(roundBox(34, 16, 9, 6), x, 0, 54.5);
  }
  return geos;
}

// Joy-Con de pé: um lado arredondado (o de fora) e o outro reto (o do trilho). side: -1 esquerdo, 1 direito.
function joyconParts(side) {
  const geos = {}, F = -11, w = 15, h = 48, rad = (sx) => (sx === side ? 13 : 0.5);
  const s = new THREE.Shape();
  s.moveTo(-w + rad(-1), -h);
  s.lineTo(w - rad(1), -h); s.absarc(w - rad(1), -h + rad(1), rad(1), -Math.PI / 2, 0);
  s.lineTo(w, h - rad(1)); s.absarc(w - rad(1), h - rad(1), rad(1), 0, Math.PI / 2);
  s.lineTo(-w + rad(-1), h); s.absarc(-w + rad(-1), h - rad(-1), rad(-1), Math.PI / 2, Math.PI);
  s.lineTo(-w, -h + rad(-1)); s.absarc(-w + rad(-1), -h + rad(-1), rad(-1), Math.PI, Math.PI * 1.5);
  // Frente em y = -11, costas em y = +3.
  geos.MainBody = body(s, F, 8, 3, 3, 24);
  const x = side; // controles um pouco para o lado de fora do trilho
  if (side < 0) {
    stick(geos, 'Left', x, 20, F, 0.72);
    DIRS4.forEach(([n, dx, dz]) => { geos[n] = at(button(4, 4), x + dx * 9, F - 0.5, -14 + dz * 9); });
    geos.Back = at(roundBox(8, 3, 3, 1.2, true), 7, F, 41);
    geos.Capture = at(roundBox(6, 6, 3, 1.5, true), 6, F, -38);
  } else {
    [['B1', 0, -1], ['B2', 1, 0], ['B3', -1, 0], ['B4', 0, 1]].forEach(([n, dx, dz]) => { geos[n] = at(button(4, 4), x + dx * 9, F - 0.5, 20 + dz * 9); });
    stick(geos, 'Right', x, -14, F, 0.72);
    geos.Start = at(roundBox(8, 3, 3, 1.2, true), -7, F, 41);
    geos.Special = at(button(3.5, 4), -6, F - 0.5, -38);
  }
  // Bumper no topo, puxado para o trilho (o canto de fora é arredondado), e o gatilho atrás dele.
  const L = side < 0, bx = -2 * side;
  geos[L ? 'L1' : 'R1'] = at(roundBox(24, 8, 5, 4), bx, F + 5, 53);
  geos[L ? 'Shoulder-Left-Trigger' : 'Shoulder-Right-Trigger'] = at(roundBox(22, 8, 7, 4), bx, F + 12, 54);
  return geos;
}
