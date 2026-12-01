#!/usr/bin/env bash
# Publish the static export to the public site repo. Source, scripts, and
# data/cache never go there. SITE_DEPLOY_TOKEN is a repo secret; do not echo it.
set -euo pipefail

SITE_REPO="PatelNicknp/us-themes-scanner-site"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT_DIR:-$ROOT/out}"

if [ -z "${SITE_DEPLOY_TOKEN:-}" ]; then
  echo "SITE_DEPLOY_TOKEN is not set." >&2
  exit 1
fi

if [ ! -f "$OUT/index.html" ]; then
  echo "Static export is missing. Run npm run build first." >&2
  exit 1
fi

if [ -f "$OUT/package.json" ] || [ -d "$OUT/data/cache" ] || [ -d "$OUT/scripts" ]; then
  echo "Refusing to publish source, scripts, or data/cache." >&2
  exit 1
fi

touch "$OUT/.nojekyll"

if [ "${DRY_RUN:-}" = "1" ]; then
  echo "Dry run. Would force-publish the export to ${SITE_REPO} main, with .nojekyll."
  exit 0
fi

STAGE="$(mktemp -d)"
cleanup() {
  rm -rf "$STAGE"
}
trap cleanup EXIT

cp -a "$OUT"/. "$STAGE"/
rm -rf "$STAGE/.git"
touch "$STAGE/.nojekyll"

git -C "$STAGE" init -b main
git -C "$STAGE" add -A
git -C "$STAGE" -c user.name="Themes Scanner" -c user.email="actions@users.noreply.github.com" commit -m "Publish site"
git -C "$STAGE" push --force "https://x-access-token:${SITE_DEPLOY_TOKEN}@github.com/${SITE_REPO}.git" HEAD:main

# Serve the site repo's main branch at its root. 409 means Pages already exists.
API="https://api.github.com/repos/${SITE_REPO}/pages"
AUTH=(-H "Authorization: Bearer ${SITE_DEPLOY_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")
BODY='{"build_type":"legacy","source":{"branch":"main","path":"/"}}'
CODE="$(curl -sS -o /tmp/themes-pages.json -w "%{http_code}" -X POST "${AUTH[@]}" "$API" -d "$BODY")"
if [ "$CODE" = "409" ] || [ "$CODE" = "422" ]; then
  CODE="$(curl -sS -o /tmp/themes-pages.json -w "%{http_code}" -X PUT "${AUTH[@]}" "$API" -d "$BODY")"
fi
case "$CODE" in
  200|201|204)
    echo "GitHub Pages is set to main at /."
    ;;
  *)
    echo "GitHub Pages setup failed with HTTP ${CODE}." >&2
    exit 1
    ;;
esac
