"""Local farmer profiles and parcels, activated by a signed Kusi Kusi proof.

The Kusi service must verify possession of the WhatsApp sender before issuing
the proof. YACHA never treats a typed phone number as verified identity.
"""

from __future__ import annotations

from datetime import date
import hashlib
import math
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from uuid import uuid4

from fastapi import HTTPException

PHONE = re.compile(r"^\+[1-9][0-9]{7,14}$")


def database_path() -> Path:
    return Path(os.environ.get("FIELD_SHIFT_DB", Path(__file__).parents[1] / ".local-data" / "farmers.sqlite3"))


@contextmanager
def connect():
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    db = sqlite3.connect(path, timeout=15)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA busy_timeout=15000")
    path.chmod(0o600)
    try:
        db.row_factory = sqlite3.Row
        db.executescript("""
        CREATE TABLE IF NOT EXISTS farmers (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, phone_digest TEXT NOT NULL,
            phone_last4 TEXT NOT NULL, verified_at INTEGER, session_digest TEXT,
            csrf TEXT, session_expires INTEGER, challenge TEXT UNIQUE, challenge_expires INTEGER,
            claim_digest TEXT, claim_expires INTEGER,
            preferred_channel TEXT NOT NULL DEFAULT 'whatsapp',
            telegram_handle TEXT NOT NULL DEFAULT '',
            bot_language TEXT NOT NULL DEFAULT 'es',
            bot_audience TEXT NOT NULL DEFAULT 'farmer',
            alert_frequency TEXT NOT NULL DEFAULT 'immediate',
            alerts_enabled INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS parcels (
            id TEXT PRIMARY KEY, farmer_id TEXT NOT NULL REFERENCES farmers(id),
            name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
            current_crop TEXT NOT NULL, irrigation TEXT NOT NULL,
            priority TEXT NOT NULL, soil_texture TEXT NOT NULL,
            has_livestock INTEGER NOT NULL DEFAULT 0,
            area_ha REAL,
            planting_month INTEGER,
            planting_date TEXT,
            polygon_json TEXT
        );
        CREATE INDEX IF NOT EXISTS parcels_owner ON parcels(farmer_id);
        CREATE TABLE IF NOT EXISTS sessions (
            digest TEXT PRIMARY KEY, farmer_id TEXT NOT NULL REFERENCES farmers(id),
            csrf TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(farmer_id);
    """)
        existing_cols = {r[1] for r in db.execute("PRAGMA table_info(farmers)").fetchall()}
        migrations = [
            ("preferred_channel", "TEXT NOT NULL DEFAULT 'whatsapp'"),
            ("telegram_handle", "TEXT NOT NULL DEFAULT ''"),
            ("bot_language", "TEXT NOT NULL DEFAULT 'es'"),
            ("bot_audience", "TEXT NOT NULL DEFAULT 'farmer'"),
            ("alert_frequency", "TEXT NOT NULL DEFAULT 'immediate'"),
            ("alerts_enabled", "INTEGER NOT NULL DEFAULT 1"),
            ("email", "TEXT"),
            ("password_hash", "TEXT"),
            ("google_sub", "TEXT"),
            ("privacy_accepted_at", "INTEGER"),
            ("reset_digest", "TEXT"),
            ("reset_expires", "INTEGER"),
        ]
        for col_name, col_def in migrations:
            if col_name not in existing_cols:
                db.execute(f"ALTER TABLE farmers ADD COLUMN {col_name} {col_def}")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS farmers_email ON farmers(email) WHERE email IS NOT NULL")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS farmers_google ON farmers(google_sub) WHERE google_sub IS NOT NULL")
        parcel_cols = {r[1] for r in db.execute("PRAGMA table_info(parcels)").fetchall()}
        if "area_ha" not in parcel_cols:
            db.execute("ALTER TABLE parcels ADD COLUMN area_ha REAL")
        if "planting_month" not in parcel_cols:
            db.execute("ALTER TABLE parcels ADD COLUMN planting_month INTEGER")
        if "planting_date" not in parcel_cols:
            db.execute("ALTER TABLE parcels ADD COLUMN planting_date TEXT")
        if "polygon_json" not in parcel_cols:
            db.execute("ALTER TABLE parcels ADD COLUMN polygon_json TEXT")
        db.execute("PRAGMA foreign_keys=ON")
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def verifier_key() -> bytes:
    value = os.environ.get("FIELD_SHIFT_KUSI_VERIFY_KEY", "")
    if len(value) < 32:
        raise HTTPException(status_code=503, detail="Verificación YachaBot no configurada")
    return value.encode()


