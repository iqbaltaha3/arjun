#!/Users/iqbaltaha3/miniforge3/envs/ml_env/bin/python
"""Populate booth_coords(ac_no, part_no, lat, lon, cluster_lat, cluster_lon, coord_source) in electoral_core.db using GeoNames UP PINs clamped inside Prayaganchal AC polygons."""
from __future__ import annotations

import csv
import io
import json
import math
import sqlite3
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEOJSON_PATH = ROOT / "frontend" / "public" / "maps" / "prayaganchal_acs.geojson"
LOCAL_CORE_DB = ROOT / "data" / "electoral_core.db"
BACKUP_CORE_DB = Path("/Volumes/Backup Plus/arjun_data_40_clean/electoral_core.db")
GEONAMES_ZIP_URL = "https://download.geonames.org/export/zip/IN.zip"


def _point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def point_in_feature(lon: float, lat: float, geom: dict) -> bool:
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon":
        if not coords or not _point_in_ring(lon, lat, coords[0]):
            return False
        for hole in coords[1:]:
            if _point_in_ring(lon, lat, hole):
                return False
        return True
    if gtype == "MultiPolygon":
        for poly in coords:
            if poly and _point_in_ring(lon, lat, poly[0]):
                if not any(_point_in_ring(lon, lat, hole) for hole in poly[1:]):
                    return True
    return False


def feature_centroid_and_bbox(geom: dict) -> tuple[float, float, float, float, float, float]:
    pts: list[tuple[float, float]] = []
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon" and coords:
        pts = [(p[0], p[1]) for p in coords[0]]
    elif gtype == "MultiPolygon":
        # Largest outer ring
        best_ring = max((poly[0] for poly in coords if poly), key=len, default=[])
        pts = [(p[0], p[1]) for p in best_ring]
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    c_lon = sum(lons) / max(1, len(lons))
    c_lat = sum(lats) / max(1, len(lats))
    if not point_in_feature(c_lon, c_lat, geom):
        # Fallback inside bbox grid if concave polygon
        minx, maxx, miny, maxy = min(lons), max(lons), min(lats), max(lats)
        for gx in range(1, 10):
            for gy in range(1, 10):
                tx = minx + (maxx - minx) * gx / 10.0
                ty = miny + (maxy - miny) * gy / 10.0
                if point_in_feature(tx, ty, geom):
                    c_lon, c_lat = tx, ty
                    break
    return c_lat, c_lon, min(lats), max(lats), min(lons), max(lons)


