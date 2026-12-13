import secrets
import sqlite3
import string

from fastapi import APIRouter, Depends, HTTPException, Query

from .auth import current_user
from .db import get_db
from .schemas import ZoneCreate, ZoneUpdate

router = APIRouter(prefix="/api/zones", tags=["zones"], dependencies=[Depends(current_user)])

NS_SERVERS = [
    "ns-1536.awsdns-00.co.uk.",
    "ns-0.awsdns-00.com.",
    "ns-1024.awsdns-00.org.",
    "ns-512.awsdns-00.net.",
]
SOA_VALUE = "ns-1536.awsdns-00.co.uk. awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400"


def new_zone_id() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "Z" + "".join(secrets.choice(alphabet) for _ in range(20))


def normalize_zone_name(name: str) -> str:
    return name.strip().lower().rstrip(".")


def zone_row(row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "comment": row["comment"],
        "type": "Private" if row["is_private"] else "Public",
        "record_count": row["record_count"],
        "created_at": row["created_at"],
    }


ZONE_SELECT = """
SELECT z.*, (SELECT COUNT(*) FROM records r WHERE r.zone_id = z.id) AS record_count
FROM hosted_zones z
"""


@router.get("")
def list_zones(
    search: str = "",
    type: str = Query(default="", pattern="^(|Public|Private)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: sqlite3.Connection = Depends(get_db),
):
    where, params = [], []
    if search:
        where.append("(z.name LIKE ? OR z.id LIKE ? OR z.comment LIKE ?)")
        params += [f"%{search}%"] * 3
    if type:
        where.append("z.is_private = ?")
        params.append(1 if type == "Private" else 0)
    clause = f"WHERE {' AND '.join(where)}" if where else ""

    total = db.execute(f"SELECT COUNT(*) FROM hosted_zones z {clause}", params).fetchone()[0]
    rows = db.execute(
        f"{ZONE_SELECT} {clause} ORDER BY z.name LIMIT ? OFFSET ?",
        params + [page_size, (page - 1) * page_size],
    ).fetchall()
    return {"items": [zone_row(r) for r in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/{zone_id}")
def get_zone(zone_id: str, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(f"{ZONE_SELECT} WHERE z.id = ?", (zone_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Hosted zone not found")
    return zone_row(row)


@router.post("", status_code=201)
def create_zone(body: ZoneCreate, db: sqlite3.Connection = Depends(get_db)):
    name = normalize_zone_name(body.name)
    if "." not in name or " " in name:
        raise HTTPException(422, "Invalid domain name")
    if db.execute("SELECT 1 FROM hosted_zones WHERE name = ?", (name,)).fetchone():
        raise HTTPException(409, f"A hosted zone named {name} already exists")

    zone_id = new_zone_id()
    db.execute(
        "INSERT INTO hosted_zones (id, name, comment, is_private) VALUES (?, ?, ?, ?)",
        (zone_id, name, body.comment, int(body.is_private)),
    )
    # Route 53 auto-creates NS and SOA records for every new zone
    db.execute(
        "INSERT INTO records (zone_id, name, type, ttl, value) VALUES (?, ?, 'NS', 172800, ?)",
        (zone_id, name, "\n".join(NS_SERVERS)),
    )
    db.execute(
        "INSERT INTO records (zone_id, name, type, ttl, value) VALUES (?, ?, 'SOA', 900, ?)",
        (zone_id, name, SOA_VALUE),
    )
    db.commit()
    return get_zone(zone_id, db)


@router.patch("/{zone_id}")
def update_zone(zone_id: str, body: ZoneUpdate, db: sqlite3.Connection = Depends(get_db)):
    cur = db.execute("UPDATE hosted_zones SET comment = ? WHERE id = ?", (body.comment, zone_id))
    if cur.rowcount == 0:
        raise HTTPException(404, "Hosted zone not found")
    db.commit()
    return get_zone(zone_id, db)


@router.delete("/{zone_id}", status_code=204)
def delete_zone(zone_id: str, force: bool = False, db: sqlite3.Connection = Depends(get_db)):
    zone = db.execute("SELECT id FROM hosted_zones WHERE id = ?", (zone_id,)).fetchone()
    if not zone:
        raise HTTPException(404, "Hosted zone not found")
    # Like Route 53: a zone can only be deleted once only the default NS/SOA remain
    extra = db.execute(
        "SELECT COUNT(*) FROM records WHERE zone_id = ? AND type NOT IN ('NS','SOA')",
        (zone_id,),
    ).fetchone()[0]
    if extra and not force:
        raise HTTPException(409, "The hosted zone contains records other than the default NS and SOA records")
    db.execute("DELETE FROM hosted_zones WHERE id = ?", (zone_id,))
    db.commit()
