"""Write frontend/public/data/snapshot.json for the landing page (frontend spec section 12).

Run nightly after the update job: `python -m navwatch.export_snapshot`.
"""

from __future__ import annotations

import json
from pathlib import Path

from . import config, db, views

SNAPSHOT_PATH = config.PROJECT_ROOT / "frontend" / "public" / "data" / "snapshot.json"
APP_SNAPSHOT_PATH = SNAPSHOT_PATH.with_name("app-snapshot.json")
MAX_BYTES = 250 * 1024
APP_MAX_BYTES = 400 * 1024


def _write(path: Path, data: dict, limit: int) -> Path:
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    size = len(text.encode("utf-8"))
    if size > limit:
        raise ValueError(f"{path.name} is {size} bytes, over the {limit // 1024} KB budget")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def export(path: Path = SNAPSHOT_PATH, conn=None, app_path: Path | None = None) -> Path:
    """Write the landing snapshot (< 250 KB, bundled) and the app fallback snapshot (fetched only when needed)."""
    own = conn is None
    conn = conn or db.connect()
    try:
        data = views.snapshot(conn)
        app = views.app_snapshot(conn)
    finally:
        if own:
            conn.close()
    _write(app_path or path.with_name("app-snapshot.json"), app, APP_MAX_BYTES)
    return _write(path, data, MAX_BYTES)


def main() -> None:
    """CLI entry point."""
    p = export()
    a = p.with_name("app-snapshot.json")
    print(f"Wrote {p} ({p.stat().st_size / 1024:.1f} KB) and {a.name} ({a.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
