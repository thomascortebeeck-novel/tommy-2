# Footprint page optimization plan (revised)

## Goals

1. **Cursor and branding** — Use or add rules and branding guidelines so the footprint page follows design tokens and is easy to keep consistent.
2. **Responsive layout** — Match the same responsive pattern as Overview and other adventure tabs (centered, max-width, padding by breakpoint).
3. **Content changes** — Remove offset project cards; replace with a single line: "1% of our profit goes to good causes."
4. **New visualization** — Add a chart for "percentage of km per transportation method" (by the transport options used in the app), in addition to the existing CO2-by-category breakdown.

---

## 1. Cursor rules and branding

**Current state**

- [BRANDING_GUIDELINES.md](BRANDING_GUIDELINES.md) defines fonts (Fira Sans, Source Sans Pro), light-theme colors (primary, surface, background, etc.), and points to `lib/core/theme/` for spacing, radius, typography.
- [.cursor/rules/page-layout.mdc](.cursor/rules/page-layout.mdc) defines centered content (e.g. `ConstrainedBox(maxWidth: 560–900)`), back navigation, and use of `waypoint/theme.dart` for layout.
- There is **no** `.cursor/rules/waypoint-branding.mdc` yet (proposed in dry_components_branding_cursor_rules.plan.md but not created).
- Footprint feature uses **hardcoded hex** in [lib/features/footprint/widgets/co2_donut_chart.dart](lib/features/footprint/widgets/co2_donut_chart.dart) (`FootprintChartColors`) and theme/colorScheme elsewhere.

**Planned actions**

- **Create** `.cursor/rules/waypoint-branding.mdc`: single color import, design tokens only (BrandingLightTokens / WaypointColors), reference BRANDING_GUIDELINES.md.
- **Optionally** add a note that the Footprint/Climate tab must use branding tokens and the same responsive layout as other adventure tabs.
- **Update** BRANDING_GUIDELINES.md: canonical color import path; new screens (including Footprint) use tokens and centered max-width layout from page-layout.

---

## 2. Responsive layout (same style as other tabs)

**Decision: wrapper inside FootprintTab only**

- Put the responsive wrapper **inside** [lib/features/footprint/footprint_tab.dart](lib/features/footprint/footprint_tab.dart) so the tab is self-contained and the caller (`_buildFootprintTab()`) continues to return only `FootprintTab(data: data)` with no extra scroll/layout.
- **Avoid double-wrapping:** The tab already has a `SingleChildScrollView`. Do **not** add another scroll view in the caller. The tab’s root should be: responsive shell (Center → ConstrainedBox(maxWidth) → padding) → then `SingleChildScrollView` → column content. So there is exactly one scrollable and one max-width constraint, both owned by the tab.
- Use the same constants as overview: e.g. outer `ConstrainedBox(maxWidth: 1240)`, inner content max 900, horizontal padding from `WaypointSpacing.pagePaddingMobile` / desktop (or `WaypointBreakpoints.marginFor(width)`). Implement via `LayoutBuilder` or `MediaQuery` inside `FootprintTab.build()`.

---

## 3. Remove project cards and add "1% profit" statement

- **Remove** `_OffsetSection` and all offset project cards; remove `offsetProjects` and `_defaultOffsetProjects` from `FootprintTab`.
- **Replace** with one line: "1% of our profit goes to good causes." (bodySmall/labelMedium, muted; optional small card or padding.)
- **Before deleting** [lib/features/footprint/widgets/offset_project_card.dart](lib/features/footprint/widgets/offset_project_card.dart): **grep the codebase** for `OffsetProjectCard` / `offset_project_card` usages. Delete the file only if it is unused elsewhere; otherwise keep the widget and only remove its use from the footprint tab.

---

## 4. Final section order (explicit)

After changes, the Footprint tab column order is:

1. **Header card** — Total CO2 + donut (unchanged).
2. **Breakdown** — CO2 by category (Transport, Accommodation, Restaurants, Activities).
3. **Transport legs** — List of legs (from → to, mode, km, kg CO2); only if `transportLegs.isNotEmpty`.
4. **Transport km-share chart** — New section: % of km per transport method; only if there are transport legs (see empty-state below).
5. **Give back to nature** — Equivalents section (“Your trip to X produces … This is equivalent to:” + equivalent cards). **Kept.**
6. **1% profit line** — Single sentence replacing the old “Contribute to these projects” and project cards.
7. **Eco tips** — If any; unchanged.

So: “give-back” in the plan means the **equivalents** block; the **offset project cards** are removed and replaced by (6).

---

## 5. New visualization: % km per transportation method

**Data**

