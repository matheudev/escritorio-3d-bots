// Every read of OpenBot's data lives here. The database schema is OpenBot's own and can change with an update: when a
// query fails, readAgents() throws a SourceChanged error and the page shows "fonte de dados mudou" instead of breaking.
//
// Database: %APPDATA%\OpenBot\openbot.db, ALWAYS read-only (readonly + fileMustExist, query_only). Nothing here writes,
// checkpoints, vacuums, copies or moves the file. From projection_agents only id, name, title, avatarHue, avatarSeed and
// threadId are read (json_extract), never the rest of agent_json.
"use strict";
const fs = require("fs");
const path = require("path");

class SourceChanged extends Error {}

const DB_PATH = process.env.OFFICE_DB || path.join(process.env.APPDATA || "", "OpenBot", "openbot.db");

function openDb() {
  const Database = require("better-sqlite3");
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  db.pragma("query_only = ON");
  return db;
}

const SQL = {
  agents: `SELECT agent_id,
                  json_extract(agent_json, '$.name') AS name,
                  json_extract(agent_json, '$.title') AS title,
                  json_extract(agent_json, '$.avatarHue') AS hue,
                  json_extract(agent_json, '$.avatarSeed') AS seed,
                  COALESCE(json_extract(agent_json, '$.threadId'), thread_id) AS thread_id
             FROM projection_agents`,
  runningTurn: `SELECT turn_id, started_at FROM projection_turns
                 WHERE thread_id = ? AND status = 'running' ORDER BY started_at DESC LIMIT 1`,
  lastCompletedTurn: `SELECT completed_at FROM projection_turns
                       WHERE thread_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC LIMIT 1`,
  // list_agents' turnStartedAt is the 'turn' usage event of the running turn (the turn row is a few ms later).
  turnUsageStart: `SELECT MIN(occurred_at) AS t FROM agent_usage_activity WHERE agent_id = ? AND turn_id = ?`,
  queued: `SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM projection_deliveries
            WHERE recipient_agent_id = ? AND status = 'queued'`,
  openWaits: `SELECT COUNT(*) AS n FROM agent_waits WHERE agent_id = ? AND woken_at IS NULL`,
  lastUsage: `SELECT MAX(occurred_at) AS t FROM agent_usage_activity WHERE agent_id = ?`,
  lastMessage: `SELECT MAX(created_at) AS t FROM projection_thread_messages WHERE thread_id = ?`,
  // Progress inside the running turn (streamed text, tool steps): what tells "still moving" from "stuck".
  lastTurnActivity: `SELECT MAX(created_at) AS t FROM projection_thread_activities WHERE thread_id = ? AND turn_id = ?`,
  // ...and the thread's own events since the turn began (streamed text flushed, tool steps): the freshest trace.
  lastThreadEvent: `SELECT MAX(occurred_at) AS t FROM orchestration_events
                     WHERE aggregate_type = 'thread' AND aggregate_id = ? AND occurred_at >= ?`,
  // A question/approval card the agent is waiting on: prompt.requested without its prompt.resolved, in the running turn.
  openPrompts: `SELECT r.created_at AS asked_at
                  FROM projection_thread_activities r
                 WHERE r.thread_id = ? AND r.turn_id = ? AND r.activity_type = 'prompt.requested'
                   AND NOT EXISTS (SELECT 1 FROM projection_thread_activities s
                                    WHERE s.thread_id = r.thread_id AND s.activity_type = 'prompt.resolved'
                                      AND json_extract(s.payload_json, '$.requestId') = json_extract(r.payload_json, '$.requestId'))`,
  promptKind: `SELECT item_type FROM projection_thread_messages
                WHERE thread_id = ? AND turn_id = ? AND (item_type LIKE '%prompt%' OR item_type LIKE '%approval%'
                      OR item_type LIKE '%confirm%' OR item_type LIKE '%browser%' OR item_type LIKE '%takeover%')
                ORDER BY created_at DESC LIMIT 1`,
};

const maxIso = (...v) => v.filter(Boolean).sort().pop() || null;

function waitingKind(itemType) {
  const t = String(itemType || "").toLowerCase();
  if (/browser|takeover/.test(t)) return "browser";
  if (/approval|confirm/.test(t)) return "approval";
  return "answer";
}

