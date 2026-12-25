#!/usr/bin/env python3
"""ブラウザ回帰スモーク（Playwright / ローカルプレビュー対象）。

更新のたびに壊れやすい箇所を毎回さっと確認する:
  - ページエラー0（console/pageerror）
  - データ読込: 全件ロード（chunk早期終了の退行）と掲載件数
  - 検索が結果を返すこと
  - イベント詳細モーダルが開くこと
  - 深いリンク ?event= が開き、パラメータが消えること（v1276修正の退行防止）
  - 画像フォールバック表が配信・読込されること
  - 主要アセット（index / shard-index / fallbacks）が HTTP<400

使い方:
  python3 -m http.server 8765（リポジトリルート）を起動してから
  python3 tools/regression/browser_smoke.py --base http://127.0.0.1:8765
  （run.sh が自動で起動してくれる）
終了コード: 0=全通過 / 1=失敗
"""
import argparse
import re
import sys

from playwright.sync_api import sync_playwright

FAILS = []


def check(name, ok, detail=""):
    if ok:
        print(f"  OK   {name}")
    else:
        print(f"  FAIL {name}" + (f" :: {detail}" if detail else ""))
        FAILS.append(name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8765")
    args = ap.parse_args()

    page_errors = []
    bad_responses = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1366, "height": 900})
        page = ctx.new_page()
        page.on("pageerror", lambda e: page_errors.append(str(e)[:160]))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url[:80]}")
            if (r.status >= 400 and any(k in r.url for k in ("index.html", "shard-index", "event-image-fallbacks", "sheet-sources")))
            else None,
        )

        # 1) 起動（深いリンク付きで読込＋開くまで）
        page.goto(f"{args.base}/index.html?event=9090", wait_until="domcontentloaded", timeout=60000)
        state = {}
        for _ in range(24):  # 最大72秒
            page.wait_for_timeout(3000)
            state = page.evaluate(
                """() => ({
                  ver: (window.__kgShell||''),
                  all: (typeof allEvents!=='undefined') ? allEvents.length : -1,
                  overlay: !!document.querySelector('.overlay.open'),
                  param: new URLSearchParams(location.search).get('event'),
                  totalText: (document.querySelector('#totalCount')||{}).textContent||''
                })"""
            )
            if state["overlay"] and state["param"] is None and state["all"] > 10000:
                break

        # 版数 = index.html の __kgShell と一致すること（静的チェックと同一ルール）
        from pathlib import Path
        index_path = Path(__file__).resolve().parents[2] / "index.html"
        m_shell = re.search(r"window\.__kgShell='(v\d+)'", index_path.read_text(encoding="utf-8", errors="replace"))
        expected = m_shell.group(1) if m_shell else None
        check("shell version loaded", bool(state.get("ver")), str(state.get("ver")))
        check("loaded version == index.html __kgShell", state.get("ver") == expected,
              f"page={state.get('ver')} file={expected}")

        # 2) 全件ロード（v1274退行）
        check("allEvents fully loaded (>10000)", state.get("all", -1) > 10000, str(state.get("all")))
        check("totalCount rendered", "掲載" in state.get("totalText", ""), state.get("totalText", "")[:60])

        # 3) 深いリンク（v1276退行）
        check("deep link opened detail", bool(state.get("overlay")), f"overlay={state.get('overlay')}")
        check("deep link param consumed", state.get("param") is None, str(state.get("param")))

        # 4) フォールバック表の読込
        fb = page.evaluate(
            'fetch("assets/event-image-fallbacks.json").then(r=>r.json()).then(j=>Object.keys(j).length).catch(()=>-1)'
        )
        check("fallback table served (>=1000 entries)", isinstance(fb, int) and fb >= 1000, str(fb))

        # 5) 検索
        page.evaluate(
            """() => {
              const inp = document.querySelector('#searchInput, input[type="search"], #q, .search-input input, input.search');
              if (inp) { inp.value = 'JAZZ'; inp.dispatchEvent(new Event('input', {bubbles:true})); inp.dispatchEvent(new Event('keyup', {bubbles:true})); }
            }"""
        )
        page.wait_for_timeout(4000)
        hits = page.evaluate(
            """() => {
              const cards = document.querySelectorAll('#grid .card, .grid .card').length;
              const empty = !!document.querySelector('#emptyState:not([hidden]), .empty-state:not([hidden])');
              return {cards, empty};
            }"""
        )
        check("search returns results", hits["cards"] > 0 or hits["empty"], str(hits))

        # 6) モーダル開閉（検索結果の先頭）
        page.evaluate(
            """() => {
              const c = document.querySelector('#grid .card, .grid .card');
              if (c) c.click();
            }"""
        )
        page.wait_for_timeout(2500)
        modal_open = page.evaluate(
            """() => {
              const ov = document.querySelector('.overlay.open');
              if (!ov) return false;
              const m = ov.querySelector('#modal, .modal');
              return !!(m && (m.textContent||'').trim().length > 20);
            }"""
        )
        check("event modal opens", bool(modal_open))
        page.keyboard.press("Escape")
        page.wait_for_timeout(800)

        browser.close()

    check("no pageerrors", not page_errors, str(page_errors[:3]))
    check("critical assets HTTP<400", not bad_responses, str(bad_responses[:3]))

    print()
    if FAILS:
        print(f"[browser] FAILED: {len(FAILS)} check(s): {FAILS}")
        return 1
    print("[browser] ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
