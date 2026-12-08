// Pendências para o usuário: junta os arquivos pendencias\*.json dos bots (só leitura), as esperas ao vivo dos bots
// (estado do escritório) e o que o usuário marcou como feito no painel (pendencias\_resolvidos.json, o único arquivo
// que o escritório grava). Nunca edita o arquivo de um bot.
"use strict";
const fs = require("fs");
const path = require("path");

const TIPOS = ["login", "aprovacao", "decisao", "pergunta", "acao"];
const URGENCIA = { alta: 0, media: 1, baixa: 2 };
const RESOLVIDOS = "_resolvidos.json";
const MAX_FILE = 512 * 1024;

const pastaDe = (sharedRoot) => path.join(sharedRoot, "pendencias");
const texto = (v, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Data ISO válida (normalizada) ou null. */
function dataValida(v) {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Só links http(s); qualquer outro esquema (javascript:, file:, openbot:) vira null. */
function linkSeguro(v) {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

/** Caminho do relatório, relativo à pasta da equipe (sharedRoot); recusa o que sair dessa pasta. */
function relatorio(sharedRoot, rel) {
  const r = texto(rel, 300).replace(/[\\/]+/g, path.sep);
  if (!r) return null;
  const root = path.resolve(sharedRoot);
  const abs = path.resolve(root, r);
  if (!abs.startsWith(root + path.sep)) return null;
  return { rel: r, abs, existe: fs.existsSync(abs) && fs.statSync(abs).isFile() };
}

function lerResolvidos(sharedRoot) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(pastaDe(sharedRoot), RESOLVIDOS), "utf8"));
    return new Map((Array.isArray(j.itens) ? j.itens : []).filter((x) => x && typeof x.id === "string").map((x) => [x.id, x]));
  } catch { return new Map(); }
}