def load_geonames_up() -> tuple[dict[str, tuple[float, float]], dict[str, list[tuple[float, float]]]]:
    print(f"Downloading {GEONAMES_ZIP_URL}...")
    req = urllib.request.Request(GEONAMES_ZIP_URL, headers={"User-Agent": "ArjunBoothAgent/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        zbytes = resp.read()
    pin_pts: dict[str, list[tuple[float, float]]] = defaultdict(list)
    place_pts: dict[str, list[tuple[float, float]]] = defaultdict(list)

    with zipfile.ZipFile(io.BytesIO(zbytes)) as zf:
        txt_name = next((n for n in zf.namelist() if n.endswith("IN.txt")), zf.namelist()[0])
        with zf.open(txt_name) as f:
            reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8"), delimiter="\t")
            for row in reader:
                if len(row) < 11:
                    continue
                pin = row[1].strip()
                place = row[2].strip().lower()
                admin1 = row[4].strip()  # UP is '36'
                try:
                    lat = float(row[9])
                    lon = float(row[10])
                except ValueError:
                    continue
                # Prayaganchal region lies around 24.5..26.5 N, 80.2..83.2 E (plus state 36 check)
                if not (23.8 <= lat <= 27.5 and 79.5 <= lon <= 84.0) and admin1 != "36":
                    continue
                pin_pts[pin].append((lat, lon))
                if place:
                    place_pts[place].append((lat, lon))

    pin_centroids = {
        pin: (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        for pin, pts in pin_pts.items()
    }
    return pin_centroids, place_pts


def populate_db(db_path: Path, ac_geoms: dict[int, dict], ac_meta: dict[int, tuple], pin_centroids: dict[str, tuple[float, float]], place_pts: dict[str, list[tuple[float, float]]]) -> None:
    if not db_path.exists():
        print(f"Skipping missing DB: {db_path}")
        return
    conn = sqlite3.connect(str(db_path))
    conn.execute("DROP TABLE IF EXISTS booth_coords;")
    conn.execute(
        """
        CREATE TABLE booth_coords (
            ac_no INTEGER NOT NULL,
            part_no INTEGER NOT NULL,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            cluster_lat REAL NOT NULL,
            cluster_lon REAL NOT NULL,
            coord_source TEXT NOT NULL,
            PRIMARY KEY (ac_no, part_no)
        );
        """
    )

    rows = conn.execute(
        "SELECT ac_no, part_no, pin_code, block, tehsil, town_village FROM booths ORDER BY ac_no, part_no"
    ).fetchall()

    # Group by (ac_no, cluster_key) so booths at same PIN/cluster spread cleanly inside AC polygon
    assigned: list[tuple[int, int, float, float, str, str]] = []
    src_counts: dict[str, int] = defaultdict(int)
    cluster_buckets: dict[tuple[int, str], list[int]] = defaultdict(list)

    for idx, (ac_no, part_no, pin, block, tehsil, village) in enumerate(rows):
        geom = ac_geoms.get(ac_no)
        c_lat, c_lon, min_lat, max_lat, min_lon, max_lon = ac_meta.get(ac_no, (25.43, 81.84, 24.8, 26.1, 80.5, 83.0))
        chosen_lat, chosen_lon, src, ckey = c_lat, c_lon, "ac_centroid", f"ac_{ac_no}"

        def near_ac(la: float, lo: float) -> bool:
            if geom and point_in_feature(lo, la, geom):
                return True
            return (min_lat - 0.14 <= la <= max_lat + 0.14) and (min_lon - 0.14 <= lo <= max_lon + 0.14)

        pin_s = (pin or "").strip()
        if pin_s in pin_centroids and near_ac(*pin_centroids[pin_s]):
            chosen_lat, chosen_lon = pin_centroids[pin_s]
            src, ckey = "pin_centroid", f"pin_{pin_s}"
        else:
            for cand in ((village or "").strip().lower(), (block or "").strip().lower(), (tehsil or "").strip().lower()):
                if cand and cand in place_pts:
                    hits = [pt for pt in place_pts[cand] if near_ac(pt[0], pt[1])]
                    if hits:
                        chosen_lat = sum(p[0] for p in hits) / len(hits)
                        chosen_lon = sum(p[1] for p in hits) / len(hits)
                        src, ckey = "place_geonames", f"plc_{cand}"
                        break

        # Clamp anchor into AC polygon if near edge
        if geom and not point_in_feature(chosen_lon, chosen_lat, geom):
            # Pull anchor smoothly 65% toward AC interior centroid until inside polygon
            for t in (0.35, 0.65, 0.85, 1.0):
                t_lat = chosen_lat + (c_lat - chosen_lat) * t
                t_lon = chosen_lon + (c_lon - chosen_lon) * t
                if point_in_feature(t_lon, t_lat, geom):
                    chosen_lat, chosen_lon = t_lat, t_lon
                    break

        src_counts[src] += 1
        assigned.append((ac_no, part_no, chosen_lat, chosen_lon, src, ckey))
        cluster_buckets[(ac_no, ckey)].append(idx)

    # Golden-angle deterministic spiral inside AC polygon for co-located booths
    out_rows: list[tuple[int, int, float, float, float, float, str]] = []
    pos_in_bucket: dict[int, tuple[int, int]] = {}
    for _, idxs in cluster_buckets.items():
        total_b = len(idxs)
        for rank, row_idx in enumerate(idxs):
            pos_in_bucket[row_idx] = (rank, total_b)

    golden = 2.399963229728653
    for row_idx, (ac_no, part_no, clat, clon, src, _ckey) in enumerate(assigned):
        rank, total_b = pos_in_bucket[row_idx]
        geom = ac_geoms.get(ac_no)
        c_lat, c_lon, min_lat, max_lat, min_lon, max_lon = ac_meta.get(ac_no, (clat, clon, clat - 0.1, clat + 0.1, clon - 0.1, clon + 0.1))
        span = max(0.015, min(max_lat - min_lat, max_lon - min_lon))
        lat, lon = clat, clon
        if total_b > 1:
            max_r = min(0.022 if src != "ac_centroid" else span * 0.34, 0.0028 * math.sqrt(total_b))
            r = max_r * math.sqrt((rank + 0.5) / total_b)
            ang = rank * golden
            cand_lat = clat + r * math.sin(ang)
            cand_lon = clon + (r * math.cos(ang)) / max(0.5, math.cos(math.radians(clat)))
            if geom and point_in_feature(cand_lon, cand_lat, geom):
                lat, lon = cand_lat, cand_lon
            elif geom:
                # Shrink offset until inside AC polygon
                for scale in (0.6, 0.3, 0.12):
                    tl = clat + (cand_lat - clat) * scale
                    tlo = clon + (cand_lon - clon) * scale
                    if point_in_feature(tlo, tl, geom):
                        lat, lon = tl, tlo
                        break

        out_rows.append((ac_no, part_no, round(lat, 6), round(lon, 6), round(clat, 6), round(clon, 6), src))

    conn.executemany(
        "INSERT INTO booth_coords (ac_no, part_no, lat, lon, cluster_lat, cluster_lon, coord_source) VALUES (?, ?, ?, ?, ?, ?, ?)",
        out_rows,
    )
    conn.execute("CREATE INDEX idx_booth_coords_ac ON booth_coords(ac_no, part_no);")
    conn.commit()
    conn.close()
    print(f"Populated {len(out_rows):,} booth_coords in {db_path} -> {dict(src_counts)}")


def main() -> None:
    gj = json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))
    ac_geoms: dict[int, dict] = {}
    ac_meta: dict[int, tuple] = {}
    for feat in gj.get("features", []):
        ac = int(feat["properties"]["ac_no"])
        geom = feat["geometry"]
        ac_geoms[ac] = geom
        ac_meta[ac] = feature_centroid_and_bbox(geom)

    pin_centroids, place_pts = load_geonames_up()
    print(f"Loaded {len(pin_centroids):,} regional PIN centroids & {len(place_pts):,} place names from GeoNames")
    populate_db(LOCAL_CORE_DB, ac_geoms, ac_meta, pin_centroids, place_pts)
    populate_db(BACKUP_CORE_DB, ac_geoms, ac_meta, pin_centroids, place_pts)


if __name__ == "__main__":
    main()
