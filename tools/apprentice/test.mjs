// 拜師日記權限測試：node --test tools/apprentice/test.mjs（全部假資料，不連網、不碰線上資料庫）
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { handleApprentice } from "../../site/functions/_lib/apprentice.mjs";

const O = "https://preview.test", b64 = (x) => Buffer.from(x).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };

function d1() {  // 用 node 內建 SQLite 模擬 D1 介面
  const s = new DatabaseSync(":memory:"); s.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  const prepare = (sql) => { let a = []; const st = s.prepare(sql); return { bind(...v) { a = v; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a).map((r) => ({ ...r })) }; }, async run() { return { meta: { changes: Number(st.run(...a).changes) } }; } }; };
  return { raw: s, prepare, batch: async (l) => { for (const x of l) await x.run(); } };
}
function site(extra = {}) {
  const env = { APPRENTICE_DB: d1(), APPRENTICE_SECRET: "x".repeat(40), APPRENTICE_ADMIN_EMAILS: "boss@example.com", APPRENTICE_GOOGLE_ID: "cid", APPRENTICE_GOOGLE_SECRET: "fake", ...extra };
  const call = async (action, { cookie = "", body, headers, q = "", fetch, now } = {}) => {
    const request = new Request(`${O}/api/apprentice/${action}${q}`, body !== undefined ? { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: headers || { origin: O, "x-dora-apprentice": "1", cookie } } : { headers: { cookie } });
    const r = await handleApprentice({ request, env }, action, { fetch, now });
    return { status: r.status, h: r.headers, d: r.status === 302 ? null : await r.json() };
  };
  // 走完整 Google 登入流程（Google 端用假的簽章金鑰代替）
  const signin = async (email, tweak = {}) => {
    const a = await call("login"), to = new URL(a.h.get("location")), flow = a.h.getSetCookie()[0].split(";")[0];
    const claims = { iss: "https://accounts.google.com", aud: "cid", exp: Date.now() / 1000 + 600, nonce: to.searchParams.get("nonce"), email, email_verified: true, ...tweak.claims };
    const m = b64(JSON.stringify({ alg: "RS256", kid: "k1" })) + "." + b64(JSON.stringify(claims));
    const sig = b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, Buffer.from(m))));
    const fetch = async (u) => Response.json(String(u).includes("certs") ? { keys: [jwk] } : { id_token: m + "." + (tweak.sig || sig) });
    const r = await call("callback", { cookie: tweak.cookie ?? flow, q: `?code=c&state=${tweak.state ?? to.searchParams.get("state")}`, fetch, now: tweak.now });
    const sess = r.h.getSetCookie().find((c) => c.startsWith("__Host-dora_ap="));
    return { to: r.h.get("location"), cookie: sess ? sess.split(";")[0] : "", raw: sess };
  };
  return { env, call, signin };
}
async function ready() {
  const s = site(), boss = (await s.signin("Boss@Example.com")).cookie;
  const add = (role, name, email) => s.call("member", { cookie: boss, body: { role, name, topic: "", email } });
  await add("teacher", "老師甲", "a@example.com"); await add("teacher", "老師乙", "b@example.com");
  const ms = (await add("writer", "小編", "w@example.com")).d.members;
  const id = (n) => ms.find((m) => m.name === n).id;
  const c = { boss, a: (await s.signin("a@example.com")).cookie, b: (await s.signin("b@example.com")).cookie, w: (await s.signin("w@example.com")).cookie };
  const note = (who, t, extra = {}) => s.call("note", { cookie: c[who], body: { memberId: id(t), learned: t + "學到", retell: t + "重講", ask: t + "想問", ...extra } });
  return { ...s, c, id, note };
}

