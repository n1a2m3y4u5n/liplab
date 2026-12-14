"""Alembic environment (async engine; SQLite in dev, Postgres-compatible DDL)."""
from __future__ import annotations

import os

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from liplab_api.config import Settings
from liplab_api.db import include_object
from liplab_api.models import Base

config = context.config
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def get_url() -> str:
    # LIPLAB_MIGRATE_DATABASE_URL: the schema owner (desk: secrets\migrate.env, deploy/home/db-least-privilege.ps1).
    # The API's own LIPLAB_DATABASE_URL may only read and write rows there.
    return config.get_main_option("sqlalchemy.url") or os.environ.get("LIPLAB_MIGRATE_DATABASE_URL") or Settings().database_url


def run_migrations_offline() -> None:
    context.configure(
        url=get_url(), target_metadata=target_metadata, literal_binds=True, dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection, target_metadata=target_metadata, compare_type=True, include_object=include_object,
        render_as_batch=connection.dialect.name == "sqlite",
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    engine = create_async_engine(get_url())
    async with engine.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_async_migrations())