/** The agents as the page needs them, from the database. */
function readFromDb() {
  let db;
  try {
    db = openDb();
  } catch (e) {
    throw new SourceChanged(`não abriu o banco (${e.code || e.message})`);
  }
  try {
    const q = Object.fromEntries(Object.entries(SQL).map(([k, s]) => [k, db.prepare(s)]));
    return q.agents.all().map((a) => {
      const turn = q.runningTurn.get(a.thread_id);
      const queued = q.queued.get(a.agent_id);
      const waits = q.openWaits.get(a.agent_id).n;
      let turnStartedAt = null;
      let turnActivity = null;
      let waitingFor = null;
      let waitingSince = null;
      if (turn) {
        turnStartedAt = q.turnUsageStart.get(a.agent_id, turn.turn_id).t || turn.started_at;
        turnActivity = maxIso(q.lastTurnActivity.get(a.thread_id, turn.turn_id).t,
          q.lastThreadEvent.get(a.thread_id, turnStartedAt).t);
        const prompts = q.openPrompts.all(a.thread_id, turn.turn_id);
        if (prompts.length) {
          waitingFor = waitingKind((q.promptKind.get(a.thread_id, turn.turn_id) || {}).item_type);
          waitingSince = prompts.map((p) => p.asked_at).sort()[0];
        }
      }
      const completed = (q.lastCompletedTurn.get(a.thread_id) || {}).completed_at || null;
      const lastActivityAt = maxIso(
        q.lastUsage.get(a.agent_id).t, q.lastMessage.get(a.thread_id).t, completed, turnStartedAt, turnActivity,
      );
      const status = turn ? "working" : queued.n > 0 ? "queued" : "ready";
      return {
        id: a.agent_id, name: a.name, title: a.title, hue: a.hue, seed: a.seed,
        status, turnStartedAt, queuedMessages: queued.n, oldestQueuedAt: queued.oldest,
        waitingFor, waitingSince, openWaits: waits, lastActivityAt, lastTurnCompletedAt: completed,
      };
    });
  } catch (e) {
    if (e instanceof SourceChanged) throw e;
    throw new SourceChanged(`consulta falhou: ${e.message}`);
  } finally {
    db.close();
  }
}

/** Alternative source: OpenBot's local automation API (GET /v1/agents). It only answers for agents with "Local
 * scripts" on, which none has today: set "source": "api" in config.json only after that is switched on in OpenBot. */
async function readFromApi() {
  const dir = path.join(process.env.APPDATA || "", "OpenBot", "automation");
  let url, token;
  try {
    url = fs.readFileSync(path.join(dir, "url"), "utf8").trim();
    token = fs.readFileSync(path.join(dir, "token"), "utf8").trim();
  } catch {
    throw new SourceChanged("API local do OpenBot indisponível (pasta automation não existe)");
  }
  const res = await fetch(new URL("/v1/agents", url), { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new SourceChanged(`API local respondeu ${res.status}`);
  const body = await res.json();
  const list = Array.isArray(body) ? body : body.agents || [];
  return list.map((a) => ({
    id: a.id, name: a.name, title: a.title, hue: a.avatarHue ?? null, seed: a.avatarSeed ?? null,
    status: a.status, turnStartedAt: a.turnStartedAt || null, queuedMessages: a.queuedMessages || 0,
    oldestQueuedAt: null, waitingFor: a.waitingFor || null, waitingSince: null,
    openWaits: Array.isArray(a.openWaits) ? a.openWaits.length : a.openWaits || 0,
    lastActivityAt: a.lastActivityAt || null, lastTurnCompletedAt: null,
  }));
}

async function readAgents(kind) {
  return kind === "api" ? readFromApi() : readFromDb();
}

/** The agents of one sidebar section (team.json → "section"), from OpenBot's sidebar layout file, read-only. Returns
 * { ids: Set | null, error }: ids null means "section unknown", and the caller shows every agent. */
const LAYOUT_PATH = process.env.OFFICE_LAYOUT || path.join(process.env.APPDATA || "", "OpenBot", "openbot-sidebar-layout-v1.json");
function readSectionIds(sectionName) {
  try {
    const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, "utf8"));
    const section = (layout.sections || []).find((s) => s && s.name === sectionName);
    if (!section) return { ids: null, error: `seção "${sectionName}" não encontrada no OpenBot` };
    const ids = Object.entries(layout.agentAssignments || {}).filter(([, sid]) => sid === section.id).map(([id]) => id);
    return { ids: new Set(ids), error: null };
  } catch (e) {
    return { ids: null, error: `layout das seções ilegível (${e.code || e.message})` };
  }
}

module.exports = { readAgents, readSectionIds, SourceChanged, DB_PATH };
