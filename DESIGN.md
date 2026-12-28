---
name: Francesco Bassignana Portfolio
description: One person, two halves. Research in blue, software in orange, joined on a slanted seam.
colors:
  blue: "#1a2f6b"
  orange: "#ea9254"
  ice: "#e6edff"
  bark: "#2c1711"
  navy: "#0f1b44"
  tile-blue: "#8fb0ff"
  tile-orange: "#ffd2a1"
  soft-blue: "#b9ccff"
  soft-orange: "#552b19"
  cream: "#f4f1e8"
typography:
  display:
    fontFamily: "Archivo, system-ui, -apple-system, 'Helvetica Neue', sans-serif"
    fontSize: "clamp(3.35rem, 7vw, 7.25rem)"
    fontWeight: 800
    lineHeight: 0.88
    letterSpacing: "-0.055em"
  headline:
    fontFamily: "Archivo, system-ui, -apple-system, 'Helvetica Neue', sans-serif"
    fontSize: "clamp(2.3rem, 6.4vw, 5.4rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline-thin:
    fontFamily: "Archivo, system-ui, -apple-system, 'Helvetica Neue', sans-serif"
    fontSize: "clamp(2.3rem, 6.4vw, 5.4rem)"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Archivo, system-ui, -apple-system, 'Helvetica Neue', sans-serif"
    fontSize: "clamp(1.7rem, 3.6vw, 3rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Archivo, system-ui, -apple-system, 'Helvetica Neue', sans-serif"
    fontSize: "clamp(1rem, 1.15vw, 1.15rem)"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "clamp(.66rem, .8vw, .78rem)"
    fontWeight: 400
    letterSpacing: "0.18em"
rounded:
  sm: "8px"
  md: "12px"
  hud: "16px"
  panel: "18px"
  stage: "28px"
  pill: "99px"
spacing:
  gutter: "clamp(20px, 5vw, 76px)"
  section: "clamp(78px, 11vh, 132px)"
  container: "1480px"
  grid-gap: "clamp(28px, 5vw, 80px)"
components:
  button-primary:
    backgroundColor: "{colors.ice}"
    textColor: "{colors.blue}"
    rounded: "{rounded.pill}"
    padding: ".85em 1.5em"
    height: "48px"
  button-primary-on-orange:
    backgroundColor: "{colors.bark}"
    textColor: "{colors.orange}"
    rounded: "{rounded.pill}"
    padding: ".85em 1.5em"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ice}"
    rounded: "{rounded.pill}"
    padding: ".85em 1.5em"
  button-ghost-hover:
    backgroundColor: "{colors.ice}"
    textColor: "{colors.blue}"
  tag:
    backgroundColor: "{colors.tile-blue}"
    textColor: "{colors.blue}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "7px 12px"
    height: "34px"
  media-frame:
    backgroundColor: "{colors.tile-blue}"
    textColor: "{colors.blue}"
    rounded: "{rounded.panel}"
  navy-panel:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.ice}"
    rounded: "{rounded.panel}"
    padding: "clamp(18px, 2.4vw, 30px)"
  floating-hud:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.cream}"
    rounded: "{rounded.hud}"
    padding: "7px"
---

# Design System: Francesco Bassignana Portfolio

## Overview

**Creative North Star: "Two halves of one person"**

The whole portfolio is one idea: blue is the researcher, orange is the AI developer, and a slanted seam joins them. The hero opens on the split, the 3D film plays inside it, and when the film ends its two halves close into the still seam that every later section scrolls over. The world is playdough: matte, rounded, simple, a little playful, with very bold headlines and plain sentences.

There is no theme switch and no colour picker. Stored theme colours are kept in the content data but nothing reads them.

**Key Characteristics:**
- Two full-strength colours used as fields, never as accents on a neutral page. No black, white or grey sections.
- Archivo 800 with tight tracking for headlines; everything else in Archivo sentence case.
- Rounded clay tiles (22 to 28px) with thick, simple drawings.
- A faint grid on blue, faint dots on orange, both at 64px, the same as in the film.

## Colors

### The two sides
- **Blue** (`blue`) with **Ice** (`ice`) text: research and machine learning, the master's degree.
- **Orange** (`orange`) with **Bark** (`bark`) text: software and agents, the bachelor's degree.
- **Tiles** (`tile-blue`, `tile-orange`): cards, drawings and skill pills on their own side.
- **Soft** (`soft-blue`, `soft-orange`): secondary text on its own side.
- **Navy** (`navy`): floating panels (search, editor dock) and text on light blue tiles.
- **Cream** (`cream`): the thin line along the seam.

