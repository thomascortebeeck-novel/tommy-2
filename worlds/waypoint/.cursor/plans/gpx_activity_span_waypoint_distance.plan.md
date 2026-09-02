---
name: GPX Activity Span & Waypoint Distance
overview: Configurable Trail Start / Trail End waypoints for GPX days; "add the road" (GPX + name + AllTrails/Komoot) inserts two waypoints at end of list and on map (GPX first/last); builder moves them with existing move up/down; segments before start = Google Maps + transport, between start and end = trail (GPX), after end = transport; map shows one stitched line (dashed transport + solid GPX).
todos:
  - id: data-model
    content: Add gpxActivityStartOrder, gpxActivityEndOrder to DayRoute; add Trail Start/End flags or role to RouteWaypoint for builder/display
    status: completed
  - id: auto-insert
    content: When "add road" (GPX + name + AllTrails/Komoot link), insert Trail Start and Trail End at end of list; positions = GPX first/last; show on map
    status: completed
  - id: builder-logic
    content: _calculateTravelTimes and _updatePreview use per-segment decision (inside span = GPX, outside = transport)
    status: completed
  - id: builder-ui
    content: Use existing moveWaypointUp/moveWaypointDown (and reorder handles); trail icon/badge; validation start < end; clear span on delete
    status: completed
  - id: map-stitch
    content: Map shows one continuous line — dashed transport before/after, solid GPX in the middle (flutter_map: solid only; dash would need custom painter)
    status: completed
  - id: save-load
    content: Persist order fields in DayRoute; infer Trail Start/End flags when loading from orders
    status: completed
isProject: false
---

# GPX Activity Span & Waypoint Distance — Implementation Spec (v2)

**Version 2** — Updated from UI review and feedback. Replaces the earlier “Waypoint distance and GPX activity span” plan with a concrete, reorder-first UX and auto-insertion of Trail Start/End.

---

## 1. Overview & Goal

The builder currently treats the entire day as a single GPX block for hiking/biking/skiing/climbing trips. The GPX trail is effectively pinned at waypoint 0, so there is no way to model a day where guests **travel to the trailhead, hike, then travel onward**.

This spec introduces a **configurable GPX activity span**: two special waypoints — **Trail Start** and **Trail End** — that can be placed at **any position** in the day’s waypoint list. Segments inside this span use GPX distance; segments outside use the existing transport/Directions logic.

---

## 2. What Changes vs. What Stays


| Scenario                      | Behavior                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Road / city trips**         | No change. Distance between waypoints, builder suggests transport, buyer overrides. Already implemented.                                     |
| **GPX days — no span set**    | No change. Current behavior preserved (whole day = one GPX block). Backward compatible.                                                      |
| **GPX days — span set (NEW)** | Segments **before** Trail Start → transport. Segments **from** Trail Start **to** Trail End → GPX. Segments **after** Trail End → transport. |


---

## 3. Core Concept: Trail Start & Trail End Waypoints

When the day has a GPX route and a supported activity (hiking, cycling, skiing, climbing), the builder works with two designated waypoints:

- **Trail Start** — where guests begin the GPX-tracked activity  
- **Trail End** — where guests finish the GPX-tracked activity

They are **not** new waypoint types. They are **flags (or a role)** on existing waypoints in the list. Two waypoints are auto-inserted when the builder **adds the road** (see §4). The builder then **moves them up or down** using the **existing reorder logic** (move up / move down) so they can sit at any position in the list; there can be waypoints before, between, and after them.

**Snapping:** The GPX file’s **first and last coordinates** are used for Trail Start and Trail End positions. They appear on the **map** at those locations (and in the waypoint list). The builder does not set coordinates manually.

---

## 4. Adding the Road (GPX + Trail Start/End)

**What “adding the road” involves:** The builder adds the **GPX** (e.g. via AllTrails or Komoot link), a **name** for the trail, and optionally **links** to AllTrails and/or Komoot. This is the existing “add road” / “add GPX” flow; the only change is that it also creates two waypoints.

