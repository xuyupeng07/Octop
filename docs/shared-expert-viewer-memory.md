# 共享专家的 viewer 记忆系统设计

状态：Phase 1、Phase 2、Phase 3 已实现；重点路径测试通过。

## 1. 目标

同一条共享专家记录（`agent_id`）下：

- owner 有完整记忆系统：概览、记忆树、原子、候选、情绪日记、整理记录、对话记录、强记忆、用户档案、设置、存储/备份/压缩、主动关心。
- 每个 viewer 也有**同等功能**，但数据、设置、备份、主动关心全部只属于自己的 scope。
- owner 不能查看 viewer 的记忆；viewer 不能查看 owner 或其他 viewer 的记忆。
- 共享专家 viewer 默认具备 memory 权限。
- 不复制专家记录，不复制技能；技能仍由 owner `skills/` 只读挂载。

## 2. 核心概念：Memory Scope

```
MemoryScope = (agent_id, user_id)
```

| 字段 | owner scope | viewer scope |
|---|---|---|
| agent_id | `main` | `main` |
| user_id | owner user id | viewer user id |
| runtime key | `main` | `main__u<viewer>` |
| workspace | `~/.octop/agents/main/` | `~/.octop/agents/.users/main/<viewer>/` |
| memory namespace | `agent_main` | `agent_main__u<viewer>` |
| memory sqlite | owner workspace `.octop/memory.sqlite` | viewer workspace `.octop/memory.sqlite` |
| settings | agent config / scope settings row | scope settings row |
| proactive config | proactive_care_config (owner) | scope settings row |
| backups | owner memory/checkpoint files | viewer memory/checkpoint files |

当前代码已经具备 1-6 行的数据隔离；缺少的是把 **API、设置、存储、主动关心** 都改成 scope-aware。

## 3. 数据模型

### 3.1 新增 scope 设置表

迁移 `00N_agent_scope_settings.sql` / `.pg.sql`：

```sql
CREATE TABLE agent_scope_settings (
  agent_id   TEXT NOT NULL,
  user_id    INTEGER NOT NULL,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (agent_id, user_id)
);
```

内容：

```json
{
  "memory": { ...MemorySettings 的覆盖字段... },
  "proactive_care": {
    "enabled": true,
    "active_hours_start": "09:00",
    "active_hours_end": "22:00",
    "min_interval_hours": 5,
    "max_interval_hours": 24
  }
}
```

规则：

- owner 不写 scope 行，继续读 `agents.config_json.memory` 和 `proactive_care_config`；
- viewer 第一次读取时返回继承 owner 的默认值，第一次保存时写 scope 行；
- scope 行的 `memory` 只覆盖 memory/extract 字段，不覆盖 workspace/backend；
- 每次 viewer runtime 构建时，把 owner config 与 scope 行合并，生成该 viewer 的 `HarnessAgentConfig`。

### 3.2 proactive 记录

`care_push_records` 目前只有 `agent_id`，owner/viewer 会互相污染去重。

迁移增加 `user_id`：

```sql
ALTER TABLE care_push_records ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_care_push_scope ON care_push_records(agent_id, user_id, pushed_at);
```

旧行回填成 agent owner 的 user_id（迁移脚本/离线修复）。

## 4. API 设计

所有记忆 API 都保持同一路径，通过登录用户自动解析 scope；不新增 viewer 专用 URL。

```
/api/agents/{agent_id}/memory/...
```

### 4.1 权限

- `require_agent_row`：owner 或共享 viewer 都允许；不再用 `require_agent_owner_row`。
- `as_user`：**记忆 API 忽略 `as_user`**，只允许登录用户访问自己的 scope；owner/admin 也不能冒充 viewer 查看记忆。
- 共享 viewer 默认 memory 权限：移除 memory 路由级的 `require_permission("memory")` 硬门槛，改为 agent-scope 访问 + `memory` 权限二选一；或者共享时给 viewer 默认授权。推荐前者，避免全局权限被放大。

### 4.2 路由矩阵

| 路由组 | owner | viewer | 说明 |
|---|---|---|---|
| atoms/entities/episodes/journal/candidates/raw_events/stats | 自己的 | 自己的 | `call_memory_rpc` scope |
| promote/reject/deprecate/replace/merge | 自己的 | 自己的 | 可编辑 |
| strong / user | 自己的 | 自己的 | viewer 的 USER.md/MEMORY.md |
| extract-config GET/PUT | 自己的 | 自己的 | scope settings |
| storage check/backups/delete/restore/maintenance | 自己的 | 自己的 | scoped MemorySlim |
| portable pack/adopt/doctor | 自己的 | 自己的 | scoped memory DB |
| proactive-care GET/PUT | 自己的 | 自己的 | scope settings + scoped scheduler |

### 4.3 memory_client

