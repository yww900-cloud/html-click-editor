import assert from "node:assert/strict";
import test from "node:test";

import {
  createBackupPath,
  listHtmlFilesInDirectory,
  resolveWritableHtmlPath
} from "../helper/save-server.mjs";

test("resolveWritableHtmlPath accepts file URLs for html files", () => {
  const resolved = resolveWritableHtmlPath("file:///Users/demo/Documents/%E6%96%87%E6%A1%A3.html");

  assert.equal(resolved, "/Users/demo/Documents/文档.html");
});

test("resolveWritableHtmlPath rejects non-html files", () => {
  assert.throws(
    () => resolveWritableHtmlPath("file:///Users/demo/Documents/notes.txt"),
    /Only HTML files/
  );
});

test("resolveWritableHtmlPath rejects non-file URLs", () => {
  assert.throws(
    () => resolveWritableHtmlPath("https://example.com/page.html"),
    /Only file URLs/
  );
});

test("createBackupPath inserts timestamp before html extension", () => {
  const backupPath = createBackupPath(
    "/Users/demo/Documents/report.v1.html",
    new Date(2026, 5, 3, 15, 30, 45)
  );

  assert.equal(
    backupPath,
    "/Users/demo/Documents/report.v1.backup-20260603-153045.html"
  );
});

test("listHtmlFilesInDirectory returns sorted html files", async () => {
  const files = await listHtmlFilesInDirectory("/Users/demo/Documents/report.html", {
    readdir: async () => [
      { isFile: () => true, name: "b.htm" },
      { isFile: () => true, name: "notes.txt" },
      { isFile: () => false, name: "folder" },
      { isFile: () => true, name: "a.html" }
    ]
  });

  assert.deepEqual(files, [
    {
      name: "a.html",
      url: "file:///Users/demo/Documents/a.html"
    },
    {
      name: "b.htm",
      url: "file:///Users/demo/Documents/b.htm"
    }
  ]);
});
