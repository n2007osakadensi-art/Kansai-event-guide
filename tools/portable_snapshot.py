#!/usr/bin/env python3
"""Portable, verifiable snapshot of the Kansai Event Guide sheet data.

Purpose (2026-12-28): long-term rollback/crossing prevention and migration
away from Google Sheets if a better store is chosen later.

What it does
------------
export : read the core public/operational tabs through the Sheets connector
         CLI (read-only), write raw tab JSON (gzip) + a normalized
         events.jsonl.gz (events_lite + events_details + events_images
         joined by id, tombstones kept separately) + manifest.json with
         per-file SHA-256, row counts, headers (schema), max id and an
         integrity report.  Private/user tabs (kv, drafts, checklist,
         search logs, ...) are excluded by default and listed in the
         manifest so an omission is never silent.
verify : re-hash every file in a snapshot and check manifest consistency.
compare: diff two snapshots.  Shrinking event/tombstone/image counts,
         disappearing ids, and non-empty -> empty field loss are reported
         (exit 2) so a silent rollback is caught mechanically.  Intentional
         deletions must be explained by a tombstone row.

The snapshot is plain JSON/JSONL: it can be imported into SQLite/Postgres/
Firestore/DynamoDB or a static JSON host without Google-specific tooling.
Image *binaries* are not embedded; manifest records every image URL and its
host so re-hosting can be planned and audited.  See
guide-docs/portability-and-long-term-integrity.md.
"""
import argparse, collections, gzip, hashlib, json, os, subprocess, sys
from datetime import datetime, timezone
from urllib.parse import urlparse

BOOK = "1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw"
GWS = "/opt/hatch/bin/hatch_gws_cli"
SCHEMA_VERSION = 1

# Core data needed to rebuild the guide elsewhere.
CORE_TABS = [
    "events", "events_lite", "events_details", "events_images", "削除墓標",
    "artists", "venues", "organizers", "readings", "検索辞書", "会話パターン",
    "まとめページ", "特集のみ", "お知らせ", "タグ", "タグNG", "スタンプ",
    "プロフィール画像", "ルール台帳", "AI学習ログ",
]
# Operational history / queues: useful for audit and for not re-submitting
# or resurrecting deleted work after a migration.
OPS_TABS = [
    "外部AI入力", "更新履歴", "要対応キュー", "監査キュー", "監査成績",
    "画像公開台帳", "画像保全失敗", "詳細キュー状態", "反映遅延レポート",
    "辞書提出", "プロフィール提出", "プロフィール画像提出", "タグ状態",
    "集計", "集計管理",
]
MONTHLY_PREFIX = "外部AI入力_"
# Never exported by default: account/user state and raw user input.
PRIVATE_TABS = ["kv", "下書き準備", "チェックリスト", "未解釈ログ"]


def gws(*args):
    out = subprocess.run([GWS, "sheets", *args], capture_output=True,
                         text=True, timeout=600)
    if out.returncode != 0:
        raise RuntimeError(f"gws {' '.join(args)} failed: {out.stderr[:500]}")
    return json.loads(out.stdout)


def sheet_titles(book):
    meta = gws("spreadsheets", "get", "--params",
               json.dumps({"spreadsheetId": book, "includeGridData": False}))
    return [s["properties"]["title"] for s in meta.get("sheets", [])]


