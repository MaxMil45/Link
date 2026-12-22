/** Loads the sculptures, the terrace and its recorded collapse, and the textures. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import bustUrl from '../assets/scene/bust.glb?url';
import knightUrl from '../assets/scene/knight.glb?url';
import visitorUrl from '../assets/scene/visitor.glb?url';
import terraceUrl from '../assets/scene/terrace.glb?url';
import collapseUrl from '../assets/scene/collapse.bin?url';
import collapseInfo from '../assets/scene/collapse.json';
import bustColour from '../assets/scene/bust-colour.webp?url';
import bustNormal from '../assets/scene/bust-normal.webp?url';
import knightNormal from '../assets/scene/knight-normal.webp?url';
import stoneUrl from '../assets/scene/stone.webp?url';

export interface Piece {
  name: string;
  material: string;
  geometry: THREE.BufferGeometry;
  offset: THREE.Vector3;
}

export interface Assets {
  bust: Piece[];
  knight: Piece[];
  visitor: Piece[];
  terrace: Piece[];
  collapse: { frames: number; fps: number; chunks: number; range: number; centres: number[][]; data: Int16Array };
  bustColour: THREE.Texture;
  bustNormal: THREE.Texture;
  knightNormal: THREE.Texture;
  stone: THREE.Texture;
}

/** Undo the file's quantisation so shaders can work in plain model units. */
function bake(source: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const g = new THREE.BufferGeometry();
  g.setIndex(source.index);
  for (const [name, a] of Object.entries(source.attributes)) {
    if (name.startsWith('_')) {
      g.setAttribute(name, a);
      continue;
    }
    const size = name === 'uv' ? 2 : 3;
    const out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.applyMatrix4(matrix);
  return g;
}

export async function loadAssets(onProgress: (done: number) => void): Promise<Assets> {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tex = new THREE.TextureLoader();
  let done = 0;
  const track = async <T>(p: Promise<T>) => {
    const r = await p;
    onProgress(++done / 9);
    return r;
  };
  const model = async (url: string) => {
    const { scene } = await gltf.loadAsync(url);
    scene.updateMatrixWorld(true);
    const out: Piece[] = [];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
      let named: THREE.Object3D = o;
      while (!named.name.includes('__') && named.parent) named = named.parent;
      const [name = '', material = ''] = named.name.split('__');
      const offset = (named.userData.offset as [number, number, number] | undefined) ?? [0, 0, 0];
      out.push({ name, material: material.replace(/_\d+$/, ''), geometry: bake(o.geometry, o.matrixWorld), offset: new THREE.Vector3(...offset) });
    });
    return out;
  };
  const texture = async (url: string, srgb = false, flip = false) => {
    const t = await tex.loadAsync(url);
    t.flipY = flip;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [bust, knight, visitor, terrace, data, bc, bn, kn, stone] = await Promise.all([
    track(model(bustUrl)), track(model(knightUrl)), track(model(visitorUrl)), track(model(terraceUrl)),
    track(fetch(collapseUrl).then((r) => {
      if (!r.ok) throw new Error(`collapse data: ${r.status}`);
      return r.arrayBuffer();
    })),
    track(texture(bustColour)), track(texture(bustNormal)), track(texture(knightNormal)), track(texture(stoneUrl)),
  ]);
  return {
    bust, knight, visitor, terrace,
    collapse: { ...collapseInfo, data: new Int16Array(data) },
    bustColour: bc, bustNormal: bn, knightNormal: kn, stone,
  };
}
