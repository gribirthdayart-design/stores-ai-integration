#!/usr/bin/env bash
# 独自ドメイン公開用に、単体で動く index.html と画像フォルダを作って zip にする。
# 使い方: ./build_site.sh [出力先ディレクトリ]
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-./_site}"
rm -rf "$OUT/gri-rental-flow" && mkdir -p "$OUT/gri-rental-flow/img"
{
  cat <<'HEAD'
<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="gri birthdayart のレンタルの流れ。ご予約から返送まで、4つのステップでご案内します。">
<meta property="og:title" content="レンタルの流れ | gri birthdayart">
<meta property="og:description" content="ご予約から返送まで、4つのステップでご案内します。">
<meta property="og:image" content="img/hero_blue.jpg">
<meta property="og:type" content="website">
HEAD
  # <title>〜</style> までを head に、残りを body に入れる
  awk '/<\/style>/{print; exit} {print}' gri_rental_flow.html | grep -v 'claude:viewport'
  echo '</head>'
  echo '<body>'
  awk 'f{print} /<\/style>/{f=1}' gri_rental_flow.html
  echo '</body>'
  echo '</html>'
} > "$OUT/gri-rental-flow/index.html"
for f in $(grep -o 'img/[A-Za-z0-9_]*\.[a-z0-9]*' gri_rental_flow.html | sort -u); do [ -f "$f" ] && cp "$f" "$OUT/gri-rental-flow/$f"; done
(cd "$OUT" && rm -f gri-rental-flow.zip && zip -qr gri-rental-flow.zip gri-rental-flow)
echo "$OUT/gri-rental-flow.zip"
