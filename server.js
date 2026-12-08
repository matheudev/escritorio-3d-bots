// Escritório 3D de uma equipe de bots: servidor local (só 127.0.0.1). Lê o estado dos bots de uma fonte (config.json →
// "source": arquivos de status, OpenBot ou nenhuma), junta com o organograma (team.json) e serve a página (web/) e o
// Three.js da pasta node_modules. Guia para adaptar: CLAUDE.md.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn, execFile } = require("child_process");
const { readAgents, readSectionIds, SourceChanged } = require("./lib/source");
const { lerPendencias, marcar, lerRelatorio } = require("./lib/pendencias");
const { readClaude } = require("./lib/claude");
const { readStatusFiles } = require("./lib/status-files");

const ROOT = __dirname;
const config = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const PORT = Number(process.env.OFFICE_PORT || config.port || 4317);
const STUCK_MIN = Number(process.env.OFFICE_STUCK_MINUTES || config.stuckMinutes || 20);
const REFRESH_S = Number(process.env.OFFICE_REFRESH_SECONDS || config.refreshSeconds || 12);
// Fonte dos bots: "file" (status/<id>.json), "openbot" (banco do OpenBot, só leitura), "api" (API local do OpenBot)
// ou "none" (só o organograma do team.json, todos livres; use o botão Simular para ver movimento).
const SOURCE = (process.env.OFFICE_SOURCE || config.source || "none").replace(/^db$/, "openbot");
const OPENBOT = SOURCE === "openbot" || SOURCE === "api";
const BRAND = { name: "Minha Equipe", ceoName: "Você", ceoTitle: "CEO", managerName: "Gerente", ...(config.brand || {}) };
const FPS = Number(process.env.OFFICE_FPS || config.fps || 60);
const HOST = "127.0.0.1";

/** O organograma. Os caminhos de team.json podem ser relativos à pasta do projeto. */
const team = () => {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, "team.json"), "utf8"));
  t.sharedRoot = path.resolve(ROOT, t.sharedRoot || "equipe");
  t.equipeFile = t.equipeFile ? path.resolve(ROOT, t.equipeFile) : path.join(t.sharedRoot, "EQUIPE.md");
  t.bots = t.bots || []; t.departments = t.departments || []; t.rows = t.rows || [];
  return t;
};
const STATUS_DIR = path.resolve(ROOT, config.statusDir || "status");

/** A pasta de entregas: a primeira opção de team.json que existir (só pastas dentro de sharedRoot). */
function folderOf(t, org) {
  const options = [].concat(org && org.folder != null ? org.folder : [""]);
  for (const f of options) {
    const dir = path.resolve(t.sharedRoot, f || ".");
    if (!dir.startsWith(path.resolve(t.sharedRoot))) continue;
    if (fs.existsSync(dir)) return dir;
  }
  return path.resolve(t.sharedRoot);
}

/** Reserva: área, nível e chefe pelo nome, da tabela "Quem cuida de quê" do EQUIPE.md. */
function readEquipe(t) {
  const byName = new Map();
  let text;
  try { text = fs.readFileSync(t.equipeFile, "utf8"); } catch { return byName; }
  const deptOf = (area) => {
    const a = area.trim().toLowerCase();
    const d = t.departments.find((x) => x.name.toLowerCase() === a || (x.aliases || []).some((al) => al.toLowerCase() === a));
    return d ? d.id : null;
  };
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\|\s*([^|]+?)\s*\|\s*(\d)[^|]*\|\s*([^|]+?)\s*\|/.exec(line);
    if (m) rows.push({ name: m[1], level: Number(m[2]), dept: deptOf(m[3]), leader: Number(m[2]) <= 2 });
  }
  const director = rows.find((r) => r.level === 1);
  for (const r of rows) {
    if (!r.dept) continue;
    const boss = r.level === 1 ? "Sócios" : r.level === 2 ? (director ? director.name : "Gerente")
      : (rows.find((x) => x.dept === r.dept && x.level === 2) || {}).name || "—";
    byName.set(r.name, { dept: r.dept, level: r.level, reportsTo: boss, leader: r.leader, folder: [""], prop: "plain", from: "EQUIPE.md" });
  }
  return byName;
}

// O OpenBot está aberto? Com o app fechado, os turnos "em andamento" do banco são sobras de quando ele fechou:
// ninguém está trabalhando nem travado. Confere o processo a cada 20 s (null = não deu para saber).
let openbot = { at: 0, running: null };
function openbotRunning() {
  if (process.env.OFFICE_OPENBOT_RUNNING) return Promise.resolve(process.env.OFFICE_OPENBOT_RUNNING === "1");
  if (!OPENBOT || process.platform !== "win32") return Promise.resolve(null);
  if (Date.now() - openbot.at < 20_000) return Promise.resolve(openbot.running);
  return new Promise((resolve) => {
    execFile("tasklist", ["/FI", "IMAGENAME eq OpenBot.exe", "/NH", "/FO", "CSV"], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      openbot = { at: Date.now(), running: err ? null : /openbot.exe/i.test(String(stdout)) };
      resolve(openbot.running);
    });
  });
}

