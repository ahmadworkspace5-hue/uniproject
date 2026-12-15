"""Lightweight additive migrations.

create_all creates new tables but never adds columns to tables that
already exist, so an existing database would miss every new column.
ensure_columns inspects each model table and ALTER TABLE ADD COLUMNs
whatever is missing. Additive only: no drops, no type changes, new
columns are always nullable so existing rows stay valid. Works on
SQLite and PostgreSQL.
"""
import logging

from sqlalchemy import inspect, text

log = logging.getLogger("research_grant.migrations")


def _column_ddl(column, dialect) -> str:
    type_sql = column.type.compile(dialect=dialect)
    ddl = f'"{column.name}" {type_sql}'
    default = column.default
    if default is not None and getattr(default, "is_scalar", False):
        value = default.arg
        if isinstance(value, bool):
            ddl += " DEFAULT TRUE" if (value and dialect.name == "postgresql") \
                else f" DEFAULT {1 if value else 0}"
        elif isinstance(value, (int, float)):
            ddl += f" DEFAULT {value}"
        elif isinstance(value, str):
            ddl += " DEFAULT '" + value.replace("'", "''") + "'"
    return ddl


def ensure_columns(engine) -> list[str]:
    """Add missing model columns to existing tables. Returns the list of
    'table.column' names added (empty when the schema is current)."""
    from app import models  # noqa: F401  (registers all tables)
    from app.database import Base

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    added: list[str] = []
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue  # create_all handles brand-new tables
            existing = {c["name"] for c in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in existing:
                    continue
                ddl = _column_ddl(column, engine.dialect)
                conn.execute(text(
                    f'ALTER TABLE "{table.name}" ADD COLUMN {ddl}'))
                added.append(f"{table.name}.{column.name}")
                log.info("migration: added column %s.%s", table.name, column.name)
    return added
