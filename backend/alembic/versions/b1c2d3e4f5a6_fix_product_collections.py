"""fix_product_collections

Revision ID: b1c2d3e4f5a6
Revises: 902c9d652796
Create Date: 2026-12-14 22:30:00.000000

Safely moves Ice Way to Men's Collection (For Him / Men's Perfumes)
and Pelagic to Unisex Collection (Unisex / Beyond The Boundaries)
while preserving product IDs, SKUs, images, descriptions, pricing, and inventory.
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "b1c2d3e4f5a6"
down_revision: Union[str, None] = "902c9d652796"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE products SET category = 'For Him', collection_name = :col WHERE slug = 'ice-way'"
        ),
        {"col": "Men's Perfumes"},
    )
    conn.execute(
        sa.text(
            "UPDATE products SET category = 'Unisex', collection_name = :col WHERE slug = 'pelagic'"
        ),
        {"col": "Beyond The Boundaries"},
    )


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE products SET category = 'For Her', collection_name = :col WHERE slug = 'ice-way'"
        ),
        {"col": "Men's Perfumes"},
    )
    conn.execute(
        sa.text(
            "UPDATE products SET category = 'For Him', collection_name = :col WHERE slug = 'pelagic'"
        ),
        {"col": "Beyond The Boundaries"},
    )
