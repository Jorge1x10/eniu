"""Negocios que eligen usar Eniu sólo como menú.

- business.menu_only: el negocio no ofrece pedidos aunque su plan los
  incluya. Falso para todos los existentes: nada cambia hasta que lo eligen.

Revision ID: e4c1a7b9d2f6
Revises: d7b3e9a1c4f2
"""
from alembic import op
import sqlalchemy as sa


revision = 'e4c1a7b9d2f6'
down_revision = 'd7b3e9a1c4f2'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('business') as batch:
        batch.add_column(sa.Column('menu_only', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table('business') as batch:
        batch.drop_column('menu_only')
