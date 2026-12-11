"""initial persistent MVP schema"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("stores", sa.Column("id", sa.String(36), primary_key=True), sa.Column("owner_user_id", sa.String(36), nullable=False), sa.Column("name", sa.String(160), nullable=False), sa.Column("preferred_language", sa.String(2), nullable=False, server_default="ta"), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_stores_owner_user_id", "stores", ["owner_user_id"])
    op.create_table("customers", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("name", sa.String(120), nullable=False), sa.Column("phone", sa.String(30)), sa.Column("archived_at", sa.DateTime(timezone=True)), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_customers_store_id", "customers", ["store_id"])
    op.create_table("ledger_events", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("customer_id", sa.String(36), nullable=False), sa.Column("type", sa.String(16), nullable=False), sa.Column("amount_minor", sa.BigInteger, nullable=False), sa.Column("note", sa.Text), sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False), sa.Column("device_id", sa.String(36), nullable=False), sa.Column("received_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), sa.Column("server_seq", sa.Integer, nullable=False, unique=True))
    op.create_index("ix_ledger_events_store_id", "ledger_events", ["store_id"])
    op.create_index("ix_ledger_events_customer_id", "ledger_events", ["customer_id"])
    op.create_index("ix_ledger_events_server_seq", "ledger_events", ["server_seq"])
    op.create_table("sync_cursors", sa.Column("id", sa.Integer, primary_key=True), sa.Column("next_seq", sa.Integer, nullable=False, server_default="1"))
    op.create_table("sync_mutations", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("payload_hash", sa.String(64), nullable=False), sa.Column("mutation_type", sa.String(40), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), sa.UniqueConstraint("id", "store_id", name="uq_sync_mutation_store_id"))
    op.create_index("ix_sync_mutations_store_id", "sync_mutations", ["store_id"])


def downgrade() -> None:
    op.drop_table("sync_mutations")
    op.drop_table("sync_cursors")
    op.drop_index("ix_ledger_events_server_seq", table_name="ledger_events")
    op.drop_index("ix_ledger_events_customer_id", table_name="ledger_events")
    op.drop_index("ix_ledger_events_store_id", table_name="ledger_events")
    op.drop_table("ledger_events")
    op.drop_index("ix_customers_store_id", table_name="customers")
    op.drop_table("customers")
    op.drop_index("ix_stores_owner_user_id", table_name="stores")
    op.drop_table("stores")
