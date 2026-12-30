---
name: Spending tracker
description: One blue ink. Every bucket is a full-width band that empties as money is spent.
colors:
  ground: "#dbe5f8"
  band: "#a5bff0"
  ink: "#11235e"
  quiet: "#42548c"
  field: "#f3f7ff"
  till: "#1c3a9c"
  on-till-quiet: "#c5d3f8"
  over: "#c3152b"
  ground-dark: "#0c1534"
  band-dark: "#24408f"
  ink-dark: "#e3ebff"
  till-dark: "#16296b"
typography:
  display: { fontFamily: "ui-rounded, SF Pro Rounded, system-ui, sans-serif", fontSize: "56px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em" }
  headline: { fontSize: "28px", fontWeight: 700, lineHeight: 1.15 }
  figure: { fontSize: "30px", fontWeight: 700, lineHeight: 1, letterSpacing: "-0.02em" }
  body: { fontSize: "17px", fontWeight: 400, lineHeight: 1.4 }
  label: { fontSize: "14px", fontWeight: 400 }
rounded:
  field: "10px"
  button: "12px"
  key: "14px"
  dialog: "20px"
spacing:
  row-gap: "2px"
  side: "20px"
---

# Design System: Spending tracker (before the December 2026 redesign)

## Overview
**Creative North Star: "The Blue Till"**

A single blue ink on a pale blue ground. The home screen is a list of edge-to-edge bands above a permanent, saturated blue number pad. Type an amount first, then tap the bucket it belongs to.

## Colors
Monochrome blue. Light blue bands on a paler ground, deep blue for the till and the main button, navy for all text.

**The One Red Rule.** Red means one thing: a bucket over its limit. The whole row turns red.

## Typography
SF Pro Rounded throughout, with tabular numbers. Bold figures carry the hierarchy.

## Layout
One column, 520px at most. Home fills the screen: the rows share the space left above the pad, separated by 2px. Side margins are 20px.

## Elevation & Depth
Flat. No shadows. Depth comes from blocks of blue.

## Shapes
Home rows have square edges. Buttons, fields and keys are rounded by 10 to 14px. Dialogs rise from the bottom with 20px top corners.

## Components
- **Bucket row:** name left, 30px figure right. The band behind them shows the share that is left.
- **Till:** kind of entry (Spent, Received, Lost), the typed amount, and a 3 by 4 pad. The confirmation bar replaces the amount for 8 seconds.
- **Lines:** full-bleed list rows, at least 52px high, for entries, months and limits.
- **Buttons:** 48px high. Main is till blue, the default is band blue, plain is underlined text.

## Do's and Don'ts
- **Do** keep every figure tabular.
- **Don't** use red for anything except being over a limit or an error.
