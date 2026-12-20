"""CLI command handlers and output formatters."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from ..config import EXPORT_DIR
from ..external_time import today_str
from ..http import run_server
from ..knowledge_base import KnowledgeBase


def print_day_overview(overview: dict) -> None:
    s = overview["summary"]
    print(f"=== Learning Log for {overview['date']} ===")
    print(
        f"Entries: {s['entry_count']} | Topics: {s['topic_count']} | "
        f"Subjects: {s['subject_count']} | Concepts added: {s['concept_count']} | "
        f"Time: {s['total_minutes']} min"
    )
    if not overview["logs"] and not overview["standalone_concepts"]:
        print("No learning entries recorded for this day.")
        return

    for idx, log in enumerate(overview["logs"], start=1):
        mins = f" ({log['duration_minutes']} min)" if log["duration_minutes"] is not None else ""
        print(f"\n[{idx}] [{log['subject_name']}] {log['topic_name']} — {log['title']}{mins}")
        if log["notes"]:
            print(f"    Notes: {log['notes']}")
        if log["concepts_summary"]:
            print(f"    Concepts summary: {log['concepts_summary']}")
        for c in log.get("linked_concepts", []):
            expl = f": {c['explanation']}" if c["explanation"] else ""
            print(f"    + Concept [{c['mastery']}]: {c['title']}{expl}")

    if overview["standalone_concepts"]:
        print("\nStandalone concepts added on this day:")
        for c in overview["standalone_concepts"]:
            print(f"  - [{c['subject_name']} / {c['topic_name']}] {c['title']} ({c['mastery']})")


def cmd_serve(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    run_server(host=args.host, port=args.port, db_path=kb.db_path, open_browser=args.open)
    return 0


def cmd_log(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    learned_date = args.date or today_str()
    subject = args.subject or input("Subject: ").strip()
    topic = args.topic or input("Topic: ").strip()
    title = args.title or input("What did you learn today? (headline): ").strip()
    notes = args.notes or ""
    if args.notes is None and sys.stdin.isatty():
        notes = input("Detailed notes (optional): ").strip()

    new_concepts = []
    for raw in args.concept or []:
        c_title, c_expl = raw.split(":", 1) if ":" in raw else (raw, "")
        new_concepts.append({"title": c_title.strip(), "explanation": c_expl.strip()})

    created = kb.create_daily_log(
        learned_date=learned_date,
        subject_name=subject,
        topic_name=topic,
        title=title,
        notes=notes,
        concepts_summary=args.concepts_summary or "",
        duration_minutes=args.minutes,
        new_concepts=new_concepts,
    )
    print(
        f"Logged #{created['id']} on {created['learned_date']} -> "
        f"[{created['subject_name']}] {created['topic_name']}: {created['title']}"
    )
    return 0


def cmd_day(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    print_day_overview(kb.get_day_overview(args.date or today_str()))
    return 0


def cmd_search(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    subject_id = None
    if args.subject:
        matches = [s for s in kb.list_subjects() if s["name"].lower() == args.subject.strip().lower()]
        if not matches:
            print(f"No subject named '{args.subject}'.")
            return 1
        subject_id = matches[0]["id"]

    topics = kb.search_topics(args.query, subject_id=subject_id, include_content=args.content)
    if not topics:
        print(f"No topics matched '{args.query}'.")
        return 0

    print(f"Found {len(topics)} topic(s) matching '{args.query}':")
    for t in topics:
        last = t["last_learned_date"] or "never"
        print(
            f"  #{t['id']} [{t['subject_name']}] {t['name']} "
            f"({t['concept_count']} concepts, {t['log_count']} logs, last: {last})"
        )
        if t["summary"]:
            print(f"      {t['summary']}")
        if args.content and t.get("match_snippet"):
            print(f"      Match: {t['match_snippet']}")
    return 0


def cmd_topics(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    subject_id = None
    if args.subject:
        matches = [s for s in kb.list_subjects() if s["name"].lower() == args.subject.strip().lower()]
        if not matches:
            print(f"No subject named '{args.subject}'.")
            return 1
        subject_id = matches[0]["id"]

    topics = kb.list_topics(subject_id=subject_id)
    if not topics:
        print("No topics found.")
        return 0
    for t in topics:
        tags = f" [{t['tags']}]" if t["tags"] else ""
        print(
            f"#{t['id']} [{t['subject_name']}] {t['name']}{tags} "
            f"— {t['concept_count']} concepts, {t['resource_count']} resources, {t['log_count']} logs"
        )
    return 0


def cmd_show(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    target = args.topic.strip()
    topic = None
    if target.isdigit():
        topic = kb.get_topic(int(target))
    else:
        topic = kb.find_topic_by_name(target)
        if topic is None:
            matches = kb.search_topics(target)
            if len(matches) == 1:
                topic = kb.get_topic(matches[0]["id"])
            elif len(matches) > 1:
                print(f"Multiple topics match '{target}':")
                for m in matches:
                    print(f"  #{m['id']} [{m['subject_name']}] {m['name']}")
                return 1
    if topic is None:
        print(f"Topic '{target}' not found.")
        return 1

    print(f"=== [{topic['subject_name']}] {topic['name']} (#{topic['id']}) ===")
    if topic["summary"]:
        print(f"Summary: {topic['summary']}")
    if topic["tags"]:
        print(f"Tags: {topic['tags']}")
    if topic["notes"]:
        print(f"\nNotes:\n{topic['notes']}")

    print(f"\nConcepts ({len(topic['concepts'])}):")
    for c in topic["concepts"]:
        md_tag = f" [md: {c['note_file']}]" if c.get("note_file") else ""
        print(f"  - {c['title']} [{c['mastery']}]{md_tag}")
        if c["explanation"]:
            print(f"    {c['explanation']}")
        if c["example"]:
            print(f"    Example: {c['example']}")

    print(f"\nResources ({len(topic['resources'])}):")
    for r in topic["resources"]:
        url = f" -> {r['url']}" if r["url"] else ""
        print(f"  - [{r['kind']}] {r['title']}{url}")

    print(f"\nRelated Topics ({len(topic['related_topics'])}):")
    for rt in topic["related_topics"]:
        note = f" ({rt['relation_note']})" if rt["relation_note"] else ""
        print(f"  - [{rt['subject_name']}] {rt['name']}{note}")

    print(f"\nLearning History ({len(topic['logs'])}):")
    for log in topic["logs"]:
        print(f"  - {log['learned_date']}: {log['title']}")
    return 0


def cmd_add_concept(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    topic = kb.get_topic(int(args.topic)) if args.topic.isdigit() else kb.find_topic_by_name(args.topic)
    if topic is None:
        print(f"Topic '{args.topic}' not found.")
        return 1
    md_content = ""
    md_filename = None
    if args.md_file:
        src = Path(args.md_file)
        if not src.is_file():
            print(f"Markdown file not found: {src}", file=sys.stderr)
            return 1
        md_content = src.read_text(encoding="utf-8")
        md_filename = src.name
    created = kb.add_concept(
        topic_id=topic["id"],
        title=args.title,
        explanation=args.explanation or "",
        example=args.example or "",
        mastery=args.mastery,
        study_markdown=md_content,
        create_note_file=bool(args.create_md or args.md_file),
        note_filename=md_filename,
    )
    print(f"Added concept #{created['id']} '{created['title']}' to [{topic['subject_name']}] {topic['name']}.")
    if created.get("abs_note_path"):
        print(f"Markdown file: {created['abs_note_path']}")
    return 0


def cmd_attach_md(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    if bool(args.concept) == bool(args.topic):
        print("Specify exactly one of --concept or --topic.", file=sys.stderr)
        return 1

    content = ""
    filename = None
    if args.file:
        src = Path(args.file)
        if not src.is_file():
            print(f"File not found: {src}", file=sys.stderr)
            return 1
        content = src.read_text(encoding="utf-8")
        filename = args.name or src.name
    elif args.name:
        filename = args.name

    if args.concept:
        c = kb.get_concept(int(args.concept)) if args.concept.isdigit() else kb.find_concept_by_title(args.concept)
        if c is None:
            print(f"Concept '{args.concept}' not found.", file=sys.stderr)
            return 1
        if not args.file:
            existing = kb.get_concept_markdown(c["id"])
            content = existing["content"] or kb._default_concept_template(c["title"], c.get("explanation", ""))
        saved = kb.save_concept_markdown(c["id"], content, filename=filename)
        print(f"Attached Markdown file to concept '{saved['title']}': {saved['abs_path']}")
        return 0

    t = kb.get_topic(int(args.topic)) if args.topic.isdigit() else kb.find_topic_by_name(args.topic)
    if t is None:
        print(f"Topic '{args.topic}' not found.", file=sys.stderr)
        return 1
    if not args.file:
        existing = kb.get_topic_markdown(t["id"])
        content = existing["content"] or f"# {t['name']}\n\n"
    saved = kb.save_topic_markdown(t["id"], content, filename=filename)
    print(f"Attached Markdown file to topic '{saved['title']}': {saved['abs_path']}")
    return 0


def cmd_study(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    target = args.target.strip()
    doc = None
    if args.kind == "concept":
        c = kb.get_concept(int(target)) if target.isdigit() else kb.find_concept_by_title(target)
        if c:
            doc = kb.get_concept_markdown(c["id"])
    elif args.kind == "topic":
        t = kb.get_topic(int(target)) if target.isdigit() else kb.find_topic_by_name(target)
        if t:
            doc = kb.get_topic_markdown(t["id"])
    else:
        c = kb.find_concept_by_title(target)
        if c:
            doc = kb.get_concept_markdown(c["id"])
        else:
            t = kb.find_topic_by_name(target)
            if t:
                doc = kb.get_topic_markdown(t["id"])

    if doc is None:
        print(f"Could not find concept or topic '{target}'.", file=sys.stderr)
        return 1

    print(f"=== {doc['subject_name']} / {doc.get('topic_name', doc['title'])} — {doc['title']} ===")
    if doc["abs_path"]:
        print(f"File: {doc['abs_path']}")
    print()
    print(doc["content"] or "(No markdown content yet)")
    return 0


def cmd_export(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    out_dir = Path(args.out) if args.out else EXPORT_DIR
    if args.format == "json":
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / "knowledge_base_export.json"
        out_file.write_text(json.dumps(kb.export_json(), ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Exported JSON to {out_file}")
    else:
        res = kb.export_markdown(out_dir)
        print(f"Exported {res['topic_files']} topic files and {res['daily_files']} daily logs to {res['output_dir']}")
    return 0


def cmd_seed(_args: argparse.Namespace, kb: KnowledgeBase) -> int:
    res = kb.seed_sample_data()
    print(f"Seeded sample data: {res['subjects']} subjects, {res['topics']} topics.")
    return 0
