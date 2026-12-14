#!/usr/bin/env python3
"""Generate custom 《超级整理师》 vector favicon + multi-size PWA icons & manifest baseline."""

from __future__ import annotations

import hashlib
import json
import pathlib
import subprocess
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
PUBLIC_DIR = ROOT / "public"
ICONS_DIR = PUBLIC_DIR / "icons"
TMP_SVG_DIR = ROOT / "tools" / "art-pipeline" / ".cache" / "svg"

ICONS_DIR.mkdir(parents=True, exist_ok=True)
TMP_SVG_DIR.mkdir(parents=True, exist_ok=True)

STROKE = "#4A3525"


def build_emblem_group() -> str:
    """Central cozy 2.5D organizer box + tucked items + mint checkmark pill + golden sparkles (512x512 space)."""
    return f"""
      <!-- Soft contact shadow beneath organizer box -->
      <ellipse cx="256" cy="410" rx="164" ry="26" fill="#B55F0C" opacity="0.28"/>

      <!-- Open Box Back Wall & Recessed Interior Mouth -->
      <path d="M116 208 L396 208 L412 246 L100 246 Z"
            fill="#F4E5CA" stroke="{STROKE}" stroke-width="14" stroke-linejoin="round"/>
      <rect x="116" y="196" width="280" height="44" rx="12"
            fill="#E3CFAF" stroke="{STROKE}" stroke-width="13" stroke-linejoin="round"/>

      <!-- Tucked Cozy Items Peeking Out of Box Mouth -->
      <!-- 1. Left: Coral-pink cozy plush heart cushion -->
      <g transform="translate(178 186) rotate(-14)">
        <path d="M0 44 C-46 16 -64 -16 -46 -40 C-30 -60 -6 -48 0 -30 C6 -48 30 -60 46 -40 C64 -16 46 16 0 44 Z"
              fill="#FF7870" stroke="{STROKE}" stroke-width="13" stroke-linejoin="round"/>
        <ellipse cx="-18" cy="-22" rx="10" ry="6" transform="rotate(-24 -18 -22)" fill="#FFD3CF" opacity="0.88"/>
      </g>

      <!-- 2. Center: Sky-blue journal & warm yellow star bookmark -->
      <g transform="translate(258 176) rotate(4)">
        <rect x="-42" y="-58" width="84" height="106" rx="16"
              fill="#6BC6EE" stroke="{STROKE}" stroke-width="13" stroke-linejoin="round"/>
        <rect x="-26" y="-42" width="52" height="22" rx="8"
              fill="#FFFDF6" stroke="{STROKE}" stroke-width="8"/>
        <path d="M0 -8 L8 10 L27 12 L13 24 L17 42 L0 33 L-17 42 L-13 24 L-27 12 L-8 10 Z"
              fill="#FFE36E" stroke="{STROKE}" stroke-width="8" stroke-linejoin="round"/>
      </g>

      <!-- 3. Right: Folded mint-green towel & sunny mug handle accent -->
      <g transform="translate(338 192) rotate(13)">
        <rect x="-46" y="-44" width="92" height="86" rx="22"
              fill="#81DBA8" stroke="{STROKE}" stroke-width="13" stroke-linejoin="round"/>
        <path d="M-34 -12 Q0 -26 34 -12" fill="none" stroke="#E7FFF1" stroke-width="9" stroke-linecap="round"/>
        <path d="M-34 10 Q0 -4 34 10" fill="none" stroke="#53B881" stroke-width="8" stroke-linecap="round"/>
      </g>

      <!-- Open Box Front Cream Body -->
      <path d="M98 232 L414 232 L396 382 C394 398 381 410 365 410 L147 410 C131 410 118 398 116 382 Z"
            fill="#FFFDF7" stroke="{STROKE}" stroke-width="15" stroke-linejoin="round"/>

      <!-- Subtle Cream Rim Fold & Depth Shading on Box Front -->
      <rect x="92" y="220" width="328" height="32" rx="14"
            fill="#FFF7E4" stroke="{STROKE}" stroke-width="14" stroke-linejoin="round"/>
      <path d="M124 388 L388 388" stroke="#EBDDC6" stroke-width="10" stroke-linecap="round"/>

      <!-- Front Handle Cutout Slot -->
      <rect x="206" y="282" width="100" height="26" rx="13"
            fill="#DFCCB0" stroke="{STROKE}" stroke-width="11"/>

      <!-- Signature Mint-Aqua Bottom Checkmark Pill Badge -->
      <rect x="174" y="346" width="164" height="68" rx="34"
            fill="#88DDD6" stroke="{STROKE}" stroke-width="13"/>
      <path d="M196 364 L316 364" stroke="#D2FAF6" stroke-width="7" stroke-linecap="round" opacity="0.85"/>
      <path d="M226 381 L248 401 L290 361"
            fill="none" stroke="{STROKE}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>

      <!-- Sparkle Stars (Signifying Sparkling Tidy!) -->
      <g transform="translate(404 114)">
        <path d="M0 -34 Q5 -5 34 0 Q5 5 0 34 Q-5 5 -34 0 Q-5 -5 0 -34 Z"
              fill="#FFF8B8" stroke="{STROKE}" stroke-width="9" stroke-linejoin="round"/>
      </g>
      <g transform="translate(106 122) scale(0.68)">
        <path d="M0 -34 Q5 -5 34 0 Q5 5 0 34 Q-5 5 -34 0 Q-5 -5 0 -34 Z"
              fill="#FFF8B8" stroke="{STROKE}" stroke-width="10" stroke-linejoin="round"/>
      </g>
      <circle cx="430" cy="176" r="10" fill="#FFF8B8" stroke="{STROKE}" stroke-width="6"/>
    """


