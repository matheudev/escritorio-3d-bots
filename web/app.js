// Escritório 3D de uma equipe de bots: a sede vista de frente. Guia para adaptar: CLAUDE.md, na raiz do projeto.
// Lê /api/state e /api/pendencias, decide onde cada bot deve estar (regras no README) e os bots andam até lá.
import * as THREE from "/vendor/three/three.module.min.js";
import { OrbitControls } from "/vendor/three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "/vendor/three/addons/environments/RoomEnvironment.js";
import { loadAssets } from "./lib/assets.js";
import { buildWorld, ROOMS, BOUNDS, skyTexture, ENTRANCE } from "./lib/world.js";
import { People } from "./lib/people.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let DEMO = params.get("demo") === "1";   // liga também pelo botão "Simular"
const STATUS = {
  working: { label: "trabalhando", color: "#22C55E" },
  queued: { label: "na fila", color: "#F59E0B" },
  ready: { label: "livre", color: "#94A3B8" },
  waiting: { label: "esperando você", color: "#FACC15" },
  stuck: { label: "sem resposta (incidente)", color: "#EF4444" },
  unknown: { label: "não encontrado", color: "#8b949e" },
};
const PLACE_LABEL = { desk: "na mesa, digitando", queue: "de pé ao lado da mesa, com café", waiting: "na sala de espera",
  incident: "na sala de Incidentes", free: "descansando (café, jogos ou lounge)" };
const PLACE_GROUP = [["desk", "Trabalhando"], ["queue", "Na fila"], ["waiting", "Sala de espera"], ["incident", "Incidentes"], ["free", "Descansando"]];
const WAITING_LABEL = { approval: "aprovação", answer: "resposta", browser: "navegador" };
const ICON = {
  aprovacao: '<svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  login: '<svg viewBox="0 0 20 20"><circle cx="7" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10.5 10H18M15.5 10v3M18 10v2.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  pergunta: '<svg viewBox="0 0 20 20"><path d="M7 7.2a3 3 0 115 2.3c-1.2.8-2 1.4-2 2.9" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><circle cx="10" cy="16" r="1.4" fill="currentColor"/></svg>',
  decisao: '<svg viewBox="0 0 20 20"><path d="M3 7h12l-3-3M17 13H5l3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  acao: '<svg viewBox="0 0 20 20"><path d="M6 4l10 6-10 6z" fill="currentColor"/></svg>',
  alerta: '<svg viewBox="0 0 20 20"><path d="M10 2.5l8.5 15h-17z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 8v4.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="14.8" r="1.2" fill="currentColor"/></svg>',
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
function ago(iso) {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return "agora";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  return `há ${Math.floor(s / 86400)} d`;
}
const minutesSince = (iso) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : 0);
const short = (s, n = 28) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
// nome curto para a etiqueta sobre a cabeça: "Marketing de Conteúdo" -> "Marketing", "QA & Revisor" -> "QA"
// (um sufixo " - Nome da Marca" no fim do nome também sai)
const shortName = (b) => {
  if (b.claude) return short(b.name, 24);
  const brandName = state?.brand?.name || ""; let n = b.name;
  if (brandName && n.toLowerCase().endsWith(` - ${brandName.toLowerCase()}`)) n = n.slice(0, -brandName.length - 3);
  return short(n.split(/\s+(?:&|de|do|da)\s+/)[0], 22);
};

// ---------- renderizador, câmera e luz ----------
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
let quality = localStorage.getItem("office.quality") === "alta" ? "alta" : "normal";
const pixelRatio = () => Math.min(window.devicePixelRatio || 1, quality === "alta" ? 2 : 1.5);
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;           // sombra estática: calculada uma vez (e ao mudar a qualidade)

const scene = new THREE.Scene();
scene.background = skyTexture();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

// Câmera em perspectiva, olhando do sul para o norte (de frente para o prédio), inclinada para baixo.
const FOV = 30, PITCH = 52 * Math.PI / 180;
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 1, 300);
const VIEW_DIR = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.25;
controls.minAzimuthAngle = -1.1; controls.maxAzimuthAngle = 1.1;
controls.minDistance = 4; controls.maxDistance = 75;
controls.screenSpacePanning = false;             // arrastar anda pelo chão, como num mapa
controls.zoomToCursor = true;
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