When the builder **adds the road** (GPX + name + AllTrails/Komoot link) to a day:

1. **Two new waypoints** are automatically inserted into the **waypoint list** and shown on the **map**:
  - **“Trail Start”** — **position on map** = GPX file’s **first** coordinate (from the GPX; GpxWaypointSnapper can be used if needed for display).
  - **“Trail End”** — **position on map** = GPX file’s **last** coordinate.
2. **Insertion position:** The two waypoints are appended **at the end** of the current waypoint list (at “the spot where the user was” in the add flow — i.e. after existing waypoints).
  - If the day had **no waypoints**, Trail Start and Trail End get orders 0 and 1.  
  - If the day already had **5 waypoints**, Trail Start and Trail End are added as the 6th and 7th items (orders 5 and 6).
3. **After insertion**, the builder can **freely move** Trail Start and Trail End **up or down** using the **existing move-up / move-down logic** (no new reorder implementation):
  - [route_builder_screen.dart](lib/presentation/builder/route_builder_screen.dart): `_moveWaypointUp`, `_moveWaypointDown`, `_canMoveUp`, `_canMoveDown` (~3819–3865), wired to the same reorder controls used for all waypoints.
  - [day_form_state.dart](lib/state/day_form_state.dart): `moveWaypointUp(String waypointId)`, `moveWaypointDown(String waypointId)` for day-level route updates.
   Trail Start and Trail End are normal list items; they use the **same** up/down (or drag) controls as every other waypoint.
4. These waypoints:
  - Can be **renamed** (default names: `"Trail Start"` / `"Trail End"`).
  - Are **identified** in the UI by a trail icon/badge so the builder can tell them apart.
5. **Deleting** either Trail Start or Trail End **clears the GPX span**: set `gpxActivityStartOrder` and `gpxActivityEndOrder` to `null` and fall back to full-day GPX (legacy) behavior.

---

## 5. Segment Distance Logic

### 5a. Decision per segment

For each segment from waypoint **A** → waypoint **B** (by `order`):

```text
if (gpxActivityStartOrder != null && gpxActivityEndOrder != null) {
  if (A.order >= gpxActivityStartOrder && B.order <= gpxActivityEndOrder) {
    → use calculateTravelWithGpx(A, B, gpxRoute)
  } else {
    → use calculateTravel(A, B, travelMode)   // Directions API
  }
} else {
  → legacy: full-day GPX (current behavior)
}
```

### 5b. Transport segments (before Trail Start and after Trail End)

Segments **before** Trail Start and **after** Trail End use **Google Maps** (Directions API) for distance and time:

- Distance between consecutive waypoints is calculated via **Google Maps** (`TravelCalculatorService.calculateTravel`).
- The **builder** indicates the **transportation method** (e.g. car, transit, walk) for each of these segments using the existing transport selector (`travelMode` on the waypoint).
- The **buyer** can override via `TripWaypointOverride` (travelMode, travelTime, travelDistance) — already implemented.

### 5c. Trail segments (from Trail Start to Trail End)

All segments **from** Trail Start **to** Trail End (inclusive) use the **trail (GPX) distance**:

- **Waypoints in between** Trail Start and Trail End **belong to the trail**: the distance between them is computed along the GPX (`calculateTravelWithGpx`), not via Google Maps.
- So: waypoint A → waypoint B uses GPX iff both A and B lie within the span [Trail Start order, Trail End order].

### 5d. Total day distance

When a span is set, **total distance = sum of all segment distances** (GPX segments + transport segments). This replaces assigning the full GPX distance to every segment.

### 5e. Example (concrete)

