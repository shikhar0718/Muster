"""External NTP/HTTPS clock verification and non-future date validation."""

from __future__ import annotations

import datetime as dt
import email.utils
import os
import re
import socket
import struct
import threading
import time
import urllib.request
from typing import Any

from .exceptions import ExternalTimeError, ValidationError

NTP_HOSTS = ("time.google.com", "time.cloudflare.com", "pool.ntp.org")
HTTPS_TIME_URLS = ("https://www.google.com", "https://cloudflare.com")
NTP_EPOCH_DELTA = 2208988800
EXTERNAL_TIME_CACHE_TTL = 300.0

_time_lock = threading.Lock()
_time_cache: dict[str, Any] = {
    "utc_epoch": None,
    "monotonic": None,
    "source": "",
}


def reset_external_time_cache() -> None:
    """Clear the cached external UTC timestamp (primarily for testing or forced refresh)."""
    with _time_lock:
        _time_cache["utc_epoch"] = None
        _time_cache["monotonic"] = None
        _time_cache["source"] = ""


def _parse_ntp_packet(packet: bytes) -> float:
    """Extract UTC UNIX epoch seconds from a 48-byte NTP response packet."""
    if len(packet) < 48:
        raise ValueError("Truncated NTP packet")
    unpacked = struct.unpack("!12I", packet[:48])
    tx_seconds = unpacked[10] - NTP_EPOCH_DELTA
    tx_fraction = unpacked[11] / float(1 << 32)
    epoch = tx_seconds + tx_fraction
    if epoch < 1577836800:  # Before 2020-01-01 indicates invalid NTP response
        raise ValueError("Implausible NTP timestamp")
    return epoch


def _fetch_ntp_utc_epoch(timeout: float = 2.0) -> tuple[float, str]:
    """Query public NTP servers over UDP 123 for external UTC time."""
    last_err: Exception | None = None
    request_packet = b"\x1b" + 47 * b"\0"
    for host in NTP_HOSTS:
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(timeout)
            sock.sendto(request_packet, (host, 123))
            data, _ = sock.recvfrom(1024)
            return _parse_ntp_packet(data), f"ntp:{host}"
        except Exception as exc:
            last_err = exc
        finally:
            if sock is not None:
                sock.close()
    raise ExternalTimeError(f"All NTP queries failed: {last_err}")


def _fetch_https_utc_epoch(timeout: float = 3.0) -> tuple[float, str]:
    """Query HTTPS Date headers as a fallback external UTC time source."""
    last_err: Exception | None = None
    for url in HTTPS_TIME_URLS:
        try:
            req = urllib.request.Request(url, method="HEAD")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                date_hdr = resp.headers.get("Date")
                if not date_hdr:
                    raise ValueError("Missing Date header")
                parsed = email.utils.parsedate_to_datetime(date_hdr)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=dt.timezone.utc)
                return parsed.astimezone(dt.timezone.utc).timestamp(), f"https:{url}"
        except Exception as exc:
            last_err = exc
    raise ExternalTimeError(f"All HTTPS Date queries failed: {last_err}")


def _fetch_external_utc_epoch() -> tuple[float, str]:
    """Fetch external UTC epoch seconds from NTP with HTTPS Date header fallback."""
    try:
        return _fetch_ntp_utc_epoch()
    except ExternalTimeError as ntp_err:
        try:
            return _fetch_https_utc_epoch()
        except ExternalTimeError as https_err:
            raise ExternalTimeError(
                "Unable to verify external time from NTP or HTTPS servers. "
                f"Check your internet connection ({ntp_err}; {https_err})."
            ) from https_err


def _target_tzinfo() -> dt.tzinfo:
    """Resolve timezone offset for converting external UTC time to calendar date."""
    offset_env = os.environ.get("KB_TZ_OFFSET", "").strip()
    if offset_env:
        m = re.fullmatch(r"([+-])(\d{2}):(\d{2})", offset_env)
        if m:
            sign = 1 if m.group(1) == "+" else -1
            delta = dt.timedelta(hours=int(m.group(2)), minutes=int(m.group(3))) * sign
            return dt.timezone(delta)
    local_tz = dt.datetime.now(dt.timezone.utc).astimezone().tzinfo
    return local_tz or dt.timezone.utc


def get_external_utc_now(force_refresh: bool = False) -> tuple[dt.datetime, str]:
    """Return external UTC datetime using monotonic delta caching (immune to system clock changes)."""
    with _time_lock:
        now_mono = time.monotonic()
        cached_utc = _time_cache["utc_epoch"]
        cached_mono = _time_cache["monotonic"]
        if (
            not force_refresh
            and cached_utc is not None
            and cached_mono is not None
            and 0 <= (now_mono - cached_mono) < EXTERNAL_TIME_CACHE_TTL
        ):
            live_epoch = cached_utc + (now_mono - cached_mono)
            return dt.datetime.fromtimestamp(live_epoch, tz=dt.timezone.utc), _time_cache["source"]

        utc_epoch, source = _fetch_external_utc_epoch()
        _time_cache["utc_epoch"] = utc_epoch
        _time_cache["monotonic"] = time.monotonic()
        _time_cache["source"] = source
        return dt.datetime.fromtimestamp(utc_epoch, tz=dt.timezone.utc), source


def get_external_time_info(force_refresh: bool = False) -> dict[str, str]:
    """Return external verified time details including local calendar date."""
    utc_dt, source = get_external_utc_now(force_refresh=force_refresh)
    local_dt = utc_dt.astimezone(_target_tzinfo())
    return {
        "today": local_dt.date().isoformat(),
        "now": local_dt.isoformat(timespec="seconds"),
        "utc": utc_dt.isoformat(timespec="seconds"),
        "source": source,
    }


def now_iso() -> str:
    """Return external-time-derived local ISO-8601 timestamp with second precision."""
    utc_dt, _ = get_external_utc_now()
    return utc_dt.astimezone(_target_tzinfo()).isoformat(timespec="seconds")


def today_str() -> str:
    """Return today's YYYY-MM-DD date calculated from external network time."""
    utc_dt, _ = get_external_utc_now()
    return utc_dt.astimezone(_target_tzinfo()).date().isoformat()


def validate_date(date_str: str) -> str:
    """Validate and normalize a YYYY-MM-DD date string."""
    cleaned = (date_str or "").strip()
    try:
        parsed = dt.date.fromisoformat(cleaned)
    except ValueError as exc:
        raise ValidationError(f"Invalid date '{date_str}'. Expected YYYY-MM-DD.") from exc
    return parsed.isoformat()


def validate_not_future_date(date_str: str, current_today: str | None = None) -> str:
    """Validate date format and reject dates after external today."""
    clean_date = validate_date(date_str)
    today_iso = current_today or today_str()
    if dt.date.fromisoformat(clean_date) > dt.date.fromisoformat(today_iso):
        raise ValidationError(
            f"Cannot register learning for a future date ({clean_date}). Today's verified date is {today_iso}."
        )
    return clean_date
