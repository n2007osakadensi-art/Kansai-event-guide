#!/usr/bin/env python3
"""切り分けPWA面の整合を機械判定する（2026-12-29）。

面を増やすたびに同じ事故（scope外で崩れる／案内画面で止まる／
ストアへ戻される／SVGアイコンで保存できない／ログイン同期が止まる）を
繰り返さないため、型をここで強制する。型の説明は docs/pwa-split-template.md。

判定対象は index.html の __kgPwaFaces レジストリに載った面だけ
（特集・単発ページは対象外）。1つでも欠けたら終了コード1。
"""
import io, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def read(rel):
    return io.open(os.path.join(ROOT, rel), encoding='utf-8').read()
def main():
    problems = []
    html = read('index.html'); worker = read('pwa-worker.js')
    bump = read('tools/pwa/bump_shell.py'); account = read('account.js')
    m = re.search(r'/\*KG_PWA_FACES\*/(.*?)/\*KG_PWA_FACES_END\*/', html, re.S)
    if not m:
        print('NG: __kgPwaFaces レジストリが無い'); return 1
    faces = re.findall(r'([a-z0-9-]+):\{name:"([^"]+)",theme:"([^"]+)",icon:"(data:image/png;base64,[^"]+)"\}', m.group(1))
    if not faces:
        print('NG: レジストリに面が無い'); return 1
    for slug, name, theme, icon in faces:
        def ng(msg): problems.append(f'{slug}: {msg}')
        entry_rel = f'special/{slug}.html'; mf_rel = f'special/{slug}.webmanifest'
        for rel in [entry_rel, mf_rel]:
            if not os.path.exists(os.path.join(ROOT, rel)): ng(f'{rel} が無い')
        if problems and not os.path.exists(os.path.join(ROOT, entry_rel)): continue
        entry = read(entry_rel)
        if f'href="./{slug}.webmanifest"' not in entry: ng('入口が自分のmanifestを指していない')
        if 'rel="apple-touch-icon" href="data:image/png;base64,' not in entry: ng('apple-touch-iconがPNGでない（iOSはSVGを読まない）')
        if 'apple-mobile-web-app-capable' not in entry: ng('apple-mobile-web-app-capableが無い')
        if f'kgpwa={slug}' not in entry: ng('本体遷移にkgpwa印が無い（ログイン同期・面切替の前提）')
        if 'location.replace' not in entry: ng('入口が即時遷移でない（中間ページ禁止）')
        if 'install=1' in entry: ng('インストール案内の中間ページが残っている')
        if '"#/store"' not in entry and "'#/store'" not in entry: ng('#/store引き継ぎ遮断が無い（ストア戻り事故）')
        try:
            mf = json.loads(read(mf_rel))
        except Exception as e:
            ng(f'manifestがJSONでない: {e}'); continue
        # 切り分け面のインストール起動先は本体の最終URL（index.html?kg...&kgpwa=<slug>）。
        # 入口stub経由（./<slug>.html）にすると、端末・ブラウザの保存経路によって
        # 本体トップへ巻き戻されていた事故があったため、query付きの最終URLを
        # start_url/idに直指定する（2026-12-30 Kota実機報告）。
        su_start = str(mf.get('start_url') or '')
        if not su_start.startswith('../index.html?') or f'kgpwa={slug}' not in su_start:
            ng('start_urlが本体最終URL（../index.html?...&kgpwa=<slug>）へ直指定でない（入口stub経由だと本体トップへ巻き戻る）')
        if mf.get('id') != mf.get('start_url'): ng('idがstart_urlと不一致')
        if mf.get('scope') != '../': ng('scopeが../でない（本体遷移がPWA範囲外になり崩れる）')
        if mf.get('display') != 'standalone': ng('displayがstandaloneでない')
        if mf.get('theme_color') != theme: ng('theme_colorがレジストリと不一致')
        icons = {(i.get('sizes'), i.get('type')): i.get('src') for i in mf.get('icons', [])}
        for size in ('192x192','512x512'):
            src = icons.get((size,'image/png'))
            if not src: ng(f'{size} PNGアイコンが無い（Androidインストール条件）')
            elif not src.startswith('data:image/png;base64,'): ng(f'{size} アイコンがPNG data URIでない（公開経路がテキスト専用のため埋め込む）')
        for rel in [entry_rel, mf_rel]:
            if f"'./{rel}'" not in worker: ng(f'pwa-worker SHELL_FILESに{rel}が無い')
            if f"'{rel}'" not in bump: ng(f'bump_shell SHELL_INPUTSに{rel}が無い（版数対象外で古いまま残る）')
        print(f'face {slug} ({name}): checked')
    # 共通前提: kgpwa面では前回ページ復元・アンケートで覆わない、ログイン同期を止めない
    if 'kgpwa=' not in account or 'kgIsChildWin' not in account:
        problems.append('account.js: kgpwa面のログイン同期前提が無い')
    if not re.search(r'kgpwa=\|kgpanel=timeline', html):
        problems.append('index.html: PWA面の前回ページ復元ガードが無い')
    for p in problems: print('NG:', p)
    print('PWA faces OK' if not problems else f'PWA faces NG {len(problems)}件')
    return 1 if problems else 0
if __name__ == '__main__':
    sys.exit(main())
