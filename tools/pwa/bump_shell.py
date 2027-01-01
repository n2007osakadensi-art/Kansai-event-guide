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
    'special/timeline.html',  # タイムラインPWA専用ページ（2026-12-28 右下ボタン修正で版数対象化）
    'special/curated.html',   # 特集PWA専用ページ
    'special/lite.html',      # 軽量版PWA専用ページ（scope事故の再発防止で版数対象化）
    'special/lite.webmanifest',
    'special/timeline.webmanifest',
    'special/curated.webmanifest',  # 特集PWAの静的manifest（start_url/id欠落事故の再発防止）
]

RE_KGSHELL = re.compile(r"window\.__kgShell='[^']*';")
RE_SUBJS_VER = re.compile(r'((?:account|editor-config|editor|profile-editor)\.js\?v=)\d+')
RE_CACHENAME = re.compile(r"var CACHE_NAME=CACHE_PREFIX\+'[^']*';")
RE_SHELL_VER = re.compile(r"window\.__kgShell='(v\d+)';")
RE_CACHE_VER = re.compile(r"var CACHE_NAME=CACHE_PREFIX\+'(v\d+)';")


def read_bytes(path):
    with open(os.path.join(REPO, path), 'rb') as f:
        return f.read()


def normalize(path, data):
    if path == 'index.html':
        text = data.decode('utf-8')
        text = RE_KGSHELL.sub("window.__kgShell='<SELF>';", text)
        text = RE_SUBJS_VER.sub(r"\g<1><SELF>", text)
        return text.encode('utf-8')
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
    ver_num = version[1:] if version.startswith('v') else version
    idx_full = os.path.join(REPO, 'index.html')
    idx_text = io.open(idx_full, encoding='utf-8').read()
    idx_new, n1 = RE_SHELL_VER.subn(lambda _: "window.__kgShell='" + version + "';", idx_text, count=1)
    assert n1 == 1, ('index.html __kgShell', n1)
    idx_new, n_sub = RE_SUBJS_VER.subn(lambda m: m.group(1) + ver_num, idx_new)
    assert n_sub == 4, ('index.html subjs ?v=', n_sub)
    io.open(idx_full, 'w', encoding='utf-8').write(idx_new)

    wkr_full = os.path.join(REPO, 'pwa-worker.js')
    wkr_text = io.open(wkr_full, encoding='utf-8').read()
    wkr_new, n2 = RE_CACHE_VER.subn(lambda _: "var CACHE_NAME=CACHE_PREFIX+'" + version + "';", wkr_text, count=1)
    assert n2 == 1, ('pwa-worker.js', n2)
    io.open(wkr_full, 'w', encoding='utf-8').write(wkr_new)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='不整合があれば終了コード1')
    args = ap.parse_args()

    shell, cache = read_versions()
    hash_now = shell_contenthash()
    lock = read_lock()
    idx_raw = io.open(os.path.join(REPO, 'index.html'), encoding='utf-8').read()
    subjs_vers = re.findall(r'(?:account|editor-config|editor|profile-editor)\.js\?v=(\d+)', idx_raw)
    want_num = shell[1:] if shell and shell.startswith('v') else ''

    if args.check:
        problems = []
        if shell != cache:
            problems.append('index.html __kgShell(%s) != pwa-worker.js CACHE_NAME(%s)' % (shell, cache))
        if len(subjs_vers) != 4 or any(v != want_num for v in subjs_vers):
            problems.append('index.html の外部JS ?v=(%s) が __kgShell(%s) と不一致' % (','.join(subjs_vers), shell))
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
    subjs_ok = (len(subjs_vers) == 4 and all(v == want_num for v in subjs_vers))
    if lock and lock.get('contenthash') == hash_now and shell == cache and subjs_ok:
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
