#!/usr/bin/env python3
"""ミニPWA（サブサイト）スキャフォールド生成ツール。

関西イベントガイド（土台）の配下に、テーマ別の小さなPWAを切り出すための雛形。
使い方:
  新規ディレクトリ型:
    python3 tools/pwa/minisite.py --slug circuit --name "サーキット応援ナビ（非公式）" \
        --short-name "サーキットナビ" --accent "#0f766e" --initials "CKT"
  既存の単独HTMLをPWA化する型:
    python3 tools/pwa/minisite.py --existing special/nmb48-34th-ajihen.html \
        --name "NMB48 握手会ナビ（非公式）" --short-name "NMB握手会" \
        --accent "#d63384" --initials "N48"

生成物（新規型）:
  special/<slug>/index.html … 土台からの導線つきトップページ（雛形）
  special/<slug>/manifest.webmanifest
  special/<slug>/icon-192.png / icon-512.png / apple-touch-icon.png
生成物（既存型）:
  special/<対象ファイル名>.webmanifest
  special/icons/<対象名>-icon-*.png と -apple-touch-icon.png
  対象HTMLの <head> に manifest / アイコン / apple-touch-icon の link を差し込む（冪等）

注意:
  - 非公式サイトである旨（「非公式」「ファンによるまとめ」等）を名前または本文に必ず入れること。
    公式ロゴ・公式配色の模倣・「公式」表記は不可。公認を名乗るには主催者との合意が必須。
  - 関西イベントガイドへの導線（../）を必ず置く（土台と行き来できる形）。
  - push前に既存ページ（特殊ページ専用のService Workerはない。SWはrootのものが共有される）
"""
import argparse, os, sys, html, re

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def die(msg): sys.exit('ERROR: ' + msg)

def snap_accent(hex_str):
    h = (hex_str or '').strip().lstrip('#')
    if len(h) not in (6, 3): die('--accent は #rrggbb 形式で指定してください')
    if len(h) == 3: h = ''.join(c*2 for c in h)
    return '#' + h.lower()

def make_icon(path, size, accent, initials, mask_safe=True):
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new('RGB', (size, size), accent)
    d = ImageDraw.Draw(img)
    # 角を丸く見せるための全面グラデーション風帯（単純な2色縦分割）
    r, g, b = tuple(int(accent[i:i+2], 16) for i in (1, 3, 5))
    dark = (max(r-38, 0), max(g-38, 0), max(b-38, 0))
    d.rectangle([0, int(size*0.62), size, size], fill=dark)
    # 文字: 初期（1〜3文字）。マスク可能アイコンは中央80%内に収める（safe zone）
    text = (initials or 'KSG').upper()[:3]
    fsize = int(size * 0.34) if len(text) <= 2 else int(size * 0.24)
    font = None
    for cand in [
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
    ]:
        if os.path.exists(cand):
            font = ImageFont.truetype(cand, fsize)
            break
    if font is None:
        font = ImageFont.load_default()
    try:
        bbox = d.textbbox((0, 0), text, font=font)
    except Exception:
        bbox = (0, 0, d.textlength(text, font=font), fsize)
    w = bbox[2]-bbox[0]; h = bbox[3]-bbox[1]
    d.text(((size-w)/2 - bbox[0], size*0.42 - h/2 - bbox[1]), text, font=font, fill='#ffffff')
    img.save(path, 'PNG')