- Day already has **5 waypoints** (orders 0–4). Builder **adds the road** (GPX + AllTrails).
- **Trail Start** and **Trail End** are inserted **after** the 5 waypoints → they get orders **5** and **6** (so 7 waypoints total). They appear on the map at the GPX first and last coordinates.
- Builder **moves Trail Start up** so it becomes the **3rd** waypoint (order 2). Final order:
  - **0, 1** — waypoints **before** Trail Start (e.g. hotel, breakfast).
  - **2** — **Trail Start**.
  - **3, 4, 5** — waypoints **in between** (on the trail).
  - **6** — **Trail End**.

**Distance logic:**

- **0→1, 1→2:** Transport. Distance from **Google Maps** between each pair; builder sets transportation method for these segments.
- **2→3, 3→4, 4→5, 5→6:** Trail. Distance from **GPX** (waypoints in between belong to the trail distance).

---

## 6. Data Model Changes

### 6a. DayRoute ([lib/models/plan_model.dart](lib/models/plan_model.dart))

Add two nullable `int` fields:


| Field                   | Type   | Meaning                                                                  |
| ----------------------- | ------ | ------------------------------------------------------------------------ |
| `gpxActivityStartOrder` | `int?` | Order index of the Trail Start waypoint. `null` = legacy (full-day GPX). |
| `gpxActivityEndOrder`   | `int?` | Order index of the Trail End waypoint. `null` = legacy.                  |


A segment A→B uses **GPX** iff both are non-null **and** `A.order >= gpxActivityStartOrder` **and** `B.order <= gpxActivityEndOrder`.

- Add to `DayRoute.fromJson` / `toJson` (optional keys; no migration).
- Update `DayRoute.copyWith` and any clone/build sites.

### 6b. RouteWaypoint — identifying Trail Start / Trail End

We need to know **which** waypoints are Trail Start and Trail End for:

- **Builder:** Showing trail icon/badge and which waypoints to move.
- **Saving:** Writing `gpxActivityStartOrder` / `gpxActivityEndOrder` from the waypoints that are start/end.
- **Loading:** After loading a route with span set, marking the waypoints at those orders so the UI shows the badge.

**Approach:**

- **Option A (recommended):** Add optional flags (or a single `TrailRole?` enum) on `RouteWaypoint`, e.g. `bool? isTrailStart`, `bool? isTrailEnd`, or `TrailRole? trailRole` (none / start / end). When **saving** the route, scan `poiWaypoints` and set `gpxActivityStartOrder` / `gpxActivityEndOrder` from the waypoint(s) with that flag. When **loading**, set the flag on the waypoints at those orders (so we don’t need to persist the flag in Firestore if we derive it from the two order fields).
- **Option B:** Persist only the two order fields on `DayRoute`; in builder state, keep a separate “which waypoint ids are start/end” (e.g. from the two waypoints created at GPX-insert time) and when saving, resolve to order. Reader/builder UI resolves order → waypoint and shows badge.

**Serialization:** If we **infer** Trail Start/End from orders when loading, we do **not** need new fields on `RouteWaypoint` in Firestore. We only need the flags in memory when editing. When building the route for save, set the two order fields from the waypoints that have the flag (or that match the “trail start/end” ids in state).

### 6c. Files to update (data model)

- [lib/models/plan_model.dart](lib/models/plan_model.dart) — `DayRoute`: add `gpxActivityStartOrder`, `gpxActivityEndOrder`; `fromJson` / `toJson` / `copyWith`.
- [lib/models/route_waypoint.dart](lib/models/route_waypoint.dart) — Optional: add `TrailRole? trailRole` (or `isTrailStart` / `isTrailEnd`) for builder/display; decide whether to persist or infer from orders on load.
- [lib/state/day_form_state.dart](lib/state/day_form_state.dart) — Read/write new fields when building or updating the day’s route.
- [lib/services/adventure_save_service.dart](lib/services/adventure_save_service.dart) — Persist new fields when saving the day/route.
- Any other place that constructs or copies `DayRoute` — propagate the new fields.

---

## 7. Builder Logic Changes

