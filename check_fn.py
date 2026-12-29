import json, pathlib, sys
fn = pathlib.Path(".vercel/output/services/backend/functions/fastapi.func")
cfg = json.loads((fn / ".vc-config.json").read_text())
m = cfg.get("filePathMap") or {}
print({k: (v if k != "environment" else list(v)) for k, v in cfg.items() if k != "filePathMap"})
names = sorted({p.relative_to(fn).parts[0] if len(p.relative_to(fn).parts) == 1 else "/".join(p.relative_to(fn).parts[:3]) for p in fn.rglob("*")} | {"/".join(k.split("/")[:3]) for k in m})
print("TOP", names[:150])
allp = [str(p.relative_to(fn)) for p in fn.rglob("*")] + list(m)
for want in ("fastapi", "sqlalchemy", "psycopg", "psycopg_binary", "argon2", "app/main", "alembic/versions/0002", "alembic.ini"):
    print("RESULT", want, sum(f"/{want}" in "/" + a for a in allp))
