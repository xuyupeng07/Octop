> 当前实现（2026-11-26 起）：专家技能不再复制进 viewer 工作区。
> owner 的 `<workspace>/skills/` 是唯一权威技能源，通过 harness `skills_dir`
> 只读挂载给 owner 和所有 viewer；`shared/` 方法文档仍按 include 复制。
> `.octop/skills` 是根 `skills/` 的兼容别名（相对 symlink），用于 harness 的
> canonical 技能发现。下面的“复制 skills”描述仅适用于旧版本。

# 共享专家的用户隔离工作区

状态：已实现（本地 / scoped 本地后端）；远程与容器后端复用同一路径推导，仍需按部署方式验证。

## 1. 问题

共享专家（`agents.is_shared = 1`）此前是“同一个 agent、同一个 `workspace_dir`”直接暴露给所有用户。
同事打开专家时，模型读到的是创建者工作区里的 `USER.md`、`pinyu/企业档案.md`、`output/`、`.octop/memory.sqlite`、`.octop/sessions/`，于是出现“为什么杨振天知道杭州环际云”的问题。

这不是模型记忆，而是工作区文件与 memory/session 存储没有按用户隔离。

## 2. 语义

- 专家仍然只有 **一条** `agents` 记录；不为每个用户复制专家。
- 创建者（owner）继续使用原来的主工作区。
- 其他用户（viewer）第一次使用时，自动获得一个**私有工作区**：
  - 只包含“专家定义”文件；
  - 不包含创建者的任何用户数据；
  - 不同 viewer 之间、viewer 与 owner 之间完全隔离。
- 每个 viewer 有独立的 harness runtime，因此：
  - 文件读写按 viewer 隔离；
  - `USER.md` / `MEMORY.md` 按 viewer 隔离；
  - `memory.sqlite` / `sessions/*.jsonl` / `checkpoints.sqlite` 按 viewer 隔离；
  - 工具、MCP、connector 使用 viewer 自己的凭据。

## 3. 工作区布局

```
~/.octop/agents/
  main/                         # owner 主工作区（不变）
  .users/
    main/
      2/                        # user_id=2 的私有工作区
        SOUL.md
        AGENTS.md
        shared/                 # 只读副本
        .octop/
          memory.sqlite         # user 2 自己的记忆
          sessions/             # user 2 自己的会话日志
          checkpoints.sqlite    # user 2 自己的 LangGraph checkpoint
```

路径规则：

- 宿主路径：`<owner_workspace_parent>/.users/<agent_id>/<user_id>/`
- scoped `root_dir` 后端：agent-facing 路径为
  `/.octop/workspaces/.users/<agent_id>/<user_id>`，宿主路径由
  `resolve_workspace_host_path()` 映射。
- viewer 工作区是 owner 工作区的**兄弟目录**，不是子目录，避免 `..` 直接走进 owner 工作区。

harness 运行时 key：`<agent_id>__u<user_id>`，只用于 `HarnessAgentManager` 注册表；
HTTP/DB/线程仍然只使用公开的 `agent_id`。

## 4. 共享底稿：只共享专家定义

默认 include（安全白名单）：

```
SOUL.md
AGENTS.md
README.md
BOOTSTRAP.md
PROACTIVE.md
manifest.json
shared/**
subagents/**
.octop/agents/**
.octop/manifest.json
```

默认 exclude（永不共享）：

```
USER.md
MEMORY.md
**/USER.md
**/MEMORY.md
skills/**
.octop/skills/**
output/**
inbound/**
outbound/**
sessions/**
logs/**
tmp/**
.octop/sessions/**
.octop/memory.sqlite*
.octop/checkpoints.sqlite*
.octop/auth/**
.octop/.bootstrapped
.octop/env
```

说明：

- `MEMORY.md` 属于“强记忆”，按用户隔离；不作为专家定义共享。
- `USER.md` 是使用者画像，按用户隔离。
- 企业档案、客户档案、评分/方案成品、附件、会话、记忆、checkpoint 一律不共享。
- 专家技能**不复制**：owner 工作区根目录 `skills/` 是唯一权威源；viewer runtime 通过
  `skills_dir` 只读加载 owner 的 `skills/`，viewer 工作区没有 `skills/`/`.octop/skills/`。
- 全局技能包（`skill_packages`）也是只读挂载，不复制到 viewer 工作区。
- `.octop/avatar.*` 是专家资料（头像），不进入 viewer 工作区；avatar API 对共享用户
  直接读取 owner 工作区，所有共享者看到同一张头像。
