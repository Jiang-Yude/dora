// 朵拉小客服掛載點：網頁送出時才把 widget 那一行插進 </body> 前，站上的 HTML 原檔一個字都不改
// （江江 2026-10-14：版面已微調好，只加客服、不要覆蓋原本的版面）。
// 開關在 _lib/chat-switch.mjs，前端按鈕與後端 API 一起開關，HTML 不用動。
import { siteChatOn } from "./_lib/chat-switch.mjs";
const TAG = '<script src="/dora-chat/dora-chat-loader.js?v=q2" defer></script>';  // 只插 2KB 載入器，按下才載完整版

// 拜師日記入口（江江 2026-12-27：大的明顯的入口，做成分頁）。APPRENTICE_ENTRY=on 才出現；用插入的，90 幾頁的 HTML 不用逐頁改。
const isApprentice = (path) => /^\/apprentice(\/|$)/.test(path);
const TAB = (here) => `<li><a href="/apprentice/" rel="nofollow"${here ? ' aria-current="page"' : ""}>拜師日記</a></li>`;
// 手機放不下五個分頁：改成兩排，LOGO 與搜尋一排、分頁一排，拜師日記才不會被切掉
const TAB_CSS = "<style>@media (max-width:560px){.dnav .dnav-in{height:auto;flex-wrap:wrap;gap:0 8px;padding-top:6px}.dnav .dnav-r{display:contents}.dnav ul{order:3;width:100%;justify-content:space-between}}</style>";
const HOME_CARD = `<section id="apprentice"><style>#apprentice .ap-door{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;background:#243040;color:#fff;border-radius:20px;padding:clamp(28px,5vw,52px);text-decoration:none}#apprentice h2{margin:0 0 8px;color:#fff;font-family:var(--sy-serif);font-size:clamp(32px,5vw,46px)}#apprentice p{margin:0;font-size:19px;color:#e6ebef}#apprentice .go{background:#ffd98a;color:#243040;font-weight:700;font-size:20px;border-radius:999px;padding:12px 28px}</style><div class="wrap"><a class="ap-door" href="/apprentice/" rel="nofollow"><span><h2>拜師日記</h2><p>朵拉的秘笈，還沒公開。只有對的人才看得到。</p></span><span class="go">打開看看</span></a></div></section>`;

export async function onRequest(context) {
  const res = await context.next();
  const path = new URL(context.request.url).pathname;
  const entry = context.env.APPRENTICE_ENTRY === "on" && (res.headers.get("content-type") || "").includes("text/html");
  if (isApprentice(path)) {  // 不插客服、不給收錄、不快取
    const r = new Response(res.body, res);
    r.headers.set("X-Robots-Tag", "noindex, nofollow");
    r.headers.set("Cache-Control", "no-store");
    r.headers.set("Referrer-Policy", "same-origin");
    if (!(r.headers.get("content-type") || "").includes("text/html")) return r;
    r.headers.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return entry ? new HTMLRewriter().on(".dnav ul", { element(el) { el.append(TAB(true), { html: true }); el.before(TAB_CSS, { html: true }); } }).transform(r) : r;
  }
  // 後台頁：不插客服、不給搜尋引擎收錄
  if (path.startsWith("/dora-chat/admin")) {
    const r = new Response(res.body, res);
    r.headers.set("X-Robots-Tag", "noindex, nofollow");
    r.headers.set("Cache-Control", "no-store");
    return r;
  }
  const widget = siteChatOn(context.env);
  // 關閉時：看過網站的人可能還拿到有按鈕的舊快取頁，所以載入器也換成空檔
  if (!widget && /^\/dora-chat\/dora-chat-(loader|widget)\.js$/.test(path)) {
    return new Response("/* 朵拉官網小客服休息中 */", { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
  }
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html") || (!widget && !entry)) return res;
  const rw = new HTMLRewriter();
  if (widget) rw.on("body", { element(el) { el.append(TAG, { html: true }); } });
  if (entry) {
    rw.on(".dnav ul", { element(el) { el.append(TAB(false), { html: true }); el.before(TAB_CSS, { html: true }); } });
    if (path === "/" || path === "/index.html") rw.on("section#find", { element(el) { el.before(HOME_CARD, { html: true }); } });
  }
  return rw.transform(res);
}
