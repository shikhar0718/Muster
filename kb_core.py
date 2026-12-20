"""Backwards-compatible core API facade re-exporting backend package modules."""

from __future__ import annotations

from backend import (
    DEFAULT_DB_PATH,
    DEFAULT_NOTES_DIR,
    NTP_EPOCH_DELTA,
    SUBJECT_PALETTE,
    VALID_MASTERY,
    VALID_RESOURCE_KINDS,
    ExternalTimeError,
    KnowledgeBase,
    KnowledgeBaseError,
    NotFoundError,
    ValidationError,
    get_external_time_info,
    get_external_utc_now,
    now_iso,
    reset_external_time_cache,
    today_str,
    validate_date,
    validate_not_future_date,
)
from backend.external_time import _fetch_external_utc_epoch, _parse_ntp_packet
from backend.utils import escape_like, normalize_tags, slugify_filename

__all__ = [
    "DEFAULT_DB_PATH",
    "DEFAULT_NOTES_DIR",
    "NTP_EPOCH_DELTA",
    "SUBJECT_PALETTE",
    "VALID_MASTERY",
    "VALID_RESOURCE_KINDS",
    "ExternalTimeError",
    "KnowledgeBase",
    "KnowledgeBaseError",
    "NotFoundError",
    "ValidationError",
    "_fetch_external_utc_epoch",
    "_parse_ntp_packet",
    "escape_like",
    "get_external_time_info",
    "get_external_utc_now",
    "normalize_tags",
    "now_iso",
    "reset_external_time_cache",
    "slugify_filename",
    "today_str",
    "validate_date",
    "validate_not_future_date",
]
