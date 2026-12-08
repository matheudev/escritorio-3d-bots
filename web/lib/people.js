// Os bots: personagens Kenney Mini Characters (CC0), um por bot, com a camisa na cor do bot (avatarHue),
// crachá na cor do departamento, colete grafite nos líderes. Andam pela grade de navegação, sentam, digitam,
// tomam café, jogam, conversam, esperam e se preocupam. Nunca teleportam, exceto no "snap" ao voltar à aba.
import * as THREE from "/vendor/three/three.module.min.js";
import { mergeGeometries } from "/vendor/three/addons/utils/BufferGeometryUtils.js";
import { instance, has, animationClips } from "./assets.js";

const VARIANTS = ["character-male-a", "character-female-a", "character-male-b", "character-female-b", "character-male-c",
  "character-female-c", "character-male-d", "character-female-d", "character-male-e", "character-female-e",
  "character-male-f", "character-female-f", "character-male-g"];
export const STATUS_COLOR = { working: "#22C55E", queued: "#F59E0B", ready: "#94A3B8", waiting: "#FACC15", stuck: "#EF4444" };
const WALK_SPEED = 0.78;               // unidades por segundo
const SEATED = new Set(["type", "wait", "sitTalk", "sitCoffee"]);
const SCALE = 1.18;                    // personagens um pouco maiores que os móveis: dá para ver quem é quem de longe
const hitGeo = new THREE.BoxGeometry(0.42, 0.95, 0.42);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------- recoloração da camisa ----------
// O colormap da Kenney é uma paleta de blocos 32x128 px (16 colunas x 4 linhas). Descobre quais blocos a camisa usa
// (triângulos do tronco e dos braços que não aparecem nas pernas nem na cabeça) e pinta só esses blocos com a cor do bot.
const shirtBlocksCache = new Map();
function blockOf(u, v) { return Math.min(15, Math.floor(u * 16)) + 16 * Math.min(3, Math.floor(v * 4)); }
function shirtBlocks(variant, body, head) {
  if (shirtBlocksCache.has(variant)) return shirtBlocksCache.get(variant);
  const torso = new Map(), other = new Set();
  const g = body.geometry, uv = g.getAttribute("uv"), si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight");
  const bones = body.skeleton.bones.map((b) => b.name);
  const idx = g.index ? g.index.array : [...Array(uv.count).keys()];
  for (let t = 0; t < idx.length; t += 3) {
    let u = 0, v = 0; const votes = {};
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k]; u += uv.getX(i) / 3; v += uv.getY(i) / 3;
      let best = 0, bw = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; best = si.getComponent(i, c); } }
      const n = bones[best] || ""; votes[n] = (votes[n] || 0) + 1;
    }
    const bone = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
    const blk = blockOf(u, v);
    if (bone === "torso" || bone.startsWith("arm")) torso.set(blk, (torso.get(blk) || 0) + 1); else other.add(blk);
  }
  if (head) { const hu = head.geometry.getAttribute("uv"); for (let i = 0; i < hu.count; i++) other.add(blockOf(hu.getX(i), hu.getY(i))); }
  let out = [...torso.keys()].filter((b) => !other.has(b));
  if (!out.length) { const top = [...torso.entries()].sort((a, b) => b[1] - a[1])[0]; if (top) out = [top[0]]; }
  shirtBlocksCache.set(variant, out);
  return out;
}
export const debugShirts = () => Object.fromEntries(shirtBlocksCache);
let baseImageData = null;
function shirtTexture(baseMap, blocks, hue) {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!baseImageData) { g.drawImage(baseMap.image, 0, 0, 512, 512); baseImageData = g.getImageData(0, 0, 512, 512); }
  const img = new ImageData(new Uint8ClampedArray(baseImageData.data), 512, 512);
  const rgb = (h, s, l) => { const k = (n) => (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0), f(8), f(4)]; };
  for (const b of blocks) {
    const bx = (b % 16) * 32, by = Math.floor(b / 16) * 128;
    // luminância média do bloco, para manter o degradê (sombra pintada) do original
    let sum = 0, n = 0;
    for (let y = by; y < by + 128; y += 4) for (let x = bx; x < bx + 32; x += 4) { const p = (y * 512 + x) * 4; sum += (img.data[p] * 0.299 + img.data[p + 1] * 0.587 + img.data[p + 2] * 0.114) / 255; n++; }
    const avg = sum / n || 0.5;
    for (let y = by; y < by + 128; y++) for (let x = bx; x < bx + 32; x++) {
      const p = (y * 512 + x) * 4;
      const l = (img.data[p] * 0.299 + img.data[p + 1] * 0.587 + img.data[p + 2] * 0.114) / 255;
      const [r, g2, b2] = rgb(hue / 360, 0.5, THREE.MathUtils.clamp(0.56 * (l / avg), 0.18, 0.86));
      img.data[p] = r * 255; img.data[p + 1] = g2 * 255; img.data[p + 2] = b2 * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.magFilter = baseMap.magFilter; t.minFilter = baseMap.minFilter;
  return t;
}

// ---------- sombra redonda + anel de status (um plano, uma textura por status) ----------
const floorGeo = new THREE.PlaneGeometry(0.46, 0.46);
const floorMats = new Map();
function floorMat(status, seated = false) {
  const key = `${status}|${seated}`;
  if (floorMats.has(key)) return floorMats.get(key);
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  if (!seated) { const r = g.createRadialGradient(64, 64, 4, 64, 64, 46); r.addColorStop(0, "rgba(30,20,10,0.55)"); r.addColorStop(1, "rgba(30,20,10,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
  g.strokeStyle = STATUS_COLOR[status] || STATUS_COLOR.ready; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 53, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
  floorMats.set(key, m); return m;
}
// crachá: cartão claro com a faixa na cor do departamento (textura por departamento)
const badgeGeo = new THREE.BoxGeometry(0.045, 0.06, 0.008);
const badgeMats = new Map();
function badgeMat(color) {
  if (badgeMats.has(color)) return badgeMats.get(color);
  const c = document.createElement("canvas"); c.width = 16; c.height = 32; const g = c.getContext("2d");
  g.fillStyle = "#F2EDE4"; g.fillRect(0, 0, 16, 32); g.fillStyle = color; g.fillRect(0, 0, 16, 9); g.fillStyle = "#9AA0A8"; g.fillRect(3, 14, 10, 2); g.fillRect(3, 19, 7, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }); badgeMats.set(color, m); return m;
}
const vestMat = new THREE.MeshStandardMaterial({ color: "#2B2F36", roughness: 0.7 });

// ---------- personagem ----------
class Person {
  constructor(bot, deptColor) {
    this.id = bot.id;
    this.variant = VARIANTS[hash(bot.id) % VARIANTS.length];
    if (!has(this.variant)) this.variant = VARIANTS.find(has);
    this.root = new THREE.Group(); this.root.name = `bot:${bot.id}`; this.root.userData.botId = bot.id;
    this.model = instance(this.variant);
    this.model.scale.multiplyScalar(SCALE);
    this.root.add(this.model);
    // caixa invisível para o clique
    this.hit = new THREE.Mesh(hitGeo, hitMat); this.hit.position.y = 0.47; this.hit.userData.botId = bot.id; this.root.add(this.hit);
    this.bones = {}; let body = null, head = null;
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh && /head/.test(o.name)) head = o; else if (o.isSkinnedMesh) body = o;
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; o.userData.botId = bot.id; }
    });
    // camisa na cor do bot
    if (body && body.material.map) {
      const tex = shirtTexture(body.material.map, shirtBlocks(this.variant, body, head), bot.hue ?? 210);
      const mat = body.material.clone(); mat.map = tex; body.material = mat;
      if (head) { head.material = mat; }
    }
    this.body = body;
    // crachá na cor do departamento (uma malha só) e colete grafite dos líderes, presos ao tronco
    this.leader = !!bot.leader;
    this._accessories(deptColor);
    // sombra redonda + anel de status no chão, num plano só
    this.ring = new THREE.Mesh(floorGeo, floorMat("ready")); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.013; this.ring.renderOrder = 1;
    this.root.add(this.ring);
    // café na mão direita (aparece de pé com café, na copa)
    this.cup = null;
    if (has("cup-coffee")) { this.cup = instance("cup-coffee"); this.cup.scale.setScalar(0.45); this.cup.visible = false; (this.bones["arm-right"] || this.model).add(this.cup); }
    // animação
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const c of animationClips()) this.actions[c.name] = this.mixer.clipAction(c);
    this.current = null; this.anim = null;
    // estado de movimento
    this.path = []; this.goal = null; this.pose = "idle"; this.seatY = 0;
    this.t = (hash(bot.id) % 1000) / 100;   // fase própria, para ninguém se mexer em sincronia
    this.mixAcc = 0;
  }
  _accessories(deptColor) {
    // mede o tronco (pose de repouso) para pôr crachá e colete na frente do peito
    const torso = this.bones.torso || this.model;
    const box = new THREE.Box3(); const v = new THREE.Vector3();
    const g = this.body?.geometry; const pos = g?.getAttribute("position"); const si = g?.getAttribute("skinIndex");
    const ti = this.body && this.bones.torso ? this.body.skeleton.bones.indexOf(this.bones.torso) : -1;
    if (pos && ti >= 0) { for (let i = 0; i < pos.count; i++) if (si.getX(i) === ti) box.expandByPoint(v.fromBufferAttribute(pos, i)); }
    let front = new THREE.Vector3(0, 0.08, 0.09), w = 0.16, h = 0.16;
    if (!box.isEmpty()) {
      // coordenadas do bind (malha) -> espaço do osso do tronco
      front = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + (box.max.y - box.min.y) * 0.55, box.max.z + 0.004).applyMatrix4(this.body.skeleton.boneInverses[ti]);
      // a malha e o osso não usam a mesma escala: converte a largura e a altura do tronco para a escala do osso
      const k = new THREE.Vector3().setFromMatrixScale(this.body.skeleton.boneInverses[ti]);
      w = (box.max.x - box.min.x) * k.x; h = (box.max.y - box.min.y) * k.y;
    }
    if (this.leader) {
      const parts = [-1, 1].map((s) => { const b = new THREE.BoxGeometry(w * 0.36, h * 0.95, 0.012); b.translate(s * w * 0.31, 0, 0); return b; });
      const vest = new THREE.Mesh(mergeGeometries(parts), vestMat);
      vest.position.copy(front); vest.position.z -= 0.002; torso.add(vest);
    }
    const badge = new THREE.Mesh(badgeGeo, badgeMat(deptColor));
    badge.position.copy(front); badge.position.y -= 0.004; badge.position.z += this.leader ? 0.012 : 0.004;
    torso.add(badge);
  }
  play(name, fade = 0.25) {
    const a = this.actions[name] || this.actions.idle; if (!a || this.current === a) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.current) this.current.fadeOut(fade);
    this.current = a; this.anim = name;
  }
  setStatus(status) { this.status = status; this._floor(); }
  _floor() { const seated = SEATED.has(this.pose) && !this.path.length; const m = floorMat(STATUS_COLOR[this.status] ? this.status : "ready", seated); if (this.ring.material !== m) this.ring.material = m; }
  /** Vai até `spot` andando (ou aparece lá direto se `snap`). */
  goTo(spot, nav, snap = false, spawn = null) {
    const same = this.goal && spot && Math.abs(this.goal.x - spot.x) < 1e-3 && Math.abs(this.goal.z - spot.z) < 1e-3;
    if (same && !snap) return;
    this.goal = spot;
    // quem chega depois de a página abrir (um subagente novo) entra pela porta da rua e anda até o lugar
    if (!this.placed && !snap && spawn) { this.root.position.set(spawn.x, 0, spawn.z); this.placed = true; }
    if (snap || !this.placed) { this.placed = true; this.path = []; this.arrive(true); return; }
    const p = this.root.position;
    const path = nav.path(p.x, p.z, spot.x, spot.z);
    this.path = path && path.length > 1 ? path.slice(1) : [[spot.x, spot.z]];
    this.pose = "walk"; this.seatY = 0; this.play("walk", 0.2);
    if (this.cup) this.cup.visible = false;
  }
  arrive(instant = false) {
    const s = this.goal; const p = this.root.position;
    p.set(s.x, 0, s.z); this.root.rotation.y = s.rot ?? 0;
    this.pose = s.pose || "idle"; this.seatY = s.seatY ?? 0;
    const map = { type: "sit", wait: "sit", sitTalk: "sit", sitCoffee: "sit", coffee: "holding-right", waitStand: "idle", worried: "idle", talk: "idle", play: "interact-right", idle: "idle" };
    this.play(map[this.pose] || "idle", instant ? 0 : 0.3);
    if (instant && this.current) { this.mixer.update(0.01); }
    if (this.cup) this.cup.visible = this.pose === "coffee";
    this.arrivedAt = this.t;
    this.nextGesture = this.t % 3 + 2;
  }
  get walking() { return this.path.length > 0; }
  update(dt, mixDt) {
    this.t += dt;
    const p = this.root.position;
    if (this.path.length) {
      let step = WALK_SPEED * dt;
      while (step > 0 && this.path.length) {
        const [tx, tz] = this.path[0]; const dx = tx - p.x, dz = tz - p.z; const d = Math.hypot(dx, dz);
        if (d <= step) { p.x = tx; p.z = tz; step -= d; this.path.shift(); }
        else { p.x += (dx / d) * step; p.z += (dz / d) * step; step = 0; const want = Math.atan2(dx, dz); this.root.rotation.y = lerpAngle(this.root.rotation.y, want, Math.min(1, dt * 10)); }
      }
      if (!this.path.length) this.arrive();
    }
    // altura do assento (sentado)
    const y = SEATED.has(this.pose) && !this.path.length ? this.seatY : 0;
    this.model.position.y += (y - this.model.position.y) * Math.min(1, dt * 8);
    this._floor();
    if (mixDt > 0) { this.mixer.update(mixDt); this.procedural(); }
  }
  /** Ajustes por cima da animação: digitar, olhar o relógio, gesto de conversa, mão na cabeça. */
  procedural() {
    const b = this.bones; const t = this.t; if (this.path.length) return;
    const armL = b["arm-left"], armR = b["arm-right"], head = b.head;
    switch (this.pose) {
      case "type":
        if (armL && armR) {
          armL.rotation.x = -1.2 + Math.sin(t * 17) * 0.07; armR.rotation.x = -1.2 + Math.sin(t * 15 + 1.3) * 0.07;
          armL.rotation.z = -0.32; armR.rotation.z = 0.32;
        }
        if (head) head.rotation.x = 0.12 + Math.sin(t * 0.7) * 0.03;
        break;
      case "wait": case "waitStand": {
        // a cada ~8 s, ergue o braço e olha o relógio
        const ph = t % 8; const k = ph < 1.6 ? Math.sin((ph / 1.6) * Math.PI) : 0;
        if (armL) { armL.rotation.x += -1.3 * k; armL.rotation.z += 0.5 * k; }
        if (head) { head.rotation.x = 0.35 * k; head.rotation.y = 0.35 * k + Math.sin(t * 0.4) * 0.15 * (1 - k); }
        break;
      }
      case "worried":
        if (armR) { armR.rotation.x = -2.5; armR.rotation.z = 0.45; }
        if (head) { head.rotation.x = 0.18; head.rotation.y = Math.sin(t * 1.7) * 0.25; }
        break;
      case "sitCoffee":
        if (armR) armR.rotation.x += -0.5 + Math.max(0, Math.sin(t * 0.5)) ** 8 * -0.9;
        if (head) head.rotation.y = Math.sin(t * 0.4) * 0.35;
        break;
      case "talk": case "sitTalk": {
        const g = Math.max(0, Math.sin(t * 1.3)) ** 3;
        if (armR) { armR.rotation.x += -0.9 * g; armR.rotation.z += -0.25 * g; }
        if (head) { head.rotation.x = Math.sin(t * 2.1) * 0.08; head.rotation.y = Math.sin(t * 0.5) * 0.3; }
        break;
      }
      case "coffee":
        if (armR) armR.rotation.x += -0.35 + Math.max(0, Math.sin(t * 0.6)) ** 8 * -0.8;
        if (head) head.rotation.y = Math.sin(t * 0.35) * 0.3;
        break;
      case "play":
        if (head) head.rotation.x = 0.15;
        break;
    }
  }
  /** Ponto sobre a cabeça, em coordenadas do mundo (para balões e nomes). */
  headWorld(v) { v.copy(this.root.position); v.y += (SEATED.has(this.pose) && !this.path.length ? 0.66 : 0.86) + this.model.position.y; return v; }
}
function lerpAngle(a, b, k) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; }

