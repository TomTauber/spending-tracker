---
name: Spending tracker
description: Quiet white cards, one per bucket. Navy speaks only in headings and the main button.
colors:
  page: "#f6f7f9"
  card: "#ffffff"
  sheet: "#f1f3f6"
  control: "#e3e7ee"
  track: "#e8ebf0"
  fill: "#6f7d9c"
  text: "#1a1e27"
  quiet: "#5b6375"
  navy: "#1b2a5c"
  over: "#c4172d"
  toast: "#252a35"
  page-dark: "#0d1015"
  card-dark: "#1a1e26"
  raised-dark: "#343b49"
  text-dark: "#eceef3"
  quiet-dark: "#a2aabb"
  heading-dark: "#c6d2f7"
  main-dark: "#4460c4"
  over-dark: "#ff8590"
typography:
  entry: { fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "56px", fontWeight: 600, lineHeight: 1.1, letterSpacing: "-0.03em" }
  total: { fontSize: "40px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.025em" }
  headline: { fontSize: "28px", fontWeight: 700, lineHeight: 1.15 }
  figure: { fontSize: "26px", fontWeight: 600, lineHeight: 1.15, letterSpacing: "-0.02em" }
  title: { fontSize: "17px", fontWeight: 600 }
  body: { fontSize: "16px", fontWeight: 400, lineHeight: 1.4 }
  label: { fontSize: "14px", fontWeight: 400 }
rounded:
  key: "12px"
  button: "14px"
  card: "16px"
  sheet: "24px"
spacing:
  card-gap: "12px"
  side: "16px"
components:
  button-main: { backgroundColor: "{colors.navy}", textColor: "{colors.card}", rounded: "{rounded.button}", height: "52px" }
  card: { backgroundColor: "{colors.card}", rounded: "{rounded.card}", padding: "12px 16px" }
---

# Design System: Spending tracker

The look this replaced is recorded in `docs/design-before-redesign.md`.

## Overview
**Creative North Star: "The Glance"**

Opened for five seconds at a till, one-handed. The numbers are the interface: what is left in total, then what is left in each bucket. Input stays out of sight until a bucket is tapped.

## Colors
Cool near-white neutrals. The tokens live at the top of `style.css`; dark mode follows the phone and only changes token values.

- **The Navy Rule.** Navy is for headings and the main button. Progress bars, focus rings and selections use slate (`fill`). In dark mode headings turn pale navy and the button a brighter blue, so both stay readable.
- **The One Red Rule.** Red means over a limit, an error, or Delete. An entry is never blocked.

## Typography
The system font, with tabular numbers everywhere. Weight and size carry the hierarchy. Inputs are never below 16px, or iOS zooms in.

## Layout
One column, 520px at most, with 16px sides and 12px between cards. The top and bottom are padded with `env(safe-area-inset-*)`. Tap targets are at least 44px.

## Elevation & Depth
Cards have one soft shadow (`--shadow`), and sheets a larger one cast upwards (`--shadow-up`). In dark mode lighter surfaces do most of that work.

## Components
- **Bucket card:** name left; 26px figure right with its limit in grey below; 5px bar showing how much is used. Over the limit, the figure reads "₪50 over" and the bar is full, both red. A bucket with no limit shows what is spent and has no bar.
- **Number pad sheet:** Cancel, bucket name, Entries; the amount, and what it would leave; Spend / Received; 3 by 4 keys; Save. With the phone on its side, the keys sit beside the amount and Save. Swipe down, tap outside or press Escape to cancel.
- **Lists:** one white card with hairline separators and rows of at least 52px.
- **Confirmation:** a dark floating bar for 8 seconds, with Add note and Undo.
- **Motion:** sheets slide for 0.2 to 0.3s and bars ease for 0.5s. With reduced motion, sheets fade and bars jump.

## Do's and Don'ts
- **Do** use the tokens, so dark mode keeps working.
- **Do** bump `CACHE` in `sw.js` when the look changes, so phones fetch all the files together.
- **Don't** put a number pad or a form on the home screen.
- **Don't** use navy for decoration, or red for emphasis.
