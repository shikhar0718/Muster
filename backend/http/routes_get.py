"""HTTP GET /api/* route dispatchers."""

from __future__ import annotations

import re
import urllib.parse
from http import HTTPStatus

from ..external_time import get_external_time_info
from ..knowledge_base import KnowledgeBase
from .base import KBHandlerBase, parse_int


def dispatch_get(handler: KBHandlerBase, kb: KnowledgeBase, path: str, qs: dict[str, list[str]]) -> None:
    """Route GET /api/* requests to KnowledgeBase operations."""

    def arg(name: str) -> str | None:
        vals = qs.get(name)
        return vals[0] if vals else None

    if path == "/api/time":
        force = (arg("refresh") or "").lower() in ("1", "true", "yes")
        handler.send_json(HTTPStatus.OK, get_external_time_info(force_refresh=force))
        return

    if path == "/api/dashboard":
        handler.send_json(HTTPStatus.OK, kb.get_dashboard())
        return

    if path == "/api/subjects":
        handler.send_json(HTTPStatus.OK, {"subjects": kb.list_subjects()})
        return

    if m := re.fullmatch(r"/api/subjects/(\d+)", path):
        handler.send_json(HTTPStatus.OK, kb.get_subject(int(m.group(1))))
        return

    if path == "/api/topics":
        subj_id = parse_int(arg("subject_id"), "subject_id")
        needs_review = (arg("needs_review") or "").lower() in ("1", "true", "yes")
        handler.send_json(
            HTTPStatus.OK,
            {"topics": kb.list_topics(subject_id=subj_id, tag=arg("tag"), needs_review=needs_review)},
        )
        return

    if path == "/api/topics/search":
        q = arg("q") or ""
        subj_id = parse_int(arg("subject_id"), "subject_id")
        include_content = (arg("include_content") or "").lower() in ("1", "true", "yes")
        needs_review = (arg("needs_review") or "").lower() in ("1", "true", "yes")
        results = kb.search_topics(
            q,
            subject_id=subj_id,
            include_content=include_content,
            needs_review=needs_review,
        )
        handler.send_json(HTTPStatus.OK, {"query": q, "topics": results})
        return

    if path.startswith("/api/notes/assets/"):
        rel_asset_path = urllib.parse.unquote(path[len("/api/notes/assets/") :])
        target = kb.resolve_note_asset(rel_asset_path)
        handler.send_binary_asset(target)
        return

    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/highlights", path):
        target_type = "topic" if m.group(1) == "topics" else "concept"
        handler.send_json(HTTPStatus.OK, {"highlights": kb.list_highlights(target_type, int(m.group(2)))})
        return

    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown/download", path):
        entity, raw_id = m.group(1), int(m.group(2))
        doc = kb.get_topic_markdown(raw_id) if entity == "topics" else kb.get_concept_markdown(raw_id)
        fname = doc["note_file"] or f"{doc['title']}.md"
        handler.send_markdown_download(fname, doc["content"])
        return

    if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown", path):
        entity, raw_id = m.group(1), int(m.group(2))
        doc = kb.get_topic_markdown(raw_id) if entity == "topics" else kb.get_concept_markdown(raw_id)
        handler.send_json(HTTPStatus.OK, doc)
        return

    if m := re.fullmatch(r"/api/topics/(\d+)", path):
        handler.send_json(HTTPStatus.OK, kb.get_topic(int(m.group(1))))
        return

    if m := re.fullmatch(r"/api/daily/(\d+)", path):
        handler.send_json(HTTPStatus.OK, kb.get_daily_log(int(m.group(1))))
        return

    if path == "/api/daily":
        handler.send_json(HTTPStatus.OK, kb.get_day_overview(arg("date")))
        return

    if path == "/api/daily/days":
        limit = parse_int(arg("limit"), "limit") or 90
        handler.send_json(HTTPStatus.OK, {"days": kb.list_learning_days(month=arg("month"), limit=limit)})
        return

    if path == "/api/search":
        handler.send_json(HTTPStatus.OK, kb.search_all(arg("q") or "", mastery=arg("mastery")))
        return

    if path == "/api/export/json":
        handler.send_json(
            HTTPStatus.OK,
            kb.export_json(),
            extra_headers={"Content-Disposition": 'attachment; filename="knowledge_base_export.json"'},
        )
        return

    handler.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})
