// Segunda fonte de bots: as sessões do Claude Code deste PC (o orquestrador e os subagentes que ele dispara).
// Só leitura, e só metadados: data de gravação dos arquivos de sessão em ~/.claude/projects, o título da sessão, o tipo
// da última linha (para saber se o turno acabou) e a descrição curta de cada subagente (arquivo .meta.json).
// O texto das conversas nunca é lido nem mostrado.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const PROJECTS = process.env.OFFICE_CLAUDE_DIR || path.join(os.homedir(), ".claude", "projects");
const TAIL = 256 * 1024;

/** Última linha "assistant"/"user" e o título da sessão, lidos só do fim do arquivo. */
function tail(file, size) {
  const out = { title: null, kind: null, stop: null };
  const len = Math.min(size, TAIL);
  if (!len) return out;
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0 && (!out.kind || !out.title); i--) {
      const l = lines[i];
      if (l.length < 2 || l[0] !== "{") continue;
      // só as linhas pequenas de controle são interpretadas por inteiro; das grandes basta o começo
      if (!out.title && l.startsWith('{"type":"ai-title"')) { try { out.title = String(JSON.parse(l).aiTitle || "").slice(0, 60) || null; } catch { /* linha cortada */ } continue; }
      if (out.kind) continue;
      const type = /"type":"(assistant|user)"/.exec(l.slice(0, 4000)) || /"type":"(assistant|user)"/.exec(l.slice(-600));
      if (!type) continue;
      let j = null;
      try { j = JSON.parse(l); } catch { continue; }
      if (j.type !== "assistant" && j.type !== "user") continue;
      out.kind = j.type;
      out.stop = (j.message && j.message.stop_reason) || null;
      if (j.type === "user") { const c = j.message && j.message.content; out.stop = Array.isArray(c) && c.some((x) => x && x.type === "tool_result") ? "tool_result" : "prompt"; }
    }
  } catch { /* arquivo em uso ou sumiu: fica sem detalhe */ } finally { if (fd != null) try { fs.closeSync(fd); } catch { /* nada */ } }
  return out;
}

const MODEL_NAME = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" };
function modelLabel(m) {
  const s = String(m || "").toLowerCase();
  for (const k of Object.keys(MODEL_NAME)) if (s.includes(k)) return MODEL_NAME[k];
  return null;
}

/**
 * Os agentes do Claude Code, no mesmo formato de lib/source.js (mais `claude: true`, `kind` e `title`).
 * cfg: { enabled, projects: ["trecho do nome da pasta do projeto"], sessionHours, workingSeconds, waitingMinutes, subagentMinutes, maxSessions }
 */
function readClaude(cfg = {}) {
  // sem "projects" não mostra nada: o escritório só lê as sessões dos projetos que o config.json nomeia
  if (cfg.enabled === false || !cfg.projects || !cfg.projects.length) return [];
  const filters = cfg.projects.map((s) => String(s).toLowerCase());
  const sessionMs = (cfg.sessionHours ?? 10) * 3600_000;
  const workingMs = (cfg.workingSeconds ?? 90) * 1000;
  const midTurnMs = (cfg.midTurnMinutes ?? 40) * 60_000;      // ferramenta longa (suíte de testes) não grava nada por minutos
  const waitingMs = (cfg.waitingMinutes ?? 90) * 60_000;
  const subMs = (cfg.subagentMinutes ?? 8) * 60_000;
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  let dirs = [];
  try { dirs = fs.readdirSync(PROJECTS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  dirs = dirs.filter((d) => { const n = d.toLowerCase(); return !n.includes("openbot-agents") && filters.some((f) => n.includes(f)); });

  const sessions = [];
  for (const d of dirs) {
    const dir = path.join(PROJECTS, d);
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")); } catch { continue; }
    for (const f of files) {
      let st; try { st = fs.statSync(path.join(dir, f)); } catch { continue; }
      if (now - st.mtimeMs > sessionMs) continue;
      sessions.push({ id: f.slice(0, -6), dir, file: path.join(dir, f), mtime: st.mtimeMs, size: st.size });
    }
  }
  sessions.sort((a, b) => b.mtime - a.mtime);
  const out = [];
  sessions.slice(0, cfg.maxSessions ?? 2).forEach((s, si) => {
    // subagentes desta sessão
    const subs = [];
    const subDir = path.join(s.dir, s.id, "subagents");
    let names = [];
    try { names = fs.readdirSync(subDir).filter((f) => f.endsWith(".jsonl")); } catch { /* sessão sem subagentes */ }
    for (const f of names) {
      let st; try { st = fs.statSync(path.join(subDir, f)); } catch { continue; }
      if (now - st.mtimeMs > subMs) continue;
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(subDir, f.replace(/\.jsonl$/, ".meta.json")), "utf8")); } catch { /* sem meta */ }
      const working = !meta.finished && now - st.mtimeMs < Math.max(workingMs, 10 * 60_000);
      subs.push({
        id: `claude-sub:${f.slice(0, -6)}`, name: String(meta.description || "Subagente").slice(0, 42), claude: true, kind: "subagent",
        title: ["Subagente", modelLabel(meta.model), meta.agentType && meta.agentType !== "general-purpose" ? meta.agentType : null].filter(Boolean).join(" · "),
        hue: modelLabel(meta.model) === "Fable" ? 268 : modelLabel(meta.model) === "Sonnet" ? 200 : 18, seed: null,
        status: working ? "working" : "ready", turnStartedAt: working ? iso(st.birthtimeMs || st.mtimeMs) : null,
        queuedMessages: 0, oldestQueuedAt: null, waitingFor: null, waitingSince: null, openWaits: 0,
        lastActivityAt: iso(st.mtimeMs), lastTurnCompletedAt: working ? null : iso(st.mtimeMs), order: st.birthtimeMs || st.mtimeMs,
      });
    }
    subs.sort((a, b) => a.order - b.order);
    const anySubWorking = subs.some((x) => x.status === "working");
    const t = tail(s.file, s.size);
    const idle = now - s.mtime;
    const ended = t.kind === "assistant" && t.stop && t.stop !== "tool_use";   // o turno acabou: a vez é do usuário
    let status = "ready", waitingFor = null;
    if (idle < workingMs || anySubWorking) status = "working";
    else if (!ended && t.kind && idle < midTurnMs) status = "working";
    else if (ended && idle < waitingMs) { status = "working"; waitingFor = "answer"; }
    out.push({
      id: `claude:${s.id}`, name: si === 0 ? "Orquestrador" : `Orquestrador ${si + 1}`, claude: true, kind: "session",
      title: `Claude Code${t.title ? ` · ${t.title}` : ""}`, hue: 18, seed: null,
      status, turnStartedAt: status === "working" ? iso(s.mtime) : null, queuedMessages: 0, oldestQueuedAt: null,
      waitingFor, waitingSince: waitingFor ? iso(s.mtime) : null, openWaits: 0,
      lastActivityAt: iso(Math.max(s.mtime, ...subs.map((x) => Date.parse(x.lastActivityAt)))), lastTurnCompletedAt: ended ? iso(s.mtime) : null,
    });
    out.push(...subs.map(({ order, ...x }) => x));
  });
  return out;
}

module.exports = { readClaude };
