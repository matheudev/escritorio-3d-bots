// Fonte "file": cada bot (ou um gancho da plataforma dele) grava o próprio estado em status/<id>.json, e o escritório só lê.
// Serve para qualquer plataforma de agentes. Com `dir` nulo (fonte "none"), todos os bots do team.json aparecem livres.
//
// Formato de status/<id>.json (o <id> é o "id" do bot no team.json):
//   { "status": "working" | "queued" | "ready",        obrigatório; outro valor conta como "ready"
//     "waitingFor": "answer" | "approval" | "browser",  opcional: o bot parou esperando a pessoa (vai para a sala de espera)
//     "since": "2026-01-31T12:00:00Z",                  opcional: desde quando está nesse estado
//     "lastActivityAt": "2026-01-31T12:03:00Z",         opcional: último sinal de vida; sem isso vale a hora do arquivo
//     "queuedMessages": 2,                              opcional
//     "title": "o que está fazendo agora" }             opcional
// Um bot "working" cujo último sinal de vida é mais velho que stuckMinutes (config.json) vai para a sala de Incidentes.
"use strict";
const fs = require("fs");
const path = require("path");

const iso = (v) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const hueOf = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };

function readStatusFiles(dir, roster, notes = []) {
  if (dir && !fs.existsSync(dir)) notes.push(`pasta de status não encontrada (${dir}): todos os bots aparecem livres`);
  return roster.map((b) => {
    let s = {}, updated = null;
    if (dir && /^[\w.-]+$/.test(b.id)) {
      const file = path.join(dir, `${b.id}.json`);
      try {
        const st = fs.statSync(file);
        if (st.size > 64 * 1024) throw new Error("arquivo grande demais");
        let raw = fs.readFileSync(file, "utf8"); if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
        const j = JSON.parse(raw); if (j && typeof j === "object") s = j;
        updated = st.mtime.toISOString();
      } catch (e) { if (e.code !== "ENOENT") notes.push(`status de ${b.name} ignorado: ${String(e.message).slice(0, 80)}`); }
    }
    const status = ["working", "queued", "ready"].includes(s.status) ? s.status : "ready";
    const waitingFor = ["answer", "approval", "browser"].includes(s.waitingFor) ? s.waitingFor : null;
    const since = iso(s.since) || updated;
    return {
      id: b.id, name: b.name, title: (typeof s.title === "string" && s.title.slice(0, 160)) || b.title || "", hue: b.hue ?? hueOf(b.id), seed: null,
      status, turnStartedAt: status === "working" ? since : null,
      queuedMessages: Number(s.queuedMessages) > 0 ? Math.floor(Number(s.queuedMessages)) : status === "queued" ? 1 : 0,
      oldestQueuedAt: status === "queued" ? since : null,
      waitingFor, waitingSince: waitingFor ? since : null, openWaits: waitingFor ? 1 : 0,
      lastActivityAt: iso(s.lastActivityAt) || updated, lastTurnCompletedAt: status === "ready" ? since : null,
    };
  });
}

module.exports = { readStatusFiles };
