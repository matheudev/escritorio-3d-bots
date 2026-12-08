// Junta os modelos baixados (assets/src, licença ao lado de cada pacote) em poucos .glb comprimidos (meshopt) em
// assets/build. Cada modelo vira um nó com o nome do arquivo, para a página clonar pelo nome. Rodar: npm run assets
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, mergeDocuments, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "assets", "src");
const OUT = path.join(ROOT, "assets", "build");
fs.mkdirSync(OUT, { recursive: true });

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder,
});

// Animações usadas pelos personagens (as outras 20+ ficam de fora para o arquivo ficar leve).
const KEEP_ANIMS = new Set(["idle", "walk", "sit", "emote-yes", "emote-no", "holding-right", "interact-right", "pick-up", "static"]);

async function pack(outName, folder, files, { animsFrom = null } = {}) {
  const target = await io.read(path.join(SRC, folder, files[0] + ".glb"));
  const wrapScene = (doc, scene, name) => {
    const wrapper = doc.createNode(name);
    for (const child of scene.listChildren()) { scene.removeChild(child); wrapper.addChild(child); }
    return wrapper;
  };
  const root = target.getRoot();
  const main = root.listScenes()[0];
  const first = wrapScene(target, main, files[0]);
  main.addChild(first);
  for (const a of root.listAnimations()) if (!(animsFrom === files[0] && KEEP_ANIMS.has(a.getName()))) a.dispose();
  for (const name of files.slice(1)) {
    const src = await io.read(path.join(SRC, folder, name + ".glb"));
    for (const a of src.getRoot().listAnimations()) if (!(animsFrom === name && KEEP_ANIMS.has(a.getName()))) a.dispose();
    const map = mergeDocuments(target, src);
    const srcScene = src.getRoot().listScenes()[0];
    const merged = map.get(srcScene);
    main.addChild(wrapScene(target, merged, name));
    merged.dispose();
  }
  await target.transform(unpartition(), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const file = path.join(OUT, outName);
  await io.write(file, target);
  const kb = Math.round(fs.statSync(file).size / 1024);
  console.log(`${outName}: ${files.length} modelos, ${root.listAnimations().length} animações, ${kb} KB`);
}

const list = (folder) => fs.readdirSync(path.join(SRC, folder)).filter((f) => f.endsWith(".glb")).map((f) => f.slice(0, -4)).sort();

await pack("furniture.glb", "kenney-furniture-kit", list("kenney-furniture-kit"));
await pack("arcade.glb", "kenney-mini-arcade", list("kenney-mini-arcade"));
await pack("food.glb", "kenney-food-kit", list("kenney-food-kit"));
await pack("extras.glb", "polypizza", list("polypizza"));
await pack("nature.glb", "kenney-nature-kit", list("kenney-nature-kit"));
const chars = list("kenney-mini-characters");
await pack("characters.glb", "kenney-mini-characters", chars, { animsFrom: "character-male-a" });