test("沒登入、亂編 cookie、過期登入都看不到", async () => {
  const s = await ready(); await s.note("w", "老師甲");
  for (const cookie of ["", "__Host-dora_ap=" + "A".repeat(43)]) assert.deepEqual((await s.call("me", { cookie })).d, { role: null });
  assert.deepEqual((await s.call("me", { cookie: s.c.boss, now: Date.now() + 31 * 864e5 })).d, { role: null });
  assert.equal((await s.call("note", { body: {} })).status, 401);
});
test("甲看不到乙的，江江看全部，草稿老師看不到", async () => {
  const s = await ready(); await s.note("w", "老師甲"); const { notes } = (await s.note("w", "老師乙")).d;
  assert.equal((await s.call("me", { cookie: s.c.a })).d.notes.length, 0);
  for (const n of notes) assert.equal((await s.call("show", { cookie: s.c.boss, body: { id: n.id, rev: n.rev } })).status, 200);
  const a = JSON.stringify((await s.call("me", { cookie: s.c.a })).d), b = JSON.stringify((await s.call("me", { cookie: s.c.b })).d);
  assert.ok(a.includes("老師甲學到") && !a.includes("乙")); assert.ok(b.includes("老師乙學到") && !b.includes("甲"));
  assert.equal((await s.call("me", { cookie: s.c.boss })).d.notes.length, 2);
});
test("每個身分只能做自己的事", async () => {
  const s = await ready(); const n = (await s.note("w", "老師甲")).d.notes[0];
  for (const who of ["a", "b"]) for (const act of ["note", "show", "hide", "member"]) assert.equal((await s.call(act, { cookie: s.c[who], body: { id: n.id, rev: 1 } })).status, 403);
  for (const act of ["show", "hide", "member"]) assert.equal((await s.call(act, { cookie: s.c.w, body: { id: n.id, rev: 1 } })).status, 403);
  assert.ok(!("members" in (await s.call("me", { cookie: s.c.w })).d));
});
test("朵拉只能寫江江指定的老師", async () => {
  const s = await ready();
  assert.equal((await s.note("w", "老師甲", { memberId: "nobody" })).status, 403);
  assert.equal((await s.note("w", "老師甲", { memberId: s.id("小編") })).status, 403);
  await s.call("member", { cookie: s.c.boss, body: { id: s.id("老師甲"), name: "老師甲", active: 0 } });
  assert.equal((await s.note("w", "老師甲")).status, 403);
  assert.deepEqual((await s.call("me", { cookie: s.c.w })).d.teachers.map((t) => t.name), ["老師乙"]);
});
test("停用後，已登入的人馬上看不到", async () => {
  const s = await ready(); assert.equal((await s.call("me", { cookie: s.c.a })).d.role, "teacher");
  await s.call("member", { cookie: s.c.boss, body: { id: s.id("老師甲"), name: "老師甲", active: 0 } });
  assert.deepEqual((await s.call("me", { cookie: s.c.a })).d, { role: null });
});
test("換信箱後，舊信箱馬上失效", async () => {
  const s = await ready(); await s.call("member", { cookie: s.c.boss, body: { id: s.id("老師甲"), name: "老師甲", active: 1, email: "a2@example.com" } });
  assert.deepEqual((await s.call("me", { cookie: s.c.a })).d, { role: null });
  assert.equal((await s.call("me", { cookie: (await s.signin("a2@example.com")).cookie })).d.name, "老師甲");
  assert.equal((await s.call("member", { cookie: s.c.boss, body: { id: s.id("老師乙"), name: "老師乙", active: 1, email: "a2@example.com" } })).status, 409);
});
test("放行後再改會退回草稿；舊版本不能放行", async () => {
  const s = await ready(); const n = (await s.note("w", "老師甲")).d.notes[0];
  await s.call("show", { cookie: s.c.boss, body: { id: n.id, rev: 1 } });
  assert.equal((await s.note("w", "老師甲", { id: n.id, rev: 1, learned: "改過" })).status, 200);
  assert.equal((await s.call("me", { cookie: s.c.a })).d.notes.length, 0);
  assert.equal((await s.call("show", { cookie: s.c.boss, body: { id: n.id, rev: 1 } })).status, 409);
  assert.equal((await s.call("show", { cookie: s.c.boss, body: { id: n.id, rev: 2 } })).status, 200);
});
test("不在名單的人登不進來，也不留資料", async () => {
  const s = await ready(), before = s.env.APPRENTICE_DB.raw.prepare("SELECT count(*) c FROM sessions").get().c;
  const r = await s.signin("stranger@example.com"); assert.equal(r.cookie, ""); assert.equal(r.to, "/apprentice/?r=no");
  assert.equal(s.env.APPRENTICE_DB.raw.prepare("SELECT count(*) c FROM sessions").get().c, before);
});
test("假的 Google 回應全部擋下", async () => {
  const s = await ready();
  for (const t of [{ sig: b64(new Uint8Array(256)) }, { state: "wrong" }, { cookie: "" }, { now: Date.now() + 11 * 6e4 }, ...[{ aud: "other" }, { iss: "https://evil.test" }, { nonce: "n" }, { exp: 1 }, { email_verified: false }].map((claims) => ({ claims }))])
    assert.equal((await s.signin("boss@example.com", t)).cookie, "", JSON.stringify(t));
});
test("別的網站不能代送；登出後失效；cookie 有上鎖", async () => {
  const s = await ready();
  for (const headers of [{ cookie: s.c.boss, origin: "https://evil.test", "x-dora-apprentice": "1" }, { cookie: s.c.boss, origin: O }, { cookie: s.c.boss, "x-dora-apprentice": "1" }]) assert.equal((await s.call("member", { headers, body: {} })).status, 403);
  assert.match((await s.signin("boss@example.com")).raw, /HttpOnly; Secure; SameSite=Lax/);
  await s.call("logout", { cookie: s.c.b, body: {} }); assert.deepEqual((await s.call("me", { cookie: s.c.b })).d, { role: null });
});
test("沒設定好就整個關閉；空白、太長、壞格式擋下；資料庫沒有信箱原文", async () => {
  assert.equal((await site({ APPRENTICE_SECRET: "short" }).call("me")).status, 503);
  const s = await ready();
  for (const learned of ["", " ", "長".repeat(4001)]) assert.equal((await s.note("w", "老師甲", { learned })).status, 400);
  for (const body of ["{", "null"]) assert.equal((await s.call("note", { cookie: s.c.w, body })).status, 400);
  assert.ok(!JSON.stringify(s.env.APPRENTICE_DB.raw.prepare("SELECT * FROM members").all()).includes("example.com"));
});
