#!/usr/bin/env bash
# Commit the weekday schedule as PatelNicknp on this branch. Do not print the token.
set -euo pipefail

if [ -z "${SITE_DEPLOY_TOKEN:-}" ]; then
  echo "SITE_DEPLOY_TOKEN is not set." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/scripts/morning-scan.scheduled.yml"
BRANCH="${GITHUB_REF_NAME:-cursor/fix-scan-timer-dbb9}"

python3 - "$SRC" "$BRANCH" <<'PY'
import base64, json, os, sys, urllib.request
src, branch = sys.argv[1], sys.argv[2]
token = os.environ["SITE_DEPLOY_TOKEN"]
new = open(src, "rb").read()
api = "https://api.github.com/repos/PatelNicknp/us-themes-scanner/contents/.github/workflows/morning-scan.yml"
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
            return json.loads(raw) if raw else {}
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

current = call("GET", f"{api}?ref={branch}")
remote = base64.b64decode(current["content"])
if remote == new:
    print("Schedule file already matches.")
    sys.exit(0)

saved = call("PUT", api, {
    "message": "Widen the weekday scan clock so a late GitHub start still scans.\n\nTicks at :05, :20, :35, and :50 cover each hour in both Pacific clocks. GitHub runs a schedule as the person who last changed its cron, so this commit is the repo owner.",
    "content": base64.b64encode(new).decode(),
    "sha": current["sha"],
    "branch": branch,
    "author": {"name": "PatelNicknp", "email": "nisuipad96@gmail.com"},
    "committer": {"name": "PatelNicknp", "email": "nisuipad96@gmail.com"},
})
sha = saved["commit"]["sha"]
print(f"Committed {sha} on {branch}.")
commit = call("GET", f"https://api.github.com/repos/PatelNicknp/us-themes-scanner/commits/{sha}")
login = (commit.get("author") or {}).get("login")
print(f"GitHub author login: {login}")
if login != "PatelNicknp":
    print("The schedule commit was not attributed to PatelNicknp.", file=sys.stderr)
    sys.exit(1)
PY
