# AgentWiki v0.12.85

- 发布 Local Sync `0.13.8`，支持 `AGENTWIKI_HOME` 与 `OPENCODE_CONFIG_DIR` / `XDG_CONFIG_HOME` 解析，避免 SuperWagie 桌面端私有 OpenCode 运行时与系统 OpenCode 争抢 `USERPROFILE`/`HOME` 或 `~/.config/opencode/opencode.json`。
- OpenCode MCP 配置自动写入 `environment.AGENTWIKI_HOME`，私有配置目录同步安装 `agentwiki-local-sync` Skill，并修复 Windows 安装校验阶段漏传 `USERPROFILE` 的问题。
- 服务端兼容 `0.13.7` 及更早受支持版本，新接入默认指向 `0.13.8`。
