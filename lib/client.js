/**
 * dsh-upload — client half (hand-written bundle, no build step).
 *
 * Intercepts document-level drops containing non-image files, uploads each via
 * POST /api/dsh-upload, then inserts an "@filename " mention into the composer
 * textarea so the path reaches the agent as a plain @-reference.
 *
 * Pure-image drops are left to the built-in attachment UI.
 */
window.__ModuleLoader__.load({
  id: "dsh-upload",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const CLIENT_MAX_BYTES = 50 * 1024 * 1024; // keep under the host 64 MiB cap

    const inject = ["sessions"];

    function apply(ctx) {
      ctx.effect(
        () => {
          const onDragEnter = (event) => {
            const dt = event.dataTransfer;
            if (dt === null || !dragHasNonImage(dt)) return;
            // 非图片拖拽：阻止内置“图片”遮罩弹出，改用我们自己的提示。
            event.stopImmediatePropagation();
            ensureHint();
          };
          const onDragOver = (event) => {
            const dt = event.dataTransfer;
            if (dt === null || !dragHasNonImage(dt)) return;
            // 允许 drop 并显示可放置光标，同时阻止内置系统的 dragover 逻辑。
            event.preventDefault();
            try {
              dt.dropEffect = "copy";
            } catch {
              /* ignore */
            }
            event.stopImmediatePropagation();
            ensureHint();
          };
          const onDragLeave = (event) => {
            // 拖出窗口（relatedTarget 为空）才隐藏提示。
            if (event.relatedTarget === null || event.relatedTarget === undefined) hideHint();
          };
          const onDrop = async (event) => {
            hideHint();
            const dataTransfer = event.dataTransfer;
            if (dataTransfer === null) return;
            const files = Array.from(dataTransfer.files || []);
            if (files.length === 0) return;
            const images = files.filter((f) => f.type.startsWith("image/"));
            const nonImages = files.filter((f) => !f.type.startsWith("image/"));
            if (nonImages.length === 0) return; // built-in attachment UI owns pure-image drops

            // Own any drop that contains at least one non-image file.
            event.preventDefault();
            event.stopPropagation();

            let sessionId;
            try {
              sessionId = resolveSessionId(ctx);
            } catch (error) {
              console.error("[dsh-upload] cannot resolve session:", error);
              return;
            }
            if (typeof sessionId !== "string") {
              console.error("[dsh-upload] no session id");
              return;
            }

            for (const file of nonImages) {
              try {
                if (file.size > CLIENT_MAX_BYTES) {
                  console.error(`[dsh-upload] ${file.name} too large (${file.size} bytes)`);
                  toast(`「${file.name}」超过 50MB，未上传`);
                  continue;
                }
                const bytes = new Uint8Array(await file.arrayBuffer());
                const data = toBase64(bytes);
                const resp = await fetch("/api/dsh-upload", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ sessionId, filename: file.name, data })
                });
                const json = await resp.json().catch(() => ({ ok: false, error: { message: "bad response" } }));
                if (json.ok === true && typeof json.name === "string") {
                  insertMention(json.name);
                  if (json.existing === true) {
                    toast(`已引用工作区已有的「${json.name}」`);
                  } else {
                    toast(`已上传「${json.name}」到工作区`);
                  }
                } else {
                  console.error("[dsh-upload] upload failed:", json);
                  toast(`上传失败：${(json.error && json.error.message) || "未知错误"}`);
                }
              } catch (error) {
                console.error(`[dsh-upload] ${file.name}:`, error);
                toast(`上传「${file.name}」失败`);
              }
            }
          };

          document.addEventListener("dragenter", onDragEnter, true);
          document.addEventListener("dragover", onDragOver, true);
          document.addEventListener("dragleave", onDragLeave, true);
          document.addEventListener("drop", onDrop, true);
          return () => {
            document.removeEventListener("dragenter", onDragEnter, true);
            document.removeEventListener("dragover", onDragOver, true);
            document.removeEventListener("dragleave", onDragLeave, true);
            document.removeEventListener("drop", onDrop, true);
          };
        },
        "dsh-upload: drop handler"
      );
    }

    /** Whether a drag carries at least one non-image file. */
    function dragHasNonImage(dataTransfer) {
      const items = dataTransfer.items;
      if (items !== void 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item !== null && item.kind === "file" && !(item.type || "").startsWith("image/")) return true;
        }
      }
      const files = dataTransfer.files;
      if (files !== void 0) {
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (f !== null && typeof f.type === "string" && !f.type.startsWith("image/")) return true;
        }
      }
      return false;
    }

    /** Small fixed-position drag hint shown while dragging non-image files. */
    function ensureHint() {
      let el = document.querySelector("[data-dsh-upload-hint]");
      if (el === null) {
        el = document.createElement("div");
        el.setAttribute("data-dsh-upload-hint", "1");
        el.style.cssText =
          "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2000;" +
          "background:rgba(22,24,30,.94);color:#e8eaee;padding:16px 24px;border-radius:12px;" +
          "font:14px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.45);" +
          "text-align:center;pointer-events:none;border:1px solid rgba(120,170,255,.35);";
        el.textContent = "松开即可上传到工作区";
        document.body.appendChild(el);
      }
      el.style.display = "block";
    }

    function hideHint() {
      const el = document.querySelector("[data-dsh-upload-hint]");
      if (el !== null) el.remove();
    }

    /** Transient bottom-right success/error toast. */
    function toast(msg) {
      const el = document.createElement("div");
      el.setAttribute("data-dsh-upload-toast", "1");
      el.style.cssText =
        "position:fixed;right:20px;bottom:20px;z-index:2001;max-width:360px;" +
        "background:rgba(30,33,40,.96);color:#e6f5e6;padding:10px 16px;border-radius:10px;" +
        "font:13px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;" +
        "box-shadow:0 8px 26px rgba(0,0,0,.4);border:1px solid rgba(110,200,130,.4);";
      el.textContent = msg;
      document.body.appendChild(el);
      setTimeout(() => {
        if (el.parentNode !== null) el.parentNode.removeChild(el);
      }, 4000);
    }

    /**
     * Resolve the current session id from the client sessions service.
     * The plugin apply() ctx is the ROOT context (scopeOf() is undefined there),
     * so read the runtime's own selection/list snapshot instead.
     */
    function resolveSessionId(ctx) {
      const sessions = ctx.get("sessions");
      if (sessions === void 0 || sessions === null) return void 0;
      const list = sessions.list;
      if (list !== void 0 && typeof list.getSnapshot === "function") {
        const current = list.getSnapshot().current;
        if (typeof current === "string" && current.length > 0) return current;
      }
      const selection = sessions.selection;
      if (selection !== void 0 && typeof selection.getSnapshot === "function") {
        const snapshot = selection.getSnapshot();
        if (snapshot !== null && typeof snapshot === "object" && typeof snapshot.sessionId === "string") {
          return snapshot.sessionId;
        }
      }
      return void 0;
    }

    /** Insert "@name " at the caret of the composer textarea (React-safe). */
    function insertMention(name) {
      const textarea =
        document.querySelector("[data-composer-card] textarea") ??
        document.querySelector("[data-input-scroll] textarea");
      if (textarea === null || textarea === undefined) {
        console.warn("[dsh-upload] composer textarea not found");
        return;
      }
      const value = typeof textarea.value === "string" ? textarea.value : "";
      const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : value.length;
      const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : start;
      // 带空格的文件名用引号形式 @"name"（与内置 @file 语法一致），避免引用被截断
      const mention = /\s/u.test(name) ? `@"${name}" ` : `@${name} `;
      const next = value.slice(0, start) + mention + value.slice(end);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
      if (typeof setter === "function") {
        setter.call(textarea, next);
      } else {
        textarea.value = next;
      }
      const caret = start + mention.length;
      try {
        textarea.setSelectionRange(caret, caret);
      } catch {
        /* older engines */
      }
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      textarea.focus();
    }

    /** Base64-encode a byte array in chunks (btoa-safe for large inputs). */
    function toBase64(bytes) {
      const CHUNK = 0x8000;
      let bin = "";
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      return btoa(bin);
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