scene.add(new THREE.HemisphereLight("#EAF2FF", "#B9A78E", 1.3));
const sun = new THREE.DirectionalLight("#FFEBD0", 2.6);
sun.position.set(-13, 26, 17);   // sol alto vindo da frente-esquerda: as sombras caem para o fundo, longe da câmera
sun.target.position.set(0, 0, -0.5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 1, far: 80 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight("#D5E3FF", 0.55); fill.position.set(18, 14, 22); scene.add(fill);
const ceoLight = new THREE.SpotLight("#FFE2B0", 7, 7, Math.PI / 5, 0.6, 1.4);
ceoLight.position.set(0, 2.6, -5.4); ceoLight.target.position.set(0, 0.3, -6.9); scene.add(ceoLight, ceoLight.target);

// ---------- câmera: vista geral e salas ----------
const VIEWS = {
  geral: { label: "Vista geral", rect: [BOUNDS.x0, BOUNDS.z0, BOUNDS.x1, BOUNDS.z1 + 1.55], top: 1.7, margin: 1.03 },
  ceo: { label: "CEO", rect: ROOMS.ceo.rect },
  espera: { label: "Sala de espera", rect: ROOMS.espera.rect },
  departamentos: { label: "Departamentos", rect: ROOMS.departamentos.rect, top: 0.9, margin: 1.08 },
  diretoria: { label: "Diretoria", rect: ROOMS.diretoria.rect },
  claude: { label: "Claude Code", rect: ROOMS.claude.rect },
  copa: { label: "Café", rect: ROOMS.copa.rect },
  jogos: { label: "Jogos", rect: ROOMS.jogos.rect },
  lounge: { label: "Lounge", rect: ROOMS.lounge.rect },
  incidentes: { label: "Incidentes", rect: ROOMS.incidentes.rect },
};
const tmpV = new THREE.Vector3();
/** Alvo e distância para um retângulo do chão caber na área livre da tela (sem as barras e o painel). */
function frame(rect, margin = 1.06, top = 1.2) {
  const [x0, z0, x1, z1] = rect;
  const target = new THREE.Vector3((x0 + x1) / 2, 0.3, (z0 + z1) / 2);
  const panel = innerWidth > 900 ? 292 : 0;
  const nx0 = -1 + (2 * 16) / innerWidth, nx1 = 1 - (2 * (panel + 16)) / innerWidth;
  const ny1 = 1 - (2 * 80) / innerHeight, ny0 = -1 + (2 * 100) / innerHeight;
  const pts = []; for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, top]) pts.push([x, y, z]);
  const cam = camera.clone();
  const tanH = Math.tan((FOV * Math.PI) / 360);
  let dist = 30;
  for (let it = 0; it < 6; it++) {
    cam.position.copy(target).addScaledVector(VIEW_DIR, dist); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
    for (const [x, y, z] of pts) { tmpV.set(x, y, z).project(cam); mnx = Math.min(mnx, tmpV.x); mxx = Math.max(mxx, tmpV.x); mny = Math.min(mny, tmpV.y); mxy = Math.max(mxy, tmpV.y); }
    const k = Math.max(((mxx - mnx) * margin) / (nx1 - nx0), ((mxy - mny) * margin) / (ny1 - ny0));
    const offx = (mnx + mxx) / 2 - (nx0 + nx1) / 2, offy = (mny + mxy) / 2 - (ny0 + ny1) / 2;
    target.x += offx * tanH * dist * cam.aspect;
    target.z -= (offy * tanH * dist) / Math.sin(PITCH);
    dist = THREE.MathUtils.clamp(dist * k, 4, 75);
  }
  return { target, dist };
}
let fly = null, baseDist = 34;
/** Quão perto a câmera está, em relação à vista geral (1 = vista geral, 3 = três vezes mais perto). */
const closeness = () => baseDist / camera.position.distanceTo(controls.target);
function goView(key, instant = false) {
  const v = VIEWS[key]; if (!v) return;
  const f = frame(v.rect, v.margin || 1.3, v.top);
  if (key === "geral") baseDist = f.dist;
  currentView = key;
  document.querySelectorAll("#rooms button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === key)));
  const to = { t: f.target, p: f.target.clone().addScaledVector(VIEW_DIR, f.dist) };
  if (instant) { controls.target.copy(to.t); camera.position.copy(to.p); fly = null; needsRender = true; return; }
  fly = { from: { t: controls.target.clone(), p: camera.position.clone() }, to, k: 0 };
}
function flyToPoint(x, z, close = 2.8) {
  currentView = null;
  document.querySelectorAll("#rooms button").forEach((b) => b.setAttribute("aria-pressed", "false"));
  const target = new THREE.Vector3(x, 0.4, z + 0.3);
  fly = { from: { t: controls.target.clone(), p: camera.position.clone() }, to: { t: target, p: target.clone().addScaledVector(VIEW_DIR, baseDist / close) }, k: 0 };
}
let currentView = "geral";
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  needsRender = true;
}
addEventListener("resize", () => { resize(); if (currentView) goView(currentView, true); });

// ---------- estado ----------
let state = null, pend = null, world = null, people = null;
let places = new Map(), waitInfo = new Map();
let lastOk = 0, lastError = null, pollTimer = null, pendTimer = null, needsRender = true;
let selected = null, hovered = null, highlight = null;
window.__office = { state: null, pend: null, fps: 0, changes: [], demo: DEMO, resumes: [] };

// ---------- regras de lugar ----------
// Trabalhando -> mesa. Sem resposta -> Incidentes. Esperando você agora (pergunta, aprovação ou navegador) -> sala de
// espera. Na fila -> de pé ao lado da mesa, com café. Livre -> café, jogos ou lounge; mas os livres com mais pendências
// URGENTES abertas para você (pendencias\*.json) também vão para a sala de espera, até `waitingRoomMaxIdle` deles
// (config.json, padrão 6), para a sala mostrar a fila sem esvaziar o descanso.
function itemsByBot() {
  const m = new Map();
  for (const it of pend?.itens || []) if (!it.feito) for (const n of it.bots) (m.get(n) || m.set(n, []).get(n)).push(it);
  return m;
}
const URG = { alta: 0, media: 1, baixa: 2 };
function computePlaces(bots) {
  const byName = itemsByBot();
  const out = new Map(); const info = new Map(); const idle = [];
  for (const b of bots) {
    const items = (byName.get(b.name) || []).slice().sort((a, c) => Number(c.aoVivo) - Number(a.aoVivo) || URG[a.urgencia] - URG[c.urgencia]);
    let p;
    if (b.stuck || b.view === "stuck") p = "incident";
    else if (b.view === "waiting" || b.waitingFor) p = "waiting";
    else if (b.view === "working") p = "desk";
    else if (b.view === "queued") p = "queue";
    else p = "free";
    out.set(b.id, p);
    const desde = b.waitingFor ? b.since : items.map((i) => i.desde).filter(Boolean).sort()[0] || b.since;
    const alta = items.filter((i) => i.urgencia === "alta").length;
    info.set(b.id, { items, desde, alta, live: p === "waiting" });
    if (p === "free" && alta) idle.push({ b, alta, desde: String(desde || "9") });
  }
  idle.sort((a, c) => c.alta - a.alta || a.desde.localeCompare(c.desde));
  for (const { b } of idle.slice(0, state?.waitingRoomMaxIdle ?? 6)) out.set(b.id, "waiting");
  return { out, info };
}

