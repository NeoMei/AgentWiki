# 天枢 AgentWiki 品牌标志与视觉资产

产品中文名称为 **天枢**，英文名称为 **AgentWiki**（严格区分大小写），双语并列记作 **天枢 AgentWiki**。

## 几何结构（四向同心盘长结）

- **画布网格**：`256 × 256`，中心枢轴 `(128, 128)`，沿 45° 对角线呈四重旋转对称（$C_4$：上、右、下、左四极同构）。
- **等宽同心绶带**：线宽 `T = 28`，内方腔 `35 × 35`（内圆角 `r = 8.5`），外转角 `R = r + T = 36.5`，三处弯折圆心完全重合，保证全路径等宽。
- **7 单位穿插负空间**：中心十字通道与四处顺时针上下穿插断口（Over-Under Weave）统一采用 `7` 单位等宽净空，表达人与智能体在同一套结构化知识图谱中双向读写、彼此印证且边界清晰。

## 官方色板（统一天枢色系）

- **天枢主蓝（Tianshu Blue）**：`#155DFC`（`rgb(21 93 252)` / `oklch(54.6% 0.245 262.881)`，独立图形主色，与 quukk 主站天枢标志一致）
- **交互钴蓝（Cobalt Action）**：`#1B56E8`（界面主操作与焦点强调，深态 `#174CD6`）
- **星辉亮蓝（Polaris Sky）**：`#4F8BFF`（深色界面标志图形与高亮连接点）
- **深空墨蓝（Deep Slate Ink）**：`#182635`（字标主色、单色版与深色展示底板）
- **天青浅底（Frost Surface）**：`#EAF1FF`（徽章浅底） / `#F7F9FC`（页面浅底） / `#DBE3ED`（结构分割线）

## 矢量资产清单（零字体依赖 SVG）

- `agentwiki-symbol-color.svg`：天枢主蓝独立图形（`256 × 256`）
- `agentwiki-symbol-mono.svg`：深空墨蓝单色独立图形（`256 × 256`）
- `agentwiki-symbol-white.svg`：纯白反白独立图形（`256 × 256`）
- `agentwiki-logo-cn-color.svg`：`天枢 · AgentWiki` 中英文横版组合主标志（`1084 × 256`）
- `agentwiki-logo-cn-mono.svg`：`天枢 · AgentWiki` 中英文深墨单色组合标志
- `agentwiki-logo-cn-white.svg`：`天枢 · AgentWiki` 中英文深色界面反白组合标志
- `agentwiki-logo-color.svg`：`AgentWiki` 英文横版组合主标志（`857 × 256`）
- `agentwiki-logo-mono.svg`：`AgentWiki` 英文深墨单色组合标志
- `agentwiki-logo-white.svg`：`AgentWiki` 英文深色界面组合标志（星辉亮蓝图形 + 纯白字标）
- `agentwiki-logo-pure-white.svg`：`AgentWiki` 英文纯白反白组合标志
- `agentwiki-favicon.svg`：支持 `prefers-color-scheme: dark` 的纯矢量自适应标签页图标

## 位图图标资源（保留兼容）

- `agentwiki-{knot,favicon,touch}-v2.png`：尺寸分别为 `256`、`64`、`180` 像素，供 `src/components/BrandMark.tsx`、`index.html` 标签页与触屏图标统一引用。
- `v1` 与旧 `tianshu-*` 别名继续保留，供历史页面与回滚兼容使用。
