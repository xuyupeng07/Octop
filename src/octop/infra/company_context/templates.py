"""Starter templates for the known company-context files.

Empty or missing files are filled once with a heading, what to record, and how
to fill it.  A small per-user state file remembers which known files have been
seeded so intentionally emptied files are not resurrected on every page load.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path

from octop.infra.company_context.store import (
    CONTEXT_FILES,
    CompanyContextStore,
    ensure_heading,
)

TEMPLATE_STATE_FILENAME = ".templates.json"
TAB_RULES_MARKER = "## Tab 显示规则"
TAB_RULES_SECTION = """## Tab 显示规则

- 只有以一级标题（`# 标题`）开头的 Markdown 文件才会生成 tab，一级标题就是 tab 名称。
- 空文件、以及没有一级标题的文件不会生成 tab。
- 创建账号或首次打开企业上下文时，系统会自动写入 5 个带一级标题的模板文件，不需要手动新建。
- 新增企业上下文类型时，第一行必须写 `# 你的标题`，例如：

```markdown
# 企业绩效

这里写具体内容。
```

- 如果文件已有内容但没有一级标题，保存时系统会自动补一个标题；不过最好一开始就写清楚。
"""
_TEMPLATE_LOCK = threading.Lock()

STARTER_TEMPLATES: dict[str, str] = {
    "company-profile.md": """# 企业画像

> 描述企业是谁、服务谁，以及当前所处的经营阶段。你的所有专家共享这份内容。

## 企业基本信息

- 企业名称：
- 所属行业：
- 发展阶段：
- 企业规模：
- 所在地区：

## 目标客户

## 一句话定位

## 差异化优势

## 怎么填

- 已知信息直接写在对应条目后面；暂时不知道的留空，并标注「待确认」。
- 可以直接告诉 Agent，例如：「把公司名称写进企业画像，公司叫某某科技有限公司」。
- 尽量写事实来源和确认状态，不要把猜测写成结论。
""",
    "company-strategy.md": """# 企业战略

> 记录企业的长期方向、年度重点和资源取舍。你的所有专家共享这份内容。

## 使命与愿景

- 使命：
- 愿景：
- 长期方向：

## 战略重点

| 优先级 | 战略重点 | 关键动作 | 状态 |
| --- | --- | --- | --- |
| 01 |  |  | 待确认 |

## 战略配称

| 配称维度 | 当前判断 | 需要补充 |
| --- | --- | --- |
| 产品组合 |  |  |
| 交付方式 |  |  |
| 关键岗位 |  |  |
| 管理机制 |  |  |

## 怎么填

- 先写长期方向，再写今年最重要的 1–3 个战略重点，不要把所有事情都列为重点。
- 每个重点写清楚「做什么、谁负责、什么时候、怎么判断完成」。
- 可以直接对 Agent 说：「把今年的战略重点整理进企业战略」。
- 尚未经过经营层确认的内容，状态统一写「初稿」或「待复核」。
""",
    "company-culture.md": """# 企业文化

> 每项价值观都应有正向行为、反向行为和落地载体，方便团队在日常工作中使用。你的所有专家共享这份内容。

## 核心价值观

| 价值观 | 解释 | 倡导行为 | 反对行为 |
| --- | --- | --- | --- |
|  |  |  |  |

## 文化落地载体

| 载体 | 使用方式 | 接入状态 |
| --- | --- | --- |
| 招聘与试用期 |  | 待设计 |
| 周例会与复盘 |  | 待设计 |
| 表彰与晋升 |  | 待设计 |
| 绩效评价与奖惩 |  | 待设计 |

## Agent 使用提示

回答涉及文化判断时，优先引用「倡导行为」和「反对行为」，并标注事实来源和确认状态。

## 怎么填

- 每条价值观都要写「倡导什么、反对什么」，只写口号无法落地。
- 尽量配一个真实案例或典型场景，说明这条价值观在什么情况下使用。
- 可以直接对 Agent 说：「把我们的价值观和对应的倡导/反对行为写进企业文化」。
- 没有经过确认的判断，标注为「待确认」，不要替企业下结论。
""",
    "business-goals.md": """# 经营目标

> 描述企业当前周期的关键结果，并持续拆解到部门、岗位和行动。你的所有专家共享这份内容。

## 年度目标

| 目标 | 目标值 | 说明 | 状态 |
| --- | --- | --- | --- |
|  |  |  | 初稿 |

## 目标解码

| 解码层级 | 当前进度 | 下一步 |
| --- | --- | --- |
| 年度经营目标 |  |  |
| 部门目标 |  |  |
| 个人行动 |  |  |

## 复盘规则

- 每月复盘目标进展、关键偏差和下一步动作。
- 目标发生变化时，同时更新责任人、截止时间和判断依据。
- 尚未经过经营层确认的数字，统一标记为「初稿」或「待复核」。

## 怎么填