// ---------- modo demonstração (?demo=1): estados de mentira, nada muda nos bots reais ----------
let demoT0 = Date.now(), demoTimer = null;
/** Liga ou desliga a simulação: estados de mentira só nesta tela, para ver o escritório cheio. Nada muda nos bots reais. */
function setDemo(on) {
  DEMO = on; demoT0 = Date.now(); window.__office.demo = on;
  $("demo").hidden = !on;
  const b = $("btn-demo"); b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "Parar simulação" : "Simular";
  clearInterval(demoTimer); demoTimer = on ? setInterval(() => { if (!document.hidden) apply(); }, 2000) : null;
  if (state) apply();
}
$("btn-demo").addEventListener("click", () => setDemo(!DEMO));
function demoBots(real) {
  const order = real.filter((b) => !b.claude).sort((a, b) => a.name.localeCompare(b.name));
  const mins = (m) => new Date(Date.now() - m * 60000).toISOString();
  const walker = order[1]?.id;
  const phase = Math.floor((Date.now() - demoT0) / 30000) % 3;   // um bot que anda: mesa -> café -> espera
  const cycle = Math.floor((Date.now() - demoT0) / 20000) % 4;      // subagentes de mentira: 0, 1, 2, 3 por vez
  const fake = ["Revisa o capítulo 3", "Pesquisa referências", "Confere a formatação"].slice(0, cycle).map((name, i) => ({
    id: `claude-sub:demo-${i}`, name, title: "Subagente · Sonnet", hue: 200, seed: null, dept: "claude", level: 3, reportsTo: "Orquestrador", leader: false,
    prop: "code", folder: "", claude: true, kind: "subagent", status: "working", view: "working", stuck: false, since: mins(2 + i), waitingFor: null,
    queuedMessages: 0, openWaits: 0, lastActivityAt: mins(0) }));
  return real.filter((b) => b.claude).map((b) => (b.kind === "session" ? { ...b, status: "working", view: "working", waitingFor: null } : b)).concat(fake, real.filter((b) => !b.claude).map((b) => {
    const i = order.findIndex((x) => x.id === b.id);
    const c = { ...b, waitingFor: null, stuck: false, queuedMessages: 0 };
    const set = (view, extra = {}) => Object.assign(c, { status: view, view, ...extra });
    if (b.id === walker) set(["working", "ready", "waiting"][phase], phase === 2 ? { waitingFor: "approval", since: mins(3) } : {});
    else if (i % 7 === 0) set("stuck", { stuck: true, lastActivityAt: mins(42 + i), since: mins(42 + i) });
    else if (i % 7 === 2 || i % 7 === 5 && i > 10) set("working", { since: mins(5) });
    else if (i % 7 === 3) set("queued", { queuedMessages: 2 });
    else if (i % 7 === 4) set("waiting", { waitingFor: ["approval", "browser", "answer"][i % 3], since: mins(12 + i) });
    else set("ready");
    return c;
  }));
}
function demoPend(bots) {
  const kinds = { approval: ["aprovacao", "Aprovar o capítulo revisado"], browser: ["login", "Entrar no site da gráfica"], answer: ["pergunta", "Qual título usar na capa?"] };
  return { itens: bots.filter((b) => b.waitingFor).map((b) => ({ id: `ao-vivo-${b.id}`, tipo: kinds[b.waitingFor][0], urgencia: "alta", titulo: kinds[b.waitingFor][1],
    bots: [b.name], aoVivo: true, desde: b.since, feito: false })), contagem: { abertos: 0, alta: 0, aoVivo: 0, feitos: 0 }, arquivos: [], avisos: [] };
}

// ---------- leitura ----------
async function fetchJSON(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
async function refresh({ snap = false, withPend = true } = {}) {
  const t0 = performance.now();
  try {
    const [st, pd] = await Promise.all([fetchJSON("/api/state"), withPend || !pend ? fetchJSON("/api/pendencias").catch((e) => { lastError = `pendências: ${e.message}`; return pend; }) : Promise.resolve(pend)]);
    state = st; pend = pd; lastOk = Date.now(); lastError = st.sourceOk ? null : `fonte de dados: ${st.sourceError}`;
    window.__office.state = state; window.__office.pend = pend;
    if (!world) return;
    checkSignature();
    apply({ snap });
    renderPend();
  } catch (e) {
    lastError = `servidor do escritório sem resposta (${e.message})`;
  }
  renderUpdated();
  return performance.now() - t0;
}
function apply({ snap = false } = {}) {
  const bots = DEMO ? demoBots(state.bots) : state.bots;
  const pendView = DEMO ? demoPend(bots) : pend;
  const prevPend = pend; if (DEMO) pend = { ...(pend || {}), itens: pendView.itens };
  const { out, info } = computePlaces(bots);
  if (DEMO) pend = prevPend;
  for (const b of bots) { const old = places.get(b.id); if (old && old !== out.get(b.id)) window.__office.changes.push({ at: new Date().toISOString(), bot: b.name, from: old, to: out.get(b.id) }); }
  places = out; waitInfo = info;
  waitCount = [...out.values()].filter((p) => p === "waiting").length;
  const waitOrder = bots.filter((b) => out.get(b.id) === "waiting").sort((a, b) => String(info.get(a.id).desde || "9").localeCompare(String(info.get(b.id).desde || "9"))).map((b) => b.id);
  people.sync(bots, out, { snap, waitOrder });
  viewBots = bots;
  // incidentes: giroflex, TV e card
  const stuck = bots.filter((b) => out.get(b.id) === "incident");
  if (stuck.length !== incidentCount) { incidentCount = stuck.length; world.incident.drawTV(incidentCount); }
  if (waitCount !== waitDrawn) { waitDrawn = waitCount; world.waitSign.draw(waitCount); }
  const cl = bots.filter((b) => b.claude);
  const clKey = JSON.stringify([cl.filter((b) => b.kind === "session").map((b) => b.view), cl.filter((b) => b.kind === "subagent" && b.view === "working").length]);
  if (clKey !== claudeDrawn) {
    claudeDrawn = clKey;
    const ses = cl.filter((b) => b.kind === "session");
    world.claudeScreen.draw({ sessions: ses.length, working: ses.filter((b) => b.view === "working").length, waiting: ses.filter((b) => b.view === "waiting").length,
      subs: cl.filter((b) => b.kind === "subagent" && b.view === "working").length });
  }
  renderOpenbot();
  renderSummary(bots); renderIncidents(stuck); renderList(bots); renderCard(); buildOverlay(bots);
  window.__office.places = Object.fromEntries(bots.map((b) => [b.name, out.get(b.id)]));
  needsRender = true;
}
let viewBots = [], incidentCount = -1, builtSignature = null, waitCount = 0, waitDrawn = -1, claudeDrawn = "";
// A planta depende só da equipe fixa (OpenBot). Os bots do Claude Code entram e saem sem reconstruir nada.
const signatureOf = (st) => JSON.stringify(st.bots.filter((b) => !b.claude).map((b) => [b.id, b.dept, b.leader, b.prop]).sort());
function renderOpenbot() {
  const el = $("openbot"); if (!el || !state) return;
  const off = state.openbotRunning === false && !DEMO;
  el.hidden = !off;
  if (off) el.title = `O OpenBot não está aberto neste PC. Última atividade da equipe: ${state.openbotLastActivityAt ? `${ago(state.openbotLastActivityAt)} (${new Date(state.openbotLastActivityAt).toLocaleString("pt-BR")})` : "—"}. Os bots do OpenBot aparecem descansando; os do Claude Code seguem ao vivo.`;
}
function checkSignature() {
  // bot novo, saída de bot ou mudança de área: a planta muda, então recarrega (uma vez por mudança)
  const sig = signatureOf(state);
  if (builtSignature && sig !== builtSignature && sessionStorage.getItem("office.sig") !== sig) { sessionStorage.setItem("office.sig", sig); location.reload(); }
}

function schedule() {
  clearTimeout(pollTimer); clearTimeout(pendTimer);
  if (document.hidden) return;                  // aba escondida: não lê nada
  const every = ((state && state.refreshSeconds) || 12) * 1000;
  pollTimer = setTimeout(async () => { await refresh({ withPend: false }); schedule(); }, every);
  pendTimer = setTimeout(() => refresh({ withPend: true }), every * 2.5 + 500);
}
// Voltou para a aba (ou o foco voltou à janela): lê já, põe cada bot no lugar certo sem refazer caminhadas antigas.
let lastResumeAt = 0;
async function resume(reason) {
  if (document.hidden || !world) return;
  if (performance.now() - lastResumeAt < 800) return;   // visibilitychange + focus chegam juntos
  lastResumeAt = performance.now();
  const t0 = performance.now();
  const fetchMs = await refresh({ snap: true, withPend: true });
  renderFrame(performance.now());
  const total = performance.now() - t0;
  window.__office.resumes.push({ at: new Date().toISOString(), reason, fetchMs: Math.round(fetchMs), totalMs: Math.round(total) });
  schedule();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { clearTimeout(pollTimer); clearTimeout(pendTimer); } else resume("visibilitychange"); });
