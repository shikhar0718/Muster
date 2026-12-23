"""HTTP POST, PUT, PATCH, and DELETE /api/* route dispatchers."""

from __future__ import annotations

import re
from http import HTTPStatus
from pathlib import Path
from typing import Any

from ..exceptions import ValidationError
from ..knowledge_base import KnowledgeBase
from .base import KBHandlerBase, open_local_markdown_file, parse_int


def _parse_optional_offset(value: Any, field: str, default: int | None = None) -> int | None:
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValidationError(f"Invalid integer for '{field}': {value}")
    if isinstance(value, int):
        return value
    return parse_int(str(value), field)


def _try_save_markdown(handler: KBHandlerBase, kb: KnowledgeBase, path: str, body: dict[str, Any]) -> bool:
    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown", path):
        entity, raw_id = m.group(1), int(m.group(2))
        content = body.get("content", "")
        uploaded_filename = body.get("uploaded_filename")
        if uploaded_filename is not None and str(uploaded_filename).strip():
            kb.validate_uploaded_note_file(str(uploaded_filename), content, require_non_empty=True)
        saver = kb.save_topic_markdown if entity == "topics" else kb.save_concept_markdown
        saved = saver(raw_id, content=content, filename=body.get("filename"))
        handler.send_json(HTTPStatus.OK, saved)
        return True
    return False


def _try_open_markdown(handler: KBHandlerBase, kb: KnowledgeBase, path: str) -> bool:
    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown/open", path):
        entity, raw_id = m.group(1), int(m.group(2))
        if entity == "topics":
            doc = kb.get_topic_markdown(raw_id)
            if not doc["note_file"]:
                doc = kb.save_topic_markdown(raw_id, doc["content"] or f"# {doc['title']}\n\n")
        else:
            doc = kb.get_concept_markdown(raw_id)
            if not doc["note_file"]:
                initial = doc["content"] or kb._default_concept_template(doc["title"], doc.get("explanation", ""))
                doc = kb.save_concept_markdown(raw_id, initial)
        target = kb.resolve_note_path(doc["note_file"])
        open_local_markdown_file(target)
        handler.send_json(HTTPStatus.OK, {"opened": True, "path": str(target), "note_file": doc["note_file"]})
        return True
    return False


