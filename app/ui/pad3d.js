// Modelos 3D dos controles: Handheld Companion (CasperH2O/3DControllerModels, CC0). Cada botão é uma peça.
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

const SONY_GROUPS = {
  'Xis': /^B1/, 'Bolinha': /^B2/, 'Quadrado': /^B3/, 'Triângulo': /^B4/,
  'Direcional para cima': /^DPadUp/, 'Direcional para baixo': /^DPadDown/, 'Direcional para a esquerda': /^DPadLeft/, 'Direcional para a direita': /^DPadRight/,
  'L1': /^L1$/, 'R1': /^R1$/, 'L2': /^Shoulder-Left-Trigger$/, 'R2': /^Shoulder-Right-Trigger$/,
  'L3': /^(LeftStickClick|Joystick-Left-Ring)$/, 'R3': /^(RightStickClick|Joystick-Right-Ring)$/,
  'Botão PS': /^Special$/, 'Options': /^(Start|MenuSymbol)$/,
};
const MODELS = {
  ds5: {
    label: { l2: 'L2', r2: 'R2', combo: ['PS', 'Options'] },
    groups: Object.assign({ 'Create': /^(Back|ShareSymbol)$/ }, SONY_GROUPS),
    glass: /^B[1-4]Button$|Cover$/,
    labels: { 'L1': 'L1', 'R1': 'R1', 'Shoulder-Left-Trigger': 'L2', 'Shoulder-Right-Trigger': 'R2' }, labelColor: '#5d626c',
    anchors: { light: 'LED1', l2: 'Shoulder-Left-Trigger', r2: 'Shoulder-Right-Trigger', center: 'Special', zoom: 'RightStickClick' },
    // Textura das alças por trás (nas coordenadas do OBJ: frente dos botões em -y, alças em -z).
    grip: 'vObj.y > 4.0 && vObj.z < -22.0 && abs(vObj.x) > 40.0',
    finish(n) {
      if (/^MainBody(Back)?$/.test(n)) return 'shell';
      if (n === 'MainBodyFront') return 'gloss';
      if (/^LED/.test(n)) return 'light';
      if (/^B[1-4]$/.test(n) || n === 'Special') return 'gloss';
      if (/Symbol|Arrow/.test(n)) return 'symbol';
      if (/StickClick/.test(n)) return 'rubber';
      if (/^(DPad|L1|R1|Shoulder|Joystick|Start|Back)/.test(n)) return 'satin';
      return 'matte';
    },
    color(n) {
      if (/^LED[12]$/.test(n)) return [0x3d6dff, 0x2a55ff];
      if (n === 'LED3') return [0xffffff, 0x555555];
      if (n === 'MainBodyFront' || n === 'Special' || /AudioJack|Charger|USBPort/.test(n)) return [0x1c1d21];
      if (/Joystick|StickClick/.test(n)) return [0x2b2d33];
      if (/^B[1-4]$/.test(n)) return [0x16171a];
      if (/ButtonSymbol$/.test(n)) return [0xd3d7de];
      if (/^DPad(Up|Down|Left|Right)$/.test(n)) return [0xc9cdd4];
      if (/Arrow$/.test(n)) return [0x4d525b];
      if (/Symbol$/.test(n)) return [0x8a909c];
      return [0xf1f2f4];
    },
  },
  ds4: {
    label: { l2: 'L2', r2: 'R2', combo: ['PS', 'Options'] },
    groups: Object.assign({ 'Share': /^Back$/, 'Touchpad': /^Screen$/ }, SONY_GROUPS),
    glass: null,
    labels: { 'L1': 'L1', 'R1': 'R1', 'Shoulder-Left-Trigger': 'L2', 'Shoulder-Right-Trigger': 'R2' }, labelColor: '#5d626c',
    anchors: { light: 'MainBodyBack', l2: 'Shoulder-Left-Trigger', r2: 'Shoulder-Right-Trigger', center: 'Special', zoom: 'RightStickClick' },
    // Modelo texturizado "DualShock 4 PlayStation Controller", de shaielwolf (Sketchfab), CC BY 4.0. Ver tools/ds4_glb.py.
    glb: 'models/ds4.glb',
    credit: 'Modelo 3D do DualShock 4: shaielwolf (CC BY 4.0)',
    // Do glTF (y para cima, frente em +z, unidades de ~5,4 mm) para o sistema dos outros modelos (frente em -y, topo em +z, mm).
    frame: new THREE.Matrix4().set(5.42, 0, 0, 0, 0, 0, -5.42, 0, 0, 5.42, 0, 0, 0, 0, 0, 1),
    // Os botões vêm agrupados ("Buttons", "Triggers", "Joysticks"); cada botão é uma ilha solta dentro do grupo.
    // Recebe o grupo de origem e as ilhas (com centro c e nº de triângulos n) e devolve o nome de cada uma.
    name(src, isl) {
      if (src === 'Joysticks') return isl.map((i) => (i.c.x < 0 ? 'LeftStickClick' : 'RightStickClick'));
      if (src === 'Triggers') {
        return isl.map((i) => {
          const side = i.c.x < 0 ? 'Left' : 'Right';
          const mine = isl.filter((o) => Math.sign(o.c.x) === Math.sign(i.c.x)).sort((p, q) => q.n - p.n);
          if (i === mine[0]) return `Shoulder-${side}-Trigger`;
          const front = mine.slice(1).sort((p, q) => p.c.y - q.c.y)[0]; // frente é -y
          return i === front ? (side === 'Left' ? 'L1' : 'R1') : `Shoulder-${side}-Middle`;
        });
      }
      if (src === 'Buttons') {
        const names = new Map(), rest = [];
        for (const i of isl) {
          if (Math.abs(i.c.x) < 6) names.set(i, 'Special');
          else if (Math.abs(i.c.x) < 42 && i.c.z > 80) names.set(i, i.c.x > 0 ? 'Start' : 'Back');
          else rest.push(i);
        }
        // Cruz de quatro em volta do centro do grupo: direcional à esquerda, botões de face à direita.
        for (const [side, N] of [[-1, ['DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight']], [1, ['B4', 'B1', 'B3', 'B2']]]) {
          const g = rest.filter((i) => Math.sign(i.c.x) === side);
          const cx = g.reduce((t, i) => t + i.c.x, 0) / g.length, cz = g.reduce((t, i) => t + i.c.z, 0) / g.length;
          for (const i of g) {
            const dx = i.c.x - cx, dz = i.c.z - cz;
            names.set(i, Math.abs(dz) > Math.abs(dx) ? (dz > 0 ? N[0] : N[1]) : (dx < 0 ? N[2] : N[3]));
          }
        }
        return isl.map((i) => names.get(i));
      }
      return null; // peça inteira, sem separar
    },
    whole: { Front: 'MainBody', Back: 'MainBodyBack', Touch_pad: 'Screen', Headphone_jack: 'Aux-Port', Screws_USB: 'Screws' },
  },
  xbox: {
    label: { l2: 'LT', r2: 'RT', combo: ['Xbox', 'Menu'] },
    groups: {
      'A': /^B1/, 'B': /^B2/, 'X': /^B3/, 'Y': /^B4/,
      'Direcional para cima': /^DPadUp$/, 'Direcional para baixo': /^DPadDown$/, 'Direcional para a esquerda': /^DPadLeft$/, 'Direcional para a direita': /^DPadRight$/,
      'LB': /^L1$/, 'RB': /^R1$/, 'LT': /^Shoulder-Left-Trigger$/, 'RT': /^Shoulder-Right-Trigger$/,
      'Analógico esquerdo': /^(LeftStickClick|Joystick-Left-Ring)$/, 'Analógico direito': /^(RightStickClick|Joystick-Right-Ring)$/,
      'Botão Xbox': /^Special(Outer)?$/, 'Menu': /^Start(Symbol)?$/, 'View': /^Back(Symbol)?$/, 'Compartilhar': /^ShareButton(Symbol)?$/,
    },
    glass: /^B[1-4]-Button$/,
    labels: { 'L1': 'LB', 'R1': 'RB', 'Shoulder-Left-Trigger': 'LT', 'Shoulder-Right-Trigger': 'RT' }, labelColor: '#5d626c',
    anchors: { light: 'Special', l2: 'Shoulder-Left-Trigger', r2: 'Shoulder-Right-Trigger', center: 'ShareButton', zoom: 'RightStickClick' },
    grip: 'vObj.y > 6.0 && vObj.z < -12.0 && abs(vObj.x) > 38.0',
    finish(n) {
      if (/^MainBody(Back|Side)?$/.test(n)) return 'shell';
      if (/^Shoulder-.*-Trigger$/.test(n)) return 'dotted';
      if (/^B[1-4]$|Interior|^Special$/.test(n)) return 'gloss';
      if (/Symbol/.test(n)) return 'symbol';
      if (/StickClick/.test(n)) return 'rubber';
      if (/^(DPad|L1|R1|Joystick|Start|Back|ShareButton|SpecialOuter|MainBodyTop)/.test(n)) return 'satin';
      return 'matte';
    },
    color(n) {
      if (n === 'B1') return [0x3fbd4f]; if (n === 'B2') return [0xe03e3e]; if (n === 'B3') return [0x3a8fe0]; if (n === 'B4') return [0xf2c230];
      if (n === 'Special') return [0xeeeeee, 0x333333];
      if (/Symbol$/.test(n)) return [0x9a9da4];
      if (/Interior/.test(n)) return [0x141518];
      if (/Button$|^DPad|Joystick|StickClick|^Start$|^Back$|SpecialOuter/.test(n)) return [0x18191c];
      return [0x232428];
    },
  },
  // Controle não reconhecido: desenho próprio e neutro (sem o formato de nenhuma marca), gerado em código.
  generic: {
    label: { l2: 'L2', r2: 'R2', combo: ['Home', 'Start'] },
    groups: {
      'A': /^B1$/, 'B': /^B2$/, 'X': /^B3$/, 'Y': /^B4$/,
      'Direcional para cima': /^DPadUp$/, 'Direcional para baixo': /^DPadDown$/, 'Direcional para a esquerda': /^DPadLeft$/, 'Direcional para a direita': /^DPadRight$/,
      'L1': /^L1$/, 'R1': /^R1$/, 'L2': /^Shoulder-Left-Trigger$/, 'R2': /^Shoulder-Right-Trigger$/,
      'Analógico esquerdo': /^(LeftStickClick|Joystick-Left-Ring)$/, 'Analógico direito': /^(RightStickClick|Joystick-Right-Ring)$/,
      'Home': /^Special$/, 'Start': /^Start$/, 'Select': /^Back$/,
    },
    glass: null,
    labels: { 'L1': 'L1', 'R1': 'R1', 'Shoulder-Left-Trigger': 'L2', 'Shoulder-Right-Trigger': 'R2' }, labelColor: '#5d626c',
    anchors: { light: 'Special', l2: 'Shoulder-Left-Trigger', r2: 'Shoulder-Right-Trigger', center: 'Special', zoom: 'RightStickClick' },
    grip: 'vObj.z < -20.0 && abs(vObj.x) > 45.0',
    build: genericParts,
    finish(n) {
      if (n === 'MainBody') return 'shell';
      if (/^B[1-4]$|^Special$/.test(n)) return 'gloss';
      if (/StickClick/.test(n)) return 'rubber';
      if (/^Shoulder-.*-Trigger$/.test(n)) return 'dotted';
      return 'satin';
    },
    color(n) {
      if (n === 'MainBody') return [0x5a5e67];
      if (n === 'Special') return [0x8a8f99];
      if (/Joystick|StickClick/.test(n)) return [0x26282d];
      return [0x2f3237];
    },
  },
};

