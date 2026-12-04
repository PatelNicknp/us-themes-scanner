"""Slot clock for the scan keeper: Pacific time, daylight saving, and NYSE holidays."""

import datetime as dt
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import keeper

UTC = dt.timezone.utc


def at(year, month, day, hour, minute):
    return dt.datetime(year, month, day, hour, minute, tzinfo=UTC)


class SlotClock(unittest.TestCase):
    def test_winter_and_summer_slots_differ_by_an_hour(self):
        winter = keeper.market_slots_for_day(dt.date(2026, 12, 7))
        summer = keeper.market_slots_for_day(dt.date(2026, 7, 13))
        self.assertEqual(len(winter), 10)
        self.assertEqual(len(summer), 10)
        self.assertEqual(winter[0], at(2026, 12, 7, 13, 20))
        self.assertEqual(summer[0], at(2026, 7, 13, 12, 20))
        self.assertEqual(winter[1], at(2026, 12, 7, 14, 20))
        self.assertEqual(winter[2], at(2026, 12, 7, 14, 50))
        self.assertEqual(summer[2], at(2026, 7, 13, 13, 50))
        self.assertEqual(winter[-1], at(2026, 12, 7, 21, 20))
        self.assertEqual(summer[-1], at(2026, 7, 13, 20, 20))

    def test_spring_forward_and_fall_back(self):
        before = keeper.market_slots_for_day(dt.date(2026, 3, 2))
        after = keeper.market_slots_for_day(dt.date(2026, 3, 9))
        fallen = keeper.market_slots_for_day(dt.date(2026, 11, 2))
        self.assertEqual(before[0], at(2026, 3, 2, 13, 20))
        self.assertEqual(after[0], at(2026, 3, 9, 12, 20))
        self.assertEqual(fallen[0], at(2026, 11, 2, 13, 20))
        self.assertEqual(after[2], at(2026, 3, 9, 13, 50))

    def test_weekends_holidays_and_early_closes(self):
        self.assertEqual(keeper.market_slots_for_day(dt.date(2026, 12, 5)), [])
        self.assertEqual(keeper.market_slots_for_day(dt.date(2026, 12, 25)), [])
        self.assertEqual(keeper.market_slots_for_day(dt.date(2026, 4, 3)), [])
        self.assertEqual(keeper.market_slots_for_day(dt.date(2026, 7, 3)), [])
        self.assertEqual(keeper.market_slots_for_day(dt.date(2027, 6, 18)), [])
        self.assertEqual(len(keeper.market_slots_for_day(dt.date(2026, 11, 27))), 10)
        self.assertEqual(len(keeper.market_slots_for_day(dt.date(2026, 12, 24))), 10)

    def test_next_slot_skips_the_weekend_and_good_friday(self):
        after_friday = at(2026, 12, 4, 21, 20)
        self.assertEqual(keeper.next_slot(after_friday), at(2026, 12, 7, 13, 20))
        after_thursday = at(2026, 4, 2, 21, 20)
        self.assertEqual(keeper.next_slot(after_thursday), at(2026, 4, 6, 12, 20))
        before_open_check = at(2026, 12, 7, 14, 20)
        self.assertEqual(keeper.next_slot(before_open_check), at(2026, 12, 7, 14, 50))

    def test_plan_sleeps_until_the_slot_and_hands_off_overnight(self):
        morning = at(2026, 12, 7, 13, 0)
        deadline = morning + dt.timedelta(minutes=330)
        kind, when, slot = keeper.plan(morning, deadline, morning - dt.timedelta(minutes=70))
        self.assertEqual(kind, "sleep")
        self.assertEqual(slot, at(2026, 12, 7, 13, 20))
        self.assertEqual(when, slot)

        evening = at(2026, 12, 4, 22, 0)
        kind, when, slot = keeper.plan(evening, evening + dt.timedelta(minutes=330), evening)
        self.assertEqual(kind, "handoff")
        self.assertEqual(when, evening + dt.timedelta(minutes=330))
        self.assertIsNone(slot)

    def test_a_late_slot_is_skipped_and_a_recent_one_is_checked(self):
        slot = at(2026, 12, 7, 13, 20)
        deadline = slot + dt.timedelta(hours=5)
        kind, _, got = keeper.plan(slot + dt.timedelta(minutes=10), deadline, slot - dt.timedelta(minutes=1))
        self.assertEqual((kind, got), ("check", slot))
        kind, got, _ = keeper.plan(slot + dt.timedelta(minutes=30), deadline, slot - dt.timedelta(minutes=1))
        self.assertEqual(kind, "skip")
        self.assertEqual(got, slot)

    def test_six_fifty_is_not_covered_by_the_six_twenty_scan(self):
        slot = at(2026, 12, 7, 14, 50)
        earlier = {"id": 1, "status": "completed", "conclusion": "success", "created_at": "2026-12-07T14:20:00Z"}
        covered, _ = keeper.slot_already_ran(slot, [earlier])
        self.assertFalse(covered)
        nearby = {"id": 2, "status": "queued", "conclusion": None, "created_at": "2026-12-07T14:48:00Z"}
        covered, _ = keeper.slot_already_ran(slot, [earlier, nearby])
        self.assertTrue(covered)
        cancelled = {"id": 3, "status": "completed", "conclusion": "cancelled", "created_at": "2026-12-07T14:50:00Z"}
        covered, _ = keeper.slot_already_ran(slot, [cancelled])
        self.assertFalse(covered)

    def test_switches_are_independent_and_default_on(self):
        self.assertTrue(keeper.keeper_on({}))
        self.assertTrue(keeper.watchdog_on({"keeper": False}))
        self.assertFalse(keeper.keeper_on({"keeper": False}))
        self.assertFalse(keeper.watchdog_on({"watchdog": False}))
        start, _ = keeper.should_start_keeper([], enabled=False)
        self.assertFalse(start)
        start, _ = keeper.should_start_keeper([{"id": 4, "status": "in_progress"}], enabled=True)
        self.assertFalse(start)
        start, _ = keeper.should_start_keeper([{"id": 4, "status": "completed"}], enabled=True)
        self.assertTrue(start)
        yield_, _ = keeper.should_yield(3, [{"id": 9, "status": "queued"}])
        self.assertTrue(yield_)
        yield_, _ = keeper.should_yield(9, [{"id": 3, "status": "queued"}])
        self.assertFalse(yield_)


if __name__ == "__main__":
    unittest.main()
