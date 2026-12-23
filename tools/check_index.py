#!/usr/bin/env python3
"""合併前檢查：每篇日記、每期日報都要在三份索引裡（江江 2026-12-23，三家投票通過）。只讀檔，不改檔。
缺 search-index、sitemap、llms.txt 就失敗；別名庫缺頁只提醒，由江江跟 CC 同整時補。"""
import json, re, sys
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
SITE, BASE = ROOT / "site", "https://dora.aicat.fyi"
key = lambda u: re.sub(r"(/index)?\.html$", "", u.replace(BASE, "")).rstrip("/")
pages = ["/blog/" + f.stem for f in SITE.glob("blog/[0-9]*.html")]
pages += ["/daily/" + f.parent.name for f in SITE.glob("daily/????-??-??/index.html")]
if not pages:
    sys.exit("❌ 一頁都沒找到，檢查程式可能壞了")

read = lambda p: p.read_text(encoding="utf-8")
have = {
    "search-index.json": {key(d["url"]) for d in json.loads(read(SITE / "search-index.json"))["docs"]},
    "sitemap.xml": {key(u) for u in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", read(SITE / "sitemap.xml"))},
    "llms.txt": {key(u) for u in re.findall(r"\]\(([^)\s]+)\)", read(SITE / "llms.txt"))},
}
bad = [f"❌ {name} 缺：{p}" for name, urls in have.items() for p in sorted(pages) if p not in urls]
try:
    alias = {key(k) for k in json.loads(read(ROOT / "data/search-aliases.json"))}
    n = sum(p not in alias for p in pages)
    if n:
        print(f"⚠️ 別名庫還缺 {n} 頁（只提醒，不擋；朵拉不用處理）")
except Exception as e:  # 別名庫壞掉也不能擋日報
    print("⚠️ 別名庫讀不到（只提醒，不擋）：", type(e).__name__)
if bad:
    print("\n".join(bad))
    sys.exit("請重跑 python3 site/daily/build-index.py，把改到的索引檔一起推上同一個分支。")
print(f"✅ {len(pages)} 頁都在三份索引裡")