// ---------- acabamento ----------
// Relevo feito no shader a partir da posição na peça (os modelos não têm coordenadas de textura).
const SURF_GLSL = `
varying vec3 vObj;
varying vec3 vObjN;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Pontinhos em grade hexagonal, projetados no plano que mais encara a face.
float dots(vec3 p, vec3 n, float pitch, float r) {
  vec3 a = abs(n);
  vec2 q = (a.x > a.y && a.x > a.z ? p.yz : a.y > a.z ? p.xz : p.xy) / pitch;
  vec2 s = vec2(1.0, 1.7320508);
  vec2 g1 = mod(q, s) - 0.5 * s, g2 = mod(q - 0.5 * s, s) - 0.5 * s;
  float d = min(length(g1), length(g2)) * pitch;
  return 1.0 - smoothstep(r * 0.55, r, d);
}
vec3 bumpN(vec3 pos, vec3 n, float h) {
  vec3 dpx = dFdx(pos), dpy = dFdy(pos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  return normalize(abs(det) * n - sign(det) * (dhx * r1 + dhy * r2));
}
`;
const GRAIN = '0.010 * (vnoise(vObj * 3.0) + 0.5 * vnoise(vObj * 7.0))';
// rough/clear: rugosidade e verniz; h: altura do relevo em mm (GLSL), ou nada.
const FINISH = {
  matte: { rough: 0.62, h: GRAIN },
  shell: { rough: 0.6, h: (M) => `${GRAIN} + ((${M.grip}) ? 0.09 * dots(vObj, vObjN, 1.3, 0.42) : 0.0)` },
  satin: { rough: 0.42, h: '0.5 * ' + GRAIN },
  pad: { rough: 0.5, h: '0.004 * vnoise(vObj * 9.0)' },
  dotted: { rough: 0.55, h: '0.07 * dots(vObj, vObjN, 1.0, 0.33)' },
  rubber: { rough: 0.85, h: '0.05 * dots(vObj, vObjN, 0.8, 0.26) + 0.6 * ' + GRAIN },
  gloss: { rough: 0.2, clear: 0.9 },
  symbol: { rough: 0.32 },
  light: { rough: 0.15, clear: 1 },
};
function surfaceMaterial(kind, name, col, emi) {
  const M = MODELS[kind], key = M.finish ? M.finish(name) : 'matte', F = FINISH[key];
  const mat = new THREE.MeshPhysicalMaterial({
    color: lin(col), emissive: lin(emi || 0), metalness: 0, roughness: F.rough,
    clearcoat: F.clear || 0, clearcoatRoughness: 0.12,
  });
  const h = typeof F.h === 'function' ? F.h(M) : F.h;
  if (h) {
    mat.extensions = { derivatives: true };
    mat.customProgramCacheKey = () => kind + ':' + key;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SURF_GLSL)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = bumpN(-vViewPosition, normal, ${h});`);
    };
  }
  return mat;
}

// Estúdio fotográfico para os reflexos: fundo em degradê e algumas caixas de luz.
function studioEnv(renderer) {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 32, 16), cols = [];
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) / 50 + 1) / 2; const v = 0.18 + 0.62 * t * t; cols.push(v, v, v * 1.02); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
  const box = (w, h, x, y, z, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setScalar(k); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(60, 30, 0, 45, 5, 3.2);    // teto
  box(30, 22, -32, 14, 30, 3.6); // principal, à esquerda na frente
  box(16, 30, 38, 8, 14, 1.8);   // preenchimento à direita
  box(40, 10, 0, 10, -42, 2.4);  // recorte atrás
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  return env;
}

// Sombra suave no "chão", logo abaixo das alças.
function softShadow() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.22)'); g.addColorStop(0.5, 'rgba(0,0,0,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1;
  return m;
}

const decoded = {};
async function partsOf(kind) {
  if (!decoded[kind] && MODELS[kind].build) decoded[kind] = Promise.resolve(MODELS[kind].build());
  if (!decoded[kind]) {
    decoded[kind] = (async () => {
      // Formato em tools/pack_obj.py: cabeçalho JSON e, por peça, posições float32 e índices (uint16 ou uint32).
      const gz = (await fetch(`models/${kind}.bin`)).body.pipeThrough(new DecompressionStream('gzip'));
      const buf = await new Response(gz).arrayBuffer();
      const hl = new DataView(buf).getUint32(0, true);
      const parts = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      const geos = {};
      let off = 4 + hl;
      for (const [name, [nv, nt]] of Object.entries(parts)) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, off, nv * 3), 3));
        off += nv * 12;
        const I = nv > 65535 ? Uint32Array : Uint16Array;
        g.setIndex(new THREE.BufferAttribute(new I(buf, off, nt * 3), 1));
        off += Math.ceil(nt * 3 * I.BYTES_PER_ELEMENT / 4) * 4;
        g.computeVertexNormals();
        geos[name] = g;
      }
      return geos;
    })();
  }
  return decoded[kind];
}

// Modelos em glTF: carrega uma vez, passa para o sistema de coordenadas comum e separa os botões.
const glbCache = {}, glbReady = {};
function glbParts(kind) {
  if (!glbCache[kind]) {
    const M = MODELS[kind];
    glbCache[kind] = new Promise((ok, fail) => new THREE.GLTFLoader().load(M.glb, ok, undefined, fail)).then((gltf) => {
      glbReady[kind] = true;
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld).applyMatrix4(M.frame);
        // As texturas de oclusão usam a mesma UV das outras (o loader do three r128 lê de uv2).
        if (geo.attributes.uv) geo.setAttribute('uv2', geo.attributes.uv);
        const aniso = sharedRenderer().r.capabilities.getMaxAnisotropy();
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          if (o.material[k]) o.material[k].anisotropy = aniso;
        }
        const src = o.parent.name.replace(/_\d+$/, '');
        const isl = islands(geo);
        const names = M.name(src, isl);
        if (!names) { parts.push({ name: M.whole[src] || src, geo, mat: o.material }); return; }
        isl.forEach((i, k) => parts.push({ name: names[k], geo: i.geo, mat: o.material }));
      });
      return parts;
    });
  }
  return glbCache[kind];
}

// Separa a malha em ilhas (triângulos ligados por vértices na mesma posição), cada uma com seus próprios atributos.
function islands(geo) {
  const P = geo.attributes.position, idx = geo.index.array, key = new Map(), weld = new Int32Array(P.count);
  for (let v = 0; v < P.count; v++) {
    const k = `${Math.round(P.getX(v) * 1000)},${Math.round(P.getY(v) * 1000)},${Math.round(P.getZ(v) * 1000)}`;
    if (!key.has(k)) key.set(k, key.size);
    weld[v] = key.get(k);
  }
  const par = Int32Array.from({ length: key.size }, (_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(weld[idx[t]]);
    par[find(weld[idx[t + 1]])] = a; par[find(weld[idx[t + 2]])] = a;
  }
  const groups = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(weld[idx[t]]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(t);
  }
  return [...groups.values()].map((tris) => {
    const remap = new Map(), order = [];
    const index = new Uint32Array(tris.length * 3);
    tris.forEach((t, n) => {
      for (let k = 0; k < 3; k++) {
        const v = idx[t + k];
        if (!remap.has(v)) { remap.set(v, order.length); order.push(v); }
        index[n * 3 + k] = remap.get(v);
      }
    });
    const g = new THREE.BufferGeometry();
    for (const [name, at] of Object.entries(geo.attributes)) {
      const arr = new at.array.constructor(order.length * at.itemSize);
      order.forEach((v, n) => { for (let c = 0; c < at.itemSize; c++) arr[n * at.itemSize + c] = at.array[v * at.itemSize + c]; });
      g.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize, at.normalized));
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingBox();
    return { geo: g, n: tris.length, c: g.boundingBox.getCenter(new THREE.Vector3()) };
  });
}

// Um só contexto WebGL para todas as telas: as texturas sobem para a placa uma vez só.
// Cada tela desenha nele e copia o resultado para o seu próprio canvas 2D.
let shared = null;
function sharedRenderer() {
  if (!shared) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(1); // cada tela define o tamanho em pixels reais (ver tick)
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setClearColor(0xe3e3e3, 0); // transparente: a área é maior que o controle para ele girar sem cortar
    shared = { r, env: studioEnv(r) };
  }
  return shared;
}

class Pad3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.view = canvas.dataset.view;
    const sh = sharedRenderer();
    this.r = sh.r;
    this.ctx = canvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.scene.environment = sh.env;
    this.cam = new THREE.PerspectiveCamera(this.view === 'zoom' ? 26 : 30, 1, 1, 5000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 0.2));
    const key = new THREE.DirectionalLight(0xffffff, 0.55); key.position.set(-1, 2, 2); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.3); rim.position.set(2, 1, -1); this.scene.add(rim);
    this.shadow = softShadow(); this.scene.add(this.shadow);
    this.meshes = []; this.timers = {};
    canvas.addEventListener('click', (e) => this.click(e));
    if (this.view !== 'zoom') this.enableRotate();
  }
  // Arrastar gira o controle; clique duplo volta à posição inicial.
  enableRotate() {
    const c = this.canvas;
    let drag = null;
    c.style.cursor = 'grab';
    c.addEventListener('pointerdown', (e) => {
      if (this.anim) this.animate(1);
      drag = { x: e.clientX, y: e.clientY, moved: false };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag || !this.root) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      drag.moved = true; c.style.cursor = 'grabbing';
      drag.x = e.clientX; drag.y = e.clientY;
      this.root.rotation.y += dx * 0.008;
      this.root.rotation.x = Math.max(-1.3, Math.min(1.3, this.root.rotation.x + dy * 0.008));
      this.dirty = true;
    });
    c.addEventListener('pointerup', () => {
      this.justDragged = !!(drag && drag.moved);
      drag = null; c.style.cursor = 'grab';
    });
    c.addEventListener('dblclick', () => {
      if (!this.root) return;
      this.root.rotation.set(0, 0, 0); this.dirty = true;
    });
  }
  async load(kind) {
    this.kind = kind; const M = MODELS[kind];
    const g = new THREE.Group(); this.meshes = [];
    // O modelo texturizado demora a chegar: some o anterior e entra o anel de carregamento.
    this.setLoading(!!M.glb && !glbReady[kind]);
    if (M.glb) {
      for (const { name, geo, mat } of await glbParts(kind)) {
        // Material próprio por peça (o destaque de um botão não acende os outros); as texturas são compartilhadas.
        const m = new THREE.Mesh(geo, mat.clone());
        m.name = name;
        m.userData = { group: Object.keys(M.groups).find((k) => M.groups[k].test(name)) };
        g.add(m); this.meshes.push(m);
      }
    }
    const geos = M.glb ? {} : await partsOf(kind);
    if (this.root) this.scene.remove(this.root);
    for (const [name, geo] of Object.entries(geos)) {
      const [col, emi] = M.color(name);
      const glass = M.glass && M.glass.test(name);
      const mat = glass
        ? new THREE.MeshStandardMaterial({ color: lin(0xffffff), roughness: 0.12, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false })
        : surfaceMaterial(kind, name, col, emi);
      if (/Symbol|Arrow/.test(name)) { mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2; }
      const m = new THREE.Mesh(geo, mat);
      if (glass) { m.renderOrder = 2; m.userData.glass = true; }
      m.name = name; m.userData = { group: Object.keys(M.groups).find((k) => M.groups[k].test(name)) };
      g.add(m); this.meshes.push(m);
    }
    for (const m of this.meshes) { m.userData.baseColor = m.material.color.clone(); m.userData.baseEmi = m.material.emissive.clone(); }
    // Cada manete num pivô abaixo da base, para inclinar como o de verdade (a capa aponta para -y).
    this.sticks = {};
    for (const [side, re] of [['l', /^(LeftStickClick|Joystick-Left-Ring)$/], ['r', /^(RightStickClick|Joystick-Right-Ring)$/]]) {
      const parts = this.meshes.filter((m) => re.test(m.name));
      if (!parts.length) continue;
      const b = new THREE.Box3();
      parts.forEach((m) => { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); });
      const pivot = new THREE.Group();
      pivot.position.set((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
      parts.forEach((m) => { m.position.copy(pivot.position).negate(); pivot.add(m); });
      g.add(pivot);
      this.sticks[side] = pivot;
    }
    // Curso de cada botão, como no controle de verdade: gatilho gira na dobradiça de cima, bumper desce,
    // o resto afunda para dentro do corpo (+y). Medidas em mm.
    this.acts = {}; this.lit = { pressed: new Set(), moved: new Set() };
    for (const group of Object.keys(M.groups)) {
      const parts = this.meshes.filter((m) => m.userData.group === group);
      if (!parts.length) continue;
      const act = { cur: 0, target: 0, objs: parts, dir: new THREE.Vector3(0, 1, 0), depth: 1.2 };
      const stick = Object.entries(this.sticks).find(([, pv]) => parts.some((m) => m.parent === pv));
      if (parts.some((m) => /^Shoulder-.*-Trigger$/.test(m.name))) {
        const b = new THREE.Box3();
        parts.forEach((m) => b.union(m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox)));
        const pivot = new THREE.Group();
        pivot.position.set((b.min.x + b.max.x) / 2, b.min.y, b.max.z);
        parts.forEach((m) => { m.position.copy(pivot.position).negate(); pivot.add(m); });
        g.add(pivot);
        Object.assign(act, { pivot, objs: [] });
      } else if (stick) {
        Object.assign(act, { objs: [stick[1]], depth: 1.5 });
      } else if (parts.some((m) => /^[LR]1$/.test(m.name))) {
        Object.assign(act, { dir: new THREE.Vector3(0, 0, -1), depth: 1.5 });
      } else if (parts.some((m) => m.name === 'Screen')) {
        act.depth = 0.8;
      }
      act.objs.forEach((o) => { o.userData.base = o.position.clone(); });
      this.acts[group] = act;
    }
    g.rotation.set(-Math.PI / 2, 0, 0);
    const box = new THREE.Box3().setFromObject(g); g.position.sub(box.getCenter(new THREE.Vector3()));
    this.root = new THREE.Group(); this.root.add(g); this.scene.add(this.root);
    this.size = box.getSize(new THREE.Vector3()).length();
    const dim = box.getSize(new THREE.Vector3());
    this.height = dim.y;
    this.shadow.visible = this.view !== 'zoom';
    this.shadow.scale.set(dim.x * 0.95, dim.z * 1.5, 1);
    this.shadow.position.set(0, -dim.y / 2 - dim.y * 0.02, 0);
    this.root.updateMatrixWorld(true); // frame() mede peças na posição final
    this.frame();
    this.labels(M);
    this.setLoading(false);
    this.shown = kind;
    this.dirty = true;
  }
  setLoading(on) {
    this.loading = on;
    const c = this.canvas;
    if (on && !this.ring) {
      // Anel de pontos do Windows 10, no centro da área do controle.
      this.ring = document.createElement('div');
      this.ring.className = 'spin';
      this.ring.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
      c.after(this.ring);
    }
    if (on) {
      this.ring.style.left = (c.offsetLeft + c.clientWidth / 2 - 36) + 'px';
      this.ring.style.top = (c.offsetTop + c.clientHeight / 2 - 36) + 'px';
    }
    if (this.ring) this.ring.hidden = !on;
    if (this.root) this.root.visible = !on;
    this.shadow.visible = !on && this.view !== 'zoom';
    this.dirty = true;
  }
  frame() {
    const s = this.size;
    if (this.view === 'zoom') {
      // De frente, pelo eixo do manete: o topo dele cai no centro da tela, onde ficam os círculos.
      const t = this.center(MODELS[this.kind].anchors.zoom);
      this.cam.position.copy(t).add(new THREE.Vector3(0, 0, s * 0.85)); this.cam.lookAt(t);
    } else {
      const d = parseFloat(this.canvas.dataset.dist || '1.32');
      // Controle alto e estreito (Joy-Con): afasta até a altura inteira caber, com folga para os rótulos de cima.
      const m = Math.max(1, this.height * 0.62 / Math.tan(this.cam.fov * Math.PI / 360) / (s * d * 1.162));
      this.cam.position.set(0, s * 0.78 * d / 1.32 * m, s * d * m); this.cam.lookAt(0, -s * 0.02, 0);
    }
  }
  // Rótulos presos ao modelo: gatilho logo acima da peça, bumper ao lado, por fora. Cada um é trazido na direção
  // da câmera até ficar à frente da superfície (na tela continua no mesmo lugar); gira junto com o controle
  // e some quando o controle passa na frente dele.
  labels(M) {
    this.sprites = [];
    if (this.view === 'zoom' || !M.labels) return;
    this.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), cam = this.cam.position, s = this.size;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion);
    const W = s * 0.07, H = s * 0.035;
    for (const [part, text] of Object.entries(M.labels)) {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
      const x = cv.getContext('2d');
      x.font = '600 44px "Figtree", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = M.labelColor; x.fillText(text, 64, 34);
      const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
      const c = this.center(part);
      const side = Math.sign(c.x) || 1, isTrigger = /Trigger/.test(part);
      const q = c.clone().add(isTrigger ? new THREE.Vector3(0, s * 0.075, 0) : new THREE.Vector3(side * s * 0.07, s * 0.02, 0));
      // Distância livre até a primeira superfície, pelo centro e pelos cantos da placa.
      const far = q.distanceTo(cam);
      let near = far;
      for (const [u, v] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const p = q.clone().addScaledVector(right, u * W).addScaledVector(up, v * H);
        ray.set(cam, p.clone().sub(cam).normalize());
        const hit = ray.intersectObjects(this.meshes)[0];
        if (hit) near = Math.min(near, hit.distance * far / p.distanceTo(cam));
      }
      const k = Math.min(1, (near - s * 0.01) / far);
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(W * k, H * k), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.position.copy(cam).lerp(q, k);
      sp.quaternion.copy(this.cam.quaternion);
      sp.renderOrder = 3; sp.visible = !this.hideLabels;
      this.root.worldToLocal(sp.position);
      this.root.add(sp);
      this.sprites.push(sp);
    }
  }
  // Etiqueta vista de lado vira um risco: esmaece conforme deixa de encarar a câmera.
  fadeLabels() {
    const n = new THREE.Vector3(), q = new THREE.Quaternion(), to = new THREE.Vector3();
    for (const sp of this.sprites || []) {
      n.set(0, 0, 1).applyQuaternion(sp.getWorldQuaternion(q));
      to.copy(this.cam.position).sub(sp.getWorldPosition(new THREE.Vector3())).normalize();
      sp.material.opacity = Math.max(0, Math.min(1, (n.dot(to) - 0.35) / 0.4));
    }
  }
  // Os rótulos azuis do mapeamento substituem os cinza enquanto estiverem visíveis.
  setHideLabels(on) {
    this.hideLabels = on;
    (this.sprites || []).forEach((sp) => { sp.visible = !on; });
    this.dirty = true;
  }
  center(part) {
    const m = this.meshes.find((x) => x.name === part);
    return m ? new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()) : new THREE.Vector3();
  }
  // Posição de uma peça no quadro de 2000 × 1402.
  project(part) {
    const v = this.center(part).project(this.cam);
    const c = this.canvas;
    return [c.offsetLeft + (v.x + 1) / 2 * c.clientWidth, c.offsetTop + (1 - v.y) / 2 * c.clientHeight];
  }
  anchorOf(group) {
    const m = this.meshes.find((x) => x.userData.group === group && !/Symbol|Arrow|Interior|Ring|Outer/.test(x.name)) || this.meshes.find((x) => x.userData.group === group);
    return m ? m.name : null;
  }
  click(e) {
    if (this.justDragged) { this.justDragged = false; return; }
    const rc = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2((e.clientX - rc.left) / rc.width * 2 - 1, -(e.clientY - rc.top) / rc.height * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(v, this.cam);
    const hit = ray.intersectObjects(this.meshes).find((h) => h.object.userData.group);
    if (hit) this.press(hit.object.userData.group);
  }
  press(group) {
    this.hold(group, true);
    clearTimeout(this.timers[group]);
    this.timers[group] = setTimeout(() => this.hold(group, false), 800);
  }
  // Entrada: o controle surge maior e girando, e encolhe até o tamanho normal enquanto termina a volta.
  intro() {
    if (!this.root || this.view === 'zoom') return;
    this.anim = performance.now();
    this.animate(0);
  }
  animate(t) {
    const k = 1 - Math.pow(1 - t, 3); // desacelera no fim
    this.root.scale.setScalar(1 + 0.7 * (1 - k));
    this.root.rotation.set(0, -2 * Math.PI * (1 - k), 0);
    this.shadow.material.opacity = k;
    this.canvas.style.opacity = Math.min(1, t * 4);
    if (t >= 1) this.anim = null;
    this.dirty = true;
  }
  // Inclina o manete conforme o analógico do controle (x e y de -1 a 1, y negativo para cima).
  stick(side, x, y) {
    const p = this.sticks && this.sticks[side];
    if (!p) return;
    p.rotation.set(y * 0.3, 0, x * 0.3);
    const group = Object.keys(this.acts).find((k) => this.acts[k].objs[0] === p);
    if (group) {
      this.lit.moved[Math.hypot(x, y) > 0.2 ? 'add' : 'delete'](group);
      this.tint(group);
    }
    this.dirty = true;
  }
  // Azul enquanto apertado (ou, no manete, fora do centro).
  tint(group) {
    const on = this.lit.pressed.has(group) || this.lit.moved.has(group);
    this.meshes.filter((m) => m.userData.group === group && !m.userData.glass).forEach((m) => {
      // Peça com textura: a cor multiplica a textura (escura no DS4), então o azul vem mais do brilho próprio.
      const tex = !!m.material.map;
      m.material.color.copy(on ? lin(tex ? 0x9ccfff : 0x0078d7) : m.userData.baseColor);
      m.material.emissive.copy(on ? lin(tex ? 0x0058b8 : 0x00315c) : m.userData.baseEmi);
    });
    this.dirty = true;
  }
  // Gatilho analógico: gira proporcional ao quanto está apertado (0 a 1).
  trigger(side, value) {
    const M = MODELS[this.kind], part = side === 'l2' ? 'Shoulder-Left-Trigger' : 'Shoulder-Right-Trigger';
    const group = M && Object.keys(M.groups).find((k) => M.groups[k].test(part));
    const act = group && this.acts && this.acts[group];
    if (!act) return;
    act.analog = true; act.target = value;
  }
  // Leva cada botão um pouco mais perto da posição pedida a cada quadro (curso rápido, mas visível).
  stepActs() {
    for (const act of Object.values(this.acts || {})) {
      if (act.cur === act.target) continue;
      act.cur += (act.target - act.cur) * 0.5;
      if (Math.abs(act.target - act.cur) < 0.01) act.cur = act.target;
      if (act.pivot) act.pivot.rotation.x = -0.4 * act.cur;
      act.objs.forEach((o) => o.position.copy(o.userData.base).addScaledVector(act.dir, act.depth * act.cur));
      this.dirty = true;
    }
  }
  // Aceso enquanto o botão físico estiver apertado.
  hold(group, on) {
    if (!this.meshes.some((m) => m.userData.group === group)) return;
    this.lit.pressed[on ? 'add' : 'delete'](group);
    this.tint(group);
    // Gatilho que já mandou o valor analógico segue o valor; os outros vão até o fim do curso.
    const act = this.acts[group];
    if (act && !act.analog) act.target = on ? 1 : 0;
    const out = document.querySelector(`[data-readout="${this.canvas.id}"]`);
    if (on) {
      clearTimeout(this.timers[group]);
      if (out) out.textContent = t('recognized', gname(group));
      if (this.onPress) this.onPress(group);
    } else {
      if (out && out.textContent === t('recognized', gname(group))) out.textContent = '';
      if (this.onRelease) this.onRelease(group);
    }
  }
  tick() {
    const c = this.canvas;
    if (!c.offsetParent || !this.root) return;
    if (this.anim) this.animate(Math.min(1, (performance.now() - this.anim) / 1000));
    this.stepActs();
    // O quadro inteiro é encolhido por CSS (scale): o canvas acompanha os pixels reais da tela, senão a
    // imagem é reamostrada pelo navegador e serrilha. Desenha em 2× e reduz, no lugar do MSAA.
    const w = c.clientWidth, h = c.clientHeight, rc = c.getBoundingClientRect();
    const bw = Math.round(rc.width * (devicePixelRatio || 1)), bh = Math.round(rc.height * (devicePixelRatio || 1));
    if (c.width !== bw || c.height !== bh) {
      c.width = bw; c.height = bh;
      this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true;
    }
    if (!this.dirty) return;
    this.fadeLabels();
    const ss = Math.max(1, Math.min(this.maxSS || 2, 4096 / Math.max(bw, bh)));
    const rw = Math.round(bw * ss), rh = Math.round(bh * ss);
    const size = this.r.getSize(new THREE.Vector2());
    if (size.x !== rw || size.y !== rh) this.r.setSize(rw, rh, false);
    this.r.render(this.scene, this.cam);
    this.ctx.clearRect(0, 0, c.width, c.height);
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(this.r.domElement, 0, 0, rw, rh, 0, 0, bw, bh);
    this.dirty = false;
    if (this.afterRender) this.afterRender();
  }
  // Imagem parada do controle (w × h px), sem depender do canvas estar na tela: usada nos cartões da grade.
  snapshot(w, h) {
    if (!this.root) return null;
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const ss = 1.5, rw = Math.round(w * ss), rh = Math.round(h * ss);
    const size = this.r.getSize(new THREE.Vector2());
    if (size.x !== rw || size.y !== rh) this.r.setSize(rw, rh, false);
    this.r.render(this.scene, this.cam);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const x = out.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(this.r.domElement, 0, 0, rw, rh, 0, 0, w, h);
    return out.toDataURL('image/png');
  }
}

// Nomes canônicos vindos do núcleo (input.rs) para os grupos de cada modelo.
const SONY_CANON = {
  south: 'Xis', east: 'Bolinha', west: 'Quadrado', north: 'Triângulo',
  up: 'Direcional para cima', down: 'Direcional para baixo', left: 'Direcional para a esquerda', right: 'Direcional para a direita',
  l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3', mode: 'Botão PS', start: 'Options',
};
const CANON = {
  ds5: Object.assign({ select: 'Create' }, SONY_CANON),
  ds4: Object.assign({ select: 'Share' }, SONY_CANON),
  xbox: {
    south: 'A', east: 'B', west: 'X', north: 'Y',
    up: 'Direcional para cima', down: 'Direcional para baixo', left: 'Direcional para a esquerda', right: 'Direcional para a direita',
    l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', l3: 'Analógico esquerdo', r3: 'Analógico direito', mode: 'Botão Xbox', start: 'Menu', select: 'View',
  },
};
CANON.generic = {
  south: 'A', east: 'B', west: 'X', north: 'Y',
  up: 'Direcional para cima', down: 'Direcional para baixo', left: 'Direcional para a esquerda', right: 'Direcional para a direita',
  l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'Analógico esquerdo', r3: 'Analógico direito', mode: 'Home', start: 'Start', select: 'Select',
};
// Switch Pro e Joy-Con: desenhos próprios, sem marca, com os nomes da Nintendo. O hid-nintendo segue a posição
// dos botões: B embaixo, A à direita, Y à esquerda, X em cima.
const NINTENDO_GROUPS = {
  'B': /^B1$/, 'A': /^B2$/, 'Y': /^B3$/, 'X': /^B4$/,
  'Direcional para cima': /^DPadUp$/, 'Direcional para baixo': /^DPadDown$/, 'Direcional para a esquerda': /^DPadLeft$/, 'Direcional para a direita': /^DPadRight$/,
  'L': /^L1$/, 'R': /^R1$/, 'ZL': /^Shoulder-Left-Trigger$/, 'ZR': /^Shoulder-Right-Trigger$/,
  'Analógico esquerdo': /^(LeftStickClick|Joystick-Left-Ring)$/, 'Analógico direito': /^(RightStickClick|Joystick-Right-Ring)$/,
  'Home': /^Special$/, '+': /^Start$/, '−': /^Back$/,
};
MODELS.switch = Object.assign({}, MODELS.generic, {
  label: { l2: 'ZL', r2: 'ZR', combo: ['Home', '+'] },
  groups: NINTENDO_GROUPS,
  labels: { 'L1': 'L', 'R1': 'R', 'Shoulder-Left-Trigger': 'ZL', 'Shoulder-Right-Trigger': 'ZR' },
  anchors: { light: 'Special', l2: 'Shoulder-Left-Trigger', r2: 'Shoulder-Right-Trigger', center: 'Special', zoom: 'RightStickClick' },
  grip: 'vObj.z < -25.0 && abs(vObj.x) > 50.0',
  build: proParts,
  color(n) {
    if (n === 'MainBody') return [0x2e3036];
    if (/Well$/.test(n)) return [0x151619];
    if (n === 'Special' || n === 'HomeRing') return [0x9aa0aa];
    if (/Joystick|StickClick/.test(n)) return [0x222429];
    return [0x26282d];
  },
});
// Cada Joy-Con é um controle: o esquerdo só tem o analógico, o direcional, L/ZL e −; o direito, o resto.
for (const [kind, side, body] of [['joycon-l', -1, 0x5b7fb4], ['joycon-r', 1, 0xc4615b]]) {
  const L = side < 0, trig = L ? 'Shoulder-Left-Trigger' : 'Shoulder-Right-Trigger';
  MODELS[kind] = Object.assign({}, MODELS.generic, {
    label: { l2: 'ZL', r2: 'ZR', combo: L ? ['−', 'L'] : ['Home', '+'] },
    groups: NINTENDO_GROUPS,
    labels: L ? { 'L1': 'L', [trig]: 'ZL' } : { 'R1': 'R', [trig]: 'ZR' },
    anchors: { light: L ? 'Back' : 'Special', l2: L ? trig : null, r2: L ? null : trig, center: L ? 'LeftStickClick' : 'RightStickClick', zoom: L ? 'LeftStickClick' : 'RightStickClick' },
    grip: 'false',
    build: () => joyconParts(side),
    finish(n) {
      if (n === 'MainBody') return 'shell';
      if (/^B[1-4]$|^Special$/.test(n)) return 'gloss';
      if (/StickClick/.test(n)) return 'rubber';
      if (/^Shoulder-.*-Trigger$/.test(n)) return 'dotted';
      return 'satin';
    },
    color(n) {
      if (n === 'MainBody') return [body];
      if (n === 'Special') return [0x8a8f99];
      if (/Joystick|StickClick/.test(n)) return [0x222429];
      return [0x26282d];
    },
  });
}
CANON.switch = {
  south: 'B', east: 'A', west: 'Y', north: 'X',
  up: 'Direcional para cima', down: 'Direcional para baixo', left: 'Direcional para a esquerda', right: 'Direcional para a direita',
  l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', l3: 'Analógico esquerdo', r3: 'Analógico direito', mode: 'Home', start: '+', select: '−',
};
CANON['joycon-l'] = CANON['joycon-r'] = CANON.switch;
const canonOf = (kind, group) => Object.keys(CANON[kind]).find((k) => CANON[kind][k] === group);