def dispatch_post(
    handler: KBHandlerBase,
    kb: KnowledgeBase,
    export_dir: Path,
    path: str,
    body: dict[str, Any],
) -> None:
    """Route POST /api/* requests."""
    if path == "/api/subjects":
        created = kb.create_subject(
            name=body.get("name", ""),
            description=body.get("description", ""),
            color=body.get("color", ""),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if path == "/api/topics":
        notes_val = body.get("notes", "")
        if notes_val is not None and not isinstance(notes_val, str):
            raise ValidationError("Topic notes must be a string.")
        uploaded_filename = body.get("uploaded_filename")
        if uploaded_filename is not None and str(uploaded_filename).strip():
            kb.validate_uploaded_note_file(
                str(uploaded_filename),
                "" if notes_val is None else notes_val,
                require_non_empty=True,
            )
        subj_id = parse_int(
            str(body["subject_id"]) if body.get("subject_id") is not None else None,
            "subject_id",
        )
        if subj_id is None and body.get("subject_name"):
            subj = kb.get_or_create_subject(str(body["subject_name"]))
            subj_id = int(subj["id"])
        if subj_id is None:
            raise ValidationError("subject_id or subject_name is required.")
        created = kb.create_topic(
            subject_id=subj_id,
            name=body.get("name", ""),
            summary=body.get("summary", ""),
            notes="" if notes_val is None else notes_val,
            tags=body.get("tags", ""),
            create_note_file=bool(body.get("create_note_file")),
            note_filename=body.get("note_filename"),
            uploaded_filename=uploaded_filename,
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if path == "/api/notes/assets":
        created = kb.save_note_asset(
            filename=str(body.get("filename") or ""),
            data_base64=str(body.get("data_base64") or ""),
            subfolder=str(body.get("subfolder") or ""),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if _try_open_markdown(handler, kb, path) or _try_save_markdown(handler, kb, path, body):
        return

    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/highlights", path):
        target_type = "topic" if m.group(1) == "topics" else "concept"
        start_offset = _parse_optional_offset(body.get("start_offset"), "start_offset", default=-1)
        end_offset = _parse_optional_offset(body.get("end_offset"), "end_offset", default=-1)
        created = kb.create_highlight(
            target_type=target_type,
            target_id=int(m.group(2)),
            quote_text=str(body.get("quote_text") or ""),
            prefix_context=str(body.get("prefix_context") or ""),
            suffix_context=str(body.get("suffix_context") or ""),
            start_offset=-1 if start_offset is None else start_offset,
            end_offset=-1 if end_offset is None else end_offset,
            color=str(body.get("color") or "amber"),
            note=str(body.get("note") or ""),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if m := re.fullmatch(r"/api/topics/(\d+)/concepts", path):
        created = kb.add_concept(
            topic_id=int(m.group(1)),
            title=body.get("title", ""),
            explanation=body.get("explanation", ""),
            example=body.get("example", ""),
            mastery=body.get("mastery") or "learning",
            study_markdown=body.get("study_markdown", ""),
            create_note_file=bool(body.get("create_note_file")),
            note_filename=body.get("note_filename"),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if m := re.fullmatch(r"/api/topics/(\d+)/resources", path):
        created = kb.add_resource(
            topic_id=int(m.group(1)),
            title=body.get("title", ""),
            url=body.get("url", ""),
            kind=body.get("kind") or "note",
            notes=body.get("notes", ""),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if m := re.fullmatch(r"/api/topics/(\d+)/relations", path):
        topic_id = int(m.group(1))
        related_id = parse_int(
            str(body["related_topic_id"]) if body.get("related_topic_id") is not None else None,
            "related_topic_id",
        )
        if related_id is None:
            raise ValidationError("related_topic_id is required.")
        kb.link_related_topics(topic_id, related_id, body.get("relation_note", ""))
        handler.send_json(HTTPStatus.OK, kb.get_topic(topic_id))
        return

    if path == "/api/daily":
        topic_id = parse_int(
            str(body["topic_id"]) if body.get("topic_id") not in (None, "") else None,
            "topic_id",
        )
        subject_id = parse_int(
            str(body["subject_id"]) if body.get("subject_id") not in (None, "") else None,
            "subject_id",
        )
        created = kb.create_daily_log(
            learned_date=body.get("learned_date"),
            topic_id=topic_id,
            subject_id=subject_id,
            subject_name=body.get("subject_name"),
            topic_name=body.get("topic_name"),
            title=body.get("title", ""),
            notes=body.get("notes", ""),
            concepts_summary=body.get("concepts_summary", ""),
            duration_minutes=body.get("duration_minutes"),
            new_concepts=body.get("new_concepts"),
        )
        handler.send_json(HTTPStatus.CREATED, created)
        return

    if path == "/api/export/markdown":
        handler.send_json(HTTPStatus.OK, kb.export_markdown(export_dir))
        return

    if path == "/api/import/json":
        payload = body.get("data") if isinstance(body.get("data"), dict) else body
        replace = bool(body.get("replace"))
        handler.send_json(HTTPStatus.OK, kb.import_json(payload, replace=replace))
        return

    if path == "/api/import/markdown":
        subfolder = str(body.get("subfolder") or "")
        handler.send_json(HTTPStatus.OK, kb.import_markdown_folder(subfolder=subfolder))
        return

    if path == "/api/seed":
        handler.send_json(HTTPStatus.CREATED, kb.seed_sample_data())
        return

    handler.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})


def dispatch_put(handler: KBHandlerBase, kb: KnowledgeBase, path: str, body: dict[str, Any]) -> None:
    """Route PUT /api/* requests."""
    if _try_save_markdown(handler, kb, path, body):
        return
    handler.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})


def dispatch_patch(handler: KBHandlerBase, kb: KnowledgeBase, path: str, body: dict[str, Any]) -> None:
    """Route PATCH /api/* requests."""
    if m := re.fullmatch(r"/api/subjects/(\d+)", path):
        updated = kb.update_subject(
            int(m.group(1)),
            name=body.get("name"),
            description=body.get("description"),
            color=body.get("color"),
        )
        handler.send_json(HTTPStatus.OK, updated)
        return

    if m := re.fullmatch(r"/api/topics/(\d+)", path):
        subj_id = (
            parse_int(str(body["subject_id"]), "subject_id")
            if body.get("subject_id") is not None
            else None
        )
        updated = kb.update_topic(
            int(m.group(1)),
            subject_id=subj_id,
            name=body.get("name"),
            summary=body.get("summary"),
            notes=body.get("notes"),
            tags=body.get("tags"),
        )
        handler.send_json(HTTPStatus.OK, updated)
        return

    if m := re.fullmatch(r"/api/concepts/(\d+)", path):
        updated = kb.update_concept(
            int(m.group(1)),
            title=body.get("title"),
            explanation=body.get("explanation"),
            example=body.get("example"),
            mastery=body.get("mastery"),
        )
        handler.send_json(HTTPStatus.OK, updated)
        return

    if m := re.fullmatch(r"/api/daily/(\d+)", path):
        topic_id = (
            parse_int(str(body["topic_id"]), "topic_id")
            if body.get("topic_id") not in (None, "")
            else None
        )
        clear_duration = "duration_minutes" in body and body["duration_minutes"] in (None, "")
        updated = kb.update_daily_log(
            int(m.group(1)),
            learned_date=body.get("learned_date"),
            topic_id=topic_id,
            title=body.get("title"),
            notes=body.get("notes"),
            concepts_summary=body.get("concepts_summary"),
            duration_minutes=None if clear_duration else body.get("duration_minutes"),
            clear_duration=clear_duration,
        )
        handler.send_json(HTTPStatus.OK, updated)
        return

    if m := re.fullmatch(r"/api/highlights/(\d+)", path):
        start_offset = (
            _parse_optional_offset(body.get("start_offset"), "start_offset")
            if "start_offset" in body
            else None
        )
        end_offset = (
            _parse_optional_offset(body.get("end_offset"), "end_offset")
            if "end_offset" in body
            else None
        )
        updated = kb.update_highlight(
            int(m.group(1)),
            color=body.get("color"),
            note=body.get("note"),
            start_offset=start_offset,
            end_offset=end_offset,
        )
        handler.send_json(HTTPStatus.OK, updated)
        return

    handler.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})


def dispatch_delete(handler: KBHandlerBase, kb: KnowledgeBase, path: str) -> None:
    """Route DELETE /api/* requests."""
    if m := re.fullmatch(r"/api/subjects/(\d+)", path):
        kb.delete_subject(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/topics/(\d+)/relations/(\d+)", path):
        kb.unlink_related_topics(int(m.group(1)), int(m.group(2)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/topics/(\d+)", path):
        kb.delete_topic(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/concepts/(\d+)", path):
        kb.delete_concept(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/resources/(\d+)", path):
        kb.delete_resource(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/daily/(\d+)", path):
        kb.delete_daily_log(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    if m := re.fullmatch(r"/api/highlights/(\d+)", path):
        kb.delete_highlight(int(m.group(1)))
        handler.send_json(HTTPStatus.OK, {"deleted": True})
        return

    handler.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})
