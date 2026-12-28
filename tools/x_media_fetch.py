#!/usr/bin/env python3
"""Fetch original photo media from public X posts via the FxTwitter API.

No third-party Python packages are required. This downloads media files locally;
publishing them to the guide's permanent image store is a separate workflow.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API_BASE = "https://api.fxtwitter.com/2/status/"
POST_ID_RE = re.compile(r"(?:x|twitter)\\.com/[^/?#]+/status/(\\d+)", re.IGNORECASE)
MAX_IMAGE_BYTES = 25 * 1024 * 1024
USER_AGENT = "KansaiEventGuide-XMediaFetcher/1.0"


class FetchError(RuntimeError):
    pass


def extract_post_id(post_url: str) -> str:
    match = POST_ID_RE.search(post_url.strip())
    if not match:
        raise FetchError("X投稿URLから投稿IDを読み取れません。/status/数字 のURLを指定してください。")
    return match.group(1)


def _request(url: str, timeout: int = 25):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    return urllib.request.urlopen(request, timeout=timeout)


def fetch_post(post_url: str) -> dict:
    post_id = extract_post_id(post_url)
    api_url = API_BASE + post_id
    try:
        with _request(api_url) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise FetchError(f"FxTwitter APIから投稿情報を取得できません: {exc}") from exc

    if payload.get("code") != 200 or not isinstance(payload.get("status"), dict):
        raise FetchError(f"投稿を取得できません（API code={payload.get('code')}）。削除・非公開・制限中の可能性があります。")

    status = payload["status"]
    media = status.get("media") or {}
    photos = media.get("photos") or []
    if not photos:
        # API v2 also exposes a combined media list. Keep only actual still photos.
        photos = [item for item in (media.get("all") or []) if item.get("type") == "photo"]
    return {
        "post_id": post_id,
        "post_url": status.get("url") or post_url,
        "text": status.get("text") or "",
        "created_at": status.get("created_at"),
        "author": status.get("author") or {},
        "photos": photos,
    }


def _safe_image_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not (host == "twimg.com" or host.endswith(".twimg.com")):
        raise FetchError(f"画像URLのホストが許可対象外です: {host or '(なし)'}")
    return url


def download_photos(post: dict, output_dir: Path) -> list[dict]:
    photos = post.get("photos") or []
    if not photos:
        raise FetchError("この投稿から画像を取得できませんでした（画像なし、またはAPI側で非公開）。")

    output_dir.mkdir(parents=True, exist_ok=True)
    saved = []
    seen = set()
    for index, photo in enumerate(photos, start=1):
        url = _safe_image_url(str(photo.get("url") or ""))
        if url in seen:
            continue
        seen.add(url)
        try:
            with _request(url) as response:
                content_type = response.headers.get_content_type()
                if not content_type.startswith("image/"):
                    raise FetchError(f"画像ではない応答です: {content_type}")
                data = response.read(MAX_IMAGE_BYTES + 1)
        except (urllib.error.URLError, TimeoutError) as exc:
            raise FetchError(f"{index}枚目の画像取得に失敗しました: {exc}") from exc

        if len(data) > MAX_IMAGE_BYTES:
            raise FetchError(f"{index}枚目の画像が上限25MBを超えています。")
        if not data:
            raise FetchError(f"{index}枚目の画像データが空です。")

        ext = mimetypes.guess_extension(content_type) or ".img"
        if ext == ".jpe":
            ext = ".jpg"
        media_id = re.sub(r"[^A-Za-z0-9_-]", "", str(photo.get("id") or ""))[:40]
        suffix = f"_{media_id}" if media_id else ""
        filename = f"{index:02d}{suffix}{ext}"
        destination = output_dir / filename
        destination.write_bytes(data)
        saved.append({
            "file": filename,
            "source_url": url,
            "content_type": content_type,
            "bytes": len(data),
            "width": photo.get("width"),
            "height": photo.get("height"),
            "alt_text": photo.get("altText") or "",
        })
    return saved


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="X投稿から写真を取得して保存します。")
    parser.add_argument("url", help="https://x.com/account/status/123... の投稿URL")
    parser.add_argument("--out", default="x-media", help="保存先ディレクトリ（既定: x-media）")
    args = parser.parse_args(argv)

    try:
        post = fetch_post(args.url)
        saved = download_photos(post, Path(args.out))
        metadata = {
            "source": "FxTwitter API v2",
            "post_id": post["post_id"],
            "post_url": post["post_url"],
            "author": post["author"],
            "created_at": post["created_at"],
            "text": post["text"],
            "images": saved,
        }
        output_dir = Path(args.out)
        (output_dir / "metadata.json").write_text(
            json.dumps(metadata, ensure_ascii=False, indent=2) + "\\n",
            encoding="utf-8",
        )
        print(json.dumps(metadata, ensure_ascii=False, indent=2))
        return 0
    except FetchError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