def fetch_tab(book, title):
    rng = f"'{title}'"
    data = gws("spreadsheets", "values", "get", "--params",
               json.dumps({"spreadsheetId": book, "range": rng,
                           "majorDimension": "ROWS"}))
    return data.get("values", [])


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def write_gz_json(path, obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    with gzip.open(path, "wb") as f:
        f.write(raw)
    return {"file": os.path.basename(path), "bytes_raw": len(raw),
            "bytes_gz": os.path.getsize(path), "sha256_raw": sha256_bytes(raw)}


def rows_as_dicts(values):
    if not values:
        return [], []
    headers = [str(h) for h in values[0]]
    out = []
    for r in values[1:]:
        if not any(str(c).strip() for c in r):
            continue
        d = {}
        for i, h in enumerate(headers):
            if h:
                d[h] = r[i] if i < len(r) else ""
        out.append(d)
    return headers, out


def parse_image_urls(cell):
    if not cell:
        return []
    try:
        v = json.loads(cell)
        return [str(x) for x in v] if isinstance(v, list) else []
    except Exception:
        return ["__UNPARSEABLE__:" + str(cell)[:200]]


def integrity(tabs):
    """tabs: title -> list-of-dict rows. Returns report dict."""
    rep = {}
    lite = tabs.get("events_lite", [])
    details = {str(r.get("id", "")): r for r in tabs.get("events_details", [])}
    images = {str(r.get("id", "")): r for r in tabs.get("events_images", [])}
    tomb = tabs.get("削除墓標", [])
    ids = [str(r.get("id", "")) for r in lite]
    idset = set(ids)
    rep["events_lite_rows"] = len(lite)
    rep["duplicate_ids"] = sorted([i for i, c in
                                    collections.Counter(ids).items() if c > 1])
    numeric = [int(i) for i in ids if i.isdigit()]
    rep["max_id"] = max(numeric) if numeric else None
    rep["details_orphans"] = sorted(set(details) - idset)
    rep["images_orphans"] = sorted(set(images) - idset)
    rep["lite_without_details"] = sorted(idset - set(details))
    tomb_ids = [str(r.get("id", "")) for r in tomb if str(r.get("id", ""))]
    rep["tombstones"] = len(tomb_ids)
    rep["tombstone_still_live"] = sorted(set(tomb_ids) & idset)
    # image consistency: lite.imageUrl vs events_images[0], count, empties,
    # same URL on multiple events (crossing suspect unless same flyer).
    main_mismatch, count_mismatch, empty_urls = [], [], 0
    url_owners = collections.defaultdict(list)
    hosts = collections.Counter()
    total_urls = 0
    for r in lite:
        i = str(r.get("id", ""))
        main = str(r.get("imageUrl", "") or "")
        urls = parse_image_urls(images.get(i, {}).get("imageUrls", ""))
        real = [u for u in urls if u.strip()]
        empty_urls += len(urls) - len(real)
        total_urls += len(real)
        for u in real:
            url_owners[u].append(i)
            hosts[urlparse(u).netloc or "(relative)"] += 1
        if real and main and real[0] != main:
            main_mismatch.append(i)
        declared = str(images.get(i, {}).get("imageCount", "") or "")
        if declared.isdigit() and int(declared) != len(urls):
            count_mismatch.append(i)
    rep["image_urls_total"] = total_urls
    rep["image_empty_entries"] = empty_urls
    rep["image_main_mismatch_ids"] = main_mismatch
    rep["image_count_mismatch_ids"] = count_mismatch
    rep["image_url_shared_by_multiple_events"] = {
        u: sorted(set(v)) for u, v in url_owners.items() if len(set(v)) > 1}
    rep["image_hosts"] = dict(hosts.most_common())
    rep["events_without_image"] = sum(
        1 for r in lite if not str(r.get("imageUrl", "") or "").strip())
    return rep


def normalized_events(tabs):
    details = {str(r.get("id", "")): r for r in tabs.get("events_details", [])}
    images = {str(r.get("id", "")): r for r in tabs.get("events_images", [])}
    out = []
    for r in tabs.get("events_lite", []):
        i = str(r.get("id", ""))
        ev = dict(r)
        for k, v in details.get(i, {}).items():
            if k != "id":
                ev[k] = v
        ev["imageUrls"] = [u for u in parse_image_urls(
            images.get(i, {}).get("imageUrls", "")) if u.strip()]
        out.append(ev)
    return out


def cmd_export(args):
    os.makedirs(args.out, exist_ok=True)
    titles = sheet_titles(args.book)
    wanted = list(CORE_TABS)
    if args.ops:
        wanted += OPS_TABS
        wanted += [t for t in titles if t.startswith(MONTHLY_PREFIX)]
    if args.all_public:
        wanted = [t for t in titles if t not in PRIVATE_TABS]
    wanted = [t for t in dict.fromkeys(wanted) if t in titles]
    missing = [t for t in CORE_TABS if t not in titles]
    tabs, files, schemas = {}, {}, {}
    for t in wanted:
        print(f"fetch {t} ...", flush=True)
        values = fetch_tab(args.book, t)
        headers, rows = rows_as_dicts(values)
        tabs[t] = rows
        schemas[t] = headers
        safe = t.replace("/", "_")
        info = write_gz_json(os.path.join(args.out, f"tab-{safe}.json.gz"),
                             {"title": t, "headers": headers, "rows": rows})
        info.update({"rows": len(rows), "headers": headers})
        files[t] = info
    events = normalized_events(tabs)
    raw = ("\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":"))
                     for e in events) + "\n").encode()
    with gzip.open(os.path.join(args.out, "events.jsonl.gz"), "wb") as f:
        f.write(raw)
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "exported_at_utc": datetime.now(timezone.utc).isoformat(),
        "source": {"kind": "google-sheets", "spreadsheet_id": args.book},
        "tabs_exported": wanted,
        "tabs_missing_core": missing,
        "tabs_excluded_private": [t for t in PRIVATE_TABS if t in titles],
        "tabs_not_exported": [t for t in titles
                              if t not in wanted and t not in PRIVATE_TABS],
        "files": files,
        "events_jsonl": {"file": "events.jsonl.gz", "rows": len(events),
                         "bytes_raw": len(raw),
                         "bytes_gz": os.path.getsize(
                             os.path.join(args.out, "events.jsonl.gz")),
                         "sha256_raw": sha256_bytes(raw)},
        "integrity": integrity(tabs),
        "notes": [
            "Raw tab JSON preserves headers+rows exactly as read; "
            "events.jsonl.gz is the normalized join for import elsewhere.",
            "Image binaries are not embedded; see integrity.image_hosts "
            "and per-event imageUrls for re-hosting.",
            "Private/user tabs are excluded by design; migrate account "
            "data through its own audited path, never by bulk copy.",
        ],
    }
    with open(os.path.join(args.out, "manifest.json"), "w") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    print(json.dumps({"out": args.out, "events": len(events),
                      "max_id": manifest["integrity"]["max_id"],
                      "tombstones": manifest["integrity"]["tombstones"],
                      "image_urls": manifest["integrity"]["image_urls_total"],
                      "duplicate_ids": len(manifest["integrity"]["duplicate_ids"]),
                      "tombstone_still_live":
                          len(manifest["integrity"]["tombstone_still_live"])},
                     ensure_ascii=False))
    return 0