- 目标值尽量写成可判断的数字、日期或明确结果，不要只写「提升」「加强」。
- 按年度 → 部门 → 个人行动逐层拆解；拆不下去的地方标注「待解码」。
- 可以直接对 Agent 说：「把今年营收目标 5000 万写进经营目标，并拆到部门」。
- 目标和实际进度分开写，不要把计划值写成已完成值。
""",
    "context-rules.md": """# 企业上下文使用规则

> 这份文件定义你的所有专家和 Agent 如何使用企业上下文与工作区文件。结构化记忆模块已关闭。

## 记忆来源

| 来源 | 说明 |
| --- | --- |
| 企业上下文 | 工作区的 `企业上下文/` 文件夹里的全部 Markdown 文件 |
| 工作区文件 | AGENTS.md、SOUL.md、MEMORY.md、USER.md 以及工作区内的业务文档 |

## Tab 显示规则

- 只有以一级标题（`# 标题`）开头的 Markdown 文件才会生成 tab，一级标题就是 tab 名称。
- 空文件、以及没有一级标题的文件不会生成 tab。
- 创建账号或首次打开企业上下文时，系统会自动写入 5 个带一级标题的模板文件，不需要手动新建。
- 新增企业上下文类型时，第一行必须写 `# 你的标题`，例如：

```markdown
# 企业绩效

这里写具体内容。
```

- 如果文件已有内容但没有一级标题，保存时系统会自动补一个标题；不过最好一开始就写清楚。

## 使用规则

1. 优先引用已确认事实，回答中明确标注待验证假设。
2. 涉及企业最终取舍、对外承诺或高风险判断时，提醒人工复核。
3. 企业上下文与用户最新提供的信息冲突时，以最新确认信息为准。
4. 结构化记忆已关闭：不要调用 memory_search、memory_get 或 memory_save。
5. 需要长期保留的企业信息，直接写入工作区的 `企业上下文/` 文件夹（任意 .md 文件），或调用 company_context_write / company_context_delete。

## 更新机制

- 你可以直接在工作区的 `企业上下文/` 文件夹里新增、修改或删除 Markdown 文件。
- 新增的 Markdown 文件会自动成为企业上下文页面的新 tab。
- 你的所有专家和 Agent 共享同一份内容，每条对话都会读取最新版本。
- Agent 写入默认追加（append）；只有整段重写时才使用 replace。

## 怎么填

- 本文件本身就是规则说明；如果企业有自己的引用规范或禁止事项，直接补充到「使用规则」。
- 可以直接对 Agent 说：「把新的使用规则补充到企业上下文的使用规则」。
- 不要把一次性任务写进规则，只保留长期有效的约定。
""",
}


def _state_path(store: CompanyContextStore) -> Path:
    return store.directory / TEMPLATE_STATE_FILENAME


def _with_tab_rules(content: str) -> str:
    """Insert the tab/heading rules into an existing rules file once."""
    if TAB_RULES_MARKER in content:
        return content
    text = content.rstrip()
    usage = "## 使用规则"
    index = text.find(usage)
    if index >= 0:
        return f"{text[:index].rstrip()}\n\n{TAB_RULES_SECTION}\n\n{text[index:]}\n"
    return f"{text}\n\n{TAB_RULES_SECTION}" if text else TAB_RULES_SECTION


def _read_state(path: Path) -> set[str]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, OSError, json.JSONDecodeError):
        return set()
    raw = data.get("seeded") if isinstance(data, dict) else None
    return {str(item) for item in raw} if isinstance(raw, list) else set()


def _write_state(path: Path, seeded: set[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(
        json.dumps({"seeded": sorted(seeded)}, ensure_ascii=False),
        encoding="utf-8",
    )
    tmp.replace(path)


def ensure_starter_templates(root: str | Path, user_id: int) -> None:
    """Fill missing/empty known files once; never overwrite real content."""
    store = CompanyContextStore(root, user_id)
    with _TEMPLATE_LOCK:
        path = _state_path(store)
        seeded = _read_state(path)
        changed = False
        for item in CONTEXT_FILES:
            if item.filename in seeded:
                continue
            target = store.directory / item.filename
            try:
                content = target.read_text(encoding="utf-8")
            except FileNotFoundError:
                content = ""
            except OSError:
                continue
            if content.strip():
                normalized = ensure_heading(item.filename, content)
                if normalized != content:
                    store.write(item.filename, normalized)
                seeded.add(item.filename)
                changed = True
                continue
            template = STARTER_TEMPLATES.get(item.filename)
            if template is None:
                continue
            store.write(item.filename, template)
            seeded.add(item.filename)
            changed = True
        rules_path = store.directory / "context-rules.md"
        if rules_path.is_file():
            try:
                rules = rules_path.read_text(encoding="utf-8")
            except OSError:
                rules = ""
            updated_rules = _with_tab_rules(rules)
            if updated_rules != rules:
                store.write("context-rules.md", updated_rules)
                changed = True
        if changed or not path.exists():
            _write_state(path, seeded)


__all__ = [
    "STARTER_TEMPLATES",
    "TAB_RULES_MARKER",
    "TAB_RULES_SECTION",
    "TEMPLATE_STATE_FILENAME",
    "ensure_starter_templates",
]
