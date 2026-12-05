from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from sqlalchemy import text
from service.database import get_db
from service.schemas import BezirkVersorgungResponse, LorPlanungsraumResponse

router = APIRouter(tags=["kitas"])


@router.get("/api/v1/versorgung/bezirk/{bezirk_name}", response_model=BezirkVersorgungResponse)
def get_versorgung_bezirk(bezirk_name: str, db: Session = Depends(get_db)):
    agg_sql = text("""
        SELECT 
            bezirk_name,
            SUM(kinder_0_bis_6) AS gesamt_kinder_0_6,
            SUM(plaetze_ist) AS gesamt_plaetze_ist,
            ROUND((SUM(plaetze_ist)::numeric / NULLIF(SUM(kinder_0_bis_6), 0)) * 100, 2) AS versorgungsquote_prozent
        FROM lor_planungsraeume
        WHERE bezirk_name = :bezirk
        GROUP BY bezirk_name;
    """)
    agg = db.execute(agg_sql, {"bezirk": bezirk_name}).fetchone()
    if not agg:
        raise HTTPException(status_code=404, detail="Bezirk nicht gefunden")

    pl_sql = text("""
        SELECT plr_id, plr_name, bezirk_name, kinder_0_bis_6, plaetze_ist
        FROM lor_planungsraeume
        WHERE bezirk_name = :bezirk
    """)
    pl_rows = db.execute(pl_sql, {"bezirk": bezirk_name}).fetchall()

    return BezirkVersorgungResponse(
        bezirk_name=agg.bezirk_name,
        gesamt_kinder_0_6=int(agg.gesamt_kinder_0_6 or 0),
        gesamt_plaetze_ist=int(agg.gesamt_plaetze_ist or 0),
        versorgungsquote_prozent=float(agg.versorgungsquote_prozent) if agg.versorgungsquote_prozent is not None else None,
        planungsraeume=[LorPlanungsraumResponse.model_validate(r) for r in pl_rows]
    )


@router.get("/api/kitas")
def get_kitas(bezirk: str = None, db: Session = Depends(get_db)):
    try:
        if bezirk and bezirk != "ALL":
            query = text("""
                SELECT json_build_object(
                    'type', 'FeatureCollection',
                    'features', COALESCE(json_agg(
                        json_build_object(
                            'type', 'Feature',
                            'geometry', ST_AsGeoJSON(ST_Transform(k.geom, 4326))::json,
                            'properties', json_build_object(
                                'name', k.name,
                                'traeger', k.traeger,
                                'einrichtungstyp', k.einrichtungstyp,
                                'plz', k.plz,
                                'plaetze', k.plaetze,
                                'bezirk_name', l.bezirk_name
                            )
                        )
                    ), '[]'::json)
                )::text
                FROM kitas k
                JOIN lor_planungsraeume l ON ST_Contains(l.geom, k.geom)
                WHERE k.geom IS NOT NULL AND l.bezirk_name = :bezirk;
            """)
            geojson_str = db.execute(query, {"bezirk": bezirk}).scalar()
        else:
            query = text("""
                SELECT json_build_object(
                    'type', 'FeatureCollection',
                    'features', COALESCE(json_agg(
                        json_build_object(
                            'type', 'Feature',
                            'geometry', ST_AsGeoJSON(ST_Transform(geom, 4326))::json,
                            'properties', json_build_object(
                                'name', name,
                                'traeger', traeger,
                                'einrichtungstyp', einrichtungstyp,
                                'plz', plz,
                                'plaetze', plaetze
                            )
                        )
                    ), '[]'::json)
                )::text
                FROM kitas
                WHERE geom IS NOT NULL;
            """)
            geojson_str = db.execute(query).scalar()

        if not geojson_str:
            return {"type": "FeatureCollection", "features": []}

        return Response(content=geojson_str.encode("utf-8"), media_type="application/json")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/planungsraeume")
def get_planungsraeume(db: Session = Depends(get_db)):
    try:
        query = text("""
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', COALESCE(json_agg(
                    json_build_object(
                        'type', 'Feature',
                        'geometry', ST_AsGeoJSON(ST_Transform(geom, 4326))::json,
                        'properties', json_build_object(
                            'plr_id', plr_id,
                            'plr_name', plr_name,
                            'bezirk_name', bezirk_name,
                            'kinder_u3', kinder_u3,
                            'kinder_ue3', kinder_ue3,
                            'kinder_0_bis_6', kinder_0_bis_6,
                            'anzahl_kitas', anzahl_kitas,
                            'plaetze_ist', plaetze_ist,
                            'plaetze_effektiv', plaetze_effektiv,
                            'versorgungsquote', versorgungsquote,
                            'traeger_hhi', traeger_hhi,
                            'top_traeger', top_traeger,
                            'befund_tag', befund_tag
                        )
                    )
                ), '[]'::json)
            )::text as geojson
            FROM lor_planungsraeume;
        """)
        geojson_str = db.execute(query).scalar()
        if not geojson_str:
            return {"type": "FeatureCollection", "features": []}

        return Response(content=geojson_str.encode("utf-8"), media_type="application/json")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/bezirke")
def get_bezirke(db: Session = Depends(get_db)):
    try:
        query = text("SELECT DISTINCT bezirk_name FROM lor_planungsraeume WHERE bezirk_name IS NOT NULL ORDER BY bezirk_name;")
        result = db.execute(query).scalars().all()
        return [{"label": b, "value": b} for b in result]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))