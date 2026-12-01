#!/usr/bin/env bash
# Commit the weekday schedule as PatelNicknp. GitHub runs a cron as the person
# who last changed it, and does not print the token.
set -euo pipefail

if [ -z "${SITE_DEPLOY_TOKEN:-}" ]; then
  echo "SITE_DEPLOY_TOKEN is not set." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/scripts/morning-scan.scheduled.yml"
API="https://api.github.com/repos/PatelNicknp/us-themes-scanner/contents/.github/workflows/morning-scan.yml"

python3 - "$SRC" "$API" <<'PY'
import base64, json, os, sys, urllib.request
src, api = sys.argv[1], sys.argv[2]
token = os.environ["SITE_DEPLOY_TOKEN"]
new = open(src, "rb").read()
headers = {
    "Authorization": f"Bearer {token}",
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "themes-scanner-schedule",
}

def call(method, url, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as res:
            raw = res.read().decode()
            return res.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        raw = err.read().decode()
        print(f"GitHub answered HTTP {err.code}.", file=sys.stderr)
        try:
            message = json.loads(raw).get("message", "")
        except json.JSONDecodeError:
            message = ""
        if message:
            print(message, file=sys.stderr)
        sys.exit(1)

status, current = call("GET", api)
remote = base64.b64decode(current["content"])
if remote == new:
    print("Schedule file already matches.")
    sys.exit(0)

payload = {
    "message": "Schedule weekday scans every hour from 5:30 AM to 1:30 PM Pacific.\n\nGitHub runs a scheduled workflow as the person who last changed its cron. This commit is the repo owner, so the weekday clock can fire.",
    "content": base64.b64encode(new).decode(),
    "sha": current["sha"],
    "branch": "main",
    "author": {"name": "PatelNicknp", "email": "nisuipad96@gmail.com"},
    "committer": {"name": "PatelNicknp", "email": "nisuipad96@gmail.com"},
}
status, saved = call("PUT", api, payload)
sha = saved["commit"]["sha"]
print(f"Committed {sha} as {saved['commit']['author']['name']}.")
status, commit = call("GET", f"https://api.github.com/repos/PatelNicknp/us-themes-scanner/commits/{sha}")
login = (commit.get("author") or {}).get("login")
print(f"GitHub author login: {login}")
if login != "PatelNicknp":
    print("The schedule commit was not attributed to PatelNicknp.", file=sys.stderr)
    sys.exit(1)
PY