### 7a. _calculateTravelTimes() — [lib/presentation/builder/route_builder_screen.dart](lib/presentation/builder/route_builder_screen.dart) ~2621

**Current:** For supported GPX activities, **skip** per-segment calculation (`continue`).

**New:**

- If `gpxActivityStartOrder` and `gpxActivityEndOrder` are both set: for each segment, apply the decision in §5a. Call `calculateTravelWithGpx` for segments inside the span and `calculateTravel` for segments outside; store `travelDistance` / `travelTime` (and geometry) on the destination waypoint.
- If either field is null: keep existing behavior (skip per-segment for supported GPX; full-day GPX).

### 7b. _updatePreview() — same file ~1741

- Apply the **same per-segment decision** (§5a).
- **Map geometry:** Build one combined path:
  - Segments **before** the trail: Directions API polyline (or stored geometry).
  - Segments **inside** the span: GPX polyline from `gpxRoute` / `widget.initial.geometry`.
  - Segments **after** the trail: Directions API polyline.
- Store/use these so the map can draw one continuous stitched line (see §9).

### 7c. Building DayRoute when saving

When the builder saves the route (e.g. in the callback that builds `DayRoute` from `_poiWaypoints`):

- If the day has GPX + supported activity and two waypoints are marked as Trail Start and Trail End, set `gpxActivityStartOrder` and `gpxActivityEndOrder` to their **current order** values.
- If one of them was deleted or the span was cleared, set both to `null`.

### 7d. Auto-insertion implementation (when builder adds the road)

When the builder adds the road (GPX + name + AllTrails/Komoot link):

1. Resolve the GPX route’s **first** and **last** coordinates (from `GpxRoute.trackPoints` or `simplifiedPoints`).
2. Create two `RouteWaypoint` instances:
  - **“Trail Start”** — position = first GPX coordinate; mark as Trail Start (e.g. `trailRole: TrailRole.start` or `isTrailStart: true`).
  - **“Trail End”** — position = last GPX coordinate; mark as Trail End.
3. Assign **order** so they are **appended at the end** of the current list: if list length is N, use orders N and N+1 (e.g. 0 and 1 if list was empty; 5 and 6 if there were 5 waypoints).
4. Insert both into `_poiWaypoints` and refresh the list and map. The builder then uses **existing move up / move down** to place them (e.g. move Trail Start to position 2); no new reorder logic.

---

## 8. Builder UI

### 8a. What the builder sees

- When the day has a **GPX route** and **supported activity**, the waypoint list shows Trail Start and Trail End as normal entries with a **trail icon or badge** so they are identifiable at a glance.

### 8b. Reordering — use existing logic only

- **Do not add new reorder logic.** Trail Start and Trail End are moved using the **existing** move-up / move-down (and any existing drag handles) that already exist for waypoints:
  - **Route builder:** [route_builder_screen.dart](lib/presentation/builder/route_builder_screen.dart) — `_moveWaypointUp`, `_moveWaypointDown`, `_canMoveUp`, `_canMoveDown`, and the same `ReorderControls` / list item UI used for other waypoints.
  - **Day form:** [day_form_state.dart](lib/state/day_form_state.dart) — `moveWaypointUp(String waypointId)`, `moveWaypointDown(String waypointId)`.
- When the builder moves Trail Start or Trail End up or down, their `order` changes like any other waypoint. On save, `gpxActivityStartOrder` and `gpxActivityEndOrder` are set from the **current order** of the waypoints that are marked as Trail Start and Trail End.

### 8c. Validation rules

- **Trail Start** order must be **strictly less than** Trail End order.
- Both must be within the current waypoint list.
- If the builder **deletes** Trail Start or Trail End: clear the span (`gpxActivityStartOrder` and `gpxActivityEndOrder` = `null`) and fall back to full-day GPX.
- If reordering would make start order ≥ end order, show an **inline validation error** and prevent saving until fixed.

### 8d. Transport mode outside the trail

