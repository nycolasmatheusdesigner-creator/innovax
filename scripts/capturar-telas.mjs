// Capturas para comparação visual com as referências (desktop e celular).
// Uso: node scripts/capturar-telas.mjs <pasta-saida> <url> [url...]
// Login opcional: CAPTURA_EMAIL e CAPTURA_SENHA no ambiente.
import { chromium } from "playwright-core";

const [saida, ...urls] = process.argv.slice(2);
if (!saida || urls.length === 0) {
  console.error("Uso: node scripts/capturar-telas.mjs <pasta-saida> <url> [url...]");
  process.exit(1);
}

const TELAS = [
  { nome: "1440", viewport: { width: 1440, height: 900 } },
  { nome: "1280", viewport: { width: 1280, height: 800 } },
  { nome: "390", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

const navegador = await chromium.launch({ channel: "chrome" });
for (const tela of TELAS) {
  const contexto = await navegador.newContext(tela);
  const pagina = await contexto.newPage();
  if (process.env.CAPTURA_EMAIL) {
    const base = new URL(urls.find((u) => u.startsWith("http")) ?? "http://localhost:3000").origin;
    await pagina.goto(`${base}/login`);
    await pagina.fill("#email", process.env.CAPTURA_EMAIL);
    await pagina.fill("#senha", process.env.CAPTURA_SENHA ?? "");
    await pagina.click("button[type=submit]");
    await pagina.waitForURL("**/painel");
  }
  for (const url of urls) {
    await pagina.goto(url, { waitUntil: "networkidle" });
    const nome = url.replace(/^.*\/\/[^/]+\/?/, "").replace(/[^a-z0-9]+/gi, "-").replace(/-+$/, "") || "inicio";
    const arquivo = `${saida}/${nome.slice(-60)}-${tela.nome}.png`;
    await pagina.screenshot({ path: arquivo, fullPage: true });
    const largura = await pagina.evaluate(() => document.documentElement.scrollWidth);
    console.log(`${arquivo}${largura > tela.viewport.width ? `  ⚠ rolagem horizontal (${largura}px)` : ""}`);
  }
  await contexto.close();
}
await navegador.close();