addEventListener("focus", () => resume("focus"));

// ---------- "Atualizado há X s" e faixa de erro ----------
function renderUpdated() {
  const s = lastOk ? Math.round((Date.now() - lastOk) / 1000) : null;
  $("updated").textContent = s == null ? "Lendo…" : `Atualizado há ${s} s`;
  $("updated").classList.toggle("old", s != null && s > ((state?.refreshSeconds || 12) * 2 + 5));
  const strip = $("strip");
  strip.hidden = !lastError;
  if (lastError) strip.textContent = `Leitura falhou: ${lastError}. Mostrando o último estado lido${lastOk ? ` (${fmtTime(new Date(lastOk).toISOString())})` : ""}.`;
}
setInterval(() => { if (!document.hidden) renderUpdated(); }, 1000);

// ---------- painel lateral ----------
function renderSummary(bots) {
  const n = (k) => bots.filter((b) => (b.view || "unknown") === k).length;
  const rows = ["working", "queued", "ready", "waiting", "stuck"].map((k) => [k, n(k)]);
  $("summary-list").innerHTML = rows.map(([k, c]) =>
    `<li><button type="button" data-k="${k}" aria-pressed="${highlight === k}"><span class="dot ${k}"></span>${STATUS[k].label}<span class="n">${c}</span></button></li>`).join("");
  $("who").innerHTML = PLACE_GROUP.map(([p, label]) => {
    const g = bots.filter((b) => places.get(b.id) === p);
    if (!g.length) return "";
    return `<section><h3>${label}<span class="n">${g.length}</span></h3><div class="chips">${g.map((b) =>
      `<button type="button" data-bot="${esc(b.id)}" class="${b.claude ? "cl" : ""}" title="${esc(b.name)} · ${esc(statusText(b))}"><i class="dot ${b.view}"></i>${esc(shortName(b))}</button>`).join("")}</div></section>`;
  }).join("");
}
$("summary-list").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-k]"); if (!btn) return;
  highlight = highlight === btn.dataset.k ? null : btn.dataset.k; renderSummary(viewBots); updateOverlayFlags();
});
$("who").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-bot]"); if (!btn) return;
  selected = btn.dataset.bot; $("card-msg").textContent = ""; renderCard(); focusBot(selected);
});
function renderIncidents(stuck) {
  const card = $("inc-card");
  card.hidden = !stuck.length;
  $("rooms").querySelector('[data-view="incidentes"]')?.classList.toggle("alert", stuck.length > 0);
  if (!stuck.length) return;
  $("inc-title").textContent = stuck.length === 1 ? "1 incidente" : `${stuck.length} incidentes`;
  $("inc-list").innerHTML = stuck.map((b) => `<li><button type="button" data-bot="${esc(b.id)}">${esc(b.name)}<span>sem resposta há ${minutesSince(b.lastActivityAt || b.since)} min</span></button></li>`).join("");
}
$("inc-list").addEventListener("click", (e) => { const b = e.target.closest("button[data-bot]"); if (b) { selected = b.dataset.bot; renderCard(); goView("incidentes"); } });
$("inc-go").onclick = () => goView("incidentes");

const deptName = (id) => (state?.departments.find((d) => d.id === id) || {}).name || id;
function statusText(b) {
  if (b.view === "waiting") return `esperando você (${WAITING_LABEL[b.waitingFor] || b.waitingFor})`;
  return (STATUS[b.view] || STATUS.unknown).label;
}
function renderList(bots) {
  $("list-body").innerHTML = bots.map((b) => `<tr><td>${esc(b.name)}</td><td>${esc(deptName(b.dept))}</td>
    <td><span class="dot ${b.view}"></span> ${esc(statusText(b))}</td><td>${esc(PLACE_LABEL[places.get(b.id)] || "—")}</td><td>${fmtTime(b.since)}</td><td>${b.queuedMessages ?? "—"}</td><td>${ago(b.lastActivityAt)}</td></tr>`).join("");
}
function renderCard() {
  const b = viewBots.find((x) => x.id === selected);
  if (!b) { $("card").hidden = true; return; }
  $("card").hidden = false;
  $("card-dot").className = `dot ${b.view}`;
  $("card-name").textContent = b.name;
  $("card-title").textContent = b.title;
  const inf = waitInfo.get(b.id);
  const fields = [
    ["Departamento", deptName(b.dept)],
    ["Nível", `${b.level ?? "—"}${b.leader ? " · líder" : ""}`],
    ["Reporta a", b.reportsTo],
    ["Status", statusText(b)],
    ["Onde está", PLACE_LABEL[places.get(b.id)] || "—"],
    ["Desde", b.since ? `${fmtTime(b.since)} (${ago(b.since)})` : "—"],
    ["Última atividade", b.lastActivityAt ? `${ago(b.lastActivityAt)} · ${fmtTime(b.lastActivityAt)}` : "—"],
    ["Mensagens na fila", b.queuedMessages ?? "—"],
    ["Pendências para você", inf?.items.length ? `${inf.items.length} (${short(inf.items[0].titulo, 40)})` : "nenhuma"],
  ];
  if (b.stuck) fields.push(["Atenção", `sem atividade há mais de ${state.stuckMinutes} min`]);
  $("card-fields").innerHTML = fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  $("card-folder").textContent = b.folder;
}
$("card-close").onclick = () => { selected = null; renderCard(); };
$("card-copy").onclick = async () => {
  const b = viewBots.find((x) => x.id === selected);
  try { await navigator.clipboard.writeText(b.folder); $("card-msg").textContent = "Caminho copiado."; }
  catch { $("card-msg").textContent = "Não deu para copiar: selecione o caminho acima."; }
};
$("card-open").onclick = async () => {
  const r = await fetch(`/api/open-folder?id=${encodeURIComponent(selected)}`, { method: "POST", headers: { "X-Office": "1" } });
  const j = await r.json().catch(() => ({}));
  $("card-msg").textContent = r.ok ? "Abrindo no Explorer…" : `Não abriu: ${j.error || r.status}`;
};
$("card-focus").onclick = () => focusBot(selected);
function focusBot(id) { const p = people?.get(id); if (p) { const g = p.walking && p.goal ? p.goal : p.root.position; flyToPoint(g.x, g.z, 3.2); } }
$("btn-list").onclick = () => {
  const panel = $("list-panel"); panel.hidden = !panel.hidden;
  $("btn-list").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) togglePend(false);
};

