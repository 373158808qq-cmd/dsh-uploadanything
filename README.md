# dsh-upload — drag & drop any file into the DSH web chat

**English** | [中文](./README.zh.md)

<p align="center">
  <a href="https://github.com/373158808qq-cmd/dsh-uploadanything"><img alt="GitHub stars" src="https://img.shields.io/github/stars/373158808qq-cmd/dsh-uploadanything?style=for-the-badge&logo=github&logoColor=white"></a>
  <a href="https://github.com/373158808qq-cmd/dsh-uploadanything/forks"><img alt="GitHub forks" src="https://img.shields.io/github/forks/373158808qq-cmd/dsh-uploadanything?style=for-the-badge&logo=github&logoColor=white"></a>
  <a href="https://github.com/373158808qq-cmd/dsh-uploadanything/issues"><img alt="GitHub issues" src="https://img.shields.io/github/issues/373158808qq-cmd/dsh-uploadanything?style=for-the-badge&logo=github"></a>
  <a href="https://github.com/373158808qq-cmd/dsh-uploadanything/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/github/license/373158808qq-cmd/dsh-uploadanything?style=for-the-badge&logo=github"></a>
  <br>
  <img alt="Node" src="https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="DSH" src="https://img.shields.io/badge/DeepSeek_Harness-plugin-8A2BE2?style=for-the-badge&logo=deepseek&logoColor=white">
  <img alt="drag & drop" src="https://img.shields.io/badge/drag_%26_drop-upload-4F8EF7?style=for-the-badge&logo=dropbox&logoColor=white">
</p>

<p align="center">
  <img src="docs/demo.gif" alt="dsh-upload in action — drag a file into the chat, the file is saved and an @mention is inserted" width="720">
</p>

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) web-surface plugin.
After installing it you can drop **any non-image file** (Excel, PDF, txt, zip…) directly into
the chat composer. The file is saved into the current session's workspace and an
`@filename` reference is inserted into the input — so the agent can read and process it.

> Dragging a file in is a "read this file" gesture: it **never creates a copy or
> overwrites an existing same-named file** (an existing file is referenced as-is).

---

## Features

- **Drop to upload**: non-image files dropped into the chat are saved to the session
  workspace via `POST /api/dsh-upload`.
- **Auto @ mention**: after upload, `@filename` is inserted at the caret (names with
  spaces use the quoted `@"name"` form so the reference isn't truncated).
- **No copy / no overwrite**: if a same-named file already exists in the workspace it is
  referenced directly instead of being re-uploaded/duplicated.
- **Friendly UX**: shows a "release to upload" hint while dragging, a success toast after
  upload, and suppresses the built-in image-overlay for non-image drags.
- **Pure-image drops** still go to the built-in image attachment system.
- Per-file cap 50MB (host cap 64MB), filename sanitization (no paths / illegal chars / overlong).

---

## Requirements

| Item | Requirement |
|---|---|
| DeepSeek Harness | browser surface (`dsh web`, i.e. `--profile web`) |
| Node.js | ≥ 22 |
| pnpm | ≥ 9 (`dsh plugin` installs via pnpm) |

---

## Install

### Method 1 (recommended): `dsh plugin add`

DSH's plugin command forwards to pnpm and **auto-registers the package into the
profile bundle layer whenever it declares `dsh.bundle`** — which this package does.

```bash
# Run from the directory containing this package or its .tgz; <profile> = web for the GUI.
dsh plugin --profile web add ./dsh-upload
# or a packed tarball:
dsh plugin --profile web add ./dsh-upload-0.1.0.tgz
# or an absolute path:
dsh plugin --profile web add /abs/path/to/dsh-upload
```

> Relative specs (`./`, `../`) resolve against the directory you run `dsh` from;
> absolute specs pass through verbatim to pnpm. You can also install straight
> from this repository:
> ```bash
> dsh plugin --profile web add git+https://github.com/373158808qq-cmd/dsh-uploadanything.git
> ```

After a successful install, `dsh plugin` writes `dsh-upload` into the profile's
`dsh.profile.bundles`. Verify:

```bash
cat ~/.dsh/profiles/web/package.json
# "dsh": { "profile": { "bundles": [ ..., "dsh-upload" ] } }
```

### Method 2: manual install

1. Copy the `dsh-upload` directory into the profile's dependency directory:
   `cp -r dsh-upload ~/.dsh/profiles/web/node_modules/`
2. Add it to the profile's `dsh.profile.bundles` in `package.json`.
3. Restart DSH.

### Restart to activate (both methods)

Stop the running `dsh web`, then start it again:

```bash
dsh web        # or: dsh --profile web web
```

Refresh the browser page (Ctrl+Shift+R to hard-refresh) to pick up the client bundle.

---

## Usage

1. Open the DSH browser surface and enter a session.
2. Drag a file (e.g. `data.xlsx`) into the chat composer.
3. An `@data.xlsx` appears in the input; add your instruction, e.g. `@data.xlsx 按页汇总第一列`.
4. Send — the agent reads and processes the referenced file.

---

## Behavior

| Scenario | Behavior |
|---|---|
| New file (no same name in workspace) | uploaded, `@name` inserted, "已上传…到工作区" toast |
| Existing same-named file | no copy / no overwrite; referenced as-is, "已引用…" toast |
| Image drop | handled by the built-in image attachment system |
| Filename with spaces | quoted `@"file name.xlsx"` |
| Over 50MB | "超过 50MB，未上传" toast |
| Multiple files | uploaded one by one, each with an @ mention |

---

## Uninstall

```bash
dsh plugin --profile web remove dsh-upload
dsh web
```

---

## Customizing

- **Host** (upload endpoint / validation / storage): edit `lib/index.js`, restart DSH.
- **Client** (drop / hints / insertion): edit `lib/client.js`, hard-refresh the page
  (client bundles are read per request, no restart needed).

---

## Security notes

- The endpoint binds to loopback only and writes into the addressed session's own workspace.
- Filenames are sanitized server-side; client-provided paths are never trusted.
- Built for self-hosted/local deployments — add auth and rate limiting if exposed publicly.

## License

MIT
