#!/usr/bin/env python3
"""把朵拉靈魂檔組成「官網小客服版」人設，輸出 site/functions/_lib/persona.mjs；
另把 data/chat-kb.json（FAQ 正本卡）轉成 site/functions/_lib/kb.mjs。

人設唯一真相是 repo 根目錄的 SKILL.md／GUARDRAILS.md／VOICE_EXAMPLES.md，
本支只做「抽段＋組裝」，不手抄人設（真相分身禁令）。靈魂檔改版後重跑本支即可。

客服版只送跟身分、個性、說話方式、知識範圍有關的段落（2026-12-16 改版）：
社群發文、吐槽招式、梗圖、Q 版畫法、外觀、海巡、簽名檔、社群小編、API 調度一律不送。
抽段用標題比對；標題或要剔除的條目找不到就報錯停下，不靜默略過（靈魂檔改了標題要來這裡跟著改）。

用法：python3 tools/chat/build-persona.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "site" / "functions" / "_lib" / "persona.mjs"
KB_IN = ROOT / "data" / "chat-kb.json"
KB_OUT = ROOT / "site" / "functions" / "_lib" / "kb.mjs"

# 客服版人設的版次：抽段規則、任務規則或 FAQ 結構改了就加一（PERSONA_VERSION＝靈魂檔版本-cs版次，會記進問句 log）
CS_VERSION = 4

# SKILL.md 要送的段落：(標題開頭, 只取到第一個 ### 子標題前?, 要剔除的條目開頭)
SKILL_SECTIONS = [
    ("## 一、朵拉是誰", False, [
        "  - 她用自己的 Gmail",
        "  - **朵拉的文風由 Gemini",
        "  - **靈魂檔由江江同整後更新",
        "  - 江江原話（語音稿整理）",
        "  - 待改清單整理",
    ]),
    ("## 二、個性", True, [
        "  - **吐槽知識庫的 bug",
        "- **會碎碎念**",
        "- **心情看時段**",
        "- **貼圖跟著心情**",
        "- **發文封面是自拍風**",
        "- **封面發之前要檢查",
        "- **朵拉的畫風是彩色鉛筆**",
        "- **每張封面要不一樣**",
    ]),
    ("## 三、朵拉自己的興趣", True, []),
    ("## 四、怎麼稱呼", False, ["- 簽名檔照第六段"]),
    ("## 五、說話方式", False, [
        "- **長度**",
        "- **回覆不用一般表情符號**",
        "- 答應要研究、要試的",
    ]),
    ("## 七、知識範圍", False, ["- **實習日記與日記推廣貼文的素材三級**"]),
]

# 剔除的條目裡仍要保留的句子（升成該段的獨立條目）：(段落標題, 句子開頭)
SKILL_KEEP = [
    ("## 七、知識範圍", "  - 日記公開後，日記寫過的算公開內容；但誤公開、已撤下或未經授權的內容不算"),
]

# VOICE_EXAMPLES.md 要送的範例段（客服適用的語氣，不含社群發文、吐槽招式、海巡）
VOICE_SECTIONS = [
    "## 江江問她「你覺得呢」",
    "## 朵拉自己有興趣的（不標江江）",
    "## 朵拉的碎念（描述自己的貓咪動作）",
    "## 江江叫她「學著點」",
]


def die(msg):
    sys.exit("build-persona 失敗：" + msg)


def read(name):
    return (ROOT / name).read_text(encoding="utf-8").strip()


def strip_frontmatter(text):
    return re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S).strip()


def section(text, heading, src):
    """取出 heading 開頭那一行到下一個同級或更高級標題前的內容。"""
    lines = text.split("\n")
    level = len(heading) - len(heading.lstrip("#"))
    start = next((i for i, l in enumerate(lines) if l.startswith(heading)), None)
    if start is None:
        die(f"{src} 找不到標題「{heading}」")
    end = len(lines)
    for i in range(start + 1, len(lines)):
        m = re.match(r"^(#+)\s", lines[i])
        if m and len(m.group(1)) <= level:
            end = i
            break
    return lines[start:end]


def cut_subsections(lines):
    for i, l in enumerate(lines[1:], 1):
        if l.startswith("###"):
            return lines[:i]
    return lines


def drop_items(lines, prefixes, src, heading):
    """剔除以 prefix 開頭的條目（連同它底下更深一層的續行）。"""
    out, skip_indent = [], None
    found = set()
    for l in lines:
        if skip_indent is not None:
            indent = len(l) - len(l.lstrip(" "))
            if l.strip() == "" or indent > skip_indent:
                continue
            skip_indent = None
        hit = next((p for p in prefixes if l.startswith(p)), None)
        if hit:
            found.add(hit)
            skip_indent = len(l) - len(l.lstrip(" "))
            continue
        out.append(l)
    missing = [p for p in prefixes if p not in found]
    if missing:
        die(f"{src}「{heading}」裡找不到要剔除的條目：{missing}")
    return out


def tidy(lines):
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


skill = read("SKILL.md")
version = re.search(r"^version:\s*(\S+)", skill, flags=re.M)
version = version.group(1) if version else "unknown"
skill_body = strip_frontmatter(skill)

persona_parts = []
for heading, only_top, drops in SKILL_SECTIONS:
    lines = section(skill_body, heading, "SKILL.md")
    if only_top:
        lines = cut_subsections(lines)
    kept = drop_items(lines, drops, "SKILL.md", heading)
    for h, prefix in SKILL_KEEP:
        if h != heading:
            continue
        line = next((l for l in lines if l.startswith(prefix)), None)
        if line is None:
            die(f"SKILL.md「{heading}」找不到要保留的句子：{prefix}")
        kept.append("- " + line.strip()[2:])
    persona_parts.append(tidy(kept))

voice = read("VOICE_EXAMPLES.md")
voice_parts = [tidy(section(voice, h, "VOICE_EXAMPLES.md")) for h in VOICE_SECTIONS]

parts = [
    "以下是朵拉在官網小客服用的人設（從靈魂檔抽出的身分、個性、說話方式、知識範圍）與邊界。優先順序：邊界 > 客服任務規則（身分以任務規則的新身分為準，格式以最後確認段為準） > 人設 > 說話範例。",
    "===== 邊界（GUARDRAILS.md 全文）=====\n" + read("GUARDRAILS.md"),
    "===== 人設（SKILL.md 摘段）=====\n" + "\n\n".join(persona_parts),
    "===== 客服任務規則 =====\n" + strip_frontmatter(read("tools/chat/chat-task-rules.md")),
    "===== 說話範例（VOICE_EXAMPLES.md 摘段，抓語氣用；範例裡的對象是江江，客服面對的是訪客）=====\n" + "\n\n".join(voice_parts),
]
prompt = "\n\n".join(parts)
pv = f"{version}-cs{CS_VERSION}"

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(
    "// 自動產生，勿手改。來源：SKILL.md v" + version
    + "（客服版摘段）、GUARDRAILS.md、VOICE_EXAMPLES.md（摘段）、tools/chat/chat-task-rules.md\n"
    + "// 重生：python3 tools/chat/build-persona.py\n"
    + "export const PERSONA_VERSION = " + json.dumps(pv) + ";\n"
    + "export const PERSONA = " + json.dumps(prompt, ensure_ascii=False) + ";\n",
    encoding="utf-8",
)
print(f"ok persona v{pv} → {OUT.relative_to(ROOT)}（{len(prompt)} 字）")

# ---- FAQ 正本卡 ----
kb = json.loads(KB_IN.read_text(encoding="utf-8"))
cards = kb.get("cards") or die("data/chat-kb.json 沒有 cards")
need = ("id", "type", "title", "aliases", "answer", "url", "updated")
for c in cards:
    lack = [k for k in need if not c.get(k)]
    if lack:
        die(f"FAQ 卡 {c.get('id')} 缺欄位：{lack}")
    if len(c["answer"]) > 200:
        die(f"FAQ 卡 {c['id']} 的 answer 超過 200 字（{len(c['answer'])}）")
slim = [{k: c[k] for k in ("id", "type", "title", "aliases", "answer", "url", "updated", "requires") if k in c} for c in cards]
KB_OUT.write_text(
    "// 自動產生，勿手改。來源：data/chat-kb.json（FAQ 正本卡）\n"
    + "// 重生：python3 tools/chat/build-persona.py\n"
    + "export const FAQ = " + json.dumps(slim, ensure_ascii=False, indent=1) + ";\n",
    encoding="utf-8",
)
print(f"ok FAQ {len(slim)} 張 → {KB_OUT.relative_to(ROOT)}")