// salas
$("rooms").innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button type="button" data-view="${k}" aria-pressed="${k === "geral"}">${v.label}</button>`).join("");
$("rooms").addEventListener("click", (e) => { const b = e.target.closest("button[data-view]"); if (b) goView(b.dataset.view); });

// fps e qualidade
// Limite de quadros por segundo: 60 por padrão; "Máximo" acompanha o monitor. (A chave antiga "office.fps" guardava 30.)
let fpsCap = Number(localStorage.getItem("office.fps2")) || 0;
$("fps-cap").onchange = () => { fpsCap = Number($("fps-cap").value); localStorage.setItem("office.fps2", String(fpsCap)); };
$("quality").checked = quality === "alta";
$("quality").onchange = () => {
  quality = $("quality").checked ? "alta" : "normal"; localStorage.setItem("office.quality", quality);
  renderer.setPixelRatio(pixelRatio()); renderer.shadowMap.needsUpdate = true; needsRender = true;
};

// ---------- pendências (mantido da v1) ----------
const TIPO_NOME = { login: "Logins", aprovacao: "Aprovações", decisao: "Decisões", pergunta: "Perguntas", acao: "Ações" };
const URG_NOME = { alta: "alta", media: "média", baixa: "baixa" };
function togglePend(open, focusId) {
  const panel = $("pend-panel");
  panel.hidden = open === undefined ? !panel.hidden : !open;
  $("btn-pend").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) {
    $("list-panel").hidden = true; $("btn-list").setAttribute("aria-expanded", "false"); renderPend();
    if (focusId) {
      const li = [...document.querySelectorAll("#pend-groups li[data-item]")].find((x) => x.dataset.item === focusId);
      if (li) { li.scrollIntoView({ block: "center" }); li.classList.add("flash"); setTimeout(() => li.classList.remove("flash"), 2400); }
    }
  }
}
$("btn-pend").onclick = () => togglePend();
$("pend-close").onclick = () => togglePend(false);
$("pend-show-done").onchange = () => renderPend();
function pedidoLogin(itens) {
  const linhas = itens.map((it, i) => `${i + 1}. ${it.titulo} — ${it.url || `sem endereço (${it.passos || "me pergunte qual é"})`} — para ${it.bots.join(", ")} [${it.id}]`);
  return [
    itens.length > 1 ? gerente() + ", preciso entrar nestes sites no navegador do OpenBot (pedido do painel de pendências do escritório 3D):"
      : gerente() + ", preciso entrar neste site no navegador do OpenBot (pedido do painel de pendências do escritório 3D):",
    ...linhas, "",
    "Abra uma página de cada vez no navegador do OpenBot, no perfil que esses bots usam (se algum deles usa perfil de navegador próprio, peça a ele para abrir a aba), e me passe o controle (request_takeover) para eu entrar. Item sem endereço: me pergunte. Não me peça senha no chat. Depois de cada login, marque o item como feito (no gerente.json, ou avise o bot dono do item).",
  ].join("\n");
}
async function copiar(texto, ok) {
  try { await navigator.clipboard.writeText(texto); $("pend-msg").textContent = ok; }
  catch { mostrarTexto("Copie o texto abaixo (Ctrl+A, Ctrl+C)", texto); }
}
function mostrarTexto(titulo, texto) { $("report-title").textContent = titulo; $("report-text").textContent = texto; $("report").hidden = false; $("report-close").focus(); }
$("report-close").onclick = () => { $("report").hidden = true; };
$("report").addEventListener("click", (e) => { if (e.target.id === "report") $("report").hidden = true; });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("report").hidden) $("report").hidden = true; });
function itemHtml(it) {
  const cls = `pend-item u-${it.urgencia}${it.aoVivo ? " vivo" : ""}${it.feito ? " feito" : ""}`;
  const chips = `${it.aoVivo ? '<span class="chip vivo">ao vivo</span>' : ""}<span class="chip ${it.urgencia}">${URG_NOME[it.urgencia]}</span>`;
  const quem = `Esperam: ${esc(it.bots.join(", "))}${it.desde ? ` · desde ${esc(ago(it.desde))}` : ""}${it.aoVivo ? "" : ` · de ${esc(it.fontes.join(", "))}`}`;
  const passos = [it.url ? `<code>${esc(it.url)}</code>` : "", it.passos ? esc(it.passos) : "", it.relatorio && !it.relatorio.existe ? `relatório não encontrado: ${esc(it.relatorio.rel)}` : ""].filter(Boolean).join(" · ");
  const b = [];
  if (it.tipo === "login" && !it.aoVivo && !it.feito) b.push(`<button type="button" class="primary" data-act="pedir" data-id="${esc(it.id)}">Pedir ao ${esc(gerente())}</button>`);
  if (it.url) {
    if (it.tipo !== "login") b.push(`<a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Abrir site ↗</a>`);
    b.push(`<button type="button" data-act="link" data-id="${esc(it.id)}">Copiar link</button>`);
  }
  if (it.relatorio && it.relatorio.existe) b.push(`<button type="button" data-act="ler" data-id="${esc(it.id)}">Ler relatório</button>`);
  if (it.aoVivo) b.push(`<button type="button" data-act="ver" data-id="${esc(it.id)}">Ver no escritório</button>`);
  else if (it.feitoPor === "bot") b.push('<span class="muted small">feito (pelo bot)</span>');
  else if (it.feito) b.push(`<button type="button" data-act="reabrir" data-id="${esc(it.id)}">Reabrir</button>`);
  else b.push(`<button type="button" data-act="feito" data-id="${esc(it.id)}">Marcar como feito</button>`);
  return `<li class="${cls}" data-item="${esc(it.id)}"><div class="t">${chips}${esc(it.titulo)}</div><div class="who">${quem}</div>
    ${passos ? `<div class="steps">${passos}</div>` : ""}<div class="btns">${b.join("")}</div></li>`;
}
function renderPend() {
  if (!pend) return;
  const c = pend.contagem;
  $("pend-count").textContent = c.abertos;
  $("pend-alta").hidden = !c.alta;
  $("pend-alta").textContent = c.alta ? `${c.alta} alta` : "";
  $("btn-pend").title = `${c.abertos} pendências abertas, ${c.alta} de urgência alta, ${c.aoVivo} ao vivo`;
  if ($("pend-panel").hidden) return;
  const showDone = $("pend-show-done").checked;
  const logins = pend.itens.filter((i) => i.tipo === "login" && !i.feito && !i.aoVivo);
  $("pend-all").textContent = `Conectar todos os logins (${logins.length})`;
  $("pend-all").disabled = !logins.length;
  $("pend-sub").textContent = `${c.abertos} abertas · ${c.alta} urgentes · ${c.aoVivo} ao vivo · ${c.feitos} feitas · ${pend.arquivos.length} arquivos de bots · lido ${fmtTime(pend.lidoEm)}`;
  $("pend-warn").innerHTML = pend.avisos.map((a) => `<li>${esc(a)}</li>`).join("");
  const itens = pend.itens.filter((i) => showDone || !i.feito);
  $("pend-groups").innerHTML = Object.keys(TIPO_NOME).map((t) => {
    const g = itens.filter((i) => i.tipo === t);
    if (!g.length) return "";
    return `<section class="pend-group"><h3>${TIPO_NOME[t]}<span class="n">${g.filter((i) => !i.feito).length}</span></h3>
      <ul style="list-style:none;margin:0;padding:0">${g.map(itemHtml).join("")}</ul></section>`;
  }).join("") || '<p class="muted">Nada pendente.</p>';
}
$("pend-all").onclick = () => {
  const logins = pend.itens.filter((i) => i.tipo === "login" && !i.feito && !i.aoVivo);
  if (logins.length) copiar(pedidoLogin(logins), `Pedido com ${logins.length} logins copiado: cole no chat do ${gerente()} (Ctrl+V, Enter).`);
};
$("pend-groups").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]"); if (!btn) return;
  const it = pend.itens.find((i) => i.id === btn.dataset.id); if (!it) return;
  const act = btn.dataset.act;
  if (act === "pedir") return copiar(pedidoLogin([it]), `Pedido copiado: cole no chat do ${gerente()} (Ctrl+V, Enter).`);
  if (act === "link") return copiar(it.url, "Link copiado.");
  if (act === "ver") { const bot = state && state.bots.find((b) => it.id === `ao-vivo-${b.id}`); if (bot) { togglePend(false); selected = bot.id; renderCard(); focusBot(bot.id); } return; }
  if (act === "ler") {
    const r = await fetch(`/api/relatorio?id=${encodeURIComponent(it.id)}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    return r.ok ? mostrarTexto(j.path + (j.cortado ? " (cortado em 300 KB)" : ""), j.texto) : ($("pend-msg").textContent = `Não abriu: ${j.error || r.status}`);
  }
  if (act === "feito" || act === "reabrir") {
    btn.disabled = true;
    const r = await fetch(`/api/pendencias/marcar?id=${encodeURIComponent(it.id)}&feito=${act === "feito" ? 1 : 0}`, { method: "POST", headers: { "X-Office": "1" } });
    const j = await r.json().catch(() => ({}));
    $("pend-msg").textContent = r.ok ? (act === "feito" ? `“${it.titulo}” marcado como feito.` : `“${it.titulo}” reaberto.`) : `Não gravou: ${j.error || r.status}`;
    await refresh({ withPend: true });
  }
});