- 技能文件对 viewer 是只读挂载；如果技能里写了具体客户/公司案例，平台不会自动改写。
  共享前请把示例改成通用占位（`客户公司`）；`shared_workspace.exclude` 不作用于技能根，
  因为技能根本不进入复制流程。

### 共享目录 `shared/`

专家自己的方法文档、模板、公开资料统一放在工作区根目录的 `shared/`：

```text
~/.octop/agents/<agent_id>/shared/
  README.md
  pinyu/           # 方法母版、口径、模板、讲义边界
  teachers/        # 其他老师的公开资料
```

`shared/**` 默认进入共享白名单，不需要每次改 include。viewer 工作区得到
`shared/` 的 0444 只读副本；owner 修改后，viewer 下一次对话自动同步并重启 runtime。

约定：

- `shared/` 只放可公开的专家资料；不要放 `USER.md`、`MEMORY.md`、企业档案、
  `output/`、附件或客户数据。
- 企业活档案仍放在 `pinyu/企业档案.md`（`shared/` 外），每个用户私有。
- 旧专家仍可用 `shared_workspace.include` 追加自定义目录；新专家优先用 `shared/`。

### 专家技能：唯一权威源

专家自己的技能只维护在 **owner 工作区根目录**：

```text
~/.octop/agents/main/skills/
  pinyu-strategy/SKILL.md
  pinyu-talent/SKILL.md
  ...
```

- 这是唯一权威源；不再复制到 `.octop/skills` 或 viewer 工作区。
- viewer runtime 的 `skills_dir` 直接指向这个目录（只读），并追加全局 skill package 目录。
- viewer 工作区没有 `skills/` 或 `.octop/skills/`。
- `GET /agents/{id}/skills` 对共享 viewer 返回空列表；`GET /skills/{name}` / export /
  enable / disable 对 viewer 返回 403。Dashboard 不展示技能管理入口。
- owner 修改技能后，viewer 下一次对话检测技能指纹并重建 runtime；不复制、不占第二份磁盘。
- 全局技能包由管理员维护，`shared=1`、`copy_policy=deny`、`allow_download=false`；
  专家通过 `skill_package_ids` 绑定它。

技能文件对 viewer 的模型仍然是可读的（skill 必须进入上下文才能执行）。如果技能里
有真正的秘密，不要放在 skill 文本里；应放服务端 connector/secret 或服务端工具。

### viewer 的工作区视图

viewer 打开右侧工作区时，看到的是自己的私有文件，不是 owner 的完整工作区：

| 可见 | 隐藏 |
|---|---|
| `USER.md`、`MEMORY.md` | `SOUL.md`、`AGENTS.md`、`BOOTSTRAP.md`、`PROACTIVE.md`、`README.md`、`manifest.json` |
| `output/**`、`inbound/**`、`outbound/**` | `shared/**`、`teachers/**`、`skills/**`、`subagents/**`、`.octop/**` |
| `generated/**`、`temp/**`、用户自建文件 | `pinyu/` 下的方法文档、模板、README |
| `pinyu/企业档案.md` | — |

- 隐藏路径对 viewer 返回 404（不是 403），避免泄露存在性；
- viewer 可以写自己的私有路径，但不能写隐藏的定义路径；
- owner/admin 仍可看到全部；
- 工作区 API 路径（tree/file/download）统一使用该策略；
- 技能不在工作区，由 `skills_dir` 只读加载。

### 账号级 USER.md 与记忆

`USER.md` 不再按专家各存一份，而是**账号级**：

```text
~/.octop/users/<user_id>/USER.md
```

- 同一用户使用多个共享专家时，读同一份画像；
- 每个专家工作区的 `USER.md` 是投影副本；
- agent 在本轮写入工作区后，平台在轮末捕获回账号文件；
- 下一个专家/下一轮自动投影；
- `MEMORY.md` 仍按专家隔离，是"本专家的强记忆"；
- `USER.md`/`MEMORY.md` 由 agent 主动维护，用户不需要手填；
- harness 在下一轮读取新文件并刷新线程的 `memory_contents` 快照；
- `/memory/user`、`/memory/strong` 对 viewer 开放，只能读写自己的 scope。

### 扩展方法文档（旧方式）

如果暂时不迁移到 `shared/`，仍可显式 include：

```http
PUT /api/agents/main/shared-workspace
Content-Type: application/json

{
  "include": ["pinyu/**"],
  "exclude": ["pinyu/企业档案.md", "pinyu/README.md"]
}
```

只读接口：

