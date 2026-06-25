"""
Template inheritance resolver.

Templates can reference a parent_id, forming a chain (up to 5 deep).
Child config_data overrides parent config_data using deep merge.
"""
from __future__ import annotations
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.template import Template

logger = logging.getLogger(__name__)
MAX_DEPTH = 5


def _deep_merge(base: dict, override: dict) -> dict:
    """Recursively merge override into base. Override wins on key collision."""
    result = dict(base)
    for key, value in override.items():
        if key in result and isinstance(result[key], dict) and isinstance(value, dict):
            result[key] = _deep_merge(result[key], value)
        else:
            result[key] = value
    return result


async def resolve_template(
    db: AsyncSession,
    template_id: Optional[UUID],
) -> dict:
    """
    Resolve the full merged config_data for a template, following the parent chain.
    Returns an empty dict if template_id is None.
    Raises ValueError on circular references or chain too deep.
    """
    if template_id is None:
        return {}

    chain: list[dict] = []
    visited: set[UUID] = set()
    current_id: Optional[UUID] = template_id

    while current_id is not None:
        if current_id in visited:
            raise ValueError(f"Circular template reference detected at id={current_id}")
        if len(chain) >= MAX_DEPTH:
            raise ValueError(f"Template inheritance chain exceeds maximum depth of {MAX_DEPTH}")

        visited.add(current_id)

        result = await db.execute(select(Template).where(Template.id == current_id))
        template = result.scalar_one_or_none()
        if template is None:
            logger.warning("Template id=%s not found during chain resolution", current_id)
            break

        chain.append(template.config_data or {})
        current_id = template.parent_id

    # Merge from root (oldest ancestor) to leaf (most specific)
    merged: dict = {}
    for config in reversed(chain):
        merged = _deep_merge(merged, config)

    return merged
