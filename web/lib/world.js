// O prédio (v3): uma sede vista de frente, como uma casa de bonecas aberta. Paredes altas no fundo (norte) e nos
// lados, divisórias de vidro por dentro e a frente (sul) aberta, para a câmera ver tudo sem nada torto.
// Unidade = 1 "módulo Kenney" (~2,3 m). Norte = -z (fundo da tela). Faixas: norte (lounge, CEO, diretoria, Claude Code),
// meio (jogos, sala de espera, incidentes, café), corredor e sul (departamentos em planta aberta).
// Tudo que não se mexe é fundido em poucas malhas.
import * as THREE from "/vendor/three/three.module.min.js";
import { mergeGeometries } from "/vendor/three/addons/utils/BufferGeometryUtils.js";
import { instance, instanceFit, has } from "./assets.js";
import { NavGrid } from "./nav.js";

export const BOUNDS = { x0: -10, x1: 10, z0: -8.1, z1: 7.0 };
const ZN = -3.8, ZM = 0.7, ZD = 1.7;   // fim da faixa norte, fim da faixa do meio, início dos departamentos
const XW = -3.3, XE = 3.3;             // coluna central (CEO em cima, sala de espera embaixo)
export const WALL = { north: 1.7, head: 1.12, sill: 0.32, side: 1.2, glass: 0.85 };
export const ROOMS = {
  lounge: { name: "Lounge", rect: [-10, -8.1, XW, ZN] },
  jogos: { name: "Sala de jogos", rect: [-10, ZN, XW, ZM] },
  ceo: { name: "CEO", rect: [XW, -8.1, XE, ZN] },
  espera: { name: "Sala de espera", rect: [XW, ZN, XE, ZM] },
  diretoria: { name: "Diretoria", rect: [XE, -8.1, 6.4, ZN] },
  claude: { name: "Claude Code", rect: [6.4, -8.1, 10, ZN] },
  hall: { name: "Corredor da diretoria", rect: [XE, ZN, 4.2, ZM] },
  incidentes: { name: "Incidentes", rect: [4.2, ZN, 6.4, ZM] },
  copa: { name: "Copa & Café", rect: [6.4, ZN, 10, ZM] },
  corredor: { name: "Corredor", rect: [-10, ZM, 10, ZD] },
  departamentos: { name: "Departamentos", rect: [-10, ZD, 10, 7.0] },
};
export const ENTRANCE = { x: 10.9, z: 1.2 };   // porta da rua (parede leste, no corredor): por onde chega quem é novo

// ---------- paleta ----------
export const PAL = {
  oak: "#D2B48C", concrete: "#C9C6C0", offwhite: "#F1ECE4", offwhite2: "#F4EFE7", walnut: "#6B4A33",
  graphite: "#2B2F36", glass: "#BFE3F7", brass: "#D4AF62", plant1: "#4F7A4A", plant2: "#7FAE6E",
  waitRug: "#D6E4F7", waitChair: "#3b8bfa", incFloor: "#3A3236", amber: "#F5A524", alert: "#E5484D",
  felt: "#2F6F54", neon: "#8B7CF6", leather: "#8C6A3F", moss: "#6B7F4E", caramel: "#B07A45", claude: "#D97757",
};
// Cores base dos materiais Kenney (pastéis) trocadas por neutros quentes.
const BASE = {
  wood: "#D9C2A0", woodDark: "#B48F68", metal: "#CDD1D6", metalMedium: "#8C929B", metalDark: "#2B2F36",
  metalLight: "#F2EDE4", carpet: "#8E959F", carpetDarker: "#6F7680", carpetBlue: "#3b8bfa", carpetWhite: "#F2EDE4",
  plant: "#5E8F57", leafsGreen: "#5B8C51", grass: "#7FAE6E", woodBark: "#7A5A40", glass: "#BFE3F7", lamp: "#FFE9B8",
  colorRed: "#E26D6D", colorYellow: "#F2C84B", colorPurple: "#A08BE0",
};

// ---------- materiais e texturas ----------
const matCache = new Map();
export function std(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o }));
  return matCache.get(key);
}
function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const woodTex = (base, seed = 1) => canvasTex(512, 512, (g, w, h) => {
  const r = rnd(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
  const plank = 64;
  for (let y = 0; y < h; y += plank) {
    let x = -Math.floor(r() * 200);
    while (x < w) {
      const len = 180 + r() * 220, d = (r() - 0.5) * 18;
      g.fillStyle = `rgba(${d > 0 ? 255 : 60},${d > 0 ? 235 : 40},${d > 0 ? 210 : 20},${Math.abs(d) / 160})`;
      g.fillRect(x, y, len, plank);
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(80,50,25,${0.03 + r() * 0.04})`; g.fillRect(x, y + r() * plank, len, 1 + r() * 2); }
      g.fillStyle = "rgba(60,40,20,0.22)"; g.fillRect(x, y, 2, plank);
      x += len;
    }
    g.fillStyle = "rgba(60,40,20,0.25)"; g.fillRect(0, y, w, 2);
  }
}, { repeat: [1, 1] });
const noiseTex = (base, amt = 0.06, seed = 3, size = 256) => canvasTex(size, size, (g, w, h) => {
  const r = rnd(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h * 0.08; i++) { const v = r() > 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${r() * amt})`; g.fillRect(r() * w, r() * h, 2, 2); }
}, { repeat: [1, 1] });
const tileTex = (base) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
}, { repeat: [1, 1] });
const hazardTex = () => canvasTex(256, 32, (g, w, h) => {
  g.fillStyle = "#1e1a1c"; g.fillRect(0, 0, w, h); g.fillStyle = PAL.amber;
  for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.closePath(); g.fill(); }
}, { repeat: [1, 1] });

function floorMat(tex, sx, sz, rough = 0.6, extra = {}) {
  const t = tex.clone(); t.needsUpdate = true; t.repeat.set(sx, sz);
  return new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: 0, ...extra });
}

// ---------- texto em canvas (fontes da marca) ----------
export const FONT_TITLE = "'Space Grotesk', system-ui, sans-serif";
export const FONT_TEXT = "'Plus Jakarta Sans', system-ui, sans-serif";
function fitText(g, text, max, weight, size, family) {
  let s = size; g.font = `${weight} ${s}px ${family}`;
  while (g.measureText(text).width > max && s > 10) { s -= 2; g.font = `${weight} ${s}px ${family}`; }
  return s;
}
function signTexture(title, sub, stripe) {
  return canvasTex(1024, 320, (g, w, h) => {
    g.fillStyle = PAL.graphite; g.fillRect(0, 0, w, h);
    g.fillStyle = stripe; g.fillRect(0, 0, w, 34);
    g.fillStyle = "#ffffff"; fitText(g, title, w - 80, 700, 92, FONT_TITLE); g.textBaseline = "middle"; g.fillText(title, 40, 150);
    if (sub) { g.fillStyle = "#AEB4BD"; fitText(g, sub, w - 80, 600, 52, FONT_TEXT); g.fillText(sub, 40, 248); }
  });
}
function floorText(text, w = 2048, h = 256, color = "rgba(242,237,228,0.62)") {
  return canvasTex(w, h, (g) => {
    g.fillStyle = color; const s = fitText(g, text.toUpperCase(), w - 40, 700, 170, FONT_TITLE);
    g.textBaseline = "middle"; g.textAlign = "center"; g.font = `700 ${s}px ${FONT_TITLE}`; g.fillText(text.toUpperCase(), w / 2, h / 2 + 8);
  });
}

