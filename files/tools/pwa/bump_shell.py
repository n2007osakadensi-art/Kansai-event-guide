#!/usr/bin/env python3
"""PWAシェル版数の自動管理（2026-12-25、Arena AI / OPERATIONS v1277 を引き継ぐ）。

背景: pwa-worker.js の CACHE_NAME と index.html の __kgShell を手で上げる運用
だったため、シェル改修時に取りこぼして「版は上がったのに中身が古いまま」が
実際に発生した（OPERATIONS v1276の項を参照）。このツールは、

  1. シェル構成ファイルの内容を正規化してハッシュし（shell_contenthash）、
  2. tools/pwa/shell.lock に {version, contenthash} を保存し、
  3. 中身が変わっていれば版数を自動で +1 して両ファイルを書き換え、
  4. --check モードでは「中身が変わったのに bump されていない」ことを検出する
     （tools/regression/static_checks.py から呼ばれ、回帰が赤くなる）

使い方:
  python3 tools/pwa/bump_shell.py          # 必要なら v を +1 して同期
  python3 tools/pwa/bump_shell.py --check  # 不整合があれば終了コード1（メッセージに直し方を出す）

版数は v<数字> 形式のまま（pwa-worker.js の navigation 照合・部品再検証の
クエリ判定が v\\d+ 前提のため）。数字は「人が考える連番」ではなく、このツールが
+1 するだけにし、取りこぼしを起きなくする。
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOCK = os.path.join(REPO, 'tools', 'pwa', 'shell.lock')

# シェル鮮度に直結するファイル（ここを変えたら端末側キャッシュを入れ替える必要がある）
# pwa-worker.js の SHELL_FILES と root 直下の配布 JS を網羅する。
# test_v592.js のようなテスト専用ファイルは含めない。
SHELL_INPUTS = [
    'index.html',        # __kgShell 行を正規化してハッシュ
    'app.webmanifest',
    'pwa-worker.js',     # CACHE_NAME 行を正規化してハッシュ
    'pwa-ui.js',
    'account-config.js',
    'account.js',
    'editor-config.js',
    'editor.js',
    'glossary.js',
    'profile-editor.js',
    'device-transfer.js',
    'icons/icon.svg',
    'icons/icon-192.svg',
    'icons/icon-512.svg',
]

RE_KGSHELL = re.compile(r"window\.__kgShell='[^']*';")
RE_CACHENAME = re.compile(r"var CACHE_NAME=CACHE_PREFIX\+'[^']*';")
RE_SHELL_VER = re.compile(r"window\.__kgShell='(v\d+)';")
RE_CACHE_VER = re.compile(r"var CACHE_NAME=CACHE_PREFIX\+'(v\d+)';")


def read_bytes(path):
    with open(os.path.join(REPO, path), 'rb') as f:
        return f.read()


def normalize(path, data):
    if path == 'index.html':
        text = data.decode('utf-8')
        return RE_KGSHELL.sub("window.__kgShell='<SELF>';", text).encode('utf-8')
    if path == 'pwa-worker.js':
        text = data.decode('utf-8')
        return RE_CACHENAME.sub("var CACHE_NAME=CACHE_PREFIX+'<SELF>';", text).encode('utf-8')
    return data


def shell_contenthash():
    h = hashlib.sha256()
    for rel in SHELL_INPUTS:
        data = normalize(rel, read_bytes(rel))
        h.update(rel.encode('utf-8'))
        h.update(b'\0')
        h.update(data)
        h.update(b'\0')
    return h.hexdigest()


def read_versions():
    idx = io.open(os.path.join(REPO, 'index.html'), encoding='utf-8').read()
    wkr = io.open(os.path.join(REPO, 'pwa-worker.js'), encoding='utf-8').read()
    m1 = RE_SHELL_VER.search(idx)
    m2 = RE_CACHE_VER.search(wkr)
    shell = m1.group(1) if m1 else None
    cache = m2.group(1) if m2 else None
    return shell, cache


def read_lock():
    try:
        with io.open(LOCK, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return None


def write_versions(version):
    for path, regex, repl in [
        ('index.html', RE_SHELL_VER, "window.__kgShell='" + version + "';"),
        ('pwa-worker.js', RE_CACHE_VER, "var CACHE_NAME=CACHE_PREFIX+'" + version + "';"),
    ]:
        full = os.path.join(REPO, path)
        text = io.open(full, encoding='utf-8').read()
        new, n = regex.subn(lambda _: repl, text, count=1)
        assert n == 1, (path, n)
        io.open(full, 'w', encoding='utf-8').write(new)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='不整合があれば終了コード1')
    args = ap.parse_args()

    shell, cache = read_versions()
    hash_now = shell_contenthash()
    lock = read_lock()

    if args.check:
        problems = []
        if shell != cache:
            problems.append('index.html __kgShell(%s) != pwa-worker.js CACHE_NAME(%s)' % (shell, cache))
        if lock is None:
            problems.append('tools/pwa/shell.lock が無い（python3 tools/pwa/bump_shell.py を実行）')
        else:
            if lock.get('version') != shell:
                problems.append('shell.lock の version(%s) != __kgShell(%s)' % (lock.get('version'), shell))
            if lock.get('contenthash') != hash_now:
                problems.append('シェル構成ファイルが最後の bump 以降に変更されている（contenthash不一致）')
        if problems:
            print('[bump_shell] NG:')
            for p in problems:
                print('  - ' + p)
            print('  直し方: python3 tools/pwa/bump_shell.py を実行してから回帰を回すこと')
            return 1
        print('[bump_shell] OK (%s, contenthash %s…)' % (shell, hash_now[:12]))
        return 0

    # 適用モード
    if lock and lock.get('contenthash') == hash_now and shell == cache:
        if lock.get('version') == shell:
            print('[bump_shell] 既に最新です (%s)' % shell)
            return 0
        # 中身は同じだが版だけズレている → lock を合わせるだけ
        with io.open(LOCK, 'w', encoding='utf-8') as f:
            json.dump({'version': shell, 'contenthash': hash_now}, f, ensure_ascii=False, indent=2)
        print('[bump_shell] 版数は %s のまま lock を更新しました' % shell)
        return 0

    try:
        current = int(shell[1:]) if shell and shell[0] == 'v' else 0
    except ValueError:
        current = 0
    newver = 'v%d' % (current + 1)
    write_versions(newver)
    hash_after = shell_contenthash()
    with io.open(LOCK, 'w', encoding='utf-8') as f:
        json.dump({'version': newver, 'contenthash': hash_after}, f, ensure_ascii=False, indent=2)
    print('[bump_shell] %s -> %s (contenthash %s…)' % (shell, newver, hash_after[:12]))
    print('  変更ファイル: index.html, pwa-worker.js, tools/pwa/shell.lock')
    return 0


if __name__ == '__main__':
    sys.exit(main())
