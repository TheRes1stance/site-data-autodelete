#!/usr/bin/env python3
"""Builds the extension icons in extension/icons from the SVGs below.

Needs rsvg-convert (librsvg). Run from the repository root:
    python3 tools/icons/generate.py
"""
import os
import subprocess
import tempfile

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'extension', 'icons')

# Tile colour for each toolbar state; '' is the normal icon.
STATES = {
    '': '#4f46e5',            # indigo: site is whitelisted or has nothing to clean
    '_yellow': '#d97706',     # site is on the greylist
    '_red': '#dc2626',        # site is on no list: it will be cleaned
    '_greyscale': '#71717a',  # automatic cleaning is off
}

# A web page whose lower-right corner breaks up into pixels.
MASTER = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
<rect x="4" y="4" width="120" height="120" rx="30" fill="{color}"/>
<path d="M32 28 h46 a8 8 0 0 1 8 8 v24 h-16 v16 h-16 v16 h-22 a8 8 0 0 1 -8 -8 v-48 a8 8 0 0 1 8 -8z" fill="#fff"/>
<rect x="74" y="64" width="16" height="16" rx="3" fill="#fff"/>
<rect x="94" y="48" width="12" height="12" rx="2.5" fill="#fff" opacity=".8"/>
<rect x="58" y="80" width="16" height="16" rx="3" fill="#fff"/>
<rect x="88" y="86" width="12" height="12" rx="2.5" fill="#fff" opacity=".6"/>
</svg>'''

# The same picture drawn on a 16 px grid so the toolbar icon stays crisp.
SMALL = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
<rect x="0" y="0" width="16" height="16" rx="3.5" fill="{color}"/>
<path d="M3 3 h6 v4 h-2 v2 h-2 v3 h-2 z" fill="#fff"/>
<rect x="8" y="8" width="2" height="2" fill="#fff"/>
<rect x="6" y="10" width="2" height="2" fill="#fff"/>
<rect x="11" y="5" width="2" height="2" fill="#fff" opacity=".75"/>
<rect x="10" y="11" width="2" height="2" fill="#fff" opacity=".55"/>
</svg>'''


def render(svg: str, size: int, path: str) -> None:
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg)
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), f.name, '-o', path], check=True)
    os.unlink(f.name)


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    for suffix, color in STATES.items():
        render(SMALL.format(color=color), 16, os.path.join(OUT, f'icon_16{suffix}.png'))
        for size in (32, 48) + ((128,) if suffix == '' else ()):
            render(MASTER.format(color=color), size, os.path.join(OUT, f'icon_{size}{suffix}.png'))
    with open(os.path.join(OUT, 'icon.svg'), 'w') as f:
        f.write(MASTER.format(color=STATES['']) + '\n')


if __name__ == '__main__':
    main()
