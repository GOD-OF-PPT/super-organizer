#!/usr/bin/env python3
"""
Automated Art Pipeline Post-Processor & Atlas Packer:
1. Slices 20 3x3 white-background AI sprite sheets into 180 isolated items using
   border flood-fill (preserving interior white pixels like white rabbits/cups/mice),
   connected-component clustering into 3x3 Voronoi cells, white-halo erosion, and
   distance-field unified #4A3525 cartoon outline synthesis.
2. Processes 3 illustrative UI assets (UI_01, UI_25, UI_26) with clean cutout + resize.
3. Processes 12 scene backgrounds (BG_01..BG_12) to 1800x2400 WebP in public/assets/backgrounds/.
4. Supports tools/art-pipeline/raw_overrides/<filename> manual overrides.
5. Packs all 8 PixiJS WebP atlases (<= 2048x2048, padding=2, extrude=2) into public/assets/atlases/.
6. Bakes 32x32 binary Alpha Bitmasks (alpha > 30) for all 180 items into src/data/item-bitmasks.json.
"""

from __future__ import annotations

import base64
import json
import math
import pathlib
import sys
from typing import Any

import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[2]
REGISTRY_PATH = ROOT / "src" / "data" / "asset-registry.json"
CACHE_DIR = ROOT / "tools" / "art-pipeline" / ".cache"
RAW_DIR = CACHE_DIR / "raw"
PROC_DIR = CACHE_DIR / "processed"
OVERRIDE_DIR = ROOT / "tools" / "art-pipeline" / "raw_overrides"
BG_OUT_DIR = ROOT / "public" / "assets" / "backgrounds"
ATLAS_OUT_DIR = ROOT / "public" / "assets" / "atlases"
BITMASK_OUT_PATH = ROOT / "src" / "data" / "item-bitmasks.json"

STROKE_RGB = np.array([74, 53, 37], dtype=np.float32)  # #4A3525


def ensure_dirs() -> None:
    for d in [RAW_DIR, PROC_DIR, OVERRIDE_DIR, BG_OUT_DIR, ATLAS_OUT_DIR]:
        d.mkdir(parents=True, exist_ok=True)


HOLLOW_ASSET_IDS = {
    "ITEM_PL_01", "ITEM_PL_02", "ITEM_PL_03", "ITEM_PL_04",  # 4 swim rings
    "ITEM_RB_04", "ITEM_RB_05", "ITEM_RB_06",                # 3 coat hangers
    "ITEM_CMN_55", "ITEM_CMN_57",                            # 2 loop-handle handbags
    "ITEM_RB_20",                                            # handgrip spring loop
    "ITEM_PL_11",                                            # bow headband arch
}


