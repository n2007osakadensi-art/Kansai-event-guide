#!/usr/bin/env python3
"""公開前ワンコマンドチェック（2026-12-27、複数AI同時更新対策）。

使い方: python3 tools/prepublish_check.py [--quick]
  --quick: test_v592 を省略（構文・版数・smoke・gate のみ）

順序: 版数整合 -> bump_shell --check -> 構文解析 -> test_v592(JST)
      -> functional smoke -> stability gate
FAIL行はすべて表示する。既知の失敗は切り分けて表示するが、
新規FAILがあれば終了コード1。公開判断は人間/AIがFAIL全行を読んで行う。
"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUICK = "--quick" in sys.argv

KNOWN = [
    ("artists.json & readings.json enriched", "test_v592 既知: データ件数が閾値未満（閾値を緩めない）"),
]

def run(label, cmd, env_extra=None):
    print(f"\n=== {label}: {' '.join(cmd)} ===")
    env = dict(os.environ)
    if env_extra:
        env.update(env_extra)
    p = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True)
    out = (p.stdout or "") + (p.stderr or "")
    print(out.rstrip()[-6000:])
    return p.returncode, out

def main():
    problems = []
    # 1. 版数整合
    print("=== 版数整合 ===")
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    worker = open(os.path.join(ROOT, "pwa-worker.js"), encoding="utf-8").read()
    shell = (re.search(r"__kgShell='(v\d+)'", html) or [None, None])[1]
    cache = (re.search(r"CACHE_PREFIX\+'(v\d+)'", worker) or [None, None])[1]
    print(f"__kgShell={shell} CACHE={cache}")
    if not shell or shell != cache:
        problems.append(f"版数不一致 shell={shell} cache={cache}")
    for f in ["account.js", "editor.js", "profile-editor.js"]:
        m = re.search(re.escape(f) + r"\?v=(\d+)", html)
        q = "v" + m.group(1) if m else None
        print(f"{f}?v= -> {q}")
        if q != shell:
            problems.append(f"{f} の ?v= が {q} で shell {shell} と不一致")
    # 旧系譜GASの検出（貼り付け厳禁ファイルの注意喚起）
    for f in sorted(os.listdir(ROOT)):
        if f.endswith(".gs"):
            head = open(os.path.join(ROOT, f), encoding="utf-8", errors="ignore").read(200)
            m = re.search(r"// version: (\S+ \S+)", head)
            print(f"GAS控え {f}: {m.group(1) if m else '版数不明'}")
    print("注意: kg-core-2026-12-18j.gs は旧系譜（25a）。貼り付け厳禁。本番は27c。")

    # 2. bump_shell --check
    rc, _ = run("bump_shell --check", ["python3", "tools/pwa/bump_shell.py", "--check"])
    if rc != 0:
        problems.append("bump_shell --check 失敗（中身が変わったのに版数が上がっていない可能性）")

    # 3. 構文解析（functional smoke 内にもあるが単独で先に見る）
    rc, out = run("構文解析", ["node", "-e",
        "const fs=require('fs'),vm=require('vm');"
        "const html=fs.readFileSync('index.html','utf8');"
        "let bad=0;"
        "[...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)].forEach((m,i)=>{try{new vm.Script(m[1])}catch(e){bad++;console.log('inline#'+i,e.message)}});"
        "for(const f of ['editor.js','account.js','profile-editor.js','pwa-worker.js']){try{new vm.Script(fs.readFileSync(f,'utf8'))}catch(e){bad++;console.log(f,e.message)}}"
        "console.log(bad?('PARSE FAIL '+bad):'PARSE OK');process.exit(bad?1:0)"])
    if rc != 0:
        problems.append("構文解析失敗（公開禁止）")

    # 4. test_v592 (JST)
    if not QUICK:
        rc, out = run("test_v592 (JST)", ["node", "test_v592.js"], {"TZ": "Asia/Tokyo"})
        fails = [l for l in out.splitlines() if l.startswith("FAIL")]
        for l in fails:
            known = [note for key, note in KNOWN if key in l]
            print(("既知: " if known else "新規FAIL: ") + l + ((" / " + known[0]) if known else ""))
            if not known:
                problems.append("test_v592 新規FAIL: " + l)
        m = re.search(r"(\d+) passed / (\d+) failed", out)
        if m:
            print(f"test_v592: {m.group(1)} passed / {m.group(2)} failed")

    # 5. functional smoke
    rc, out = run("functional smoke", ["node", "guide-docs/functional_smoke_audit.js"])
    if rc != 0:
        problems.append("functional smoke 失敗（FAIL行を全て読むこと）")

    # 6. stability gate
    rc, out = run("stability gate", ["node", "guide-docs/stability_gate.js", "--data"])
    if rc != 0:
        print("stability gate FAILあり。既存FAILか新規FAILか、全行を読んで切り分けること。")
        problems.append("stability gate FAIL（全行確認が必要）")

    print("\n=== 結果 ===")
    if problems:
        for p in problems:
            print("NG:", p)
        print("公開しないこと。FAIL全行を読んで対処する。")
        return 1
    print("OK: 公開前チェック通過。公開後は200・新版確認を複数回行うこと。")
    return 0

if __name__ == "__main__":
    sys.exit(main())
