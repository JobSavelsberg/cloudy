# Regenerates the app icon, adaptive/themed Android icons, splash images, favicon,
# the in-app logo mark, assets/logo.svg and the README logos in docs/.
#
#   nix-shell -p "python3.withPackages(p:[p.cairocffi p.shapely])" --run "python3 assets/make_icons.py"
#
# The mark: a solid, symmetric cloud of three round puffs on a flat base, with
# OpenCloud's isometric "Y" cut out of it, floating in the big puff.
import math
from pathlib import Path

import cairocffi as cairo
from shapely import affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

ASSETS = Path(__file__).resolve().parent
IMAGES = ASSETS / 'images'
DOCS = ASSETS.parent / 'docs'

# Y from OpenCloud's own mark: every edge lies on the isometric grid.
Y_POINTS = [(255.98, 342.75), (271.89, 333.57), (271.89, 267.12), (329.08, 234.1), (329.08, 215.78), (313.18, 206.6),
            (255.6, 239.84), (198.83, 207.06), (182.93, 216.24), (182.93, 234.56), (240.12, 267.58), (240.12, 333.59)]
Y_STEM = 271.89 - 240.12
Y_HUB = (255.9, 253.6)  # where the three arms meet

INK = (0x11 / 255, 0x12 / 255, 0x14 / 255)
WHITE = (1.0, 1.0, 1.0)

# Puffs (centre x, centre y, radius): a big one in the middle, two equal ones either side.
PUFFS = [(180, 280, 58), (256, 225, 92), (332, 280, 58)]
BASE = 338  # flat bottom
Y_AT = (256, 252)  # the Y's hub, a little below the big puff's centre
Y_STROKE = 24 * 0.95  # arm thickness, in the same units as the puffs
Y_GAP = 4  # extra clearance cut around the Y, so it stays crisp when small


def silhouette() -> Polygon:
    left = min(PUFFS, key=lambda p: p[0]); right = max(PUFFS, key=lambda p: p[0])
    circles = [Point(x, y).buffer(r, quad_segs=64) for x, y, r in PUFFS]
    body = unary_union(circles + [box(left[0], min(p[1] for p in PUFFS), right[0], BASE)])
    return body.intersection(box(0, 0, 1000, BASE))


def logo():
    """The full mark in its own units, plus its width (for scaling)."""
    sil = silhouette()
    minx, _, maxx, _ = sil.bounds
    s = Y_STROKE / Y_STEM
    y = affinity.scale(Polygon(Y_POINTS), s, s, origin=Y_HUB)
    y = affinity.translate(y, Y_AT[0] - Y_HUB[0], Y_AT[1] - Y_HUB[1]).buffer(Y_GAP, join_style='mitre')
    assert sil.buffer(-0.5 * Y_STROKE).contains(y), 'Y must float well inside the cloud'
    return sil.difference(y), maxx - minx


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


def svg(path, size, mark_width, fill, tight=False):
    """tight: the viewBox hugs the mark (for the README), else a square canvas."""
    geom = mark(mark_width * size, size / 2, size / 2)
    d = ' '.join('M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z' for pts in rings(geom))
    a, b, c, e = geom.bounds
    view = f'{a:.1f} {b:.1f} {c - a:.1f} {e - b:.1f}' if tight else f'0 0 {size} {size}'
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">'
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
    # README: the bare mark, dark on light GitHub and white on dark
    svg(DOCS / 'logo-light.svg', 512, 0.8, '#111214', tight=True)
    svg(DOCS / 'logo-dark.svg', 512, 0.8, '#ffffff', tight=True)
