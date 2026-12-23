"""Live Markdown study files (notes/*.md) resolution, collision checks, sync, and cleanup."""

from __future__ import annotations

import base64
import binascii
import re
import sqlite3
import urllib.parse
from pathlib import Path
from typing import Any

from .config import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_NOTE_UPLOAD_EXTENSIONS,
    MAX_ASSET_BYTES,
    MAX_NOTE_UPLOAD_BYTES,
)
from .exceptions import FilenameConflictError, NotFoundError, ValidationError
from .external_time import audit_now_iso as now_iso
from .utils import slugify_filename


_WINDOWS_RESERVED_STEMS = {
    "con",
    "prn",
    "aux",
    "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}


class MarkdownNotesMixin:
    """Read, write, conflict-check, sync, and delete live .md study notes on disk."""

    @staticmethod
    def validate_uploaded_note_file(
        filename: str,
        content: Any,
        *,
        require_non_empty: bool = True,
    ) -> str:
        """Validate uploaded .md/.txt note filename, content type, binary/control bytes, and size."""
        raw_name = "" if filename is None else str(filename).strip()
        if not raw_name:
            raise ValidationError("Uploaded note filename cannot be empty.")
        if any(ord(ch) < 32 for ch in raw_name) or "\x00" in raw_name:
            raise ValidationError("Uploaded filename contains invalid control characters.")
        if "/" in raw_name or "\\" in raw_name or ":" in raw_name or ".." in raw_name:
            raise ValidationError("Uploaded filename must be a plain filename without path segments.")

        parsed = Path(raw_name)
        suffix = parsed.suffix.lower()
        stem = parsed.stem.strip()
        if not stem or stem in (".", ".."):
            raise ValidationError("Uploaded note file must have a valid filename before its extension.")
        if stem.lower() in _WINDOWS_RESERVED_STEMS:
            raise ValidationError(f"Filename '{raw_name}' uses a reserved system name.")
        if suffix not in ALLOWED_NOTE_UPLOAD_EXTENSIONS:
            allowed_label = " or ".join(ALLOWED_NOTE_UPLOAD_EXTENSIONS)
            raise ValidationError(
                f"Unsupported note file type '{suffix or '(none)'}'. Only {allowed_label} files are allowed."
            )

        if not isinstance(content, str):
            raise ValidationError("Uploaded note content must be text.")
        if "\x00" in content:
            raise ValidationError("Binary content (null bytes) is not allowed in Markdown/text notes.")
        if any(ord(ch) < 32 and ch not in ("\t", "\n", "\r", "\x0c") for ch in content):
            raise ValidationError("File appears to contain binary or unsupported control characters.")

        byte_len = len(content.encode("utf-8"))
        if byte_len > MAX_NOTE_UPLOAD_BYTES:
            limit_mb = MAX_NOTE_UPLOAD_BYTES // (1024 * 1024)
            raise ValidationError(f"Uploaded note file exceeds the {limit_mb} MB limit.")
        if require_non_empty and not content.strip():
            raise ValidationError("Uploaded note file cannot be empty or blank.")

        return raw_name

    @staticmethod
    def _uploaded_note_default_target(raw_filename: str) -> str:
        """Convert validated .txt/.md upload basename into its destination .md filename."""
        name = Path(raw_filename.strip()).name
        if name.lower().endswith(".txt"):
            return f"{name[:-4]}.md"
        return name

    def resolve_note_path(self, rel_path: str) -> Path:
        cleaned = (rel_path or "").strip().replace("\\", "/").lstrip("/")
        if not cleaned:
            raise ValidationError("Markdown file path cannot be empty.")
        candidate = (self.notes_dir / cleaned).resolve()  # type: ignore[attr-defined]
        notes_root = self.notes_dir.resolve()  # type: ignore[attr-defined]
        try:
            candidate.relative_to(notes_root)
        except ValueError as exc:
            raise ValidationError("Invalid Markdown file path outside notes directory.") from exc
        if candidate == notes_root:
            raise ValidationError("Markdown file path must reference a file.")
        return candidate

    def _assets_root(self) -> Path:
        return (self.notes_dir / "assets").resolve()  # type: ignore[attr-defined]

    def resolve_note_asset(self, rel_asset_path: str) -> Path:
        """Resolve an existing image asset safely inside notes/assets/."""
        cleaned = (rel_asset_path or "").strip().replace("\\", "/").lstrip("/")
        if not cleaned:
            raise ValidationError("Asset path cannot be empty.")
        assets_root = self._assets_root()
        target = (assets_root / cleaned).resolve()
        try:
            target.relative_to(assets_root)
        except ValueError as exc:
            raise ValidationError("Invalid asset path outside notes/assets directory.") from exc
        if target == assets_root or target.suffix.lower() not in ALLOWED_IMAGE_EXTENSIONS:
            raise ValidationError("Unsupported asset file type.")
        if not target.is_file():
            raise NotFoundError("Note asset not found.")
        return target

    def save_note_asset(
        self,
        filename: str,
        data_base64: str,
        subfolder: str = "",
    ) -> dict[str, Any]:
        """Store an uploaded PNG/JPG/GIF/WEBP image inside notes/assets/ and return its URL."""
        raw_data = (data_base64 or "").strip()
        if not raw_data:
            raise ValidationError("Image data cannot be empty.")

        mime_ext_map = {
            "image/png": ".png",
            "image/jpeg": ".jpg",
            "image/jpg": ".jpg",
            "image/gif": ".gif",
            "image/webp": ".webp",
        }
        inferred_ext = ""
        if raw_data.startswith("data:"):
            header, _, b64_payload = raw_data.partition(",")
            if not b64_payload:
                raise ValidationError("Malformed image data URL.")
            mime = header[5:].split(";", 1)[0].strip().lower()
            if mime not in mime_ext_map:
                raise ValidationError("Unsupported image type. Use PNG, JPG, GIF, or WEBP.")
            inferred_ext = mime_ext_map[mime]
            raw_data = b64_payload

        try:
            raw_bytes = base64.b64decode(raw_data, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValidationError("Image payload must be valid base64.") from exc

        if not raw_bytes:
            raise ValidationError("Image file cannot be empty.")
        if len(raw_bytes) > MAX_ASSET_BYTES:
            limit_mb = MAX_ASSET_BYTES // (1024 * 1024)
            raise ValidationError(f"Image size exceeds {limit_mb} MB limit.")

        raw_name = Path((filename or "").strip().replace("\\", "/")).name
        suffix = Path(raw_name).suffix.lower() or inferred_ext
        if suffix == ".jpeg":
            suffix = ".jpeg"
        if suffix not in ALLOWED_IMAGE_EXTENSIONS:
            raise ValidationError("Unsupported image extension. Use .png, .jpg, .jpeg, .gif, or .webp.")

        stem = slugify_filename(Path(raw_name).stem or "image")
        sub_parts: list[str] = []
        for seg in (subfolder or "").replace("\\", "/").split("/"):
            seg = seg.strip()
            if not seg:
                continue
            if seg in (".", "..") or ":" in seg:
                raise ValidationError("Invalid subfolder segment.")
            sub_parts.append(slugify_filename(seg))

        assets_root = self._assets_root()
        target_dir = assets_root.joinpath(*sub_parts) if sub_parts else assets_root
        target_dir.mkdir(parents=True, exist_ok=True)

        counter = 1
        while True:
            candidate_name = f"{stem}{suffix}" if counter == 1 else f"{stem}-part{counter}{suffix}"
            target = (target_dir / candidate_name).resolve()
            try:
                target.relative_to(assets_root)
            except ValueError as exc:
                raise ValidationError("Invalid asset destination path.") from exc
            if not target.exists():
                break
            counter += 1

        target.write_bytes(raw_bytes)
        rel_asset_path = target.relative_to(assets_root).as_posix()
        alt_text = Path(raw_name).stem or stem
        url = f"/api/notes/assets/{urllib.parse.quote(rel_asset_path, safe='/')}"
        return {
            "asset_path": rel_asset_path,
            "filename": target.name,
            "size": len(raw_bytes),
            "url": url,
            "markdown": f"![{alt_text}]({url})",
        }

    def _read_note_with_stat(self, rel_path: str) -> tuple[str, int, int] | None:
        if not rel_path:
            return None
        try:
            target = self.resolve_note_path(rel_path)
        except ValidationError:
            return None
        if target.is_file():
            st = target.stat()
            return target.read_text(encoding="utf-8"), st.st_mtime_ns, st.st_size
        return None

    def _read_note_file_if_exists(self, rel_path: str) -> str | None:
        loaded = self._read_note_with_stat(rel_path)
        return loaded[0] if loaded is not None else None

    def _write_note_file(self, rel_path: str, content: str) -> tuple[Path, int, int]:
        target = self.resolve_note_path(rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        st = target.stat()
        return target, st.st_mtime_ns, st.st_size

    def sync_notes_from_disk(self) -> int:
        """Sync externally edited .md files into SQLite & FTS5 using fast stat mtime/size checks."""
        synced = 0
        with self._sync_lock:  # type: ignore[attr-defined]
            with self._connect() as conn:  # type: ignore[attr-defined]
                topic_rows = conn.execute(
                    "SELECT id, note_file, note_mtime_ns, note_size, notes FROM topics WHERE note_file != ''"
                ).fetchall()
                for row in topic_rows:
                    rel_path = str(row["note_file"])
                    try:
                        target = self.resolve_note_path(rel_path)
                    except ValidationError:
                        continue
                    if not target.is_file():
                        continue
                    st = target.stat()
                    if st.st_mtime_ns == row["note_mtime_ns"] and st.st_size == row["note_size"]:
                        continue
                    disk_text = target.read_text(encoding="utf-8")
                    if disk_text != row["notes"]:
                        conn.execute(
                            "UPDATE topics SET notes = ?, note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (disk_text, st.st_mtime_ns, st.st_size, row["id"]),
                        )
                        synced += 1
                    else:
                        conn.execute(
                            "UPDATE topics SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (st.st_mtime_ns, st.st_size, row["id"]),
                        )

                concept_rows = conn.execute(
                    "SELECT id, note_file, note_mtime_ns, note_size, study_markdown FROM concepts WHERE note_file != ''"
                ).fetchall()
                for row in concept_rows:
                    rel_path = str(row["note_file"])
                    try:
                        target = self.resolve_note_path(rel_path)
                    except ValidationError:
                        continue
                    if not target.is_file():
                        continue
                    st = target.stat()
                    if st.st_mtime_ns == row["note_mtime_ns"] and st.st_size == row["note_size"]:
                        continue
                    disk_text = target.read_text(encoding="utf-8")
                    if disk_text != row["study_markdown"]:
                        conn.execute(
                            "UPDATE concepts SET study_markdown = ?, note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (disk_text, st.st_mtime_ns, st.st_size, row["id"]),
                        )
                        synced += 1
                    else:
                        conn.execute(
                            "UPDATE concepts SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (st.st_mtime_ns, st.st_size, row["id"]),
                        )
        return synced

    def _unlink_paths_and_prune(self, rel_paths: list[str] | tuple[str, ...]) -> None:
        notes_root = self.notes_dir.resolve()  # type: ignore[attr-defined]
        for rel_path in dict.fromkeys(p.strip() for p in rel_paths if p and p.strip()):
            try:
                target = self.resolve_note_path(rel_path)
            except ValidationError:
                continue
            if target.is_file():
                target.unlink()
            parent = target.parent
            while parent != notes_root and parent.is_dir():
                try:
                    parent.rmdir()
                except OSError:
                    break
                parent = parent.parent

    def _delete_note_file_if_unreferenced(self, rel_paths: str | list[str]) -> None:
        candidates = [rel_paths] if isinstance(rel_paths, str) else list(rel_paths)
        cleaned = [p.strip() for p in candidates if p and p.strip()]
        if not cleaned:
            return

        with self._connect() as conn:  # type: ignore[attr-defined]
            topic_refs = {
                r["note_file"].lower()
                for r in conn.execute("SELECT note_file FROM topics WHERE note_file != ''").fetchall()
            }
            concept_refs = {
                r["note_file"].lower()
                for r in conn.execute("SELECT note_file FROM concepts WHERE note_file != ''").fetchall()
            }
        referenced = topic_refs | concept_refs
        to_remove = [p for p in dict.fromkeys(cleaned) if p.lower() not in referenced]
        self._unlink_paths_and_prune(to_remove)

    def _sanitize_note_relpath(self, raw_path: str, default_dir_parts: tuple[str, ...]) -> str:
        norm = (raw_path or "").strip().replace("\\", "/").strip("/")
        parts = [p for p in norm.split("/") if p]
        if not parts:
            raise ValidationError("Markdown filename cannot be empty.")
        for part in parts:
            if part in (".", "..") or ":" in part:
                raise ValidationError(f"Invalid path segment '{part}' in Markdown filename.")
        safe_parts = [slugify_filename(p) for p in parts]
        if safe_parts[-1].lower().endswith(".txt"):
            safe_parts[-1] = f"{safe_parts[-1][:-4]}.md"
        elif not safe_parts[-1].lower().endswith(".md"):
            safe_parts[-1] = f"{safe_parts[-1]}.md"
        if len(safe_parts) == 1:
            dir_parts = [slugify_filename(d) for d in default_dir_parts]
            return "/".join([*dir_parts, safe_parts[0]])
        return "/".join(safe_parts)

    def _collect_note_refs(
        self,
        subject_id: int | None,
        exclude_owner: tuple[str, int] | None = None,
        conn: sqlite3.Connection | None = None,
    ) -> tuple[dict[str, str], dict[str, str]]:
        """Collect taken note paths globally and filenames within the same subject."""
        subject_basenames: dict[str, str] = {}
        all_taken_paths: dict[str, str] = {}

        def _fetch(active_conn: sqlite3.Connection) -> tuple[list[sqlite3.Row], list[sqlite3.Row]]:
            t_rows = active_conn.execute(
                "SELECT id, subject_id, note_file FROM topics WHERE note_file != ''"
            ).fetchall()
            c_rows = active_conn.execute(
                """
                SELECT c.id, t.subject_id, c.note_file
                FROM concepts c
                JOIN topics t ON t.id = c.topic_id
                WHERE c.note_file != ''
                """
            ).fetchall()
            return t_rows, c_rows

        if conn is not None:
            topic_rows, concept_rows = _fetch(conn)
        else:
            with self._connect() as active_conn:  # type: ignore[attr-defined]
                topic_rows, concept_rows = _fetch(active_conn)

        for table_name, rows in (("topics", topic_rows), ("concepts", concept_rows)):
            for row in rows:
                row_id = int(row["id"])
                if exclude_owner == (table_name, row_id):
                    continue
                note_file = str(row["note_file"])
                all_taken_paths[note_file.lower()] = note_file
                if subject_id is not None and int(row["subject_id"]) == subject_id:
                    basename_key = Path(note_file).name.lower()
                    subject_basenames.setdefault(basename_key, note_file)

        return subject_basenames, all_taken_paths

    def _find_conflict_path(
        self,
        rel_path: str,
        subject_basenames: dict[str, str],
        all_taken_paths: dict[str, str],
        *,
        current_rel_path: str = "",
        extra_basenames: set[str] | None = None,
        extra_paths: set[str] | None = None,
    ) -> str | None:
        basename_key = Path(rel_path).name.lower()
        rel_key = rel_path.lower()
        if basename_key in subject_basenames:
            return subject_basenames[basename_key]
        if extra_basenames and basename_key in extra_basenames:
            return rel_path
        if rel_key in all_taken_paths:
            return all_taken_paths[rel_key]
        if extra_paths and rel_key in extra_paths:
            return rel_path
        if rel_key != (current_rel_path or "").lower() and self.resolve_note_path(rel_path).exists():
            return rel_path
        return None

    def _suggest_part_relpath(
        self,
        rel_path: str,
        subject_basenames: dict[str, str],
        all_taken_paths: dict[str, str],
        *,
        current_rel_path: str = "",
        extra_basenames: set[str] | None = None,
        extra_paths: set[str] | None = None,
    ) -> str:
        p = Path(rel_path)
        parent = p.parent.as_posix()
        stem = p.stem
        base_stem = re.sub(r"-part\d+$", "", stem, flags=re.IGNORECASE) or stem
        part_num = 2
        while True:
            cand_name = f"{base_stem}-part{part_num}.md"
            cand_rel = f"{parent}/{cand_name}" if parent and parent != "." else cand_name
            conflict = self._find_conflict_path(
                cand_rel,
                subject_basenames,
                all_taken_paths,
                current_rel_path=current_rel_path,
                extra_basenames=extra_basenames,
                extra_paths=extra_paths,
            )
            if conflict is None:
                return cand_rel
            part_num += 1

    def _resolve_explicit_note_relpath(
        self,
        raw_filename: str,
        *,
        default_dir_parts: tuple[str, ...],
        subject_id: int | None,
        exclude_owner: tuple[str, int] | None = None,
        current_rel_path: str = "",
        extra_basenames: set[str] | None = None,
        extra_paths: set[str] | None = None,
        conn: sqlite3.Connection | None = None,
    ) -> str:
        """Resolve an explicit filename and raise FilenameConflictError if it collides."""
        rel_path = self._sanitize_note_relpath(raw_filename, default_dir_parts)
        subject_basenames, all_taken_paths = self._collect_note_refs(
            subject_id=subject_id,
            exclude_owner=exclude_owner,
            conn=conn,
        )
        existing_path = self._find_conflict_path(
            rel_path,
            subject_basenames,
            all_taken_paths,
            current_rel_path=current_rel_path,
            extra_basenames=extra_basenames,
            extra_paths=extra_paths,
        )
        if existing_path is not None:
            suggested_rel = self._suggest_part_relpath(
                rel_path,
                subject_basenames,
                all_taken_paths,
                current_rel_path=current_rel_path,
                extra_basenames=extra_basenames,
                extra_paths=extra_paths,
            )
            has_slash = "/" in raw_filename or "\\" in raw_filename
            conflict_label = rel_path if has_slash else Path(rel_path).name
            suggested_label = suggested_rel if has_slash else Path(suggested_rel).name
            raise FilenameConflictError(
                f"Filename '{conflict_label}' already exists in this subject ({existing_path}). "
                f"Nothing was saved — change it to something like '{suggested_label}'.",
                conflicting_filename=conflict_label,
                suggested_filename=suggested_label,
                existing_path=existing_path,
            )
        return rel_path

    def _unique_note_relpath(
        self,
        rel_path: str,
        table: str,
        owner_id: int,
        subject_id: int | None = None,
        conn: sqlite3.Connection | None = None,
    ) -> str:
        subject_basenames, all_taken_paths = self._collect_note_refs(
            subject_id=subject_id,
            exclude_owner=(table, owner_id),
            conn=conn,
        )
        if (
            self._find_conflict_path(
                rel_path,
                subject_basenames,
                all_taken_paths,
            )
            is not None
        ):
            return self._suggest_part_relpath(rel_path, subject_basenames, all_taken_paths)
        return rel_path

    def get_concept_markdown(self, concept_id: int) -> dict[str, Any]:
        c = self.get_concept(concept_id)  # type: ignore[attr-defined]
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
            "highlights": self.list_highlights("concept", concept_id),  # type: ignore[attr-defined]
        }

    def save_concept_markdown(
        self,
        concept_id: int,
        content: str,
        filename: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_concept(concept_id)  # type: ignore[attr-defined]
        old_rel_path = current.get("note_file") or ""
        if filename and filename.strip():
            rel_path = self._resolve_explicit_note_relpath(
                filename,
                default_dir_parts=(current["subject_name"], current["topic_name"]),
                subject_id=current["subject_id"],
                exclude_owner=("concepts", concept_id),
                current_rel_path=old_rel_path,
            )
        elif old_rel_path:
            rel_path = old_rel_path
        else:
            base_rel = self._sanitize_note_relpath(
                f"{current['title']}.md",
                (current["subject_name"], current["topic_name"]),
            )
            rel_path = self._unique_note_relpath(
                base_rel,
                "concepts",
                concept_id,
                subject_id=current["subject_id"],
            )

        _, mtime_ns, size = self._write_note_file(rel_path, content)
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE concepts
                SET note_file = ?, study_markdown = ?, note_mtime_ns = ?, note_size = ?, updated_at = ?
                WHERE id = ?
                """,
                (rel_path, content, mtime_ns, size, ts, concept_id),
            )
            self._touch_topic(conn, current["topic_id"], ts)  # type: ignore[attr-defined]
        if old_rel_path and old_rel_path != rel_path:
            self._delete_note_file_if_unreferenced(old_rel_path)
        return self.get_concept_markdown(concept_id)

    def get_topic_markdown(self, topic_id: int) -> dict[str, Any]:
        t = self.get_topic(topic_id)  # type: ignore[attr-defined]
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
            "highlights": self.list_highlights("topic", topic_id),  # type: ignore[attr-defined]
        }

    def save_topic_markdown(
        self,
        topic_id: int,
        content: str,
        filename: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_topic(topic_id)  # type: ignore[attr-defined]
        old_rel_path = current.get("note_file") or ""
        if filename and filename.strip():
            rel_path = self._resolve_explicit_note_relpath(
                filename,
                default_dir_parts=(current["subject_name"],),
                subject_id=current["subject_id"],
                exclude_owner=("topics", topic_id),
                current_rel_path=old_rel_path,
            )
        elif old_rel_path:
            rel_path = old_rel_path
        else:
            base_rel = self._sanitize_note_relpath(f"{current['name']}.md", (current["subject_name"],))
            rel_path = self._unique_note_relpath(
                base_rel,
                "topics",
                topic_id,
                subject_id=current["subject_id"],
            )

        _, mtime_ns, size = self._write_note_file(rel_path, content)
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE topics
                SET note_file = ?, notes = ?, note_mtime_ns = ?, note_size = ?, updated_at = ?
                WHERE id = ?
                """,
                (rel_path, content, mtime_ns, size, ts, topic_id),
            )
        if old_rel_path and old_rel_path != rel_path:
            self._delete_note_file_if_unreferenced(old_rel_path)
        return self.get_topic_markdown(topic_id)