`_open_memory_for_agent` 增加 `viewer_id`：

- cache key: `(agent_id, viewer_id)`；
- workspace: `resolve_agent_workspace_dir(server, agent_id, viewer_id)`；
- namespace agent id: `agent_id if viewer==owner else f"{agent_id}__u{viewer}"`；
- memory_slim status: owner 用全局 coordinator；viewer 用 scoped coordinator；
- `invalidate_cached_memory` 清理 agent 下所有 viewer key。

## 5. 存储与压缩

`MemorySlimCoordinator` 从单例改为 **scope coordinator**：

```
memory_slim_for(agent_id, user_id) -> MemorySlimCoordinator
```

- 每个 scope 有独立 task/state/storage_states；
- `_storage_target` / `_require_memory` / `_memory_kind` 使用 `get_agent(agent_id, viewer_id)`；
- restore 调用 `restore_memory_store(agent_id, memory, ..., viewer_user_id)`，只重建该 viewer runtime；
- owner 与 viewer 的备份目录按 workspace 隔离；
- server shutdown 关闭所有 scope coordinator；
- 页面操作只允许操作自己的 scope。

## 6. 主动关心

`ProactiveCareScheduler` 从 `agent_id -> task` 改为 `(agent_id, user_id) -> task`：

- 配置来自 owner `proactive_care_config` 或 scope settings；
- `_run_loop` 只读该 viewer 的 sessions/threads；
- `ProactiveCareService.run` 传入 viewer_user_id，使用 viewer runtime 的 memory；
- `care_push_records` 按 `(agent_id,user_id)` 去重；
- 推送写回 viewer 的 session；
- 启动时 owner 按现有 configs；viewer 在首次访问专家/保存配置时注册；
- 关闭时取消全部 scope task。

## 7. 前端

MemoryPanel 不再按 owner/viewer 隐藏 tab；所有 tab 使用同一套 API，服务端自动 scope。

需要补充：

- 页面标题/空态明确“我的记忆”；
- settings 页面保存 scope 配置；
- storage 页面显示当前 scope 的 DB；
- proactive 页面保存 scope 配置；
- 对 viewer 显示“仅自己可见”的提示；
- 不显示 owner 的 `as_user` 入口。

## 8. 迁移与兼容

- 无数据搬迁：viewer 记忆 DB/namespace 已存在。
- 旧 owner 数据不变。
- 旧 `care_push_records` 行回填 owner user_id。
- scope settings 懒创建；不保存时继承 owner 默认。
- 删除用户时删除 `agent_scope_settings` 及 `.users/*/<user_id>/`。
- owner 取消共享时保留 viewer 数据，但不再可访问。

## 9. 实施阶段

### Phase 1：memory dashboard 读写（已实现）

- memory_client scope/cache/namespace；
- memory.py 全部 RPC 路由 scope；
- strong/user scope；
- 基础测试：owner/viewer counts 不串、候选/原子编辑不串、cache 不串；
- per-viewer memory settings overlay（`memory_scope:<agent>:<user>`）。

Phase 1 不包含 storage/portable/proactive；这些仍在 Phase 2/3。

### Phase 2：settings + storage（部分实现）

已实现：

- per-viewer memory settings overlay（`memory_scope:<agent>:<user>`）；
- `_build_harness_config` 合并 viewer memory settings；
- per-viewer `MemorySlimCoordinator`，storage check/backups/delete/restore/maintenance 按 scope；
- viewer storage API 与 owner 同一路径。

已实现：

- memory portable pack/adopt/doctor 的 viewer scope（pack/adopt 使用 viewer db path/namespace）；
- storage/portable API 与 owner 同路径。

待实现：

- storage/portable 的 viewer E2E 测试。

### Phase 3：proactive（已实现）

- per-viewer `ProactiveCareScheduler`，配置来自 `proactive_scope:<agent>:<user>`；
- `ProactiveCareService` 使用 viewer runtime，push 记录按 viewer 的 session 去重；
- viewer 配置 API 与 owner 同一路径；
- 首次使用 viewer runtime 或打开 proactive 配置时注册调度；
- 服务启动时恢复已保存的 viewer scope；
- 测试：viewer 配置/调度/推送隔离（`tests/integration/test_proactive_care_scope.py`、`tests/unit/proactive`）。

### Phase 4：前端完整对等

- tabs 全量；
- settings/storage/proactive 文案与权限；
- E2E 两用户隔离测试。

## 10. 风险

- 缓存 key 漏 viewer → 串数据（最高风险）。
- namespace/DB 路径计算不一致 → 读到 owner。
- `restore_memory_store` 重建了 owner runtime 而不是 viewer。
- proactive task 泄漏/重复推送。
- admin `as_user` 绕过隐私；记忆 API 明确忽略。
- 旧 `care_push_records` 无 user_id 的兼容回填。
