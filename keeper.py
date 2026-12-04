"""Scan keeper for the US Themes Scanner. Standard library only.

The desk's own clock, so weekday scans do not depend only on GitHub's schedule.
It never downloads market data. Two commands:

    python3 keeper.py keeper         # sleep to each Pacific slot, dispatch the scan if it did not run
    python3 keeper.py ensure-keeper  # start a keeper if none is live and the keeper switch is on
    python3 keeper.py watchdog       # watchdog job: do that only when the watchdog switch is on

Slots are Pacific time (America/Los_Angeles, so daylight saving is included), Monday to Friday,
NYSE full closures skipped. Early closes still scan. They match the backup crons in morning-scan.yml:

    5:20, 6:20, 7:20, 8:20, 9:20, 10:20, 11:20, 12:20, and 1:20 PM
    plus 6:50, so the open check does not depend on the 7:20 start

The scan workflow's own guard still decides: 5:15 AM through 2:00 PM, once per Pacific hour,
open check only from 6:40 through 7:25. A backup cron that also fires does not scan twice.

One keeper stays alive. It sleeps until the next slot and dispatches morning-scan.yml with
kind "scheduled" when that slot has no scan yet. A slot more than 25 minutes late is left
behind; the next slot covers the current hour. After 5.5 hours it starts the next keeper
and exits, because a hosted job stops at 6 hours. It stops without chaining when "keeper"
in config.json is false (read from main each wake), or when a newer keeper is already live.
"""

import datetime as dt
import json
import os
import sys
import time
import urllib.request
from zoneinfo import ZoneInfo

UTC = dt.timezone.utc
PT = ZoneInfo("America/Los_Angeles")
SCAN_FILE = "morning-scan.yml"
KEEPER_FILE = "keeper.yml"
# (hour, minute) Pacific, in day order. 13:20 is 1:20 PM.
SLOTS = (
    (5, 20), (6, 20), (6, 50), (7, 20), (8, 20),
    (9, 20), (10, 20), (11, 20), (12, 20), (13, 20),
)
LOOKBACK_MIN = 70
LATE_MIN = 25
EARLY_MIN = 3
CHUNK_MIN = 330
ACTIVE = {"queued", "in_progress", "waiting", "requested", "pending"}
NOT_A_RUN = {"cancelled", "skipped", "startup_failure", "stale"}
# Full NYSE closures, from the NYSE holiday calendar published for 2026-2028.
# Early closes (the day after Thanksgiving, Christmas Eve 2026, July 3 2028) stay open here.
# A year that is not listed is treated as a plain weekday, and the keeper says so.
NYSE_HOLIDAYS = {dt.date.fromisoformat(d) for d in (
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
    "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
    "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19",
    "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
)}
HOLIDAY_YEARS = {2026, 2027, 2028}


def parse_time(value):
    if not value:
        return None
    return dt.datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)


def pt_date(when):
    return when.astimezone(PT).date()


def slots_for_day(day):
    """UTC instants for one Pacific calendar date. Empty on Saturday and Sunday."""
    if day.weekday() >= 5:
        return []
    return [
        dt.datetime(day.year, day.month, day.day, hour, minute, tzinfo=PT).astimezone(UTC)
        for hour, minute in SLOTS
    ]


def market_slots_for_day(day):
    """Weekday slots, minus full NYSE closures."""
    if day in NYSE_HOLIDAYS:
        return []
    return slots_for_day(day)


def next_slot(after):
    """First market slot strictly after `after`."""
    start = after.astimezone(PT).date() - dt.timedelta(days=1)
    for ahead in range(0, 14):
        for when in market_slots_for_day(start + dt.timedelta(days=ahead)):
            if when > after:
                return when
    return None


def plan(now, deadline, last):
    """('sleep', slot, slot) when the next slot is still ahead and inside this job.
    ('check', now, slot) when that slot is due and not yet too late.
    ('skip', slot, slot) when it is more than LATE_MIN past, so the caller moves on.
    ('handoff', deadline, None) when the next slot is after this job must exit.
    """
    slot = next_slot(last)
    if slot is None or slot > deadline:
        return "handoff", deadline, None
    if now > slot + dt.timedelta(minutes=LATE_MIN):
        return "skip", slot, slot
    if slot > now:
        return "sleep", slot, slot
    return "check", now, slot


