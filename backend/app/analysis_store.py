"""Durable, owner-scoped analysis history in the existing SQLite database."""
import hashlib
import json
from datetime import datetime, timezone
from . import onboarding


def fingerprint(parcel: dict, scenario: dict) -> str:
    return hashlib.sha256(json.dumps({'parcel': parcel, 'scenario': scenario},sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def initialize(db):
    db.executescript('''
      CREATE TABLE IF NOT EXISTS parcel_analyses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
        fingerprint TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        response_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS analyses_lookup ON parcel_analyses(parcel_id,fingerprint,id DESC);
    ''')


def save(parcel: dict, scenario: dict, response: dict) -> str:
    captured_at = datetime.now(timezone.utc).isoformat()
    with onboarding.connect() as db:
        initialize(db)
        db.execute('INSERT INTO parcel_analyses(parcel_id,fingerprint,captured_at,response_json) VALUES (?,?,?,?)',
                   (parcel['id'],fingerprint(parcel,scenario),captured_at,json.dumps(response,ensure_ascii=False)))
    return captured_at


def latest(parcel: dict, scenario: dict) -> dict | None:
    with onboarding.connect() as db:
        initialize(db)
        row=db.execute('SELECT captured_at,response_json FROM parcel_analyses WHERE parcel_id=? AND fingerprint=? ORDER BY id DESC LIMIT 1',
                       (parcel['id'],fingerprint(parcel,scenario))).fetchone()
    if row is None: return None
    response=json.loads(row['response_json'])
    response.update(from_storage=True,persisted_at=row['captured_at'])
    return response