```http
GET /api/agents/main/shared-workspace
GET /api/agents/main/shared-workspace/preview
```

`preview` 返回当前策略下会被复制进 viewer 工作区的文件列表（路径 + 大小），
用于共享前核对，避免把实例文件带出去。

权限：仅 agent owner（或 admin）可读写。写入后，已启动的 viewer runtime 会在下一次使用时重建并按新策略同步。

### 同步规则

每次 viewer runtime 启动/重建时：

1. 递归列出 owner 工作区；
2. 按 include/exclude 选出定义文件；
3. 与 `.octop/shared-base.json` 里的状态比较：
   - 源文件未变且目标未改：跳过；
   - 源文件变了且目标仍是上次种子版本：覆盖（owner 更新可下发）；
   - 目标大小与种子状态不一致：视为 viewer 自己改过，永不覆盖；
4. 删除已经从 include 中移除、且 viewer 没改过的旧定义文件。

这样 owner 更新 `SOUL.md`/`shared/**` 可以下发，而 viewer 的本地点改不会被回滚。
技能不复制，只通过 `skills_dir` 读取 owner 的权威 `skills/`。

## 4.1 专家定义是只读的

viewer 工作区里的定义文件（`SOUL.md`、`AGENTS.md`、`shared/**`、可选 `pinyu/**` 等）
会以 **0444 只读** 形式落盘。专家技能不在 viewer 工作区，而是通过 `skills_dir`
直接读取 owner 的 `skills/`。效果：

- 定义文件不能通过 workspace 文件 API 修改；viewer 只能写自己的私有文件；
- agent 的 `write_file` / `edit_file` 写这些文件会失败；
- 只能往 `USER.md`、`MEMORY.md`、`output/`、`inbound/`、`pinyu/企业档案.md`
  等私有文件写；
- 工具、MCP、skill 启用状态保存在 agent 配置里，只有 owner 能改。

注意：这是“只读副本”而不是 overlay/symlink。owner 更新定义后，副本会在下一次
viewer 启动/同步时被替换；viewer 无法改坏它。

## 4.2 更新专家时会发生什么

- **第一次**某用户使用共享专家：创建一次 `<owner_parent>/.users/<agent_id>/<user_id>/`，
  之后一直复用这个目录，不会每次更新都新建工作区。
- owner 修改 `SOUL.md` / `AGENTS.md` / `shared/**` / `pinyu/**` 等定义文件后：
  1. viewer 下一次发消息时，`ensure_viewer_runtime` 计算共享定义指纹；
  2. 指纹变化 → 对已有 viewer 工作区做**增量同步**（只动定义文件）；
  3. 卸载并重建 viewer runtime，让 harness 重新读取提示词和技能；
  4. viewer 的 `USER.md`、企业档案、`output/`、记忆、会话、checkpoint 完全不动。
- owner 修改专家 `skills/` 时：
  1. 技能指纹变化；
  2. **不复制**任何技能文件；
  3. 卸载并重建 viewer runtime，让 harness 直接重新读取 owner 的 `skills/`。
- 如果 owner 修改的是**用户数据**路径（例如 `USER.md`、`pinyu/企业档案.md`），
  它不在共享定义里，指纹不变，不会同步到任何 viewer。
- 如果 owner 修改了 `shared_workspace` include/exclude（API），已启动的 viewer runtime
  会立即卸载；下一次使用时按新策略同步。

因此“更新专家”不会为每个用户重建工作区，只会更新共享定义并重启运行时。

## 5. 运行时隔离

`AgentManager` 新增：

- `viewer_scope_for_agent(agent_id, viewer_user_id)` — 解析 viewer 工作区；
- `ensure_workspace_access(agent_id, viewer_user_id)` — 首次访问时创建/同步工作区；
- `ensure_viewer_runtime(agent_id, viewer_user_id)` — 懒启动 viewer 的 harness runtime；
- `stream/call/resume_hitl/cancel/get_thread_model` 按 thread 的 `user_id` 路由到对应 runtime；
- `workspace_for_agent(agent_id, viewer_user_id)`、`get_agent(agent_id, viewer_user_id)`；
- `stop/delete/unshare/reload` 清理 viewer runtime；`delete` 同时清理 `.users/<agent_id>/` 目录。

请求路径：

- Dashboard 聊天：`request.user` = 当前用户 id → viewer runtime。
- 文件 API / 上传：`require_running_workspace` / `require_agent_workspace` 传入当前用户 id → viewer 工作区。
- 聊天历史 / artifact / session fallback：`resolve_agent_workspace_dir(..., viewer_user_id)`。
- IM gateway：`processor` / `stream_project` 传入频道用户 id。
- HITL resume：从 thread 记录的用户 id 恢复 viewer runtime。

