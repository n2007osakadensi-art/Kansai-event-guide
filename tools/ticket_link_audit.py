#!/usr/bin/env python3
"""Read-only audit for crossed ticket-sale links (2026-12-29).

Detects, without writing anything:
 1. strong: an individual-event ticket URL (TIGET /events/<id>,
    LivePocket /e/, TicketDive /event/, e+ /sf/detail/, FANY detail, ...)
    shared by performances whose title/date/venue do not match
    (same-series / part / multi-date sharing is excluded).
    Owners include PAST performances: a past show's URL attached to a
    future show is the common crossing and must not be missed.
 2. list-like: search/list/artist/venue/top URLs stored as ticket link
    (not that performance's sales page).
 3. field misplacement: ticket-host URL in linkWeb / linkEventPage.
 4. malformed: label|URL or non-URL text in linkTicket, and
    linkTicket vs ticketLinks head mismatch.

Usage: python3 tools/ticket_link_audit.py [--future-only] [--json out.json]
Exit 2 when strong crossings involving a future performance exist.
"""
import argparse, collections, json, re, subprocess, sys
from datetime import date
from urllib.parse import urlparse, parse_qsl, urlencode

BOOK = "1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw"
GWS = "/opt/hatch/bin/hatch_gws_cli"
IND = re.compile(r"(tiget\.net/events/\d+|livepocket\.jp/e/|ticketdive\.com/event/|"
                 r"eplus\.jp/sf/detail/|ticket\.fany\.lol/event/detail/|"
                 r"t\.pia\.jp/pia/ticketInformation|l-tike\.com/order|"
                 r"peatix\.com/event/|teket\.jp/\d+|zaiko\.io/e/)", re.I)
LIST = re.compile(r"(tiget\.net/events\?|tiget\.net/events/?$|livepocket\.jp/(event/search|p/)|"
                  r"ticketdive\.com/(artist|venue)/|eplus\.jp/sf/(venue|word|play|genre|area)|"
                  r"ticket\.fany\.lol/?$|ticket\.fany\.lol/(search|ngk|morinomiya|manzaigekijyo)|"
                  r"ticket\.bleague\.jp/?$|ticket-v\.jp/teams|jleague-ticket\.jp/we/club)", re.I)
THOST = re.compile(r"(tiget\.net|livepocket\.jp|ticketdive\.com|eplus\.jp|l-tike\.com|"
                   r"t\.pia\.jp|ticket\.fany\.lol|peatix\.com|teket\.jp|zaiko\.io)", re.I)

def fetch(title):
    out = subprocess.run([GWS, "sheets", "spreadsheets", "values", "get", "--params",
                          json.dumps({"spreadsheetId": BOOK, "range": f"'{title}'",
                                      "majorDimension": "ROWS"})],
                         capture_output=True, text=True, timeout=600)
    if out.returncode:
        raise RuntimeError(out.stderr[:1000])
    vals = json.loads(out.stdout).get("values", [])
    head = [str(h) for h in vals[0]] if vals else []
    return [{h: (r[i] if i < len(r) else "") for i, h in enumerate(head) if h}
            for r in vals[1:] if any(str(c).strip() for c in r)]

def norm(u):
    u = str(u or "").strip()
    if "|" in u and re.match(r"https?://", u.split("|", 1)[1].strip()):
        u = u.split("|", 1)[1].strip()
    p = urlparse(u)
    q = [(k, v) for k, v in parse_qsl(p.query)
         if not k.lower().startswith(("utm_", "fbclid", "gclid", "ref", "_ga"))]
    return (p.scheme.lower() + "://" + p.netloc.lower() + re.sub(r"/+$", "", p.path)
            + (("?" + urlencode(sorted(q))) if q else "")).rstrip("/")

def urls(cell):
    out = []
    for part in re.split(r"[\n\r]+", str(cell or "")):
        part = part.strip()
        if "|" in part and re.match(r"https?://", part.split("|", 1)[1].strip()):
            part = part.split("|", 1)[1].strip()
        out += [u.rstrip(")）]」") for u in re.findall(r"https?://[^\s,、]+", part)]
    return out

