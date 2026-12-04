"""Administrator API: security overview, access logs, user management and IP blocking.

Every route requires an administrator (role-based access through `require_admin`). Every change
an admin makes is recorded in `security_events` as type "admin_action".
"""
import re
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

import security_layer

USER_FIELDS = {"_id": 0, "id": 1, "name": 1, "email": 1, "role": 1, "isAdmin": 1, "disabled": 1,
               "lastLoginAt": 1, "lockedUntil": 1, "createdAt": 1, "authProvider": 1}


class BlockRequest(BaseModel):
    ip: str
    minutes: int = 60
    reason: str = ""


class AdminFlag(BaseModel):
    isAdmin: bool


def build_admin_router(db, require_admin, public_document):
    router = APIRouter(prefix="/api/admin")

    def record(admin, action, target):
        db.security_events.insert_one({"type": "admin_action", "reason": action[:300], "target": str(target)[:200],
                                       "user_id": admin["id"], "email": admin.get("email"),
                                       "created_at": datetime.now(timezone.utc)})

    def limit_of(value, default=100):
        return max(1, min(int(value or default), 500))

    @router.get("/overview")
    def overview(token: str):
        require_admin(token)
        since = datetime.now(timezone.utc).timestamp() - 24 * 3600
        since_dt = datetime.fromtimestamp(since, timezone.utc)
        roles = {item["_id"] or "unknown": item["count"] for item in db.users.aggregate([{"$group": {"_id": "$role", "count": {"$sum": 1}}}])}
        events = {item["_id"]: item["count"] for item in db.security_events.aggregate([
            {"$match": {"created_at": {"$gte": since_dt}}}, {"$group": {"_id": "$type", "count": {"$sum": 1}}}])}
        return {
            "users": roles, "admins": db.users.count_documents({"isAdmin": True}),
            "disabled_users": db.users.count_documents({"disabled": True}),
            "locked_users": db.users.count_documents({"lockedUntil": {"$gt": datetime.now(timezone.utc)}}),
            "active_sessions": db.sessions.count_documents({"expiresAt": {"$gt": datetime.now(timezone.utc)}}),
            "security_events_24h": events,
            "blocked_ips": db.blocked_ips.count_documents({"until": {"$gt": datetime.now(timezone.utc)}}),
            "requests_24h": db.access_logs.count_documents({"created_at": {"$gte": since_dt}}),
        }

    @router.get("/security-events")
    def security_events(token: str, type: str = "", limit: int = 100):
        require_admin(token)
        query = {"type": type} if type else {}
        return [public_document(e) for e in db.security_events.find(query, {"_id": 0}).sort("created_at", -1).limit(limit_of(limit))]

    @router.get("/access-logs")
    def access_logs(token: str, user: str = "", path: str = "", limit: int = 100):
        require_admin(token)
        query = {}
        if user:
            query["$or"] = [{"user_id": user}, {"email": {"$regex": re.escape(user), "$options": "i"}}]
        if path:
            query["path"] = {"$regex": re.escape(path)}
        return [public_document(e) for e in db.access_logs.find(query, {"_id": 0}).sort("created_at", -1).limit(limit_of(limit))]

    @router.get("/users")
    def users(token: str, q: str = "", limit: int = 200):
        require_admin(token)
        query = {"$or": [{"email": {"$regex": re.escape(q), "$options": "i"}}, {"name": {"$regex": re.escape(q), "$options": "i"}}]} if q else {}
        return [public_document(u) for u in db.users.find(query, USER_FIELDS).sort("createdAt", -1).limit(limit_of(limit, 200))]

    def target_user(user_id, admin):
        user = db.users.find_one({"id": user_id})
        if not user:
            raise HTTPException(status_code=404, detail="User not found.")
        if user_id == admin["id"]:
            raise HTTPException(status_code=400, detail="You can't change your own account here.")
        return user

    @router.post("/users/{user_id}/disable")
    def disable(user_id: str, token: str):
        admin = require_admin(token)
        user = target_user(user_id, admin)
        db.users.update_one({"id": user_id}, {"$set": {"disabled": True}})
        db.sessions.delete_many({"userId": user_id})
        record(admin, "disabled account", user["email"])
        return {"ok": True}

    @router.post("/users/{user_id}/enable")
    def enable(user_id: str, token: str):
        admin = require_admin(token)
        user = target_user(user_id, admin)
        db.users.update_one({"id": user_id}, {"$set": {"disabled": False}})
        record(admin, "enabled account", user["email"])
        return {"ok": True}

    @router.post("/users/{user_id}/unlock")
    def unlock(user_id: str, token: str):
        admin = require_admin(token)
        user = target_user(user_id, admin)
        db.users.update_one({"id": user_id}, {"$set": {"failedLogins": 0}, "$unset": {"lockedUntil": ""}})
        record(admin, "unlocked account", user["email"])
        return {"ok": True}

    @router.post("/users/{user_id}/revoke-sessions")
    def revoke(user_id: str, token: str):
        admin = require_admin(token)
        user = target_user(user_id, admin)
        count = db.sessions.delete_many({"userId": user_id}).deleted_count
        record(admin, f"signed out {count} sessions", user["email"])
        return {"ok": True, "revoked": count}

    @router.post("/users/{user_id}/admin")
    def set_admin(user_id: str, payload: AdminFlag, token: str):
        admin = require_admin(token)
        user = target_user(user_id, admin)
        db.users.update_one({"id": user_id}, {"$set": {"isAdmin": bool(payload.isAdmin)}})
        db.sessions.delete_many({"userId": user_id})    # new permissions apply at next sign-in
        record(admin, "granted admin" if payload.isAdmin else "removed admin", user["email"])
        return {"ok": True}

    @router.get("/blocked-ips")
    def blocked(token: str):
        require_admin(token)
        return [public_document(b) for b in db.blocked_ips.find({"until": {"$gt": datetime.now(timezone.utc)}}, {"_id": 0}).sort("created_at", -1)]

    @router.post("/blocked-ips")
    def block(payload: BlockRequest, token: str):
        admin = require_admin(token)
        ip = payload.ip.strip()
        if not re.fullmatch(r"[0-9a-fA-F:.]{3,45}", ip):
            raise HTTPException(status_code=422, detail="Enter a valid IP address.")
        security_layer.block_ip(ip, minutes=max(1, min(payload.minutes, 60 * 24 * 30)), reason=payload.reason or "blocked by admin", by=admin["email"])
        record(admin, "blocked IP", ip)
        return {"ok": True}

    @router.delete("/blocked-ips/{ip}")
    def unblock(ip: str, token: str):
        admin = require_admin(token)
        security_layer.unblock_ip(ip)
        record(admin, "unblocked IP", ip)
        return {"ok": True}

    return router
