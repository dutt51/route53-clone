import ipaddress
import sqlite3
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query

from .auth import current_user
from .db import get_db
from .schemas import RecordIn, RecordUpdate

router = APIRouter(
    prefix="/api/zones/{zone_id}/records",
    tags=["records"],
    dependencies=[Depends(current_user)],
)


def record_out(row) -> dict:
    return {
        "id": row["id"],
        "zone_id": row["zone_id"],
        "name": row["name"],
        "type": row["type"],
        "ttl": row["ttl"],
        "values": row["value"].split("\n"),
        "routing_policy": row["routing_policy"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_zone_or_404(db, zone_id: str):
    zone = db.execute("SELECT * FROM hosted_zones WHERE id = ?", (zone_id,)).fetchone()
    if not zone:
        raise HTTPException(404, "Hosted zone not found")
    return zone


def full_name(zone_name: str, name: str) -> str:
    name = name.strip().lower().rstrip(".")
    if name in ("", "@"):
        return zone_name
    if name == zone_name or name.endswith("." + zone_name):
        return name
    return f"{name}.{zone_name}"


def validate_values(rtype: str, values: List[str]) -> List[str]:
    values = [v.strip() for v in values if v.strip()]
    if not values:
        raise HTTPException(422, "At least one value is required")
    for v in values:
        try:
            if rtype == "A":
                ipaddress.IPv4Address(v)
            elif rtype == "AAAA":
                ipaddress.IPv6Address(v)
            elif rtype == "MX":
                prio, host = v.split(None, 1)
                int(prio)
                assert host
            elif rtype == "SRV":
                parts = v.split()
                assert len(parts) == 4
                [int(p) for p in parts[:3]]
            elif rtype == "CAA":
                parts = v.split(None, 2)
                assert len(parts) == 3
                int(parts[0])
        except Exception:
            raise HTTPException(422, f"Invalid value for {rtype} record: {v!r}")
    if rtype in ("CNAME", "PTR") and len(values) > 1:
        raise HTTPException(422, f"{rtype} records can only have one value")
    return values


def check_conflicts(db, zone_id, name, rtype, ignore_id=None):
    rows = db.execute(
        "SELECT id, type FROM records WHERE zone_id = ? AND name = ?", (zone_id, name)
    ).fetchall()
    rows = [r for r in rows if r["id"] != ignore_id]
    if any(r["type"] == rtype for r in rows):
        raise HTTPException(409, f"A {rtype} record named {name} already exists")
    if rtype == "CNAME" and rows:
        raise HTTPException(409, "A CNAME record cannot coexist with other records of the same name")
    if rtype != "CNAME" and any(r["type"] == "CNAME" for r in rows):
        raise HTTPException(409, "A CNAME record with this name already exists")


@router.get("")
def list_records(
    zone_id: str,
    search: str = "",
    type: str = "",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: sqlite3.Connection = Depends(get_db),
):
    get_zone_or_404(db, zone_id)
    where, params = ["zone_id = ?"], [zone_id]
    if search:
        where.append("(name LIKE ? OR value LIKE ?)")
        params += [f"%{search}%"] * 2
    if type:
        where.append("type = ?")
        params.append(type.upper())
    clause = " AND ".join(where)
    total = db.execute(f"SELECT COUNT(*) FROM records WHERE {clause}", params).fetchone()[0]
    rows = db.execute(
        f"SELECT * FROM records WHERE {clause} ORDER BY name, type LIMIT ? OFFSET ?",
        params + [page_size, (page - 1) * page_size],
    ).fetchall()
    return {"items": [record_out(r) for r in rows], "total": total, "page": page, "page_size": page_size}


@router.post("", status_code=201)
def create_record(zone_id: str, body: RecordIn, db: sqlite3.Connection = Depends(get_db)):
    zone = get_zone_or_404(db, zone_id)
    if body.type == "SOA":
        raise HTTPException(422, "SOA records are managed automatically")
    name = full_name(zone["name"], body.name)
    values = validate_values(body.type, body.values)
    check_conflicts(db, zone_id, name, body.type)
    cur = db.execute(
        "INSERT INTO records (zone_id, name, type, ttl, value, routing_policy) VALUES (?,?,?,?,?,?)",
        (zone_id, name, body.type, body.ttl, "\n".join(values), body.routing_policy),
    )
    db.commit()
    row = db.execute("SELECT * FROM records WHERE id = ?", (cur.lastrowid,)).fetchone()
    return record_out(row)


@router.get("/{record_id}")
def get_record(zone_id: str, record_id: int, db: sqlite3.Connection = Depends(get_db)):
    row = db.execute(
        "SELECT * FROM records WHERE id = ? AND zone_id = ?", (record_id, zone_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Record not found")
    return record_out(row)


@router.put("/{record_id}")
def update_record(
    zone_id: str, record_id: int, body: RecordUpdate, db: sqlite3.Connection = Depends(get_db)
):
    zone = get_zone_or_404(db, zone_id)
    row = db.execute(
        "SELECT * FROM records WHERE id = ? AND zone_id = ?", (record_id, zone_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Record not found")

    is_default = row["type"] in ("NS", "SOA") and row["name"] == zone["name"]
    new_type = body.type or row["type"]
    new_name = full_name(zone["name"], body.name) if body.name is not None else row["name"]
    if is_default and (new_type != row["type"] or new_name != row["name"]):
        raise HTTPException(422, "The default NS and SOA records cannot be renamed")

    values = validate_values(new_type, body.values) if body.values else row["value"].split("\n")
    if body.type and not body.values:
        values = validate_values(new_type, values)
    check_conflicts(db, zone_id, new_name, new_type, ignore_id=record_id)
    ttl = body.ttl if body.ttl is not None else row["ttl"]
    db.execute(
        """UPDATE records SET name=?, type=?, ttl=?, value=?, updated_at=datetime('now')
           WHERE id=?""",
        (new_name, new_type, ttl, "\n".join(values), record_id),
    )
    db.commit()
    return get_record(zone_id, record_id, db)


@router.delete("/{record_id}", status_code=204)
def delete_record(zone_id: str, record_id: int, db: sqlite3.Connection = Depends(get_db)):
    zone = get_zone_or_404(db, zone_id)
    row = db.execute(
        "SELECT * FROM records WHERE id = ? AND zone_id = ?", (record_id, zone_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Record not found")
    if row["type"] in ("NS", "SOA") and row["name"] == zone["name"]:
        raise HTTPException(422, "The default NS and SOA records cannot be deleted")
    db.execute("DELETE FROM records WHERE id = ?", (record_id,))
    db.commit()
