"""Core storage, query, and export logic for My Knowledge Base."""

from __future__ import annotations

import datetime as dt
import email.utils
import json
import os
import re
import socket
import sqlite3
import struct
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "knowledge_base.db"
DEFAULT_NOTES_DIR = Path(__file__).resolve().parent / "notes"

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

VALID_MASTERY = ("learning", "familiar", "mastered")
VALID_RESOURCE_KINDS = ("article", "video", "book", "docs", "code", "note")
SUBJECT_PALETTE = (
    "#2f6b5d",
    "#5a8f82",
    "#c89b54",
    "#9c7a54",
    "#4b7888",
    "#6e8b63",
    "#b87a56",
    "#657772",
)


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


def escape_like(value: str) -> str:
    """Escape SQL LIKE wildcard characters using backslash."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def normalize_tags(tags: str | list[str] | None) -> str:
    """Normalize comma-separated or list tags into a clean deduplicated string."""
    if tags is None:
        return ""
    if isinstance(tags, str):
        raw_items = tags.split(",")
    else:
        raw_items = [str(item) for item in tags]
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in raw_items:
        tag = re.sub(r"\s+", " ", item.strip())
        if not tag:
            continue
        key = tag.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(tag)
    return ", ".join(cleaned)


def slugify_filename(name: str) -> str:
    """Create a filesystem-safe filename segment."""
    slug = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", name.strip())
    slug = re.sub(r"\s+", " ", slug).strip(". ")
    return slug or "untitled"


class KnowledgeBaseError(Exception):
    """Base domain error raised by KnowledgeBase operations."""


class NotFoundError(KnowledgeBaseError):
    """Raised when a requested entity does not exist."""


class ValidationError(KnowledgeBaseError):
    """Raised when user input fails validation or uniqueness constraints."""


class ExternalTimeError(KnowledgeBaseError):
    """Raised when external network time cannot be verified."""


class KnowledgeBase:
    """SQLite-backed personal knowledge base manager."""

    def __init__(
        self,
        db_path: str | Path | None = None,
        notes_dir: str | Path | None = None,
    ) -> None:
        env_path = os.environ.get("KB_DB_PATH")
        resolved = Path(db_path) if db_path is not None else Path(env_path) if env_path else DEFAULT_DB_PATH
        self.db_path = resolved
        self.db_path.parent.mkdir(parents=True, exist_ok=True)

        env_notes = os.environ.get("KB_NOTES_DIR")
        if notes_dir is not None:
            self.notes_dir = Path(notes_dir)
        elif env_notes:
            self.notes_dir = Path(env_notes)
        elif db_path is not None or env_path:
            self.notes_dir = resolved.parent / "notes"
        else:
            self.notes_dir = DEFAULT_NOTES_DIR
        self.notes_dir.mkdir(parents=True, exist_ok=True)

        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    @staticmethod
    def _ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
        cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS subjects (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    description TEXT NOT NULL DEFAULT '',
                    color TEXT NOT NULL DEFAULT '#2f6b5d',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS topics (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    summary TEXT NOT NULL DEFAULT '',
                    notes TEXT NOT NULL DEFAULT '',
                    note_file TEXT NOT NULL DEFAULT '',
                    tags TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(subject_id, name COLLATE NOCASE)
                );

                CREATE TABLE IF NOT EXISTS daily_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    learned_date TEXT NOT NULL,
                    topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    concepts_summary TEXT NOT NULL DEFAULT '',
                    duration_minutes INTEGER CHECK(duration_minutes IS NULL OR duration_minutes >= 0),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS concepts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
                    daily_log_id INTEGER REFERENCES daily_logs(id) ON DELETE SET NULL,
                    title TEXT NOT NULL,
                    explanation TEXT NOT NULL DEFAULT '',
                    example TEXT NOT NULL DEFAULT '',
                    study_markdown TEXT NOT NULL DEFAULT '',
                    note_file TEXT NOT NULL DEFAULT '',
                    mastery TEXT NOT NULL DEFAULT 'learning'
                        CHECK(mastery IN ('learning', 'familiar', 'mastered')),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS resources (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    url TEXT NOT NULL DEFAULT '',
                    kind TEXT NOT NULL DEFAULT 'note'
                        CHECK(kind IN ('article', 'video', 'book', 'docs', 'code', 'note')),
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS topic_relations (
                    topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
                    related_topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
                    relation_note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (topic_id, related_topic_id),
                    CHECK (topic_id < related_topic_id)
                );

                CREATE INDEX IF NOT EXISTS idx_topics_name ON topics(name COLLATE NOCASE);
                CREATE INDEX IF NOT EXISTS idx_topics_subject ON topics(subject_id);
                CREATE INDEX IF NOT EXISTS idx_concepts_topic ON concepts(topic_id);
                CREATE INDEX IF NOT EXISTS idx_concepts_log ON concepts(daily_log_id);
                CREATE INDEX IF NOT EXISTS idx_resources_topic ON resources(topic_id);
                CREATE INDEX IF NOT EXISTS idx_daily_logs_date ON daily_logs(learned_date);
                CREATE INDEX IF NOT EXISTS idx_daily_logs_topic ON daily_logs(topic_id);
                """
            )
            self._ensure_column(conn, "topics", "note_file", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "concepts", "study_markdown", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "concepts", "note_file", "TEXT NOT NULL DEFAULT ''")

    @staticmethod
    def _row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
        return dict(row) if row is not None else None

    @staticmethod
    def _require_non_empty(value: str | None, field_name: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise ValidationError(f"{field_name} cannot be empty.")
        return cleaned

    # ------------------------------------------------------------------
    # Subjects
    # ------------------------------------------------------------------

    def list_subjects(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    s.*,
                    COUNT(DISTINCT t.id) AS topic_count,
                    COUNT(DISTINCT c.id) AS concept_count,
                    COUNT(DISTINCT l.id) AS log_count,
                    MAX(l.learned_date) AS last_learned_date
                FROM subjects s
                LEFT JOIN topics t ON t.subject_id = s.id
                LEFT JOIN concepts c ON c.topic_id = t.id
                LEFT JOIN daily_logs l ON l.topic_id = t.id
                GROUP BY s.id
                ORDER BY s.name COLLATE NOCASE ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def get_subject(self, subject_id: int) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    s.*,
                    COUNT(DISTINCT t.id) AS topic_count,
                    COUNT(DISTINCT c.id) AS concept_count,
                    COUNT(DISTINCT l.id) AS log_count,
                    MAX(l.learned_date) AS last_learned_date
                FROM subjects s
                LEFT JOIN topics t ON t.subject_id = s.id
                LEFT JOIN concepts c ON c.topic_id = t.id
                LEFT JOIN daily_logs l ON l.topic_id = t.id
                WHERE s.id = ?
                GROUP BY s.id
                """,
                (subject_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Subject {subject_id} not found.")
            subject = dict(row)
            subject["topics"] = self.list_topics(subject_id=subject_id)
            return subject

    def create_subject(
        self,
        name: str,
        description: str = "",
        color: str = "",
    ) -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Subject name")
        clean_desc = (description or "").strip()
        ts = now_iso()
        with self._connect() as conn:
            if not color:
                count = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
                color = SUBJECT_PALETTE[count % len(SUBJECT_PALETTE)]
            try:
                cur = conn.execute(
                    """
                    INSERT INTO subjects (name, description, color, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (clean_name, clean_desc, color.strip(), ts, ts),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(f"Subject '{clean_name}' already exists.") from exc
            subject_id = cur.lastrowid
        return self.get_subject(int(subject_id))

    def get_or_create_subject(self, name: str, description: str = "", color: str = "") -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Subject name")
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM subjects WHERE name = ? COLLATE NOCASE",
                (clean_name,),
            ).fetchone()
        if existing is not None:
            return self.get_subject(int(existing["id"]))
        return self.create_subject(clean_name, description=description, color=color)

    def update_subject(
        self,
        subject_id: int,
        name: str | None = None,
        description: str | None = None,
        color: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_subject(subject_id)
        new_name = self._require_non_empty(name, "Subject name") if name is not None else current["name"]
        new_desc = description.strip() if description is not None else current["description"]
        new_color = color.strip() if color is not None and color.strip() else current["color"]
        ts = now_iso()
        with self._connect() as conn:
            try:
                conn.execute(
                    """
                    UPDATE subjects
                    SET name = ?, description = ?, color = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (new_name, new_desc, new_color, ts, subject_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(f"Subject '{new_name}' already exists.") from exc
        return self.get_subject(subject_id)

    def delete_subject(self, subject_id: int) -> None:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM subjects WHERE id = ?", (subject_id,))
            if cur.rowcount == 0:
                raise NotFoundError(f"Subject {subject_id} not found.")

    # ------------------------------------------------------------------
    # Topics
    # ------------------------------------------------------------------

    def list_topics(
        self,
        subject_id: int | None = None,
        tag: str | None = None,
    ) -> list[dict[str, Any]]:
        query = """
            SELECT
                t.*,
                s.name AS subject_name,
                s.color AS subject_color,
                COUNT(DISTINCT c.id) AS concept_count,
                COUNT(DISTINCT CASE WHEN c.mastery = 'mastered' THEN c.id END) AS mastered_count,
                COUNT(DISTINCT r.id) AS resource_count,
                COUNT(DISTINCT l.id) AS log_count,
                MAX(l.learned_date) AS last_learned_date
            FROM topics t
            JOIN subjects s ON s.id = t.subject_id
            LEFT JOIN concepts c ON c.topic_id = t.id
            LEFT JOIN resources r ON r.topic_id = t.id
            LEFT JOIN daily_logs l ON l.topic_id = t.id
        """
        clauses: list[str] = []
        params: list[Any] = []
        if subject_id is not None:
            clauses.append("t.subject_id = ?")
            params.append(subject_id)
        if tag:
            escaped = escape_like(tag.strip())
            clauses.append("t.tags LIKE ? ESCAPE '\\'")
            params.append(f"%{escaped}%")
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " GROUP BY t.id ORDER BY t.updated_at DESC, t.name COLLATE NOCASE ASC"

        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
            topics = [dict(r) for r in rows]
        if tag:
            target = tag.strip().lower()
            topics = [
                t
                for t in topics
                if any(part.strip().lower() == target for part in t["tags"].split(",") if part.strip())
            ]
        return topics

    def search_topics(
        self,
        query: str,
        subject_id: int | None = None,
        include_content: bool = False,
    ) -> list[dict[str, Any]]:
        """Search topics by name (ranked: exact > prefix > substring) and optionally content."""
        cleaned = (query or "").strip()
        if not cleaned:
            return self.list_topics(subject_id=subject_id)

        escaped = escape_like(cleaned)
        like_any = f"%{escaped}%"
        like_prefix = f"{escaped}%"

        where_parts: list[str] = []
        where_params: list[Any] = []
        if include_content:
            where_parts.append(
                """(
                    t.name LIKE ? ESCAPE '\\'
                    OR t.summary LIKE ? ESCAPE '\\'
                    OR t.tags LIKE ? ESCAPE '\\'
                    OR t.notes LIKE ? ESCAPE '\\'
                    OR EXISTS (
                        SELECT 1 FROM concepts cx
                        WHERE cx.topic_id = t.id
                        AND (
                            cx.title LIKE ? ESCAPE '\\'
                            OR cx.explanation LIKE ? ESCAPE '\\'
                            OR cx.study_markdown LIKE ? ESCAPE '\\'
                        )
                    )
                )"""
            )
            where_params.extend([like_any, like_any, like_any, like_any, like_any, like_any, like_any])
        else:
            where_parts.append("t.name LIKE ? ESCAPE '\\'")
            where_params.append(like_any)

        if subject_id is not None:
            where_parts.append("t.subject_id = ?")
            where_params.append(subject_id)

        sql = f"""
            SELECT
                t.*,
                s.name AS subject_name,
                s.color AS subject_color,
                COUNT(DISTINCT c.id) AS concept_count,
                COUNT(DISTINCT CASE WHEN c.mastery = 'mastered' THEN c.id END) AS mastered_count,
                COUNT(DISTINCT r.id) AS resource_count,
                COUNT(DISTINCT l.id) AS log_count,
                MAX(l.learned_date) AS last_learned_date,
                CASE
                    WHEN LOWER(t.name) = LOWER(?) THEN 0
                    WHEN LOWER(t.name) LIKE LOWER(?) ESCAPE '\\' THEN 1
                    WHEN LOWER(t.name) LIKE LOWER(?) ESCAPE '\\' THEN 2
                    ELSE 3
                END AS match_rank
            FROM topics t
            JOIN subjects s ON s.id = t.subject_id
            LEFT JOIN concepts c ON c.topic_id = t.id
            LEFT JOIN resources r ON r.topic_id = t.id
            LEFT JOIN daily_logs l ON l.topic_id = t.id
            WHERE {' AND '.join(where_parts)}
            GROUP BY t.id
            ORDER BY match_rank ASC, t.name COLLATE NOCASE ASC
        """
        full_params = [cleaned, like_prefix, like_any, *where_params]
        with self._connect() as conn:
            rows = conn.execute(sql, full_params).fetchall()
            return [dict(r) for r in rows]

    def search_all(self, query: str) -> dict[str, Any]:
        """Search across topics (by name), concepts, subjects, and daily logs."""
        cleaned = (query or "").strip()
        if not cleaned:
            return {"query": "", "topics": [], "concepts": [], "logs": [], "subjects": []}

        escaped = escape_like(cleaned)
        like_any = f"%{escaped}%"

        topics_by_name = self.search_topics(cleaned, include_content=False)
        topics_expanded = self.search_topics(cleaned, include_content=True)
        seen_topic_ids = {t["id"] for t in topics_by_name}
        extra_topics = [t for t in topics_expanded if t["id"] not in seen_topic_ids]

        with self._connect() as conn:
            concepts = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        c.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM concepts c
                    JOIN topics t ON t.id = c.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE c.title LIKE ? ESCAPE '\\'
                       OR c.explanation LIKE ? ESCAPE '\\'
                       OR c.example LIKE ? ESCAPE '\\'
                       OR c.study_markdown LIKE ? ESCAPE '\\'
                    ORDER BY
                        CASE WHEN LOWER(c.title) LIKE LOWER(?) ESCAPE '\\' THEN 0 ELSE 1 END,
                        c.title COLLATE NOCASE ASC
                    LIMIT 50
                    """,
                    (like_any, like_any, like_any, like_any, like_any),
                ).fetchall()
            ]
            logs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE l.title LIKE ? ESCAPE '\\'
                       OR l.notes LIKE ? ESCAPE '\\'
                       OR l.concepts_summary LIKE ? ESCAPE '\\'
                    ORDER BY l.learned_date DESC, l.id DESC
                    LIMIT 50
                    """,
                    (like_any, like_any, like_any),
                ).fetchall()
            ]
            subjects = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT * FROM subjects
                    WHERE name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\'
                    ORDER BY name COLLATE NOCASE ASC
                    """,
                    (like_any, like_any),
                ).fetchall()
            ]

        return {
            "query": cleaned,
            "topics": topics_by_name,
            "related_topics_by_content": extra_topics,
            "concepts": concepts,
            "logs": logs,
            "subjects": subjects,
        }

    def get_topic(self, topic_id: int) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    t.*,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM topics t
                JOIN subjects s ON s.id = t.subject_id
                WHERE t.id = ?
                """,
                (topic_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Topic {topic_id} not found.")
            topic = dict(row)

            if topic.get("note_file"):
                disk_text = self._read_note_file_if_exists(topic["note_file"])
                if disk_text is not None and disk_text != topic["notes"]:
                    topic["notes"] = disk_text
                    conn.execute(
                        "UPDATE topics SET notes = ? WHERE id = ?",
                        (disk_text, topic_id),
                    )
                topic["abs_note_path"] = str(self.resolve_note_path(topic["note_file"]))
            else:
                topic["abs_note_path"] = ""

            raw_concepts = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT c.*, l.learned_date AS log_date
                    FROM concepts c
                    LEFT JOIN daily_logs l ON l.id = c.daily_log_id
                    WHERE c.topic_id = ?
                    ORDER BY c.created_at ASC, c.id ASC
                    """,
                    (topic_id,),
                ).fetchall()
            ]
            for c in raw_concepts:
                if c.get("note_file"):
                    disk_c = self._read_note_file_if_exists(c["note_file"])
                    if disk_c is not None and disk_c != c["study_markdown"]:
                        c["study_markdown"] = disk_c
                        conn.execute(
                            "UPDATE concepts SET study_markdown = ? WHERE id = ?",
                            (disk_c, c["id"]),
                        )
                    c["abs_note_path"] = str(self.resolve_note_path(c["note_file"]))
                else:
                    c["abs_note_path"] = ""
                c["has_markdown"] = bool(c.get("note_file") or (c.get("study_markdown") or "").strip())
            topic["concepts"] = raw_concepts
            topic["resources"] = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM resources WHERE topic_id = ? ORDER BY created_at DESC, id DESC",
                    (topic_id,),
                ).fetchall()
            ]
            topic["related_topics"] = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        t2.id,
                        t2.name,
                        t2.summary,
                        t2.subject_id,
                        s2.name AS subject_name,
                        s2.color AS subject_color,
                        tr.relation_note,
                        tr.created_at AS linked_at
                    FROM topic_relations tr
                    JOIN topics t2 ON t2.id = CASE
                        WHEN tr.topic_id = ? THEN tr.related_topic_id
                        ELSE tr.topic_id
                    END
                    JOIN subjects s2 ON s2.id = t2.subject_id
                    WHERE tr.topic_id = ? OR tr.related_topic_id = ?
                    ORDER BY s2.name COLLATE NOCASE ASC, t2.name COLLATE NOCASE ASC
                    """,
                    (topic_id, topic_id, topic_id),
                ).fetchall()
            ]
            topic["logs"] = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT * FROM daily_logs
                    WHERE topic_id = ?
                    ORDER BY learned_date DESC, id DESC
                    """,
                    (topic_id,),
                ).fetchall()
            ]
            return topic

    def find_topic_by_name(self, name: str, subject_id: int | None = None) -> dict[str, Any] | None:
        clean_name = (name or "").strip()
        if not clean_name:
            return None
        with self._connect() as conn:
            if subject_id is not None:
                row = conn.execute(
                    "SELECT id FROM topics WHERE subject_id = ? AND name = ? COLLATE NOCASE",
                    (subject_id, clean_name),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT id FROM topics WHERE name = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (clean_name,),
                ).fetchone()
        return self.get_topic(int(row["id"])) if row is not None else None

    def create_topic(
        self,
        subject_id: int,
        name: str,
        summary: str = "",
        notes: str = "",
        tags: str | list[str] | None = "",
        create_note_file: bool = False,
        note_filename: str | None = None,
    ) -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Topic name")
        self.get_subject(subject_id)
        clean_summary = (summary or "").strip()
        clean_notes = notes or ""
        clean_tags = normalize_tags(tags)
        ts = now_iso()
        with self._connect() as conn:
            try:
                cur = conn.execute(
                    """
                    INSERT INTO topics (subject_id, name, summary, notes, tags, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (subject_id, clean_name, clean_summary, clean_notes, clean_tags, ts, ts),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(
                    f"Topic '{clean_name}' already exists in this subject."
                ) from exc
            topic_id = int(cur.lastrowid)
        if create_note_file or note_filename:
            initial = clean_notes or f"# {clean_name}\n\n## Overview\n\n"
            self.save_topic_markdown(topic_id, initial, filename=note_filename)
        return self.get_topic(topic_id)

    def get_or_create_topic(
        self,
        subject_id: int,
        name: str,
        summary: str = "",
        notes: str = "",
        tags: str | list[str] | None = "",
    ) -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Topic name")
        existing = self.find_topic_by_name(clean_name, subject_id=subject_id)
        if existing is not None:
            return existing
        return self.create_topic(subject_id, clean_name, summary=summary, notes=notes, tags=tags)

    def update_topic(
        self,
        topic_id: int,
        subject_id: int | None = None,
        name: str | None = None,
        summary: str | None = None,
        notes: str | None = None,
        tags: str | list[str] | None = None,
    ) -> dict[str, Any]:
        current = self.get_topic(topic_id)
        new_subject_id = subject_id if subject_id is not None else current["subject_id"]
        if new_subject_id != current["subject_id"]:
            self.get_subject(new_subject_id)
        new_name = self._require_non_empty(name, "Topic name") if name is not None else current["name"]
        new_summary = summary.strip() if summary is not None else current["summary"]
        new_notes = notes if notes is not None else current["notes"]
        new_tags = normalize_tags(tags) if tags is not None else current["tags"]
        ts = now_iso()

        with self._connect() as conn:
            try:
                conn.execute(
                    """
                    UPDATE topics
                    SET subject_id = ?, name = ?, summary = ?, notes = ?, tags = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (new_subject_id, new_name, new_summary, new_notes, new_tags, ts, topic_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(
                    f"Topic '{new_name}' already exists in the selected subject."
                ) from exc
        if notes is not None and current.get("note_file"):
            self._write_note_file(current["note_file"], new_notes)
        return self.get_topic(topic_id)

    def delete_topic(self, topic_id: int) -> None:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM topics WHERE id = ?", (topic_id,))
            if cur.rowcount == 0:
                raise NotFoundError(f"Topic {topic_id} not found.")

    def _touch_topic(self, conn: sqlite3.Connection, topic_id: int, ts: str | None = None) -> None:
        conn.execute("UPDATE topics SET updated_at = ? WHERE id = ?", (ts or now_iso(), topic_id))

    # ------------------------------------------------------------------
    # Concepts
    # ------------------------------------------------------------------

    def get_concept(self, concept_id: int) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    c.*,
                    t.name AS topic_name,
                    t.subject_id,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM concepts c
                JOIN topics t ON t.id = c.topic_id
                JOIN subjects s ON s.id = t.subject_id
                WHERE c.id = ?
                """,
                (concept_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Concept {concept_id} not found.")
            concept = dict(row)
            if concept.get("note_file"):
                disk_c = self._read_note_file_if_exists(concept["note_file"])
                if disk_c is not None and disk_c != concept["study_markdown"]:
                    concept["study_markdown"] = disk_c
                    conn.execute(
                        "UPDATE concepts SET study_markdown = ? WHERE id = ?",
                        (disk_c, concept_id),
                    )
                concept["abs_note_path"] = str(self.resolve_note_path(concept["note_file"]))
            else:
                concept["abs_note_path"] = ""
            concept["has_markdown"] = bool(
                concept.get("note_file") or (concept.get("study_markdown") or "").strip()
            )
            return concept

    def find_concept_by_title(self, title: str, topic_id: int | None = None) -> dict[str, Any] | None:
        clean_title = (title or "").strip()
        if not clean_title:
            return None
        with self._connect() as conn:
            if topic_id is not None:
                row = conn.execute(
                    "SELECT id FROM concepts WHERE topic_id = ? AND title = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (topic_id, clean_title),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT id FROM concepts WHERE title = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (clean_title,),
                ).fetchone()
        return self.get_concept(int(row["id"])) if row is not None else None

    def add_concept(
        self,
        topic_id: int,
        title: str,
        explanation: str = "",
        example: str = "",
        mastery: str = "learning",
        daily_log_id: int | None = None,
        study_markdown: str = "",
        create_note_file: bool = False,
        note_filename: str | None = None,
    ) -> dict[str, Any]:
        clean_title = self._require_non_empty(title, "Concept title")
        if mastery not in VALID_MASTERY:
            raise ValidationError(f"Invalid mastery '{mastery}'. Expected one of {VALID_MASTERY}.")
        self.get_topic(topic_id)
        ts = now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO concepts (
                    topic_id, daily_log_id, title, explanation, example, study_markdown, mastery, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    topic_id,
                    daily_log_id,
                    clean_title,
                    (explanation or "").strip(),
                    example or "",
                    study_markdown or "",
                    mastery,
                    ts,
                    ts,
                ),
            )
            self._touch_topic(conn, topic_id, ts)
            concept_id = int(cur.lastrowid)

        if create_note_file or note_filename or (study_markdown and study_markdown.strip()):
            initial = study_markdown if (study_markdown and study_markdown.strip()) else self._default_concept_template(
                clean_title, explanation
            )
            self.save_concept_markdown(concept_id, initial, filename=note_filename)

        return self.get_concept(concept_id)

    @staticmethod
    def _default_concept_template(title: str, explanation: str = "") -> str:
        lines = [f"# {title}", "", "## Overview", ""]
        if explanation and explanation.strip():
            lines.extend([explanation.strip(), ""])
        else:
            lines.extend(["Add your detailed notes here.", ""])
        lines.extend(["## How It Works", "", "", "## Trade-offs & Use Cases", "", "", "## References", ""])
        return "\n".join(lines)

    # ------------------------------------------------------------------
    # Live Markdown Study Files (notes/*.md)
    # ------------------------------------------------------------------

    def resolve_note_path(self, rel_path: str) -> Path:
        cleaned = (rel_path or "").strip().replace("\\", "/").lstrip("/")
        if not cleaned:
            raise ValidationError("Markdown file path cannot be empty.")
        candidate = (self.notes_dir / cleaned).resolve()
        notes_root = self.notes_dir.resolve()
        try:
            candidate.relative_to(notes_root)
        except ValueError as exc:
            raise ValidationError("Invalid Markdown file path outside notes directory.") from exc
        if candidate == notes_root:
            raise ValidationError("Markdown file path must reference a file.")
        return candidate

    def _read_note_file_if_exists(self, rel_path: str) -> str | None:
        if not rel_path:
            return None
        try:
            target = self.resolve_note_path(rel_path)
        except ValidationError:
            return None
        if target.is_file():
            return target.read_text(encoding="utf-8")
        return None

    def _write_note_file(self, rel_path: str, content: str) -> Path:
        target = self.resolve_note_path(rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return target

    def _sanitize_note_relpath(self, raw_path: str, default_dir_parts: tuple[str, ...]) -> str:
        norm = (raw_path or "").strip().replace("\\", "/").strip("/")
        parts = [p for p in norm.split("/") if p]
        if not parts:
            raise ValidationError("Markdown filename cannot be empty.")
        for part in parts:
            if part in (".", "..") or ":" in part:
                raise ValidationError(f"Invalid path segment '{part}' in Markdown filename.")
        safe_parts = [slugify_filename(p) for p in parts]
        if not safe_parts[-1].lower().endswith(".md"):
            safe_parts[-1] = f"{safe_parts[-1]}.md"
        if len(safe_parts) == 1:
            dir_parts = [slugify_filename(d) for d in default_dir_parts]
            return "/".join([*dir_parts, safe_parts[0]])
        return "/".join(safe_parts)

    def _unique_note_relpath(self, rel_path: str, table: str, owner_id: int) -> str:
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT id, note_file FROM {table} WHERE note_file != ''"
            ).fetchall()
            taken = {r["note_file"].lower(): r["id"] for r in rows}

        existing_owner = taken.get(rel_path.lower())
        disk_exists = self.resolve_note_path(rel_path).exists()
        if (existing_owner is not None and existing_owner != owner_id) or (
            disk_exists and existing_owner != owner_id
        ):
            p = Path(rel_path)
            stem = p.stem
            parent = p.parent.as_posix()
            numbered = f"{stem}-{owner_id}.md"
            return f"{parent}/{numbered}" if parent and parent != "." else numbered
        return rel_path

    def get_concept_markdown(self, concept_id: int) -> dict[str, Any]:
        c = self.get_concept(concept_id)
        rel_path = c.get("note_file") or ""
        abs_path = self.resolve_note_path(rel_path) if rel_path else None
        exists_on_disk = bool(abs_path and abs_path.is_file())
        content = c.get("study_markdown") or ""
        if exists_on_disk and abs_path is not None:
            content = abs_path.read_text(encoding="utf-8")
        return {
            "kind": "concept",
            "concept_id": c["id"],
            "topic_id": c["topic_id"],
            "subject_id": c["subject_id"],
            "title": c["title"],
            "topic_name": c["topic_name"],
            "subject_name": c["subject_name"],
            "subject_color": c["subject_color"],
            "mastery": c["mastery"],
            "explanation": c["explanation"],
            "note_file": rel_path,
            "abs_path": str(abs_path) if abs_path else "",
            "exists_on_disk": exists_on_disk,
            "content": content,
        }

    def save_concept_markdown(
        self,
        concept_id: int,
        content: str,
        filename: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_concept(concept_id)
        if filename and filename.strip():
            rel_path = self._sanitize_note_relpath(
                filename,
                (current["subject_name"], current["topic_name"]),
            )
        elif current.get("note_file"):
            rel_path = current["note_file"]
        else:
            base_rel = self._sanitize_note_relpath(
                f"{current['title']}.md",
                (current["subject_name"], current["topic_name"]),
            )
            rel_path = self._unique_note_relpath(base_rel, "concepts", concept_id)

        self._write_note_file(rel_path, content)
        ts = now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE concepts
                SET note_file = ?, study_markdown = ?, updated_at = ?
                WHERE id = ?
                """,
                (rel_path, content, ts, concept_id),
            )
            self._touch_topic(conn, current["topic_id"], ts)
        return self.get_concept_markdown(concept_id)

    def get_topic_markdown(self, topic_id: int) -> dict[str, Any]:
        t = self.get_topic(topic_id)
        rel_path = t.get("note_file") or ""
        abs_path = self.resolve_note_path(rel_path) if rel_path else None
        exists_on_disk = bool(abs_path and abs_path.is_file())
        content = t.get("notes") or ""
        if exists_on_disk and abs_path is not None:
            content = abs_path.read_text(encoding="utf-8")
        return {
            "kind": "topic",
            "topic_id": t["id"],
            "subject_id": t["subject_id"],
            "title": t["name"],
            "subject_name": t["subject_name"],
            "subject_color": t["subject_color"],
            "summary": t["summary"],
            "note_file": rel_path,
            "abs_path": str(abs_path) if abs_path else "",
            "exists_on_disk": exists_on_disk,
            "content": content,
        }

    def save_topic_markdown(
        self,
        topic_id: int,
        content: str,
        filename: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_topic(topic_id)
        if filename and filename.strip():
            rel_path = self._sanitize_note_relpath(filename, (current["subject_name"],))
        elif current.get("note_file"):
            rel_path = current["note_file"]
        else:
            base_rel = self._sanitize_note_relpath(f"{current['name']}.md", (current["subject_name"],))
            rel_path = self._unique_note_relpath(base_rel, "topics", topic_id)

        self._write_note_file(rel_path, content)
        ts = now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE topics
                SET note_file = ?, notes = ?, updated_at = ?
                WHERE id = ?
                """,
                (rel_path, content, ts, topic_id),
            )
        return self.get_topic_markdown(topic_id)

    def update_concept(
        self,
        concept_id: int,
        title: str | None = None,
        explanation: str | None = None,
        example: str | None = None,
        mastery: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_concept(concept_id)
        new_title = self._require_non_empty(title, "Concept title") if title is not None else current["title"]
        new_expl = explanation.strip() if explanation is not None else current["explanation"]
        new_example = example if example is not None else current["example"]
        new_mastery = mastery if mastery is not None else current["mastery"]
        if new_mastery not in VALID_MASTERY:
            raise ValidationError(f"Invalid mastery '{new_mastery}'. Expected one of {VALID_MASTERY}.")
        ts = now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE concepts
                SET title = ?, explanation = ?, example = ?, mastery = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_title, new_expl, new_example, new_mastery, ts, concept_id),
            )
            self._touch_topic(conn, current["topic_id"], ts)
        return self.get_concept(concept_id)

    def delete_concept(self, concept_id: int) -> None:
        current = self.get_concept(concept_id)
        with self._connect() as conn:
            conn.execute("DELETE FROM concepts WHERE id = ?", (concept_id,))
            self._touch_topic(conn, current["topic_id"])

    # ------------------------------------------------------------------
    # Resources & Related Topics ("everything related to that topic")
    # ------------------------------------------------------------------

    def add_resource(
        self,
        topic_id: int,
        title: str,
        url: str = "",
        kind: str = "note",
        notes: str = "",
    ) -> dict[str, Any]:
        clean_title = self._require_non_empty(title, "Resource title")
        if kind not in VALID_RESOURCE_KINDS:
            raise ValidationError(
                f"Invalid resource kind '{kind}'. Expected one of {VALID_RESOURCE_KINDS}."
            )
        self.get_topic(topic_id)
        ts = now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO resources (topic_id, title, url, kind, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (topic_id, clean_title, (url or "").strip(), kind, (notes or "").strip(), ts),
            )
            self._touch_topic(conn, topic_id, ts)
            row = conn.execute("SELECT * FROM resources WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def delete_resource(self, resource_id: int) -> None:
        with self._connect() as conn:
            row = conn.execute("SELECT topic_id FROM resources WHERE id = ?", (resource_id,)).fetchone()
            if row is None:
                raise NotFoundError(f"Resource {resource_id} not found.")
            conn.execute("DELETE FROM resources WHERE id = ?", (resource_id,))
            self._touch_topic(conn, row["topic_id"])

    def link_related_topics(
        self,
        topic_id: int,
        related_topic_id: int,
        relation_note: str = "",
    ) -> None:
        if topic_id == related_topic_id:
            raise ValidationError("A topic cannot be linked to itself.")
        self.get_topic(topic_id)
        self.get_topic(related_topic_id)
        a, b = sorted((topic_id, related_topic_id))
        ts = now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO topic_relations (topic_id, related_topic_id, relation_note, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(topic_id, related_topic_id)
                DO UPDATE SET relation_note = excluded.relation_note
                """,
                (a, b, (relation_note or "").strip(), ts),
            )
            self._touch_topic(conn, topic_id, ts)
            self._touch_topic(conn, related_topic_id, ts)

    def unlink_related_topics(self, topic_id: int, related_topic_id: int) -> None:
        a, b = sorted((topic_id, related_topic_id))
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM topic_relations WHERE topic_id = ? AND related_topic_id = ?",
                (a, b),
            )
            if cur.rowcount == 0:
                raise NotFoundError("Topic link not found.")

    # ------------------------------------------------------------------
    # Daily Learning Logs
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_duration(value: Any) -> int | None:
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            raise ValidationError("Duration must be an integer number of minutes.")
        try:
            minutes = int(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError("Duration must be an integer number of minutes.") from exc
        if minutes < 0:
            raise ValidationError("Duration cannot be negative.")
        return minutes

    def create_daily_log(
        self,
        *,
        learned_date: str | None = None,
        topic_id: int | None = None,
        subject_id: int | None = None,
        subject_name: str | None = None,
        topic_name: str | None = None,
        title: str,
        notes: str = "",
        concepts_summary: str = "",
        duration_minutes: int | None = None,
        new_concepts: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Register what was learned on a day, resolving/creating subject & topic as needed."""
        external_today = today_str()
        clean_date = validate_not_future_date(learned_date or external_today, current_today=external_today)
        clean_title = self._require_non_empty(title, "Learning entry title")
        parsed_duration = self._parse_duration(duration_minutes)

        resolved_topic_id = self._resolve_topic_for_log(
            topic_id=topic_id,
            subject_id=subject_id,
            subject_name=subject_name,
            topic_name=topic_name,
        )

        ts = now_iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO daily_logs (
                    learned_date, topic_id, title, notes, concepts_summary, duration_minutes, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_date,
                    resolved_topic_id,
                    clean_title,
                    notes or "",
                    (concepts_summary or "").strip(),
                    parsed_duration,
                    ts,
                    ts,
                ),
            )
            log_id = int(cur.lastrowid)
            self._touch_topic(conn, resolved_topic_id, ts)

        if new_concepts:
            for item in new_concepts:
                c_title = (item.get("title") or "").strip()
                if not c_title:
                    continue
                self.add_concept(
                    topic_id=resolved_topic_id,
                    title=c_title,
                    explanation=item.get("explanation", ""),
                    example=item.get("example", ""),
                    mastery=item.get("mastery", "learning") or "learning",
                    daily_log_id=log_id,
                    study_markdown=item.get("study_markdown", "") or "",
                    create_note_file=bool(item.get("create_note_file")),
                    note_filename=item.get("note_filename"),
                )

        return self.get_daily_log(log_id)

    def _resolve_topic_for_log(
        self,
        *,
        topic_id: int | None,
        subject_id: int | None,
        subject_name: str | None,
        topic_name: str | None,
    ) -> int:
        if topic_id is not None:
            return self.get_topic(topic_id)["id"]

        clean_topic_name = (topic_name or "").strip()
        if not clean_topic_name:
            raise ValidationError("Select an existing topic or enter a new topic name.")

        if subject_id is not None:
            resolved_subject_id = self.get_subject(subject_id)["id"]
        elif subject_name and subject_name.strip():
            resolved_subject_id = self.get_or_create_subject(subject_name.strip())["id"]
        else:
            raise ValidationError("Select a subject or enter a new subject name.")

        topic = self.get_or_create_topic(resolved_subject_id, clean_topic_name)
        return int(topic["id"])

    def get_daily_log(self, log_id: int) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    l.*,
                    t.name AS topic_name,
                    t.subject_id,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM daily_logs l
                JOIN topics t ON t.id = l.topic_id
                JOIN subjects s ON s.id = t.subject_id
                WHERE l.id = ?
                """,
                (log_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Daily log {log_id} not found.")
            log = dict(row)
            log["linked_concepts"] = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM concepts WHERE daily_log_id = ? ORDER BY id ASC",
                    (log_id,),
                ).fetchall()
            ]
            return log

    def update_daily_log(
        self,
        log_id: int,
        learned_date: str | None = None,
        topic_id: int | None = None,
        title: str | None = None,
        notes: str | None = None,
        concepts_summary: str | None = None,
        duration_minutes: int | None = None,
        clear_duration: bool = False,
    ) -> dict[str, Any]:
        current = self.get_daily_log(log_id)
        new_date = validate_not_future_date(learned_date) if learned_date is not None else current["learned_date"]
        new_topic_id = topic_id if topic_id is not None else current["topic_id"]
        if new_topic_id != current["topic_id"]:
            self.get_topic(new_topic_id)
        new_title = self._require_non_empty(title, "Learning entry title") if title is not None else current["title"]
        new_notes = notes if notes is not None else current["notes"]
        new_concepts_summary = (
            concepts_summary.strip() if concepts_summary is not None else current["concepts_summary"]
        )
        if clear_duration:
            new_duration = None
        elif duration_minutes is not None:
            new_duration = self._parse_duration(duration_minutes)
        else:
            new_duration = current["duration_minutes"]

        ts = now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE daily_logs
                SET learned_date = ?, topic_id = ?, title = ?, notes = ?,
                    concepts_summary = ?, duration_minutes = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    new_date,
                    new_topic_id,
                    new_title,
                    new_notes,
                    new_concepts_summary,
                    new_duration,
                    ts,
                    log_id,
                ),
            )
            self._touch_topic(conn, new_topic_id, ts)
        return self.get_daily_log(log_id)

    def delete_daily_log(self, log_id: int) -> None:
        current = self.get_daily_log(log_id)
        with self._connect() as conn:
            conn.execute("DELETE FROM daily_logs WHERE id = ?", (log_id,))
            self._touch_topic(conn, current["topic_id"])

    def get_day_overview(self, target_date: str | None = None) -> dict[str, Any]:
        """Return everything learned on a particular day (logs + concepts created that day)."""
        clean_date = validate_date(target_date or today_str())
        with self._connect() as conn:
            logs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE l.learned_date = ?
                    ORDER BY l.created_at ASC, l.id ASC
                    """,
                    (clean_date,),
                ).fetchall()
            ]
            log_ids = [log["id"] for log in logs]
            concepts_by_log: dict[int, list[dict[str, Any]]] = {lid: [] for lid in log_ids}
            if log_ids:
                placeholders = ",".join("?" for _ in log_ids)
                for c in conn.execute(
                    f"SELECT * FROM concepts WHERE daily_log_id IN ({placeholders}) ORDER BY id ASC",
                    log_ids,
                ).fetchall():
                    c_dict = dict(c)
                    concepts_by_log.setdefault(c_dict["daily_log_id"], []).append(c_dict)

            for log in logs:
                log["linked_concepts"] = concepts_by_log.get(log["id"], [])

            # Also include standalone concepts added on that calendar day without a linked daily log
            standalone_concepts = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        c.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM concepts c
                    JOIN topics t ON t.id = c.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE c.daily_log_id IS NULL
                      AND SUBSTR(c.created_at, 1, 10) = ?
                    ORDER BY c.created_at ASC, c.id ASC
                    """,
                    (clean_date,),
                ).fetchall()
            ]

        subjects_touched = sorted({log["subject_name"] for log in logs} | {c["subject_name"] for c in standalone_concepts})
        topics_touched = sorted({log["topic_name"] for log in logs} | {c["topic_name"] for c in standalone_concepts})
        total_minutes = sum(log["duration_minutes"] or 0 for log in logs)
        total_concepts = sum(len(log["linked_concepts"]) for log in logs) + len(standalone_concepts)

        return {
            "date": clean_date,
            "logs": logs,
            "standalone_concepts": standalone_concepts,
            "summary": {
                "entry_count": len(logs),
                "concept_count": total_concepts,
                "subject_count": len(subjects_touched),
                "topic_count": len(topics_touched),
                "subjects": subjects_touched,
                "topics": topics_touched,
                "total_minutes": total_minutes,
            },
        }

    def list_learning_days(self, month: str | None = None, limit: int = 90) -> list[dict[str, Any]]:
        """List dates with learning activity and counts, optionally filtered by YYYY-MM."""
        params: list[Any] = []
        where = ""
        if month:
            if not re.fullmatch(r"\d{4}-\d{2}", month.strip()):
                raise ValidationError("Month filter must be YYYY-MM.")
            where = "WHERE SUBSTR(l.learned_date, 1, 7) = ?"
            params.append(month.strip())
        params.append(limit)
        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT
                    l.learned_date AS date,
                    COUNT(DISTINCT l.id) AS entry_count,
                    COUNT(DISTINCT l.topic_id) AS topic_count,
                    COUNT(DISTINCT t.subject_id) AS subject_count,
                    COALESCE(SUM(l.duration_minutes), 0) AS total_minutes,
                    GROUP_CONCAT(DISTINCT t.name) AS topic_names
                FROM daily_logs l
                JOIN topics t ON t.id = l.topic_id
                {where}
                GROUP BY l.learned_date
                ORDER BY l.learned_date DESC
                LIMIT ?
                """,
                params,
            ).fetchall()
            return [dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Dashboard & Stats
    # ------------------------------------------------------------------

    def get_dashboard(self) -> dict[str, Any]:
        today = today_str()
        with self._connect() as conn:
            stats = {
                "subjects": conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0],
                "topics": conn.execute("SELECT COUNT(*) FROM topics").fetchone()[0],
                "concepts": conn.execute("SELECT COUNT(*) FROM concepts").fetchone()[0],
                "mastered_concepts": conn.execute(
                    "SELECT COUNT(*) FROM concepts WHERE mastery = 'mastered'"
                ).fetchone()[0],
                "resources": conn.execute("SELECT COUNT(*) FROM resources").fetchone()[0],
                "logs": conn.execute("SELECT COUNT(*) FROM daily_logs").fetchone()[0],
                "learning_days": conn.execute(
                    "SELECT COUNT(DISTINCT learned_date) FROM daily_logs"
                ).fetchone()[0],
            }
            recent_logs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    ORDER BY l.learned_date DESC, l.id DESC
                    LIMIT 10
                    """
                ).fetchall()
            ]
        return {
            "today": today,
            "stats": stats,
            "today_overview": self.get_day_overview(today),
            "recent_logs": recent_logs,
            "recent_days": self.list_learning_days(limit=14),
            "subjects": self.list_subjects(),
            "recent_topics": self.list_topics()[:8],
        }

    # ------------------------------------------------------------------
    # Export & Sample Data
    # ------------------------------------------------------------------

    def export_json(self) -> dict[str, Any]:
        subjects = self.list_subjects()
        topics = [self.get_topic(t["id"]) for t in self.list_topics()]
        days = [self.get_day_overview(d["date"]) for d in self.list_learning_days(limit=10000)]
        return {
            "exported_at": now_iso(),
            "subjects": subjects,
            "topics": topics,
            "daily_logs": days,
        }

    def export_markdown(self, output_dir: str | Path) -> dict[str, Any]:
        """Export all subjects, topics, concepts, and daily logs to Markdown files."""
        root = Path(output_dir)
        subjects_dir = root / "subjects"
        daily_dir = root / "daily"
        subjects_dir.mkdir(parents=True, exist_ok=True)
        daily_dir.mkdir(parents=True, exist_ok=True)

        topic_files = 0
        daily_files = 0

        for subject in self.list_subjects():
            subj_path = subjects_dir / slugify_filename(subject["name"])
            subj_path.mkdir(parents=True, exist_ok=True)
            for topic_summary in self.list_topics(subject_id=subject["id"]):
                topic = self.get_topic(topic_summary["id"])
                lines = [
                    f"# {topic['name']}",
                    "",
                    f"- **Subject:** {topic['subject_name']}",
                    f"- **Tags:** {topic['tags'] or 'None'}",
                    f"- **Last Updated:** {topic['updated_at']}",
                    "",
                ]
                if topic["summary"]:
                    lines.extend(["## Summary", "", topic["summary"], ""])
                if topic["notes"]:
                    lines.extend(["## Notes", "", topic["notes"], ""])
                if topic["concepts"]:
                    lines.extend(["## Concepts", ""])
                    for c in topic["concepts"]:
                        lines.append(f"### {c['title']} ({c['mastery']})")
                        lines.append("")
                        if c["explanation"]:
                            lines.extend([c["explanation"], ""])
                        if c.get("study_markdown"):
                            lines.extend([c["study_markdown"], ""])
                        if c["example"]:
                            lines.extend(["```", c["example"], "```", ""])
                if topic["resources"]:
                    lines.extend(["## Related Resources", ""])
                    for r in topic["resources"]:
                        url_part = f" — {r['url']}" if r["url"] else ""
                        note_part = f": {r['notes']}" if r["notes"] else ""
                        lines.append(f"- [{r['kind']}] **{r['title']}**{url_part}{note_part}")
                    lines.append("")
                if topic["related_topics"]:
                    lines.extend(["## Related Topics", ""])
                    for rt in topic["related_topics"]:
                        rel = f" ({rt['relation_note']})" if rt["relation_note"] else ""
                        lines.append(f"- {rt['subject_name']} / **{rt['name']}**{rel}")
                    lines.append("")
                if topic["logs"]:
                    lines.extend(["## Learning Log History", ""])
                    for log in topic["logs"]:
                        mins = f" ({log['duration_minutes']} min)" if log["duration_minutes"] is not None else ""
                        lines.append(f"- **{log['learned_date']}**: {log['title']}{mins}")
                        if log["notes"]:
                            lines.append(f"  - {log['notes']}")
                    lines.append("")

                target_file = subj_path / f"{slugify_filename(topic['name'])}.md"
                target_file.write_text("\n".join(lines), encoding="utf-8")
                topic_files += 1

        for day_item in self.list_learning_days(limit=10000):
            overview = self.get_day_overview(day_item["date"])
            lines = [f"# Learning Log — {overview['date']}", ""]
            for log in overview["logs"]:
                mins = f" · {log['duration_minutes']} min" if log["duration_minutes"] is not None else ""
                lines.append(f"## [{log['subject_name']}] {log['topic_name']} — {log['title']}{mins}")
                lines.append("")
                if log["notes"]:
                    lines.extend([log["notes"], ""])
                if log["concepts_summary"]:
                    lines.extend([f"**Concepts:** {log['concepts_summary']}", ""])
                if log["linked_concepts"]:
                    lines.append("**Added Concepts:**")
                    for c in log["linked_concepts"]:
                        lines.append(f"- **{c['title']}**: {c['explanation']}")
                    lines.append("")
            target_file = daily_dir / f"{overview['date']}.md"
            target_file.write_text("\n".join(lines), encoding="utf-8")
            daily_files += 1

        return {
            "output_dir": str(root),
            "topic_files": topic_files,
            "daily_files": daily_files,
        }

    def seed_sample_data(self) -> dict[str, Any]:
        """Populate starter examples only when the knowledge base is empty."""
        if self.list_subjects():
            raise ValidationError("Knowledge base already contains data. Sample seed is only for an empty DB.")

        today = dt.date.fromisoformat(today_str())
        yesterday = (today - dt.timedelta(days=1)).isoformat()
        three_days_ago = (today - dt.timedelta(days=3)).isoformat()
        today_iso = today.isoformat()

        cs = self.create_subject(
            "Computer Science",
            "Algorithms, data structures, systems, and software architecture.",
            "#2f6b5d",
        )
        math = self.create_subject(
            "Mathematics",
            "Linear algebra, probability, and calculus concepts.",
            "#5a8f82",
        )
        sys_design = self.create_subject(
            "System Design",
            "Distributed systems, databases, caching, and scalability.",
            "#c89b54",
        )

        graphs = self.create_topic(
            cs["id"],
            "Graph Algorithms",
            summary="Traversals, shortest paths, topological ordering, and connectivity.",
            notes="### Key Mental Model\nRepresent graphs with **adjacency lists** for sparse graphs (`O(V + E)` memory).\n\n- Use **BFS** for unweighted shortest paths\n- Use **Dijkstra** for non-negative weighted shortest paths\n- Use **Kahn's algorithm** or DFS post-order for DAG topological sort",
            tags="algorithms, graphs, interview-prep",
        )
        dp = self.create_topic(
            cs["id"],
            "Dynamic Programming",
            summary="Breaking overlapping subproblems into state transitions and memoization.",
            notes="1. Define the **state** clearly\n2. Write the **recurrence relation**\n3. Identify **base cases**\n4. Optimize space when only the previous row/state is needed",
            tags="algorithms, optimization",
        )
        lin_alg = self.create_topic(
            math["id"],
            "Eigenvalues & Eigenvectors",
            summary="Directions that stay invariant under a linear transformation.",
            notes="For square matrix $A$, vector $v \\neq 0$ is an eigenvector if:\n\n`A * v = lambda * v`\n\nUsed heavily in **PCA**, spectral clustering, and PageRank.",
            tags="linear-algebra, ml-foundations",
        )
        indexing = self.create_topic(
            sys_design["id"],
            "Database Indexing",
            summary="B-Trees, LSM-Trees, composite indexes, and query selectivity.",
            notes="- **B-Tree** excels at range scans and point lookups\n- **LSM-Tree** optimizes write-heavy workloads via append-only SSTables\n- Remember the **leftmost prefix rule** for composite indexes",
            tags="databases, storage, performance",
        )

        self.add_concept(
            graphs["id"],
            "Dijkstra's Algorithm",
            explanation="Greedy single-source shortest path algorithm using a min-priority queue for graphs with non-negative edge weights.",
            example="heapq.heappush(pq, (dist + w, neighbor))",
            mastery="familiar",
        )
        self.add_concept(
            graphs["id"],
            "Topological Sort (Kahn's Algorithm)",
            explanation="Orders vertices of a DAG by repeatedly popping nodes with in-degree 0 and decrementing neighbors' in-degrees.",
            mastery="mastered",
        )
        self.add_concept(
            dp["id"],
            "Memoization vs Tabulation",
            explanation="Memoization is top-down recursive caching; tabulation is bottom-up iterative filling of the DP table.",
            mastery="familiar",
        )
        self.add_concept(
            lin_alg["id"],
            "Spectral Theorem",
            explanation="Every real symmetric matrix can be orthogonally diagonalized with real eigenvalues.",
            mastery="learning",
        )
        self.add_concept(
            indexing["id"],
            "Covering Index",
            explanation="An index that contains all columns needed by a query, avoiding extra table heap lookups.",
            mastery="familiar",
        )

        self.add_resource(
            graphs["id"],
            "CP-Algorithms: Dijkstra",
            url="https://cp-algorithms.com/graph/dijkstra.html",
            kind="article",
            notes="Clear proof and sparse graph complexity breakdown.",
        )
        self.add_resource(
            indexing["id"],
            "Use The Index, Luke",
            url="https://use-the-index-luke.com/",
            kind="book",
            notes="Best practical guide on B-tree traversal and composite index ordering.",
        )

        self.link_related_topics(graphs["id"], dp["id"], "DAG shortest paths use DP over topological order")
        self.link_related_topics(graphs["id"], lin_alg["id"], "Graph Laplacians & PageRank eigenvectors")

        self.create_daily_log(
            learned_date=three_days_ago,
            topic_id=lin_alg["id"],
            title="Derived characteristic polynomial for 2x2 matrices",
            notes="Practiced solving `det(A - lambda*I) = 0` and connected eigenvalues to PCA variance directions.",
            concepts_summary="Characteristic equation, Trace = sum of eigenvalues",
            duration_minutes=45,
        )
        self.create_daily_log(
            learned_date=yesterday,
            topic_id=indexing["id"],
            title="Studied B+Tree leaf page splits & covering indexes",
            notes="Compared clustered vs secondary indexes and saw how `EXPLAIN ANALYZE` detects index-only scans.",
            concepts_summary="Clustered index, Index-only scan",
            duration_minutes=50,
        )
        self.create_daily_log(
            learned_date=today_iso,
            topic_id=graphs["id"],
            title="Implemented Dijkstra with lazy deletion in Python",
            notes="Skipped stale heap entries with `if d > dist[u]: continue` instead of decrease-key.",
            concepts_summary="Lazy deletion in priority queues",
            duration_minutes=40,
            new_concepts=[
                {
                    "title": "Lazy Deletion in Min-Heap",
                    "explanation": "Allow duplicate `(distance, node)` pairs in the heap and discard popped entries whose distance exceeds the best known `dist[node]`.",
                    "mastery": "mastered",
                }
            ],
        )

        return {"seeded": True, "subjects": 3, "topics": 4}
