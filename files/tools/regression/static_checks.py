#!/usr/bin/env python3
"""静的回帰チェック（ブラウザ不要・数秒で完了）。

更新のたびに同じ種類のバグが入らないための最小ガード:
  1. シェル版数とService Workerキャッシュ版数の一致
     （v1275で実際に入った事故: index.htmlを変えても CACHE_NAME を上げ忘れ、
       利用者端末に旧版が残り続ける）
  2. assets/data の JSON が全てパースできること
  3. 画像フォールバック表の整合
     - 全エントリが https URL で配列
     - kgImgOwnerOk 同じルール: /ev(\\d+)-\\d+.拡張子 に一致するURLは
       キーのイベントIDと一致すること（違う画像が差し替わる事故を防ぐ）
  4. JSONP コールバックの削除禁止（v1275で実際に入った事故:
     delete window[cbName] が応答前に走ると __kgSheetCbN is not defined）
  5. chunk取得の早期終了条件の退行防止（v1274の障害:
     rows.length < CH 判定が非表示行で全停止を起こした）

使い方:  python3 tools/regression/static_checks.py
終了コード: 0=全通過 / 1=失敗（失敗内容を stdout に出す）
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FAILS = []


def check(name, ok, detail=""):
    if ok:
        print(f"  OK   {name}")
    else:
        print(f"  FAIL {name}" + (f" :: {detail}" if detail else ""))
        FAILS.append(name)


def main():
    print(f"[static] repo: {ROOT}")

    # --- 1. シェル版数 vs SWキャッシュ版数 ---
    index = (ROOT / "index.html").read_text(encoding="utf-8", errors="replace")
    worker = (ROOT / "pwa-worker.js").read_text(encoding="utf-8", errors="replace")
    m_shell = re.search(r"window\.__kgShell='(v\d+)'", index)
    m_cache = re.search(r"CACHE_NAME=CACHE_PREFIX\+'(v\d+)'", worker)
    check("__kgShell exists", bool(m_shell))
    check("pwa-worker CACHE_NAME exists", bool(m_cache))
    if m_shell and m_cache:
        check(
            "shell version == SW cache version",
            m_shell.group(1) == m_cache.group(1),
            f"{m_shell.group(1)} != {m_cache.group(1)}（index.html/*.js を変えたら CACHE_NAME も上げる）",
        )

    # --- 1b. シェル内容ハッシュの一致（ポン付け忘れの構造的防止） ---
    # tools/pwa/shell.lock に「最後に bump した時点の内容ハッシュ」を保存し、
    # シェル構成ファイル（SHELL_INPUTS 相当）が変わっていたら回帰を落とす。
    # 直し方: python3 tools/pwa/bump_shell.py を実行すること。
    try:
        import subprocess

        proc = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "pwa" / "bump_shell.py"), "--check"],
            capture_output=True,
            text=True,
        )
        check(
            "shell content hash matches last bump (bump forgotten?)",
            proc.returncode == 0,
            (proc.stdout or "") + (proc.stderr or ""),
        )
    except Exception as e:
        check("shell content hash matches last bump (bump forgotten?)", False, str(e))

    # --- 2. JSON のパース ---
    json_files = [
        ROOT / "assets" / "event-image-fallbacks.json",
        ROOT / "assets" / "sheet-sources.json",
        ROOT / "data" / "shard-index.json",
    ]
    fallbacks = None
    for jf in json_files:
        if not jf.exists():
            check(f"json exists: {jf.name}", False, "ファイルがない")
            continue
        try:
            data = json.loads(jf.read_text(encoding="utf-8"))
            check(f"json parse: {jf.name}", True)
            if jf.name == "event-image-fallbacks.json":
                fallbacks = data
        except Exception as e:
            check(f"json parse: {jf.name}", False, str(e)[:120])

    # --- 3. フォールバック表の整合（kgImgOwnerOk / kgImgUrlOk 相当）---
    if isinstance(fallbacks, dict):
        bad_https, bad_owner, bad_shape = [], [], []
        owner_re = re.compile(r"/ev(\d+)-\d+\.(?:svg|jpe?g|png|webp)(?:[?#]|$)", re.I)
        for eid, urls in fallbacks.items():
            if not isinstance(urls, list) or not urls or not all(isinstance(u, str) for u in urls):
                bad_shape.append(eid)
                continue
            for u in urls:
                if not re.match(r"^https://\S+$", u.strip()):
                    bad_https.append(f"{eid}:{u[:60]}")
                m = owner_re.search(u)
                if m and m.group(1) != str(eid):
                    bad_owner.append(f"{eid}->{m.group(1)} ({u.split('/')[-1][:50]})")
        check(f"fallback entries shape (n={len(fallbacks)})", not bad_shape, str(bad_shape[:5]))
        check("fallback entries are https", not bad_https, str(bad_https[:3]))
        check("fallback owner-id matches key (kgImgOwnerOk)", not bad_owner, str(bad_owner[:3]))

    # --- 4. JSONP コールバック削除の禁止（v1275 事故の退行防止）---
    check(
        "no delete window[cbName] JSONP cleanup",
        "delete window[cbName]" not in index and not re.search(r"delete\s+window\[\s*cbName", index),
        "JSONPはスタブ化（window[cbName]=function(){}）が正。削除すると応答前に __kgSheetCbN is not defined",
    )

    # --- 5. chunk 早期終了の退行防止（v1274 障害）---
    check(
        "no rows.length < CH early termination",
        "rows.length < CH" not in index,
        "gvizは非表示行を省略するためこの判定は全停止を起こす（終了は0行のみ）",
    )
    m_maxch = re.search(r"MAXCH\s*=\s*(\d+)", index)
    check("MAXCH >= 16", bool(m_maxch) and int(m_maxch.group(1)) >= 16,
          m_maxch.group(1) if m_maxch else "not found")

    print()
    if FAILS:
        print(f"[static] FAILED: {len(FAILS)} check(s): {FAILS}")
        return 1
    print("[static] ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
