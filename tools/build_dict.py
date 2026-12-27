#!/usr/bin/env python3
"""検索辞書の同梱スナップショット assets/dict.json を生成する。
入力: シート「検索辞書」タブのJSON（gws values get の出力ファイル）＋ guide-docs/dict-additions.json
使い方: python3 tools/build_dict.py <sheet-dict.json>
外部AIは dict-additions.json へ追記し、このスクリプトで再生成して assets/dict.json と一緒に公開する。
シート側の辞書は起動後に上乗せされるため、同梱分は起動直後の検索を担う。"""
import json, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
rows = json.load(open(sys.argv[1]))["values"][1:]
d = {}
for r in rows:
    if len(r) < 3 or not r[0].strip() or not r[2].strip():
        continue
    words = [w.strip() for w in r[2].replace("，", "、").split("、") if w.strip()]
    cur = d.setdefault(r[0].strip(), [])
    for w in words:
        if w not in cur:
            cur.append(w)
add = json.load(open(root / "guide-docs/dict-additions.json"))
for k, ws in add.items():
    if k.startswith("_"):
        continue
    cur = d.setdefault(k, [])
    for w in ws:
        if w not in cur:
            cur.append(w)
out = root / "assets/dict.json"
out.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
print(f"dict entries={len(d)} words={sum(len(v) for v in d.values())} bytes={out.stat().st_size}")
