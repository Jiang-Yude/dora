// 朵拉拜師日記：Google 登入、名單、筆記（江江 2026-12-27）
// 本 repo 是公開的：師父名字、信箱、筆記內文一律只在 D1（綁定 APPRENTICE_DB），不寫進程式、測試檔、commit 訊息。
// 江江定的規則：名單由江江指定，朵拉只能跟名單上的人學；老師各看自己的，江江看全部。
//
// 設定（只放 Cloudflare，少一個就整個關閉，回 503）：
//   APPRENTICE_DB                 D1，獨立於小客服的 DORA_DB；資料表見 tools/apprentice/schema.sql
//   APPRENTICE_SECRET             32 字以上亂數：信箱雜湊、登入流程簽章
//   APPRENTICE_ADMIN_EMAILS       江江的 Google 信箱（逗號分隔）
//   APPRENTICE_GOOGLE_ID / APPRENTICE_GOOGLE_SECRET   朵拉站專用的 Google 登入設定，不跟江江官網共用
//   APPRENTICE_ENTRY              "on" 才在導覽列與首頁放入口（見 functions/_middleware.js）
//
// 路由（/api/apprentice/…）：GET login、callback、me；POST logout、note、show、hide、member
// 每次請求都重新查名單：移出名單立刻失效。登入寫法參考江江官網 cloudflare/member.mjs。

const SESSION_SEC = 30 * 24 * 3600;
const FLOW_SEC = 600;
const SESS = "__Host-dora_ap";
const FLOW = "__Host-dora_apf";
const PAGE = "/apprentice/";
const FIELD_MAX = 4000;
const ROLES = ["teacher", "writer"];
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

const enc = new TextEncoder();
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const rand = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const hmacKey = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const sign = async (secret, msg) => b64url(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg)));
const normEmail = (e) => String(e || "").trim().toLowerCase();
export const emailHash = (secret, email) => sign(secret, "email:" + normEmail(email));
export const sessionHash = (sid) => sha("sess:" + sid);

const BASE = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff" };
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...BASE, "content-type": "application/json; charset=utf-8", ...extra } });
const go = (location, cookies = []) => {
  const h = new Headers({ ...BASE, location });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
};
const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export function ready(env) {
  return !!(env.APPRENTICE_DB && String(env.APPRENTICE_SECRET || "").length >= 32 && env.APPRENTICE_ADMIN_EMAILS);
}
const loginReady = (env) => ready(env) && !!(env.APPRENTICE_GOOGLE_ID && env.APPRENTICE_GOOGLE_SECRET);

/* ── Google 身分驗證 ── */
let certs = { at: 0, keys: [] };
async function googleKeys(fetchImpl, now, force) {
  if (!force && certs.keys.length && now - certs.at < 3600e3) return certs.keys;
  const r = await fetchImpl(GOOGLE_CERTS, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("certs");
  certs = { at: now, keys: (await r.json()).keys || [] };
  return certs.keys;
}
export async function verifyIdToken(token, { clientId, nonce, fetchImpl, now }) {
  const p = String(token || "").split(".");
  if (p.length !== 3) throw new Error("format");
  const part = (s) => JSON.parse(new TextDecoder().decode(unb64(s)));
  const head = part(p[0]), body = part(p[1]);
  if (head.alg !== "RS256") throw new Error("alg");
  const find = (keys) => keys.find((k) => k.kid === head.kid);
  const jwk = find(await googleKeys(fetchImpl, now)) || find(await googleKeys(fetchImpl, now, true));
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64(p[2]), enc.encode(p[0] + "." + p[1])))) throw new Error("signature");
  if (!ISSUERS.includes(body.iss)) throw new Error("iss");
  if (body.aud !== clientId) throw new Error("aud");
  if (!(Number(body.exp) * 1000 > now)) throw new Error("exp");
  if (!nonce || body.nonce !== nonce) throw new Error("nonce");
  if (body.email_verified !== true || !body.email) throw new Error("email");
  return body;
}

/* ── 誰在看：admin（江江）、writer（朵拉）、teacher（老師）、null ── */
async function roleOf(env, eh) {
  const admins = String(env.APPRENTICE_ADMIN_EMAILS).split(",").map(normEmail).filter(Boolean);
  for (const a of admins) if ((await emailHash(env.APPRENTICE_SECRET, a)) === eh) return { role: "admin", id: "admin" };
  const m = await env.APPRENTICE_DB.prepare("SELECT id, name, role FROM members WHERE eh = ?1 AND active = 1").bind(eh).first();
  return m && ROLES.includes(m.role) ? m : null;
}
async function whoami(env, request, now) {
  const sid = readCookie(request, SESS);
  if (!/^[A-Za-z0-9_-]{43}$/.test(sid)) return null;
  const s = await env.APPRENTICE_DB.prepare("SELECT eh FROM sessions WHERE h = ?1 AND exp > ?2").bind(await sessionHash(sid), now).first();
  return s ? roleOf(env, s.eh) : null;
}

