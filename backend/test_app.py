import os, tempfile
os.environ["FLEET_DB"] = tempfile.mktemp()
from fastapi.testclient import TestClient
from app import app, risk

c = TestClient(app)
def auth(name):
    r = c.post("/login", json={"email": f"{name}@fleet.demo", "password": "demo1234"})
    return {"Authorization": "Bearer " + r.json()["token"]}

def test_auth_and_roles():
    assert c.get("/dashboard").status_code == 401
    assert c.get("/dashboard", headers=auth("asha")).status_code == 403
    assert c.post("/login", json={"email": "asha@fleet.demo", "password": "no"}).status_code == 401

def test_driver_update_reaches_admin():
    d = auth("asha")
    mine = c.get("/deliveries", headers=d).json()
    assert {x["driver_id"] for x in mine} == {2}
    job = next(x for x in mine if x["status"] == "assigned")
    url = f"/deliveries/{job['id']}"
    assert c.patch(url, json={"status": "delivered"}, headers=d).status_code == 409
    assert c.patch(url, json={"status": "picked_up"}, headers=d).status_code == 200
    assert c.patch(url, json={"status": "in_transit"}, headers=auth("ravi")).status_code == 404
    assert c.post(url + "/incidents", json={"kind": "traffic", "note": "Jam at square"}, headers=d).status_code == 201
    board = c.get("/dashboard", headers=auth("admin")).json()
    assert board["incidents"][0]["delivery_id"] == job["id"]
    assert next(x for x in board["deliveries"] if x["id"] == job["id"])["status"] == "picked_up"

def test_risk_rises_with_bad_conditions():
    assert risk(25, 18, 1) > risk(3, 13, 0)
