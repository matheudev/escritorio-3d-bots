// Teste rápido, sem navegador: sobe o servidor numa porta de teste e confere as rotas e os arquivos que a página usa.
// Uso: npm run smoke
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 43179;
const base = `http://127.0.0.1:${port}`;
const srv = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, OFFICE_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
let err = ""; srv.stderr.on("data", (d) => { err += d; });
const fail = (msg) => { console.error("FALHOU: " + msg + (err ? "\n" + err : "")); srv.kill(); process.exit(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let up = false;
for (let i = 0; i < 40 && !up; i++) { await sleep(150); up = await fetch(base + "/").then((r) => r.ok, () => false); }
if (!up) fail("o servidor não subiu");
for (const p of ["/", "/app.js", "/style.css", "/lib/world.js", "/lib/people.js", "/assets/characters.glb", "/assets/furniture.glb",
  "/vendor/three/three.module.min.js", "/vendor/three/addons/controls/OrbitControls.js", "/fonts/space-grotesk-latin-wght-normal.woff2"]) {
  const r = await fetch(base + p); if (!r.ok) fail(`${p} respondeu ${r.status}`);
}
const state = await fetch(base + "/api/state").then((r) => r.json());
if (!Array.isArray(state.bots)) fail("/api/state sem a lista de bots");
if (!state.sourceOk) fail("fonte de dados: " + state.sourceError);
const pend = await fetch(base + "/api/pendencias").then((r) => r.json());
const semArea = state.bots.filter((b) => b.dept === "sem-area").map((b) => b.name);
console.log(`OK  fonte: ${state.source} · bots: ${state.bots.length} · áreas: ${state.departments.map((d) => d.id).join(", ")}`);
console.log(`    trabalhando ${state.summary.working} · fila ${state.summary.queued} · livres ${state.summary.ready} · esperando ${state.summary.waiting} · incidentes ${state.summary.stuck}`);
console.log(`    pendências abertas: ${(pend.itens || []).filter((i) => !i.feito).length}`);
if (semArea.length) console.log(`AVISO  bots sem área no team.json: ${semArea.join(", ")}`);
for (const n of [...(state.notes || []), ...(pend.avisos || [])]) console.log("AVISO  " + n);
srv.kill();
