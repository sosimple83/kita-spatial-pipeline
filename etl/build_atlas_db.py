import json
import os
from pathlib import Path
import geopandas as gpd
import pandas as pd
from shapely.geometry import MultiPolygon, Point, shape
from shapely.validation import make_valid
from sqlalchemy import create_engine, text

# --- KONFIGURATION ---
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "5433")
DB_NAME = os.getenv("POSTGRES_DB", "kitaplanung")
DB_USER = os.getenv("POSTGRES_USER", "gis_admin")
DB_PASS = os.getenv("POSTGRES_PASSWORD", "change_me_in_env")
DB_URL = f"postgresql+psycopg://{DB_USER}:{DB_PASS}@{DB_HOST}:{DB_PORT}/{DB_NAME}"

# Hauptverzeichnis, in dem auch kitaliste-nov-2025.xlsx und EWR_L21_202512E_Matrix.csv liegen
BASE_DIR = Path(__file__).resolve().parent
LOR_PATH = BASE_DIR / "db" / "Planungsraum.json"
KITA_XLSX_PATH = BASE_DIR / "kitaliste-nov-2025.xlsx"
EWR_CSV_PATH = BASE_DIR / "EWR_L21_202512E_Matrix.csv"

BEZIRK_MAP = {
    "01": "Mitte",
    "02": "Friedrichshain-Kreuzberg",
    "03": "Pankow",
    "04": "Charlottenburg-Wilmersdorf",
    "05": "Spandau",
    "06": "Steglitz-Zehlendorf",
    "07": "Tempelhof-Schöneberg",
    "08": "Neukölln",
    "09": "Treptow-Köpenick",
    "10": "Marzahn-Hellersdorf",
    "11": "Lichtenberg",
    "12": "Reinickendorf",
}


def load_lor_geometries() -> gpd.GeoDataFrame:
    wfs_conn = "WFS:https://gdi.berlin.de/services/wfs/lor_2021?service=WFS&version=2.0.0&request=GetCapabilities"
    layer_name = "lor_2021:a_lor_plr_2021"

    if LOR_PATH.exists():
        gdf_check = gpd.read_file(LOR_PATH)
        if len(gdf_check) == 542:
            print(f"📂 Lade 542 LOR-Planungsräume aus lokalem Cache ({LOR_PATH})...")
            gdf = gdf_check
        else:
            print("🔄 Veraltete 447er-LOR-Datei ersetzt – lade 542 Planungsräume live per WFS...")
            gdf = gpd.read_file(wfs_conn, layer=layer_name)
            LOR_PATH.parent.mkdir(parents=True, exist_ok=True)
            gdf.to_crs(epsg=4326).to_file(LOR_PATH, driver="GeoJSON")
    else:
        print("🌐 Lade 542 LOR-Planungsräume live vom Berliner FIS-Broker WFS...")
        gdf = gpd.read_file(wfs_conn, layer=layer_name)
        LOR_PATH.parent.mkdir(parents=True, exist_ok=True)
        gdf.to_crs(epsg=4326).to_file(LOR_PATH, driver="GeoJSON")

    if gdf.crs is None:
        gdf = gdf.set_crs(epsg=25833)
