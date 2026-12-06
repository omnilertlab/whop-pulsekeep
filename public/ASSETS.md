# PulseKeep — Brand Assets

## The mark (one sentence)

The OmniLertLab Shield (white bell/shield arch, emerald signal dot) with a
heartbeat pulse line that rises into a check/tick through the dot — a verified
win, kept alive.

## Files

| File | Size | Notes |
|---|---|---|
| `icon.svg` | 256 viewBox | Master vector; full mark (arch + chevron + pulse-check + dot) |
| `icon-512.png` | 512 × 512 px | Crisp PNG render of `icon.svg` (app icon / store listing) |
| `favicon.svg` | 256 viewBox | Simplified small-size cut: arch + chevron + dot, no pulse line |
| `favicon-32.png` | 32 × 32 px | PNG render of `favicon.svg` |

## Geometry construction (256-unit viewBox, strict pixel grid)

Four primitives, one consistent stroke width of **20 units**, angles only
**0° / 15° / 45°**, coordinates on whole units. Zero text, zero embedded
rasters, zero filters/masks.

1. **Shield / bell arch** — white stroked path, width 20, round caps:
   `M 56 178 L 56 128 A 72 72 0 0 1 200 128 L 200 178`
   (semicircle r=72 centred (128, 128), straight legs to y=178). Same
   construction as the Shield master in
   `~/workspace/omnilertlab-brand/logo/shield/` (referenced, never copied).
2. **Bottom chevron (the Shield's notch)** — white stroked polyline, width 20,
   round caps/joins: `(56,178) → (128,159) → (200,178)`. Rise 19 over run 72
   = 14.8° ≈ **15°**, matching the master's upward bottom notch.
3. **Pulse-check line** — white stroked polyline, width 20, round caps/joins:
   `(88,122) → (100,122) → (114,136) → (154,96)`. Flat lead-in (0°), a
   45° dip, then a long 45° rise — a heartbeat trace that is also a check/tick
   (short falling arm, long rising arm). The rising arm passes exactly through
   the centre dot: the 45° line through (128,122) is the arm itself.
4. **Signal dot** — emerald circle, centre (128,122), r=14, sitting on the
   check's rising arm at the shield's visual centre. The dot is the only
   coloured element: the verified win.

Canvas: rounded square, `rx=56` (22.5% of 256, per `BRAND_STANDARD.md` §3.1),
fill `#09090B` (PulseKeep canvas, `SPEC.md` §8).

## Colour tokens

| Token | HEX | Use |
|---|---|---|
| Canvas | `#09090B` | Icon background (SPEC §8 obsidian) |
| Primary geometry | `#FFFFFF` | Arch, chevron, pulse-check |
| Emerald (only accent) | `#10B981` | Signal dot — verified wins only |

No other colours. No purple/cyan gradients (SPEC §8).

## 32px legibility check — PASSED (after two revisions)

- **v1** (stroke 16, flat lead-in + deep check vertex at the dot, r=56 arch):
  FAILED — at 32px the check dissolved into the arch interior and the dot was
  a faint speck; the arch read as a doorway, not a shield.
- **v2** (stroke 20, r=72 arch, check as a symmetric V with the dot at its
  vertex): FAILED — at 512px the check read as a "V"/bowtie stacked on the
  chevron, and at 32px the dot nearly touched the chevron band and merged
  with it.
- **v3 (shipped)** — check reworked so its long rising arm passes *through*
  the dot at the shield's visual centre (128,122), dot lifted clear of the
  chevron (24-unit gap), stroke kept at 20:
  - **Full icon at 32px:** white arch reads, emerald dot reads as a clear
    3–4 px green mark, and the check's rising arm is distinguishable as a
    white diagonal tick above-right of the dot. Passes — strictly better than
    the Shield master's own 32px check ("dot is a faint speck, acceptable").
  - **Favicon at 32px:** arch + dot only; reads instantly, zero ambiguity.
  - Known limit, accepted: at 32px the check's flat lead-in and dip merge
    into a small white mass left of the dot — the *tick* reading survives via
    the rising arm, which is why the favicon drops the line entirely.

## Rendering note

No SVG rasterizer exists in this environment (no `rsvg-convert`, `inkscape`,
or `cairosvg`), so the PNGs were rendered with PIL from the exact same
coordinates as the SVGs — one Python script defines the geometry once and
emits both the SVG and the PNG (4× supersample, LANCZOS downscale), so the
PNG geometry is identical to the SVG by construction. Verified: `file` reports
`512 × 512` and `32 × 32` PNGs; PIL confirms dimensions and RGB mode.

## Zero Whop IP — confirmed

No Whop logo, wordmark, trademark, or brand colour is used anywhere in these
assets. The mark is an original OmniLertLab Shield derivative (per
`BRAND_STANDARD.md` §4.1: per-product marks reuse the Shield construction with
one domain primitive swapped in). No Whop assets were referenced, traced, or
embedded. Suitable for the App Store listing per `SPEC.md` §10.