// ---------- balões e nomes (HTML por cima do 3D) ----------
const overlay = $("overlay");
const tags = new Map();   // botId -> { name, balloon, ... }
let ceoTag = null;
function buildOverlay(bots) {
  for (const b of bots) {
    let t = tags.get(b.id);
    if (!t) {
      const name = document.createElement("div"); name.className = "name-pill"; name.hidden = true;
      const balloon = document.createElement("button"); balloon.type = "button"; balloon.className = "balloon"; balloon.hidden = true;
      balloon.addEventListener("click", () => onBalloon(b.id));
      overlay.append(name, balloon);
      t = { name, balloon, key: "", nkey: "" };
      tags.set(b.id, t);
    }
    const where = places.get(b.id), inf = waitInfo.get(b.id);
    // etiqueta do nome: bolinha do status, nome curto e o número de pendências abertas para você
    const label = shortName(b), nPend = inf?.items.length || 0;
    const nkey = `${b.view}|${label}|${nPend}|${b.claude}`;
    if (nkey !== t.nkey) {
      t.nkey = nkey;
      t.name.className = `name-pill${b.claude ? " cl" : ""}`;
      t.name.innerHTML = `<i class="dot ${b.view}"></i>${esc(label)}${nPend ? `<b title="pendências abertas para você">${nPend}</b>` : ""}`;
      t.w = 26 + label.length * 6.3 + (nPend ? 20 : 0);
    }
    let key = "", html = "";
    if (where === "incident") {
      const m = minutesSince(b.lastActivityAt || b.since);
      key = `inc:${m}`;
      html = `<span class="ic">${ICON.alerta}</span><span class="tx"><b>Sem resposta há ${m} min</b><small>${esc(short(b.name, 26))} · clique para ver</small></span>`;
    } else if (where === "waiting") {
      const it = inf?.items[0];
      const tipo = b.waitingFor ? (b.waitingFor === "approval" ? "aprovacao" : b.waitingFor === "browser" ? "login" : "pergunta") : it ? it.tipo : "pergunta";
      const text = b.claude ? "Terminou: esperando você responder" : it ? it.titulo : `Espera você (${WAITING_LABEL[b.waitingFor] || "resposta"})`;
      const extra = inf && inf.items.length > 1 ? ` · +${inf.items.length - 1}` : "";
      key = `w:${tipo}:${text}:${ago(inf?.desde)}:${extra}`;
      html = `<span class="ic">${ICON[tipo] || ICON.acao}</span><span class="tx"><b>${esc(short(text))}</b><small>${esc(shortName(b))} · ${esc(ago(inf?.desde))}${extra}</small></span>`;
    }
    if (key !== t.key) { t.key = key; t.balloon.innerHTML = html; t.balloon.className = `balloon${where === "incident" ? " incident" : ""}`; t.balloon.title = where === "waiting" ? (b.claude ? "Responda no Claude Code" : "Abrir em Pendências") : where === "incident" ? "Ver na sala de Incidentes" : ""; }
    t.where = where; t.view = b.view;
  }
  for (const [id, t] of tags) if (!bots.some((b) => b.id === id)) { t.name.remove(); t.balloon.remove(); tags.delete(id); }
  if (!ceoTag && people?.extra) {
    ceoTag = document.createElement("div"); ceoTag.className = "name-pill ceo"; ceoTag.textContent = [state?.brand?.ceoTitle || "CEO", state?.brand?.ceoName].filter(Boolean).join(" · "); overlay.append(ceoTag);
  }
  updateOverlayFlags();
}
function onBalloon(id) {
  const where = places.get(id);
  selected = id; renderCard();
  if (where === "incident") { goView("incidentes"); return; }
  const it = waitInfo.get(id)?.items[0];
  if (viewBots.find((b) => b.id === id)?.claude) { focusBot(id); return; }
  togglePend(true, it?.id);
}
function updateOverlayFlags() {
  for (const [id, t] of tags) {
    const b = viewBots.find((x) => x.id === id);
    t.dim = highlight && b && (b.view || "unknown") !== highlight;
  }
}
const v3 = new THREE.Vector3();
function roomOf(x, z) { for (const [k, r] of Object.entries(ROOMS)) { const [x0, z0, x1, z1] = r.rect; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return k; } return null; }
const PRIO = { working: 50, queued: 40, waiting: 30, stuck: 30, ready: 20 };
function positionOverlay() {
  const w = innerWidth, h = innerHeight;
  const cl = closeness();
  const placed = [];     // retângulos já ocupados por etiquetas (para não empilhar nomes)
  const wantName = [], balloons = [];
  for (const [id, t] of tags) {
    const p = people.get(id); if (!p) continue;
    p.headWorld(v3); v3.project(camera);
    const x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h;
    const onScreen = v3.z < 1 && x > -50 && x < w + 50 && y > -50 && y < h + 50;
    const showBalloon = onScreen && (t.where === "waiting" || t.where === "incident") && !p.walking;
    // só escreve no DOM o que mudou (evita recalcular estilo a cada quadro)
    if (t.balloon.hidden !== !showBalloon) t.balloon.hidden = !showBalloon;
    t.sx = x; t.sy = y;
    if (showBalloon) { balloons.push([id, t]); t.want = false; } else t.want = onScreen;
    if (t.want) wantName.push([id, t]);
    else if (!t.name.hidden) t.name.hidden = true;
  }
  // balões: de longe, só o ícone (a sala de espera cheia viraria um muro de texto). De perto o texto aparece, mas só
  // onde cabe sem cobrir outro balão; os demais ficam em ícone e abrem ao passar o mouse.
  const forcedB = (id) => id === hovered || id === selected;
  balloons.sort((a, b) => Number(forcedB(b[0])) - Number(forcedB(a[0])) || Number(b[1].where === "incident") - Number(a[1].where === "incident") || a[1].sx - b[1].sx);
  const full = [];
  for (const [id, t] of balloons) {
    const x = t.sx, y = t.sy;
    const far = cl < (t.where === "incident" ? (incidentCount > 1 ? 1.8 : 0) : waitCount > 3 ? 2.0 : 1.5);
    const hw = 128, r = [x - hw, y - 58, x + hw, y - 4];
    let compact = far && !forcedB(id);
    if (!compact && !forcedB(id) && full.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) compact = true;
    if (!compact) full.push(r);
    const tr = `translate(${x.toFixed(0)}px, ${(y - 6).toFixed(0)}px) translate(-50%, -100%)`;
    if (t.btr !== tr) { t.balloon.style.transform = tr; t.btr = tr; }
    const dim = !!t.dim;
    if (t.bdim !== dim) { t.balloon.classList.toggle("dim", dim); t.bdim = dim; }
    if (t.bcompact !== compact) { t.balloon.classList.toggle("compact", compact); t.bcompact = compact; }
    const top = forcedB(id); if (t.btop !== top) { t.balloon.style.zIndex = top ? "6" : ""; t.btop = top; }
    placed.push(compact ? [x - 16, y - 40, x + 16, y - 4] : r);
  }
  // nomes: os mais importantes primeiro; um nome que cairia em cima de outro fica escondido (aparece ao aproximar)
  const prio = ([id, t]) => (id === hovered || id === selected ? 1000 : 0) + (PRIO[t.view] || 10) + (t.dim ? -500 : 0);
  wantName.sort((a, b) => prio(b) - prio(a));
  for (const [id, t] of wantName) {
    const hw = (t.w || 80) / 2, r = [t.sx - hw, t.sy - 24, t.sx + hw, t.sy - 3];
    const forced = id === hovered || id === selected;
    const clash = !forced && placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    if (t.name.hidden !== clash) t.name.hidden = clash;
    if (clash) continue;
    placed.push(r);
    const tr = `translate(${t.sx.toFixed(0)}px, ${(t.sy - 4).toFixed(0)}px) translate(-50%, -100%)`;
    if (t.ntr !== tr) { t.name.style.transform = tr; t.ntr = tr; }
    const dim = !!t.dim; if (t.ndim !== dim) { t.name.classList.toggle("dim", dim); t.ndim = dim; }
  }
  if (ceoTag && people.extra) {
    people.extra.headWorld(v3); v3.project(camera);
    const tr = `translate(${((v3.x + 1) / 2 * w).toFixed(0)}px, ${((1 - v3.y) / 2 * h - 4).toFixed(0)}px) translate(-50%, -100%)`;
    if (ceoTag.tr !== tr) { ceoTag.style.transform = tr; ceoTag.tr = tr; }
  }
}

