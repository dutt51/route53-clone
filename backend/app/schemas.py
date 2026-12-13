from typing import List, Literal, Optional

from pydantic import BaseModel, Field

RecordType = Literal["A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA", "SOA"]


class LoginIn(BaseModel):
    username: str
    password: str


class ZoneCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    comment: str = Field(default="", max_length=256)
    is_private: bool = False


class ZoneUpdate(BaseModel):
    comment: str = Field(max_length=256)


class RecordIn(BaseModel):
    name: str = Field(default="", max_length=255)  # "" or "@" = zone apex
    type: RecordType
    ttl: int = Field(default=300, ge=0, le=2147483647)
    values: List[str] = Field(min_length=1)
    routing_policy: str = "Simple"


class RecordUpdate(BaseModel):
    ttl: Optional[int] = Field(default=None, ge=0, le=2147483647)
    values: Optional[List[str]] = Field(default=None, min_length=1)
    name: Optional[str] = None
    type: Optional[RecordType] = None