def cutout_white_bg_preserve_interior(
    img_rgb: np.ndarray,
    white_thresh: int = 238,
    sat_thresh: int = 18,
    punch_hollow: bool = False,
) -> np.ndarray:
    """
    Flood-fill from outer borders on near-white pixels while closing tiny 1-2px gaps
    in dark outlines so white interiors (rabbits, white paper cups, white mice) stay opaque.
    Returns RGBA uint8 array.
    """
    h, w, _ = img_rgb.shape
    r = img_rgb[:, :, 0].astype(np.int16)
    g = img_rgb[:, :, 1].astype(np.int16)
    b = img_rgb[:, :, 2].astype(np.int16)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)

    is_near_white = (mn >= white_thresh) & ((mx - mn) <= sat_thresh)
    fg_rough = ~is_near_white

    # Bridge tiny 1px outline gaps before exterior flood-fill
    fg_closed = ndimage.binary_closing(fg_rough, structure=np.ones((3, 3), dtype=bool))

    # Flood-fill background starting strictly from outer border of the cell
    bg_seed = np.zeros((h, w), dtype=bool)
    bg_seed[0, :] = ~fg_closed[0, :]
    bg_seed[-1, :] = ~fg_closed[-1, :]
    bg_seed[:, 0] = ~fg_closed[:, 0]
    bg_seed[:, -1] = ~fg_closed[:, -1]

    bg_mask = ndimage.binary_propagation(bg_seed, mask=~fg_closed)
    fg_mask = ~bg_mask

    # Fill tiny interior pinholes; only punch large pure-white enclosed cavities
    # on explicitly hollow ring/hanger/handle items so white balls/rabbits stay 100% solid.
    filled = ndimage.binary_fill_holes(fg_mask)
    if punch_hollow:
        pure_white_hole = (mn >= 245) & ((mx - mn) <= 8) & filled & (~fg_closed)
        if pure_white_hole.any():
            h_lbl, h_num = ndimage.label(pure_white_hole)
            h_sizes = ndimage.sum(pure_white_hole, h_lbl, range(1, h_num + 1))
            fg_area = max(1, int(filled.sum()))
            punch_mask = np.zeros_like(filled)
            for idx_h, sz in enumerate(h_sizes, start=1):
                if sz >= max(120, int(fg_area * 0.015)):
                    punch_mask |= h_lbl == idx_h
            if punch_mask.any():
                punch_mask = ndimage.binary_dilation(punch_mask, iterations=1)
            fg_mask = filled & (~punch_mask)
        else:
            fg_mask = filled
    else:
        fg_mask = filled

    # Remove tiny disconnected speckles (< 0.15% of cell area)
    labeled, num = ndimage.label(fg_mask)
    if num > 1:
        sizes = ndimage.sum(fg_mask, labeled, range(1, num + 1))
        min_area = max(25, int(h * w * 0.0015))
        keep = np.zeros(num + 1, dtype=bool)
        max_idx = int(np.argmax(sizes)) + 1
        for idx_i, sz in enumerate(sizes, start=1):
            if sz >= min_area or idx_i == max_idx:
                keep[idx_i] = True
        fg_mask = keep[labeled]

    # Softly remove white halo on boundary by eroding 1px from fg_mask
    if fg_mask.sum() > 100:
        fg_eroded = ndimage.binary_erosion(fg_mask, iterations=1)
        if fg_eroded.sum() > 40:
            fg_mask = fg_eroded

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = img_rgb
    rgba[:, :, 3] = (fg_mask.astype(np.uint8) * 255)
    return rgba