const NOTE_SQL = "SELECT n.id, n.member_id AS memberId, m.name AS teacher, m.topic, n.learned, n.retell, n.ask, n.shown, n.created, n.rev FROM notes n JOIN members m ON m.id = n.member_id";
async function view(env, me) {
  const db = env.APPRENTICE_DB;
  if (me.role === "teacher") {
    // 老師只拿得到「自己的、江江已放行的」；不回傳 id 以外的內部欄位，也不透露還有哪些人
    const { results } = await db.prepare("SELECT learned, retell, ask, created FROM notes WHERE member_id = ?1 AND shown = 1 ORDER BY created DESC").bind(me.id).all();
    return { role: "teacher", name: me.name, notes: results };
  }
  const notes = (await db.prepare(NOTE_SQL + " ORDER BY n.created DESC").all()).results;
  if (me.role === "writer") {
    const teachers = (await db.prepare("SELECT id, name, topic FROM members WHERE role = 'teacher' AND active = 1 ORDER BY created").all()).results;
    return { role: "writer", teachers, notes };
  }
  const members = (await db.prepare("SELECT id, name, topic, role, active FROM members ORDER BY created").all()).results;
  return { role: "admin", members, notes };
}

const text = (v, max) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, max + 1);
class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
function field(v, label, max, required = true) {
  const t = text(v, max);
  if (required && !t) throw new Bad(`「${label}」還沒填`);
  if (t.length > max) throw new Bad(`「${label}」最多 ${max} 字`);
  return t;
}

async function saveNote(env, body, now) {
  const db = env.APPRENTICE_DB;
  const learned = field(body.learned, "今天學到什麼", FIELD_MAX), retell = field(body.retell, "用自己的話重講一次", FIELD_MAX), ask = field(body.ask, "下次想再問什麼", FIELD_MAX);
  if (body.id) {
    // 改過的筆記一律退回草稿，江江重新放行老師才看得到新內容
    const r = await db.prepare("UPDATE notes SET learned = ?1, retell = ?2, ask = ?3, shown = 0, rev = rev + 1 WHERE id = ?4 AND rev = ?5 AND member_id IN (SELECT id FROM members WHERE role = 'teacher' AND active = 1)")
      .bind(learned, retell, ask, String(body.id), Number(body.rev)).run();
    if (!r.meta.changes) throw new Bad("這篇剛剛被改過，或這位老師已經不在名單上，請重新整理", 409);
    return;
  }
  const r = await db.prepare("INSERT INTO notes (id, member_id, learned, retell, ask, shown, created, rev) SELECT ?1, id, ?2, ?3, ?4, 0, ?5, 1 FROM members WHERE id = ?6 AND role = 'teacher' AND active = 1")
    .bind(rand(12), learned, retell, ask, now, String(body.memberId || "")).run();
  if (!r.meta.changes) throw new Bad("這位老師不在江江指定的名單上", 403);
}

async function saveMember(env, body, now) {
  const db = env.APPRENTICE_DB;
  const email = normEmail(body.email);
  if (email && !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) throw new Bad("信箱格式不對");
  const eh = email ? await emailHash(env.APPRENTICE_SECRET, email) : "";
  if (eh) {
    const own = await db.prepare("SELECT id FROM members WHERE eh = ?1").bind(eh).first();
    if (own && own.id !== body.id) throw new Bad("這個信箱已經在名單上了", 409);
  }
  const name = field(body.name, "名字", 30), topic = field(body.topic, "教什麼", 30, false);
  if (body.id) {
    const r = await db.prepare("UPDATE members SET name = ?1, topic = ?2, active = ?3, eh = CASE WHEN ?4 = '' THEN eh ELSE ?4 END WHERE id = ?5")
      .bind(name, topic, body.active ? 1 : 0, eh, String(body.id)).run();
    if (!r.meta.changes) throw new Bad("找不到這個人", 404);
    return;
  }
  if (!eh) throw new Bad("信箱還沒填");
  if (!ROLES.includes(body.role)) throw new Bad("身分不對");
  await db.prepare("INSERT INTO members (id, eh, name, topic, role, active, created) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)").bind(rand(12), eh, name, topic, body.role, now).run();
}

