#!/usr/bin/env python3
"""S1: シート現在値から静的JSONシャード（月別）を生成する。閲覧パス無変更。
使い方: python3 tools/build_mart_shards.py --out /tmp/mart [--sheet-id ID]
生成物: mart-YYYY-MM.json 群 + index.json（件数・sha256・gzip後サイズ・生成時刻）。
配信先（R2等）への配置と読み替えは次段。生成失敗時は既存indexを更新しない。"""
import argparse, gzip, hashlib, json, os, subprocess, sys, tempfile
from datetime import datetime, timezone

SHEET_ID = "1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw"
GWS = "/opt/hatch/bin/hatch_gws_cli"

def read_tab(sheet_id, tab):
    params = json.dumps({"spreadsheetId": sheet_id, "range": tab})
    r = subprocess.run([GWS, "sheets", "spreadsheets", "values", "get", "--params", params],
                       capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        raise SystemExit(f"read {tab} failed: {r.stderr[:500]}")
    values = json.loads(r.stdout).get("values", [])
    if not values:
        return []
    head = values[0]
    return [dict(zip(head, row + [""] * (len(head) - len(row)))) for row in values[1:] if row and row[0]]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--sheet-id", default=SHEET_ID)
    a = ap.parse_args()
    lite = read_tab(a.sheet_id, "events_lite")
    det = {str(d.get("id")): d for d in read_tab(a.sheet_id, "events_details")}
    shards = {}
    for ev in lite:
        merged = dict(ev)
        d = det.get(str(ev.get("id")))
        if d:
            for k, v in d.items():
                if v not in ("", None):
                    merged[k] = v
        month = str(ev.get("date") or "")[:7]
        if len(month) != 7 or month[4] != "-":
            month = "unknown"
        shards.setdefault(month, []).append(merged)
    # 100万件規模でも1束が膨らまないよう、大きい月は都道府県で割る
    split = {}
    for month, rows in shards.items():
        body = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()
        if len(gzip.compress(body)) <= 512 * 1024:
            split[month] = rows
        else:
            by_pref = {}
            for ev in rows:
                by_pref.setdefault(str(ev.get("prefecture") or "unknown"), []).append(ev)
            for pref, prows in by_pref.items():
                pbody = json.dumps(prows, ensure_ascii=False, separators=(",", ":")).encode()
                if len(gzip.compress(pbody)) <= 512 * 1024:
                    split[f"{month}-{pref}"] = prows
                else:
                    for ev in prows:
                        cat = str(ev.get("category") or "unknown").split("／")[0]
                        split.setdefault(f"{month}-{pref}-{cat}", []).append(ev)
    shards = split
    os.makedirs(a.out, exist_ok=True)
    index = {"schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(), "total": len(lite), "shards": []}
    with tempfile.TemporaryDirectory(dir=a.out) as td:
        for month in sorted(shards):
            rows = sorted(shards[month], key=lambda e: (str(e.get("date")), str(e.get("id"))))
            body = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()
            name = f"mart-{month}.json"
            with open(os.path.join(td, name), "wb") as f:
                f.write(body)
            index["shards"].append({"file": name, "month": month, "count": len(rows),
                                     "bytes": len(body), "gzipBytes": len(gzip.compress(body)),
                                     "sha256": hashlib.sha256(body).hexdigest()})
        for s in index["shards"]:
            os.replace(os.path.join(td, s["file"]), os.path.join(a.out, s["file"]))
        tmp_index = os.path.join(a.out, ".index.json.tmp")
        with open(tmp_index, "w", encoding="utf-8") as f:
            json.dump(index, f, ensure_ascii=False, indent=1)
        os.replace(tmp_index, os.path.join(a.out, "index.json"))
    print(json.dumps({"total": index["total"], "shards": len(index["shards"]),
                      "bytes": sum(s["bytes"] for s in index["shards"]),
                      "gzipBytes": sum(s["gzipBytes"] for s in index["shards"]),
                      "maxShardGzip": max((s["gzipBytes"] for s in index["shards"]), default=0)}))

if __name__ == "__main__":
    main()
