'use client';
import { useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { asset } from '@/lib/site';

// Renders the app's own 3D models (app/ui/models) into the stills of the compatibility cards.
// Only runs for scripts/render-models.mjs (?render-models); visitors get the images in public/shots.

export type ShotKey = 'ds5w' | 'ds5b' | 'xb' | 'xw' | 'ds4' | 'ds4w' | 'pro' | 'jc' | 'gen';
const W = 300, H = 200;

// Same packing as tools/pack_obj.py / app/ui/pad3d.js: gzip; JSON header; per part float32 positions and uint16/uint32 indices.
async function binParts(kind: 'ds5' | 'xbox') {
  const res = await fetch(asset(`/models/${kind}.bin`));
  const buf = await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true);
  const parts: Record<string, [number, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const geos: Record<string, THREE.BufferGeometry> = {};
  let off = 4 + hl;
  for (const [name, [nv, nt]] of Object.entries(parts)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, off, nv * 3), 3));
    off += nv * 12;
    const I = nv > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new I(buf, off, nt * 3), 1));
    off += Math.ceil((nt * 3 * I.BYTES_PER_ELEMENT) / 4) * 4;
    g.computeVertexNormals();
    geos[name] = g;
  }
  return geos;
}

// Simplified from MODELS[kind].color in pad3d.js, with the shell color swappable for the variants.
function ds5Color(n: string, shell: number) {
  if (/^LED[12]$/.test(n)) return 0x3d6dff;
  if (n === 'MainBodyFront' || n === 'Special' || /AudioJack|Charger|USBPort/.test(n)) return 0x1c1d21;
  if (/Joystick|StickClick/.test(n)) return 0x2b2d33;
  if (/^B[1-4]$/.test(n)) return 0x16171a;
  if (/ButtonSymbol$/.test(n)) return 0xd3d7de;
  if (/^DPad(Up|Down|Left|Right)$/.test(n)) return shell === 0xf1f2f4 ? 0xc9cdd4 : 0x3a3d44;
  if (/Arrow$|Symbol$/.test(n)) return 0x6d727c;
  return shell;
}
function xboxColor(n: string, shell: number) {
  if (n === 'B1') return 0x3fbd4f; if (n === 'B2') return 0xe03e3e; if (n === 'B3') return 0x3a8fe0; if (n === 'B4') return 0xf2c230;
  if (n === 'Special') return 0xeeeeee;
  if (/Symbol$/.test(n)) return 0x9a9da4;
  if (/Interior/.test(n)) return 0x141518;
  if (/Button$|^DPad|Joystick|StickClick|^Start$|^Back$|SpecialOuter/.test(n)) return 0x18191c;
  return shell;
}

function meshFromBin(geos: Record<string, THREE.BufferGeometry>, color: (n: string) => number) {
  const g = new THREE.Group();
  for (const [name, geo] of Object.entries(geos)) {
    if (/Cover$|^B[1-4]-?Button$/.test(name)) continue; // glass caps in the app
    const c = color(name), dark = new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3;
    g.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: c, roughness: dark ? 0.5 : 0.42, clearcoat: 0.35, clearcoatRoughness: 0.2 })));
  }
  return g;
}

// Controllers built in code (Switch Pro, Joy-Con, generic): app/ui/parts3d.js, copied next to the models by the
// script. It is a plain script that uses a global THREE and declares its builders as globals.
type Geos = Record<string, THREE.BufferGeometry>;
declare global { interface Window { THREE?: unknown; proParts?: () => Geos; joyconParts?: (side: number) => Geos; genericParts?: () => Geos } }
function codeParts() {
  window.THREE = THREE;
  return new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = asset('/models/parts3d.js'); s.onload = () => ok(); s.onerror = fail;
    document.head.appendChild(s);
  });
}
// Simplified from MODELS[kind].color in pad3d.js.
const codeColor = (shell: number) => (n: string) =>
  n === 'MainBody' ? shell : /Well$/.test(n) ? 0x151619 : n === 'Special' || n === 'HomeRing' ? 0x9aa0aa : /Joystick|StickClick/.test(n) ? 0x222429 : 0x26282d;

