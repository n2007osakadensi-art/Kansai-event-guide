#!/usr/bin/env python3
"""公開完了の機械確認（2026-12-29 v1341公開途中事故の再発防止）。

small files（pwa-worker.js / shell.lock）だけ先に公開され index.html が
旧版のままだと、端末は「新版あり」と表示されても更新先が無く空回りする。
公開は、公開URLの index.html / pwa-worker.js / shell.lock の3つが
同じ版数を返すまで完了ではない。公開直後と、反映を待って再実行する。

使い方: python3 tools/check_published_version.py [期待版数 例 v1342]
終了コード: 0=3点一致（期待版数指定時はそれとも一致） 1=不一致/取得失敗
"""
import re, sys, urllib.request

BASE = "https://n2007osakadensi-art.github.io/Kansai-event-guide/"

def fetch(path):
    req = urllib.request.Request(BASE + path, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.status, r.read().decode("utf-8", "ignore")

def main():
    expect = sys.argv[1] if len(sys.argv) > 1 else None
    versions = {}
    for label, path, pat in [
        ("index.html", "index.html", r"__kgShell='(v\d+)'"),
        ("pwa-worker.js", "pwa-worker.js", r"CACHE_PREFIX\+'(v\d+)'"),
        ("shell.lock", "tools/pwa/shell.lock", r'"version":\s*"(v\d+)"'),
    ]:
        try:
            status, text = fetch(path)
            m = re.search(pat, text)
            versions[label] = m.group(1) if m else None
            print(f"{label}: HTTP {status} {versions[label]}")
        except Exception as e:
            versions[label] = None
            print(f"{label}: 取得失敗 {e}")
    vals = set(versions.values())
    if len(vals) != 1 or None in vals:
        print("NG: 公開版数が3点で一致していません。公開は未完了です（index.htmlのpush漏れ・反映待ちを確認）")
        return 1
    v = vals.pop()
    if expect and v != expect:
        print(f"NG: 公開版数 {v} が期待 {expect} と違います。反映待ちか公開未完了です")
        return 1
    print(f"OK: 公開版数 {v} が3点一致")
    return 0

if __name__ == "__main__":
    sys.exit(main())