- `FootprintResult.transportLegs`: each has `mode` (FootprintTransportMode) and `distanceKm`.
- Sum `distanceKm` per mode; total km = sum of all legs. For each mode with at least one leg, share = modeKm / totalKm.

**Empty state and divide-by-zero**

- **Before** computing any totals: if `transportLegs.isEmpty`, do **not** render the transport km-share section (or show a dedicated empty state like “No transport data”). Do **not** compute totalKm or shares when there are no legs, so division by zero never occurs.
- In the widget: check `result.transportLegs.isEmpty` (or `totalKm == 0`) first; return early with empty state or `SizedBox.shrink()`.

**Chart colors (decide before implementation)**

- Transport modes can be up to 9 (foot, bike, eScooter, publicTransport, car, taxi, train, flight, boat). Design systems usually have few semantic colors.
- **Define a dedicated palette** for footprint charts (CO2 categories + transport modes) in theme **before** the branding pass: e.g. `FootprintPalette` or `FootprintChartColors` in `lib/core/theme/colors.dart` (or a small `footprint_chart_colors.dart` that imports tokens and exports a fixed list of segment colors). Use this for both (a) the existing CO2 donut and (b) the new transport km-share chart. This avoids mid-way discovery that tokens don’t cover 9 distinct segment colors; the palette can still be derived from or aligned with brand (e.g. primary, primaryContainer, secondary, plus a few semantic or neutral steps).

**UI**

- New widget (e.g. `TransportKmShareChart` or `TransportDistanceChart`): takes `FootprintResult` or precomputed (mode, km, share); title “Distance by transport” / “Share of km per transport method”; donut or bar via fl_chart; only modes with distance > 0; colors from the dedicated FootprintPalette/ChartColors.
- Place in tab between “Transport legs” and “Give back to nature” (order in section 4).

---

## 6. Apply branding to Footprint tab and widgets

- **Single import** for colors in footprint feature (e.g. `waypoint_colors.dart` or `lib/core/theme/colors.dart` per BRANDING_GUIDELINES).
- **Replace** current `FootprintChartColors` hex with the **dedicated FootprintPalette / ChartColors** defined in theme (see section 5). Use that palette for CO2 donut and transport km-share chart.
- **Typography and surfaces:** theme text styles, `WaypointSpacing`, `WaypointRadius`; card/surface from theme tokens so mobile design and desktop stay consistent.

---

## 7. Summary of file-level changes

| Area | Action |
|------|--------|
| **Cursor / docs** | Create `.cursor/rules/waypoint-branding.mdc`; optionally add footprint note. Update BRANDING_GUIDELINES.md. |
| **Responsive** | Add responsive wrapper **inside** `FootprintTab` only (Center, ConstrainedBox, padding). Caller does not wrap; avoid nested scrollables. |
| **Section order** | Explicit: Header → Breakdown → Transport legs → **Km-share chart** → Give back (equivalents) → **1% profit** → Eco tips. |
| **Offset section** | Remove project cards and _OffsetSection; replace with “1% of our profit goes to good causes.” **Grep** for `OffsetProjectCard` / `offset_project_card` before deleting widget file. |
| **New widget** | Add transport km-share chart; early return / empty state when no legs (no totalKm division). Use shared FootprintPalette. |
| **Chart palette** | Define FootprintPalette (or FootprintChartColors) in theme **before** implementation; use for CO2 donut + km-share chart. |
| **Cleanup** | Remove usage of OffsetProjectCard from tab; delete offset_project_card.dart only if grep shows no other usages. |

---

## 8. Order of implementation (suggested)

1. **Rules and BRANDING_GUIDELINES** — waypoint-branding.mdc + BRANDING_GUIDELINES update.
2. **Chart palette** — Define FootprintPalette / FootprintChartColors in theme (segment colors for CO2 categories + transport modes) so both charts use it.
3. **Replace offset section with "1% profit"** — Remove project cards, add sentence; grep before deleting offset_project_card.dart.
4. **Data + Transport Km Share widget** — Helper for km-by-mode (and %); empty-state guard (no totalKm when no legs); new chart widget using FootprintPalette.
5. **Integrate chart + section order** — Add km-share section in correct place; confirm full order (Header → … → 1% profit → Eco tips).
6. **Responsive wrapper inside FootprintTab** — Single scroll + single max-width inside tab; caller unchanged.
7. **Branding pass** — Replace remaining hex in footprint with FootprintPalette / tokens; single color import.

After implementation: run analyzer and app (or hot reload) per [.cursor/rules/verify-after-edits.mdc](.cursor/rules/verify-after-edits.mdc).
