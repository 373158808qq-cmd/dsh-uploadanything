/**
 * dsh-upload — client half (hand-written bundle, no build step).
 *
 * Intercepts document-level drops containing non-image files, uploads each via
 * POST /api/dsh-upload, then appends an "@filename " reference into the
 * composer draft so the path reaches the agent as a plain @-reference.
 *
 * Pure-image drops are left to the built-in attachment UI.
 *
 * 【DSH 0.1.2 适配】composer 已从原生 textarea 升级为 Lexical 编辑器(结构化引用
 * chip)；0.1.1 的 "找 textarea + 改 value" DOM hack 在新版彻底失效(引用进不了
 * 输入框)。本版本改为正统通道：作为 `conversation.input.left` 的 slot occupant
 * 注册，通过 standard props 拿到 `useInput`(读当前 draft) + `inputActions`
 * (setDraft 追加引用)——与官方 slot 契约(registerOptions: id/order/label 可选)
 * 完全一致，不依赖任何内部 DOM 结构。
 */
window.__ModuleLoader__.load({
  id: "dsh-upload",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var react = require("react");

    const CLIENT_MAX_BYTES = 50 * 1024 * 1024; // keep under the host 64 MiB cap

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

    /** Base64-encode a byte array in chunks (btoa-safe for large inputs). */
    function toBase64(bytes) {
      const CHUNK = 0x8000;
      let bin = "";
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      return btoa(bin);
    }

    /**
     * Upload one file and return the workspace name (json.name), or null on failure.
     * @param file - the dropped browser File.
     * @param sessionId - the target session id.
     * @returns the stored file name, or null.
     */
    async function uploadOne(file, sessionId) {
      if (file.size > CLIENT_MAX_BYTES) {
        toast(`「${file.name}」超过 50MB，未上传`);
        return null;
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
        // 拖入 = 以拖入的文件为准（宿主端直接以原名写入工作区，同名即覆盖），引用路径永远确定。
        toast(`已上传「${json.name}」到工作区`);
        return json.name;
      }
      console.error("[dsh-upload] upload failed:", json);
      toast(`上传失败：${(json.error && json.error.message) || "未知错误"}`);
      return null;
    }

    /**
     * Append one "@name " reference to the composer draft via inputActions
     * (the standard props channel of DSH 0.1.2 composer). setDraft is a
     * whole-draft replace, so we read the live draft through useInput.
     * @param name - the workspace file name (quote-wrapped when it has spaces).
     * @param draftRef - a ref holding the latest composer draft text.
     * @param inputActions - the composer action face from slot standard props.
     */
    function appendMention(name, draftRef, inputActions) {
      if (inputActions === void 0 || inputActions === null || typeof inputActions.setDraft !== "function") {
        console.warn("[dsh-upload] inputActions.setDraft unavailable");
        return;
      }
      // 带空格的文件名用引号形式 @"name"（与内置 @file 语法一致），避免引用被截断
      const mention = /\s/u.test(name) ? `@"${name}" ` : `@${name} `;
      const current = typeof draftRef.current === "string" ? draftRef.current : "";
      inputActions.setDraft(current ? `${current}${mention}` : mention);
      draftRef.current = current + mention; // 本地同步,多文件连续 append 时读到最新
    }

    /**
     * The composer slot occupant. Renders nothing; on mount it binds the
     * document-level drop interceptors (same capture-phase semantics as the
     * old global plugin) and handles uploads + reference insertion.
     * @param props - slot standard props: useInput / inputActions / sessionId.
     */
    function DropHandler({ useInput, inputActions, sessionId }) {
      const draftText = useInput((state) => state?.draft ?? "");
      const draftRef = react.useRef(draftText);
      draftRef.current = draftText;

      react.useEffect(() => {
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

          const sid = typeof sessionId === "string" && sessionId.length > 0 ? sessionId : void 0;
          if (sid === void 0) {
            console.error("[dsh-upload] no session id");
            return;
          }

          for (const file of nonImages) {
            try {
              const name = await uploadOne(file, sid);
              if (name !== null) appendMention(name, draftRef, inputActions);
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
          hideHint();
        };
      }, [inputActions, sessionId]);

      return null; // 无 UI：本 occupant 只负责拖拽行为
    }

    function apply(ctx) {
      ctx.slots.inject("conversation.input.left", () =>
        ctx.slots.register(
          {
            name: "conversation.input.left",
            id: "dsh-upload",
            order: 95,
            label: "拖拽上传",
          },
          DropHandler
        )
      );
    }

    const inject = ["slots"];

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
