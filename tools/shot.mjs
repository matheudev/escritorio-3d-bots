// Fotos da página, para o agente conferir a aparência sem depender de alguém olhar. Opcional.
// Precisa de:  npm i -D puppeteer-core   e do Chrome instalado (ou a variável CHROME_PATH com o caminho dele).
// Uso:  node tools/shot.mjs <url> <pastaSaida> '<json de passos>' [LARGURAxALTURA]
//   passo: { "name": "foto", "js": "window.__office.go('geral')", "wait": 900 }
//   roda `js` na página, espera `wait` ms e grava <name>.png; o valor devolvido por `js` é impresso.
// Exemplo:  node tools/shot.mjs http://127.0.0.1:4317/ tools/out '[{"name":"geral","js":"window.__office.go(\"geral\")"}]'
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const [url, outDir, stepsArg, size = "1440x900"] = process.argv.slice(2);
if (!url || !outDir || !stepsArg) { console.error("uso: node tools/shot.mjs <url> <pastaSaida> '<json de passos>' [LARGURAxALTURA]"); process.exit(2); }
const steps = JSON.parse(stepsArg.startsWith("@") ? fs.readFileSync(stepsArg.slice(1), "utf8") : stepsArg);
const [w, h] = size.split("x").map(Number);
const chrome = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
if (!chrome) { console.error("Chrome não encontrado: defina CHROME_PATH"); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath: chrome, headless: "new",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${w},${h}`, "--hide-scrollbars"],
  defaultViewport: { width: w, height: h, deviceScaleFactor: 1 } });
const page = await browser.newPage();
const logs = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url, { waitUntil: "load" });
await page.waitForFunction("window.__office && window.__office.ready", { timeout: 60000 }).catch((e) => logs.push(`[ready] ${e.message}`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
for (const s of steps) {
  let res;
  if (s.js) res = await page.evaluate(s.js).catch((e) => `ERR ${e.message}`);
  await sleep(s.wait ?? 900);
  if (s.name) await page.screenshot({ path: path.join(outDir, `${s.name}.png`) });
  if (res !== undefined) console.log(`${s.name || "js"}: ${typeof res === "string" ? res : JSON.stringify(res)}`);
}
if (logs.length) console.log("CONSOLE:\n" + logs.slice(0, 40).join("\n"));
await browser.close();
