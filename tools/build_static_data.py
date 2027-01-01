#!/usr/bin/env python3
"""Phase 2: 公開シート（events_lite / events_details）から
data/lite_YYYY-MM.json / det_YYYY-MM.json / data/shard-index.json を再生成する。

- 読み取りは Google gviz の out:csv（匿名公開・認証不要・全行一括）。
- 出力形式は既存 data/*.json と同じ gviz table 形式
  （{"table":{"cols":[{"id":"A","label":"","type":"string"}...],"rows":[{"c":[{"v":..}|null,...]}]}}、
   先頭行は列名行）。
- 画像URLの書き換え後はこのスクリプトを再実行するだけで静的側も jsDelivr へ切り替わる。
- 使い方:
    python3 tools/build_static_data.py --out data [--sheet-id ID] [--months 2026-11,2026-12]
  --months 省略時はシート内の全月を対象にする。
"""
import argparse, csv, io, json, re, sys, urllib.request
from datetime import datetime, timezone, timedelta

SHEET_ID = "1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw"
GVIZ = "https://docs.google.com/spreadsheets/d/{sid}/gviz/tq?tqx=out:csv&sheet={tab}"

def col_letter(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s

def fetch_csv(sheet_id, tab):
    url = GVIZ.format(sid=sheet_id, tab=urllib.request.quote(tab))
    req = urllib.request.Request(url, headers={"User-Agent": "kansai-event-guide-ci"})
    with urllib.request.urlopen(req, timeout=600) as resp:
        raw = resp.read()
    text = raw.decode("utf-8", errors="replace")
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        return [], []
    return rows[0], rows[1:]

def rows_to_table(header, body, row_filter=None):
    cols = [{"id": col_letter(i), "label": "", "type": "string"} for i in range(len(header))]
    out = [{"c": [{"v": h} for h in header]}]
    for row in body:
        if not row or not str(row[0]).strip():
            continue
        if row_filter and not row_filter(row):
            continue
        padded = row + [""] * (len(header) - len(row))
        cells = []
        for v in padded[:len(header)]:
            v = str(v)
            cells.append({"v": v} if v != "" else None)
        out.append({"c": cells})
    return {"table": {"cols": cols, "rows": out}}

def month_of(date_str):
    m = re.match(r"^(\d{4})-(\d{2})-\d{2}", str(date_str or ""))
    return (str(int(m.group(1))) + "-" + m.group(2)) if m else None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data")
    ap.add_argument("--sheet-id", default=SHEET_ID)
    ap.add_argument("--months", default="", help="カンマ区切り。省略時は全月")
    a = ap.parse_args()
    import os

    lite_head, lite_body = fetch_csv(a.sheet_id, "events_lite")
    det_head, det_body = fetch_csv(a.sheet_id, "events_details")
    li = lite_head.index("id") if "id" in lite_head else 0
    di = {h: i for i, h in enumerate(det_head)}
    di_id = di.get("id", 0)
    date_idx = lite_head.index("date") if "date" in lite_head else 2

    det_by_id = {}
    for row in det_body:
        if not row:
            continue
        padded = row + [""] * (len(det_head) - len(row))
        key = str(padded[di_id]).strip()
        if key:
            det_by_id.setdefault(key, padded)

    want = set(m.strip() for m in a.months.split(",") if m.strip()) or None
    lite_by_month = {}
    bad_date = 0
    for row in lite_body:
        if not row:
            continue
        padded = row + [""] * (len(lite_head) - len(row))
        month = month_of(padded[date_idx])
        if not month:
            bad_date += 1
            continue
        if want and month not in want:
            continue
        lite_by_month.setdefault(month, []).append(padded)

    now = datetime.now(timezone(timedelta(hours=9)))
    index = {"generatedAt": now.strftime("%Y-%m-%d %H:%M JST"), "months": [], "totalLite": 0, "totalDet": 0}
    det_used_ids = set()
    for month in sorted(lite_by_month):
        rows = lite_by_month[month]
        lite_json = rows_to_table(lite_head, rows)
        det_rows = []
        for padded in rows:
            key = str(padded[li]).strip()
            det_used_ids.add(key)
            d = det_by_id.get(key)
            if d:
                det_rows.append(d)
        det_json = rows_to_table(det_head, det_rows)
        lite_path = os.path.join(a.out, f"lite_{month}.json")
        det_path = os.path.join(a.out, f"det_{month}.json")
        with open(lite_path, "w", encoding="utf-8") as f:
            json.dump(lite_json, f, ensure_ascii=False, separators=(",", ":"))
        with open(det_path, "w", encoding="utf-8") as f:
            json.dump(det_json, f, ensure_ascii=False, separators=(",", ":"))
        index["months"].append({"month": month, "lite": f"data/lite_{month}.json", "details": f"data/det_{month}.json", "liteCount": len(rows), "detCount": len(det_rows)})
        index["totalLite"] += len(rows)
        index["totalDet"] += len(det_rows)

    det_orphans = sum(1 for k in det_by_id if k not in det_used_ids)
    index["liteBadDateExcluded"] = bad_date
    index["detOrphanExcluded"] = det_orphans
    with open(os.path.join(a.out, "shard-index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    print(f"months={[m['month'] for m in index['months']]} totalLite={index['totalLite']} totalDet={index['totalDet']} badDate={bad_date}")

if __name__ == "__main__":
    main()
