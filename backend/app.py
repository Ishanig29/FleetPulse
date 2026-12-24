"""FleetPulse API. All fleet positions and delivery history are SIMULATED."""
import base64, hashlib, hmac, json, math, os, random, sqlite3, time
from typing import Literal
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB = os.getenv("FLEET_DB", "fleet.db")
SECRET = os.getenv("FLEET_SECRET", "dev-only-secret").encode()
FLOW = {"assigned": {"picked_up"}, "picked_up": {"in_transit"},
        "in_transit": {"delivered", "failed"}, "delivered": set(), "failed": set()}

def q(sql, args=()):
    con = sqlite3.connect(DB, timeout=10); con.row_factory = sqlite3.Row
    with con:
        rows = [dict(r) for r in con.execute(sql, args)]
    con.close()
    return rows

def pw(p): return hashlib.pbkdf2_hmac("sha256", p.encode(), SECRET, 100_000).hex()

def features(km, hour, rain):
    return [1, km / 30, 1 if hour in (8, 9, 10, 17, 18, 19) else 0, rain]

def train():
    """Logistic regression fitted on simulated history."""
    r = random.Random(7); data = []
    for _ in range(600):
        x = features(r.uniform(2, 30), r.randrange(7, 21), int(r.random() < .3))
        p = 1 / (1 + math.exp(-(-2.5 + 2 * x[1] + 1.4 * x[2] + 1.6 * x[3])))
        data.append((x, int(r.random() < p)))
    w = [0.0] * 4
    for _ in range(300):
        g = [0.0] * 4
        for x, y in data:
            e = 1 / (1 + math.exp(-sum(a * b for a, b in zip(w, x)))) - y
            g = [gi + e * xi for gi, xi in zip(g, x)]
        w = [wi - gi / len(data) for wi, gi in zip(w, g)]
    return w

W = train()
def risk(km, hour, rain):
    return round(1 / (1 + math.exp(-sum(a * b for a, b in zip(W, features(km, hour, rain))))), 2)

def seed():
    con = sqlite3.connect(DB)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, role TEXT, password TEXT, lat REAL, lng REAL);
    CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY, driver_id INTEGER REFERENCES users(id), customer TEXT, address TEXT, km REAL, hour INTEGER, rain INTEGER, status TEXT);
    CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY, delivery_id INTEGER REFERENCES deliveries(id), kind TEXT, note TEXT, created REAL);
    """)
    if not con.execute("SELECT 1 FROM users").fetchone():
        users = [(1, "admin@fleet.demo", "Ops Admin", "admin", None, None),
                 (2, "asha@fleet.demo", "Asha Verma", "driver", 22.7533, 75.8937),
                 (3, "ravi@fleet.demo", "Ravi Patel", "driver", 22.7196, 75.8577),
                 (4, "meera@fleet.demo", "Meera Joshi", "driver", 22.6920, 75.8680)]
        for i, e, n, role, lat, lng in users:
            con.execute("INSERT INTO users VALUES(?,?,?,?,?,?,?)", (i, e, n, role, pw("demo1234"), lat, lng))
        areas = ["Vijay Nagar", "Palasia", "Rajwada", "Bhawarkua", "Rau", "Super Corridor"]
        r = random.Random(3)
        for i in range(12):
            con.execute("INSERT INTO deliveries VALUES(?,?,?,?,?,?,?,?)",
                (i + 1, 2 + i % 3, f"Demo Customer {i + 1}", areas[i % 6] + ", Indore", round(r.uniform(2, 25), 1),
                 r.randrange(8, 20), int(r.random() < .3), ["assigned", "picked_up", "in_transit", "delivered"][i % 4]))
    con.commit(); con.close()

seed()
app = FastAPI(title="FleetPulse")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def sign(body): return hmac.new(SECRET, body.encode(), "sha256").hexdigest()

def user(authorization: str = Header("")):
    try:
        body, sig = authorization.removeprefix("Bearer ").split(".")
        if not hmac.compare_digest(sig, sign(body)): raise ValueError
        data = json.loads(base64.urlsafe_b64decode(body))
        if data["exp"] < time.time(): raise ValueError
        return data
    except Exception:
        raise HTTPException(401, "Please sign in")

def admin(u=Depends(user)):
    if u["role"] != "admin": raise HTTPException(403, "Admins only")
    return u

class Login(BaseModel):
    email: str = Field(max_length=100)
    password: str = Field(max_length=100)

class Status(BaseModel):
    status: Literal["picked_up", "in_transit", "delivered", "failed"]

class Incident(BaseModel):
    kind: Literal["traffic", "breakdown", "customer_unavailable", "damage"]
    note: str = Field(min_length=3, max_length=300)

@app.post("/login")
def login(b: Login):
    rows = q("SELECT * FROM users WHERE email=?", (b.email.strip().lower(),))
    if not rows or not hmac.compare_digest(rows[0]["password"], pw(b.password)):
        raise HTTPException(401, "Wrong email or password")
    u = rows[0]
    body = base64.urlsafe_b64encode(json.dumps({"id": u["id"], "role": u["role"], "exp": time.time() + 28800}).encode()).decode()
    return {"token": f"{body}.{sign(body)}", "role": u["role"], "name": u["name"]}

def deliveries_for(u):
    rows = q("SELECT d.*, u.name driver FROM deliveries d JOIN users u ON u.id=d.driver_id"
             + ("" if u["role"] == "admin" else " WHERE driver_id=?") + " ORDER BY d.id",
             () if u["role"] == "admin" else (u["id"],))
    for d in rows:
        d["risk"] = None if d["status"] in ("delivered", "failed") else risk(d["km"], d["hour"], d["rain"])
    return rows

@app.get("/deliveries")
def deliveries(u=Depends(user)): return deliveries_for(u)

def owned(did, u):
    for d in deliveries_for(u):
        if d["id"] == did: return d
    raise HTTPException(404, "Delivery not found")

@app.patch("/deliveries/{did}")
def update(did: int, b: Status, u=Depends(user)):
    d = owned(did, u)
    if b.status not in FLOW[d["status"]]:
        raise HTTPException(409, f"Cannot move from {d['status']} to {b.status}")
    q("UPDATE deliveries SET status=? WHERE id=?", (b.status, did))
    return owned(did, u)

@app.post("/deliveries/{did}/incidents", status_code=201)
def report(did: int, b: Incident, u=Depends(user)):
    owned(did, u)
    q("INSERT INTO incidents(delivery_id,kind,note,created) VALUES(?,?,?,?)", (did, b.kind, b.note, time.time()))
    return {"ok": True}

@app.get("/dashboard")
def dashboard(u=Depends(admin)):
    ds = deliveries_for(u)
    return {"deliveries": ds,
            "vehicles": q("SELECT name,lat,lng FROM users WHERE role='driver'"),
            "incidents": q("SELECT * FROM incidents ORDER BY id DESC LIMIT 10"),
            "counts": {s: sum(d["status"] == s for d in ds) for s in FLOW},
            "high_risk": sum((d["risk"] or 0) >= .5 for d in ds)}
