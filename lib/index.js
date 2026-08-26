/**
 * @deepseek-ai/dsh-upload — host half.
 *
 * Registers an exact HTTP route on the webserver:
 *   POST /api/dsh-upload  body: { sessionId, filename, data(base64) }
 * Validates the session, sanitizes the filename, writes the file into the
 * session's cwd (the agent workspace), and returns { ok, name, path }.
 *
 * If a file with the same name already exists in the workspace, it is NOT
 * duplicated or overwritten — the existing file is referenced instead
 * ({ existing: true }). Dragging a file into the chat is a "read this file"
 * gesture, not a copy/overwrite operation.
 */
import { Service } from "@deepseek-ai/cordis";
import { writeFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";

const MAX_BODY_BYTES = 64 * 1024 * 1024; // 64 MiB upload cap

/** Collect a node:http request body as a UTF-8 string, enforcing a byte cap. */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** Strip directory components and Windows-invalid characters from a filename. */
function sanitize(name) {
  let out = basename(String(name))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .trim();
  if (out === "" || out === "." || out === "..") out = "upload.bin";
  if (out.length > 180) {
    const dot = out.lastIndexOf(".");
    const ext = dot > 0 ? out.slice(dot) : "";
    out = out.slice(0, 180 - ext.length) + ext;
  }
  return out;
}

var DshUploadService = class extends Service {
  static inject = ["webServer", "sessions", "sessionPersistence"];

  constructor(ctx, config) {
    super(ctx, "dshUpload");
  }

  async [Service.init]() {
    this.ctx.effect(
      () =>
        this.ctx.webServer.register({
          kind: "exact",
          path: "/api/dsh-upload",
          handler: (req, res) => this.handleUpload(req, res)
        }),
      "dsh-upload: upload route"
    );
  }

  async handleUpload(req, res) {
    const send = (status, obj) => {
      const body = JSON.stringify(obj);
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(body)
      });
      res.end(body);
    };
    try {
      if (req.method !== "POST") {
        return send(405, { ok: false, error: { code: "method", message: "POST required" } });
      }
      let raw;
      try {
        raw = await readBody(req, MAX_BODY_BYTES);
      } catch (error) {
        return send(413, { ok: false, error: { code: "too-large", message: String(error.message) } });
      }
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return send(400, { ok: false, error: { code: "bad-json", message: "invalid JSON body" } });
      }
      const { sessionId, filename, data } = payload;
      if (typeof sessionId !== "string" || typeof filename !== "string" || typeof data !== "string") {
        return send(400, { ok: false, error: { code: "bad-fields", message: "sessionId/filename/data required" } });
      }
      const session = this.ctx.sessions.get(sessionId);
      let cwd = session?.header?.cwd;
      if (typeof cwd !== "string" || cwd.length === 0) {
        // Fall back to the persisted session header (cold sessions).
        try {
          const inspection = await this.ctx.sessionPersistence.inspect(sessionId);
          cwd = inspection?.meta?.cwd;
        } catch (error) {
          /* report no-cwd below */
        }
      }
      if (typeof cwd !== "string" || cwd.length === 0) {
        return send(404, { ok: false, error: { code: "session-not-found", message: `no session ${sessionId}` } });
      }
      const buf = Buffer.from(data, "base64");
      if (buf.length === 0) {
        return send(400, { ok: false, error: { code: "empty", message: "empty payload" } });
      }
      const safe = sanitize(filename);
      const finalPath = join(cwd, safe);
      const rel = finalPath.slice(cwd.length).replace(/\\/g, "/").replace(/^\//, "");
      // Dragging a file into the chat is a "read this file" gesture: if a file
      // with the same name already exists in the workspace, reference it as-is
      // rather than duplicating or overwriting it.
      let exists;
      try {
        await stat(finalPath);
        exists = true;
      } catch {
        exists = false;
      }
      if (exists) {
        return send(200, { ok: true, name: safe, path: rel, absolute: finalPath, existing: true });
      }
      try {
        await writeFile(finalPath, buf, { flag: "wx" });
      } catch (error) {
        // Created concurrently: treat as already present, reference it.
        if (error !== null && typeof error === "object" && error.code === "EEXIST") {
          return send(200, { ok: true, name: safe, path: rel, absolute: finalPath, existing: true });
        }
        throw error;
      }
      return send(200, { ok: true, name: safe, path: rel, absolute: finalPath });
    } catch (error) {
      if (typeof this.ctx.logger?.warn === "function") {
        this.ctx.logger.warn(`[dsh-upload] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      }
      return send(500, {
        ok: false,
        error: { code: "internal", message: error instanceof Error ? error.message : String(error) }
      });
    }
  }
};

export default DshUploadService;
