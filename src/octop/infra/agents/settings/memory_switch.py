"""Global switch for structured agent memory.

Product decision: expert and agent memory now comes from the shared company
context plus workspace files.  Structured memory (octop-memory atoms, recall,
extraction and the ``memory_*`` tools) stays in the tree for data recovery, but
must never be enabled for any agent.

Keep this module dependency-free: the manager, the tool catalog and the ACP
bridge all import it.
"""

from __future__ import annotations

AGENT_MEMORY_ENABLED = False

__all__ = ["AGENT_MEMORY_ENABLED"]
