"""External NTP/HTTPS clock verification, concurrent probing, and non-future date validation."""

from __future__ import annotations

import concurrent.futures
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
MIN_BACKGROUND_RETRY_INTERVAL = 15.0

_time_lock = threading.Lock()
_fetch_cond = threading.Condition(_time_lock)
_time_cache: dict[str, Any] = {
    "utc_epoch": None,
    "monotonic": None,
    "source": "",
    "preferred_source": "",
    "refreshing": False,
    "last_refresh_attempt_mono": None,
}


def reset_external_time_cache() -> None:
    """Clear the cached external UTC timestamp (primarily for testing or forced refresh)."""
    with _fetch_cond:
        _time_cache["utc_epoch"] = None
        _time_cache["monotonic"] = None
        _time_cache["source"] = ""
        _time_cache["preferred_source"] = ""
        _time_cache["refreshing"] = False
        _time_cache["last_refresh_attempt_mono"] = None
        _fetch_cond.notify_all()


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


def _query_single_ntp(host: str, timeout: float = 1.5) -> tuple[float, str]:
    """Query a single public NTP server over UDP 123."""
    request_packet = b"\x1b" + 47 * b"\0"
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(timeout)
        sock.sendto(request_packet, (host, 123))
        data, _ = sock.recvfrom(1024)
        return _parse_ntp_packet(data), f"ntp:{host}"
    finally:
        sock.close()


def _query_single_https(url: str, timeout: float = 2.0) -> tuple[float, str]:
    """Query a single HTTPS server HEAD response for its Date header."""
    req = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        date_hdr = resp.headers.get("Date")
        if not date_hdr:
            raise ValueError("Missing Date header")
        parsed = email.utils.parsedate_to_datetime(date_hdr)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc).timestamp(), f"https:{url}"


def _fetch_ntp_utc_epoch(timeout: float = 1.5) -> tuple[float, str]:
    """Query public NTP servers sequentially (kept for compatibility and direct checks)."""
    last_err: Exception | None = None
    for host in NTP_HOSTS:
        try:
            return _query_single_ntp(host, timeout=timeout)
        except Exception as exc:
            last_err = exc
    raise ExternalTimeError(f"All NTP queries failed: {last_err}")


def _fetch_https_utc_epoch(timeout: float = 2.0) -> tuple[float, str]:
    """Query HTTPS Date headers sequentially."""
    last_err: Exception | None = None
    for url in HTTPS_TIME_URLS:
        try:
            return _query_single_https(url, timeout=timeout)
        except Exception as exc:
            last_err = exc
    raise ExternalTimeError(f"All HTTPS Date queries failed: {last_err}")


def _fetch_source_by_tag(source_tag: str) -> tuple[float, str]:
    if source_tag.startswith("ntp:"):
        return _query_single_ntp(source_tag[4:], timeout=1.2)
    if source_tag.startswith("https:"):
        return _query_single_https(source_tag[6:], timeout=1.5)
    raise ValueError(f"Unknown source tag: {source_tag}")


def _fetch_external_utc_epoch() -> tuple[float, str]:
    """Race NTP + HTTPS time sources concurrently and return the first valid response."""
    with _time_lock:
        preferred = str(_time_cache.get("preferred_source") or "")

    if preferred:
        try:
            return _fetch_source_by_tag(preferred)
        except Exception:
            pass

    probes: list[Any] = [
        (lambda h=host: _query_single_ntp(h, timeout=1.5)) for host in NTP_HOSTS
    ] + [
        (lambda u=url: _query_single_https(u, timeout=2.0)) for url in HTTPS_TIME_URLS
    ]

    errors: list[str] = []
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=len(probes))
    futures = [executor.submit(fn) for fn in probes]
    try:
        for fut in concurrent.futures.as_completed(futures, timeout=2.5):
            try:
                epoch, source = fut.result()
                return epoch, source
            except Exception as exc:
                errors.append(str(exc))
    except concurrent.futures.TimeoutError:
        errors.append("Timed out waiting for external time servers")
    finally:
        for fut in futures:
            fut.cancel()
        executor.shutdown(wait=False, cancel_futures=True)

    summary = "; ".join(errors[:3]) if errors else "no servers reachable"
    raise ExternalTimeError(
        "Unable to verify external time from NTP or HTTPS servers. "
        f"Check your internet connection ({summary})."
    )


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


def _store_verified_sample(utc_epoch: float, source: str) -> None:
    now_mono = time.monotonic()
    with _fetch_cond:
        _time_cache["utc_epoch"] = utc_epoch
        _time_cache["monotonic"] = now_mono
        _time_cache["source"] = source
        if source.startswith(("ntp:", "https:")) and source != "ntp:mock":
            _time_cache["preferred_source"] = source
        _time_cache["refreshing"] = False
        _fetch_cond.notify_all()


def _trigger_background_refresh() -> None:
    def _worker() -> None:
        try:
            utc_epoch, source = _fetch_external_utc_epoch()
            _store_verified_sample(utc_epoch, source)
        except Exception:
            with _fetch_cond:
                _time_cache["refreshing"] = False
                _fetch_cond.notify_all()

    threading.Thread(target=_worker, daemon=True, name="kb-time-refresh").start()


def get_external_utc_now(force_refresh: bool = False) -> tuple[dt.datetime, str]:
    """Return external UTC datetime using non-blocking monotonic caching & stale-while-revalidate."""
    with _fetch_cond:
        if force_refresh:
            while _time_cache["refreshing"]:
                _fetch_cond.wait(timeout=3.5)
        else:
            while _time_cache["refreshing"] and _time_cache["utc_epoch"] is None:
                _fetch_cond.wait(timeout=3.5)

        now_mono = time.monotonic()
        cached_utc = _time_cache["utc_epoch"]
        cached_mono = _time_cache["monotonic"]
        cached_source = str(_time_cache["source"] or "")

        if not force_refresh and cached_utc is not None and cached_mono is not None:
            elapsed = now_mono - cached_mono
            live_epoch = cached_utc + max(0.0, elapsed)
            if 0 <= elapsed < EXTERNAL_TIME_CACHE_TTL:
                return dt.datetime.fromtimestamp(live_epoch, tz=dt.timezone.utc), cached_source

            last_attempt = _time_cache["last_refresh_attempt_mono"]
            should_refresh = not _time_cache["refreshing"] and (
                last_attempt is None or (now_mono - last_attempt) >= MIN_BACKGROUND_RETRY_INTERVAL
            )
            if should_refresh:
                _time_cache["refreshing"] = True
                _time_cache["last_refresh_attempt_mono"] = now_mono
                _trigger_background_refresh()
            return dt.datetime.fromtimestamp(live_epoch, tz=dt.timezone.utc), cached_source

        _time_cache["refreshing"] = True
        _time_cache["last_refresh_attempt_mono"] = now_mono

    try:
        utc_epoch, source = _fetch_external_utc_epoch()
    except Exception:
        with _fetch_cond:
            _time_cache["refreshing"] = False
            _fetch_cond.notify_all()
        raise

    _store_verified_sample(utc_epoch, source)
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


def audit_now_iso() -> str:
    """Return verified external timestamp when available, else local timestamp for audit fields."""
    try:
        return now_iso()
    except ExternalTimeError:
        return dt.datetime.now(dt.timezone.utc).astimezone(_target_tzinfo()).isoformat(timespec="seconds")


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