let cache = { at: 0, body: null };

async function state() {
  if (cache.body && Date.now() - cache.at < 2000) return cache.body;
  const t = team();
  const readAt = new Date().toISOString();
  let agents = [];
  let sourceError = null;
  const notes = [];
  try {
    if (OPENBOT) agents = await readAgents(SOURCE === "api" ? "api" : "db");
    else agents = readStatusFiles(SOURCE === "file" ? STATUS_DIR : null, t.bots, notes);
  } catch (e) {
    sourceError = e instanceof SourceChanged ? e.message : `erro inesperado: ${e.message}`;
  }
  // Com o OpenBot, a lista de bots vem dele: os agentes da seção (team.section). Sem seção legível, mostra todos e avisa.
  if (OPENBOT) {
    const section = readSectionIds(t.section);
    if (section.error) notes.push(`${section.error}: mostrando todos os agentes`);
    if (section.ids) agents = agents.filter((a) => section.ids.has(a.id));
  }
  // OpenBot fechado: o que o banco chama de "trabalhando" ou "na fila" é sobra; a equipe está de folga.
  const running = await openbotRunning();
  const offline = running === false && !sourceError;
  if (offline) agents = agents.map((a) => ({ ...a, status: "ready", waitingFor: null, waitingSince: null, turnStartedAt: null, off: true,
    lastTurnCompletedAt: a.lastTurnCompletedAt || a.lastActivityAt }));
  const lastOpenbot = agents.map((a) => a.lastActivityAt).filter(Boolean).sort().pop() || null;
  // Segunda fonte: o Claude Code deste PC (orquestrador + subagentes), em lib/claude.js.
  let claude = [];
  try { claude = readClaude(config.claude || {}); } catch (e) { notes.push(`Claude Code: ${e.message}`); }
  agents = agents.concat(claude);

  const orgById = new Map(t.bots.map((b, i) => [b.id, { ...b, order: i }]));
  const orgByName = new Map(t.bots.map((b, i) => [b.name, { ...b, order: i }]));
  const equipe = readEquipe(t);
  const now = Date.now();
  const bots = agents.map((a) => {
    const org = a.claude
      ? { dept: "claude", level: a.kind === "session" ? 1 : 3, reportsTo: a.kind === "session" ? `${BRAND.ceoTitle} · ${BRAND.ceoName}` : "Orquestrador", leader: a.kind === "session",
          prop: "code", folder: [""], order: 2000 + claude.indexOf(a), from: "Claude Code" }
      : orgById.get(a.id) || orgByName.get(a.name) || equipe.get(a.name) || null;   // por agentId; o nome só como reserva
    const idleMs = a.lastActivityAt ? now - Date.parse(a.lastActivityAt) : 0;
    const stuck = !a.claude && a.status === "working" && !a.waitingFor && idleMs > STUCK_MIN * 60_000;
    const view = a.waitingFor ? "waiting" : stuck ? "stuck" : a.status;   // working | queued | ready | waiting | stuck
    const since = a.waitingFor ? a.waitingSince || a.turnStartedAt
      : a.status === "working" ? a.turnStartedAt
      : a.status === "queued" ? a.oldestQueuedAt
      : a.lastTurnCompletedAt;
    return {
      id: a.id, name: a.name, title: a.title || "", hue: a.hue ?? 210, seed: a.seed ?? null,
      dept: org ? org.dept : "sem-area", level: org ? org.level : null, reportsTo: org ? org.reportsTo : "—",
      leader: org ? !!org.leader : false, prop: (org && org.prop) || "plain", orgFrom: org ? org.from || "team.json" : null,
      order: org && org.order != null ? org.order : 1000,
      folder: a.claude && config.claude && config.claude.folder ? path.resolve(config.claude.folder) : folderOf(t, org),
      claude: !!a.claude, kind: a.kind || "openbot", off: !!a.off,
      status: a.status, view, stuck, since: since || null, turnStartedAt: a.turnStartedAt, waitingFor: a.waitingFor,
      queuedMessages: a.queuedMessages, openWaits: a.openWaits, lastActivityAt: a.lastActivityAt,
    };
  }).sort((x, y) => x.order - y.order || x.name.localeCompare(y.name, "pt-BR"));
  const missing = t.bots.filter((b) => !bots.some((x) => x.id === b.id)).map((b) => b.name);
  if (OPENBOT && missing.length && !sourceError) notes.push(`no team.json mas não na seção: ${missing.join(", ")}`);
  const used = new Set(bots.map((b) => b.dept));
  const count = (v) => bots.filter((b) => b.view === v).length;
  const body = {
    readAt, source: SOURCE, sourceOk: !sourceError, sourceError, notes, stuckMinutes: STUCK_MIN, refreshSeconds: REFRESH_S, fps: FPS,
    openbotRunning: running, openbotLastActivityAt: lastOpenbot, waitingRoomMaxIdle: Number(config.waitingRoomMaxIdle ?? 6), ceoName: BRAND.ceoName, brand: BRAND, labels: config.labels || {},
    departments: t.departments.filter((d) => used.has(d.id) || (d.id !== "sem-area" && !d.gray)),
    rows: t.rows,
    summary: { working: count("working"), queued: count("queued"), ready: count("ready"), waiting: count("waiting"),
      stuck: count("stuck"), total: bots.length },
    bots,
  };
  cache = { at: Date.now(), body };
  return body;
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".woff2": "font/woff2" };

