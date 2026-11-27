"""Per-user company context shared by that user's experts and agents."""

from octop.infra.company_context.settings import (
    COMPANY_CONTEXT_ENABLED_KEY,
    injection_enabled,
    set_injection_enabled,
    settings_key,
)
from octop.infra.company_context.store import (
    CONTEXT_DIRNAME,
    CONTEXT_FILES,
    LEGACY_SYNC_STATE_FILENAME,
    PROMPT_CLOSE_MARKER,
    PROMPT_MARKER,
    SYNC_STATE_FILENAME,
    WORKSPACE_DIRNAME,
    CompanyContextFile,
    CompanyContextStore,
    ContextFileDef,
    append_company_context,
    company_context_dir,
    ensure_heading,
    resolve_filename,
    strip_company_context,
    writer_instruction,
)
from octop.infra.company_context.sync import (
    migrate_legacy_company_context,
    sync_company_context_workspace,
)
from octop.infra.company_context.templates import ensure_starter_templates

__all__ = [
    "COMPANY_CONTEXT_ENABLED_KEY",
    "CONTEXT_DIRNAME",
    "CONTEXT_FILES",
    "PROMPT_CLOSE_MARKER",
    "PROMPT_MARKER",
    "LEGACY_SYNC_STATE_FILENAME",
    "SYNC_STATE_FILENAME",
    "WORKSPACE_DIRNAME",
    "CompanyContextFile",
    "CompanyContextStore",
    "ContextFileDef",
    "append_company_context",
    "company_context_dir",
    "ensure_heading",
    "ensure_starter_templates",
    "injection_enabled",
    "migrate_legacy_company_context",
    "resolve_filename",
    "set_injection_enabled",
    "settings_key",
    "strip_company_context",
    "sync_company_context_workspace",
    "writer_instruction",
]
