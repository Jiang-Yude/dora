#!/usr/bin/env node
// 小客服離線測試：把 fetch 換成假的，不打真 API。
// 量送出去的 system prompt 長度，列出各題命中的 FAQ 與文件。
// 用法：node tools/chat/test-prompt.mjs [--show 題號]
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, "../../site");
const { handleChat } = await import(pathToFileURL(path.join(SITE, "functions/_lib/chat-core.mjs")).href);

const QUESTIONS = [
  "AI 小編是什麼", "AI 客服是什麼", "你可以說一下 Claude API 多少錢嗎", "朵拉是誰", "朵拉日報在講什麼", "最新一期日報", "朵拉現在在做什麼", "怎麼找江江合作",
  "江江是誰", "朵拉用什麼做的", "咪卡是誰", "第三篇日記在講什麼", "11/20 的日報",
  "2025-11-26 的日報", "Claude API 價格", "第 3 期日報", "Claude API 多少錢", "多少錢",
  "第 99 期日報", "11/26 和 11/20 的日報", "你知道 Claude API 多少錢嗎", "朵拉的合作怎麼收費",
  "11/26、11/20、11/22、10/15 的日報", "你可以說一下 Claude API 多少錢嗎", "你們的服務怎麼收費",
];

let captured = null;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://api.anthropic.com/")) {
    captured = JSON.parse(init.body);
    return new Response(JSON.stringify({ content: [{ type: "text", text: "測試回覆" }], stop_reason: "end_turn" }), { status: 200 });
  }
  throw new Error("unexpected fetch " + url);
};
const env = {
  ANTHROPIC_API_KEY: "test-not-a-real-key",
  ASSETS: { fetch: async (u) => new Response(await readFile(path.join(SITE, new URL(u).pathname))) },
};
const show = process.argv.includes("--show") ? Number(process.argv[process.argv.indexOf("--show") + 1]) : 0;
// 多輪追問：上一輪問句要一起檢索
const CASES = [...QUESTIONS.map((q) => [{ role: "user", text: q }]),
  [{ role: "user", text: "咪卡是誰" }, { role: "bot", text: "咪卡是江江知識官網的 AI 助教" }, { role: "user", text: "那萊卡呢" }],
  [{ role: "user", text: "朵拉的合作怎麼收費" }, { role: "bot", text: "合作和報價請找江江" }, { role: "user", text: "那今天天氣如何" }]];
let n = 0;
for (const messages of process.argv.includes("--no-index") ? [] : CASES) {
  n += 1;
  const q = messages.map((m) => m.role === "user" ? m.text : "→").join(" ");
  captured = null;
  // 每題換一個假 IP，避開每分鐘 20 題的限流
  const req = new Request("http://local/api/dora-chat", { method: "POST", headers: { "cf-connecting-ip": "test-" + n }, body: JSON.stringify({ messages, page: "/" }) });
  await handleChat({ request: req, env });
  const sys = captured.system.map((b) => b.text);
  const persona = sys[0].length, ctx = sys[1].length;
  const faq = [...sys[1].matchAll(/^【FAQ】(.+)$/gm)].map((m) => m[1]);
  const docs = [...sys[1].matchAll(/^### (.+?)（(\/[^，）]*)/gm)].map((m) => m[2]);
  console.log(`${n}. ${q}｜人設 ${persona} 字＋站內資料 ${ctx} 字＝${persona + ctx}｜FAQ：${faq.join("、") || "無"}｜文件：${docs.join("、") || "無"}`);
  const note = (sys[1].match(/^注意：.+$/m) || [""])[0];
  if (note) console.log("   " + note);
  if (show === n) console.log(sys[1]);
}
// 來源標記兩個網址要出兩張卡，回覆不能殘留 << >>
if (!process.argv.includes("--no-index")) {
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: "text", text: "朵拉有兩位前輩\n日報也有寫\n<<來源:/blog/02-seniors.html,/daily/2026-11-26/>>" }] }), { status: 200 });
  const req = new Request("http://local/api/dora-chat", { method: "POST", headers: { "cf-connecting-ip": "test-src" }, body: JSON.stringify({ messages: [{ role: "user", text: "咪卡是誰" }] }) });
  const out = await (await handleChat({ request: req, env })).json();
  console.log(`來源標記：${out.sources.length} 張卡（${out.sources.map((x) => x.url).join("、")}）｜殘留 <<>>：${/<<|>>/.test(out.reply) ? "有" : "無"}`);
}
// 索引讀不到：不能說「那天沒出刊」（另開行程跑，避開索引快取：node tools/chat/test-prompt.mjs --no-index）
if (process.argv.includes("--no-index")) {
  captured = null;
  const bad = { ...env, ASSETS: { fetch: async () => new Response("x", { status: 500 }) } };
  const req = new Request("http://local/api/dora-chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", text: "11/20 的日報（索引讀不到）" }] }) });
  await handleChat({ request: req, env: bad });
  console.log("索引讀不到：" + ((captured.system[1].text.match(/^注意：.+$/m) || ["（無注意行）"])[0]));
}