- For waypoints **before** Trail Start and **after** Trail End, the builder sets `travelMode` using the **existing transport selector**. Ensure this selector is **not hidden** for these segments when the day has a GPX route.

---

## 9. Map Display

The map shows **one continuous route line** made of three stitched parts:


| Part              | Style                  | Source                              |
| ----------------- | ---------------------- | ----------------------------------- |
| **Before trail**  | Dashed or lighter line | Directions API polyline (transport) |
| **Trail segment** | Solid, colored line    | GPX polyline geometry               |
| **After trail**   | Dashed or lighter line | Directions API polyline (transport) |


Trail Start and Trail End pins should be **visually distinct** (e.g. trail/hiking icon). Their coordinates are the snapped GPX first/last (or as set by reorder/snap); no extra builder action required.

**Implementation note:** The code that builds `_previewRouteSegments` or the single `_previewGeometry` in the route builder should output segments in order and, where the segment is transport, use dashed style; where it is GPX, use solid style. The map widget that consumes this already supports multiple segments or a single geometry; ensure the stitched geometry is continuous (no gaps at boundaries).

---

## 10. Reader / Buyer View

- **Route totals:** `RouteInfoCalculatorService.calculateFromWaypoints` already sums `travelDistance` / `travelTime` from waypoints (and overrides). Once the builder stores correct per-segment values, reader totals are correct. No structural change.
- **Transport override:** Buyers can override transport mode (and time/distance) on segments before and after the trail via existing `TripWaypointOverride` and `_showTransportModeSheet`. No change required.

---

## 11. Backward Compatibility

- **Existing days** without `gpxActivityStartOrder` / `gpxActivityEndOrder`: both null → **full-day GPX** behavior (unchanged).
- **Firestore:** New fields are optional on the route object. **No migration** script needed.
- **Existing published plans:** Unaffected.

---

## 12. Out of Scope

- **Multiple GPX spans** in one day (one span per day only).
- Changing the **GPX file** itself from the waypoint list (existing flow unchanged).
- **Road/city trip** distance logic (confirmed unchanged).

---

## 13. Summary Diagram

```mermaid
flowchart LR
  subgraph segments [Per segment A to B]
    A[fromOrder toOrder]
    A --> B{start/end set?}
    B -->|No| C[Legacy: full-day GPX]
    B -->|Yes| D{Segment inside start..end?}
    D -->|Yes| E[GPX: calculateTravelWithGpx]
    D -->|No| F[Transport: calculateTravel]
    E --> G[Set waypoint distance/time]
    F --> G
  end
```



---

## 14. File Checklist


| Area       | File                                                                                                                                   | Change                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Model      | [lib/models/plan_model.dart](lib/models/plan_model.dart)                                                                               | DayRoute: `gpxActivityStartOrder`, `gpxActivityEndOrder`; JSON; copyWith                            |
| Model      | [lib/models/route_waypoint.dart](lib/models/route_waypoint.dart)                                                                       | Optional TrailRole / isTrailStart / isTrailEnd for builder (or infer from order on load)            |
| State      | [lib/state/day_form_state.dart](lib/state/day_form_state.dart)                                                                         | Read/write new order fields when building route                                                     |
| Save       | [lib/services/adventure_save_service.dart](lib/services/adventure_save_service.dart)                                                   | Persist new fields with day/route                                                                   |
| Builder    | [lib/presentation/builder/route_builder_screen.dart](lib/presentation/builder/route_builder_screen.dart)                               | Auto-insert on GPX add; _calculateTravelTimes; _updatePreview; build DayRoute with span; validation |
| Builder UI | [lib/components/builder/sequential_waypoint_list.dart](lib/components/builder/sequential_waypoint_list.dart) (or route_builder_screen) | Trail icon/badge for Trail Start/End; validation message when start >= end                          |
| Map        | Same route_builder_screen / map preview                                                                                                | Stitch segments: dashed transport + solid GPX = one continuous line                                 |


