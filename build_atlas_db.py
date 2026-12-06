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
        gdf = gdf.set_crs("EPSG:25833")
    if gdf.crs.to_epsg() != 25833:
        gdf = gdf.to_crs(epsg=25833)

    id_col = next((c for c in ["plr_id", "PLR_ID", "SCHLUESSEL", "schluessel"] if c in gdf.columns), None)
    name_col = next((c for c in ["plr_name", "PLR_NAME", "NAME", "name"] if c in gdf.columns), None)

    gdf["plr_id"] = gdf[id_col].astype(str).str.strip().str.zfill(8)
    gdf["plr_name"] = gdf[name_col].astype(str) if name_col else ("Planungsraum " + gdf["plr_id"])
    gdf["bezirk_name"] = gdf["plr_id"].str[:2].map(BEZIRK_MAP).fillna("Berlin")

    gdf["geom"] = gdf["geometry"].apply(
        lambda g: MultiPolygon([make_valid(g)]) if make_valid(g).geom_type == "Polygon" else make_valid(g)
    )
    gdf = gdf.set_geometry("geom")[["plr_id", "plr_name", "bezirk_name", "geom"]]

    print(f"✅ {len(gdf)} LOR-Planungsräume (Stand 2021) in EPSG:25833 bereit!")
    return gdf


def load_kitas() -> gpd.GeoDataFrame:
    print(f"📂 Lese Kitaliste aus {KITA_XLSX_PATH}...")
    df = pd.read_excel(
        KITA_XLSX_PATH,
        header=1,
        dtype={
            "Einrichtungsbezirk": str,
            "Einrichtungsnummer": str,
            "PLZ": str,
            "Trägernummer": str,
        },
    )
    df_valid = df.dropna(subset=["ETRS_XKOORDINATE", "ETRS_YKOORDINATE"]).copy()
    df_valid["plaetze"] = pd.to_numeric(df_valid["Erlaubte Plätze (BE)"], errors="coerce").fillna(0).astype(int)
    df_valid["name"] = df_valid["Einrichtungsname"].fillna("Unbenannte Kita").astype(str)
    df_valid["traeger"] = df_valid["Trägername"].fillna("Unbekannter Träger").astype(str)
    df_valid["einrichtungstyp"] = df_valid["Einrichtungstyp"].fillna("Reguläre Einrichtung").astype(str)
    df_valid["plz"] = df_valid["PLZ"].fillna("").astype(str).str.zfill(5)

    gdf_kitas = gpd.GeoDataFrame(
        df_valid[["Einrichtungsnummer", "name", "traeger", "einrichtungstyp", "plz", "plaetze"]],
        geometry=[Point(x, y) for x, y in zip(df_valid["ETRS_XKOORDINATE"], df_valid["ETRS_YKOORDINATE"])],
        crs="EPSG:25833",
    ).rename_geometry("geom")

    print(f"✅ {len(gdf_kitas)} Kitas mit Koordinaten (Gesamtplätze: {gdf_kitas['plaetze'].sum():,}) geladen.")
    return gdf_kitas


def load_ewr_demography() -> pd.DataFrame:
    print(f"📂 Lese Melderegisterdaten aus {EWR_CSV_PATH}...")
    df_ewr = pd.read_csv(EWR_CSV_PATH, sep=";", dtype={"RAUMID": str, "BEZ": str})
    df_ewr["plr_id"] = df_ewr["RAUMID"].str.strip().str.zfill(8)
    df_ewr["kinder_u3"] = df_ewr[["E_E00_01", "E_E01_02", "E_E02_03"]].sum(axis=1).astype(int)
    df_ewr["kinder_ue3"] = df_ewr[["E_E03_05", "E_E05_06"]].sum(axis=1).astype(int)
    df_ewr["kinder_0_bis_6"] = (df_ewr["kinder_u3"] + df_ewr["kinder_ue3"]).astype(int)
    print(f"✅ {len(df_ewr)} LOR-Zeilen aus EWR-Matrix geladen (Kinder 0-6: {df_ewr['kinder_0_bis_6'].sum():,}).")
    return df_ewr[["plr_id", "kinder_u3", "kinder_ue3", "kinder_0_bis_6"]]