// ---------- telas por cargo (emissivas, desenhadas uma vez) ----------
const screenCache = new Map();
export function screenTexture(kind) {
  if (screenCache.has(kind)) return screenCache.get(kind);
  const t = canvasTex(256, 160, (g, w, h) => {
    const r = rnd(kind.length * 97);
    g.fillStyle = "#0c1626"; g.fillRect(0, 0, w, h);
    const bar = (x, y, ww, c) => { g.fillStyle = c; g.fillRect(x, y, ww, 7); };
    if (kind === "code" || kind === "layout") {
      const cols = ["#7ee787", "#79c0ff", "#d2a8ff", "#ffa657", "#e6edf3"];
      for (let i = 0; i < 12; i++) { let x = 10 + (i % 4) * 12; for (let j = 0; j < 3; j++) { const l = 14 + r() * 60; bar(x, 10 + i * 12, l, cols[(i + j) % 5]); x += l + 6; } }
      if (kind === "layout") { g.strokeStyle = "#9CC8FF"; g.lineWidth = 3; g.strokeRect(140, 14, 100, 130); g.fillStyle = "#3b8bfa"; g.fillRect(150, 24, 80, 30); }
    } else if (kind === "chart" || kind === "ads") {
      for (let i = 0; i < 7; i++) { const v = 20 + i * 15 + r() * 20; g.fillStyle = i === 6 ? "#22C55E" : "#4b8f6a"; g.fillRect(16 + i * 33, h - 14 - v, 22, v); }
      g.strokeStyle = kind === "ads" ? "#F59E0B" : "#9CC8FF"; g.lineWidth = 4; g.beginPath();
      for (let i = 0; i < 7; i++) { const y = 120 - i * 15 - r() * 10; i ? g.lineTo(27 + i * 33, y) : g.moveTo(27, y); } g.stroke();
    } else if (kind === "timeline") {
      for (let k = 0; k < 4; k++) { let x = 10; while (x < w - 10) { const l = 20 + r() * 50; g.fillStyle = ["#8B7CF6", "#3b8bfa", "#22C55E", "#F59E0B"][k]; g.fillRect(x, 70 + k * 20, l - 4, 14); x += l; } }
      g.fillStyle = "#1f2a3d"; g.fillRect(10, 10, w - 20, 52); g.fillStyle = "#e5484d"; g.fillRect(120, 6, 2, 150);
    } else if (kind === "lock") {
      g.strokeStyle = "#22C55E"; g.lineWidth = 10; g.beginPath(); g.arc(128, 66, 26, Math.PI, 0); g.stroke();
      g.fillStyle = "#22C55E"; g.fillRect(92, 66, 72, 56); g.fillStyle = "#0c1626"; g.fillRect(124, 84, 8, 20);
    } else if (kind === "kanban" || kind === "checklist" || kind === "tickets") {
      for (let c = 0; c < 3; c++) { g.fillStyle = "#18243a"; g.fillRect(10 + c * 82, 10, 74, 140); for (let i = 0; i < 4 - c; i++) { g.fillStyle = ["#FACC15", "#9CC8FF", "#22C55E"][c]; g.fillRect(16 + c * 82, 20 + i * 30, 62, 22); } }
    } else if (kind === "sheet" || kind === "doc") {
      g.fillStyle = "#e9eef5"; g.fillRect(20, 10, w - 40, h - 20); g.fillStyle = "#93a1b5";
      for (let i = 0; i < 10; i++) g.fillRect(32, 22 + i * 12, kind === "sheet" ? w - 64 : 60 + r() * 120, kind === "sheet" ? 1 : 6);
      if (kind === "sheet") for (let i = 0; i < 5; i++) g.fillRect(32 + i * 40, 22, 1, 110);
    } else {
      for (let i = 0; i < 9; i++) bar(16, 14 + i * 15, 40 + r() * 170, ["#9CC8FF", "#e6edf3", "#7ee787"][i % 3]);
    }
  }, { srgb: true });
  screenCache.set(kind, t);
  return t;
}

// ---------- helpers de posicionamento ----------
function rotLocal(x, z, rot, lx, lz) { return [x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot)]; }
const FACE = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };   // para onde a frente do modelo (ou o bot) olha

