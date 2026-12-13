#!/usr/bin/env python3
"""Generate 35 pixel-crisp vector UI and VFX assets via SVG + rsvg-convert."""

from __future__ import annotations

import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "tools" / "art-pipeline" / ".cache" / "processed"
SVG_DIR = ROOT / "tools" / "art-pipeline" / ".cache" / "svg"

OUT_DIR.mkdir(parents=True, exist_ok=True)
SVG_DIR.mkdir(parents=True, exist_ok=True)

STROKE = "#4A3525"


def render_svg(filename: str, width: int, height: int, body: str) -> None:
    svg_text = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">{body}</svg>'
    )
    svg_path = SVG_DIR / (pathlib.Path(filename).stem + ".svg")
    png_path = OUT_DIR / filename
    svg_path.write_text(svg_text, encoding="utf-8")
    subprocess.run(
        ["rsvg-convert", "-w", str(width), "-h", str(height), str(svg_path), "-o", str(png_path)],
        check=True,
    )


def main() -> None:
    # UI_02: ui_home_paper_bg.png (512x512)
    grid_lines = []
    for x in range(0, 513, 32):
        grid_lines.append(f'<line x1="{x}" y1="0" x2="{x}" y2="512" stroke="#EDE2CE" stroke-width="2"/>')
    for y in range(0, 513, 32):
        grid_lines.append(f'<line x1="0" y1="{y}" x2="512" y2="{y}" stroke="#EDE2CE" stroke-width="2"/>')
    render_svg(
        "ui_home_paper_bg.png",
        512,
        512,
        '<rect width="512" height="512" fill="#FDF7EB"/>' + "".join(grid_lines),
    )

    # UI_03: ui_chapter_card_frame.png (320x220)
    render_svg(
        "ui_chapter_card_frame.png",
        320,
        220,
        f'''
        <rect x="6" y="8" width="308" height="206" rx="26" fill="#E3D4BC"/>
        <rect x="4" y="4" width="312" height="204" rx="26" fill="#FFFDF7" stroke="{STROKE}" stroke-width="5"/>
        <rect x="16" y="16" width="288" height="180" rx="18" fill="none" stroke="#EFE4D0" stroke-width="3"/>
        ''',
    )

    # UI_04: ui_chapter_lock_icon.png (96x112)
    render_svg(
        "ui_chapter_lock_icon.png",
        96,
        112,
        f'''
        <path d="M26 50 V34 A22 22 0 0 1 70 34 V50" fill="none" stroke="{STROKE}" stroke-width="11" stroke-linecap="round"/>
        <path d="M26 50 V34 A22 22 0 0 1 70 34 V50" fill="none" stroke="#D8CCB8" stroke-width="5" stroke-linecap="round"/>
        <rect x="14" y="46" width="68" height="56" rx="14" fill="#F2C864" stroke="{STROKE}" stroke-width="5"/>
        <rect x="19" y="51" width="58" height="14" rx="7" fill="#FFE49C" opacity="0.7"/>
        <circle cx="48" cy="70" r="8" fill="{STROKE}"/>
        <rect x="44" y="72" width="8" height="16" rx="4" fill="{STROKE}"/>
        ''',
    )

    # UI_05: ui_star_lit.png (64x64)
    star_pts = "32,5 40,21 58,24 45,37 48,55 32,46 16,55 19,37 6,24 24,21"
    render_svg(
        "ui_star_lit.png",
        64,
        64,
        f'''
        <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFE76B"/><stop offset="100%" stop-color="#F5A623"/>
        </linearGradient></defs>
        <polygon points="{star_pts}" fill="url(#sg)" stroke="{STROKE}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="32,12 37,23 48,25 40,33 32,27" fill="#FFF8C9" opacity="0.7"/>
        ''',
    )

    # UI_06: ui_star_empty.png (64x64)
    render_svg(
        "ui_star_empty.png",
        64,
        64,
        f'<polygon points="{star_pts}" fill="#DED5C5" stroke="#9B8B7A" stroke-width="4" stroke-linejoin="round"/>',
    )

    # UI_07: ui_topbar_header_bg.png (128x96)
    render_svg(
        "ui_topbar_header_bg.png",
        128,
        96,
        f'''
        <defs><linearGradient id="tb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFD06E"/><stop offset="100%" stop-color="#F7B84A"/>
        </linearGradient></defs>
        <rect x="0" y="0" width="128" height="91" fill="url(#tb)"/>
        <rect x="0" y="88" width="128" height="8" fill="#D4912F"/>
        ''',
    )

    # UI_08: ui_btn_settings_gear.png (88x88) - crisp white gear with warm brown center ring matching iOS
    teeth = []
    for i in range(8):
        angle = i * 45
        teeth.append(
            f'<rect x="35" y="6" width="18" height="23" rx="6.5" fill="#FFFDF8" stroke="{STROKE}" stroke-width="4.5" transform="rotate({angle} 44 44)"/>'
        )
    render_svg(
        "ui_btn_settings_gear.png",
        88,
        88,
        f'''
        <g>{"".join(teeth)}</g>
        <circle cx="44" cy="44" r="24" fill="#FFFDF8" stroke="{STROKE}" stroke-width="4.5"/>
        <circle cx="44" cy="44" r="11" fill="#A07A54" stroke="{STROKE}" stroke-width="4"/>
        <circle cx="44" cy="44" r="7" fill="#D5B285"/>
        ''',
    )

    # UI_09: ui_box_open_back.png (310x196) - rear interior wall of open cream storage box
    render_svg(
        "ui_box_open_back.png",
        310,
        196,
        f'''
        <path d="M22 14 L288 14 L298 54 L12 54 Z" fill="#EFE6D5" stroke="{STROKE}" stroke-width="5" stroke-linejoin="round"/>
        <polygon points="30,22 280,22 286,52 24,52" fill="#CFC4B2"/>
        <rect x="26" y="42" width="258" height="24" fill="#B9AD9B"/>
        ''',
    )

    # UI_10: ui_box_open_front.png (310x196) - front cream box wall covering sinking items
    render_svg(
        "ui_box_open_front.png",
        310,
        196,
        f'''
        <path d="M12 46 L298 46 L292 174 Q291 186 278 186 L32 186 Q19 186 18 174 Z"
              fill="#FAF5EA" stroke="{STROKE}" stroke-width="5" stroke-linejoin="round"/>
        <rect x="16" y="46" width="278" height="14" rx="5" fill="#F2EAD9" stroke="{STROKE}" stroke-width="4"/>
        <path d="M28 166 L282 166 L278 181 L32 181 Z" fill="#EAE0CE" opacity="0.65"/>
        ''',
    )

    # UI_11: ui_box_packed.png (310x204) - sealed closed cream storage box
    render_svg(
        "ui_box_packed.png",
        310,
        204,
        f'''
        <path d="M16 54 L294 54 L288 182 Q287 194 274 194 L36 194 Q23 194 22 182 Z"
              fill="#FAF5EA" stroke="{STROKE}" stroke-width="5" stroke-linejoin="round"/>
        <rect x="10" y="24" width="290" height="36" rx="10" fill="#F4E9D4" stroke="{STROKE}" stroke-width="5"/>
        <rect x="128" y="22" width="54" height="58" rx="6" fill="#F6C25B" stroke="{STROKE}" stroke-width="4"/>
        <circle cx="155" cy="124" r="34" fill="#7FD88A" stroke="{STROKE}" stroke-width="4.5"/>
        <path d="M139 124 L151 136 L174 111" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        ''',
    )

    # UI_12: ui_box_locked.png (310x196) - dark charcoal closed box with clean tap-to-unlock "+" badge (no ad cam)
    render_svg(
        "ui_box_locked.png",
        310,
        196,
        '''
        <path d="M22 14 L288 14 L298 54 L12 54 Z" fill="#231D1B" stroke="#151110" stroke-width="5" stroke-linejoin="round"/>
        <polygon points="30,22 280,22 286,49 24,49" fill="#1A1514"/>
        <path d="M12 46 L298 46 L292 174 Q291 186 278 186 L32 186 Q19 186 18 174 Z"
              fill="#2E2725" stroke="#151110" stroke-width="5" stroke-linejoin="round"/>
        <rect x="16" y="46" width="278" height="13" rx="4" fill="#241E1C" stroke="#151110" stroke-width="4"/>
        <circle cx="155" cy="142" r="20" fill="#463D39" stroke="#A79E97" stroke-width="3.5"/>
        <path d="M155 132 V152 M145 142 H165" stroke="#EFE7DC" stroke-width="5.5" stroke-linecap="round"/>
        ''',
    )

    # UI_13: ui_box_count_pill.png (136x52) - iOS mint-aqua bottom-straddling progress pill
    render_svg(
        "ui_box_count_pill.png",
        136,
        52,
        f'''
        <rect x="4" y="4" width="128" height="44" rx="11" fill="#9EE3CC" stroke="{STROKE}" stroke-width="4.5"/>
        <rect x="10" y="9" width="116" height="11" rx="5.5" fill="#C4F3E4" opacity="0.72"/>
        ''',
    )

    # UI_14: ui_box_stack_badge.png (72x72)
    render_svg(
        "ui_box_stack_badge.png",
        72,
        72,
        f'''
        <rect x="16" y="12" width="44" height="34" rx="6" fill="#E8D8BE" stroke="{STROKE}" stroke-width="3.5"/>
        <rect x="10" y="24" width="46" height="36" rx="7" fill="#FAF5EA" stroke="{STROKE}" stroke-width="4"/>
        <line x1="12" y1="35" x2="54" y2="35" stroke="{STROKE}" stroke-width="3.5"/>
        ''',
    )

    # UI_15: ui_box_highlight.png (326x212)
    render_svg(
        "ui_box_highlight.png",
        326,
        212,
        '''
        <rect x="8" y="8" width="310" height="196" rx="24" fill="none" stroke="#FFD95A" stroke-width="10" opacity="0.9"/>
        <rect x="14" y="14" width="298" height="184" rx="20" fill="none" stroke="#FFF9D6" stroke-width="4" opacity="0.95"/>
        ''',
    )

    # UI_16: ui_slot_bar_frame.png (320x148)
    render_svg(
        "ui_slot_bar_frame.png",
        320,
        148,
        f'''
        <rect x="5" y="5" width="310" height="138" rx="20" fill="#DCD6CC" stroke="{STROKE}" stroke-width="5"/>
        <rect x="11" y="11" width="298" height="126" rx="15" fill="#CFC8BC"/>
        ''',
    )

    # UI_17: ui_slot_cell_normal.png (120x120)
    render_svg(
        "ui_slot_cell_normal.png",
        120,
        120,
        f'''
        <rect x="4" y="4" width="112" height="112" rx="14" fill="#FDF9EC" stroke="{STROKE}" stroke-width="4"/>
        <rect x="10" y="10" width="100" height="16" rx="8" fill="#F2EAD8" opacity="0.55"/>
        ''',
    )

    # UI_18: ui_slot_cell_danger.png (120x120)
    render_svg(
        "ui_slot_cell_danger.png",
        120,
        120,
        '''
        <rect x="4" y="4" width="112" height="112" rx="14" fill="#FFE8E6" stroke="#E84C3D" stroke-width="6"/>
        <rect x="11" y="11" width="98" height="98" rx="10" fill="none" stroke="#FF9C94" stroke-width="3"/>
        ''',
    )

    # UI_19: ui_slot_category_tip.png (160x68)
    render_svg(
        "ui_slot_category_tip.png",
        160,
        68,
        f'''
        <path d="M18 16 H68 L80 4 L92 16 H142 Q154 16 154 28 V50 Q154 62 142 62 H18 Q6 62 6 50 V28 Q6 16 18 16 Z"
              fill="#FFFFFF" stroke="{STROKE}" stroke-width="4" stroke-linejoin="round"/>
        ''',
    )

    # UI_20: ui_hold_tray_bg.png (280x112)
    render_svg(
        "ui_hold_tray_bg.png",
        280,
        112,
        f'''
        <rect x="5" y="5" width="270" height="102" rx="22" fill="#FFF7E4" fill-opacity="0.93"
              stroke="{STROKE}" stroke-width="4.5" stroke-dasharray="10 6"/>
        ''',
    )

    # UI_21: ui_btn_prop_circle.png (138x138)
    render_svg(
        "ui_btn_prop_circle.png",
        138,
        138,
        f'''
        <defs><linearGradient id="pc" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#9BE5FA"/><stop offset="100%" stop-color="#5EC3E6"/>
        </linearGradient></defs>
        <circle cx="69" cy="72" r="61" fill="#3D2A1C" opacity="0.28"/>
        <circle cx="69" cy="67" r="60" fill="url(#pc)" stroke="{STROKE}" stroke-width="5.5"/>
        <ellipse cx="52" cy="36" rx="24" ry="12" fill="#FFFFFF" opacity="0.45" transform="rotate(-18 52 36)"/>
        ''',
    )

    # UI_22: ui_icon_takeout.png (96x96) - open white 3D box + curved orange up-left arrow matching iOS prop #3
    render_svg(
        "ui_icon_takeout.png",
        96,
        96,
        f'''
        <polygon points="18,46 58,56 80,44 42,36" fill="#DCD4C6" stroke="{STROKE}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="18,46 58,56 56,84 22,74" fill="#FFFDF8" stroke="{STROKE}" stroke-width="4.2" stroke-linejoin="round"/>
        <polygon points="58,56 80,44 76,72 56,84" fill="#ECE4D5" stroke="{STROKE}" stroke-width="4.2" stroke-linejoin="round"/>
        <polygon points="18,46 10,36 42,28 50,37" fill="#FFFDF8" stroke="{STROKE}" stroke-width="3.8" stroke-linejoin="round"/>
        <polygon points="58,56 70,62 88,50 80,44" fill="#FFFDF8" stroke="{STROKE}" stroke-width="3.8" stroke-linejoin="round"/>
        <path d="M58 50 C58 32 48 22 36 22 L42 12 L20 24 L38 40 L37 31 C45 31 48 39 48 52 Z"
              fill="#F59A23" stroke="{STROKE}" stroke-width="4" stroke-linejoin="round"/>
        ''',
    )

    # UI_23: ui_icon_hint.png (96x96)
    render_svg(
        "ui_icon_hint.png",
        96,
        96,
        f'''
        <line x1="58" y1="58" x2="82" y2="82" stroke="{STROKE}" stroke-width="14" stroke-linecap="round"/>
        <line x1="58" y1="58" x2="82" y2="82" stroke="#F4B942" stroke-width="7" stroke-linecap="round"/>
        <circle cx="42" cy="42" r="26" fill="#E2F7FF" stroke="{STROKE}" stroke-width="5.5"/>
        <circle cx="42" cy="42" r="21" fill="none" stroke="#FFD666" stroke-width="5"/>
        <path d="M30 34 A14 14 0 0 1 46 26" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
        ''',
    )

    # UI_24: ui_badge_reward_cam.png (52x52) - sleek dark charcoal circle + pale cream camera matching iOS
    render_svg(
        "ui_badge_reward_cam.png",
        52,
        52,
        '''
        <circle cx="26" cy="26" r="23" fill="#231D1B" stroke="#151110" stroke-width="3"/>
        <rect x="12" y="17" width="19" height="18" rx="4" fill="#EFE7DC"/>
        <polygon points="32,22 41,17 41,35 32,30" fill="#EFE7DC"/>
        <polygon points="19,21 26,26 19,31" fill="#231D1B"/>
        ''',
    )

    # UI_27: ui_box_fill_pill.png (124x46) - coral-orange top-left "装满" quick-fill capsule (clean, no ad cam)
    render_svg(
        "ui_box_fill_pill.png",
        124,
        46,
        f'''
        <rect x="3" y="3" width="118" height="40" rx="20" fill="#E67E45" stroke="{STROKE}" stroke-width="4"/>
        <rect x="9" y="7" width="106" height="10" rx="5" fill="#F6A26E" opacity="0.5"/>
        ''',
    )

    # UI_28: ui_slot_cell_locked.png (120x120) - dark charcoal locked buffer slot cell with clean "+" unlock icon
    render_svg(
        "ui_slot_cell_locked.png",
        120,
        120,
        '''
        <rect x="4" y="4" width="112" height="112" rx="14" fill="#2D2624" stroke="#181311" stroke-width="4.5"/>
        <rect x="10" y="10" width="100" height="14" rx="7" fill="#3C3431" opacity="0.55"/>
        <circle cx="60" cy="60" r="24" fill="#463D39" stroke="#B8AFA6" stroke-width="3.5"/>
        <path d="M60 47 V73 M47 60 H73" stroke="#EFE7DC" stroke-width="6.5" stroke-linecap="round"/>
        ''',
    )

    # UI_29: ui_btn_prop_circle_silver.png (138x138) - cool silver-lavender circular base for Broom prop
    render_svg(
        "ui_btn_prop_circle_silver.png",
        138,
        138,
        f'''
        <defs><linearGradient id="pcs" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#DCE2EC"/><stop offset="100%" stop-color="#BAC3D2"/>
        </linearGradient></defs>
        <circle cx="69" cy="72" r="61" fill="#3D2A1C" opacity="0.28"/>
        <circle cx="69" cy="67" r="60" fill="url(#pcs)" stroke="{STROKE}" stroke-width="5.5"/>
        <ellipse cx="52" cy="36" rx="24" ry="12" fill="#FFFFFF" opacity="0.5" transform="rotate(-18 52 36)"/>
        ''',
    )

    # UI_30: ui_icon_unlock_slot.png (96x96) - tilted golden frame + orange padlock (Bottom Prop #1)
    render_svg(
        "ui_icon_unlock_slot.png",
        96,
        96,
        f'''
        <g transform="rotate(-10 48 48)">
          <rect x="16" y="16" width="64" height="64" rx="12" fill="#FFE066" stroke="{STROKE}" stroke-width="5"/>
          <rect x="24" y="24" width="48" height="48" rx="8" fill="#FFF7CC" stroke="#E8B93A" stroke-width="3"/>
          <path d="M38 46 V37 A10 10 0 0 1 58 37 V46" fill="none" stroke="{STROKE}" stroke-width="8" stroke-linecap="round"/>
          <path d="M38 46 V37 A10 10 0 0 1 58 37 V46" fill="none" stroke="#F8D258" stroke-width="3.5" stroke-linecap="round"/>
          <rect x="33" y="45" width="30" height="22" rx="6" fill="#F59A23" stroke="{STROKE}" stroke-width="4"/>
          <circle cx="48" cy="54" r="3.5" fill="{STROKE}"/>
          <rect x="46.5" y="55" width="3" height="7" rx="1.5" fill="{STROKE}"/>
        </g>
        ''',
    )

    # UI_31: ui_icon_broom.png (96x96) - diagonal cartoon broom matching iOS Bottom Prop #2
    render_svg(
        "ui_icon_broom.png",
        96,
        96,
        f'''
        <g transform="rotate(30 48 48)">
          <rect x="43" y="8" width="10" height="44" rx="5" fill="#C9B29B" stroke="{STROKE}" stroke-width="4.2"/>
          <rect x="36" y="44" width="24" height="11" rx="4.5" fill="#B5A495" stroke="{STROKE}" stroke-width="4.2"/>
          <path d="M34 54 L62 54 L73 84 Q60 90 48 87 Q36 90 23 84 Z"
                fill="#EAE4DF" stroke="{STROKE}" stroke-width="4.5" stroke-linejoin="round"/>
          <line x1="40" y1="62" x2="35" y2="84" stroke="{STROKE}" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="48" y1="62" x2="48" y2="86" stroke="{STROKE}" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="56" y1="62" x2="61" y2="84" stroke="{STROKE}" stroke-width="3.5" stroke-linecap="round"/>
        </g>
        ''',
    )

    # UI_32: ui_icon_unlock_box.png (96x96) - white open 3D box + golden padlock matching iOS Bottom Prop #4
    render_svg(
        "ui_icon_unlock_box.png",
        96,
        96,
        f'''
        <polygon points="18,48 56,58 78,46 42,38" fill="#DCD4C6" stroke="{STROKE}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="18,48 56,58 54,84 22,74" fill="#FFFDF8" stroke="{STROKE}" stroke-width="4.2" stroke-linejoin="round"/>
        <polygon points="56,58 78,46 74,72 54,84" fill="#ECE4D5" stroke="{STROKE}" stroke-width="4.2" stroke-linejoin="round"/>
        <polygon points="18,48 10,38 40,30 48,39" fill="#FFFDF8" stroke="{STROKE}" stroke-width="3.8" stroke-linejoin="round"/>
        <polygon points="56,58 68,63 86,51 78,46" fill="#FFFDF8" stroke="{STROKE}" stroke-width="3.8" stroke-linejoin="round"/>
        <path d="M40 31 V22 A9 9 0 0 1 58 22 V31" fill="none" stroke="{STROKE}" stroke-width="8" stroke-linecap="round"/>
        <path d="M40 31 V22 A9 9 0 0 1 58 22 V31" fill="none" stroke="#FFE27A" stroke-width="3.5" stroke-linecap="round"/>
        <rect x="35" y="30" width="28" height="22" rx="6" fill="#F5A623" stroke="{STROKE}" stroke-width="4"/>
        <circle cx="49" cy="39" r="3.5" fill="{STROKE}"/>
        <rect x="47.5" y="40" width="3" height="6.5" rx="1.5" fill="{STROKE}"/>
        ''',
    )

    # VFX_01: fx_pick_check_green.png (96x96)
    render_svg(
        "fx_pick_check_green.png",
        96,
        96,
        '''
        <circle cx="48" cy="48" r="40" fill="#52C95D" fill-opacity="0.28"/>
        <path d="M22 49 L41 68 L76 28" fill="none" stroke="#2D8B37" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M22 49 L41 68 L76 28" fill="none" stroke="#66E36E" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        ''',
    )

    # VFX_02: fx_pick_glow_ring.png (128x128)
    render_svg(
        "fx_pick_glow_ring.png",
        128,
        128,
        '''
        <defs><radialGradient id="gr">
          <stop offset="55%" stop-color="#FFF5B8" stop-opacity="0"/>
          <stop offset="82%" stop-color="#FFE066" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </radialGradient></defs>
        <circle cx="64" cy="64" r="60" fill="url(#gr)"/>
        ''',
    )

    # VFX_03: fx_star_sparkle.png (64x64)
    render_svg(
        "fx_star_sparkle.png",
        64,
        64,
        '''
        <path d="M32 4 Q35 29 60 32 Q35 35 32 60 Q29 35 4 32 Q29 29 32 4 Z" fill="#FFF7C2"/>
        <circle cx="32" cy="32" r="7" fill="#FFFFFF"/>
        ''',
    )

    # VFX_04..07: 4 confetti colors (32x32)
    confetti_colors = [
        ("fx_confetti_pink.png", "#FF8FB1"),
        ("fx_confetti_yellow.png", "#FFD95A"),
        ("fx_confetti_cyan.png", "#6CE0E8"),
        ("fx_confetti_green.png", "#7FE08A"),
    ]
    for fname, col in confetti_colors:
        render_svg(
            fname,
            32,
            32,
            f'<rect x="5" y="8" width="22" height="16" rx="5" fill="{col}" stroke="{STROKE}" stroke-width="2.5" transform="rotate(-18 16 16)"/>',
        )

    # VFX_08: fx_pack_puff.png (96x96)
    render_svg(
        "fx_pack_puff.png",
        96,
        96,
        '''
        <g fill="#FFFFFF" opacity="0.92">
          <circle cx="34" cy="52" r="22"/>
          <circle cx="58" cy="46" r="24"/>
          <circle cx="48" cy="34" r="18"/>
          <circle cx="64" cy="58" r="16"/>
        </g>
        ''',
    )

    # VFX_09: fx_blocker_outline_pulse.png (128x128)
    render_svg(
        "fx_blocker_outline_pulse.png",
        128,
        128,
        '''
        <defs><radialGradient id="bp">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95"/>
          <stop offset="65%" stop-color="#FFF2A8" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#FFE066" stop-opacity="0"/>
        </radialGradient></defs>
        <circle cx="64" cy="64" r="60" fill="url(#bp)"/>
        ''',
    )

    # VFX_10: fx_hint_spotlight.png (256x256)
    render_svg(
        "fx_hint_spotlight.png",
        256,
        256,
        '''
        <circle cx="128" cy="128" r="108" fill="#FFE770" fill-opacity="0.16" stroke="#FFD23F" stroke-width="12" stroke-dasharray="28 16"/>
        <circle cx="128" cy="128" r="90" fill="none" stroke="#FFFFFF" stroke-width="5" opacity="0.9"/>
        ''',
    )

    # VFX_11: fx_clean_wipe_beam.png (256x1024)
    render_svg(
        "fx_clean_wipe_beam.png",
        256,
        1024,
        '''
        <defs><linearGradient id="wb" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#FFF9D6" stop-opacity="0"/>
          <stop offset="35%" stop-color="#FFE885" stop-opacity="0.72"/>
          <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.98"/>
          <stop offset="65%" stop-color="#FFE885" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#FFF9D6" stop-opacity="0"/>
        </linearGradient></defs>
        <rect x="0" y="0" width="256" height="1024" fill="url(#wb)"/>
        ''',
    )

    # VFX_12: fx_guide_hand.png (128x128)
    render_svg(
        "fx_guide_hand.png",
        128,
        128,
        f'''
        <path d="M40 16 C40 9 52 9 52 16 V54 L62 48 C68 45 74 50 73 56 L82 54 C88 53 93 58 92 64 L98 66 C104 68 106 76 102 84 L92 106 C88 114 78 118 66 118 H46 C34 118 26 108 24 96 L18 70 C16 62 24 56 31 61 L40 68 Z"
              fill="#FFFFFF" stroke="{STROKE}" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="46" cy="20" r="5" fill="#FFE082"/>
        ''',
    )

    print(f"Generated 41 vector UI/VFX PNGs in {OUT_DIR}")


if __name__ == "__main__":
    main()
