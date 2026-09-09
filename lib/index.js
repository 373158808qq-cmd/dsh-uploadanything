/**
 * dsh-upload — host half.
 *
 * Registers an exact HTTP route on the webserver:
 *   POST /api/dsh-upload  body: { sessionId, filename, data(base64) }
 * Validates the session, sanitizes the filename, writes the file into the
 * session's cwd (the agent workspace), and returns { ok, name, path }.
 */
import { Service } from "@deepseek-ai/cordis";
import { writeFile } from "node:fs/promises";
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

/**
 * 拖入 = 以此文件为准（用户明确拖入的就是要引用的文件，不做任何"工作区同名/内容比较"）。
 * 直接以原名写入工作区，同名即覆盖为拖入的内容——引用路径永远是 <原名>，确定无疑。
 */
async function writeUnique(dir, name, buf) {
  // writeFile 默认 flag "w"：直接覆盖写入（同名旧文件被拖入内容替换，符合"以拖入为准"）。
  const candidate = join(dir, name);
  await writeFile(candidate, buf);
  return candidate;
}

/** 当前 cwd 下相对路径（用 "/" 分隔）。 */
function toRel(cwd, abs) {
  return abs.slice(cwd.length).replace(/\\/g, "/").replace(/^\//, "");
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
      // 拖入 = 以拖入的文件本身为准：直接以原名写入工作区（同名即覆盖为拖入内容），
      // 不做任何"工作区是否存在/内容比较"——引用路径永远是 <原名>，内容确定无疑（用户 2026-09-09 拍板的最简语义）。
      const written = await writeUnique(cwd, safe, buf);
      const relWritten = toRel(cwd, written);
      return send(200, {
        ok: true,
        name: basename(written),
        path: relWritten,
        absolute: written
      });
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