// ---------- clique e mouse ----------
const ray = new THREE.Raycaster(); const ptr = new THREE.Vector2(); let down = null;
const hitTargets = () => [...people.people.values()].map((p) => p.hit);
function pick(e) {
  ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const h = ray.intersectObjects(hitTargets(), false)[0];
  return h ? h.object.userData.botId : null;
}
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; fly = null; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  selected = pick(e); $("card-msg").textContent = ""; renderCard();
  if (selected) focusBot(selected);
});
canvas.addEventListener("pointermove", (e) => {
  if (!people) return;
  const id = pick(e);
  if (id !== hovered) { hovered = id; canvas.style.cursor = id ? "pointer" : "grab"; }
});
controls.addEventListener("change", () => { needsRender = true; });

// ---------- laço de desenho (limite de fps, pausa com a aba escondida) ----------
let last = performance.now(), lastFrame = 0, frames = 0, fpsT = 0, lastWander = 0;
function renderFrame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (fly) {
    fly.k = Math.min(1, fly.k + dt / 1.1);
    const e = fly.k < 0.5 ? 4 * fly.k ** 3 : 1 - (-2 * fly.k + 2) ** 3 / 2;
    controls.target.lerpVectors(fly.from.t, fly.to.t, e);
    camera.position.lerpVectors(fly.from.p, fly.to.p, e);
    if (fly.k >= 1) fly = null;
  }
  controls.update();
  const t0 = performance.now();
  if (now - lastWander > 1000) { lastWander = now; if (!document.hidden) people.wander(); }
  people.update(dt, 120);   // animação em todo quadro (custa 0,3 ms)
  const t1 = performance.now();
  // giroflex
  const inc = world.incident;
  const on = incidentCount > 0;
  inc.beacon.rotation.y += dt * (on ? 3.2 : 0);
  inc.spot.intensity = on ? 30 : 0;      // luz curta: não pinta as salas vizinhas
  inc.glow.intensity = on ? 3 + Math.sin(now / 180) * 2 : 0;
  inc.border.visible = on;
  if (on) inc.borderMat.opacity = 0.55 + Math.sin(now / 300) * 0.35;
  inc.dome.material.color.set(on ? "#F5A524" : "#7a5a20");
  renderer.render(scene, camera);
  const t2 = performance.now();
  positionOverlay();
  const t3 = performance.now();
  const pf = window.__office.perf || (window.__office.perf = { n: 0, people: 0, render: 0, overlay: 0 });
  pf.n++; pf.people += t1 - t0; pf.render += t2 - t1; pf.overlay += t3 - t2;
  frames++; fpsT += dt;
  if (fpsT >= 1) { window.__office.fps = Math.round(frames / fpsT); $("fps").textContent = `${window.__office.fps} fps`; frames = 0; fpsT = 0; }
}
// A cena custa cerca de 2 ms por quadro, então não há modo econômico escondido: desenha sempre no limite escolhido
// (antes caía para 15 quadros por segundo com a câmera parada, e parecia travado). Com a aba escondida, para.
function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  const cap = fpsCap || (state?.fps ?? 60);
  if (cap < 240) {
    // passo fixo com sobra acumulada: num monitor de 144 ou 160 Hz o limite de 60 dá 60 de verdade, sem engasgo
    const interval = 1000 / cap, elapsed = now - lastFrame;
    if (elapsed < interval - 1.5) return;
    lastFrame = elapsed > interval * 4 ? now : lastFrame + interval;
  } else lastFrame = now;
  renderFrame(now);
}

