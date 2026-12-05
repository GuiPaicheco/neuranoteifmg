from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from backend.config import settings

pool = ConnectionPool(
    settings.database_url, min_size=0, max_size=5, open=False,
    kwargs={"row_factory": dict_row},
)


def database():
    with pool.connection() as connection:
        yield connection