/** Grava _resolvidos.json de uma vez (arquivo temporário e troca), para o arquivo nunca ficar pela metade. */
function gravarResolvidos(sharedRoot, mapa) {
  const file = path.join(pastaDe(sharedRoot), RESOLVIDOS);
  const body = { nota: "Gravado pelo escritório 3D: itens que o usuário marcou como feitos no painel.",
    atualizadoEm: new Date().toISOString(), itens: [...mapa.values()] };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

/** Lê todos os arquivos dos bots. Um arquivo inválido vira aviso e é pulado. */
function lerArquivos(sharedRoot) {
  const dir = pastaDe(sharedRoot);
  const arquivos = [];
  const avisos = [];
  let nomes = [];
  try { nomes = fs.readdirSync(dir); } catch { avisos.push(`pasta de pendências não encontrada (${dir})`); }
  nomes = nomes.filter((f) => f.toLowerCase().endsWith(".json") && !f.startsWith("_"))
    .sort((a, b) => (a === "gerente.json" ? -1 : b === "gerente.json" ? 1 : a.localeCompare(b)));
  for (const nome of nomes) {
    const file = path.join(dir, nome);
    try {
      if (fs.statSync(file).size > MAX_FILE) throw new Error("arquivo grande demais");
      let raw = fs.readFileSync(file, "utf8");
      if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
      const j = JSON.parse(raw);
      if (!j || !Array.isArray(j.itens)) throw new Error('sem a lista "itens"');
      arquivos.push({ nome, bot: texto(j.bot, 80) || nome.replace(/\.json$/i, ""), agentId: texto(j.agentId, 80),
        atualizadoEm: texto(j.atualizadoEm, 40), itens: j.itens });
    } catch (e) {
      avisos.push(`${nome} ignorado: ${String(e.message).slice(0, 120)}`);
    }
  }
  return { arquivos, avisos };
}

const WAIT_TIPO = { approval: "aprovacao", browser: "login", answer: "pergunta" };
const WAIT_TEXTO = { approval: "espera sua aprovação", browser: "espera você no navegador do OpenBot", answer: "espera sua resposta" };

/**
 * Lista única de pendências. `bots` = state().bots (para as esperas ao vivo).
 * Itens com o mesmo id em arquivos diferentes viram um só (bots e fontes somados; o gerente.json vem primeiro).
 */
function lerPendencias(sharedRoot, bots) {
  const { arquivos, avisos } = lerArquivos(sharedRoot);
  const resolvidos = lerResolvidos(sharedRoot);
  const porId = new Map();
  for (const arq of arquivos) {
    let invalidos = 0;
    for (const it of arq.itens) {
      const id = it && texto(it.id, 120);
      if (!id || id.startsWith("ao-vivo-") || !texto(it.titulo)) { invalidos++; continue; }
      const tipoLido = semAcento(texto(it.tipo, 20));
      const tipo = TIPOS.includes(tipoLido) ? tipoLido : "acao";
      const urg = semAcento(texto(it.urgencia, 10));
      const acao = it.acao && typeof it.acao === "object" ? it.acao : {};
      const item = {
        id, tipo, urgencia: urg in URGENCIA ? urg : "media", titulo: texto(it.titulo),
        bots: (Array.isArray(it.bots) ? it.bots : []).map((b) => texto(b, 60)).filter(Boolean),
        relatorio: relatorio(sharedRoot, it.arquivo),
        url: linkSeguro(acao.url), passos: texto(acao.passos, 600),
        statusBot: semAcento(texto(it.status, 20)) === "feito" ? "feito" : "aberto",
        fontes: [arq.nome], dono: arq.bot, aoVivo: false,
        // data do item (se o bot gravou) ou do arquivo: o balão mostra "há X min"
        desde: dataValida(it.desde || it.criadoEm || it.data) || dataValida(arq.atualizadoEm),
      };
      if (!item.bots.length) item.bots = [arq.bot];
      const antes = porId.get(id);
      if (antes) {
        antes.bots = [...new Set([...antes.bots, ...item.bots])];
        antes.fontes.push(arq.nome);
        if (!antes.url && item.url) antes.url = item.url;
        if (!antes.passos && item.passos) antes.passos = item.passos;
        if (!antes.relatorio && item.relatorio) antes.relatorio = item.relatorio;
        if (item.statusBot === "aberto") antes.statusBot = "aberto";   // só some se todos os donos disserem feito
        continue;
      }
      porId.set(id, item);
    }
    if (invalidos) avisos.push(`${arq.nome}: ${invalidos} item(ns) sem id ou título, ignorado(s)`);
  }

  const itens = [...porId.values()].map((it) => {
    const r = resolvidos.get(it.id);
    const feitoPor = it.statusBot === "feito" ? "bot" : r ? "painel" : null;
    return { ...it, feito: !!feitoPor, feitoPor, feitoEm: r ? r.em : null };
  });

  // Esperas ao vivo: um bot parado esperando o usuário agora (aprovação, resposta ou navegador).
  for (const b of bots || []) {
    if (!b.waitingFor) continue;
    itens.push({
      id: `ao-vivo-${b.id}`, tipo: WAIT_TIPO[b.waitingFor] || "pergunta", urgencia: "alta",
      titulo: `${b.name} ${WAIT_TEXTO[b.waitingFor] || "espera você"} agora`, bots: [b.name], relatorio: null, url: null,
      passos: `Abra o OpenBot e responda no chat de ${b.name}.`, fontes: ["ao vivo"], dono: b.name, aoVivo: true,
      desde: b.since || null, feito: false, feitoPor: null, feitoEm: null, statusBot: "aberto",
    });
  }

  itens.sort((a, b) => Number(a.feito) - Number(b.feito) || TIPOS.indexOf(a.tipo) - TIPOS.indexOf(b.tipo)
    || Number(b.aoVivo) - Number(a.aoVivo) || URGENCIA[a.urgencia] - URGENCIA[b.urgencia]);
  const abertos = itens.filter((i) => !i.feito);
  const porTipo = Object.fromEntries(TIPOS.map((t) => [t, abertos.filter((i) => i.tipo === t).length]));
  return {
    lidoEm: new Date().toISOString(), avisos,
    arquivos: arquivos.map((a) => ({ nome: a.nome, bot: a.bot, itens: a.itens.length, atualizadoEm: a.atualizadoEm })),
    contagem: { abertos: abertos.length, alta: abertos.filter((i) => i.urgencia === "alta").length,
      aoVivo: abertos.filter((i) => i.aoVivo).length, feitos: itens.length - abertos.length, porTipo },
    itens,
  };
}

/** Marca (feito=true) ou desmarca um item no _resolvidos.json. Só aceita id de item de arquivo que existe agora. */
function marcar(sharedRoot, id, feito) {
  const atuais = lerPendencias(sharedRoot, []).itens;
  if (!atuais.some((i) => i.id === id)) return { ok: false, error: "item não existe" };
  const mapa = lerResolvidos(sharedRoot);
  if (feito) mapa.set(id, { id, em: new Date().toISOString() });
  else mapa.delete(id);
  gravarResolvidos(sharedRoot, mapa);
  return { ok: true };
}

/** Texto do relatório de um item (só arquivos dentro da pasta da equipe, até 300 KB). */
function lerRelatorio(sharedRoot, id) {
  const it = lerPendencias(sharedRoot, []).itens.find((i) => i.id === id);
  if (!it || !it.relatorio) return { ok: false, error: "item sem relatório" };
  if (!it.relatorio.existe) return { ok: false, error: "arquivo não existe", path: it.relatorio.abs };
  const buf = fs.readFileSync(it.relatorio.abs);
  return { ok: true, path: it.relatorio.abs, texto: buf.subarray(0, 300 * 1024).toString("utf8"), cortado: buf.length > 300 * 1024 };
}

module.exports = { lerPendencias, marcar, lerRelatorio, TIPOS };