// ---------- início ----------
/** Nome da marca, do responsável e do bot gerente na página (config.json → "brand"). */
function applyBrand() {
  const b = state.brand || {};
  document.title = `Escritório ${b.name || ""}`.trim();
  $("brand-name").textContent = b.name || "";
  // botões das salas: os mesmos nomes da planta (config.json → "labels")
  const names = { ceo: b.ceoTitle || "CEO", ...(state.labels || {}) };
  for (const btn of $("rooms").querySelectorAll("button[data-view]")) { const n = names[btn.dataset.view]; if (n) btn.textContent = n; }
  $("pend-how").hidden = state.source !== "openbot" && state.source !== "api";   // o atalho de login só existe no OpenBot
}
const gerente = () => state?.brand?.managerName || "Gerente";
async function start() {
  resize();
  $("loading-text").textContent = "Carregando fontes…";
  await Promise.all([document.fonts.load("700 40px 'Space Grotesk'"), document.fonts.load("600 20px 'Plus Jakarta Sans'")]).catch(() => {});
  $("loading-text").textContent = "Carregando modelos 3D…";
  await loadAssets((k) => { $("loading-bar").style.width = `${Math.round(k * 100)}%`; });
  $("loading-text").textContent = "Lendo a equipe…";
  state = await fetchJSON("/api/state");
  pend = await fetchJSON("/api/pendencias").catch(() => null);
  lastOk = Date.now();
  builtSignature = signatureOf(state);
  sessionStorage.setItem("office.sig", builtSignature);
  world = buildWorld(state.departments, state.bots, state.rows, { brand: state.brand, labels: state.labels });
  scene.add(world.root);
  world.ceoSign.set(state.brand?.ceoName || "", state.brand?.ceoTitle || "CEO");
  applyBrand();
  people = new People(scene, world, state.departments, ENTRANCE);
  people.addExtra({ id: "ceo", hue: 222, leader: true }, world.ceoSeat);
  $("fps-cap").value = String(fpsCap || state.fps || 60);
  if (!fpsCap) fpsCap = 0;
  apply({ snap: true });
  renderPend();
  goView("geral", true);
  renderer.shadowMap.needsUpdate = true;
  $("loading").hidden = true;
  if (DEMO) setDemo(true);
  renderUpdated();
  schedule();
  requestAnimationFrame(loop);
  window.__office.ready = true;
  window.__office.debug = { scene, world, people, camera, renderer, THREE };
}
window.__office.go = (k) => goView(k, true);
// Conferência: cada bot está parado na sala que a regra manda? (usado no teste da aba escondida)
window.__office.check = () => {
  const want = { desk: ["departamentos", "diretoria", "claude"], queue: ["departamentos", "diretoria", "claude"], waiting: ["espera"], incident: ["incidentes"], free: ["lounge", "jogos", "copa"] };
  const bad = [];
  for (const b of viewBots) {
    const p = people.get(b.id); const pl = places.get(b.id); const room = roomOf(p.root.position.x, p.root.position.z);
    if (p.walking || !want[pl].includes(room)) bad.push({ bot: b.name, place: pl, room, walking: p.walking });
  }
  return { total: viewBots.length, ok: viewBots.length - bad.length, bad };
};
window.__office.look = (x, z, zoom = 3, az = 0) => { const t = new THREE.Vector3(x, 0.4, z); controls.target.copy(t); camera.position.copy(t).addScaledVector(VIEW_DIR.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), az), baseDist / zoom); fly = null; currentView = null; document.querySelectorAll("#rooms button").forEach((b) => b.setAttribute("aria-pressed", "false")); };
window.__office.lookBot = (name, zoom = 5) => { const b = viewBots.find((x) => x.name === name); const p = b && people.get(b.id); if (p) window.__office.look(p.root.position.x, p.root.position.z, zoom); return !!p; };
window.__office.screenOf = (id) => { const p = people?.get(id); if (!p) return null; p.headWorld(v3); v3.project(camera); return { x: Math.round((v3.x + 1) / 2 * innerWidth), y: Math.round((1 - v3.y) / 2 * innerHeight) }; };
window.__office.positions = () => Object.fromEntries([...people.people.values()].map((p) => [viewBots.find((b) => b.id === p.id)?.name, { x: +p.root.position.x.toFixed(2), z: +p.root.position.z.toFixed(2), room: roomOf(p.root.position.x, p.root.position.z), walking: p.walking, pose: p.pose, place: places.get(p.id) }]));
start().catch((e) => { $("loading-text").textContent = `Não carregou: ${e.message}`; console.error(e); });
