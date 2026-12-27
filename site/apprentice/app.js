// 朵拉拜師日記前端。畫面只畫後端給的東西；誰能看什麼由 /api/apprentice/ 決定，不靠這裡隱藏。
{
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const PARTS = [["learned", "今天學到什麼"], ["retell", "用自己的話重講一次"], ["ask", "下次想再問什麼"]];
  // 內容一律當純文字放進頁面，不當 HTML
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
  const day = (t) => new Date(t).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "long", day: "numeric" });

  async function api(action, body) {
    const opt = body ? { method: "POST", headers: { "content-type": "application/json", "x-dora-apprentice": "1" }, body: JSON.stringify(body) } : {};
    const r = await fetch("/api/apprentice/" + action, { ...opt, cache: "no-store" });
    const d = await r.json().catch(() => ({ error: "連不上，等一下再試" }));
    if (!r.ok) throw Object.assign(new Error(d.error || "連不上，等一下再試"), { status: r.status });
    return d;
  }
  const button = (label, cls, fn) => {
    const b = el("button", { type: "button", className: "btn " + cls, textContent: label });
    b.onclick = async () => {
      b.disabled = true;
      try { await fn(); } catch (e) { fail(b, e); } finally { b.disabled = false; }
    };
    return b;
  };
  function fail(near, e) {
    if (e.status === 401) return render({ role: null });
    const box = near.closest("form,.note") || app;
    box.querySelector(".err")?.remove();
    box.append(el("p", { className: "err", textContent: e.message }));
  }
  function form(fields, submit, send, hidden = {}) {
    const f = el("form");
    for (const [name, label, node] of fields) { node.name = name; node.id = "f-" + Math.random().toString(36).slice(2); f.append(el("label", { htmlFor: node.id, textContent: label }), node); }
    const b = el("button", { className: "btn blue", textContent: submit });
    f.append(el("div", { className: "row" }, b));
    f.onsubmit = async (ev) => {
      ev.preventDefault(); b.disabled = true;
      try { render(await send({ ...hidden, ...Object.fromEntries(new FormData(f)) })); } catch (e) { fail(b, e); } finally { b.disabled = false; }
    };
    return f;
  }
  const options = (list) => el("select", { required: true }, ...list.map(([value, textContent]) => el("option", { value, textContent })));
  const area = (value = "") => el("textarea", { value, required: true, maxLength: 4000 });
  const noteFields = (n = {}) => PARTS.map(([k, label]) => [k, label, area(n[k])]);

  function noteCard(n, role) {
    const c = el("article", { className: "note" });
    if (role !== "teacher") c.append(el("h3", { textContent: n.teacher + (n.topic ? "｜" + n.topic : "") }));
    c.append(el("small", { textContent: day(n.created) }));
    if (role !== "teacher") c.append(" ", el("span", { className: "tag" + (n.shown ? "" : " wait"), textContent: n.shown ? "老師看得到" : "草稿，等江江放行" }));
    for (const [k, label] of PARTS) c.append(el("h4", { textContent: label }), el("p", { textContent: n[k] }));
    if (role === "teacher") return c;
    const row = el("div", { className: "row" });
    if (role === "admin") row.append(n.shown
      ? button("收回，先不給看", "quiet", async () => render(await api("hide", { id: n.id, rev: n.rev })))
      : button("給老師看", "blue", async () => render(await api("show", { id: n.id, rev: n.rev }))));
    row.append(button("修改", "quiet", () => c.replaceWith(el("div", { className: "note" },
      el("p", { className: "hint", textContent: "存檔後會變回草稿，江江放行後老師才看得到。" }),
      form(noteFields(n), "存檔", (d) => api("note", d), { id: n.id, rev: n.rev })))));
    c.append(row);
    return c;
  }
  const notes = (d, title, empty) => el("section", {}, el("h2", { textContent: title }), ...(d.notes.length ? d.notes.map((n) => noteCard(n, d.role)) : [el("p", { textContent: empty })]));

  function write(teachers) {
    const s = el("section", {}, el("h2", { textContent: "寫一篇" }));
    if (!teachers.length) s.append(el("p", { textContent: "江江還沒指定老師。名單上有人，朵拉才能開始寫。" }));
    else s.append(form([["memberId", "跟誰學的", options(teachers.map((t) => [t.id, t.name + (t.topic ? "｜" + t.topic : "")]))], ...noteFields()], "存成草稿", (d) => api("note", d)));
    return s;
  }
  function members(list) {
    const s = el("section", {}, el("h2", { textContent: "名單" }), el("p", { className: "hint", textContent: "朵拉只能跟這裡的老師學。信箱存進去就看不到原文，填錯可以重填。" }));
    for (const m of list) {
      const save = (extra) => api("member", { id: m.id, name: m.name, topic: m.topic, active: m.active, ...extra });
      const c = el("div", { className: "note" }, el("h3", { textContent: m.name + (m.topic ? "｜" + m.topic : "") }),
        el("span", { className: "tag" + (m.active ? "" : " wait"), textContent: (m.role === "writer" ? "朵拉（寫日記）" : "老師") + (m.active ? "" : "，已停用") }));
      c.append(el("div", { className: "row" },
        button(m.active ? "停用，馬上看不到" : "重新啟用", "quiet", async () => render(await save({ active: m.active ? 0 : 1 }))),
        button("修改", "quiet", () => c.replaceWith(el("div", { className: "note" }, form([
          ["name", "名字", el("input", { value: m.name, required: true, maxLength: 30 })],
          ["topic", "教什麼", el("input", { value: m.topic, maxLength: 30 })],
          ["email", "換信箱（不換就留空）", el("input", { type: "email", autocomplete: "off" })]], "存檔", (d) => save(d)))))));
      s.append(c);
    }
    s.append(el("h3", { textContent: "加一個人" }), form([
      ["role", "身分", options([["teacher", "老師"], ["writer", "朵拉（寫日記）"]])],
      ["name", "名字", el("input", { required: true, maxLength: 30 })],
      ["topic", "教什麼（朵拉不用填）", el("input", { maxLength: 30 })],
      ["email", "Google 信箱", el("input", { type: "email", required: true, autocomplete: "off" })]], "加進名單", (d) => api("member", d)));
    return s;
  }
  function render(d) {
    $("login").hidden = !!d.role; $("logout").hidden = !d.role; $("msg").textContent = "";
    if (!d.role) return app.replaceChildren();
    if (d.role === "teacher") return app.replaceChildren(notes(d, d.name + "，這是朵拉跟你學到的", "朵拉還在消化，寫好就會放在這裡。"));
    if (d.role === "writer") return app.replaceChildren(write(d.teachers), notes(d, "寫過的", "還沒有筆記。"));
    app.replaceChildren(notes(d, "全部筆記", "還沒有筆記。"), members(d.members));
  }
  $("logout").onclick = async () => { try { render(await api("logout", {})); } catch (e) { $("msg").textContent = e.message; } };

  const why = { no: "這個帳號還看不到。只有對的人才看得到。", retry: "登入沒有完成，請再試一次。", soon: "登入還沒開放。" }[new URLSearchParams(location.search).get("r")];
  if (location.search) history.replaceState(null, "", "/apprentice/");
  api("me").then((d) => { render(d); if (!d.role && why) $("msg").textContent = why; }, (e) => { $("msg").textContent = e.status === 503 ? "還沒開放。" : e.message; });
}