def ntitle(t):
    t = re.sub(r"[\s　・/／|｜\-–—~〜()（）【】\[\]!！?？:：]", "", str(t or "").lower())
    return re.sub(r"(昼公演|夜公演|昼の部|夜の部|1部|2部|一部|二部|day\d|第\d+部|代表公演)", "", t)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--future-only", action="store_true")
    ap.add_argument("--json")
    ap.add_argument("--today", default=date.today().isoformat())
    a = ap.parse_args()
    ev = {str(r["id"]): r for r in fetch("events")}
    det = {str(r["id"]): r for r in fetch("events_details")}
    def ticket_urls(i):
        out = []
        cand = ([ev[i].get("linkTicket")] if ev[i].get("linkTicket") else []) \
            + urls(det.get(i, {}).get("ticketLinks"))
        for u in cand:
            raw = str(u).split("|")[-1].strip()
            if re.match(r"https?://", raw) and norm(u) not in [norm(x) for x in out]:
                out.append(u)
        return out
    def future(i):
        return str(ev[i].get("date") or "") >= a.today or str(ev[i].get("dateEnd") or "") >= a.today
    owners = collections.defaultdict(list)
    for i in ev:
        for u in ticket_urls(i):
            owners[norm(u)].append(i)
    strong, list_like, misplace, malformed = [], [], [], []
    for u, ids in owners.items():
        ids = sorted(set(ids), key=lambda x: int(x) if x.isdigit() else 0)
        if len(ids) < 2 or not IND.search(u):
            continue
        titles = {ntitle(ev[i].get("title")) for i in ids}
        same = len(titles) == 1 or (len({ev[i].get("date") for i in ids}) == 1
                                     and len({ev[i].get("venue") for i in ids}) == 1)
        # tour/series: shared title stem
        if not same:
            stems = [ntitle(ev[i].get("title"))[:12] for i in ids]
            same = len(set(stems)) == 1 and len(stems[0]) >= 8
        if not same and (not a.future_only or any(future(i) for i in ids)):
            strong.append({"url": u, "ids": ids,
                           "future_ids": [i for i in ids if future(i)]})
    for i in ev:
        if a.future_only and not future(i):
            continue
        for u in ticket_urls(i):
            if LIST.search(u):
                list_like.append({"id": i, "url": u})
        for f, src in (("linkWeb", ev[i]), ("linkEventPage", det.get(i, {}))):
            u = str(src.get(f) or "").strip()
            if u and THOST.search(u):
                misplace.append({"id": i, "field": f, "url": u})
        lt = str(ev[i].get("linkTicket") or "").strip()
        if lt and not re.match(r"https?://", lt):
            malformed.append({"id": i, "linkTicket": lt})
        tls = urls(det.get(i, {}).get("ticketLinks"))
        if lt and tls and norm(lt) != norm(tls[0]):
            malformed.append({"id": i, "head_mismatch": [lt, tls[0]]})
    rep = {"today": a.today, "events": len(ev),
           "with_ticket": sum(1 for i in ev if ticket_urls(i)),
           "shared_urls": sum(1 for v in owners.values() if len(set(v)) > 1),
           "strong_cross_suspects": strong, "list_like": list_like,
           "field_misplace": misplace, "malformed": malformed}
    def show(i):
        r = ev[i]; return f"id{i} {r.get('date')} {r.get('venue')} 「{r.get('title')}」"
    print(f"events {rep['events']} with_ticket {rep['with_ticket']} shared_urls {rep['shared_urls']}")
    print(f"strong cross suspects {len(strong)} "
          f"(future-involving {sum(1 for s in strong if s['future_ids'])})")
    for s in strong:
        print(" ", s["url"])
        for i in s["ids"]:
            print("   ", show(i), "FUTURE" if future(i) else "")
    print(f"list-like {len(list_like)} field-misplace {len(misplace)} malformed {len(malformed)}")
    for x in list_like: print("  LIST", show(x["id"]), x["url"])
    for x in misplace: print("  FIELD", show(x["id"]), x["field"], x["url"])
    for x in malformed: print("  MALFORMED", show(x["id"]), x)
    if a.json:
        json.dump(rep, open(a.json, "w"), ensure_ascii=False, indent=1)
    return 2 if any(s["future_ids"] for s in strong) else 0

if __name__ == "__main__":
    sys.exit(main())
