"""SQLite connection setup, schema migrations, and base repository helpers."""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any

from .config import DEFAULT_DB_PATH, DEFAULT_NOTES_DIR
from .exceptions import ValidationError
from .external_time import now_iso


class BaseStore:
    """Base SQLite store handling database paths, schema setup, and row helpers."""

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
                    learned_date TEXT NOT NULL DEFAULT '',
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
            self._ensure_column(conn, "concepts", "learned_date", "TEXT NOT NULL DEFAULT ''")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_concepts_learned_date ON concepts(learned_date)")
            conn.execute(
                """
                UPDATE concepts
                SET learned_date = SUBSTR(created_at, 1, 10)
                WHERE learned_date = '' AND LENGTH(created_at) >= 10
                """
            )

    @staticmethod
    def _row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
        return dict(row) if row is not None else None

    @staticmethod
    def _require_non_empty(value: str | None, field_name: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise ValidationError(f"{field_name} cannot be empty.")
        return cleaned

    def _touch_topic(self, conn: sqlite3.Connection, topic_id: int, ts: str | None = None) -> None:
        conn.execute("UPDATE topics SET updated_at = ? WHERE id = ?", (ts or now_iso(), topic_id))