def load_snapshot(path):
    with open(os.path.join(path, "manifest.json")) as f:
        manifest = json.load(f)
    tabs = {}
    for title, info in manifest["files"].items():
        with gzip.open(os.path.join(path, info["file"]), "rt") as f:
            tabs[title] = json.load(f)["rows"]
    return manifest, tabs


def cmd_verify(args):
    manifest, tabs = load_snapshot(args.snapshot)
    problems = []
    for title, info in manifest["files"].items():
        with gzip.open(os.path.join(args.snapshot, info["file"]), "rb") as f:
            raw = f.read()
        if sha256_bytes(raw) != info["sha256_raw"]:
            problems.append(f"{title}: sha256 mismatch")
        if len(tabs[title]) != info["rows"]:
            problems.append(f"{title}: row count {len(tabs[title])} != {info['rows']}")
    ev_path = os.path.join(args.snapshot, "events.jsonl.gz")
    with gzip.open(ev_path, "rb") as f:
        raw = f.read()
    if sha256_bytes(raw) != manifest["events_jsonl"]["sha256_raw"]:
        problems.append("events.jsonl.gz: sha256 mismatch")
    n = len([l for l in raw.decode().splitlines() if l.strip()])
    if n != manifest["events_jsonl"]["rows"]:
        problems.append(f"events.jsonl rows {n} != {manifest['events_jsonl']['rows']}")
    rep = integrity(tabs)
    if rep["duplicate_ids"]:
        problems.append(f"duplicate ids: {rep['duplicate_ids'][:20]}")
    if rep["tombstone_still_live"]:
        problems.append(f"tombstoned ids still live: {rep['tombstone_still_live'][:20]}")
    print(json.dumps({"snapshot": args.snapshot, "events": rep["events_lite_rows"],
                      "max_id": rep["max_id"], "problems": problems},
                     ensure_ascii=False))
    return 2 if problems else 0


