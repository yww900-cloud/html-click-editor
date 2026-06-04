import { createServer } from "node:http";
import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const SAVE_HELPER_PORT = 17863;

export function resolveWritableHtmlPath(fileUrl) {
  let url;

  try {
    url = new URL(fileUrl);
  } catch {
    throw new Error("Invalid file URL");
  }

  if (url.protocol !== "file:") {
    throw new Error("Only file URLs can be saved");
  }

  const pathname = decodeURIComponent(url.pathname);
  const resolved = process.platform === "win32" && /^\/[A-Za-z]:/.test(pathname)
    ? pathname.slice(1)
    : pathname;

  if (!/\.html?$/i.test(resolved)) {
    throw new Error("Only HTML files can be saved");
  }

  return resolved;
}

export function createBackupPath(filePath, date = new Date()) {
  const parsed = path.parse(filePath);
  const timestamp = [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate())
  ].join("") + "-" + [
    pad2(date.getHours()),
    pad2(date.getMinutes()),
    pad2(date.getSeconds())
  ].join("");

  return path.join(parsed.dir, `${parsed.name}.backup-${timestamp}${parsed.ext}`);
}

export async function listHtmlFilesInDirectory(filePath, fsApi = { readdir }) {
  const dir = path.dirname(filePath);
  const entries = await fsApi.readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.html?$/i.test(entry.name))
    .map((entry) => {
      const absolutePath = path.join(dir, entry.name);
      return {
        name: entry.name,
        url: pathToFileURL(absolutePath).href
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function createSaveServer() {
  return createServer(async (request, response) => {
    setCorsHeaders(response);
    const requestUrl = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    if (request.method === "GET" && requestUrl.pathname === "/health") {
      writeJson(response, 200, { ok: true });
      return;
    }

    if (request.method === "GET" && requestUrl.pathname === "/read") {
      try {
        const filePath = resolveWritableHtmlPath(requestUrl.searchParams.get("fileUrl") || "");
        const html = await readFile(filePath, "utf8");
        writeJson(response, 200, { ok: true, html, path: filePath });
      } catch (error) {
        writeJson(response, 400, { error: error.message });
      }
      return;
    }

    if (request.method === "GET" && requestUrl.pathname === "/list") {
      try {
        const filePath = resolveWritableHtmlPath(requestUrl.searchParams.get("fileUrl") || "");
        const files = await listHtmlFilesInDirectory(filePath);
        writeJson(response, 200, { ok: true, files });
      } catch (error) {
        writeJson(response, 400, { error: error.message });
      }
      return;
    }

    if (request.method !== "POST" || requestUrl.pathname !== "/save") {
      writeJson(response, 404, { error: "Not found" });
      return;
    }

    try {
      const body = await readJsonBody(request);
      const filePath = resolveWritableHtmlPath(body.fileUrl);
      const html = String(body.html ?? "");

      if (!html.trim()) {
        throw new Error("HTML content is empty");
      }

      let backupPath = null;
      if (body.backup !== false) {
        backupPath = createBackupPath(filePath);
        await copyFile(filePath, backupPath);
      }

      await writeFile(filePath, html, "utf8");
      writeJson(response, 200, { ok: true, path: filePath, backupPath });
    } catch (error) {
      writeJson(response, 400, { error: error.message });
    }
  });
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) {
        reject(new Error("Request body is too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    request.on("error", reject);
  });
}

function setCorsHeaders(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function writeJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(data));
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createSaveServer();
  server.listen(SAVE_HELPER_PORT, "127.0.0.1", () => {
    console.log(`HTML Click Editor save helper listening on http://127.0.0.1:${SAVE_HELPER_PORT}`);
  });
}
