# dsh-upload — 在 DSH 聊天框拖拽上传任意文件

[English](./README.md) | **中文**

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
  <img src="docs/demo.gif" alt="dsh-upload 效果演示：把文件拖进聊天框，自动保存并插入 @引用" width="720">
</p>

`dsh-upload` 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的浏览器界面插件。安装了它，你就可以**把图片之外的任意文件（Excel、PDF、txt、zip…）直接拖进聊天输入框**，文件会被保存到当前会话的工作区，并在输入框自动插入 `@文件名` 引用——智能体据此就能读取、处理它。

> 拖入文件 = "请读这个文件"；**不会生成副本、不会覆盖已有同名文件**（已存在则直接引用）。

---

## 功能一览

- **拖放即上传**：把非图片文件拖进聊天框，自动 `POST /api/dsh-upload` 保存到会话工作区。
- **自动插入 @ 引用**：上传成功后，在输入框光标处插入 `@文件名`（文件名含空格时自动用 `@"名字"` 引号形式，避免引用被截断）。
- **不复制不覆盖**：若工作区已存在同名文件，则直接引用已有文件（不重复上传）。
- **友好的拖拽提示**：拖拽时显示"松开即可上传到工作区"，成功后右下角弹出"已上传…到工作区"提示；同时抑制内置的"拖图片"遮罩对非图片拖拽的误导。
- **纯图片拖放**仍走 DSH 内置图片附件系统，互不干扰。
- 单文件上限 50MB（宿主端 64MB），文件名自动防路径穿越、重名自动加序号。

---

## 环境要求

| 项 | 要求 |
|---|---|
| DeepSeek Harness | 浏览器界面（`dsh web`，即 `--profile web`） |
| Node.js | ≥ 22 |
| pnpm | ≥ 9（`dsh plugin` 通过 pnpm 安装依赖） |
| 平台 | macOS / Linux / Windows（均已按原生产链测试） |

---

## 安装

### 方式一（推荐）：用 `dsh plugin add` 一条命令

DSH 提供了插件安装命令，它用 pnpm 把包装进目标 profile，**只要包声明了 `dsh.bundle`，就会自动加入 profile 的 bundle 层**，重启后即生效。

```bash
# 在包含本插件（或其 .tgz 包）的目录里执行；
# <profile> 换成你的 profile 名，默认 web 即为浏览器界面
dsh plugin --profile web add ./dsh-upload
# 或直接使用打包好的压缩包：
dsh plugin --profile web add ./dsh-upload-0.1.0.tgz
# 也可以用绝对路径：
dsh plugin --profile web add /abs/path/to/dsh-upload
```

> 相对路径（`./`、`../`）会相对你执行 `dsh` 的目录解析；绝对路径原样传给 pnpm。
> 也可以直接从源码仓库安装：
> ```bash
> dsh plugin --profile web add git+https://github.com/373158808qq-cmd/dsh-uploadanything.git
> ```

安装成功后，`dsh plugin` 会把 `dsh-upload` 写入该 profile 的 `dsh.profile.bundles`（这是"激活"的关键）。可以确认一下：

```bash
# 查看 profile 的 package.json 里是否已加入 bundles
cat ~/.dsh/profiles/web/package.json
# 应能看到 "dsh": { "profile": { "bundles": [..., "dsh-upload"] } }
```

### 方式二：手动安装（无 pnpm 或想完全掌控）

1. 把整个 `dsh-upload` 目录复制到 profile 的依赖目录：
   ```bash
   # 以 web profile 为例
   cp -r dsh-upload ~/.dsh/profiles/web/node_modules/
   ```
2. 在 profile 的 bundle 声明里加入它（`package.json`）：
   ```json
   "dsh": { "profile": { "bundles": [ "...", "dsh-upload" ] } }
   ```
3. **重启 DSH 服务器**使其加载新插件。

### 重启使生效（两种方式都要做）

停止正在运行的 `dsh web`，重新启动：

```bash
dsh web        # 或: dsh --profile web web
```

> 浏览器界面刷新一下（建议 Ctrl+Shift+R 强制刷新），确保拿到最新的客户端插件。

---

## 使用

1. 刷新/打开 DSH 浏览器界面，进入任意会话。
2. 把一个文件（例如 `data.xlsx`）**拖进聊天输入框**。
3. 输入框会自动出现 `@data.xlsx`；可再补充指令，例如：
   ```
   @data.xlsx 帮我把第一列按页汇总
   ```
4. 发送后，智能体会读取该文件并按要求处理。

---

## 行为细节

| 场景 | 行为 |
|---|---|
| 拖入**新文件**（工作区无同名） | 上传到工作区，插入 `@文件名`，提示"已上传…到工作区" |
| 拖入**已有同名文件** | 不复制、不覆盖，直接引用已有文件，提示"已引用工作区已有的…" |
| 拖入**图片** | 交给 DSH 内置图片附件系统（本插件不处理） |
| 文件名含空格 | 自动用 `@"文件 名.xlsx"` 引号形式 |
| 超过 50MB | 提示"超过 50MB，未上传" |
| 多文件 | 逐个上传，各自插入 @ 引用 |

---

## 卸载

```bash
dsh plugin --profile web remove dsh-upload
dsh web    # 重启后插件即失效
```

> 或在 `~/.dsh/profiles/web/package.json` 的 `bundles` 里移除 `dsh-upload` 并删除依赖节点，再重启。

---

## 自定义

- 改**宿主端**（上传接口/校验/存储）：编辑 `lib/index.js`，重启 DSH 服务器。
- 改**客户端**（拖放/提示/插入）：编辑 `lib/client.js`，强刷浏览器页面即可（客户端 bundle 每次请求现读，无需重启）。

---

## 安全说明

- 上传接口仅监听本机（`127.0.0.1`），并按会话校验后写入**该会话自己的工作区**。
- 文件名经过清洗（去除路径、非法字符、超长截断），不信任客户端提供的路径。
- 该插件为本地/自托管部署设计；若分享到公共环境请自行评估鉴权与限流。

## License

MIT