def compute_metrics_and_store(gdf_lor: gpd.GeoDataFrame, gdf_kitas: gpd.GeoDataFrame, df_ewr: pd.DataFrame):
    joined = gpd.sjoin(gdf_kitas, gdf_lor[["plr_id", "geom"]], how="left", predicate="within")

    kita_agg = (
        joined.groupby("plr_id")
        .agg(
            anzahl_kitas=("Einrichtungsnummer", "count"),
            plaetze_ist=("plaetze", "sum"),
            traeger_anzahl=("traeger", "nunique"),
        )
        .reset_index()
    )

    traeger_shares = joined.groupby(["plr_id", "traeger"])["plaetze"].sum().reset_index()
    traeger_shares = traeger_shares.merge(kita_agg[["plr_id", "plaetze_ist"]], on="plr_id")
    traeger_shares["share"] = traeger_shares["plaetze"] / traeger_shares["plaetze_ist"].replace(0, 1)
    traeger_shares["share_sq"] = traeger_shares["share"] ** 2
    hhi_df = traeger_shares.groupby("plr_id")["share_sq"].sum().reset_index().rename(columns={"share_sq": "traeger_hhi"})

    top_traeger = (
        traeger_shares.sort_values("plaetze", ascending=False)
        .drop_duplicates("plr_id")[["plr_id", "traeger"]]
        .rename(columns={"traeger": "top_traeger"})
    )

    merged = (
        gdf_lor.merge(df_ewr, on="plr_id", how="left")
        .merge(kita_agg, on="plr_id", how="left")
        .merge(hhi_df, on="plr_id", how="left")
        .merge(top_traeger, on="plr_id", how="left")
    )

    for col in ["kinder_u3", "kinder_ue3", "kinder_0_bis_6", "anzahl_kitas", "plaetze_ist", "traeger_anzahl"]:
        merged[col] = merged[col].fillna(0).astype(int)

    merged["traeger_hhi"] = merged["traeger_hhi"].fillna(0.0).round(3)
    merged["top_traeger"] = merged["top_traeger"].fillna("Keine Einrichtung")
    merged["plaetze_effektiv"] = (merged["plaetze_ist"] * 0.88).round(0).astype(int)

    merged["versorgungsquote"] = (
        (merged["plaetze_ist"] / merged["kinder_0_bis_6"].replace(0, float("nan"))) * 100
    ).round(1)

    def classify_lor(row):
        q = row["versorgungsquote"]
        hhi = row["traeger_hhi"]
        k = row["kinder_0_bis_6"]
        if k < 20:
            return "GERINGE KINDERDICHTE"
        if pd.isna(q) or q < 70.0:
            return "AKUTES DEFIZIT (< 70 %)"
        if hhi > 0.50:
            return "KLUMPENRISIKO (HHI > 0.5)"
        if q > 115.0:
            return "PENDLER-MAGNET (> 115 %)"
        return "AUSGEGLICHEN (70–115 %)"

    merged["befund_tag"] = merged.apply(classify_lor, axis=1)

    print(f"🐘 Verbinde mit PostGIS ({DB_HOST}:{DB_PORT}/{DB_NAME})...")
    engine = create_engine(DB_URL)

    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis;"))
        conn.execute(text("DROP TABLE IF EXISTS kitas CASCADE;"))
        conn.execute(text("DROP TABLE IF EXISTS lor_planungsraeume CASCADE;"))

    gdf_kitas.to_postgis("kitas", engine, if_exists="replace", index=False)
    merged.to_postgis("lor_planungsraeume", engine, if_exists="replace", index=False)

    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE lor_planungsraeume ADD PRIMARY KEY (plr_id);"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS idx_lor_geom ON lor_planungsraeume USING GIST (geom);"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS idx_kitas_geom ON kitas USING GIST (geom);"))

    print("✨ Import & Kennzahlen-Berechnung erfolgreich abgeschlossen!")
    print(merged["befund_tag"].value_counts().to_string())


if __name__ == "__main__":
    lor_gdf = load_lor_geometries()
    kitas_gdf = load_kitas()
    ewr_df = load_ewr_demography()
    compute_metrics_and_store(lor_gdf, kitas_gdf, ewr_df)