export function buildWorld(depts, bots, rows = [], opts = {}) {
  // textos da planta: nomes das salas e da marca (config.json → "brand" e "labels")
  const brand = { name: "Minha Equipe", ceoTitle: "CEO", ...(opts.brand || {}) };
  const L = { lounge: "Lounge", diretoria: "Diretoria", claude: "Claude Code · Orquestração", espera: "Sala de espera",
    waitSign: `Aguardando · ${brand.ceoTitle}`, incidentes: "Incidentes", copa: "Copa & Café", jogos: "Sala de jogos",
    corredor: brand.name, totem: brand.name, claudeWaiting: `esperando · ${brand.ceoTitle}`, ...(opts.labels || {}) };
  const order = rows.flat();
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 999 : i; };
  depts = [...depts].sort((a, b) => rank(a.id) - rank(b.id));
  const root = new THREE.Group();
  const stat = new THREE.Group();         // estático: vira poucas malhas fundidas
  const dyn = new THREE.Group();          // telas, giroflex, painéis que mudam
  root.add(stat, dyn);
  const B = BOUNDS;
  const nav = new NavGrid(B.x0 - 1.4, B.z0 - 0.6, B.x1 + 1.4, B.z1 + 0.6, 0.15);
  const spots = { waiting: [], waitingStand: [], incident: [], copa: [], jogos: [], lounge: [], claudeStand: [] };
  const stations = new Map();             // botId -> estação fixa (departamentos e diretoria)
  const hotDesks = [];                    // mesas rotativas da sala do Claude Code (subagentes)
  const claudeDesks = [];                 // mesas do(s) orquestrador(es)

  // ---------- materiais Kenney recoloridos ----------
  const recolor = new Map();
  const mapMat = (m, over) => {
    const want = (over && over[m.name]) || BASE[m.name];
    if (!want || m.map) return m;
    const key = `${m.uuid}|${want}`;
    if (!recolor.has(key)) { const c = m.clone(); c.color.set(want); c.roughness = Math.max(0.55, c.roughness ?? 0.8); c.metalness = 0; recolor.set(key, c); }
    return recolor.get(key);
  };
  function place(name, x, z, rot = 0, { over = null, scale = 1, fit = 0, y = 0, block = true, pad = 0.06, parent = stat } = {}) {
    if (!has(name)) return null;
    const o = fit ? instanceFit(name, fit) : instance(name);
    if (scale !== 1) o.scale.multiplyScalar(scale);
    o.position.set(x, y, z); o.rotation.y = rot;
    o.traverse((m) => { if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((mm) => mapMat(mm, over)) : mapMat(m.material, over); });
    parent.add(o);
    if (block) { o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); nav.block(b.min.x, b.min.z, b.max.x, b.max.z, pad); }
    return o;
  }
  const box = (w, h, d, mat, x, y, z, parent = stat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const plane = (w, d, mat, x, y, z, parent = stat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };
  const rectFloor = ([x0, z0, x1, z1], mat, y = 0.002) => plane(x1 - x0, z1 - z0, mat, (x0 + x1) / 2, y, (z0 + z1) / 2);
  const inset = ([x0, z0, x1, z1], m) => [x0 + m, z0 + m, x1 - m, z1 - m];
  /** Nome pintado no piso, legível de frente (a câmera olha do sul). */
  function floorLabel(text, cx, z, w, h = 0.34, color = "rgba(43,47,54,0.42)") {
    const cw = Math.min(2048, Math.round(200 * w / h)), ch = Math.round(cw * h / w);
    const tex = canvasTex(cw, ch, (g) => {
      const t = text.toUpperCase(); g.fillStyle = color; g.textBaseline = "middle"; g.textAlign = "center";
      const s = fitText(g, t, cw - 16, 700, Math.round(ch * 0.74), FONT_TITLE); g.font = `700 ${s}px ${FONT_TITLE}`; g.fillText(t, cw / 2, ch / 2 + s * 0.05);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(cx, 0.014, z); m.renderOrder = 1; stat.add(m); return m;
  }

  // ---------- terreno ----------
  const W = B.x1 - B.x0, D = B.z1 - B.z0, CZ = (B.z0 + B.z1) / 2;
  plane(90, 70, floorMat(noiseTex("#9DBF7C", 0.07, 43), 22, 17, 1), 0, -0.03, CZ);                 // gramado
  plane(W + 1.6, D + 1.6, std("#DAD5CB", { roughness: 0.7 }), 0, -0.012, CZ);                        // calçada em volta
  plane(3.2, 1.3, std("#DAD5CB", { roughness: 0.7 }), B.x1 + 2.2, -0.012, 1.2);                      // caminho da porta
  // ---------- pisos ----------
  rectFloor([B.x0, B.z0, B.x1, B.z1], floorMat(woodTex(PAL.oak, 7), W / 2.4, D / 2.4, 0.6));
  rectFloor(ROOMS.corredor.rect, floorMat(noiseTex(PAL.concrete, 0.05, 11, 256), W / 2, 1, 0.4), 0.004);
  rectFloor(ROOMS.hall.rect, floorMat(noiseTex(PAL.concrete, 0.05, 11, 256), 1, 3, 0.4), 0.004);
  rectFloor(ROOMS.ceo.rect, floorMat(woodTex("#7A5A42", 13), 3, 2, 0.45), 0.004);
  rectFloor(ROOMS.copa.rect, floorMat(tileTex("#EFE9DE"), 5, 6, 0.5), 0.004);
  rectFloor(ROOMS.jogos.rect, floorMat(noiseTex("#3B3553", 0.08, 17), 5, 4, 0.9), 0.004);
  rectFloor(ROOMS.incidentes.rect, floorMat(noiseTex(PAL.incFloor, 0.06, 19), 3, 4, 0.8), 0.004);
  rectFloor(inset(ROOMS.espera.rect, 0.12), floorMat(noiseTex(PAL.waitRug, 0.05, 23), 5, 4, 0.9), 0.006);
  rectFloor(inset(ROOMS.claude.rect, 0.2), floorMat(noiseTex("#F3D9CC", 0.05, 47), 3, 4, 0.9), 0.006);
  // faixa de risco na porta dos incidentes
  { const [x0, , x1, z1] = ROOMS.incidentes.rect; const t = hazardTex(); t.repeat.set(5, 1); plane(x1 - x0 - 0.2, 0.14, new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), (x0 + x1) / 2, 0.011, z1 - 0.09); }

  // ---------- paredes ----------
  const wallMat = std(PAL.offwhite, { roughness: 0.85 });
  const fasciaMat = std(PAL.graphite, { roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: PAL.glass, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0, depthWrite: false, envMapIntensity: 1.2 });
  const frameMat = std(PAL.graphite, { roughness: 0.5, metalness: 0.3 });
  const glassGroup = new THREE.Group(); root.add(glassGroup);
  function segments(a, b, doors) {
    const out = []; let cur = a;
    for (const [d0, d1] of [...doors].sort((p, q) => p[0] - q[0])) { if (d0 > cur) out.push([cur, d0]); cur = Math.max(cur, d1); }
    if (cur < b) out.push([cur, b]); return out;
  }
  function wall(x0, z0, x1, z1, { glass = false, doors = [], h = glass ? WALL.glass : WALL.side, mat = wallMat, t = 0.1 } = {}) {
    const horiz = Math.abs(z1 - z0) < 1e-6;
    const a = horiz ? Math.min(x0, x1) : Math.min(z0, z1), b = horiz ? Math.max(x0, x1) : Math.max(z0, z1);
    for (const [s0, s1] of segments(a, b, doors)) {
      const len = s1 - s0, mid = (s0 + s1) / 2;
      const [cx, cz] = horiz ? [mid, z0] : [x0, mid];
      if (glass) {
        const g = box(horiz ? len : 0.03, h - 0.1, horiz ? 0.03 : len, glassMat, cx, 0.1 + (h - 0.1) / 2, cz, glassGroup); g.castShadow = false; g.receiveShadow = false;
        box(horiz ? len : 0.07, 0.1, horiz ? 0.07 : len, frameMat, cx, 0.05, cz);
        box(horiz ? len : 0.05, 0.04, horiz ? 0.05 : len, frameMat, cx, h, cz);
        const n = Math.max(1, Math.round(len / 1.4));
        for (let i = 0; i <= n; i++) { const p = s0 + (len * i) / n; box(0.045, h, 0.045, frameMat, horiz ? p : x0, h / 2, horiz ? z0 : p); }
      } else {
        box(horiz ? len : t, h, horiz ? t : len, mat, cx, h / 2, cz);
      }
      nav.block(horiz ? s0 : cx - 0.04, horiz ? cz - 0.04 : s0, horiz ? s1 : cx + 0.04, horiz ? cz + 0.04 : s1, 0.12);
    }
  }
  // parede do fundo (norte): peitoril, janelas, verga escura com os nomes das salas
  const WINDOWS = [[-9.4, -7.7], [-6.1, -4.1], [-2.7, 2.7], [3.7, 4.6]];
  {
    const z = B.z0 - 0.07, t = 0.14, hw = WALL.head - WALL.sill, yw = (WALL.sill + WALL.head) / 2;
    box(W + 0.2, WALL.sill, t, wallMat, 0, WALL.sill / 2, z);
    box(W + 0.2, WALL.north - WALL.head, t, fasciaMat, 0, (WALL.north + WALL.head) / 2, z);
    for (const [s0, s1] of segments(B.x0 - 0.1, B.x1 + 0.1, WINDOWS)) box(s1 - s0, hw, t, wallMat, (s0 + s1) / 2, yw, z);
    for (const [w0, w1] of WINDOWS) {
      const g = box(w1 - w0, hw, 0.03, glassMat, (w0 + w1) / 2, yw, z, glassGroup); g.castShadow = false; g.receiveShadow = false;
      const n = Math.max(1, Math.round((w1 - w0) / 0.9));
      for (let i = 0; i <= n; i++) box(0.045, hw, 0.07, frameMat, w0 + ((w1 - w0) * i) / n, yw, z);
      box(w1 - w0, 0.04, 0.2, frameMat, (w0 + w1) / 2, WALL.sill + 0.02, z);
    }
    nav.block(B.x0, z - 0.1, B.x1, z + 0.1, 0.12);
  }
  function fascia(text, cx, w, { color = "#F2EDE4", bg = null, stripe = null, family = FONT_TITLE } = {}) {
    const h = 0.46, yy = (WALL.north + WALL.head) / 2;
    if (bg) box(w, WALL.north - WALL.head, 0.03, std(bg, { roughness: 0.45 }), cx, yy, B.z0 + 0.012);
    const tex = canvasTex(Math.round(300 * w), 138, (g, cw, ch) => {
      if (stripe) { g.fillStyle = stripe; g.fillRect(cw / 2 - 60, ch - 16, 120, 8); }
      g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
      const s = fitText(g, text, cw - 40, 700, 92, family); g.font = `700 ${s}px ${family}`;
      g.fillText(text, cw / 2, ch / 2 - (stripe ? 6 : 0) + 4);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(cx, yy, B.z0 + (bg ? 0.03 : 0.006)); m.renderOrder = 2; stat.add(m);
  }
  fascia(L.lounge.toUpperCase(), -6.65, 3.2, { stripe: "#9DB67A" });
  fascia(L.diretoria.toUpperCase(), 4.85, 2.6, { stripe: "#7C9BE0" });
  fascia(L.claude.toUpperCase(), 8.2, 3.3, { stripe: PAL.claude });
  // laterais: altas até o corredor, mais baixas nos departamentos; porta da rua no corredor (leste)
  wall(B.x0, B.z0, B.x0, ZD); wall(B.x0, ZD, B.x0, B.z1, { h: 0.6 });
  wall(B.x1, B.z0, B.x1, ZD, { doors: [[ZM + 0.1, ZD - 0.1]] }); wall(B.x1, ZD, B.x1, B.z1, { h: 0.6 });
  // frente (sul): só uma mureta, para nada tapar a vista
  box(W + 0.2, 0.14, 0.1, frameMat, 0, 0.07, B.z1); nav.block(B.x0, B.z1 - 0.04, B.x1, B.z1 + 0.04, 0.1);
  // faixa norte: paredes cheias entre as salas
  wall(XW, B.z0, XW, ZN); wall(XE, B.z0, XE, ZN);
  // divisórias de vidro
  wall(B.x0, ZN, -6.6, ZN, { glass: true });                                  // lounge | jogos (aberto do -6,6 até o CEO)
  wall(XW, ZN, XE, ZN, { glass: true, doors: [[-0.5, 0.5]] });                // CEO | sala de espera
  wall(XE, ZN, 10, ZN, { glass: true, doors: [[3.45, 4.05]] });               // diretoria + Claude | corredorzinho, incidentes, copa
  wall(XW, ZN, XW, ZM, { glass: true }); wall(XE, ZN, XE, ZM, { glass: true });
  wall(4.2, ZN, 4.2, ZM, { glass: true }); wall(6.4, ZN, 6.4, ZM, { glass: true });
  wall(B.x0, ZM, XW, ZM, { glass: true, doors: [[-8.5, -7.4]] });            // jogos -> corredor
  wall(XW, ZM, XE, ZM, { glass: true, doors: [[-0.6, 0.6]] });               // espera -> corredor
  wall(4.2, ZM, 6.4, ZM, { glass: true, doors: [[4.85, 5.75]] });            // incidentes -> corredor

  // ---------- estação de trabalho: mesa, monitor, teclado, cadeira ----------
  // rot = FACE.S: o bot senta ao norte da mesa, de frente para a câmera; FACE.N: ao sul, de costas.
  function makeStation(x, z, face, { leader = false, prop = "plain", dept = null, deskColor = null } = {}) {
    const rot = face + Math.PI;                       // a "frente" da mesa (lado do monitor) fica oposta ao bot
    const deskOver = leader ? { wood: PAL.walnut, metal: PAL.graphite } : { wood: deskColor || PAL.offwhite2, metal: PAL.graphite };
    const s = leader ? 1.3 : 1;
    place("desk", x, z, rot, { over: deskOver, scale: s });
    const top = 0.384 * s;
    const [mx, mz] = rotLocal(x, z, rot, 0, -0.13 * s);
    place("computerScreen", mx, mz, rot, { y: top, block: false, over: { metal: PAL.graphite, metalDark: PAL.graphite } });
    const [kx, kz] = rotLocal(x, z, rot, 0, 0.08 * s);
    place("computerKeyboard", kx, kz, rot, { y: top, block: false });
    const [cx, cz] = rotLocal(x, z, rot, 0, 0.36 + 0.06 * s);
    place("chairDesk", cx, cz, rot + Math.PI, { block: false, over: { carpet: leader ? PAL.leather : "#4A515C", metalMedium: PAL.graphite } });
    if (leader) {
      const [bx, bz] = rotLocal(x, z, rot, -0.78, 0.2); place("pottedPlant", bx, bz, 0, { scale: 1.5 });
      const [sx2, sz2] = rotLocal(x, z, rot, 0.82, 0.25); place("bookcaseOpen", sx2, sz2, rot, { over: { wood: PAL.walnut } });
    }
    const kind = PROP_SCREEN[prop] || "generic";
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.19), new THREE.MeshBasicMaterial({ map: screenTexture(kind), toneMapped: false }));
    const [sx, sz] = rotLocal(x, z, rot, 0, -0.13 * s + 0.012);
    scr.position.set(sx, top + 0.165, sz); scr.rotation.y = rot; scr.visible = false; dyn.add(scr);
    addProp(prop, x, z, rot, top, s);
    const [qx, qz] = rotLocal(x, z, rot, 0.6, 0.5);
    return {
      sit: { x: cx, z: cz, rot: rot + Math.PI, pose: "type", seatY: 0.2, zone: "st" },
      queue: { x: qx, z: qz, rot: rot + Math.PI - 0.6, pose: "coffee", zone: "st" },
      screen: scr, dept: dept ? dept.id : null, leader,
    };
  }
  function addProp(prop, x, z, rot, top, s) {
    const at = (lx, lz) => rotLocal(x, z, rot, lx * s, lz * s);
    const put = (name, lx, lz, o = {}) => { const [px, pz] = at(lx, lz); return place(name, px, pz, rot + (o.r || 0), { y: o.y ?? top, block: false, ...o }); };
    switch (prop) {
      case "code": put("computerScreen", -0.26, -0.1, { r: 0.35, over: { metal: PAL.graphite } }); break;
      case "servers": case "rack": put("speakerSmall", 0.25, -0.12); break;
      case "checklist": case "magnifier": put("books", 0.25, -0.05); break;
      case "scale": put("books", 0.24, -0.08); put("books", 0.24, 0.0); break;
      case "megaphone": put("radio", 0.24, -0.05); break;
      case "palette": case "social": put("plantSmall2", 0.27, -0.12); put("laptop", -0.2, 0.05, { r: 0.4, fit: 0.24 }); break;
      case "clapper": put("televisionModern", 0.28, -0.12, { fit: 0.22 }); break;
      case "trophy": put("lampRoundTable", 0.28, -0.1); break;
      case "headset": put("speakerSmall", 0.27, -0.12); break;
      case "calculator": put("radio", 0.26, -0.06, { fit: 0.14 }); put("books", -0.27, -0.1); break;
      case "charts": case "target": put("computerScreen", 0.27, -0.1, { r: -0.35, over: { metal: PAL.graphite } }); break;
      case "network": put("plantSmall1", 0.27, -0.12); break;
      case "roadmap": case "board": put("laptop", 0.25, 0.04, { r: -0.3, fit: 0.24 }); break;
      case "shield": put("lampRoundTable", 0.27, -0.12); break;
      case "hot": break;
      default: put("plantSmall3", 0.27, -0.12);
    }
    if (prop !== "hot") put("mug", -0.25, 0.08, { fit: 0.06 });
  }

  // ---------- departamentos (faixa sul, planta aberta) ----------
  const south = { x0: B.x0 + 0.3, x1: B.x1 - 0.3, z0: ZD + 0.2, z1: B.z1 - 0.25 };
  const deptList = depts.filter((d) => d.id !== "diretoria" && d.id !== "claude" && bots.some((b) => b.dept === d.id));
  const plan = deptList.map((d) => {
    const members = bots.filter((b) => b.dept === d.id);
    const leader = members.find((b) => b.leader) || null;
    const team = members.filter((b) => b !== leader);
    const islands = Math.max(1, Math.ceil(team.length / 2));
    const rowsN = islands > 4 ? 2 : 1;
    const cols = Math.ceil(islands / rowsN);
    return { d, leader, team, rowsN, cols, want: Math.max(2.4, cols * 1.5 + 0.9) };
  });
  const gap = 0.35;
  const totalWant = plan.reduce((s, p) => s + p.want, 0) + gap * Math.max(0, plan.length - 1);
  const k = Math.min(1.25, (south.x1 - south.x0) / totalWant);
  let cursor = south.x0 + ((south.x1 - south.x0) - totalWant * k) / 2;
  const deptRects = new Map();
  for (const p of plan) {
    const w = p.want * k;
    const r = [cursor, south.z0, cursor + w, south.z1];
    cursor += w + gap * k;
    deptRects.set(p.d.id, r);
    const [x0, z0, x1, z1] = r, cx = (x0 + x1) / 2;
    // tapete do departamento, faixa na cor da área junto ao corredor e o nome pintado na frente (sul)
    rectFloor(r, floorMat(noiseTex(p.d.rug || "#DDDAD3", 0.05, p.d.id.length * 7), (x1 - x0) / 2, (z1 - z0) / 2, 0.9), 0.006);
    rectFloor([x0, z0, x1, z0 + 0.1], std(p.d.sign || "#6B7280", { roughness: 0.7 }), 0.009);
    const tc = new THREE.Color(p.d.sign || "#6B7280");
    floorLabel(p.d.name, cx, z1 - 0.3, Math.min(x1 - x0 - 0.25, 4.6), 0.4, `rgba(${tc.r * 255 | 0},${tc.g * 255 | 0},${tc.b * 255 | 0},0.78)`);
    // líder na frente da área, de cara para a câmera
    if (p.leader) stations.set(p.leader.id, makeStation(cx, z0 + 0.95, FACE.S, { leader: true, prop: p.leader.prop, dept: p.d }));
    // ilhas de 2 mesas frente a frente; primeiro enche os lugares que ficam de cara para a câmera
    const colW = (x1 - x0 - 0.5) / p.cols;
    const rowZ = p.rowsN === 1 ? [z0 + 3.05] : [z0 + 2.5, z0 + 4.15];
    const seats = [];
    for (const face of [FACE.S, FACE.N]) for (let row = 0; row < p.rowsN; row++) for (let col = 0; col < p.cols; col++) {
      seats.push({ x: x0 + 0.25 + colW * (col + 0.5), z: rowZ[row] + (face === FACE.S ? -0.29 : 0.29), face });
    }
    seats.forEach((s, i) => {
      const bot = p.team[i] || null;
      const st = makeStation(s.x, s.z, s.face, { prop: bot ? bot.prop : "hot", dept: p.d });
      if (bot) stations.set(bot.id, st);
    });
    for (let col = 0; col < p.cols - 1; col++) place("pottedPlant", x0 + 0.25 + colW * (col + 1), rowZ[0], 0, { scale: 1.25 });
    place("trashcan", x1 - 0.25, z0 + 0.45, 0, { scale: 1.1 });
  }

  // ---------- CEO ----------
  const ceoSeat = { x: 0, z: -7.2, rot: FACE.S, pose: "type", seatY: 0.25, zone: "ceo" };
  {
    const [x0, , x1] = ROOMS.ceo.rect;
    fascia("", 0, 6.4, { bg: PAL.walnut });   // só o fundo de nogueira; o nome entra depois (ceoSign.set)
    place("rugRectangle", 0, -6.3, 0, { over: { carpet: "#2E3A55", carpetDarker: "#1F2940" }, scale: 2.7, block: false });
    place("deskCorner", 0.38, -6.7, Math.PI, { over: { wood: PAL.walnut, metal: PAL.brass }, scale: 1.5 });
    place("chairDesk", ceoSeat.x, ceoSeat.z, 0, { over: { carpet: "#1d1d22", metalMedium: PAL.brass }, scale: 1.25, block: false });
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 48), new THREE.MeshBasicMaterial({ color: PAL.brass, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.set(ceoSeat.x, 0.014, ceoSeat.z); dyn.add(halo);
    place("computerScreen", -0.18, -6.55, Math.PI, { y: 0.575, block: false, over: { metal: PAL.graphite } });
    place("laptop", 0.5, -6.45, Math.PI - 0.3, { y: 0.575, block: false, fit: 0.3 });
    place("loungeSofaLong", -2.55, -5.7, FACE.E, { over: { carpet: PAL.leather, wood: PAL.walnut } });
    place("tableCoffeeGlass", -1.65, -5.7, Math.PI / 2, { scale: 1.15 });
    place("loungeChairRelax", 2.45, -5.2, FACE.W + 0.35, { over: { carpet: PAL.leather, wood: PAL.walnut } });
    place("bookcaseClosedWide", x0 + 0.2, -7.4, FACE.E, { over: { wood: PAL.walnut } });
    place("bookcaseClosedWide", x1 - 0.2, -7.4, FACE.W, { over: { wood: PAL.walnut } });
    place("bookcaseClosedWide", x1 - 0.2, -6.5, FACE.W, { over: { wood: PAL.walnut } });
    place("pottedPlant", x0 + 0.35, -4.2, 0, { scale: 2.1 }); place("pottedPlant", x1 - 0.35, -4.2, 0, { scale: 2.1 });
    place("lampSquareFloor", x0 + 0.3, -6.6, 0);
  }
  const ceoSign = {};

  // ---------- sala de espera (em frente à porta do CEO) ----------
  const waitSign = {};
  {
    const [x0, , x1, z1] = ROOMS.espera.rect;
    const chair = (x, z, face, order, tone) => {
      place("loungeChair", x, z, face, { over: { carpet: tone, wood: PAL.graphite }, block: true, pad: 0.02 });
      const [sx, sz] = rotLocal(x, z, face, 0, 0.03);
      spots.waiting.push({ x: sx, z: sz, rot: face, pose: "wait", seatY: 0.2, zone: "espera", order });
    };
    // fila da frente: encostada no vidro do CEO, de cara para a câmera; quem espera há mais tempo senta perto da porta
    [0.98, 1.58, 2.18, 2.78].forEach((x, i) => { chair(-x, -3.38, FACE.S, i * 2, PAL.waitChair); chair(x, -3.38, FACE.S, i * 2 + 1, PAL.waitChair); });
    [-2.4, -1.75, -1.1].forEach((z, i) => { chair(x0 + 0.38, z, FACE.E, 8 + i * 2, "#6fb1ff"); chair(x1 - 0.38, z, FACE.W, 9 + i * 2, "#6fb1ff"); });
    for (const [x, z] of [[-0.75, -1.3], [0.75, -1.3], [-1.5, -0.55], [1.5, -0.55], [-0.45, -0.2], [0.45, -0.2], [-2.2, 0.1], [2.2, 0.1]]) {
      spots.waitingStand.push({ x, z, rot: Math.atan2(-x, ZN - z), pose: "waitStand", zone: "espera" });
    }
    place("rugRound", 0, -1.95, 0, { over: { carpet: "#B9CDEA", carpetDarker: "#A6BCDD" }, scale: 1.7, block: false });
    place("tableCoffeeGlass", 0, -2.05, 0, { scale: 1.0 });
    place("pottedPlant", x0 + 0.32, 0.35, 0, { scale: 1.8 }); place("pottedPlant", x1 - 0.32, 0.35, 0, { scale: 1.8 });
    floorLabel(L.espera, 0, z1 - 1.0, 2.6, 0.32, "rgba(46,76,143,0.55)");
    // painel de senha sobre a porta do CEO: quantos esperam
    const c = document.createElement("canvas"); c.width = 640; c.height = 128;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    box(2.3, 0.44, 0.07, frameMat, 0, 1.12, ZN); box(0.05, 0.3, 0.05, frameMat, -0.52, 0.99, ZN); box(0.05, 0.3, 0.05, frameMat, 0.52, 0.99, ZN);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.38), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    panel.position.set(0, 1.12, ZN + 0.04); dyn.add(panel);
    waitSign.draw = (n) => {
      const g = c.getContext("2d"); g.fillStyle = "#101826"; g.fillRect(0, 0, 640, 128);
      g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = "#9CC8FF"; { const s = fitText(g, L.waitSign.toUpperCase(), 440, 600, 34, FONT_TEXT); g.font = `600 ${s}px ${FONT_TEXT}`; } g.fillText(L.waitSign.toUpperCase(), 26, 66);
      g.fillStyle = n ? "#FACC15" : "#22C55E"; g.beginPath(); g.roundRect(484, 22, 130, 84, 18); g.fill();
      g.fillStyle = "#101826"; g.textAlign = "center"; g.font = `700 62px ${FONT_TITLE}`; g.fillText(String(n), 549, 68); tex.needsUpdate = true;
    };
    waitSign.draw(0);
  }

  // ---------- diretoria (Gerente) ----------
  {
    const [x0, z0, x1] = ROOMS.diretoria.rect, cx = (x0 + x1) / 2;
    const dirBots = bots.filter((b) => b.dept === "diretoria");
    const d = depts.find((q) => q.id === "diretoria") || { id: "diretoria", rug: "#C3CDE6", sign: "#2E4C8F" };
    rectFloor([x0 + 0.2, z0 + 0.2, x1 - 0.2, ZN - 0.2], floorMat(noiseTex(d.rug || "#C3CDE6", 0.05, 41), 3, 4, 0.9), 0.006);
    dirBots.forEach((b, i) => stations.set(b.id, makeStation(cx + (i - (dirBots.length - 1) / 2) * 1.6, -6.85, FACE.S, { leader: true, prop: b.prop, dept: d })));
    place("table", cx, -5.0, 0, { scale: 1.7, over: { wood: PAL.walnut } });
    for (const [dx, dz, r] of [[-0.4, -0.55, FACE.S], [0.4, -0.55, FACE.S], [-0.4, 0.55, FACE.N], [0.4, 0.55, FACE.N]]) place("chairModernCushion", cx + dx, -5.0 + dz, r, { block: false, over: { carpetBlue: "#3C4A6B" } });
    place("whiteboard-3H2QAoXoHnC", 5.65, z0 + 0.02, 0, { fit: 1.25, y: 0.42, block: false });
    place("pottedPlant", x0 + 0.35, -4.15, 0, { scale: 1.8 });
  }

  // ---------- Claude Code: o orquestrador e as mesas rotativas dos subagentes ----------
  const claudeScreen = {};
  {
    const [x0, z0, x1] = ROOMS.claude.rect, cx = (x0 + x1) / 2;
    const d = depts.find((q) => q.id === "claude") || { id: "claude" };
    claudeDesks.push(makeStation(cx, -6.85, FACE.S, { leader: true, prop: "code", dept: d }));
    for (const ix of [x0 + 0.95, x1 - 0.95]) {
      hotDesks.push(makeStation(ix, -5.2 - 0.29, FACE.S, { prop: "hot", dept: d, deskColor: "#F7E3D8" }));
      hotDesks.push(makeStation(ix, -5.2 + 0.29, FACE.N, { prop: "hot", dept: d, deskColor: "#F7E3D8" }));
    }
    for (const [x, z, r] of [[cx - 0.3, -4.3, 0.4], [cx + 0.3, -4.3, -0.4], [x0 + 0.5, -4.25, 0.9], [x1 - 0.5, -4.25, -0.9]]) spots.claudeStand.push({ x, z, rot: r, pose: "talk", zone: "claude" });
    place("pottedPlant", x1 - 0.32, -4.15, 0, { scale: 1.8 });
    place("speaker", x0 + 0.3, z0 + 0.3, 0, { over: { metalDark: PAL.graphite } });
    // telão na parede: quem está trabalhando no Claude Code agora
    const c = document.createElement("canvas"); c.width = 640; c.height = 300;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    box(1.66, 0.82, 0.05, frameMat, 9.05, 0.72, z0 + 0.03);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.74), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    scr.position.set(9.05, 0.72, z0 + 0.062); dyn.add(scr);
    claudeScreen.draw = ({ sessions = 0, working = 0, subs = 0, waiting = 0 } = {}) => {
      const g = c.getContext("2d"); g.fillStyle = "#1c1512"; g.fillRect(0, 0, 640, 300);
      g.fillStyle = PAL.claude; g.fillRect(0, 0, 640, 12);
      g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = "#F7E3D8"; g.font = `700 52px ${FONT_TITLE}`; g.fillText("Claude Code", 30, 68);
      const line = (y, color, text) => { g.fillStyle = color; g.beginPath(); g.arc(46, y, 13, 0, Math.PI * 2); g.fill(); g.fillStyle = "#F2EDE4"; g.font = `600 36px ${FONT_TEXT}`; g.fillText(text, 76, y + 2); };
      if (!sessions) line(150, "#94A3B8", "nenhuma sessão aberta");
      else {
        line(140, waiting ? "#FACC15" : working ? "#22C55E" : "#94A3B8", waiting ? L.claudeWaiting : working ? "orquestrador trabalhando" : "orquestrador parado");
        line(200, subs ? "#22C55E" : "#94A3B8", subs === 1 ? "1 subagente ativo" : `${subs} subagentes ativos`);
      }
      tex.needsUpdate = true;
    };
    claudeScreen.draw();
  }

  // ---------- incidentes ----------
  const incident = {};
  {
    const [x0, z0, x1, z1] = ROOMS.incidentes.rect, cx = (x0 + x1) / 2;
    const tvCanvas = document.createElement("canvas"); tvCanvas.width = 512; tvCanvas.height = 256;
    const tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace;
    place("cabinetTelevision", cx, z0 + 0.3, 0, { over: { wood: PAL.graphite } });
    place("televisionModern", cx, z0 + 0.3, 0, { fit: 1.2, y: 0.31, block: false, over: { metalDark: PAL.graphite } });
    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.62), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }));
    tvScreen.position.set(cx, 0.31 + 0.42, z0 + 0.345); dyn.add(tvScreen);
    incident.drawTV = (n) => {
      const g = tvCanvas.getContext("2d"); g.fillStyle = n ? "#3a0d10" : "#0d1a14"; g.fillRect(0, 0, 512, 256);
      g.fillStyle = n ? PAL.alert : "#22C55E"; g.font = `700 58px ${FONT_TITLE}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(`INCIDENTES · ${n}`, 256, 105); g.fillStyle = "#e6edf3"; g.font = `600 30px ${FONT_TEXT}`;
      g.fillText(n ? "bots sem resposta" : "tudo em ordem", 256, 180); tvTex.needsUpdate = true;
    };
    incident.drawTV(0);
    for (let i = 0; i < 6; i++) spots.incident.push({ x: cx + (i % 2 ? 0.5 : -0.5), z: -2.5 + Math.floor(i / 2) * 0.95, rot: FACE.S, pose: "worried", zone: "incidentes" });
    const border = new THREE.Group(); const bm = new THREE.MeshBasicMaterial({ color: PAL.alert, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
    const bw = 0.08, ins = 0.14;
    for (const [w, d, x, z] of [[x1 - x0 - 2 * ins, bw, cx, z0 + ins], [x1 - x0 - 2 * ins, bw, cx, z1 - ins - 0.12], [bw, z1 - z0 - 2 * ins, x0 + ins, (z0 + z1) / 2], [bw, z1 - z0 - 2 * ins, x1 - ins, (z0 + z1) / 2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), bm); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.016, z); border.add(m);
    }
    border.visible = false; dyn.add(border); incident.border = border; incident.borderMat = bm;
    // giroflex âmbar num poste + luz que gira
    const beacon = new THREE.Group(); beacon.position.set(x1 - 0.35, 1.2, z0 + 0.4);
    beacon.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 20), frameMat));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.amber, toneMapped: false }));
    dome.position.y = 0.03; beacon.add(dome);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), frameMat); pole.position.y = -0.6; beacon.add(pole);
    const spot = new THREE.SpotLight(PAL.amber, 0, 3.4, Math.PI / 5, 0.6, 1.2);
    const tgt = new THREE.Object3D(); tgt.position.set(-1.2, -1.2, 1.2); beacon.add(spot, tgt); spot.target = tgt;
    const glow = new THREE.PointLight(PAL.alert, 0, 2.4, 1.5); glow.position.set(-0.7, -0.5, 1.6); beacon.add(glow);
    dyn.add(beacon);
    Object.assign(incident, { beacon, spot, glow, dome, tgt });
    floorLabel(L.incidentes, cx, z1 - 1.0, 1.7, 0.28, "rgba(245,165,36,0.85)");
  }

  // ---------- copa / café (aberta para o corredor) ----------
  {
    const [x0, z0, x1, z1] = ROOMS.copa.rect;
    const ov = { wood: PAL.offwhite2, woodDark: PAL.caramel };
    for (let i = 0; i < 5; i++) place(i === 2 ? "kitchenSink" : "kitchenCabinet", x0 + 0.5 + i * 0.43, z0 + 0.3, 0, { over: ov });
    place("kitchenCoffeeMachine", x0 + 0.5, z0 + 0.3, 0, { y: 0.45, block: false });
    place("kitchenCoffeeMachine", x0 + 0.5 + 3 * 0.43, z0 + 0.3, 0, { y: 0.45, block: false });
    place("kitchenMicrowave", x0 + 0.5 + 4 * 0.43, z0 + 0.3, 0, { y: 0.45, block: false });
    place("kitchenFridgeLarge", x0 + 2.85, z0 + 0.3, 0);
    place("vending-machine", x1 - 0.32, -2.6, FACE.W, { fit: 0.55 });
    spots.copa.push({ x: x0 + 0.5, z: z0 + 0.9, rot: FACE.N, pose: "coffee", zone: "copa", group: "maquina" }, { x: x0 + 0.5 + 3 * 0.43, z: z0 + 0.9, rot: FACE.N, pose: "coffee", zone: "copa", group: "maquina" });
    // balcão alto com banquetas: quem senta fica de cara para a câmera
    for (let i = 0; i < 4; i++) place(i === 3 ? "kitchenBarEnd" : "kitchenBar", x0 + 1.75 + i * 0.43 - (i === 3 ? 0.16 : 0), -1.75, 0, { over: { wood: PAL.caramel, woodDark: PAL.walnut } });
    for (let i = 0; i < 3; i++) { const sx = x0 + 1.72 + i * 0.6; place("stoolBar", sx, -2.12, 0, { block: false, over: { carpet: PAL.graphite } }); spots.copa.push({ x: sx, z: -2.16, rot: FACE.S, pose: "sitCoffee", seatY: 0.4, zone: "copa", group: "bar" }); }
    const tables = [[x0 + 0.95, -0.55], [x0 + 2.6, -0.45]];
    tables.forEach(([tx, tz], ti) => {
      place("tableRound", tx, tz, 0, { over: { wood: PAL.caramel }, fit: 0.62 });
      place("cup-coffee", tx + 0.05, tz, 0, { y: 0.37, block: false, fit: 0.07 });
      for (const [dx, face] of [[-0.48, FACE.E], [0.48, FACE.W]]) { place("chairCushion", tx + dx, tz, face, { block: false, over: { carpet: PAL.caramel } }); spots.copa.push({ x: tx + dx, z: tz, rot: face, pose: "sitCoffee", seatY: 0.2, zone: "copa", group: `t${ti}` }); }
    });
    place("pottedPlant", x1 - 0.3, z1 - 0.3, 0, { scale: 1.8 });
    floorLabel(L.copa, x0 + 1.8, z1 - 0.3, 2.0, 0.3, "rgba(120,80,40,0.5)");
    // placa de néon na divisória de vidro
    const neon = canvasTex(700, 200, (g, w, h) => { g.fillStyle = PAL.graphite; g.beginPath(); g.roundRect(0, 0, w, h, 36); g.fill(); g.fillStyle = "#FFD9A8"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 112px ${FONT_TITLE}`; g.fillText("Café ☕", w / 2, h / 2 + 8); });
    const np = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.38), new THREE.MeshBasicMaterial({ map: neon, transparent: true, toneMapped: false }));
    np.position.set(x0 + 1.35, 1.08, z0 + 0.05); stat.add(np);
    box(0.03, 0.34, 0.03, frameMat, x0 + 0.85, 0.98, z0); box(0.03, 0.34, 0.03, frameMat, x0 + 1.85, 0.98, z0);
  }

  // ---------- sala de jogos ----------
  {
    const [x0, z0, , z1] = ROOMS.jogos.rect;
    [-3.2, -2.6, -2.0].forEach((z) => { place("arcade-machine", x0 + 0.34, z, FACE.E, { fit: 0.55 }); spots.jogos.push({ x: x0 + 0.92, z, rot: FACE.W, pose: "play", zone: "jogos", group: "fliper" }); });
    place("pinball", x0 + 0.5, -1.05, FACE.E, { fit: 0.75 });
    spots.jogos.push({ x: x0 + 1.15, z: -1.05, rot: FACE.W, pose: "play", zone: "jogos", group: "pinball" });
    place("claw-machine", x0 + 0.4, 0.15, FACE.E, { fit: 0.5 });
    const pool = place("pool-table-7GzmqI1M0fC", -7.55, -2.35, 0, { fit: 1.7, over: null });
    if (pool) pool.traverse((m) => { if (m.isMesh) { const c = m.material.color.getHexString(); if (c === "ff00ff") m.material = std(PAL.felt, { roughness: 0.95 }); else if (c === "7c0056") m.material = std(PAL.walnut, { roughness: 0.5 }); } });
    spots.jogos.push({ x: -7.55, z: -3.12, rot: FACE.S, pose: "play", zone: "jogos", group: "sinuca" }, { x: -6.45, z: -2.35, rot: FACE.W, pose: "play", zone: "jogos", group: "sinuca" });
    place("ping-pong-table-PUbHPqqrWZ", -4.8, -2.55, Math.PI / 2, { fit: 1.45 });
    spots.jogos.push({ x: -5.78, z: -2.55, rot: FACE.E, pose: "play", zone: "jogos", group: "pingue" }, { x: -3.82, z: -2.55, rot: FACE.W, pose: "play", zone: "jogos", group: "pingue" });
    place("air-hockey", -6.1, -0.45, 0, { fit: 0.9 });
    spots.jogos.push({ x: -6.82, z: -0.45, rot: FACE.E, pose: "play", zone: "jogos", group: "hockey" }, { x: -5.38, z: -0.45, rot: FACE.W, pose: "play", zone: "jogos", group: "hockey" });
    place("benchCushion", -4.2, 0.4, FACE.N, { scale: 1.3, over: { carpet: PAL.neon, wood: PAL.graphite } });
    place("pottedPlant", XW - 0.32, 0.35, 0, { scale: 1.7 });
    // néon no chão em volta da sala
    const nm = new THREE.MeshBasicMaterial({ color: PAL.neon, toneMapped: false });
    for (const [w, d, x, z] of [[XW - x0 - 0.5, 0.05, (x0 + XW) / 2, z1 - 0.18], [0.05, z1 - z0 - 0.5, XW - 0.2, (z0 + z1) / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), nm); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); stat.add(m); }
    floorLabel(L.jogos, -8.1, z1 - 1.0, 2.4, 0.3, "rgba(196,186,255,0.85)");
  }

  // ---------- lounge ----------
  {
    const [x0, z0, x1] = ROOMS.lounge.rect;
    const sofaOver = { carpet: PAL.leather, wood: PAL.walnut };
    place("rugRound", -8.3, -5.95, 0, { over: { carpet: "#E4D2B2", carpetDarker: "#CDB893" }, scale: 2.7, block: false });
    place("cabinetTelevision", x0 + 0.2, -5.95, FACE.E, { over: { wood: PAL.walnut } });
    place("televisionModern", x0 + 0.22, -5.95, FACE.E, { fit: 0.9, y: 0.31, block: false });
    place("loungeSofa", -8.3, -7.3, FACE.S, { over: { carpet: PAL.moss, wood: PAL.walnut } });
    place("loungeDesignSofa", -8.3, -4.6, FACE.N, { over: { carpetBlue: PAL.caramel, metal: PAL.graphite } });
    place("loungeSofaLong", -6.85, -5.95, FACE.W, { over: sofaOver });
    place("tableCoffee", -8.3, -5.95, 0, { scale: 1.1, over: { wood: PAL.walnut } });
    place("bookcaseOpen", -7.35, z0 + 0.2, 0, { over: { wood: PAL.walnut } }); place("bookcaseOpen", -6.9, z0 + 0.2, 0, { over: { wood: PAL.walnut } });
    place("bookcaseOpen", -6.45, z0 + 0.2, 0, { over: { wood: PAL.walnut } });
    place("loungeChairRelax", -5.45, -7.0, FACE.S + 0.25, { over: sofaOver }); place("loungeChairRelax", -4.35, -7.0, FACE.S - 0.25, { over: sofaOver });
    place("sideTable", -4.9, -7.45, 0, { over: { wood: PAL.walnut } }); place("lampRoundTable", -4.9, -7.45, 0, { y: 0.38, block: false });
    place("pottedPlant", x0 + 0.35, z0 + 0.35, 0, { scale: 2 }); place("pottedPlant", x1 - 0.35, z0 + 0.4, 0, { scale: 2 });
    place("pottedPlant", -6.6, ZN, 0, { scale: 2 }); place("lampRoundFloor", x0 + 0.35, -4.3, 0);
    spots.lounge.push(
      { x: -8.52, z: -7.25, rot: FACE.S, pose: "sitTalk", seatY: 0.2, zone: "lounge", group: "sofa" },
      { x: -8.08, z: -7.25, rot: FACE.S, pose: "sitTalk", seatY: 0.2, zone: "lounge", group: "sofa" },
      { x: -6.9, z: -6.25, rot: FACE.W, pose: "sitTalk", seatY: 0.2, zone: "lounge", group: "sofa2" },
      { x: -6.9, z: -5.65, rot: FACE.W, pose: "sitTalk", seatY: 0.2, zone: "lounge", group: "sofa2" },
      { x: -5.4, z: -6.9, rot: FACE.S + 0.25, pose: "sitTalk", seatY: 0.22, zone: "lounge", group: "poltronas" },
      { x: -4.4, z: -6.9, rot: FACE.S - 0.25, pose: "sitTalk", seatY: 0.22, zone: "lounge", group: "poltronas" },
      { x: -5.3, z: -4.9, rot: FACE.E, pose: "talk", zone: "lounge", group: "pe" },
      { x: -4.65, z: -4.9, rot: FACE.W, pose: "talk", zone: "lounge", group: "pe" },
      { x: -8.55, z: -4.68, rot: FACE.N, pose: "sitTalk", seatY: 0.17, zone: "lounge", group: "sofa3" },
      { x: -8.05, z: -4.68, rot: FACE.N, pose: "sitTalk", seatY: 0.17, zone: "lounge", group: "sofa3" },
    );
  }

  // ---------- corredor: plantas e a porta da rua ----------
  for (const x of [-9.3, -5.2, -3.9, 6.9, 9.4]) place("pottedPlant", x, ZM + 0.14, 0, { scale: 1.5, block: false });
  floorLabel(L.corredor, 0, (ZM + ZD) / 2 + 0.02, 2.6, 0.3, "rgba(43,47,54,0.2)");

  // ---------- lado de fora ----------
  {
    const r = rnd(99);
    const kinds = ["tree_oak", "tree_default", "tree_fat", "tree_detailed"];
    const tree = (x, z, i) => place(kinds[i % 4], x, z, r() * 6, { scale: 1.7 + r() * 0.7, block: false, over: { leafsGreen: i % 3 ? "#5B8C51" : "#6E9A55" } });
    for (let i = 0; i < 11; i++) tree(-11.5 + i * 2.3 + (r() - 0.5), B.z0 - 1.6 - r() * 1.4, i);
    for (let i = 0; i < 5; i++) { tree(B.x0 - 1.7 - r(), -6.5 + i * 3.1 + r(), i + 1); if (i !== 2) tree(B.x1 + 1.7 + r(), -6.5 + i * 3.1 + r(), i + 2); }
    for (let i = 0; i < 14; i++) {
      const x = -9.5 + i * 1.45 + (r() - 0.5) * 0.5; if (Math.abs(x) < 2.4) continue;
      place(["plant_bush", "plant_bushLarge", "plant_bushDetailed", "flower_redA", "flower_yellowA", "flower_purpleA", "grass_large"][i % 7], x, B.z1 + 1.15 + r() * 0.5, r() * 6, { scale: 1.5, block: false });
    }
    // totem da sede no gramado da frente
    const logo = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = "#F7F3EC"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#3b8bfa"; g.beginPath(); g.roundRect(70, 48, 160, 160, 36); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(128, 88); g.lineTo(190, 128); g.lineTo(128, 168); g.closePath(); g.fill();
      g.fillStyle = PAL.graphite; g.textBaseline = "middle"; { const s = fitText(g, L.totem, 700, 700, 132, FONT_TITLE); g.font = `700 ${s}px ${FONT_TITLE}`; } g.fillText(L.totem, 270, 134);
    });
    const lp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 0.16), [frameMat, frameMat, frameMat, frameMat, new THREE.MeshStandardMaterial({ map: logo, emissive: new THREE.Color("#ffffff"), emissiveMap: logo, emissiveIntensity: 0.3 }), frameMat]);
    lp.position.set(0, 0.45, B.z1 + 1.35); lp.rotation.x = -0.32; lp.castShadow = true; stat.add(lp);
    box(2.8, 0.12, 0.5, std("#8E8A84", { roughness: 0.8 }), 0, 0.06, B.z1 + 1.42);
  }

  // ---------- funde o estático por material (poucas chamadas de desenho) ----------
  const merged = mergeStatic(stat);
  root.remove(stat); root.add(merged);
  const glassMerged = mergeStatic(glassGroup, false); root.remove(glassGroup); root.add(glassMerged);
  // o letreiro do CEO entra depois da fusão (o nome vem do servidor)
  const late = new THREE.Group(); root.add(late);
  ceoSign.set = (name, title = brand.ceoTitle) => {
    late.clear();
    const w = 6.4, h = 0.46, yy = (WALL.north + WALL.head) / 2;
    const tex = canvasTex(Math.round(300 * w), 138, (g, cw, ch) => {
      g.fillStyle = PAL.brass; g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "rgba(0,0,0,0.45)"; g.shadowOffsetY = 4; g.shadowBlur = 6;
      const text = name ? `${title} · ${name}` : title; const s = fitText(g, text, cw - 60, 700, 104, FONT_TITLE); g.font = `700 ${s}px ${FONT_TITLE}`; g.fillText(text, cw / 2, ch / 2 + 5);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(0, yy, B.z0 + 0.034); m.renderOrder = 3; late.add(m);
  };

  return { root, nav, spots, stations, hotDesks, claudeDesks, deptRects, incident, waitSign, claudeScreen, ceoSeat, ceoSign, dyn };
}

// Telas por cargo (prop do team.json -> tipo de tela)
const PROP_SCREEN = { code: "code", roadmap: "kanban", checklist: "checklist", rack: "chart", servers: "chart", magnifier: "timeline",
  shield: "lock", charts: "chart", megaphone: "doc", target: "ads", palette: "layout", clapper: "timeline", social: "layout",
  network: "doc", headset: "tickets", trophy: "tickets", calculator: "sheet", scale: "doc", board: "kanban" };

/** Funde todas as malhas de um grupo por material (cor, textura, transparência) e devolve um grupo novo. */
function mergeStatic(group, shadows = true) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry;
    if (mats.length > 1 && geo.groups.length) {
      // malhas com vários materiais (placas): mantém como estão
      const c = o.clone(); c.matrix.copy(o.matrixWorld); c.matrixAutoUpdate = false; (buckets.get("__keep") || buckets.set("__keep", []).get("__keep")).push(c); return;
    }
    const m = mats[0];
    // Cores lisas (quase todos os móveis): uma malha só com a cor no vértice = uma chamada de desenho para tudo.
    const flat = m.isMeshStandardMaterial && !m.map && !m.transparent && !m.emissiveMap && (!m.emissive || m.emissive.getHex() === 0) && (m.metalness || 0) < 0.3;
    const key = flat ? "__vc" : [m.type, m.color && m.color.getHexString(), m.map ? m.map.uuid : "", m.transparent, m.opacity, m.roughness, m.metalness,
      m.emissive && m.emissive.getHexString(), m.emissiveMap ? m.emissiveMap.uuid : "", m.depthWrite, m.side].join("|");
    // Os modelos vêm quantizados (Int16 normalizado, meshopt): primeiro passa para Float32, depois aplica a matriz,
    // senão as posições ficam presas entre -1 e 1.
    const g = geo.index ? geo.toNonIndexed() : geo;
    const clean = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) {
      const a = g.getAttribute(name);
      const count = g.getAttribute("position").count;
      const size = name === "uv" ? 2 : 3;
      const arr = new Float32Array(count * size);
      if (a) for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) arr[i * size + c] = a.getComponent(i, c);
      clean.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    if (!g.getAttribute("normal")) clean.computeVertexNormals();
    clean.applyMatrix4(o.matrixWorld);
    if (flat) {
      const n = clean.getAttribute("position").count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = m.color.r; col[i * 3 + 1] = m.color.g; col[i * 3 + 2] = m.color.b; }
      clean.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    (buckets.get(key) || buckets.set(key, { mat: m, geos: [] }).get(key)).geos.push(clean);
  });
  const out = new THREE.Group();
  for (const [key, b] of buckets) {
    if (key === "__keep") { b.forEach((c) => out.add(c)); continue; }
    if (key === "__vc") b.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
    const geo = mergeGeometries(b.geos, false);
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = shadows && !b.mat.transparent; mesh.receiveShadow = !b.mat.transparent;
    mesh.matrixAutoUpdate = false;
    out.add(mesh);
  }
  out.traverse((o) => { if (o.isMesh && shadows && !o.material.transparent) { o.castShadow = o.castShadow ?? true; o.receiveShadow = true; } });
  return out;
}

/** Céu de dia claro (fundo da cena; aparece quando a câmera baixa). */
export function skyTexture() {
  return canvasTex(64, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#8FB8E8"); grd.addColorStop(0.55, "#CFE3F5"); grd.addColorStop(1, "#EAF2F8");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}