def sleep_seconds(now, until):
    return max(0, int((until - now).total_seconds()))


def counts_as_run(run):
    if run.get("status") in ACTIVE:
        return True
    if run.get("conclusion") in NOT_A_RUN:
        return False
    return True


def slot_already_ran(slot, runs, early_min=EARLY_MIN):
    """(True, why) when a real scan was created at or after slot - early_min."""
    begin = slot - dt.timedelta(minutes=early_min)
    for run in runs:
        created = parse_time(run.get("created_at"))
        if created is None or created < begin:
            continue
        if counts_as_run(run):
            return True, "run %s created %s (%s)" % (run.get("id"), created.strftime("%H:%M"), run.get("status"))
    return False, "no scan since %s" % slot.strftime("%Y-%m-%d %H:%M UTC")


def flag(cfg, key):
    """Missing key stays on. JSON false turns that one switch off."""
    if not isinstance(cfg, dict) or key not in cfg:
        return True
    return cfg[key] is not False


def keeper_on(cfg):
    return flag(cfg, "keeper")


def watchdog_on(cfg):
    return flag(cfg, "watchdog")


def live_keepers(keeper_runs, my_id=None):
    return [run for run in keeper_runs if run.get("status") in ACTIVE and str(run.get("id")) != str(my_id)]


def should_yield(my_id, keeper_runs):
    newer = [run for run in live_keepers(keeper_runs, my_id) if int(run.get("id") or 0) > int(my_id or 0)]
    if not newer:
        return False, ""
    return True, "newer keeper %s is %s" % (newer[0].get("id"), newer[0].get("status"))


def should_start_keeper(keeper_runs, enabled=True):
    if not enabled:
        return False, "keeper switch is off"
    live = live_keepers(keeper_runs)
    if live:
        return False, "keeper %s is already %s" % (live[0].get("id"), live[0].get("status"))
    return True, "no live keeper"


def holiday_note(slot):
    if slot is not None and pt_date(slot).year not in HOLIDAY_YEARS:
        return " (no NYSE holiday list for %d yet: every weekday counts)" % pt_date(slot).year
    return ""


def _api(method, path, body=None):
    repo = os.environ["GITHUB_REPOSITORY"]
    url = "https://api.github.com/repos/%s%s" % (repo, path)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "themes-scanner-keeper",
    })
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read()
        return json.loads(raw) if raw else {}


def fetch_runs(n=30):
    return _api("GET", "/actions/workflows/%s/runs?per_page=%d" % (SCAN_FILE, n)).get("workflow_runs", [])


def fetch_keeper_runs(n=20):
    return _api("GET", "/actions/workflows/%s/runs?per_page=%d" % (KEEPER_FILE, n)).get("workflow_runs", [])


def read_config(path="config.json"):
    try:
        with open(path) as handle:
            return json.load(handle)
    except Exception:
        return {}


def live_config(path="config.json"):
    """config.json as it is on main right now, so a switch flipped mid-sleep is obeyed."""
    try:
        repo = os.environ["GITHUB_REPOSITORY"]
        req = urllib.request.Request(
            "https://api.github.com/repos/%s/contents/config.json?ref=main" % repo,
            headers={
                "Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
                "Accept": "application/vnd.github.raw+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "themes-scanner-keeper",
            },
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read())
    except Exception as exc:
        print("could not read config.json from main (%s), using the checkout" % exc, flush=True)
        return read_config(path)


def _dispatch(workflow, inputs, tries=3):
    for attempt in range(tries):
        try:
            _api("POST", "/actions/workflows/%s/dispatches" % workflow, {"ref": "main", "inputs": inputs})
            return True
        except Exception as exc:
            print("dispatch %s failed (%s), try %d of %d" % (workflow, exc, attempt + 1, tries), flush=True)
            time.sleep(20)
    return False


def _dry(env):
    return str(env.get("DRY_RUN", "")).lower() in ("1", "true", "yes")