### Named Rules
**The Side Rule.** Wrap an area in `.side-blue` or `.side-orange`. That sets `--bg --fg --rule --soft --tile --fill --on`; use those, never a raw colour. Light text on orange and dark text on blue are both unreadable and never allowed.

**The Meaning Rule.** Colour says which half something belongs to. `lib/project-sides.ts` decides for projects, `lib/profile-sides.ts` for roles and degrees. Never pick a side for decoration.

**The Seam Rule.** There is one seam. `.split-field` holds it still behind the page and matches the closed film exactly (`--k`, `--tilt`). A `.split` section is transparent and keeps both columns clear of the slant, so no word crosses it. A `.block` section is one whole colour that slides over the seam on a slanted edge. Sequence: split, orange block, split, split, blue block, split.

**The Surface Rule.** Every section declares `data-surface="split|orange|blue"`, and the halves of a split declare `data-side`. The menu and the section rail read these to stay legible.

## Typography

**Font:** Archivo (with system-ui, Helvetica Neue) for everything. IBM Plex Mono remains only in editor controls.

### Hierarchy
- **Display** (800, clamp(3.35rem, 7vw, 7.25rem), 0.88): the hero headline only, max 9.6ch wide, balanced wrapping. Contact headline and footer wordmark run in the same register (up to 15rem for the wordmark).
- **Headline** (800, clamp(2.3rem, 5vw, 4.9rem), 0.96, -0.045em): section titles. In a split section the title is shared by both halves ("Selected | projects.").
- **Title** (800, clamp(1.3rem, 2vw, 1.85rem), -0.03em): groups and roles. Degrees go up to 3.1rem because they matter most.
- **Body** (400, clamp(1rem, 1.15vw, 1.15rem), 1.55): capped at 26 to 62ch.
- **Details** (600, about 1rem, sentence case): dates, categories and tags. No tiny uppercase labels, index numbers or bracketed kickers.

**The Tight Heavy Rule.** Headlines at 800 always carry negative tracking and line-height at or below 1.0.

## Layout

A 1480px container with fluid gutters (`clamp(20px, 5vw, 76px)`). Split sections use two equal columns with a gap of twice `--k` plus breathing room. Blocks use the full width.

At 1000px the workflow tiles go two by two. At 760px and below each half becomes a full-width block, blue then orange, the slanted block edges become straight, and the mascot and section rail are hidden.

Motion uses one easing (`cubic-bezier(.22,1,.36,1)`), 0.2 to 0.3s for hovers. `prefers-reduced-motion` replaces the film with a still version.

## Elevation & Depth

Flat and matte. Depth comes from tiles against their field. Shadows only under floating panels (search, dock).

## Shapes

Pills (99px) for actions and skills. Tiles at 22px, portrait and degrees at 28px. Lists are ruled with 1px lines in `--rule`.

## Components

### Buttons
- **Primary** (`.btn`): `--fg` fill, `--bg` text, 600 weight, 48px high where it leads.
- **Ghost** (`.btn-ghost`, `.film-pill`): 1.5px outline that fills on hover.

### Pills
`.pill-list`: `--tile` fill, 600 weight, no border.

### Lists
Projects and contact links: name on the left, kind on the right, 1px rule below, and the whole row fills with `--fill` on hover.

### Navigation
Transparent over the hero, then painted like whatever is behind it: the split itself, orange, or blue.

### Project pages
The project's own side fills the page; the other colour appears behind the picture, joined on the same slant.

### Particle entities (signature)
The hero formation blob (eyeless, morphs into particle text) and the puppet mascot (small, two eyes, travels between sections, opens semantic search) are drawn on a fixed WebGL layer above the content. They are always two separate bodies on every screen size. On viewports up to 760px the WebGL layer is hidden; without WebGL a CSS dotted-circle mascot is the fallback.

### Guided tour HUD
Night bars (top status bar with a chapter dot map, bottom controller with a signal-coloured progress line) and speech bubbles anchored to the mascot, using the floating HUD treatment.

## Do's and Don'ts

### Do:
- **Do** use the side tokens so a component works on either colour.
- **Do** declare `data-surface` on every new section.
- **Do** put the master's on blue and the bachelor's on orange.
- **Do** keep the formation blob, the eyed puppet and the clay character as three separate entities.

### Don't:
- **Don't** add a third section colour, or a black, white or grey section.
- **Don't** add theme or colour options.
- **Don't** let text cross the seam. The giant name at the bottom is the one exception, and it changes colour on it.
- **Don't** introduce another typeface or uppercase mono labels.
- **Don't** give the formation blob eyes or attach the search hitbox to it.
