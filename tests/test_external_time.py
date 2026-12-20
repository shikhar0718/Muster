"""Tests for external NTP/HTTPS clock verification and future-date rejection."""

from __future__ import annotations

import datetime as dt
import struct
import time
from unittest import mock

from backend import ExternalTimeError, ValidationError, reset_external_time_cache, today_str
from backend.external_time import (
    NTP_EPOCH_DELTA,
    _fetch_external_utc_epoch,
    _parse_ntp_packet,
)
from helpers import FIXED_EXTERNAL_UTC, BaseKBTestCase


class ExternalTimeTests(BaseKBTestCase):
    def test_external_time_ignores_system_clock_and_blocks_future_dates(self) -> None:
        ntp_seconds = int(FIXED_EXTERNAL_UTC) + NTP_EPOCH_DELTA
        fake_packet = struct.pack("!12I", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ntp_seconds, 0)
        self.assertEqual(int(_parse_ntp_packet(fake_packet)), int(FIXED_EXTERNAL_UTC))

        # Forged laptop clock must not affect today's resolved external date
        fake_dt_cls = mock.MagicMock(wraps=dt.datetime)
        fake_dt_cls.now.return_value = dt.datetime(2030, 5, 1, 10, 0, 0, tzinfo=dt.timezone.utc)
        with mock.patch("backend.external_time.dt.datetime", fake_dt_cls):
            self.assertEqual(today_str(), "2026-12-19")

        with self.assertRaises(ValidationError):
            self.kb.create_daily_log(
                learned_date="2026-12-20",
                subject_name="HLD",
                topic_name="Caching",
                title="Future entry attempt",
            )

        valid_log = self.kb.create_daily_log(
            learned_date="2026-12-19",
            subject_name="HLD",
            topic_name="Caching",
            title="LRU eviction",
        )
        with self.assertRaises(ValidationError):
            self.kb.update_daily_log(valid_log["id"], learned_date="2026-12-25")

        reset_external_time_cache()
        with mock.patch("backend.external_time._fetch_external_utc_epoch", side_effect=ExternalTimeError("offline")):
            with self.assertRaises(ExternalTimeError):
                today_str()

    def test_concurrent_racing_when_ntp_blocked_picks_https_fast(self) -> None:
        reset_external_time_cache()

        def slow_blocked_ntp(*_args, **_kwargs):
            time.sleep(0.5)
            raise OSError("UDP 123 blocked")

        with mock.patch("backend.external_time._query_single_ntp", side_effect=slow_blocked_ntp):
            with mock.patch(
                "backend.external_time._query_single_https",
                return_value=(FIXED_EXTERNAL_UTC, "https:https://cloudflare.com"),
            ):
                t0 = time.monotonic()
                epoch, source = _fetch_external_utc_epoch()
                elapsed = time.monotonic() - t0
                self.assertEqual(int(epoch), int(FIXED_EXTERNAL_UTC))
                self.assertEqual(source, "https:https://cloudflare.com")
                self.assertLess(elapsed, 0.45)

    def test_stale_while_revalidate_and_offline_read_study_mode(self) -> None:
        # Step 1: initial sync succeeds
        self.assertEqual(today_str(), "2026-12-19")

        # Step 2: simulate TTL expiry while offline -> uses monotonic anchor without 503 failure
        with mock.patch("backend.external_time.EXTERNAL_TIME_CACHE_TTL", 0.0):
            with mock.patch(
                "backend.external_time._fetch_external_utc_epoch",
                side_effect=ExternalTimeError("offline"),
            ):
                self.assertEqual(today_str(), "2026-12-19")

        # Step 3: cold offline boot (no verified anchor yet) -> non-date reads/edits work, daily logs stay locked
        reset_external_time_cache()
        with mock.patch(
            "backend.external_time._fetch_external_utc_epoch",
            side_effect=ExternalTimeError("offline"),
        ):
            subj = self.kb.create_subject("Systems")
            topic = self.kb.create_topic(subj["id"], "Caching")
            concept = self.kb.add_concept(topic["id"], "Write-Back Cache", explanation="Dirty pages")
            self.assertEqual(concept["learned_date"], "")
            saved_md = self.kb.save_concept_markdown(concept["id"], "# Write-Back Cache\n\nOffline notes.")
            self.assertIn("Offline notes.", saved_md["content"])

            dash = self.kb.get_dashboard()
            self.assertFalse(dash["time_verified"])
            self.assertEqual(dash["today"], "")
            self.assertEqual(dash["stats"]["topics"], 1)
            self.assertEqual(dash["stats"]["learning_days"], 0)

            with self.assertRaises(ExternalTimeError):
                self.kb.create_daily_log(
                    learned_date="2030-01-01",
                    topic_id=topic["id"],
                    title="Attempted log while offline",
                )