def ensure_keeper(cfg=None, dry=False):
    cfg = live_config() if cfg is None else cfg
    try:
        runs = fetch_keeper_runs() if keeper_on(cfg) else []
    except Exception as exc:
        print("ensure-keeper: could not read keeper runs (%s), leaving it" % exc, flush=True)
        return False
    start, why = should_start_keeper(runs, keeper_on(cfg))
    print("ensure-keeper:", "START" if start else "NONE", "-", why, "(dry run)" if dry else "", flush=True)
    if start and not dry:
        return _dispatch(KEEPER_FILE, {})
    return False


def run_keeper(env, now=None, sleep=time.sleep, fetch_scans=None, fetch_keepers=None, dispatch=None):
    """The keeper job's loop. Tests pass the clock and the GitHub calls in."""
    now = now or (lambda: dt.datetime.now(UTC).replace(microsecond=0))
    fetch_scans = fetch_scans or fetch_runs
    fetch_keepers = fetch_keepers or fetch_keeper_runs
    dispatch = dispatch or _dispatch
    me = env.get("GITHUB_RUN_ID")
    started = now()
    deadline = started + dt.timedelta(minutes=CHUNK_MIN)
    last = started - dt.timedelta(minutes=LOOKBACK_MIN)
    print("keeper: started %s, hands off at %s" % (started.strftime("%Y-%m-%d %H:%M UTC"), deadline.strftime("%H:%M UTC")), flush=True)
    while True:
        if not keeper_on(live_config()):
            print("keeper: switch is off, stopping (no next keeper)", flush=True)
            return "off"
        try:
            yield_, why = should_yield(me, fetch_keepers())
        except Exception as exc:
            yield_, why = False, ""
            print("keeper: could not read keeper runs (%s)" % exc, flush=True)
        if yield_:
            print("keeper: stepping aside -", why, flush=True)
            return "yield"
        kind, when, slot = plan(now(), deadline, last)
        if kind == "handoff":
            upcoming = next_slot(last)
            print("keeper: hand off at %s%s, sleeping %d s" % (
                when.strftime("%Y-%m-%d %H:%M UTC"), holiday_note(upcoming), sleep_seconds(now(), when)), flush=True)
            sleep(sleep_seconds(now(), when))
            if not keeper_on(live_config()):
                continue
            try:
                others = live_keepers(fetch_keepers(), me)
            except Exception:
                others = []
            if others:
                print("keeper: keeper %s is already live, not chaining" % others[0].get("id"), flush=True)
                return "yield"
            ok = dispatch(KEEPER_FILE, {})
            print("keeper: handed off to the next keeper" if ok else "keeper: hand-off failed, the watchdog will restart one", flush=True)
            return "handoff"
        if kind == "skip":
            print("keeper: %s is more than %d min late, leaving it" % (slot.strftime("%H:%M UTC"), LATE_MIN), flush=True)
            last = slot
            continue
        if kind == "sleep":
            print("keeper: next slot %s PT%s, sleeping %d s" % (
                slot.astimezone(PT).strftime("%a %H:%M"), holiday_note(slot), sleep_seconds(now(), when)), flush=True)
            sleep(sleep_seconds(now(), when))
            if not keeper_on(live_config()):
                continue
            if now() > slot + dt.timedelta(minutes=LATE_MIN):
                last = slot
                continue
        try:
            runs = fetch_scans()
        except Exception as exc:
            print("keeper: could not read scan runs (%s), retrying in 60 s" % exc, flush=True)
            sleep(60)
            continue
        covered, why = slot_already_ran(slot, runs)
        print("keeper:", "SKIP" if covered else "DISPATCH", "-", why, flush=True)
        if not covered:
            ok = dispatch(SCAN_FILE, {"kind": "scheduled"})
            if not ok:
                print("keeper: dispatch failed, retrying in 60 s", flush=True)
                sleep(60)
                continue
            print("keeper: dispatched one scheduled scan", flush=True)
        last = slot


def main(argv):
    cmd = argv[1] if len(argv) > 1 else ""
    dry = _dry(os.environ)
    if cmd == "keeper":
        run_keeper(os.environ)
        return 0
    if cmd == "ensure-keeper":
        ensure_keeper(dry=dry)
        return 0
    if cmd == "watchdog":
        cfg = live_config()
        if not watchdog_on(cfg):
            print("watchdog: switch is off", flush=True)
            return 0
        ensure_keeper(cfg, dry=dry)
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
