"""Avisos de pedido listo y metas de vistas; horario del negocio.

- push_devices: qué avisos quiere cada teléfono (pedidos nuevos, listos, metas).
- catalogue.views_milestone: la última meta de vistas avisada. Se llena con
  la meta ya alcanzada por cada menú para no avisar de golpe metas viejas.
- business.opening_hours: horario por día (JSON, opcional).

Revision ID: d7b3e9a1c4f2
Revises: c9e2f4a6b8d1
"""
from alembic import op
import sqlalchemy as sa


revision = 'd7b3e9a1c4f2'
down_revision = 'c9e2f4a6b8d1'
branch_labels = None
depends_on = None

MILESTONES = (1, 50, 100, 500, 1000, 5000, 10000)


def upgrade():
    with op.batch_alter_table('push_devices') as batch:
        batch.add_column(sa.Column('notify_orders', sa.Boolean(), nullable=False, server_default=sa.true()))
        batch.add_column(sa.Column('notify_ready', sa.Boolean(), nullable=False, server_default=sa.true()))
        batch.add_column(sa.Column('notify_milestones', sa.Boolean(), nullable=False, server_default=sa.true()))
    with op.batch_alter_table('catalogue') as batch:
        batch.add_column(sa.Column('views_milestone', sa.Integer(), nullable=False, server_default='0'))
    with op.batch_alter_table('business') as batch:
        batch.add_column(sa.Column('opening_hours', sa.JSON(), nullable=True))

    # Las metas ya alcanzadas no se avisan: sólo las que se crucen de aquí en adelante.
    connection = op.get_bind()
    rows = connection.execute(sa.text(
        "SELECT catalogue_id, COUNT(*) FROM analytics_event WHERE event_type = 'menu_view' GROUP BY catalogue_id"
    )).fetchall()
    for catalogue_id, views in rows:
        reached = [milestone for milestone in MILESTONES if milestone <= views]
        if reached:
            connection.execute(
                sa.text("UPDATE catalogue SET views_milestone = :milestone WHERE id = :id"),
                {"milestone": reached[-1], "id": catalogue_id},
            )


def downgrade():
    with op.batch_alter_table('business') as batch:
        batch.drop_column('opening_hours')
    with op.batch_alter_table('catalogue') as batch:
        batch.drop_column('views_milestone')
    with op.batch_alter_table('push_devices') as batch:
        batch.drop_column('notify_milestones')
        batch.drop_column('notify_ready')
        batch.drop_column('notify_orders')
