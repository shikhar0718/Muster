"""Tests for external NTP/HTTPS clock verification and future-date rejection."""

from __future__ import annotations

import datetime as dt
import struct
from unittest import mock

from backend import ExternalTimeError, ValidationError, reset_external_time_cache, today_str
from backend.external_time import NTP_EPOCH_DELTA, _parse_ntp_packet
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
