"""Shared test base classes and mocked external clock helpers."""

from __future__ import annotations

import datetime as dt
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend import KnowledgeBase, reset_external_time_cache  # noqa: E402

FIXED_EXTERNAL_UTC = dt.datetime(2026, 12, 19, 14, 0, 0, tzinfo=dt.timezone.utc).timestamp()


class BaseKBTestCase(unittest.TestCase):
    """TestCase with an isolated temp SQLite database and mocked external UTC clock."""

    def setUp(self) -> None:
        reset_external_time_cache()
        self.env_patcher = mock.patch.dict(os.environ, {"KB_TZ_OFFSET": "+05:30"})
        self.env_patcher.start()
        self.time_patcher = mock.patch(
            "backend.external_time._fetch_external_utc_epoch",
            return_value=(FIXED_EXTERNAL_UTC, "ntp:mock"),
        )
        self.time_patcher.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "test_kb.db"
        self.kb = KnowledgeBase(self.db_path)

    def tearDown(self) -> None:
        self.tmp.cleanup()
        self.time_patcher.stop()
        self.env_patcher.stop()
        reset_external_time_cache()
