---
name: Uranium WOL
description: One computer, drawn as it is right now, and one button.
colors:
  ground: "#FAFAFA"
  surface: "#FFFFFF"
  ink: "#1F1F1F"
  muted: "#646464"
  line: "rgba(0, 0, 0, 0.09)"
  primary: "#1F1F1F"
  on-primary: "#FCFCFC"
  accent: "#2F7BE6"
  ok: "#0F7A3D"
  warn: "#9A5200"
  danger: "#C4320A"
  ground-dark: "#111112"
  surface-dark: "#1C1C1E"
  ink-dark: "#EDEDED"
  muted-dark: "#A3A3A5"
  line-dark: "rgba(255, 255, 255, 0.10)"
  primary-dark: "#EAEAEB"
  on-primary-dark: "#161618"
  accent-dark: "#4FB0FE"
  ok-dark: "#7DCF9F"
  warn-dark: "#FFB35C"
  danger-dark: "#FF8A7A"
typography:
  display: { fontFamily: "Inter", fontSize: "30px", fontWeight: 600, lineHeight: "38px", letterSpacing: "-0.7px" }
  title: { fontFamily: "Inter", fontSize: "17px", fontWeight: 600, lineHeight: "24px", letterSpacing: "-0.2px" }
  body: { fontFamily: "Inter", fontSize: "16px", fontWeight: 400, lineHeight: "24px", letterSpacing: "-0.1px" }
  label: { fontFamily: "Inter", fontSize: "16px", fontWeight: 500, lineHeight: "22px", letterSpacing: "-0.1px" }
  small: { fontFamily: "Inter", fontSize: "14px", fontWeight: 400, lineHeight: "20px" }
  badge: { fontFamily: "Inter", fontSize: "13px", fontWeight: 500, lineHeight: "18px" }
  code: { fontFamily: "Inter", fontSize: "15px", fontWeight: 500, lineHeight: "22px" }
rounded:
  small: "8px"
  control: "12px"
  card: "14px"
  dialog: "18px"
spacing:
  xs: "4px"
  s: "8px"
  m: "12px"
  l: "16px"
  page: "20px"
  xl: "24px"
components:
  button-primary: { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", typography: "{typography.label}", rounded: "{rounded.control}" }
  button: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", typography: "{typography.label}", rounded: "{rounded.control}" }
  card: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.card}" }
---

# Design

The values above come from `src/theme.ts`. If they differ, the code is right.

## Overview

The first screen is a drawing of the computer. Its screen shows what the real one is doing, a cable runs down to the one
button, and that button is the only thing to press. A person who never opened the settings has to be able to use it while
someone explains it over the phone.

The look follows the Clean style of [affectUI](https://www.affectui.com): white surfaces on a near white ground, one
typeface, no decoration that does not carry a state.

## Colors

Text is one colour in two strengths, ink and muted. The main button is dark in the light theme and light in the dark one.

Blue means work in progress and nothing else. Green, amber and red appear in badges, icons and the light on the monitor,
always next to words that say the same. No colour fills a background except as a soft tint behind its own text.

All text reaches 4.5:1 on its background in both themes.

## Typography

Inter in three weights. The state of the computer is the only large text on a screen. Codes and addresses use figures of
one width, a slashed zero, and an I that cannot be read as an l.

Sizes follow the font size of the phone up to 200%. Only the clock on the drawn monitor stays fixed, and its content is
also in the text above it.

## Layout

The page margin is 20. On the first screen the heading, the monitor, the cable and the button share one centre line, and
the status card sits at the bottom. Two lines are reserved under the heading, so nothing moves when a longer text comes.

In landscape the monitor goes to the left and the rest to the right. The content stops growing at 600, or 960 in
landscape.

Settings are a single column. A section has a title and at most one line of help, then its card or fields.

## Elevation & Depth

A hairline and a one pixel shadow hold every surface. Only the monitor and dialogs cast a longer shadow. Cards never sit
inside cards.

## Shapes

Radius 12 for things to press, 14 for cards, 18 for dialogs, 8 for badges and icon tiles. Icons are Hugeicons at a stroke
of 1.6.

## Components

- The monitor is dark while the computer is off. It shows a spinner and a bar while it starts, a clock when it is on and a
  countdown before it goes down. The bar is paced by how long this computer usually takes and only fills when it answers.
- The cable is still when nothing happens. A light runs up while the signal is sent, and the cable is cut when the phone is
  off the home network.
- While a command runs, a chip takes the place of the button and names the current step.
- A row has an icon, a title, one line of detail, then a badge or an arrow. The whole row is the target.
- A dialog comes before restart, turn off, unlink and clear. It names the computer and says what is lost.

Motion starts fast and settles slowly, in 160 to 480 ms. With reduced motion everything appears in place and only
the spinner keeps turning.

## Do's and Don'ts

- Do show "On" only after the computer answered.
- Do write errors that can be read out over the phone, with what to do next.
- Do keep every target at 48 dp or more.
- Don't put a second main button on a screen.
- Don't use colour, an icon or motion as the only sign of a state.
- Don't add gradients, glass, emoji or text in capitals.
