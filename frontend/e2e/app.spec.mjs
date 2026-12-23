import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");

async function startTempBackendServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "muster-e2e-"));
  const launcher = `
import datetime as dt
import os
import sys
from pathlib import Path
from unittest import mock

sys.path.insert(0, ${JSON.stringify(repoRoot)})
os.environ["KB_TZ_OFFSET"] = "+05:30"
fixed_epoch = dt.datetime(2026, 12, 19, 14, 0, 0, tzinfo=dt.timezone.utc).timestamp()

from backend import KnowledgeBase, reset_external_time_cache
from backend.http import ExclusiveHTTPServer, create_handler

reset_external_time_cache()
tmp = Path(${JSON.stringify(tmpDir)})
patcher = mock.patch("backend.external_time._fetch_external_utc_epoch", return_value=(fixed_epoch, "ntp:mock"))
patcher.start()
kb = KnowledgeBase(db_path=tmp / "kb.db", notes_dir=tmp / "notes")
handler = create_handler(
    kb,
    web_dir=Path(${JSON.stringify(path.join(repoRoot, "frontend", "dist"))}),
    export_dir=tmp / "exports",
)
srv = ExclusiveHTTPServer(("127.0.0.1", 0), handler)
print(f"READY http://127.0.0.1:{srv.server_port}", flush=True)
try:
    srv.serve_forever()
finally:
    patcher.stop()
`;

  const proc = spawn("python", ["-c", launcher], {
    cwd: repoRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const baseUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error(`Timed out waiting for E2E Python server. stderr=${stderr}`));
    }, 15_000);

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf-8");
      const match = text.match(/READY\s+(http:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });

    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`E2E Python server exited early (${code}): ${stderr}`));
    });
  });

  return {
    baseUrl,
    stop: () => {
      proc.kill();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test.describe("Muster real-browser E2E flows", () => {
  let serverHandle;

  test.beforeAll(async () => {
    serverHandle = await startTempBackendServer();
  });

  test.afterAll(async () => {
    serverHandle?.stop();
  });

  test("seed dashboard, switch themes, enforce future-date calendar disabling, and guard unsaved markdown edits", async ({
    page,
  }) => {
    await page.goto(serverHandle.baseUrl);
    await expect(page.getByText(/Build your second brain/i)).toBeVisible();

    // Seed sample knowledge base and verify streak / 7-day time / review card appear
    await page.getByRole("button", { name: /Load Sample Data \(2026-12-19\)/i }).click();
    await expect(page.getByRole("heading", { name: /Knowledge Dashboard/i })).toBeVisible();
    await expect(page.getByText(/Current Study Streak/i)).toBeVisible();
    await expect(page.getByText(/Last 7 Days Focus/i)).toBeVisible();
    await expect(page.getByText(/Concepts Needing Review/i)).toBeVisible();

    // Toggle dark theme and verify persistence across refresh
    await page.getByRole("button", { name: /Toggle Light or Dark theme/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // Navigate to Daily Journal via URL routing & verify future date 20 is disabled (serverToday = 2026-12-19)
    await page.getByRole("button", { name: /Daily Journal/i }).first().click();
    await expect(page).toHaveURL(/\/daily\/2026-12-19$/);
    const futureDayBtn = page.getByRole("gridcell", { name: "20" });
    await expect(futureDayBtn).toBeDisabled();

    // Open Study Markdown view, type unsaved edit, and verify Unsaved Changes guard intercepts navigation
    await page.getByRole("button", { name: /Dashboard/i }).click();
    await page.getByRole("button", { name: /Spectral Theorem/i }).first().click();
    await expect(page).toHaveURL(/\/study\/concept\/\d+\?mode=edit$/);

    const editor = page.getByPlaceholder(/Write your detailed study notes/i);
    await editor.fill(
      [
        "# Spectral Theorem",
        "",
        "For matrix $A$, $A = Q \\Lambda Q^T$.",
        "",
        "Accidental table divider line",
        "-----------------------------",
        "",
        ...Array.from({ length: 28 }, (_, i) => `Paragraph ${i + 1}: explanation block.\n`),
        "## Target Redirect Section",
        "",
        "Reached via Contents sidebar.",
        "",
        ...Array.from({ length: 20 }, (_, i) => `Trailing ${i + 1}: follow-up detail.\n`),
      ].join("\n")
    );
    await expect(page.getByText("Unsaved changes").first()).toBeVisible();
    await expect(page.locator(".katex").first()).toBeVisible();

    await page.getByRole("button", { name: /Back to Topic/i }).click();
    const unsavedDialog = page.getByRole("dialog", { name: /Unsaved Changes/i });
    await expect(unsavedDialog).toBeVisible();

    await unsavedDialog.getByRole("button", { name: /Save & Continue/i }).click();
    await expect(page).toHaveURL(/\/topics\/\d+$/);

    // Re-open Study Read Mode and verify clicking a TOC section past a Setext divider scrolls smoothly
    await page.getByRole("button", { name: /Open & Study \.md/i }).first().click();
    await expect(page).toHaveURL(/\/study\/concept\/\d+$/);
    await page.locator("aside").getByRole("button", { name: "Target Redirect Section" }).click();
    const targetHeading = page.locator("article h2", { hasText: "Target Redirect Section" });
    await expect
      .poll(async () => targetHeading.evaluate((el) => el.getBoundingClientRect().top), {
        timeout: 5000,
      })
      .toBeLessThan(160);
    const headingTop = await targetHeading.evaluate((el) => el.getBoundingClientRect().top);
    expect(headingTop).toBeGreaterThanOrEqual(55);

    // Highlight useful lines directly in Read & Study mode, persist across reload, add margin note, then remove
    await page.locator("article p", { hasText: "Reached via Contents sidebar." }).evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    const hlToolbar = page.getByRole("toolbar", { name: /Text highlight toolbar/i });
    await expect(hlToolbar).toBeVisible();
    await hlToolbar.getByRole("button", { name: /Highlight in Mint/i }).click();
    await expect(page.locator("article mark.kb-highlight-sage")).toHaveText("Reached via Contents sidebar.");

    // Reload page and verify highlight restores cleanly from SQLite
    await page.reload();
    await expect(page.locator("article mark.kb-highlight-sage")).toHaveText("Reached via Contents sidebar.");

    // Switch sidebar to Marks (1), click highlight to jump, then open mark options & remove it
    await page.locator("aside").getByRole("button", { name: /Marks \(1\)/i }).click();
    await page.locator("aside").getByRole("button", { name: /Reached via Contents sidebar\./i }).click();
    await page.locator("article mark.kb-highlight-sage").click();
    const hlDialog = page.getByRole("dialog", { name: /Highlight options/i });
    await expect(hlDialog).toBeVisible();
    await hlDialog.getByRole("button", { name: /Remove highlight/i }).click();
    await expect(page.locator("article mark.kb-highlight-sage")).toHaveCount(0);
  });
});
