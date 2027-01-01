#!/usr/bin/env python3
"""切り分けPWA面を型どおり追加する（2026-12-29）。

使い方:
  python3 tools/pwa/new_pwa_face.py <slug> <表示名> <色#rrggbb> <アイコン1文字> <本体クエリ>
  例: python3 tools/pwa/new_pwa_face.py stage ステージ '#5b3a8e' 舞 'kgpanel=stage'

やること: 入口ページ・manifest・PNGアイコン(180/192/512)生成、
index.html レジストリへ1行、pwa-worker SHELL_FILES と
bump_shell SHELL_INPUTS へ登録。最後に check_pwa_faces.py で判定する。
ストアカード追加と読み込み範囲の意味づけだけは人が行う（docs参照）。
公開は通常手順（bump_shell→prepublish全FAIL行→small files→index→3点一致）。
"""
import base64, io, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def path(rel): return os.path.join(ROOT, rel)
def read(rel): return io.open(path(rel), encoding='utf-8').read()
def write(rel, text): io.open(path(rel), 'w', encoding='utf-8').write(text)
def main():
    if len(sys.argv) != 6:
        print(__doc__); return 2
    slug, name, theme, glyph, query = sys.argv[1:6]
    assert re.fullmatch(r'[a-z0-9-]+', slug), 'slugは英小文字・数字・-'
    assert re.fullmatch(r'#[0-9a-fA-F]{6}', theme), '色は#rrggbb'
    for rel in [f'special/{slug}.html', f'special/{slug}.webmanifest']:
        assert not os.path.exists(path(rel)), f'{rel} は既にある'
    # アイコンはPNG data URIで埋め込む（公開経路がテキスト専用）
    from PIL import Image, ImageDraw, ImageFont
    rgb = tuple(int(theme[i:i+2], 16) for i in (1,3,5))
    icons = {}
    for size in (180,192,512):
        im = Image.new('RGB', (size,size), rgb); d = ImageDraw.Draw(im)
        f = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', int(size*0.52))
        d.text((size/2,size/2), glyph, font=f, fill=(255,255,255), anchor='mm')
        buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
        icons[size] = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
    write(f'special/{slug}.html', f'''<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{name} | 関西イベントガイド</title>
<link rel="manifest" href="./{slug}.webmanifest">
<meta name="theme-color" content="{theme}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="{name}">
<link rel="apple-touch-icon" href="{icons[180]}">
<script>
(function(){{
"use strict";
/* {name}PWA: 本体そのものを直接開く（詳細・絞り込み・ランチャー・設定・
   ログイン同期は本体と同一経路）。中間ページは挟まない。開いた画面
   そのままでホーム画面に追加できるよう、本体側が manifest・名前・
   アイコンをこの面へ切り替える。#/store は引き継がない。 */
var target="../index.html?{query}&kgpwa={slug}"+((location.hash&&location.hash!=="#/store")?location.hash:"");
location.replace(target);
}})();
</script>
</head>
<body>
<p><a href="../index.html?{query}&amp;kgpwa={slug}">{name}を開く</a></p>
</body>
</html>
''')
    write(f'special/{slug}.webmanifest', json.dumps({
        "name": f"関西イベントガイド {name}", "short_name": name,
        # 起動先は本体の最終URL直指定（入口stub経由は本体トップへ
        # 巻き戻される事故があったため。2026-12-30 Kota実機報告）
        "id": f"../index.html?{query}&kgpwa={slug}", "start_url": f"../index.html?{query}&kgpwa={slug}", "scope": "../",
        "display": "standalone", "background_color": "#f6f6f4", "theme_color": theme,
        "icons": [
            {"src": icons[192], "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
            {"src": icons[512], "sizes": "512x512", "type": "image/png", "purpose": "any maskable"},
        ]}, ensure_ascii=False, indent=2) + "\n")
    html = read('index.html')
    marker = '/*KG_PWA_FACES_END*/'
    assert marker in html and f'\n{slug}:{{' not in html
    write('index.html', html.replace(marker, f'{slug}:{{name:"{name}",theme:"{theme}",icon:"{icons[180]}"}},\n{marker}', 1))
    rels = [f'special/{slug}.html', f'special/{slug}.webmanifest']
    worker = read('pwa-worker.js')
    anchor = "  './special/timeline.webmanifest'"
    assert anchor in worker
    write('pwa-worker.js', worker.replace(anchor, anchor + ''.join(f",\n  './{r}'" for r in rels), 1))
    bump = read('tools/pwa/bump_shell.py')
    anchor2 = "    'special/timeline.webmanifest',\n]"
    assert anchor2 in bump
    write('tools/pwa/bump_shell.py', bump.replace(anchor2,
        "    'special/timeline.webmanifest',\n" + ''.join(f"    '{r}',\n" for r in rels) + "]", 1))
    print(f'created face {slug}. 次: ストアカード追加、読み込み範囲の確認、bump_shell、prepublish、公開')
    return 0
if __name__ == '__main__':
    sys.exit(main())
