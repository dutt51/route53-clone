import secrets
import sqlite3
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException

from .db import get_db, hash_password
from .schemas import LoginIn

router = APIRouter(prefix="/api/auth", tags=["auth"])
SESSION_HOURS = 24 * 7


def current_user(
    authorization: str = Header(default=""), db: sqlite3.Connection = Depends(get_db)
):
    token = authorization.removeprefix("Bearer ").strip()
    row = db.execute(
        """SELECT u.id, u.username, s.expires_at FROM sessions s
           JOIN users u ON u.id = s.user_id WHERE s.token = ?""",
        (token,),
    ).fetchone()
    if not row or row["expires_at"] < datetime.utcnow().isoformat():
        raise HTTPException(401, "Not authenticated")
    return {"id": row["id"], "username": row["username"], "token": token}


@router.post("/login")
def login(body: LoginIn, db: sqlite3.Connection = Depends(get_db)):
    user = db.execute(
        "SELECT * FROM users WHERE username = ?", (body.username,)
    ).fetchone()
    if not user or user["password_hash"] != hash_password(body.password):
        raise HTTPException(401, "Invalid username or password")
    token = secrets.token_urlsafe(32)
    expires = (datetime.utcnow() + timedelta(hours=SESSION_HOURS)).isoformat()
    db.execute(
        "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
        (token, user["id"], expires),
    )
    db.commit()
    return {"token": token, "user": {"username": user["username"]}}


@router.post("/logout", status_code=204)
def logout(user=Depends(current_user), db: sqlite3.Connection = Depends(get_db)):
    db.execute("DELETE FROM sessions WHERE token = ?", (user["token"],))
    db.commit()


@router.get("/me")
def me(user=Depends(current_user)):
    return {"username": user["username"]}