// Arquivos estáticos só destas pastas, sem sair delas. Os modelos (assets/build) vão com cache de 1 dia.
const STATIC = [
  ["/assets/", path.join(ROOT, "assets", "build")],
  ["/vendor/three/addons/", path.join(ROOT, "node_modules", "three", "examples", "jsm")],
  ["/vendor/three/", path.join(ROOT, "node_modules", "three", "build")],
  ["/", path.join(ROOT, "web")],
];

function serveStatic(urlPath, res) {
  for (const [prefix, dir] of STATIC) {
    if (!urlPath.startsWith(prefix)) continue;
    const rel = decodeURIComponent(urlPath.slice(prefix.length)) || "index.html";
    const file = path.resolve(dir, rel);
    if (!file.startsWith(dir + path.sep)) break;
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) break;
    if (prefix === "/vendor/three/addons/" && file.endsWith(".js")) {
      // Os addons importam "three" (nome nu); sem importmap (o CSP não deixa script inline), troca pelo caminho.
      const code = fs.readFileSync(file, "utf8").replace(/from\s+(['"])three\1/g, "from '/vendor/three/three.module.min.js'");
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-cache" });
      return res.end(code), true;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": prefix === "/assets/" || prefix.startsWith("/vendor/") ? "public, max-age=86400" : "no-cache" });
    fs.createReadStream(file).pipe(res);
    return true;
  }
  return false;
}

function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  // Só o próprio PC: recusa outro Host (protege contra DNS rebinding).
  const host = String(req.headers.host || "");
  if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) return send(res, 403, { error: "host" });
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; frame-ancestors 'none'");
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  try {
    if (req.method === "GET" && url.pathname === "/api/state") return send(res, 200, await state());
    // Abre no Explorer a pasta de entregas de um bot. A pasta vem do team.json pelo id, nunca da requisição. O
    // cabeçalho X-Office força um preflight CORS, que este servidor não responde: outro site não consegue chamar.
    if (req.method === "POST" && url.pathname === "/api/open-folder") {
      if (req.headers["x-office"] !== "1") return send(res, 403, { error: "header" });
      const id = url.searchParams.get("id") || "";
      const t = team();
      const current = await state();
      const bot = current.bots.find((b) => b.id === id);
      if (!bot) return send(res, 404, { error: "bot" });
      // pasta do team.json (ou a raiz); para o Claude Code, a pasta fixa do config.json. Nunca vem da requisição.
      const dir = bot.claude && config.claude && config.claude.folder ? path.resolve(config.claude.folder) : folderOf(t, t.bots.find((b) => b.id === id) || null);   // pasta do team.json (ou a raiz), nunca da requisição
      if (!fs.existsSync(dir)) return send(res, 404, { error: "pasta não existe", path: dir });
      const opener = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
      spawn(opener, [dir], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
      return send(res, 200, { ok: true, path: dir });
    }
    // Pendências para o usuário: arquivos pendencias\*.json (só leitura) + esperas ao vivo.
    if (req.method === "GET" && url.pathname === "/api/pendencias") {
      const current = await state();
      return send(res, 200, lerPendencias(team().sharedRoot, current.bots));
    }
    if (req.method === "GET" && url.pathname === "/api/relatorio") {
      const r = lerRelatorio(team().sharedRoot, url.searchParams.get("id") || "");
      return send(res, r.ok ? 200 : 404, r);
    }
    // Marcar/desmarcar como feito: grava só pendencias\_resolvidos.json (id + data). Mesmo cabeçalho do open-folder.
    if (req.method === "POST" && url.pathname === "/api/pendencias/marcar") {
      if (req.headers["x-office"] !== "1") return send(res, 403, { error: "header" });
      const r = marcar(team().sharedRoot, url.searchParams.get("id") || "", url.searchParams.get("feito") !== "0");
      return send(res, r.ok ? 200 : 404, r);
    }
    if (req.method === "GET" && serveStatic(url.pathname, res)) return;
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Escritório 3D em http://${HOST}:${PORT} (fonte: ${SOURCE}, travado após ${STUCK_MIN} min, ciclo ${REFRESH_S} s)`);
});