/* ── 登入 ── */
async function login(env, url, now) {
  const state = rand(), verifier = rand(48), nonce = rand(16);
  const flow = [state, verifier, nonce, now + FLOW_SEC * 1000].join(".");
  const q = new URLSearchParams({
    client_id: env.APPRENTICE_GOOGLE_ID, redirect_uri: url.origin + "/api/apprentice/callback", response_type: "code", scope: "openid email",
    state, nonce, code_challenge: await sha(verifier), code_challenge_method: "S256", prompt: "select_account",
  });
  return go(GOOGLE_AUTH + "?" + q, [cookie(FLOW, flow + "." + (await sign(env.APPRENTICE_SECRET, "flow:" + flow)), FLOW_SEC)]);
}
async function callback(env, request, url, now, fetchImpl) {
  const fail = (why) => go(PAGE + "?r=" + why, [cookie(FLOW, "", 0)]);
  const [state, verifier, nonce, exp, mac] = readCookie(request, FLOW).split(".");
  if (!mac) return fail("retry");
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(env.APPRENTICE_SECRET), unb64(mac), enc.encode("flow:" + [state, verifier, nonce, exp].join(".")));
  if (!ok || !(Number(exp) > now) || url.searchParams.get("state") !== state) return fail("retry");
  const code = url.searchParams.get("code");
  if (!code) return fail("retry");
  const cid = env.APPRENTICE_GOOGLE_ID, csec = env.APPRENTICE_GOOGLE_SECRET;
  const r = await fetchImpl(GOOGLE_TOKEN, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ code, client_id: cid, client_secret: csec, redirect_uri: url.origin + "/api/apprentice/callback", grant_type: "authorization_code", code_verifier: verifier }),
  });
  if (!r.ok) return fail("retry");
  const claims = await verifyIdToken((await r.json()).id_token, { clientId: cid, nonce, fetchImpl, now });
  const eh = await emailHash(env.APPRENTICE_SECRET, claims.email);
  if (!(await roleOf(env, eh))) return fail("no");  // 不在名單：什麼都不存
  const sid = rand();
  await env.APPRENTICE_DB.batch([
    env.APPRENTICE_DB.prepare("DELETE FROM sessions WHERE exp <= ?1").bind(now),
    env.APPRENTICE_DB.prepare("INSERT INTO sessions (h, eh, exp) VALUES (?1, ?2, ?3)").bind(await sessionHash(sid), eh, now + SESSION_SEC * 1000),
  ]);
  return go(PAGE, [cookie(SESS, sid, SESSION_SEC), cookie(FLOW, "", 0)]);
}

export async function handleApprentice({ request, env }, action, deps = {}) {
  const fetchImpl = deps.fetch || ((...a) => fetch(...a)), now = deps.now || Date.now(), url = new URL(request.url), db = env.APPRENTICE_DB;
  if (!ready(env)) return json({ error: "還沒開放" }, 503);
  try {
    if (request.method === "GET") {
      if (action === "login") return loginReady(env) ? await login(env, url, now) : go(PAGE + "?r=soon");
      if (action === "callback") {
        if (!loginReady(env)) return go(PAGE + "?r=soon");
        try { return await callback(env, request, url, now, fetchImpl); }
        catch (e) { console.error("apprentice callback", e?.message); return go(PAGE + "?r=retry", [cookie(FLOW, "", 0)]); }
      }
      if (action === "me") {
        const me = await whoami(env, request, now);
        return json(me ? await view(env, me) : { role: null });
      }
      return json({ error: "沒有這個功能" }, 404);
    }
    if (request.method !== "POST") return json({ error: "不支援" }, 405);
    if (request.headers.get("origin") !== url.origin || request.headers.get("x-dora-apprentice") !== "1") return json({ error: "來源不對" }, 403);
    if (action === "logout") {
      const sid = readCookie(request, SESS);
      if (sid) await db.prepare("DELETE FROM sessions WHERE h = ?1").bind(await sessionHash(sid)).run();
      return json({ role: null }, 200, { "set-cookie": cookie(SESS, "", 0) });
    }
    const me = await whoami(env, request, now);
    if (!me) return json({ error: "請先登入" }, 401);
    const allowed = { note: ["writer", "admin"], show: ["admin"], hide: ["admin"], member: ["admin"] }[action];
    if (!allowed) return json({ error: "沒有這個功能" }, 404);
    if (!allowed.includes(me.role)) return json({ error: "你沒有這個權限" }, 403);
    const raw = await request.text();
    if (raw.length > 40000) throw new Bad("內容太長", 413);
    let body; try { body = JSON.parse(raw); } catch { throw new Bad("格式不對"); }
    if (!body || typeof body !== "object") throw new Bad("格式不對");
    if (action === "note") await saveNote(env, body, now);
    if (action === "member") await saveMember(env, body, now);
    if (action === "show" || action === "hide") {
      // rev＝江江眼前看到的那一版；朵拉剛改過就擋下，避免放行沒看過的內容
      const r = await db.prepare("UPDATE notes SET shown = ?1 WHERE id = ?2 AND rev = ?3").bind(action === "show" ? 1 : 0, String(body.id), Number(body.rev)).run();
      if (!r.meta.changes) throw new Bad("這篇剛剛被改過，請重新整理再看一次", 409);
    }
    return json(await view(env, me));
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, e.status);
    console.error("apprentice", e?.message);
    return json({ error: "系統忙，等一下再試" }, 500);
  }
}
