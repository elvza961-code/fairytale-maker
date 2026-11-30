# Fairytale Maker design system

Owner: Designer. Tokens live in `app/src/theme.ts`; shared components in `app/src/components/ui.tsx`;
scenes in `app/src/components/Background.tsx`. Ask the designer before adding a colour or a component.

## Principles

1. **Calm, then magic.** Apple-like clean layout on top of a soft illustrated world. The art is the magic, the panels are the calm.
2. **Every word sits on a panel.** No text ever sits straight on the scene, not even screen titles (use `ScreenHeader`).
3. **Big and forgiving.** Touch targets are at least 48 pt (Apple's minimum is 44; small hands need more).
4. **Pictures before words.** Wherever a child might choose (backgrounds, favourites), show a picture or icon, not just a label.
5. **Bedtime is a mode, not a skin.** Warm amber, dim, still, slower voice.

## Colour

Three palettes in `theme.ts`: `LIGHT`, `DARK` (follows the device) and `BEDTIME` (overrides both). Use tokens, never raw hex.

| Token | Light | Dark | Bedtime | Use |
| --- | --- | --- | --- | --- |
| `text` | #1C1C1E | #F5F5F7 | #F3E3C9 | All body text |
| `textMuted` | #5A5A63 | #B1B1BA | #C9B394 | Hints, meta |
| `accent` | #5B4FD6 | #9D94FF | #E2A65A | Primary buttons, selection |
| `onAccent` | #FFFFFF | #14112E | #241708 | Text on accent |
| `panel` | white 93% | #1C1C20 92% | #1E150E 94% | Panels, header, cards |
| `field` | #F2F2F7 | #2C2C31 | #3A2A1C | Inputs, segmented track |
| `chip` / `chipText` | #EEEDFB / #3E33B0 | #2E2A52 / #D4D0FF | #3A2A1C / #F3D3A5 | Unselected chips, secondary buttons |
| `danger` | #C4314B | #FF8A9B | #FF9F8A | Delete |

All text/background pairs meet WCAG AA (4.5:1) on the panel colour. Panels are 92-94% opaque, so the
busiest part of any scene cannot drop contrast below AA.

## Type

System font (SF Pro on iOS, Roboto on Android, system-ui on the web). Use `TYPE` from `theme.ts`.

| Style | Size / line | Weight | Use |
| --- | --- | --- | --- |
| `largeTitle` | 34 / 41 | 800 | Screen titles |
| `title` | 24 / 30 | 700 | Empty states, dialogs |
| `storyTitle` | 28 / 34 | 800 | Story title in the reader |
| `story` | 20 / 32 | 400 | Story text (scaled by the A-/A+ control) |
| `headline` | 17 / 22 | 600 | Field labels, card titles |
| `body` | 16 / 23 | 400 | Body text |
| `callout` | 15 / 20 | 600 | Chips, picker labels |
| `caption` | 13 / 18 | 500 | Meta lines, tab labels (11 is the floor) |

## Spacing, shape, motion

- Spacing `SPACE`: 4, 8, 12, 16, 20, 24, 32, 48. Screen gutter 16; gap between panels 14; panel padding 20.
- Radius `RADII`: field 12, button 14, thumbnail 14, panel 20, chips and tab bar fully round.
- Shadows: one soft shadow on panels (8% light, 30% dark). No borders except a hairline on panels.
- Max content width 720, centred; the scene fills the rest of wide screens.
- Motion `MOTION`: press 120 ms (scale 0.98), fades 250 ms, scene drift 40 s each way, breathing 4 s.
  All motion stops with Reduce Motion, while reading aloud, and in Bedtime mode.

## Icons

Ionicons (`@expo/vector-icons`). Outline when idle, filled when active or selected (`star-outline` to `star`).
Size 22 in buttons and tabs, 20 inline. Icon-only buttons always have an `accessibilityLabel`.

## Components (ui.tsx)

`ScreenHeader` (title on a frosted panel, optional subtitle and right accessory), `Panel`, `Label`, `Body`,
`Button` (primary / secondary / plain / danger, min height 50), `IconButton` (44 circle, 6 pt hit slop),
`Chip` (pill, min 44), `Segmented`, `ToggleRow`, `ErrorText`. `BackgroundPicker` and `SceneThumbnail` for scenes.

## Backgrounds

Five illustrated scenes plus "Match the story" (picks a scene from the themes). Each has a day palette
(pastel), a night palette (deep blue, used in dark mode) and Bedtime (night palette with an amber wash
and 55% opacity). All colours are in `SCENE_COLORS` in `theme.ts`.

| Scene | What's in it | Gentle motion |
| --- | --- | --- |
| Rainbow meadow | Sun or moon, pastel rainbow, three rolling hills, flowers | Clouds and a butterfly drift |
| Starry space | Dusk-pink or deep-blue sky, stars, cratered moon, ringed planet, small planet | A little rocket bobs |
| Under the sea | Light rays, seaweed, sand, coral and shells | Fish and bubbles drift |
| Fairytale castle | Pastel sunset or starry night, castle with flags, lit windows at night, winding path | Clouds drift |
| Enchanted forest | Layered pines and round trees, spotted mushrooms | Clouds by day, fireflies by night |

Rules: no text in the art; detail at the bottom and top corners, calm sky in the middle; no pure black lines;
the page colour and the fade behind the tab bar follow the scene's ground colour so the edge blends in.

**Settings picker:** picture cards (16:10 miniature in the current mode) with the name below; 2 columns on a
phone, 3 from 520 pt wide. The selected card has a 3 pt accent ring and a check badge. Each card is a radio.

## Bedtime mode

Bedtime palette, scene held still with the amber wash, voice 15% slower. A moon toggle on the story screen.
Bedtime routine screen (after the story): breathing circle in `accent` at 25% opacity, scale 1 to 1.25 over
4 s in and 4 s out (static with Reduce Motion), one line of text at 22 pt on a panel below, a plain "Skip"
top-right, then a black overlay fades to 100% over 3 s.

## Screens and new features

**Create (Home):** `ScreenHeader` with the app name, tagline and a settings button; one panel with name,
age chips (1-12), themes (chips + own words, up to 5), length, lessons (up to 3), read-aloud; primary
Create button full width at the bottom.
- *Sibling mode:* under the name field, a plain button "+ Add a brother or sister" reveals a second name
  field (same style) with a close IconButton.
- *Continue the story:* when the last story can be continued, a panel above the form: "Continue: <title>"
  with a primary button.
- *Nightly limit reached:* the Create button is replaced by a panel with a moon icon, "That's all the new
  stories for tonight", and a secondary button to the Library.

**Story reader:** title at `storyTitle`, text at `story` on one panel; player bar (play/pause, stop, sleep
timer, A-/A+, bedtime moon) floats on its own panel.
- *Story picture:* at the top inside the story panel, 16:10, radius 14, panel-coloured placeholder while
  loading, `accessibilityLabel` = story title, never text in the image.
- *Favourite:* `star-outline` / `star` IconButton by the title.
- *End of story:* secondary buttons "Continue tomorrow" (`arrow-forward-circle-outline`), "Share as PDF"
  (`share-outline`, behind the grown-up gate), then the Bedtime routine.

**Library:** `ScreenHeader`, then a Segmented "All / Favourites"; one card per story with title, meta,
star, offline-voice button and delete. Series stories show a small "Part 2" chip.
- *Offline voice:* `cloud-download-outline`, then a spinner, then `cloud-done` in accent.
- *Empty states:* a panel with a large icon (book, or outline star for favourites) and one line.

**Settings:** `ScreenHeader`; panel with language, reading speed, background picker, bedtime toggle;
privacy panel; grown-ups section behind the gate (server, nightly limit Segmented "1 / 2 / 3 / No limit",
delete all).

**PDF:** A5, cream page #FFFBF3, title 28 pt bold with a thin accent rule below, body 14 pt at 1.6 line
height, page numbers in `textMuted`.

## Accessibility checklist (matches the tester's D1-D13)

- AA contrast for all text on panels, in all three palettes.
- 48 pt targets (44 minimum), labels on every icon-only button, radios for pickers.
- Works from 320 to 1440 pt wide; no horizontal scroll.
- Dynamic text: story text scales with A-/A+; layouts wrap rather than truncate (picker labels wrap to 2 lines).
- Reduce Motion stops all animation; scenes are hidden from screen readers.
