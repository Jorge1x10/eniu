"""add stations: category station and its copy on each order item

Revision ID: c9e2f4a6b8d1
Revises: a7c3e1f9b2d4
Create Date: 2026-12-02 16:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c9e2f4a6b8d1'
down_revision = 'a7c3e1f9b2d4'
branch_labels = None
depends_on = None


def upgrade():
    # Nulo en las dos: lo que ya existe se queda en la cocina.
    with op.batch_alter_table('category', schema=None) as batch_op:
        batch_op.add_column(sa.Column('station', sa.String(length=30), nullable=True))
    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.add_column(sa.Column('station', sa.String(length=30), nullable=True))


def downgrade():
    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.drop_column('station')
    with op.batch_alter_table('category', schema=None) as batch_op:
        batch_op.drop_column('station')