## 6. 记忆与存储隔离

- SQLite memory：`{viewer_workspace}/.octop/memory.sqlite`。
- memory namespace：`agent_<runtime_key>`（例如 `agent_main__u2`）。
  这一点对 PostgreSQL 控制面尤其重要：同一个 DSN 下，仅靠 workspace 路径无法隔离，namespace 必须不同。
- 会话 JSONL：`{viewer_workspace}/.octop/sessions/`。
- LangGraph checkpoint：`{viewer_workspace}/.octop/checkpoints.sqlite`。
- 线程行/消息仍按 `threads.user_id` 隔离，沿用既有线程权限。

## 7. 文件工具安全边界

在 owner 和 viewer 的 Harness 配置里都追加了 `FilesystemPermission`：

1. allow：当前 runtime 自己的工作区；
2. deny：`~/.octop/agents/**`、`~/.octop/agents/.users/**`、`~/.octop/users/**`、
   `octop.db*`、`config.json`、`security/**`、`backups/**`、`published_experts/**`。

`FilesystemGuardMiddleware` 是 first-match，所以先 allow 自己的工作区，再 deny 其他 agent 的工作区。
这保证 `read_file` / `write_file` / `edit_file` / `ls` / `glob` / `grep` 这类文件工具
不能读取 owner 或其他 viewer 的工作区。

**限制**：`local_shell` 的 shell 工具仍直接运行在宿主上，绝对路径 shell 命令不受
`FilesystemGuard` 约束。需要 OS 级隔离时，请给共享专家配置 docker / 受限 `root_dir` 后端；
产品层后续可把 viewer scope 默认绑定到 per-user sandbox。

## 8. 迁移与兼容

- 不需要数据库迁移；没有新增表/列。
- 已共享的专家：现有 viewer 在下一次打开聊天/文件时自动创建私有工作区。
- 旧共享工作区（owner 主工作区）保留不动，作为只读归档/主人数据。
- 旧线程：控制面 `threads/thread_messages` 仍在；旧 viewer 线程的 LangGraph checkpoint
  在 owner 工作区里，不会自动搬进新 viewer 工作区。新对话完全隔离；旧对话的模型上下文可能从头开始。
- 取消共享：viewer runtime 立即卸载；工作区保留（便于再次共享时恢复 viewer 自己的改动）；
  删除专家时统一删除 `.users/<agent_id>/`。
- `kind=managed`（ACP runner）的专家不接受共享：其工作区由 runner 项目目录拥有，
  现阶段无法按用户隔离，`set_shared` 返回 `RESOURCE_NOT_ALLOWED`，避免静默回落到 owner 工作区。

## 9. 运维注意事项

- 首次创建 viewer 工作区会把定义文件复制/克隆到私有目录。macOS APFS 使用 `clonefile`
  （COW，速度快、几乎不占额外空间）；Linux/其他文件系统回退为普通复制。
  大体量案例库（例如 `pinyu-case-finder` 169MB）会按 viewer 数量占用空间，部署时需预留。
- 不要手工删除 `.octop/shared-base.json`；它用于判断 viewer 是否改过种子文件。
- 修改共享范围后调用 `PUT /shared-workspace`，下一次使用自动同步；已启动 runtime 会重建。
- viewer 的私有工作区在 `~/.octop/agents/.users/` 下，备份/清理脚本需要显式包含或排除该目录。

## 10. 测试

```bash
uv run pytest tests/unit/agents/test_workspace_scopes.py -q
uv run pytest tests/integration/test_agents_shared.py -q
uv run mypy src/octop/infra/agents/manager.py src/octop/infra/agents/workspace/scopes.py
```

覆盖：

- 路径推导（宿主 / scoped）；
- 默认白名单与私有路径；
- 只复制定义文件；
- viewer 改动不被 owner 更新覆盖；
- stale 定义文件清理；
- 共享用户 API 隔离（owner inbound 不可见、viewer 写入不落 owner）；
- viewer 聊天使用私有 runtime 与私有 workspace。

## 11. 后续可做

- Dashboard “共享设置”抽屉：文件树预览 + include/exclude 勾选。
- 用户删除时清理其所有 viewer 工作区。
- Team host / subagent / cron 的 viewer scope 贯通。
- 共享专家默认运行在 per-user docker sandbox，补齐 shell 级隔离。
- 远程后端（S3/COS/Postgres workspace）的路径与同步实测。