def build_any_svg() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFD470"/>
      <stop offset="55%" stop-color="#F8AC35"/>
      <stop offset="100%" stop-color="#EA8B1C"/>
    </linearGradient>
    <radialGradient id="sunGlow" cx="0.32" cy="0.22" r="0.72">
      <stop offset="0%" stop-color="#FFF4C2" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#FFF4C2" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Rounded Squircle Badge -->
  <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#bgGrad)" stroke="{STROKE}" stroke-width="18"/>
  <rect x="34" y="34" width="444" height="444" rx="98" fill="url(#sunGlow)"/>
  <rect x="36" y="36" width="440" height="440" rx="96" fill="none" stroke="#FFE9A8" stroke-width="6" opacity="0.65"/>
  {build_emblem_group()}
</svg>
"""


def build_maskable_svg() -> str:
    """Full-bleed warm amber canvas with emblem safely centered inside the W3C 80% maskable safe zone."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bgGradMask" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFD470"/>
      <stop offset="55%" stop-color="#F8AC35"/>
      <stop offset="100%" stop-color="#EA8B1C"/>
    </linearGradient>
    <radialGradient id="sunGlowMask" cx="0.35" cy="0.25" r="0.75">
      <stop offset="0%" stop-color="#FFF4C2" stop-opacity="0.50"/>
      <stop offset="100%" stop-color="#FFF4C2" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" fill="url(#bgGradMask)"/>
  <rect x="0" y="0" width="512" height="512" fill="url(#sunGlowMask)"/>
  <g transform="translate(256 260) scale(0.79) translate(-256 -256)">
    {build_emblem_group()}
  </g>
</svg>
"""


def render_svg_to_png(svg_path: pathlib.Path, png_path: pathlib.Path, size: int) -> None:
    subprocess.run(
        ["rsvg-convert", "-w", str(size), "-h", str(size), str(svg_path), "-o", str(png_path)],
        check=True,
    )


def compute_icon_hash(paths: list[pathlib.Path]) -> str:
    h = hashlib.sha256()
    for p in sorted(paths, key=lambda x: x.name):
        h.update(p.name.encode("utf-8"))
        h.update(p.read_bytes())
    return h.hexdigest()[:8]


def main() -> None:
    any_svg_path = PUBLIC_DIR / "favicon.svg"
    maskable_svg_path = TMP_SVG_DIR / "pwa_icon_maskable.svg"

    any_svg_path.write_text(build_any_svg(), encoding="utf-8")
    maskable_svg_path.write_text(build_maskable_svg(), encoding="utf-8")

    # Render standard "any" PNG icons
    render_svg_to_png(any_svg_path, ICONS_DIR / "icon-512.png", 512)
    render_svg_to_png(any_svg_path, ICONS_DIR / "icon-192.png", 192)
    render_svg_to_png(any_svg_path, ICONS_DIR / "favicon-32x32.png", 32)
    render_svg_to_png(any_svg_path, ICONS_DIR / "favicon-16x16.png", 16)

    # Render full-bleed "maskable" + iOS Apple Touch icons
    render_svg_to_png(maskable_svg_path, ICONS_DIR / "icon-maskable-512.png", 512)
    render_svg_to_png(maskable_svg_path, ICONS_DIR / "icon-maskable-192.png", 192)
    render_svg_to_png(maskable_svg_path, ICONS_DIR / "apple-touch-icon.png", 180)

    # Build multi-resolution favicon.ico (16x16, 32x32, 48x48) from 512px RGBA master
    master = Image.open(ICONS_DIR / "icon-512.png").convert("RGBA")
    ico_path = PUBLIC_DIR / "favicon.ico"
    master.save(ico_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

    hash_inputs = [
        any_svg_path,
        ico_path,
        ICONS_DIR / "icon-192.png",
        ICONS_DIR / "icon-512.png",
        ICONS_DIR / "icon-maskable-192.png",
        ICONS_DIR / "icon-maskable-512.png",
        ICONS_DIR / "apple-touch-icon.png",
        ICONS_DIR / "favicon-32x32.png",
        ICONS_DIR / "favicon-16x16.png",
    ]
    icon_hash = compute_icon_hash(hash_inputs)

    manifest = {
        "id": "/",
        "name": "超级整理师",
        "short_name": "超级整理师",
        "description": "2.5D 微缩房间 · 指尖收纳解压小游戏",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#FDF7EB",
        "theme_color": "#F5A623",
        "icons": [
            {
                "src": f"./icons/icon-192.png?v={icon_hash}",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": f"./icons/icon-512.png?v={icon_hash}",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any",
            },
            {
                "src": f"./icons/icon-maskable-192.png?v={icon_hash}",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "maskable",
            },
            {
                "src": f"./icons/icon-maskable-512.png?v={icon_hash}",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "maskable",
            },
            {
                "src": f"./favicon.svg?v={icon_hash}",
                "sizes": "any",
                "type": "image/svg+xml",
                "purpose": "any",
            },
        ],
    }
    (PUBLIC_DIR / "manifest.webmanifest").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Generated favicon + 7 PWA icons + manifest.webmanifest (iconHash={icon_hash})")


if __name__ == "__main__":
    main()
