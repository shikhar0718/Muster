import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TopicModal from "../components/modals/TopicModal";
import {
  inferTopicNameFromMarkdown,
  MAX_NOTE_UPLOAD_BYTES,
  validateAndReadNoteFile,
  validateCustomNoteFilename,
} from "../lib/noteFileUpload";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Topic Markdown/Text file upload validation & modal UX", () => {
  it("validates extensions, MIME types, sizes, magic bytes, UTF-8 encoding, and custom filenames", async () => {
    // Valid .md with BOM + CRLF normalization
    const bomBytes = new Uint8Array([
      0xef, 0xbb, 0xbf,
      ...new TextEncoder().encode("# Rate Limiting\r\n\r\nToken bucket algorithm.\r\n"),
    ]);
    const validMd = new File([bomBytes], "rate_limiter.md", { type: "text/markdown" });
    const okMd = await validateAndReadNoteFile(validMd);
    expect(okMd.ok).toBe(true);
    if (okMd.ok) {
      expect(okMd.file.extension).toBe(".md");
      expect(okMd.file.targetFilename).toBe("rate_limiter.md");
      expect(okMd.file.suggestedTopicName).toBe("Rate Limiting");
      expect(okMd.file.content).toBe("# Rate Limiting\n\nToken bucket algorithm.\n");
      expect(okMd.file.lineCount).toBe(4);
    }

    // Valid .txt converts destination targetFilename cleanly to .md
    const validTxt = new File(["Plain study summary line 1\nLine 2"], "tcp_handshake.txt", {
      type: "text/plain",
    });
    const okTxt = await validateAndReadNoteFile(validTxt);
    expect(okTxt.ok).toBe(true);
    if (okTxt.ok) {
      expect(okTxt.file.extension).toBe(".txt");
      expect(okTxt.file.targetFilename).toBe("tcp_handshake.md");
      expect(okTxt.file.suggestedTopicName).toBe("tcp handshake");
    }

    // Reject disallowed extensions (.pdf, .png, .markdown, no extension, empty stem)
    for (const badName of ["slides.pdf", "diagram.png", "notes.markdown", "README", ".md"]) {
      const res = await validateAndReadNoteFile(new File(["content"], badName));
      expect(res.ok, `Expected rejection for ${badName}`).toBe(false);
    }

    // Reject disallowed MIME even with .txt extension
    const pdfMimeRes = await validateAndReadNoteFile(
      new File(["hello"], "spoofed.txt", { type: "application/pdf" })
    );
    expect(pdfMimeRes.ok).toBe(false);

    // Reject empty and whitespace-only files
    expect((await validateAndReadNoteFile(new File([], "empty.md"))).ok).toBe(false);
    expect((await validateAndReadNoteFile(new File(["  \r\n\t "], "blank.txt"))).ok).toBe(false);

    // Reject > 5 MB file
    const oversized = {
      name: "huge.md",
      type: "text/markdown",
      size: MAX_NOTE_UPLOAD_BYTES + 1,
    } as File;
    const overRes = await validateAndReadNoteFile(oversized);
    expect(overRes.ok).toBe(false);
    if (!overRes.ok) expect(overRes.error).toMatch(/5 MB/i);

    // Reject renamed PDF magic header, PNG magic header, null bytes, and invalid UTF-8
    const fakePdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])], "fake.txt");
    expect((await validateAndReadNoteFile(fakePdf)).ok).toBe(false);

    const fakePng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "pic.md");
    expect((await validateAndReadNoteFile(fakePng)).ok).toBe(false);

    const nulFile = new File([new Uint8Array([0x61, 0x00, 0x62])], "binary.txt");
    expect((await validateAndReadNoteFile(nulFile)).ok).toBe(false);

    const badUtf8 = new File([new Uint8Array([0xff, 0x80, 0x81])], "corrupt.md");
    expect((await validateAndReadNoteFile(badUtf8)).ok).toBe(false);

    // Reject reserved Windows names & traversal
    expect((await validateAndReadNoteFile(new File(["hi"], "CON.txt"))).ok).toBe(false);
    expect((await validateAndReadNoteFile(new File(["hi"], "../secret.md"))).ok).toBe(false);

    // Custom destination filename validation
    expect(validateCustomNoteFilename("notes.txt")).toEqual({ ok: true, normalized: "notes.md" });
    expect(validateCustomNoteFilename("chapter 1").ok).toBe(true);
    expect(validateCustomNoteFilename("bad.pdf").ok).toBe(false);
    expect(validateCustomNoteFilename("../escape.md").ok).toBe(false);

    expect(inferTopicNameFromMarkdown("No heading here", "2FA_and-TOTP.txt")).toBe("2FA and TOTP");
  });

  it("uploads .txt/.md in TopicModal, blocks invalid files, handles conflicts, and submits clean payload", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.endsWith("/api/topics") && body.note_filename === "collision.md") {
        return new Response(
          JSON.stringify({
            error: "Filename 'collision.md' already exists in this subject.",
            code: "FILENAME_CONFLICT",
            conflicting_filename: "collision.md",
            suggested_filename: "collision-part2.md",
            existing_path: "Backend/collision.md",
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          id: 42,
          subject_id: body.subject_id || 1,
          name: body.name,
          summary: body.summary || "",
          notes: body.notes || "",
          tags: body.tags || "",
          note_file: `Backend/${body.note_filename || "express_cache.md"}`,
          created_at: "2026-12-23T06:00:00Z",
          updated_at: "2026-12-23T06:00:00Z",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const showToast = vi.fn();
    const onSaved = vi.fn();
    render(
      <TopicModal
        subjects={[
          {
            id: 1,
            name: "Backend",
            description: "",
            color: "#2f6b5d",
            topic_count: 0,
            concept_count: 0,
            log_count: 0,
          },
        ]}
        existing={null}
        onClose={vi.fn()}
        onSaved={onSaved}
        showToast={showToast}
      />
    );

    const fileInput = screen.getByLabelText(/Upload Notes File/i) as HTMLInputElement;
    expect(fileInput.getAttribute("accept")).toBe(".md,.txt");

    // 1) Invalid extension (.pdf) is rejected cleanly with inline alert
    const badFile = new File(["%PDF-1.5"], "cheat-sheet.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Only \.md or \.txt files are allowed/i);

    // 2) Valid .txt file auto-fills topic name, loads notes, enables saveNoteFile & converts .txt -> .md
    const goodTxt = new File(["# Express Caching\n\nUse ETag and Cache-Control headers."], "express_cache.txt", {
      type: "text/plain",
    });
    fireEvent.change(fileInput, { target: { files: [goodTxt] } });

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Cluster Communication/i)).toHaveValue("Express Caching");
    });
    expect(screen.getByPlaceholderText(/Key mental models/i)).toHaveValue(
      "# Express Caching\n\nUse ETag and Cache-Control headers."
    );
    const destInput = screen.getByLabelText(/Destination \.md filename/i) as HTMLInputElement;
    expect(destInput.value).toBe("express_cache.md");

    // 3) Invalid custom destination extension (.pdf) is blocked client-side before fetch
    fireEvent.change(destInput, { target: { value: "broken.pdf" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Topic/i }));
    expect(await screen.findByText(/extension must be \.md or \.txt/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // 4) Collision (HTTP 409) renders FilenameConflictAlert and applies suggestion
    fireEvent.change(destInput, { target: { value: "collision.md" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Topic/i }));
    const suggestionBtn = await screen.findByRole("button", { name: /Use collision-part2\.md/i });
    fireEvent.click(suggestionBtn);
    expect(destInput.value).toBe("collision-part2.md");

    // 5) Final submit sends create_note_file, note_filename, and uploaded_filename
    fireEvent.click(screen.getByRole("button", { name: /Create Topic/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
    const submitted = JSON.parse(String(lastCall[1]?.body));
    expect(submitted).toMatchObject({
      subject_id: 1,
      name: "Express Caching",
      create_note_file: true,
      note_filename: "collision-part2.md",
      uploaded_filename: "express_cache.txt",
    });
  });

  it("asks before replacing existing typed notes in TopicModal", async () => {
    const showToast = vi.fn();
    render(
      <TopicModal
        subjects={[
          {
            id: 1,
            name: "Backend",
            description: "",
            color: "#2f6b5d",
            topic_count: 0,
            concept_count: 0,
            log_count: 0,
          },
        ]}
        existing={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        showToast={showToast}
      />
    );

    const textarea = screen.getByPlaceholderText(/Key mental models/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "My existing manual notes" } });

    const fileInput = screen.getByLabelText(/Upload Notes File/i) as HTMLInputElement;
    const upload = new File(["# Uploaded Notes\n\nFresh content."], "fresh.md", {
      type: "text/markdown",
    });
    fireEvent.change(fileInput, { target: { files: [upload] } });

    expect(await screen.findByText(/Replace existing notes with/i)).toBeInTheDocument();
    expect(textarea.value).toBe("My existing manual notes");

    fireEvent.click(screen.getByRole("button", { name: /Keep Current/i }));
    expect(textarea.value).toBe("My existing manual notes");
    expect(screen.queryByText(/Replace existing notes with/i)).not.toBeInTheDocument();

    fireEvent.change(fileInput, { target: { files: [upload] } });
    fireEvent.click(await screen.findByRole("button", { name: /Replace Notes/i }));
    expect(textarea.value).toBe("# Uploaded Notes\n\nFresh content.");
  });
});