def write_manifest(path, name, short_name, icon_rel, accent, start_url, scope):
    # icon_rel は例: './icons/<base>-' （既存型）または './'（新規型ディレクトリ内）。
    # 新規型は 'icon-192.png' 形式、既存型は '<base>-icon-192.png' 形式になるよう解釈する
    import json
    manifest = {
        "name": name,
        "short_name": short_name,
        "description": name + " — 関西イベントガイドのサブサイト（非公式）。関西イベントガイド本体にもリンクしています。",
        "start_url": start_url,
        "scope": scope,
        "display": "standalone",
        "background_color": "#ffffff",
        "theme_color": accent,
        "lang": "ja",
        "icons": [
            {"src": icon_rel + ("icon-192.png" if icon_rel == "./" else "icon-192.png"), "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
            {"src": icon_rel + ("icon-512.png" if icon_rel == "./" else "icon-512.png"), "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}
        ]
    }
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

LANDING_TEMPLATE = """<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>{name_esc}</title>
<meta name="description" content="{name_esc}。関西イベントガイドが提供する非公式のまとめページです。最新の掲載情報は関西イベントガイド本体で確認してください。" />
<meta name="theme-color" content="{accent}" />
<link rel="manifest" href="./manifest.webmanifest" />
<link rel="icon" href="./icon-192.png" />
<link rel="apple-touch-icon" href="./apple-touch-icon.png" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="default" />
<meta name="apple-mobile-web-app-title" content="{short_name_esc}" />
<style>
  :root {{ --accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font-family: "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif; line-height: 1.6; color: #1a1d21; background: #f6f6f4; min-height: 100vh; }}
  header.hero {{ background: var(--accent); color: #fff; padding: 20px 18px 26px; }}
  header.hero h1 {{ margin: 6px 0 4px; font-size: 22px; line-height: 1.3; }}
  header.hero p {{ margin: 0; font-size: 13px; opacity: .92; }}
  main {{ max-width: 640px; margin: 0 auto; padding: 18px 16px 48px; }}
  .note {{ background: #fff; border: 1px solid #e2e0db; border-radius: 12px; padding: 10px 12px; font-size: 12.5px; color: #5f666e; margin: 12px 0; }}
  .cta {{ display: block; text-align: center; background: var(--accent); color: #fff; font-weight: 800; font-size: 17px; text-decoration: none; border-radius: 14px; padding: 16px 18px; margin: 18px 0 6px; box-shadow: 0 2px 10px rgba(0,0,0,.18); }}
  .cta small {{ display: block; font-weight: 400; font-size: 12px; opacity: .95; margin-top: 2px; }}
  .links a {{ display: flex; align-items: center; gap: 8px; border: 1px solid #e2e0db; background: #fff; border-radius: 14px; padding: 13px 14px; text-decoration: none; color: inherit; font-weight: 700; margin: 8px 0; }}
  .links a small {{ font-weight: 400; color: #5f666e; display:block; margin-top:2px; }}
</style>
</head>
<body>
<header class="hero">
  <a href="../../" style="color:#fff;opacity:.9;text-decoration:none;font-size:13px">← 関西イベントガイド</a>
  <h1>{name_esc}</h1>
  <p>{cta_label_esc} — 関西イベントガイド非公式ミニサイト</p>
</header>
<main>
  <p class="note">これは関西イベントガイドが提供する<strong>非公式のまとめページ</strong>です（主催者・権利者とは無関係）。最新の掲載情報・チケット・注意事項は必ず公式発表を確認してください。</p>
  <a class="cta" href="{target_esc}">{cta_btn_esc}<small>{cta_sub_esc}</small></a>
  <div class="links">
    <a href="../../">関西イベントガイド本体で探す<small>日程・会場・出演者・チケットから検索できます</small></a>
    <a href="../../#specials">特集ページ一覧<small>このサイトも特集から開けます</small></a>
  </div>
  <p class="note">連絡先・修正依頼は関西イベントガイドの「お問い合わせ」からお願いします。</p>
</main>
</body>
</html>
"""

INDEX_TEMPLATE = """<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>{name_esc}</title>
<meta name="description" content="{name_esc}。関西のイベント情報は関西イベントガイド本体から探せます。" />
<meta name="theme-color" content="{accent}" />
<link rel="manifest" href="./manifest.webmanifest" />
<link rel="icon" href="./icon-192.png" />
<link rel="apple-touch-icon" href="./apple-touch-icon.png" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="default" />
<meta name="apple-mobile-web-app-title" content="{short_name_esc}" />
<style>
  :root {{ --accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font-family: "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif; line-height: 1.6; color: #1a1d21; background: #f6f6f4; }}
  header.hero {{ background: var(--accent); color: #fff; padding: 18px 16px 22px; }}
  header.hero h1 {{ margin: 0 0 4px; font-size: 22px; }}
  header.hero p {{ margin: 0; font-size: 13px; opacity: .92; }}
  main {{ max-width: 720px; margin: 0 auto; padding: 16px 16px 48px; }}
  .note {{ background: #fff; border: 1px solid #e2e0db; border-radius: 12px; padding: 10px 12px; font-size: 12.5px; color: #5f666e; margin: 12px 0; }}
  .links a {{ display: flex; align-items: center; gap: 8px; border: 1px solid #e2e0db; background: #fff; border-radius: 14px; padding: 14px 14px; text-decoration: none; color: inherit; font-weight: 700; margin: 8px 0; }}
  .links a small {{ font-weight: 400; color: #5f666e; display:block; margin-top:2px; }}
  .back {{ display: inline-block; margin-top: 18px; color: var(--accent); font-weight: 700; text-decoration: none; }}
</style>
</head>
<body>
<header class="hero">
  <a href="../../" style="color:#fff;opacity:.9;text-decoration:none;font-size:13px">← 関西イベントガイド</a>
  <h1>{name_esc}</h1>
  <p>{short_name_esc} — 関西イベントガイドのサブサイト</p>
</header>
<main>
  <p class="note">これは関西イベントガイドが提供する<strong>非公式のファン向けミニサイト</strong>です。主催者・権利者とは関係ありません。掲載情報は変わることがあるので、必ず公式発表を確認してください。</p>
  <div class="links">
    <a href="../../">関西イベントガイド（土台）で全イベントを探す<small>日程・会場・出演者・チケットから検索できます</small></a>
    <a href="../../#/curated/">特集ページ一覧を見る<small>このサイトも特集ページから開けます</small></a>
    <a href="../../?q={query_esc}">「{short_name_esc}」で条件検索<small>関西イベントガイド本体の検索に飛びます</small></a>
  </div>
  <p class="note">公式情報・問い合わせは各主催者・会場の案内をご確認ください。</p>
  <a class="back" href="../../">← 関西イベントガイドに戻る</a>
</main>
</body>
</html>
"""

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slug', help='NEW: special/<slug>/ ディレクトリ名（英小文字・数字・ハイフン）')
    ap.add_argument('--existing', help='EXISTING: PWA化する既存HTML（リポジトリルート相対）')
    ap.add_argument('--name', required=True)
    ap.add_argument('--short-name', required=True)
    ap.add_argument('--accent', required=True, help='#rrggbb')
    ap.add_argument('--initials', default='KSG')
    ap.add_argument('--kind', choices=['theme', 'event', 'curated'], default='theme',
                    help='theme=汎用テーマ（既定） / event=指定イベントの特設PWA / curated=特集ページ（シート）のPWA')
    ap.add_argument('--event-id', help='kind=event: イベントID（関西イベントガイドの ?event=<id> を開く）')
    ap.add_argument('--curated-slug', help='kind=curated: 特集ページのslug（関西イベントガイドの #/curated/<slug> を開く）')
    ap.add_argument('--query', default='', help='土台検索リンクのクエリ（既定: short-name）')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    accent = snap_accent(a.accent)
    if not a.slug and not a.existing: die('--slug（新規）か --existing（既存）を指定してください')

    if a.slug:
        if not re.match(r'^[a-z0-9][a-z0-9-]{1,40}$', a.slug): die('--slug は英小文字・数字・ハイフンで（例: circuit-navi）')
        target_dir = os.path.join(REPO, 'special', a.slug)
        if os.path.exists(target_dir): die('既に存在します: ' + target_dir)
        icons = target_dir
        q = a.query or a.short_name
        if a.kind == 'theme':
            index_html = INDEX_TEMPLATE.format(
                name=a.name, name_esc=html.escape(a.name),
                short_name_esc=html.escape(a.short_name),
                accent=accent, query_esc=html.escape(q),
            )
        else:
            if a.kind == 'event':
                if not a.event_id: die('--kind event には --event-id <id> が必要です（関西イベントガイドのイベントID）')
                target = '../../?event=' + str(a.event_id)
                cta_label = '指定イベント特設'
                cta_btn = 'イベントの詳細を開く'
                cta_sub = '関西イベントガイドの詳細画面で日程・出演・チケットを確認'
            else:  # curated
                if not a.curated_slug: die('--kind curated には --curated-slug <slug> が必要です（シート「まとめページ」のslug）')
                target = '../../#/curated/' + a.curated_slug
                cta_label = '特集ページPWA'
                cta_btn = '特集ページを開く'
                cta_sub = '関西イベントガイド内の特集ページへ移動します'
            index_html = LANDING_TEMPLATE.format(
                name_esc=html.escape(a.name),
                short_name_esc=html.escape(a.short_name),
                accent=accent,
                target_esc=target,
                cta_label_esc=html.escape(cta_label),
                cta_btn_esc=html.escape(cta_btn),
                cta_sub_esc=html.escape(cta_sub),
            )
        files = [
            (os.path.join(target_dir, 'index.html'), index_html),
            (os.path.join(target_dir, 'manifest.webmanifest'), None),  # write_manifestで
        ]
        if not a.dry_run:
            os.makedirs(target_dir, exist_ok=True)
            with open(files[0][0], 'w', encoding='utf-8') as f: f.write(index_html)
            make_icon(os.path.join(target_dir, 'icon-192.png'), 192, accent, a.initials)
            make_icon(os.path.join(target_dir, 'icon-512.png'), 512, accent, a.initials)
            make_icon(os.path.join(target_dir, 'apple-touch-icon.png'), 180, accent, a.initials)
            write_manifest(files[1][0], a.name, a.short_name, './', accent, './', './')
        print('planned files (new):')
        for rel in ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']:
            print('  special/%s/%s' % (a.slug, rel))
        return

    # 既存HTMLをPWA化
    src = os.path.join(REPO, a.existing)
    if not os.path.isfile(src): die('not found: ' + src)
    base = os.path.splitext(os.path.basename(src))[0]
    icons_dir = os.path.join(REPO, 'special', 'icons')
    manifest_path = os.path.join(REPO, 'special', base + '.webmanifest')
    start_url = './' + base + '.html'
    scope = start_url
    if not a.dry_run:
        os.makedirs(icons_dir, exist_ok=True)
        for size in (192, 512):
            make_icon(os.path.join(icons_dir, '%s-icon-%d.png' % (base, size)), size, accent, a.initials)
        make_icon(os.path.join(icons_dir, '%s-apple-touch-icon.png' % base), 180, accent, a.initials)
        write_manifest(manifest_path, a.name, a.short_name, './icons/%s-' % base, accent, start_url, scope)
        # head へ冪等挿入
        with open(src, 'r', encoding='utf-8') as f: content = f.read()
        MARK = '<!-- minisite:manifest -->'
        if MARK not in content:
            tags = (
                '\n  ' + MARK + '\n'
                '  <link rel="manifest" href="./' + base + '.webmanifest" />\n'
                '  <meta name="theme-color" content="' + accent + '" />\n'
                '  <link rel="apple-touch-icon" href="./icons/' + base + '-apple-touch-icon.png" />\n'
                '  <meta name="mobile-web-app-capable" content="yes" />\n'
                '  <meta name="apple-mobile-web-app-capable" content="yes" />\n'
                '  <meta name="apple-mobile-web-app-status-bar-style" content="default" />\n'
                '  <meta name="apple-mobile-web-app-title" content="' + html.escape(a.short_name, quote=True) + '" />\n'
            )
            m = re.search(r'<head[^>]*>', content, re.I)
            if not m: die('<head> が見つかりません: ' + src)
            content = content[:m.end()] + tags + content[m.end():]
            with open(src, 'w', encoding='utf-8') as f: f.write(content)
    print('planned files (existing):')
    print('  special/%s.webmanifest' % base)
    print('  special/icons/{0}-icon-192.png, {0}-icon-512.png, {0}-apple-touch-icon.png'.format(base))
    print('  patch: %s（manifest/apple meta を <head> へ冪等挿入）' % a.existing)

if __name__ == '__main__':
    main()