def apply_unified_stroke_and_fit(
    rgba: np.ndarray,
    target_w: int,
    target_h: int,
    stroke_px: float = 2.6,
    add_stroke: bool = True,
) -> Image.Image:
    """
    Crop tight to foreground, resize into (target_w - pad*2, target_h - pad*2),
    synthesize crisp anti-aliased #4A3525 outer contour stroke, and center on exact canvas.
    """
    alpha = rgba[:, :, 3]
    ys, xs = np.nonzero(alpha > 20)
    if len(xs) == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    cropped = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")

    margin = int(math.ceil(stroke_px)) + 3 if add_stroke else 3
    avail_w = max(8, target_w - margin * 2)
    avail_h = max(8, target_h - margin * 2)

    scale = min(avail_w / cropped.width, avail_h / cropped.height)
    new_w = max(4, int(round(cropped.width * scale)))
    new_h = max(4, int(round(cropped.height * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ox = (target_w - new_w) // 2
    oy = (target_h - new_h) // 2
    canvas.paste(resized, (ox, oy), resized)

    if not add_stroke:
        return canvas

    arr = np.array(canvas, dtype=np.float32)
    a_bin = arr[:, :, 3] >= 120

    # Euclidean distance outside the object silhouette
    dist = ndimage.distance_transform_edt(~a_bin)
    # Anti-aliased stroke band from 0 .. stroke_px
    stroke_alpha = np.clip((stroke_px + 0.6 - dist) / 1.2, 0.0, 1.0)

    # Composite original RGBA over the uniform #4A3525 outer stroke
    src_a = arr[:, :, 3] / 255.0
    out_a = src_a + stroke_alpha * (1.0 - src_a)
    safe_out_a = np.where(out_a > 1e-5, out_a, 1.0)

    out_rgb = np.zeros_like(arr[:, :, :3])
    for ch in range(3):
        out_rgb[:, :, ch] = (
            arr[:, :, ch] * src_a + STROKE_RGB[ch] * stroke_alpha * (1.0 - src_a)
        ) / safe_out_a

    final = np.zeros((target_h, target_w, 4), dtype=np.uint8)
    final[:, :, :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    final[:, :, 3] = np.clip(np.round(out_a * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(final, mode="RGBA")


def slice_3x3_sheet(sheet_path: pathlib.Path, item_specs: list[dict[str, Any]]) -> list[tuple[str, float]]:
    """
    Smart 3x3 sprite sheet slicer:
    - Uses connected components across the full sheet assigned to nearest of the 9 (row, col)
      cell centers so tall/wide objects protruding slightly past W/3 or H/3 are never clipped.
    - Falls back to padded cell crop if a component merges across two cells.
    Returns list of (assetId, coverage_ratio) for quality inspection.
    """
    assert len(item_specs) == 9, f"Expected 9 item specs, got {len(item_specs)}"
    img = Image.open(sheet_path).convert("RGB")
    rgb = np.array(img)
    h, w, _ = rgb.shape

    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    fg = ~((mn >= 238) & ((mx - mn) <= 18))

    # Slight closing to unite thin detached parts like handles/caps, but keep 3x3 cells separated
    fg_clean = ndimage.binary_closing(fg, structure=np.ones((3, 3), dtype=bool))
    labeled, num = ndimage.label(fg_clean)

    # Cell centers
    cw = w / 3.0
    ch = h / 3.0
    cell_centers = [((c + 0.5) * cw, (r_i + 0.5) * ch) for r_i in range(3) for c in range(3)]
    cell_masks = [np.zeros((h, w), dtype=bool) for _ in range(9)]

    if num > 0:
        slices = ndimage.find_objects(labeled)
        min_area = max(30, int(h * w * 0.00025))
        for comp_idx, slc in enumerate(slices, start=1):
            if slc is None:
                continue
            ys_s, xs_s = slc
            sub = labeled[ys_s, xs_s] == comp_idx
            area = int(sub.sum())
            if area < min_area:
                continue
            bw = xs_s.stop - xs_s.start
            bh = ys_s.stop - ys_s.start
            # Skip huge border/frame artifacts or merged multi-cell blobs (> 45% width or height)
            if bw > w * 0.48 or bh > h * 0.48:
                continue
            cy = (ys_s.start + ys_s.stop) / 2.0
            cx = (xs_s.start + xs_s.stop) / 2.0
            best_cell = min(
                range(9),
                key=lambda k: (cx - cell_centers[k][0]) ** 2 + (cy - cell_centers[k][1]) ** 2,
            )
            cell_masks[best_cell][ys_s, xs_s] |= sub

    report: list[tuple[str, float]] = []
    for idx, spec in enumerate(item_specs):
        row = idx // 3
        col = idx % 3
        mask = cell_masks[idx]
        ys, xs = np.nonzero(mask)

        # Fallback to strict grid cell crop if component merged/missing
        if len(xs) < 60:
            x0 = int(round(col * cw))
            x1 = int(round((col + 1) * cw))
            y0 = int(round(row * ch))
            y1 = int(round((row + 1) * ch))
            # Trim 2% outer margin to avoid neighboring bleed
            pad_x = max(2, int((x1 - x0) * 0.02))
            pad_y = max(2, int((y1 - y0) * 0.02))
            cell_rgb = rgb[y0 + pad_y : y1 - pad_y, x0 + pad_x : x1 - pad_x]
        else:
            pad = 8
            x0 = max(0, int(xs.min()) - pad)
            x1 = min(w, int(xs.max()) + pad + 1)
            y0 = max(0, int(ys.min()) - pad)
            y1 = min(h, int(ys.max()) + pad + 1)
            cell_rgb = rgb[y0:y1, x0:x1].copy()
            # Mask out stray pixels from adjacent cells inside the expanded bbox
            local_keep = ndimage.binary_dilation(mask[y0:y1, x0:x1], iterations=4)
            cell_rgb[~local_keep] = 255

        rgba = cutout_white_bg_preserve_interior(
            cell_rgb, punch_hollow=(spec["assetId"] in HOLLOW_ASSET_IDS)
        )
        cov = float((rgba[:, :, 3] > 20).sum()) / float(max(1, rgba.shape[0] * rgba.shape[1]))
        out_img = apply_unified_stroke_and_fit(
            rgba,
            target_w=spec["width"],
            target_h=spec["height"],
            stroke_px=2.6,
            add_stroke=True,
        )
        out_img.save(PROC_DIR / spec["filename"], "PNG")
        report.append((spec["assetId"], round(cov, 3)))

    return report


def process_single_illustration(raw_path: pathlib.Path, spec: dict[str, Any], add_stroke: bool = True) -> None:
    img = Image.open(raw_path)
    if img.mode == "RGBA":
        arr = np.array(img)
        if (arr[:, :, 3] < 250).sum() > arr.shape[0] * arr.shape[1] * 0.05:
            rgba = arr
        else:
            rgba = cutout_white_bg_preserve_interior(np.array(img.convert("RGB")))
    else:
        rgba = cutout_white_bg_preserve_interior(np.array(img.convert("RGB")))

    out_img = apply_unified_stroke_and_fit(
        rgba,
        target_w=spec["width"],
        target_h=spec["height"],
        stroke_px=2.4,
        add_stroke=add_stroke,
    )
    out_img.save(PROC_DIR / spec["filename"], "PNG")


def process_background(raw_path: pathlib.Path, spec: dict[str, Any], quality: int = 78) -> None:
    """Cover-crop, subtly enhance contrast/richness, and resize background to exact target WebP."""
    img = Image.open(raw_path).convert("RGB")
    tw, th = spec["width"], spec["height"]
    target_ratio = tw / th
    src_ratio = img.width / img.height

    if src_ratio > target_ratio:
        new_w = int(round(img.height * target_ratio))
        x0 = (img.width - new_w) // 2
        img = img.crop((x0, 0, x0 + new_w, img.height))
    elif src_ratio < target_ratio:
        new_h = int(round(img.width / target_ratio))
        y0 = (img.height - new_h) // 2
        img = img.crop((0, y0, img.width, y0 + new_h))

    img = img.resize((tw, th), Image.Resampling.LANCZOS)
    img = ImageEnhance.Contrast(img).enhance(1.06)
    img = ImageEnhance.Color(img).enhance(1.08)
    out_path = BG_OUT_DIR / spec["filename"]
    img.save(out_path, "WEBP", quality=quality, method=6)


def pack_atlas(atlas_name: str, specs: list[dict[str, Any]], padding: int = 2, extrude: int = 2) -> None:
    """Shelf-pack sprites into <= 2048x2048 WebP spritesheet with extrude=2 & PixiJS JSON."""
    loaded: list[tuple[dict[str, Any], Image.Image]] = []
    for sp in specs:
        p = OVERRIDE_DIR / sp["filename"]
        if not p.exists():
            p = PROC_DIR / sp["filename"]
        if not p.exists():
            raise FileNotFoundError(f"Missing processed sprite for {sp['assetId']}: {p}")
        im = Image.open(p).convert("RGBA")
        if im.size != (sp["width"], sp["height"]):
            im = im.resize((sp["width"], sp["height"]), Image.Resampling.LANCZOS)
        loaded.append((sp, im))

    # Sort tallest first for tight shelf packing
    loaded.sort(key=lambda pair: (-pair[1].height, -pair[1].width))

    margin = padding + extrude
    best_layout = None
    best_size = None

    for cand_w in (512, 1024, 2048):
        x = padding
        y = padding
        shelf_h = 0
        placements: list[tuple[dict[str, Any], Image.Image, int, int]] = []
        fits = True
        for sp, im in loaded:
            slot_w = im.width + extrude * 2 + padding
            slot_h = im.height + extrude * 2 + padding
            if x + slot_w > cand_w:
                x = padding
                y += shelf_h
                shelf_h = 0
            if x + slot_w > cand_w or y + slot_h > 2048:
                fits = False
                break
            placements.append((sp, im, x + extrude, y + extrude))
            x += slot_w
            shelf_h = max(shelf_h, slot_h)
        if fits:
            used_h = y + shelf_h
            # Round up to next clean multiple of 64 (or power-of-two <= 2048)
            cand_h = min(2048, max(256, int(math.ceil(used_h / 64.0) * 64)))
            if best_size is None or cand_w * cand_h < best_size[0] * best_size[1]:
                best_size = (cand_w, cand_h)
                best_layout = placements

    assert best_layout is not None and best_size is not None, f"Atlas {atlas_name} exceeded 2048x2048!"

    aw, ah = best_size
    sheet = Image.new("RGBA", (aw, ah), (0, 0, 0, 0))
    frames: dict[str, Any] = {}

    for sp, im, fx, fy in best_layout:
        w, h = im.size
        # Paste extruded edges first (2px border repetition prevents WebGL zoom bleeding)
        if extrude > 0:
            top_strip = im.crop((0, 0, w, 1))
            bot_strip = im.crop((0, h - 1, w, h))
            left_strip = im.crop((0, 0, 1, h))
            right_strip = im.crop((w - 1, 0, w, h))
            for e in range(1, extrude + 1):
                sheet.paste(top_strip, (fx, fy - e))
                sheet.paste(bot_strip, (fx, fy + h - 1 + e))
                sheet.paste(left_strip, (fx - e, fy))
                sheet.paste(right_strip, (fx + w - 1 + e, fy))
            # Corners
            for dx in range(-extrude, 0):
                for dy in range(-extrude, 0):
                    sheet.putpixel((fx + dx, fy + dy), im.getpixel((0, 0)))
                    sheet.putpixel((fx + w - 1 - dx, fy + dy), im.getpixel((w - 1, 0)))
                    sheet.putpixel((fx + dx, fy + h - 1 - dy), im.getpixel((0, h - 1)))
                    sheet.putpixel((fx + w - 1 - dx, fy + h - 1 - dy), im.getpixel((w - 1, h - 1)))

        sheet.paste(im, (fx, fy))
        is_nine_slice = "9-Slice" in str(sp.get("anchorMeta", ""))
        frames[sp["frameName"]] = {
            "frame": {"x": fx, "y": fy, "w": w, "h": h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
            "anchor": {"x": 0, "y": 0} if is_nine_slice else {"x": 0.5, "y": 0.5},
        }

    webp_name = f"{atlas_name}.webp"
    sheet.save(ATLAS_OUT_DIR / webp_name, "WEBP", quality=86, method=6)
    meta_json = {
        "frames": frames,
        "meta": {
            "app": "super-organizer-art-pipeline",
            "version": "2.0",
            "image": webp_name,
            "format": "RGBA8888",
            "size": {"w": aw, "h": ah},
            "scale": "1",
        },
    }
    (ATLAS_OUT_DIR / f"{atlas_name}.json").write_text(
        json.dumps(meta_json, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    kb = (ATLAS_OUT_DIR / webp_name).stat().st_size / 1024.0
    print(f"Packed {atlas_name}: {len(frames)} frames into {aw}x{ah} ({kb:.1f} KB)")


def bake_bitmasks(item_specs: list[dict[str, Any]]) -> None:
    """Bake 32x32 binary Alpha Bitmask (alpha > 30) for all 180 items -> src/data/item-bitmasks.json."""
    out: dict[str, dict[str, Any]] = {}
    for sp in item_specs:
        p = OVERRIDE_DIR / sp["filename"]
        if not p.exists():
            p = PROC_DIR / sp["filename"]
        im = Image.open(p).convert("RGBA").resize((32, 32), Image.Resampling.BILINEAR)
        alpha = np.array(im)[:, :, 3] > 30
        solid_count = int(alpha.sum())
        assert solid_count > 10, f"Bitmask nearly empty for {sp['assetId']} ({solid_count} bits)"
        packed = np.packbits(alpha.reshape(-1), bitorder="little")
        out[sp["frameName"]] = {
            "assetId": sp["assetId"],
            "solidBits": solid_count,
            "bitsB64": base64.b64encode(packed.tobytes()).decode("ascii"),
        }

    BITMASK_OUT_PATH.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Baked {len(out)} item 32x32 Alpha Bitmasks -> {BITMASK_OUT_PATH}")


def main() -> None:
    repack_only = "--repack-only" in sys.argv
    bg_only = "--bg-only" in sys.argv
    ensure_dirs()
    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    assets: list[dict[str, Any]] = registry["assets"]
    by_id = {a["assetId"]: a for a in assets}
    items = [a for a in assets if a["part"] == "item"]
    assert len(items) == 180, f"Expected 180 items, found {len(items)}"

    if not repack_only:
        # 1. Process 12 Backgrounds
        for sp in assets:
            if sp["part"] == "background":
                raw_override = OVERRIDE_DIR / sp["filename"]
                raw_bg = RAW_DIR / f"{sp['assetId']}.png"
                if not raw_bg.exists():
                    raw_bg = RAW_DIR / f"{sp['assetId']}.jpg"
                src = raw_override if raw_override.exists() else raw_bg
                if not src.exists():
                    raise FileNotFoundError(f"Missing raw background for {sp['assetId']}: {raw_bg}")
                process_background(src, sp, quality=78)
                kb = (BG_OUT_DIR / sp["filename"]).stat().st_size / 1024.0
                print(f"Background {sp['assetId']} -> {sp['filename']} ({kb:.1f} KB)")

        if bg_only:
            first_screen_files = [
                ATLAS_OUT_DIR / "atlas_common_ui_vfx.webp",
                ATLAS_OUT_DIR / "atlas_common_items.webp",
                ATLAS_OUT_DIR / "atlas_scene_living_room.webp",
                BG_OUT_DIR / "bg_living_room_base.webp",
            ]
            total_kb = sum(f.stat().st_size for f in first_screen_files) / 1024.0
            print(f"FIRST-SCREEN ASSET BUNDLE TOTAL: {total_kb:.1f} KB ({total_kb / 1024.0:.2f} MB)")
            return

        # 2. Process 3 Illustrative UI sprites (UI_01, UI_25, UI_26)
        for ui_id, add_stroke in [("UI_01", False), ("UI_25", False), ("UI_26", True)]:
            sp = by_id[ui_id]
            raw_override = OVERRIDE_DIR / sp["filename"]
            raw_p = RAW_DIR / f"{ui_id}.png"
            if not raw_p.exists():
                raw_p = RAW_DIR / f"{ui_id}.jpg"
            src = raw_override if raw_override.exists() else raw_p
            if not src.exists():
                raise FileNotFoundError(f"Missing raw UI illustration for {ui_id}: {raw_p}")
            process_single_illustration(src, sp, add_stroke=add_stroke)
            print(f"Processed UI illustration {ui_id} -> {sp['filename']}")

        # 3. Slice 20 3x3 Item Grid Sheets (180 items)
        for batch_idx in range(20):
            batch_specs = items[batch_idx * 9 : (batch_idx + 1) * 9]
            # Support per-item individual raw override in RAW_DIR/<assetId>.png
            sheet_path = RAW_DIR / f"grid_{batch_idx + 1:02d}.png"
            if not sheet_path.exists():
                sheet_path = RAW_DIR / f"grid_{batch_idx + 1:02d}.jpg"
            if not sheet_path.exists():
                raise FileNotFoundError(f"Missing raw 3x3 sheet: {sheet_path}")
            rep = slice_3x3_sheet(sheet_path, batch_specs)
            # Apply any single-item raw patch if present
            for sp in batch_specs:
                single_patch = RAW_DIR / f"{sp['assetId']}.png"
                if single_patch.exists():
                    process_single_illustration(single_patch, sp, add_stroke=True)
            min_cov = min(c for _, c in rep)
            print(f"Sliced grid_{batch_idx + 1:02d}: min_cov={min_cov:.3f} | {[r[0] for r in rep]}")

    # 4. Pack all 8 WebP Atlases
    atlases: dict[str, list[dict[str, Any]]] = {}
    for sp in assets:
        if sp["atlas"]:
            atlases.setdefault(sp["atlas"], []).append(sp)

    assert len(atlases) == 8, f"Expected 8 atlases, got {len(atlases)}"
    for atlas_name, atlas_specs in sorted(atlases.items()):
        pack_atlas(atlas_name, atlas_specs, padding=2, extrude=2)

    # 5. Bake 180 32x32 Alpha Bitmasks
    if not repack_only:
        bake_bitmasks(items)

    # 6. First-screen budget report (ui_vfx + common_items + rooftop_balcony atlas + bg_base)
    first_screen_files = [
        ATLAS_OUT_DIR / "atlas_common_ui_vfx.webp",
        ATLAS_OUT_DIR / "atlas_common_items.webp",
        ATLAS_OUT_DIR / "atlas_scene_living_room.webp",
        BG_OUT_DIR / "bg_living_room_base.webp",
    ]
    total_kb = sum(f.stat().st_size for f in first_screen_files) / 1024.0
    print(f"FIRST-SCREEN ASSET BUNDLE TOTAL: {total_kb:.1f} KB ({total_kb / 1024.0:.2f} MB)")


if __name__ == "__main__":
    main()
