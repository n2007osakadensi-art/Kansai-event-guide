#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
公開シート画像の定期監査ツール（2026-12-25 Arena AI）。

目的: 掲載画像の「実在しない参照（404/403）」「取り込み時の空文字パディング
（枚数水増し）」「events ⇔ events_images の不整合」「差し違え疑い」を
読み出しのみで検出し、Markdown レポートを出力する。
シートへの書き込みは一切行わない（修正は人のレビュー後に別途実施）。

使い方:
  python3 tools/qa/audit_images.py                  # 量検査のみ（死活確認なし・数分）
  python3 tools/qa/audit_images.py --check-urls     # 死活確認あり（約10分・要ネット）
  python3 tools/qa/audit_images.py --out /tmp/img.md
  python3 tools/qa/audit_images.py --sheet-id <ID>  # 別スプレッドシート

落とし穴: gviz CSV エクスポートは先頭約560行を1行の連結レコードに
まとめる出力バグがある（events_images で確認）。このツールは連結レコードを
独自にデコードして全行を解析する（単純なcsv.readerでは先頭ブロックが消える）。
終了コード: 0=監査完了 / 2=致命的失敗
"""
import argparse
import csv
import io
import json
import re
import sys
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
DEFAULT_SHEET = "1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw"


def fetch(url, timeout=180):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def load_gviz_csv(sheet_id, sheet, select=None):
    """gviz CSV を取得し、連結レコードをデコードして行リストを返す。"""
    tq = f"&tq=select%20{select.replace(' ', '%20')}" if select else ""
    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&sheet={sheet}{tq}"
    raw = fetch(url)
    text = raw.decode("utf-8-sig", errors="replace")
    csv.field_size_limit(1 << 30)
    rows = list(csv.reader(io.StringIO(text)))
    return rows


def parse_events_images(rows):
    """events_images の行を (id, imageCount, urls) に正規化。連結ブロックを独自処理。"""
    data = []
    big = None
    for r in rows:
        if len(r) == 3 and r[0].strip().isdigit():
            data.append((r[0].strip(), int(r[1]), json.loads(r[2]) if r[2].strip() else []))
        elif r and r[0].startswith("id "):
            big = r
    if big:
        ids = big[0].split()[1:]
        cnts = big[1].split()[1:]
        s = big[2]
        if s.startswith("imageUrls "):
            s = s[len("imageUrls "):]
        arrays, i, depth, cur, in_str, esc = [], 0, 0, "", False, False
        for ch in s:
            if depth == 0 and ch == "[":
                cur, depth = "[", 1
                continue
            if depth > 0:
                if esc:
                    cur += ch; esc = False; continue
                if ch == "\\":
                    cur += ch; esc = True; continue
                if ch == '"':
                    cur += ch; in_str = not in_str; continue
                if not in_str:
                    if ch == "[": depth += 1
                    elif ch == "]": depth -= 1
                cur += ch
                if depth == 0:
                    arrays.append(cur); cur = ""
        urls_list = [json.loads(a) for a in arrays]
        for j, u in enumerate(urls_list):
            if j < len(ids):
                data.append((ids[j], int(cnts[j]), u))
    return data


def load_events_idmap(sheet_id):
    rows = load_gviz_csv(sheet_id, "events", select="A,B")
    ev = {}
    for r in rows:
        if len(r) == 2 and r[0].strip().isdigit():
            ev[r[0].strip()] = r[1]
    return ev


def load_events_imageurls(sheet_id):
    rows = load_gviz_csv(sheet_id, "events", select="A,U")
    ev = {}
    for r in rows:
        if len(r) == 2 and r[0].strip().isdigit():
            ev[r[0].strip()] = r[1].strip()
    return ev


def check_one_url(u):
    """HEAD → (000/403/405なら) ブラウザUAでRange GET。(status, content_type) を返す。"""
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(u, method=method, headers={"User-Agent": UA, "Referer": "https://www.google.com/", "Range": "bytes=0-0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, r.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 405, 000):
                continue
            return e.code, e.headers.get("Content-Type", "") if e.headers else ""
        except Exception:
            if method == "HEAD":
                continue
            return 0, ""
    return 0, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet-id", default=DEFAULT_SHEET)
    ap.add_argument("--check-urls", action="store_true")
    ap.add_argument("--out", default="")
    args = ap.parse_args()

    print("[1/5] events_images 取得（連結レコード対応）…")
    imgs = parse_events_images(load_gviz_csv(args.sheet_id, "events_images"))
    print(f"      行数: {len(imgs)} / URL総数: {sum(len(d[2]) for d in imgs)}")

    print("[2/5] events（id/title/imageUrl）取得…")
    title = load_events_idmap(args.sheet_id)
    ev_img = load_events_imageurls(args.sheet_id)

    findings = {}
    # imageCount vs len(urls)
    bad_counts = [(i, c, len(u)) for i, c, u in imgs if c != len(u)]
    findings["imageCount≠配列長"] = bad_counts
    # 空文字パディング
    pad = []  # (id, count, empty_count)
    for i, c, u in imgs:
        e = sum(1 for x in u if not str(x).strip())
        if e: pad.append((i, c, e))
    findings["空文字パディング"] = pad
    # 真の重複（空を除く）
    true_dup = [i for i, c, u in imgs if len([x for x in u if x.strip()]) != len(set(x for x in u if x.strip()))]
    findings["真の重複URL"] = true_dup
    # events⇔events_images
    ev_ids = set(title)
    orphans = sorted([i for i, c, u in imgs if i not in ev_ids], key=int)
    findings["削除済みイベントの残骸"] = orphans
    live_no_main = sorted([i for i, c, u in imgs if c > 0 and i in ev_img and not ev_img[i]], key=int)
    findings["imageUrl空欄だが画像あり(live)"] = live_no_main
    zero_with_main = [i for i, c, u in imgs if c == 0 and i in ev_img and ev_img[i]]
    findings["images=0だがimageUrlあり"] = zero_with_main
    # クロスID参照
    mism = []
    for i, c, u in imgs:
        for x in u:
            m = re.search(r"ev(\d+)[-_]", x)
            if m and m.group(1) != i and "rehost" not in x:
                mism.append((i, x))
    findings["別IDファイル参照"] = mism

    # 死活確認（任意）
    dead = {}
    if args.check_urls:
        all_urls = sorted({x for _, _, u in imgs for x in u if str(x).strip()} | {v for v in ev_img.values() if v})
        print(f"[3/5] URL死活確認（{len(all_urls)}本・20秒timeout・12並行）…")
        with ThreadPoolExecutor(max_workers=12) as ex:
            for u, (st, ct) in zip(all_urls, ex.map(check_one_url, all_urls)):
                if not (st in (200, 206, 304) or (st == 0 and False)):
                    dead[u] = st
        print(f"      不通: {len(dead)}本")
    else:
        print("[3/5] URL死活確認はスキップ（--check-urls で有効化）")

    # レポート
    print("[4/5] レポート生成…")
    lines = []
    lines.append("# 画像監査レポート（自動生成）\n")
    lines.append(f"- 対象スプレッドシート: `{args.sheet_id}`\n")
    lines.append(f"- events_images 行数: {len(imgs)} / events 行数: {len(title)}\n")
    def sec(name, rows, fmt):
        lines.append(f"\n## {name}（{len(rows)}件）\n")
        for x in rows[:200]:
            lines.append(f"- {fmt(x)}\n")
        if len(rows) > 200:
            lines.append(f"- …他 {len(rows)-200}件\n")
    sec("imageCount≠配列長", bad_counts, lambda x: f"id {x[0]}: imageCount={x[1]} 配列長={x[2]}")
    sec("空文字パディング（枚数水増し）", pad, lambda x: f"id {x[0]}: count={x[1]} 空={x[2]} 実枚数={x[1]-x[2]}")
    sec("真の重複URL（配列内）", true_dup, lambda x: f"id {x}")
    sec("削除済みイベントの残骸（events不在）", orphans, lambda x: f"id {x}")
    sec("imageUrl空欄だが画像あり（live）", live_no_main, lambda x: f"id {x}")
    sec("images=0だがimageUrlあり", zero_with_main, lambda x: f"id {x}")
    sec("別IDファイル参照（差し違え疑い）", mism, lambda x: f"id {x[0]} -> {x[1][:120]}")
    lines.append("\n## 死活不通URL\n")
    if not args.check_urls:
        lines.append("（--check-urls なしのため未確認）\n")
    else:
        affected = {}
        for i, c, u in imgs:
            for x in u:
                if x in dead:
                    affected.setdefault(i, []).append(x)
        for eid, u in ev_img.items():
            if u in dead:
                affected.setdefault(eid, []).append(u)
        lines.append(f"不通URL: {len(dead)}本 / 影響イベント: {len(affected)}件\n")
        for eid in sorted(affected, key=int):
            lines.append(f"- id {eid}: {title.get(eid, '<削除済み>')}\n")
            for x in affected[eid]:
                lines.append(f"    - [{dead[x]}] {x[:140]}\n")
    out = "".join(lines)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(out)
        print(f"[5/5] レポート書き出し: {args.out}")
    else:
        print(out)
    print("監査完了（シートへの書き込みは行っていません）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
