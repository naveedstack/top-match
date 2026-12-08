"""add standard_fields: where email and resume sit on the form, and their wording

Revision ID: e7a1c3b5d9f2
Revises: d2e6f8a0b3c5
Create Date: 2026-12-08 12:00:00.000000

"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e7a1c3b5d9f2"
down_revision: str | Sequence[str] | None = "d2e6f8a0b3c5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFAULT = '{"email": {"position": 0}, "resume": {"position": 1}}'


def upgrade() -> None:
    """Upgrade schema.

    Existing apply pages show job conditions first, then email and resume, then the other
    questions. Positions index the whole form, so start email and resume after the conditions.
    """
    op.add_column(
        "jobs",
        sa.Column(
            "standard_fields",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text(f"'{DEFAULT}'::jsonb"),
            nullable=False,
        ),
    )
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, form_fields FROM jobs")).fetchall()
    for job_id, fields in rows:
        conditions = sum(1 for field in fields or [] if field.get("condition"))
        if conditions == 0:
            continue
        standard = {"email": {"position": conditions}, "resume": {"position": conditions + 1}}
        bind.execute(
            sa.text("UPDATE jobs SET standard_fields = CAST(:value AS jsonb) WHERE id = :id"),
            {"value": json.dumps(standard), "id": job_id},
        )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("jobs", "standard_fields")
