import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

db_user = os.getenv("DB_USER", "gis_admin")
db_password = os.getenv("DB_PASSWORD", "geosecret2026")
db_host = os.getenv("DB_HOST", "db")
db_port = os.getenv("DB_PORT", "5432")
db_name = os.getenv("DB_NAME", "kitaplanung")

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"postgresql+psycopg2://{db_user}:{db_password}@{db_host}:{db_port}/{db_name}"
)

# Erzwinge UTF-8 Encoding bei jedem Verbindungsaufbau zur PostGIS-Datenbank
engine = create_engine(
    DATABASE_URL,
    connect_args={"options": "-c client_encoding=utf8"}
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
