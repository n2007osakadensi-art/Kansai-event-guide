#!/usr/bin/env python3
"""公開前ワンコマンドチェック（2026-12-27、複数AI同時更新対策）。

使い方: python3 tools/prepublish_check.py [--quick]
  --quick: test_v592 を省略（構文・版数・smoke・gate のみ）

順序: 版数整合 -> bump_shell --check -> 構文解析 -> 全件読み込み完了検証
      -> test_v592(JST)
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
    print("注意: kg-core-2026-12-18j.gs は旧系譜（25a）。貼り付け厳禁。本番は27d・デプロイ158。")

    # 1.5 切り分けPWA面の整合（scope・アイコン・入口・版数対象）
    rc, _ = run("PWA faces check", ["python3", "tools/pwa/check_pwa_faces.py"])
    if rc != 0:
        problems.append("PWA面整合チェック失敗（型から外れた面がある。公開禁止）")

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

    # 3.5 全件読み込み完了検証（2026-12-27 1,307件停止の再発防止）
    # 段階読み込みは全件保証とセット。保証機構のどれかが欠けたら公開禁止。
    print("\n=== 全件読み込み完了検証 ===")
    a = html.find("function kgStageLoad(")
    b = html.find("var kgLoadGen=0;", a)
    stage = html[a:b] if a >= 0 and b > a else ""
    tests_src = open(os.path.join(ROOT, "test_v592.js"), encoding="utf-8").read()
    checks = [
        ("kgStageLoad 本体", bool(stage)),
        ("段階失敗でも次段階へ進む proceed", "function proceed(st)" in stage and "runStage(st+1)" in stage),
        ("段階ごとの再試行（最大2回）", "attempts[st]<2" in stage),
        ("停滞監視タイマー120秒（進捗なし）", "},120000);" in stage and "段階取得が停滞" in stage and "armWatchdog" in stage),
        ("欠けたら全件取得へフォールバック", "fallbackFull(new Error" in stage and "全件取得へ切り替え中" in stage),
        ("全件判定の基準件数を開始時点で固定", "var baseCount=0;" in stage and "baseCount*0.6" in stage),
        ("アーカイブ省略は控え1,000件以上のみ", "kgStageData[3].length>=1000" in stage),
        ("控え保存は全段階完了時のみ", "evCachePut(kgStageUnion(),false)" in stage and "kgStageState.complete" in stage),
        ("表示例外で後続段階を止めない", "表示側の例外で後続段階を止めない" in stage),
        ("部分件数を掲載総数と表示しないテスト", "v1295 partial count not listing total" in tests_src),
        ("段階2失敗→全件フォールバックテスト", "stage guarantee stage2 fail falls back" in tests_src),
        ("段階3失敗→全件フォールバックテスト", "stage guarantee stage3 fail falls back" in tests_src),
        ("全段階失敗→全件フォールバックテスト", "stage guarantee all fail falls back" in tests_src),
        ("全段階成功→完了テスト", "stage guarantee all complete" in tests_src),
    ]
    for label, okv in checks:
        print(("OK: " if okv else "NG: ") + label)
        if not okv:
            problems.append("全件読み込み完了検証 NG: " + label + "（部分取得で止まる経路が復活している可能性。公開禁止）")

    # 3.6 可搬性・長期整合性（2026-12-28）: 輸出道具と移行手順が消えたら公開禁止
    print("\n=== 可搬性・長期整合性 ===")
    for rel in ["tools/portable_snapshot.py",
                "guide-docs/portability-and-long-term-integrity.md"]:
        okv = os.path.exists(os.path.join(ROOT, rel))
        print(("OK: " if okv else "NG: ") + rel)
        if not okv:
            problems.append("可搬性ファイル欠落: " + rel)
    if os.path.exists(os.path.join(ROOT, "tools/portable_snapshot.py")):
        src = open(os.path.join(ROOT, "tools/portable_snapshot.py"),
                   encoding="utf-8").read()
        for label, needle in [
                ("個人タブ除外の明記", "PRIVATE_TABS"),
                ("墓標なし消失の検出", "without tombstone"),
                ("項目消失の検出", "field loss"),
                ("ID同一性変化の検出", "identity changed")]:
            okv = needle in src
            print(("OK: " if okv else "NG: ") + label)
            if not okv:
                problems.append("portable_snapshot 検出欠落: " + label)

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
