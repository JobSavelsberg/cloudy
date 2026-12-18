# Regenerates the app icon, adaptive/themed Android icons, splash images, favicon,
# the in-app logo mark and assets/logo.svg.
#
#   pip install cairocffi shapely
#   python3 assets/make_icons.py
#
# The mark: a cloud of overlapping flat-topped hexagons with a flat base,
# drawn as one thin outline, with OpenCloud's isometric "Y" floating loose inside.
import math
from pathlib import Path

import cairocffi as cairo
from shapely import affinity
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

ASSETS = Path(__file__).resolve().parent
IMAGES = ASSETS / 'images'

BAND = 0.06  # line weight relative to the mark's width
R = 1 / math.tan(math.radians(60))  # horizontal run per unit of drop on a 60-degree edge

# Y from OpenCloud's own mark: every edge lies on the isometric grid.
Y_POINTS = [(255.98, 342.75), (271.89, 333.57), (271.89, 267.12), (329.08, 234.1), (329.08, 215.78), (313.18, 206.6),
            (255.6, 239.84), (198.83, 207.06), (182.93, 216.24), (182.93, 234.56), (240.12, 267.58), (240.12, 333.59)]
Y_STEM = 271.89 - 240.12
Y_HUB = (255.9, 253.6)  # where the three arms meet

INK = (0x11 / 255, 0x12 / 255, 0x14 / 255)
WHITE = (1.0, 1.0, 1.0)


# Puffs: flat-topped hexagons (centre x, centre y, radius). Where they overlap they leave
# V-shaped notches, which is what makes the outline look fluffy.
PUFFS = [(256, 210, 82), (166, 262, 54), (346, 262, 54)]
BASE = 300  # flat bottom


def flat_hex(cx, cy, r):
    return Polygon([(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in range(0, 360, 60)])


def silhouette() -> Polygon:
    hexes = [flat_hex(*p) for p in PUFFS]
    left = min(PUFFS, key=lambda p: p[0]); right = max(PUFFS, key=lambda p: p[0])
    # Fill the gaps between the puffs' lower halves, from the outer puffs' centres down to the base.
    fill = box(left[0], max(p[1] for p in PUFFS), right[0], BASE)
    return unary_union(hexes + [fill]).intersection(box(0, 0, 1000, BASE))


def logo():
    """The full mark in its own units, plus its width (for scaling)."""
    sil = silhouette()
    minx, _, maxx, _ = sil.bounds
    t = BAND * (maxx - minx)
    inner = sil.buffer(-t, join_style='mitre', mitre_limit=10)
    ring = sil.difference(inner)

    # Y with the same line weight as the outline, its hub on the centre of the big hexagon
    # (like OpenCloud's Y sits in the centre of their hexagon).
    s = t / Y_STEM
    y = affinity.scale(Polygon(Y_POINTS), s, s, origin=Y_HUB)
    big = max(PUFFS, key=lambda p: p[2])
    y = affinity.translate(y, big[0] - Y_HUB[0], big[1] - Y_HUB[1])
    assert inner.exterior.distance(y) > 0.5 * t, 'Y must float free of the outline'

    return unary_union([ring, y]), maxx - minx


def mark(width, cx, cy):
    geom, w = logo()
    s = width / w
    geom = affinity.scale(geom, s, s, origin=(0, 0))
    a, b, c, d = geom.bounds
    return affinity.translate(geom, cx - (a + c) / 2, cy - (b + d) / 2)


def rings(geom):
    for p in (geom.geoms if hasattr(geom, 'geoms') else [geom]):
        for ring in [p.exterior, *p.interiors]:
            yield list(ring.coords)[:-1]


def png(name, size, mark_width, fg, bg=None, radius=0.0):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    if bg:
        if radius:
            r = size * radius
            ctx.new_path()
            ctx.arc(r, r, r, math.pi, 1.5 * math.pi)
            ctx.arc(size - r, r, r, 1.5 * math.pi, 0)
            ctx.arc(size - r, size - r, r, 0, 0.5 * math.pi)
            ctx.arc(r, size - r, r, 0.5 * math.pi, math.pi)
            ctx.close_path()
        else:
            ctx.rectangle(0, 0, size, size)
        ctx.set_source_rgb(*bg)
        ctx.fill()
    if mark_width:
        for pts in rings(mark(mark_width * size, size / 2, size / 2)):
            ctx.move_to(*pts[0])
            for p in pts[1:]:
                ctx.line_to(*p)
            ctx.close_path()
        ctx.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
        ctx.set_source_rgb(*fg)
        ctx.fill()
    surf.write_to_png(str(IMAGES / name))


def svg(path, size, mark_width, fill):
    d = ' '.join('M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + ' Z'
                 for pts in rings(mark(mark_width * size, size / 2, size / 2)))
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">'
                    f'<path fill="{fill}" fill-rule="evenodd" d="{d}"/></svg>\n')


if __name__ == '__main__':
    png('icon.png', 1024, 0.62, WHITE, INK)
    png('android-icon-background.png', 512, 0, WHITE, INK)
    png('android-icon-foreground.png', 512, 0.52, WHITE)   # stays inside the 66/108 safe zone
    png('android-icon-monochrome.png', 432, 0.52, WHITE)
    png('splash-icon.png', 384, 0.94, INK)                 # light splash
    png('splash-icon-dark.png', 384, 0.94, WHITE)          # dark splash
    png('logo-mark.png', 384, 0.94, INK)                   # in-app logo, tinted at runtime
    png('favicon.png', 48, 0.78, WHITE, INK, radius=0.22)
    svg(ASSETS / 'logo.svg', 512, 0.8, '#111214')
