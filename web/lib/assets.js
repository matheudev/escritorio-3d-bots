// Carrega os pacotes de modelos (assets/build/*.glb, comprimidos com meshopt) e entrega cópias por nome.
// Cada modelo é recentrado: base no chão (y = 0) e centro em x/z = 0, para posicionar sem conta.
import * as THREE from "/vendor/three/three.module.min.js";
import { GLTFLoader } from "/vendor/three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "/vendor/three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "/vendor/three/addons/utils/SkeletonUtils.js";

const PACKS = ["furniture", "arcade", "food", "extras", "nature", "characters"];
const templates = new Map();   // nome -> { object, size: Vector3, pack }
let clips = [];

export async function loadAssets(onProgress = () => {}) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  await Promise.all(PACKS.map(async (pack) => {
    const gltf = await loader.loadAsync(`/assets/${pack}.glb`);
    // O GLTFLoader põe "_N" em nomes repetidos (o nó do pacote e a raiz do modelo têm o mesmo nome). Tira o sufixo
    // dos nós e das trilhas de animação, para as animações acharem os ossos de qualquer personagem pelo nome.
    gltf.scene.traverse((o) => { o.name = o.name.replace(/_\d+$/, ""); });
    for (const c of gltf.animations) for (const t of c.tracks) t.name = t.name.replace(/_\d+(\.[a-z]+)$/i, "$1");
    if (gltf.animations.length) clips = gltf.animations;
    for (const node of [...gltf.scene.children]) {
      node.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(node);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const holder = new THREE.Group();
      holder.name = node.name;
      node.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
      holder.add(node);
      node.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = pack !== "characters";
          o.receiveShadow = pack !== "characters";
          if (o.material && o.material.map) o.material.map.anisotropy = 4;
        }
      });
      templates.set(node.name, { object: holder, size, pack });
    }
    onProgress(++done / PACKS.length);
  }));
  return { names: [...templates.keys()], clips };
}

export const has = (name) => templates.has(name);
export const sizeOf = (name) => templates.get(name).size.clone();
export const animationClips = () => clips;

/** Cópia de um móvel (malhas e materiais compartilhados com o molde). */
export function instance(name) {
  const t = templates.get(name);
  if (!t) throw new Error(`modelo ${name} não carregado`);
  return t.pack === "characters" ? cloneSkinned(t.object) : t.object.clone(true);
}

/** Cópia redimensionada para caber em `target` (maior medida), útil para modelos de autores diferentes. */
export function instanceFit(name, target) {
  const o = instance(name);
  const s = templates.get(name).size;
  const k = target / Math.max(s.x, s.z);
  o.scale.setScalar(k);
  return o;
}