def phone_digest(phone: str) -> str:
    return hmac.new(verifier_key(), phone.encode(), hashlib.sha256).hexdigest()


def _normalize_bot_config(bot_config: dict | None) -> dict:
    cfg = bot_config or {}
    return {
        "preferred_channel": cfg.get("preferred_channel", "whatsapp"),
        "telegram_handle": str(cfg.get("telegram_handle", "")).strip(),
        "bot_language": cfg.get("bot_language", "es"),
        "bot_audience": cfg.get("bot_audience", "farmer"),
        "alert_frequency": cfg.get("alert_frequency", "immediate"),
        "alerts_enabled": int(bool(cfg.get("alerts_enabled", True))),
    }


def start(name: str, phone: str, bot_config: dict | None = None) -> dict:
    cfg = _normalize_bot_config(bot_config)
    if not 2 <= len(name.strip()) <= 100:
        raise HTTPException(status_code=422, detail="Nombre inválido")
    if cfg["preferred_channel"] == "telegram" and not phone:
        if len(cfg["telegram_handle"]) < 2:
            raise HTTPException(status_code=422, detail="Ingresa tu usuario o ID de Telegram")
        identity = f"tg:{cfg['telegram_handle'].lower()}"
        last4 = cfg["telegram_handle"][-4:]
    else:
        if not PHONE.fullmatch(phone):
            raise HTTPException(status_code=422, detail="Nombre o número inválido; usa formato internacional, por ejemplo +51999999999")
        identity = phone
        last4 = phone[-4:]
    digest = phone_digest(identity)
    now = int(time.time())
    challenge = secrets.token_urlsafe(24)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM farmers WHERE verified_at IS NULL AND challenge_expires < ?", (now,))
        existing = db.execute("SELECT id FROM farmers WHERE phone_digest=? AND verified_at IS NOT NULL",
                              (digest,)).fetchone()
        if existing:
            db.execute("""UPDATE farmers SET name=?, challenge=?, challenge_expires=?,
                          preferred_channel=?, telegram_handle=?, bot_language=?,
                          bot_audience=?, alert_frequency=?, alerts_enabled=? WHERE id=?""",
                       (name.strip(), challenge, now + 600,
                        cfg["preferred_channel"], cfg["telegram_handle"], cfg["bot_language"],
                        cfg["bot_audience"], cfg["alert_frequency"], cfg["alerts_enabled"],
                        existing["id"]))
            return {"challenge": challenge, "expires_in_seconds": 600, "status": "pending"}
        pending = db.execute("SELECT COUNT(*) FROM farmers WHERE phone_digest=? AND verified_at IS NULL",
                             (digest,)).fetchone()[0]
        if pending >= 3:
            raise HTTPException(status_code=429, detail="Demasiados intentos; espera diez minutos")
        db.execute("""INSERT INTO farmers(id,name,phone_digest,phone_last4,challenge,challenge_expires,
                      preferred_channel,telegram_handle,bot_language,bot_audience,alert_frequency,alerts_enabled)
                      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                   (str(uuid4()), name.strip(), digest, last4, challenge, now + 600,
                    cfg["preferred_channel"], cfg["telegram_handle"], cfg["bot_language"],
                    cfg["bot_audience"], cfg["alert_frequency"], cfg["alerts_enabled"]))
    return {"challenge": challenge, "expires_in_seconds": 600, "status": "pending"}


def confirm(challenge: str, phone: str, verified_at: int, event_id: str, signature: str) -> str:
    key = verifier_key()
    now = int(time.time())
    if ((not PHONE.fullmatch(phone) and not phone.startswith("tg:"))
            or not 1 <= len(event_id) <= 120
            or not isinstance(verified_at, int) or abs(now - verified_at) > 300):
        raise HTTPException(status_code=403, detail="Prueba de canal inválida")
    message = f"{challenge}\n{phone}\n{verified_at}\n{event_id}".encode()
    expected = hmac.new(key, message, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=403, detail="Prueba de canal inválida")
    claim_code = secrets.token_urlsafe(24)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM farmers WHERE challenge=?", (challenge,)).fetchone()
        if (row is None or row["challenge_expires"] < now
                or row["phone_digest"] != phone_digest(phone)):
            raise HTTPException(status_code=403, detail="Desafío vencido o ya utilizado")
        db.execute("""UPDATE farmers SET verified_at=?, claim_digest=?, claim_expires=?,
                      challenge=NULL, challenge_expires=NULL WHERE id=?""",
                   (now, hashlib.sha256(claim_code.encode()).hexdigest(), now + 600, row["id"]))
    return claim_code


def issue_session(db: sqlite3.Connection, farmer_id: str, ttl: int) -> tuple[str, str]:
    """New independent session (one per device); returns (cookie token, CSRF token)."""
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(24)
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE farmer_id=? AND expires<?", (farmer_id, now))
    db.execute("INSERT INTO sessions(digest, farmer_id, csrf, expires) VALUES(?,?,?,?)",
               (hashlib.sha256(token.encode()).hexdigest(), farmer_id, csrf, now + ttl))
    return token, csrf


def end_sessions(db: sqlite3.Connection, farmer_id: str) -> None:
    db.execute("DELETE FROM sessions WHERE farmer_id=?", (farmer_id,))


def claim(code: str) -> tuple[str, str]:
    if not 20 <= len(code) <= 100:
        raise HTTPException(status_code=403, detail="Código inválido")
    now = int(time.time())
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id FROM farmers WHERE claim_digest=? AND claim_expires>=?",
                         (hashlib.sha256(code.encode()).hexdigest(), now)).fetchone()
        if row is None:
            raise HTTPException(status_code=403, detail="Código vencido o ya utilizado")
        db.execute("UPDATE farmers SET claim_digest=NULL, claim_expires=NULL WHERE id=?", (row["id"],))
        return issue_session(db, row["id"], 86400)


def farmer(token: str | None) -> dict:
    if not token:
        raise HTTPException(status_code=401, detail="Inicia sesión para continuar")
    digest = hashlib.sha256(token.encode()).hexdigest()
    with connect() as db:
        row = db.execute(
            """SELECT f.*, s.csrf AS session_csrf FROM sessions s JOIN farmers f ON f.id = s.farmer_id
               WHERE s.digest=? AND s.expires>=? AND f.verified_at IS NOT NULL""",
            (digest, int(time.time())),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="Sesión no válida")
    account = dict(row)
    account["csrf"] = account.pop("session_csrf")
    return account


def require_csrf(row: dict, value: str | None) -> None:
    if not value or not hmac.compare_digest(row["csrf"], value):
        raise HTTPException(status_code=403, detail="Protección de sesión inválida")


def _normalize_polygon(poly: list[list[float]] | None) -> list[list[float]] | None:
    if not poly or len(poly) < 3:
        return None
    cleaned: list[list[float]] = []
    for pt in poly[:40]:
        if not isinstance(pt, (list, tuple)) or len(pt) < 2:
            continue
        try:
            plat = round(float(pt[0]), 6)
            plon = round(float(pt[1]), 6)
        except (TypeError, ValueError):
            continue
        if -90.0 <= plat <= 90.0 and -180.0 <= plon <= 180.0:
            cleaned.append([plat, plon])
    return cleaned if len(cleaned) >= 3 else None


def _serialize_polygon(poly: list[list[float]] | None) -> str | None:
    normalized = _normalize_polygon(poly)
    return json.dumps(normalized) if normalized is not None else None


def _normalize_planting(data: dict) -> tuple[str | None, int | None]:
    raw_date = data.get("planting_date")
    raw_month = data.get("planting_month")
    if isinstance(raw_date, date):
        return raw_date.isoformat(), raw_date.month
    if isinstance(raw_date, str) and raw_date.strip():
        parsed = date.fromisoformat(raw_date.strip()[:10])
        return parsed.isoformat(), parsed.month
    return None, raw_month


def _row_to_parcel(row: sqlite3.Row) -> dict:
    item = dict(row)
    raw_poly = item.pop("polygon_json", None)
    try:
        item["polygon"] = json.loads(raw_poly) if raw_poly else None
    except (TypeError, ValueError):
        item["polygon"] = None
    if item.get("planting_date") and item.get("planting_month") is None:
        try:
            item["planting_month"] = date.fromisoformat(str(item["planting_date"])[:10]).month
        except ValueError:
            pass
    item.setdefault("planting_date", None)
    return item


def list_parcels(farmer_id: str) -> list[dict]:
    with connect() as db:
        return [_row_to_parcel(row) for row in db.execute(
            "SELECT id,name,lat,lon,current_crop,irrigation,priority,soil_texture,has_livestock,area_ha,planting_month,planting_date,polygon_json "
            "FROM parcels WHERE farmer_id=? ORDER BY rowid", (farmer_id,))]


def add_parcel(farmer_id: str, data: dict) -> dict:
    if not 1 <= len(data["name"].strip()) <= 80:
        raise HTTPException(status_code=422, detail="Ponle un nombre a la parcela")
    normalized_poly = _normalize_polygon(data.get("polygon"))
    poly_json = json.dumps(normalized_poly) if normalized_poly is not None else None
    planting_date_iso, planting_month = _normalize_planting(data)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        count = db.execute("SELECT COUNT(*) FROM parcels WHERE farmer_id=?", (farmer_id,)).fetchone()[0]
        if count >= 20:
            raise HTTPException(status_code=422, detail="Máximo 20 parcelas por cuenta")
        parcel_id = str(uuid4())
        db.execute("""INSERT INTO parcels(id,farmer_id,name,lat,lon,current_crop,irrigation,
                      priority,soil_texture,has_livestock,area_ha,planting_month,planting_date,polygon_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                   (parcel_id, farmer_id, data["name"].strip(), data["lat"], data["lon"],
                    data["current_crop"], data["irrigation"], data["priority"],
                    data["soil_texture"], int(data["has_livestock"]),
                    data.get("area_ha"), planting_month, planting_date_iso, poly_json))
    return {
        "id": parcel_id,
        **{
            **data,
            "name": data["name"].strip(),
            "planting_date": planting_date_iso,
            "planting_month": planting_month,
            "polygon": normalized_poly,
        },
    }


def bot_config(row) -> dict:
    return {
        "preferred_channel": row["preferred_channel"],
        "telegram_handle": row["telegram_handle"],
        "bot_language": row["bot_language"],
        "bot_audience": row["bot_audience"],
        "alert_frequency": row["alert_frequency"],
        "alerts_enabled": bool(row["alerts_enabled"]),
    }


def update_bot_config(farmer_id: str, data: dict) -> dict:
    cfg = _normalize_bot_config(data)
    with connect() as db:
        db.execute("""UPDATE farmers SET preferred_channel=?, telegram_handle=?, bot_language=?,
                      bot_audience=?, alert_frequency=?, alerts_enabled=? WHERE id=?""",
                   (cfg["preferred_channel"], cfg["telegram_handle"], cfg["bot_language"],
                    cfg["bot_audience"], cfg["alert_frequency"], cfg["alerts_enabled"], farmer_id))
    return {**cfg, "alerts_enabled": bool(cfg["alerts_enabled"])}


def get_parcel(farmer_id: str, parcel_id: str) -> dict:
    with connect() as db:
        row = db.execute("SELECT * FROM parcels WHERE farmer_id=? AND id=?", (farmer_id, parcel_id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Parcela no encontrada")
    return _row_to_parcel(row)


def update_parcel(farmer_id: str, parcel_id: str, data: dict) -> dict:
    if not 1 <= len(data["name"].strip()) <= 80:
        raise HTTPException(status_code=422, detail="Ponle un nombre a la parcela")
    normalized_poly = _normalize_polygon(data.get("polygon"))
    poly_json = json.dumps(normalized_poly) if normalized_poly is not None else None
    planting_date_iso, planting_month = _normalize_planting(data)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT id FROM parcels WHERE id=? AND farmer_id=?",
            (parcel_id, farmer_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Parcela no encontrada")
        db.execute(
            """UPDATE parcels
               SET name=?, lat=?, lon=?, current_crop=?, irrigation=?, priority=?,
                   soil_texture=?, has_livestock=?, area_ha=?, planting_month=?, planting_date=?, polygon_json=?
               WHERE id=? AND farmer_id=?""",
            (
                data["name"].strip(),
                data["lat"],
                data["lon"],
                data["current_crop"],
                data["irrigation"],
                data["priority"],
                data["soil_texture"],
                int(data["has_livestock"]),
                data.get("area_ha"),
                planting_month,
                planting_date_iso,
                poly_json,
                parcel_id,
                farmer_id,
            ),
        )
    return {
        "id": parcel_id,
        **{
            **data,
            "name": data["name"].strip(),
            "planting_date": planting_date_iso,
            "planting_month": planting_month,
            "polygon": normalized_poly,
        },
    }


def delete_parcel(farmer_id: str, parcel_id: str) -> None:
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT id FROM parcels WHERE id=? AND farmer_id=?",
            (parcel_id, farmer_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Parcela no encontrada")
        db.execute("DELETE FROM parcels WHERE id=? AND farmer_id=?", (parcel_id, farmer_id))


# Demo presets: one farming landscape per continent (NASA Space Apps is global). Every centre point was
# checked on satellite imagery to fall inside a cultivated field (not a town). Crop, irrigation, soil and
# planting month follow the typical local practice; they are illustrative, not farm records.
DEMO_REGIONS: dict[str, list[dict]] = {
    "andes": [  # South America · Peru (Andean highland + coastal irrigated valley)
        {"name": "Lote Mantaro — Papa", "lat": -11.9658, "lon": -75.2744, "crop": "potato_continuous",
         "irrigation": "rainfed", "priority": "soil_health", "soil": "loam", "livestock": True,
         "area_ha": 2.5, "planting_month": 10},
        {"name": "Valle Piura — Arroz", "lat": -5.1034, "lon": -80.5543, "crop": "rice_continuous",
         "irrigation": "irrigated", "priority": "water", "soil": "clay", "livestock": False,
         "area_ha": 4.0, "planting_month": 1},
    ],
    "great_plains": [  # North America · USA, Kansas
        {"name": "Kansas — Trigo de invierno", "lat": 38.4968, "lon": -98.0100, "crop": "wheat_continuous",
         "irrigation": "rainfed", "priority": "water", "soil": "loam", "livestock": False,
         "area_ha": 16.0, "planting_month": 10},
    ],
    "mediterranean": [  # Europe · Spain, Andalusia
        {"name": "Campiña de Sevilla — Trigo", "lat": 37.45, "lon": -5.65, "crop": "wheat_continuous",
         "irrigation": "rainfed", "priority": "soil_health", "soil": "clay", "livestock": False,
         "area_ha": 10.0, "planting_month": 11},
    ],
    "east_africa": [  # Africa · Kenya, Trans-Nzoia maize belt
        {"name": "Kitale — Maíz", "lat": 1.05, "lon": 34.95, "crop": "maize_continuous",
         "irrigation": "rainfed", "priority": "pest_disruption", "soil": "loam", "livestock": True,
         "area_ha": 2.0, "planting_month": 3},
    ],
    "south_asia": [  # Asia · India, Punjab (kharif rice)
        {"name": "Punjab — Arroz", "lat": 30.804, "lon": 75.6025, "crop": "rice_continuous",
         "irrigation": "irrigated", "priority": "water", "soil": "loam", "livestock": False,
         "area_ha": 3.0, "planting_month": 6},
    ],
    "australia": [  # Oceania · Australia, Darling Downs (Queensland)
        {"name": "Darling Downs — Trigo", "lat": -27.60, "lon": 151.45, "crop": "wheat_continuous",
         "irrigation": "rainfed", "priority": "forage_income", "soil": "clay", "livestock": True,
         "area_ha": 20.0, "planting_month": 5},
    ],
}


def _square_polygon(lat: float, lon: float, area_ha: float) -> list[list[float]]:
    """Square [lat, lon] ring of `area_ha` centred on the point."""
    half = math.sqrt(area_ha * 10000.0) / 2.0
    dlat = half / 111132.0
    dlon = half / (111320.0 * max(0.2, math.cos(math.radians(lat))))
    return [
        [round(lat + dlat, 6), round(lon - dlon, 6)],
        [round(lat + dlat, 6), round(lon + dlon, 6)],
        [round(lat - dlat, 6), round(lon + dlon, 6)],
        [round(lat - dlat, 6), round(lon - dlon, 6)],
    ]


def demo_focus_name(region: str | None) -> str:
    """Name of the parcel the UI should open after seeding `region`."""
    return DEMO_REGIONS.get(region or "andes", DEMO_REGIONS["andes"])[0]["name"]


def seed_demo(farmer_id: str, region: str | None) -> None:
    """Add a demo region's preset parcels to an existing account (idempotent by parcel name)."""
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        _seed_region(db, farmer_id, region)


def _seed_region(db: sqlite3.Connection, farmer_id: str, region: str | None) -> None:
    preset = DEMO_REGIONS.get(region or "andes", DEMO_REGIONS["andes"])
    existing = {row[0] for row in db.execute("SELECT name FROM parcels WHERE farmer_id=?", (farmer_id,))}
    rows = [
        (
            str(uuid4()), farmer_id, p["name"], p["lat"], p["lon"], p["crop"], p["irrigation"],
            p["priority"], p["soil"], int(p["livestock"]), p["area_ha"], p["planting_month"],
            _serialize_polygon(_square_polygon(p["lat"], p["lon"], p["area_ha"])),
        )
        for p in preset
        if p["name"] not in existing
    ]
    # Preset parcels created by an older demo keep their name but may sit on old coordinates
    # (e.g. Mantaro inside Huancayo): move them to the checked farmland location.
    db.executemany(
        "UPDATE parcels SET lat=?, lon=?, polygon_json=?, area_ha=? WHERE farmer_id=? AND name=?",
        [
            (p["lat"], p["lon"], _serialize_polygon(_square_polygon(p["lat"], p["lon"], p["area_ha"])),
             p["area_ha"], farmer_id, p["name"])
            for p in preset
            if p["name"] in existing
        ],
    )
    if rows:
        db.executemany(
            """INSERT INTO parcels(
                   id, farmer_id, name, lat, lon, current_crop, irrigation,
                   priority, soil_texture, has_livestock, area_ha, planting_month, polygon_json
               ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            rows,
        )


def logout(token: str | None) -> None:
    if not token:
        return
    digest = hashlib.sha256(token.encode()).hexdigest()
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE digest=?", (digest,))
