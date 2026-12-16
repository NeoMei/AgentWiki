# Page Capture API (`POST /api/pages/capture`)

Lightweight capture endpoint designed for mobile shortcuts (Android **HTTP Shortcuts**, iOS Shortcuts) and external webhooks. It creates a Markdown Page in a target AgentWiki Space without requiring the caller to query `expectedTreeRevision` or manually write a title.

## Authentication & Authorization

- Endpoint: `POST /api/pages/capture`
- Auth: `Authorization: Bearer agk_<your-agent-key>` or `x-api-key: agk_<your-agent-key>` (human Bearer JWT is also supported).
- Permission gate: same as `POST /api/pages` — requires live Space membership (`owner` or `editor`) and `pages:write` scope.
- Review policy:
  - Agent requests go through `ReviewService.propose` (`create_page`).
  - When the target Space uses **no-review (直发)** mode, the Page publishes immediately and advances the Space's Obsidian Sync revision.
  - When the target Space uses **always-review** mode, a pending ChangeSet is created for human approval.

## Request Body

```json
{
  "spaceId": "your-space-id",
  "content": "好的，我帮你总结了这个视频的核心内容：\n\n### ESP32 低功耗实战\n\n1. ...",
  "title": "可选，不传则按纯规则自动提取",
  "folderId": null,
  "source": "wechat-channels-yuanbao",
  "sourceUrl": "https://...",
  "tags": ["视频号", "元宝"]
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `spaceId` | Yes | Target AgentWiki Space ID |
| `content` | Yes | Non-blank Markdown/plain text (<= 10 MiB UTF-8) |
| `title` | No | Explicit title (max 200 chars). Blank/omitted triggers rule-based extraction |
| `folderId` | No | Target folder ID inside the Space; omit or `null` for Space root |
| `source` | No | Capture source identifier written into YAML frontmatter |
| `sourceUrl` | No | Optional source link written into YAML frontmatter (`source_url`) |
| `tags` | No | Up to 20 tags (max 50 chars each); leading `#` is stripped and duplicates removed |

## Pure-Rule Title Extraction & Formatting

1. If `title` is non-blank, it is sanitized and used directly.
2. Otherwise, if `content` already begins with YAML frontmatter containing `title:`, that value is used.
3. Otherwise, the extractor scans lines while skipping empty lines, horizontal rules, code blocks, pure URL lines, and generic AI assistant lead-in lines (e.g. `好的，我帮你总结了这个视频的内容：`, `核心观点总结：`), strips Markdown syntax / leading emojis / label prefixes (`主题：`, `【视频总结】`), and takes the first sentence (up to 60 code points).
4. If no meaningful line is found, it falls back to `视频号笔记 YYYY-MM-DD HH-mm` (for WeChat/video/Yuanbao sources) or `快速笔记 YYYY-MM-DD HH-mm`.
5. If a sibling Page in the same folder already uses that title (case-insensitive), it automatically disambiguates with ` (2)`, ` (3)`, etc.
6. If `content` does not already start with YAML frontmatter, Obsidian-compatible frontmatter (`captured_at`, optional `source`, `source_url`, `tags`) is prepended.
7. Concurrent `CONTENT_TREE_CONFLICT` / `PAGE_TITLE_CONFLICT` errors are automatically retried up to 3 times.

## Response

Returns the standard ChangeSet (for Agent credentials) or Page (for human credentials) object with an additional top-level `capturedTitle` field:

```json
{
  "id": "cs_...",
  "status": "published",
  "autoPublished": true,
  "capturedTitle": "ESP32 低功耗实战"
}
```

## Quick Test (`curl`)

```bash
curl -X POST https://agentwiki.quukk.com/api/pages/capture \
  -H "Authorization: Bearer agk_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "spaceId": "YOUR_SPACE_ID",
    "source": "wechat-channels-yuanbao",
    "tags": ["视频号", "元宝"],
    "content": "好的，我帮你总结了这个视频的内容：\n\n### ESP32 低功耗实战\n\n深度睡眠前关闭外设供电。"
  }'
```

---

## Android Setup: HTTP Shortcuts（复制元宝回复 → 一键存进 Obsidian）

1. 在手机安装开源免费的 **HTTP Shortcuts**（Google Play / F-Droid / GitHub Release）。
2. 在 AgentWiki 中：
   - 新建一个专用 Space（例如 **`视频号笔记`**），审核模式设为 **直发（no-review）**；
   - 新建一个专用 Agent 凭据（`agk_...`），仅授予该 Space 的 `pages:write` 权限。
3. 在 Mac Obsidian 的 **AgentWiki Sync** 插件里新增映射：
   - 将 **`视频号笔记`** Space 映射到 Vault 下新建的空目录（例如 `视频号笔记`）。
4. 在手机 **HTTP Shortcuts** 中新建一个变量：
   - 进入右上角 **Variables（变量）** → 新建类型为 **Constant（常量）** 的变量，命名为 `payload`（默认值留空）。
5. 新建一个 Shortcut，命名为 **`存到视频号笔记`**：
   - **Method**：`POST`
   - **URL**：`https://agentwiki.quukk.com/api/pages/capture`
   - **Headers**：
     - `Authorization`: `Bearer agk_你的凭据`
     - `Content-Type`: `application/json`
   - **Request Body**：选择 `Custom Text`，内容填入变量占位符 `{payload}`（点击输入框旁的 `{}` 按钮插入 `payload` 变量）。
   - **Scripting → Run before execution**（从剪贴板安全构造 JSON，避免换行和引号破坏 JSON）：
     ```javascript
     const text = getClipboardContent();
     if (!text || !text.trim()) {
       showToast('剪贴板为空，请先复制元宝的分析结果');
       abort();
     }
     setVariable('payload', JSON.stringify({
       spaceId: '替换为你的视频号SpaceId',
       source: 'wechat-channels-yuanbao',
       tags: ['视频号', '元宝'],
       content: text,
     }));
     ```
   - **Scripting → Run on success**（弹出已保存的标题提示）：
     ```javascript
     try {
       const data = JSON.parse(response.body);
       showToast('已保存：' + (data.capturedTitle || '成功'));
     } catch (e) {
       showToast('已保存到 AgentWiki');
     }
     ```
   - **Response Handling**：选择 `Silent`（避免弹出整段 JSON，只看上面 Toast）。
6. 把这个 Shortcut 放到手机 **桌面快捷方式** 或 **下拉快捷设置磁贴（Quick Settings Tile）**。

### 日常使用流（2 秒完成）
1. 手机刷到微信视频号 → 转发给微信好友 **「元宝」**。
2. 长按元宝的分析回复 → **复制**。
3. 下拉状态栏（或切到桌面）点一下 **「存到视频号笔记」** → 看到 Toast `已保存：《xxx》`。
4. Mac 上 Obsidian 的 `AgentWiki Sync` 自动同步到独立目录 `视频号笔记/` 下。
