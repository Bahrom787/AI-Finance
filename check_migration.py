"""Temporary check of migration 0003: old app writes real data, then backup, refusal, upgrade, rollback, restore."""
import json, os, pathlib, subprocess, sys, time
import httpx, psycopg

TAG = os.environ["PG_IMAGE"]
BASE = "postgres:postgres@localhost:5432"
OLD, NEW = pathlib.Path("old/backend").resolve(), pathlib.Path("backend").resolve()
H = {"X-Requested-With": "smart-finance"}
TABLES = ("users", "wallets", "categories", "exchange_rates", "transactions", "budgets", "goals", "recurring_rules")
fails = []

def ok(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name, extra, flush=True)
    if not cond: fails.append(name)

def url(db): return f"postgresql://{BASE}/{db}"
def sql(db, q):
    with psycopg.connect(url(db), autocommit=True) as c:
        cur = c.execute(q)
        return cur.fetchall() if cur.description else None
def make(db): sql("postgres", f'CREATE DATABASE "{db}"')
def env(db, **kw):
    e = {k: v for k, v in os.environ.items() if k != "MIGRATION_CONFIRMED"}
    return {**e, "DATABASE_URL": url(db), "JWT_SECRET": "check-only-secret-value-long-enough-123", "RATE_LIMIT_AUTH_PER_MINUTE": "100", **kw}
def alembic(root, db, *a, **kw):
    return subprocess.run([sys.executable, "-m", "alembic", *a], cwd=root, env=env(db, **kw), capture_output=True, text=True)
def pg(tool, *a, **kw):
    return subprocess.run(["docker", "run", "--rm", "-i", "--network", "host", TAG, tool, *a], capture_output=True, **kw)
def snap(db):
    return {t: sql(db, f"SELECT to_jsonb(t) - 'transfer_id' FROM {t} t ORDER BY to_jsonb(t)->>'id'") for t in TABLES}
def version(db): return sql(db, "SELECT version_num FROM alembic_version")[0][0]

class App:
    def __init__(self, root, db, **kw):
        self.p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", "8009"], cwd=root, env=env(db, **kw),
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    def up(self):
        for _ in range(60):
            if self.p.poll() is not None: return False
            try:
                if httpx.get("http://127.0.0.1:8009/api/health").status_code == 200: return True
            except httpx.HTTPError: pass
            time.sleep(0.5)
        return False
    def stop(self):
        self.p.terminate(); return self.p.communicate(timeout=20)[0]
def client(): return httpx.Client(base_url="http://127.0.0.1:8009/api", headers=H, timeout=60)
def good(r):
    assert r.status_code < 300, (r.request.url, r.status_code, r.text[:300]); return r.json() if r.content else None

MONTH = "2026-12"
def figures(c):
    out = {"monthly": good(c.get("/analytics/monthly", params={"end": MONTH, "months": 12})), "wallets": good(c.get("/wallets"))}
    for m in ("2026-10", "2026-11", "2026-12"):
        out["cat" + m] = good(c.get("/analytics/by-category", params={"month": m}))
        out["bud" + m] = good(c.get("/budgets", params={"month": m}))
    return out
def same(a, b):  # every figure the old version returned, unchanged (the new one adds fields)
    if isinstance(a, dict): return all(k in b and same(v, b[k]) for k, v in a.items())
    if isinstance(a, list): return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b

print(sql("postgres", "select version()")[0][0])
make("live")
r = alembic(OLD, "live", "upgrade", "head"); ok("old schema 0002 created", r.returncode == 0 and version("live") == "0002", r.stderr[-300:] if r.returncode else "")
app = App(OLD, "live"); assert app.up(), app.stop()
user = {"email": "check@example.com", "password": "Check-2026-pass"}
with client() as demo: good(demo.post("/auth/demo"))
with client() as c:
    good(c.post("/auth/register", json={**user, "name": "Check"}))
    w = {cur: good(c.post("/wallets", json={"name": cur, "currency": cur, "initial_balance": 1000}))["id"] for cur in ("UZS", "USD", "EUR")}
    good(c.put("/rates", json={"currency": "USD", "rate_to_uzs": "12512.345678"}))
    for i in range(60):
        good(c.post("/transactions", json={"wallet_id": w[("UZS", "USD", "EUR")[i % 3]], "kind": "expense" if i % 4 else "income",
             "amount": f"{(i * 37 % 900) + 0.13:.2f}", "date": f"2026-{10 + i % 3}-{1 + i % 28:02d}", "description": f"row {i}"}))
    before_fig = figures(c)
