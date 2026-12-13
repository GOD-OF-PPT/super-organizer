#!/usr/bin/env python3
"""Parse docs/asset-manifest.md into single-source-of-truth src/data/asset-registry.json."""

from __future__ import annotations

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
MANIFEST_PATH = ROOT / "docs" / "asset-manifest.md"
OUT_PATH = ROOT / "src" / "data" / "asset-registry.json"

SCENE_MAP = {
    "顶楼阳台": ("rooftop_balcony", "RB"),
    "泳池边": ("poolside", "PL"),
    "学校食堂": ("school_canteen", "CT"),
    "电影院": ("cinema", "CN"),
    "办公区": ("office_zone", "OF"),
    "温馨客厅": ("living_room", "LR"),
}

PREFIX_TO_ATLAS = {
    "CMN": "atlas_common_items",
    "RB": "atlas_scene_rooftop_balcony",
    "PL": "atlas_scene_poolside",
    "CT": "atlas_scene_school_canteen",
    "CN": "atlas_scene_cinema",
    "OF": "atlas_scene_office_zone",
    "LR": "atlas_scene_living_room",
}

PREFIX_TO_SCENE = {
    "CMN": "common",
    "RB": "rooftop_balcony",
    "PL": "poolside",
    "CT": "school_canteen",
    "CN": "cinema",
    "OF": "office_zone",
    "LR": "living_room",
}


def parse_size(raw: str) -> tuple[int, int]:
    m = re.search(r"(\d+)\s*[×xX]\s*(\d+)", raw)
    if not m:
        raise ValueError(f"Cannot parse size from: {raw}")
    return int(m.group(1)), int(m.group(2))


def parse_rotation(raw: str) -> int:
    m = re.search(r"(\d+)", raw)
    return int(m.group(1)) if m else 180


def main() -> None:
    text = MANIFEST_PATH.read_text(encoding="utf-8")
    assets: list[dict] = []

    for line in text.splitlines():
        s = line.strip()
        if not s.startswith("|"):
            continue
        cols = [c.strip() for c in s.strip("|").split("|")]
        if not cols:
            continue

        id_match = re.match(r"^`([A-Z0-9_]+)`$", cols[0])
        if not id_match:
            continue
        asset_id = id_match.group(1)

        if asset_id.startswith("UI_") or asset_id.startswith("VFX_"):
            filename = cols[1].strip("` ")
            atlas = cols[2].strip("` ")
            w, h = parse_size(cols[3])
            anchor_meta = cols[4]
            desc = cols[5]
            assets.append(
                {
                    "assetId": asset_id,
                    "part": "ui" if asset_id.startswith("UI_") else "vfx",
                    "filename": filename,
                    "frameName": pathlib.Path(filename).stem,
                    "atlas": atlas,
                    "width": w,
                    "height": h,
                    "anchorMeta": anchor_meta,
                    "description": desc,
                }
            )
        elif asset_id.startswith("BG_"):
            scene_cn = cols[1]
            filename = cols[2].strip("` ")
            w, h = parse_size(cols[3])
            desc = cols[4]
            scene_id, _ = SCENE_MAP[scene_cn]
            variant = "clean" if "_clean" in filename else "base"
            assets.append(
                {
                    "assetId": asset_id,
                    "part": "background",
                    "sceneId": scene_id,
                    "sceneName": scene_cn,
                    "bgVariant": variant,
                    "filename": filename,
                    "frameName": pathlib.Path(filename).stem,
                    "atlas": None,
                    "width": w,
                    "height": h,
                    "description": desc,
                }
            )
        elif asset_id.startswith("ITEM_"):
            m_prefix = re.match(r"^ITEM_([A-Z]+)_\d{2}$", asset_id)
            assert m_prefix, f"Unexpected item ID: {asset_id}"
            prefix = m_prefix.group(1)
            cat_col = cols[1]
            m_cat = re.match(r"^(.+?)\s*\(`([a-z0-9_]+)`\)$", cat_col)
            assert m_cat, f"Cannot parse category from {cat_col}"
            category_name = m_cat.group(1).strip()
            category_id = m_cat.group(2).strip()
            filename = cols[2].strip("` ")
            w, h = parse_size(cols[3])
            tier = cols[4].strip("` ")
            max_rot = parse_rotation(cols[5])
            collider = cols[6]
            desc = cols[7]
            assets.append(
                {
                    "assetId": asset_id,
                    "part": "item",
                    "sceneGroup": PREFIX_TO_SCENE[prefix],
                    "categoryId": category_id,
                    "categoryName": category_name,
                    "filename": filename,
                    "frameName": pathlib.Path(filename).stem,
                    "atlas": PREFIX_TO_ATLAS[prefix],
                    "width": w,
                    "height": h,
                    "stackTier": tier,
                    "maxRotationDeg": max_rot,
                    "colliderType": collider,
                    "description": desc,
                }
            )

    assert len(assets) == 236, f"Expected 236 assets, parsed {len(assets)}"
    ids = [a["assetId"] for a in assets]
    assert len(ids) == len(set(ids)), "Duplicate asset IDs found!"

    categories: dict[str, dict] = {}
    for a in assets:
        if a["part"] == "item":
            cid = a["categoryId"]
            if cid not in categories:
                categories[cid] = {
                    "categoryId": cid,
                    "displayName": a["categoryName"],
                    "assetIds": [],
                    "frameNames": [],
                }
            categories[cid]["assetIds"].append(a["assetId"])
            categories[cid]["frameNames"].append(a["frameName"])

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": 2,
        "totalAssets": len(assets),
        "totalCategories": len(categories),
        "categories": categories,
        "assets": assets,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Successfully compiled {len(assets)} assets & {len(categories)} categories -> {OUT_PATH}")


if __name__ == "__main__":
    main()
