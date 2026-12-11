"""add local-first inventory and bills"""
from alembic import op
import sqlalchemy as sa

revision = "0002_inventory_billing"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("products", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("name", sa.String(120), nullable=False), sa.Column("tamil_name", sa.String(120)), sa.Column("category", sa.String(80), nullable=False), sa.Column("unit", sa.String(16), nullable=False), sa.Column("selling_price_minor", sa.BigInteger, nullable=False), sa.Column("cost_price_minor", sa.BigInteger, nullable=False), sa.Column("stock_threshold", sa.Integer, nullable=False, server_default="0"), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_products_store_id", "products", ["store_id"])
    op.create_table("stock_movements", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("product_id", sa.String(36), nullable=False), sa.Column("type", sa.String(16), nullable=False), sa.Column("quantity", sa.Integer, nullable=False), sa.Column("unit", sa.String(16), nullable=False), sa.Column("note", sa.Text), sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False), sa.Column("device_id", sa.String(36), nullable=False))
    op.create_index("ix_stock_movements_store_id", "stock_movements", ["store_id"])
    op.create_index("ix_stock_movements_product_id", "stock_movements", ["product_id"])
    op.create_table("bills", sa.Column("id", sa.String(36), primary_key=True), sa.Column("store_id", sa.String(36), nullable=False), sa.Column("customer_id", sa.String(36)), sa.Column("lines", sa.JSON, nullable=False), sa.Column("total_minor", sa.BigInteger, nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False), sa.Column("device_id", sa.String(36), nullable=False))
    op.create_index("ix_bills_store_id", "bills", ["store_id"])


def downgrade() -> None:
    op.drop_index("ix_bills_store_id", table_name="bills")
    op.drop_table("bills")
    op.drop_index("ix_stock_movements_product_id", table_name="stock_movements")
    op.drop_index("ix_stock_movements_store_id", table_name="stock_movements")
    op.drop_table("stock_movements")
    op.drop_index("ix_products_store_id", table_name="products")
    op.drop_table("products")
