import fs from "node:fs";
import { defineConfig } from "@playwright/test";

function resolveBrowserChannel() {
  if (fs.existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")) {
    return "chrome";
  }
  if (fs.existsSync("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe")) {
    return "msedge";
  }
  return undefined;
}

const channel = resolveBrowserChannel();

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  retries: 0,
  reporter: "list",
  use: {
    headless: true,
    ...(channel ? { channel } : {}),
  },
});