export class People {
  constructor(scene, world, depts, entrance = null) {
    this.scene = scene; this.world = world; this.depts = depts; this.entrance = entrance;
    this.people = new Map();
    this.leaving = new Set();   // quem saiu da lista: anda até a porta e some
    this.group = new THREE.Group(); scene.add(this.group);
    this.assign = new Map();    // botId -> chave do lugar atual (para manter o mesmo lugar entre leituras)
    this.hot = new Map();       // botId -> índice da mesa rotativa (sala do Claude Code)
    this.clock = 0;
  }
  ensure(bots, snap) {
    for (const b of bots) if (!this.people.has(b.id)) {
      const d = this.depts.find((q) => q.id === b.dept);
      const p = new Person(b, d?.sign || "#6B7280");
      this.people.set(b.id, p); this.group.add(p.root);
    }
    for (const [id, p] of this.people) if (!bots.some((b) => b.id === id)) {
      this.people.delete(id); this.assign.delete(id); this.hot.delete(id);
      if (snap || !this.entrance || !p.placed) { this.group.remove(p.root); continue; }
      p.where = "leaving"; p.goTo({ x: this.entrance.x, z: this.entrance.z, rot: 0, pose: "idle" }, this.world.nav); this.leaving.add(p);
    }
  }
  /** Um personagem que não é bot (o CEO na cadeira dele). */
  addExtra(fake, spot, color = "#C8A15A") {
    const p = new Person(fake, color); p.extra = true; p.setStatus("ready"); p.ring.visible = false;
    this.group.add(p.root); p.goTo(spot, this.world.nav, true); this.extra = p; return p;
  }
  /**
   * Decide o lugar de cada bot (regras no README) e manda andar até lá.
   * place: botId -> "desk" | "queue" | "waiting" | "incident" | "free"
   */
  sync(bots, place, { snap = false, waitOrder = [] } = {}) {
    this.ensure(bots, snap);
    const W = this.world, used = new Set();
    const key = (s) => `${s.zone || "st"}:${s.x.toFixed(2)},${s.z.toFixed(2)}`;
    const targets = new Map();
    // 1) lugares fixos (mesa e café ao lado da mesa)
    for (const b of bots) {
      const where = place.get(b.id);
      if (where !== "desk" && where !== "queue") { this.hot.delete(b.id); continue; }
      const st = W.stations.get(b.id) || this.claudeStation(b, bots);
      if (st) targets.set(b.id, where === "desk" ? st.sit : st.queue);
      else if (b.dept === "claude") { const free = W.spots.claudeStand.find((s) => ![...targets.values()].includes(s)); if (free) targets.set(b.id, free); }
    }
    // 2) sala de espera: quem espera há mais tempo senta na frente; quem sobra fica de pé no meio
    const seats = [...W.spots.waiting].sort((a, b) => a.order - b.order);
    const waiters = waitOrder.filter((id) => place.get(id) === "waiting");
    waiters.forEach((id, i) => targets.set(id, i < seats.length ? seats[i] : W.spots.waitingStand[(i - seats.length) % W.spots.waitingStand.length]));
    // 3) incidentes
    bots.filter((b) => place.get(b.id) === "incident").forEach((b, i) => targets.set(b.id, W.spots.incident[i % W.spots.incident.length]));
    // 4) livres (ou sem mesa): copa, jogos e lounge, em duplas para conversarem; mantém o lugar anterior se ainda vale
    for (const t of targets.values()) used.add(key(t));
    const leisure = this.leisureSpots();
    const free = bots.filter((b) => !targets.has(b.id)).sort((a, b) => hash(a.id) - hash(b.id));
    for (const b of free) {
      const prev = this.assign.get(b.id);
      const keep = prev && leisure.find((s) => key(s) === prev && !used.has(prev));
      const s = keep || leisure.find((q) => !used.has(key(q))) || leisure[hash(b.id) % leisure.length];
      used.add(key(s)); targets.set(b.id, s);
    }
    for (const b of bots) {
      const p = this.people.get(b.id), s = targets.get(b.id);
      this.assign.set(b.id, key(s));
      p.setStatus(b.view || b.status);
      p.where = place.get(b.id);
      p.goTo(s, W.nav, snap, this.entrance);
    }
    // telas: acesas só nas mesas com alguém trabalhando
    const lit = new Set(bots.filter((b) => place.get(b.id) === "desk").map((b) => (W.stations.get(b.id) || this.claudeStation(b, bots, false))?.screen).filter(Boolean));
    for (const st of [...W.stations.values(), ...W.hotDesks, ...W.claudeDesks]) st.screen.visible = lit.has(st.screen);
  }
  /** Mesa de um bot do Claude Code: o orquestrador na mesa grande, os subagentes nas mesas rotativas (a mesma até sair). */
  claudeStation(b, bots, take = true) {
    if (b.dept !== "claude") return null;
    const W = this.world;
    if (b.kind === "session") { const i = bots.filter((x) => x.kind === "session").indexOf(b); return W.claudeDesks[i] || this.hotOf(b.id, take); }
    return this.hotOf(b.id, take);
  }
  hotOf(id, take) {
    const W = this.world;
    if (this.hot.has(id)) return W.hotDesks[this.hot.get(id)];
    if (!take) return null;
    const taken = new Set(this.hot.values());
    for (let i = 0; i < W.hotDesks.length; i++) if (!taken.has(i)) { this.hot.set(id, i); return W.hotDesks[i]; }
    return null;
  }
  /** Ordem de ocupação do lazer: alterna as salas e enche os grupos em pares, para sempre haver conversa. */
  leisureSpots() {
    if (this._leisure) return this._leisure;
    const S = this.world.spots;
    const byGroup = (arr) => { const m = new Map(); for (const s of arr) (m.get(s.group) || m.set(s.group, []).get(s.group)).push(s); return [...m.values()]; };
    const groups = [byGroup(S.copa), byGroup(S.jogos), byGroup(S.lounge)];
    const out = []; let i = 0;
    while (groups.some((g) => g.length)) {
      const g = groups[i % 3]; i++;
      if (!g.length) continue;
      const grp = g.shift();
      out.push(...grp.slice(0, 2)); if (grp.length > 2) g.push(grp.slice(2));
    }
    this._leisure = out;
    return out;
  }
  /** De tempos em tempos, um bot livre troca de lugar (do café para a sinuca, do sofá para o café...). Só visual. */
  wander() {
    const key = (s) => `${s.zone || "st"}:${s.x.toFixed(2)},${s.z.toFixed(2)}`;
    const leisure = this.leisureSpots();
    for (const [id, p] of this.people) {
      if (p.where !== "free" || p.walking) { p.wanderAt = null; continue; }
      if (p.wanderAt == null) { p.wanderAt = this.clock + 30 + Math.random() * 90; continue; }
      if (this.clock < p.wanderAt) continue;
      p.wanderAt = this.clock + 45 + Math.random() * 100;
      const used = new Set(this.assign.values());
      const options = leisure.filter((s) => !used.has(key(s)) && s.zone !== p.goal?.zone);
      if (!options.length) continue;
      // prefere um lugar onde já há alguém do mesmo grupo (para conversar ou jogar em dupla)
      const withMate = options.filter((s) => leisure.some((q) => q !== s && q.group === s.group && q.zone === s.zone && used.has(key(q))));
      const pool = withMate.length ? withMate : options;
      const s = pool[Math.floor(Math.random() * pool.length)];
      this.assign.set(id, key(s)); p.goTo(s, this.world.nav);
    }
  }
  update(dt, mixHz) {
    this.clock += dt;
    // mixers a 15 fps na vista geral, mais perto quando a câmera aproxima
    const all = this.extra ? [...this.people.values(), ...this.leaving, this.extra] : [...this.people.values(), ...this.leaving];
    for (const p of all) {
      p.mixAcc += dt; let mixDt = 0;
      if (p.walking || p.mixAcc >= 1 / mixHz) { mixDt = p.mixAcc; p.mixAcc = 0; }
      p.update(dt, mixDt);
    }
    for (const p of this.leaving) if (!p.walking) { this.group.remove(p.root); this.leaving.delete(p); }
  }
  get(id) { return this.people.get(id); }
  anyWalking() { for (const p of this.people.values()) if (p.path.length) return true; return this.leaving.size > 0; }
}
