import importlib
import math
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _load_api(data_dir: Path | None = None):
    if data_dir is not None:
        os.environ["DATA_DIR"] = str(data_dir)
    else:
        os.environ.pop("DATA_DIR", None)
    # Ensure a clean import so DATA_DIR is re-read.
    for mod in list(sys.modules):
        if mod == "src.api" or mod.startswith("src.api."):
            del sys.modules[mod]
    import src.api as api  # noqa: WPS433

    importlib.reload(api)
    return api


def test_live():
    api = _load_api()
    with TestClient(api.app) as client:
        r = client.get("/live")
    assert r.status_code == 200
    assert r.json() == {"status": "alive"}


def test_health_healthy():
    api = _load_api()
    with TestClient(api.app) as client:
        r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "healthy"
    assert body["counts"]["h3_blocks"] > 0
    assert body["counts"]["agartala_boundary"] > 0


def test_health_503_when_data_dir_empty(tmp_path: Path):
    api = _load_api(tmp_path)
    with TestClient(api.app, raise_server_exceptions=False) as client:
        r = client.get("/health")
    assert r.status_code == 503
    body = r.json()
    assert body["status"] == "unhealthy"


def test_amenities_invalid_category_returns_422():
    api = _load_api()
    with TestClient(api.app) as client:
        r = client.get("/api/amenities", params={"category": "not_a_category"})
    assert r.status_code == 422
    body = r.json()
    assert "Invalid category" in body["detail"]
    assert "transit" in body["detail"]


def _assert_no_nan(obj):
    if isinstance(obj, float):
        assert not math.isnan(obj)
        assert not math.isinf(obj)
        return
    if isinstance(obj, dict):
        for v in obj.values():
            _assert_no_nan(v)
        return
    if isinstance(obj, list):
        for v in obj:
            _assert_no_nan(v)


def test_h3_blocks_nan_free():
    api = _load_api()
    with TestClient(api.app) as client:
        r = client.get("/api/h3_blocks")
    assert r.status_code == 200
    body = r.json()
    assert isinstance(body, list)
    assert len(body) > 0
    _assert_no_nan(body)
    # spot-check expected keys
    sample = body[0]
    for key in ("h3_index", "centroid_lon", "centroid_lat", "walkability_score", "nearest_name"):
        assert key in sample