let ds4: Promise<THREE.Group> | null = null;
function ds4Scene() {
  ds4 ??= new GLTFLoader().loadAsync(asset('/models/ds4.glb')).then((gltf) => {
    // glTF (y up, front +z, ~5.4 mm units) to the OBJ frame of the others (front -y, top +z, mm), as in pad3d.js.
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.set(5.42, 0, 0, 0, 0, 0, -5.42, 0, 0, 5.42, 0, 0, 0, 0, 0, 1);
    holder.add(gltf.scene);
    return holder;
  });
  return ds4;
}

// OBJ frame to three's (top +z → +y, front -y → +z), centred, and the camera fitted from slightly above.
function frame(model: THREE.Object3D, cam: THREE.PerspectiveCamera) {
  const root = new THREE.Group();
  root.rotation.x = -Math.PI / 2;
  root.add(model);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.sub(c);
  const r = box.getBoundingSphere(new THREE.Sphere()).radius;
  // Tall models (the Joy-Con pair) back off until their full height fits.
  const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const d = Math.max((r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2))) * 0.78, (box.getSize(new THREE.Vector3()).y / 2) * 1.25 / tan);
  cam.position.set(0, d * 0.42, d * 0.9).setLength(d);
  cam.lookAt(0, -r * 0.05, 0);
  cam.near = d / 20; cam.far = d * 4; cam.updateProjectionMatrix();
  return root;
}

function Shooter({ onShot }: { onShot: (k: ShotKey, url: string) => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let alive = true;
    const cam = camera as THREE.PerspectiveCamera;
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(-1, 2, 2);
    scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

    const shoot = (k: ShotKey, model: THREE.Object3D) => {
      if (!alive) return;
      const root = frame(model, cam);
      scene.add(root);
      gl.render(scene, cam);
      onShot(k, gl.domElement.toDataURL('image/png'));
      scene.remove(root);
    };

    (async () => {
      const ds5 = await binParts('ds5');
      shoot('ds5w', meshFromBin(ds5, (n) => ds5Color(n, 0xf1f2f4)));
      shoot('ds5b', meshFromBin(ds5, (n) => ds5Color(n, 0x2a2d33)));
      const xbox = await binParts('xbox');
      shoot('xb', meshFromBin(xbox, (n) => xboxColor(n, 0x2a2b30)));
      shoot('xw', meshFromBin(xbox, (n) => xboxColor(n, 0xeceef1)));
      await codeParts();
      shoot('pro', meshFromBin(window.proParts!(), codeColor(0x2e3036)));
      // Both Joy-Con side by side, as a pair.
      const pair = new THREE.Group();
      for (const [side, shell] of [[-1, 0x5b7fb4], [1, 0xc4615b]]) {
        const m = meshFromBin(window.joyconParts!(side), codeColor(shell));
        m.position.x = side * 19.5;
        pair.add(m);
      }
      shoot('jc', pair);
      shoot('gen', meshFromBin(window.genericParts!(), codeColor(0x5a5e67)));
      // The DualShock 4 is textured and heavy (~18 MB), so it comes last.
      const ds4g = await ds4Scene();
      shoot('ds4', ds4g);
      // White variant: shell without the texture's base color.
      const swapped: [THREE.Mesh, THREE.Material][] = [];
      ds4g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !/^(Front|Back)/.test(m.parent?.name ?? '')) return;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.map = null; mat.color.set(0xeef0f3);
        swapped.push([m, m.material as THREE.Material]);
        m.material = mat;
      });
      shoot('ds4w', ds4g);
      for (const [m, mat] of swapped) m.material = mat;
    })().catch((e) => console.warn('3D renders unavailable:', e));
    return () => { alive = false; pm.dispose(); };
  }, [gl, scene, camera, onShot]);
  return null;
}

export default function ModelShots({ onShot }: { onShot: (k: ShotKey, url: string) => void }) {
  return (
    <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0, width: W, height: H, pointerEvents: 'none' }}>
      <Canvas frameloop="never" dpr={2} camera={{ fov: 28 }} gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }}>
        <Shooter onShot={onShot} />
      </Canvas>
    </div>
  );
}