def cmd_compare(args):
    ma, ta = load_snapshot(args.old)
    mb, tb = load_snapshot(args.new)
    alarms, notes = [], []
    for key in ("events_lite_rows", "tombstones", "image_urls_total", "max_id"):
        a, b = ma["integrity"].get(key), mb["integrity"].get(key)
        notes.append(f"{key}: {a} -> {b}")
        if a is not None and b is not None and b < a:
            alarms.append(f"{key} shrank {a} -> {b}")
    old = {str(r["id"]): r for r in normalized_events(ta)}
    new = {str(r["id"]): r for r in normalized_events(tb)}
    tomb_new = {str(r.get("id", "")) for r in tb.get("削除墓標", [])}
    gone = sorted(set(old) - set(new))
    unexplained = [i for i in gone if i not in tomb_new]
    notes.append(f"ids gone: {len(gone)} (tombstone-explained "
                 f"{len(gone) - len(unexplained)}, unexplained {len(unexplained)})")
    if unexplained:
        alarms.append(f"ids disappeared without tombstone: {unexplained[:30]}")
    # Non-empty -> empty field loss on surviving ids (rollback signature).
    loss = collections.Counter()
    loss_ids = collections.defaultdict(list)
    for i in set(old) & set(new):
        for k, v in old[i].items():
            nv = new[i].get(k, "")
            if str(v).strip() and not str(nv).strip():
                loss[k] += 1
                if len(loss_ids[k]) < 10:
                    loss_ids[k].append(i)
    if loss:
        notes.append("field loss (non-empty -> empty): " +
                     json.dumps(dict(loss), ensure_ascii=False))
        for k, ids in loss_ids.items():
            notes.append(f"  {k}: e.g. ids {ids}")
        alarms.append("field loss detected; intentional clears must be "
                      "reviewed against update history before accepting")
    # Same id, different title+date+venue = id reuse / crossing.
    reused = [i for i in set(old) & set(new)
              if (old[i].get("title"), old[i].get("date"), old[i].get("venue")) !=
                 (new[i].get("title"), new[i].get("date"), new[i].get("venue"))]
    notes.append(f"ids with title/date/venue change: {len(reused)} {reused[:20]}")
    if reused:
        alarms.append("id identity changed (reuse or crossing suspect): "
                      + ", ".join(reused[:30]))
    print("\n".join(notes))
    if alarms:
        print("ALARM:\n- " + "\n- ".join(alarms))
        return 2
    print("OK: no shrink / unexplained disappearance / field loss / id reuse")
    return 0


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--out", required=True)
    e.add_argument("--book", default=BOOK)
    e.add_argument("--ops", action="store_true",
                   help="also export queues/history/monthly intake tabs")
    e.add_argument("--all-public", action="store_true",
                   help="export every tab except private/user tabs")
    e.set_defaults(fn=cmd_export)
    v = sub.add_parser("verify")
    v.add_argument("snapshot")
    v.set_defaults(fn=cmd_verify)
    c = sub.add_parser("compare")
    c.add_argument("old")
    c.add_argument("new")
    c.set_defaults(fn=cmd_compare)
    args = ap.parse_args()
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