app.stop()
before = snap("live"); print("rows", {t: len(v) for t, v in before.items()})

d = pg("pg_dump", url("live"), "-Fc"); ok("pg_dump", d.returncode == 0, f"{len(d.stdout)} bytes"); dump = d.stdout
make("restore_check"); r = pg("pg_restore", "--no-owner", "--exit-on-error", "-d", url("restore_check"), input=dump)
ok("backup restores into an empty database", r.returncode == 0 and snap("restore_check") == before, r.stderr.decode()[-300:])

app = App(NEW, "live", AUTO_MIGRATE="true"); started = app.up(); log = app.stop()
ok("AUTO_MIGRATE without confirmation refuses, app does not start", not started and "MIGRATION_CONFIRMED=0003" in log)
ok("database untouched after refusal", version("live") == "0002" and snap("live") == before and sql("live", "select to_regclass('rate_history')")[0][0] is None)

t = time.time(); r = alembic(NEW, "live", "upgrade", "head", MIGRATION_CONFIRMED="0003")
ok("migration 0003 applied", r.returncode == 0 and version("live") == "0003", f"{time.time()-t:.1f}s {r.stderr[-300:] if r.returncode else ''}")
ok("every old row unchanged", snap("live") == before)
print("rate_history", sql("live", "select source, count(*) from rate_history group by 1 order by 1"))
app = App(NEW, "live"); assert app.up(), app.stop()
with client() as c:
    good(c.post("/auth/login", json=user)); after = figures(c)
    ok("all totals, balances and budgets equal the old version's", same(before_fig, after))
    if not same(before_fig, after):
        for k in before_fig:
            if not same(before_fig[k], after[k]): print("DIFF", k, json.dumps(before_fig[k])[:700], "\n ->", json.dumps(after[k])[:900])
    good(c.post("/transfers", json={"from_wallet_id": w["USD"], "to_wallet_id": w["UZS"], "amount": 10, "date": "2026-12-20"}))
    ok("a transfer does not change month totals", same(before_fig["monthly"], figures(c)["monthly"]))
app.stop()

r = alembic(NEW, "live", "downgrade", "0002"); ok("rollback to 0002", r.returncode == 0 and version("live") == "0002", r.stderr[-300:] if r.returncode else "")
now = snap("live"); ids = {x[0]["id"] for x in before["transactions"]}
extra = [x for x in now["transactions"] if x[0]["id"] not in ids]
ok("rollback keeps every old row; the transfer stays as 2 plain rows", len(extra) == 2 and all(now[t] == before[t] for t in TABLES if t != "transactions") and [x for x in now["transactions"] if x[0]["id"] in ids] == before["transactions"])
app = App(OLD, "live"); up = app.up()
with client() as c:
    good(c.post("/auth/login", json=user)); figures(c)
app.stop(); ok("old version works after rollback", up)
r = alembic(NEW, "live", "upgrade", "head", MIGRATION_CONFIRMED="0003"); ok("second upgrade", r.returncode == 0 and version("live") == "0003")

sql("live", "DELETE FROM transactions")
make("recovered"); r = pg("pg_restore", "--no-owner", "--exit-on-error", "-d", url("recovered"), input=dump)
ok("restore after damage: identical to the backup", r.returncode == 0 and version("recovered") == "0002" and snap("recovered") == before)
app = App(OLD, "recovered"); up = app.up()
with client() as c:
    good(c.post("/auth/login", json=user)); fig = figures(c)
app.stop(); ok("old version on the restored database shows the same figures", up and fig == before_fig)
r = alembic(NEW, "recovered", "upgrade", "head", MIGRATION_CONFIRMED="0003"); ok("restored copy migrates", r.returncode == 0 and snap("recovered") == before)
print("FAILED:", fails) if fails else print("ALL PASSED"); sys.exit(bool(fails))
