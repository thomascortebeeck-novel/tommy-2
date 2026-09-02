---
name: Download trip for offline
overview: Users can download a trip for offline access (view trip and waypoints without internet). Download action lives in the trip navigation bar next to like and invite; Profile gets a Downloads tab with an overview of downloaded trips.
todos:
  - id: firestore-persistence
    content: Enable Firestore offline persistence in main.dart (especially web)
    status: pending
  - id: offline-service
    content: Add OfflineTripService with download/remove/getDownloadedTripIds and SharedPreferences
    status: pending
  - id: drawer-download-icon
    content: Add download icon in StipplNavigationDrawer header next to like and invite (trip mode)
    status: pending
  - id: profile-downloads-tab
    content: Add Downloads tab on Profile leading to page with overview of downloaded trips
    status: pending
  - id: adventure-wire-download
    content: Wire AdventureDetailScreen to pass onDownload and show downloaded state to drawer
    status: pending
  - id: mytrips-offline-ux
    content: Optional offline hint and filter by downloaded when offline
    status: pending
  - id: docs-tests
    content: Update architecture.md; add unit tests for offline service
    status: pending
isProject: false
---

# Download Trip for Offline Access

## Goal

Users can **download a trip** and then **open it in the app and see all waypoints when offline**. No PDF, no offline tracking—just viewing the same trip detail and waypoints without network.

Two explicit UI requirements:

1. **Download on the navigation bar:** The download action is in the **trip navigation drawer** (left sidebar), in the **header row next to the like and invite member icons** (see screenshot: "Kingstrail with the boys" with share/like or invite/like). So users tap a download icon there to download the current trip for offline.
2. **Profile Downloads tab:** The **Profile page** gets a **Downloads** tab/section that leads to a **dedicated page** with an **overview of downloaded trips** (list of trips the user has marked for offline, with option to remove or open).

---

## Current state

- **Trips** are in Firestore: `trips/{tripId}` plus subcollections. Trip view loads trip then full plan via [PlanService.loadFullPlan](lib/services/plan_service.dart) (plan meta, versions, days with embedded route/waypoints).
- **Firestore offline persistence:** iOS/Android **enabled by default**; **web disabled by default**.
- **Existing “offline”** in the app = map tiles only ([OfflineTilesManager](lib/integrations/offline_manager.dart)). No download-trip or offline trip data layer.
- **architecture.md** mentions “Offline-First: Download plans for offline use” but it is not implemented for trip/plan data.

---

## Approach

Use **Firestore offline persistence** plus an **explicit “Download for offline”** action and a **local list of downloaded trip IDs**. The download control lives in the **drawer header** (next to like/invite); the **Profile** has a **Downloads** entry that opens an **overview page** of downloaded trips.

```mermaid
sequenceDiagram
  participant User
  participant Drawer
  participant OfflineService
  participant Firestore
  participant Prefs

  Note over User,Prefs: Online: Download from drawer
  User->>Drawer: Tap download icon (next to like/invite)
  Drawer->>OfflineService: downloadTripForOffline(tripId)
  OfflineService->>Firestore: getTripById + loadFullPlan + selections + overrides
  Firestore-->>OfflineService: data (cached)
  OfflineService->>Prefs: add tripId to downloaded list
  OfflineService-->>Drawer: success

  Note over User,Prefs: Profile: Downloads overview
  User->>Profile: Tap Downloads
  Profile->>OfflineService: getDownloadedTripIds()
  OfflineService->>Prefs: read list
  OfflineService-->>Profile: tripIds
  Profile->>Profile: Navigate to Downloads page
  User->>DownloadsPage: See list of downloaded trips
```



---

## Implementation plan

### 1. Enable Firestore offline persistence (especially web)

- In [main.dart](lib/main.dart), after Firebase init, set Firestore settings: `persistenceEnabled: true`. Document that it is default on mobile but must be set on web. Handle unsupported platforms (e.g. some web browsers) and log.

### 2. Offline download service and “downloaded” list

- **New service** (e.g. [lib/services/offline_trip_service.dart](lib/services/offline_trip_service.dart)):
  - `downloadTripForOffline(String tripId)`: get current user; call [TripService.getTripById](lib/services/trip_service.dart), [PlanService.loadFullPlan](lib/services/plan_service.dart)(planId), optionally [TripService.getDaySelections](lib/services/trip_service.dart) and [TripService.getWaypointOverrides](lib/services/trip_service.dart); persist `tripId` in SharedPreferences (e.g. `offline_downloaded_trip_ids` JSON list). Cap list size (e.g. 10–20).
  - `removeDownloadedTrip(String tripId)`, `getDownloadedTripIds()`, `isTripDownloaded(String tripId)`.
- Use existing TripService and PlanService; no duplicate Firestore logic.

### 3. Download icon in the navigation bar (drawer header)

- **Placement:** In the **trip detail screen**, the left sidebar is [StipplNavigationDrawer](lib/components/adventure/stippl_navigation_drawer.dart). The header shows the trip title (“Kingstrail with the boys”) and a **row of action icons**. In **trip mode** the row currently has **Invite** (person_add) and **Like** (heart). Add a **Download** icon in that same row (e.g. next to Like).
- **Changes in [StipplNavigationDrawer](lib/components/adventure/stippl_navigation_drawer.dart):**
  - Add optional `VoidCallback? onDownload` and `bool isDownloaded = false`.
  - In `_buildHeader`, in the `else` branch (trip mode), add an `IconButton` for download: icon e.g. `Icons.download_outlined` (or `Icons.offline_pin` when already downloaded), `onPressed: onDownload`, tooltip “Download for offline” / “Remove from offline”.
  - Place it in the same `Row` as Invite and Like (e.g. Invite, then Download, then Like).
- **Wiring in [AdventureDetailScreen](lib/presentation/adventure/adventure_detail_screen.dart):** When building the drawer for `AdventureMode.trip` and `widget.tripId != null`, pass `onDownload` that calls the new offline service’s download/remove, and `isDownloaded` from `getDownloadedTripIds().contains(tripId)`. After a successful download/remove, refresh state so the icon and tooltip update (and optionally show a SnackBar).

### 4. Profile: Downloads tab and overview page

- **Profile page ([profile_screen.dart](lib/presentation/profile/profile_screen.dart)):** Add a **Downloads** entry that navigates to a dedicated page. Options:
  - **Option A:** A **tab** at the top of the profile (e.g. “Profile” | “Downloads”) so the main profile and Downloads are two tabs; selecting “Downloads” shows the overview.
  - **Option B:** A **settings-style tile** in the profile content (e.g. under a “DOWNLOADS” or “OFFLINE” section): “Downloads” with subtitle “Trips available offline” and an icon (e.g. `Icons.download_outlined`), `onTap` → navigate to the Downloads overview page.
- **Downloads overview page (new):** New route and screen (e.g. `/profile/downloads` or `/downloads`) that:
  - Reads `getDownloadedTripIds()` from the offline service.
  - For each trip ID, optionally load trip metadata from Firestore (or from cache) to show title, dates, plan name. If offline and not in cache, show trip ID or “Unavailable offline”.
  - Renders a **list of downloaded trips** (cards or tiles): title, subtitle, “Open” (navigate to `/trip/:tripId`) and “Remove from offline” (call service, refresh list).
  - Empty state: “No downloaded trips. Open a trip and tap the download icon in the sidebar to add it here.”
- **Routing:** In [nav.dart](lib/nav.dart), add a route for the Downloads overview page and link it from Profile (tab or tile).

### 5. My Trips and opening a trip when offline

- **Opening a trip:** No change to [AdventureDetailScreen](lib/presentation/adventure/adventure_detail_screen.dart) load flow. With persistence, Firestore returns cached data when offline for previously read documents.
- **My Trips list:** Optional: when offline (e.g. via [connectivity_plus](https://pub.dev/packages/connectivity_plus)), show a hint “Showing downloaded trips” and/or filter to downloaded trip IDs; if user opens a trip not in cache, show “Not available offline. Download when online.”

### 6. Connectivity and UX

- Use **connectivity_plus** for offline detection; optional “Offline” indicator in app bar or trip detail.
- Do not block app when offline; allow navigation. Show “not available offline” only when a trip is opened and data is missing from cache.

### 7. Testing and docs

- Manual: Download from drawer, turn off network, open trip and confirm waypoints load; open Profile → Downloads and see the trip in the list; remove from Downloads page and confirm it disappears.
- Web: Enable persistence and repeat.
- Unit tests: Offline service add/remove/list and size limit (mock SharedPreferences).
- Update [architecture.md](architecture.md): document offline trip download, drawer download icon, and Profile Downloads page.

---

## Summary of changes


| Area                                                                                    | Change                                                                                                                                                                     |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [main.dart](lib/main.dart)                                                              | Enable Firestore `persistenceEnabled` after Firebase init (web + explicit on mobile).                                                                                      |
| New service                                                                             | [offline_trip_service.dart](lib/services/offline_trip_service.dart): download (preload + save tripIds), remove, getDownloadedTripIds, isTripDownloaded; SharedPreferences. |
| [stippl_navigation_drawer.dart](lib/components/adventure/stippl_navigation_drawer.dart) | Add download icon in header row (trip mode) next to invite and like; `onDownload`, `isDownloaded`.                                                                         |
| [adventure_detail_screen.dart](lib/presentation/adventure/adventure_detail_screen.dart) | Wire drawer `onDownload` and `isDownloaded` to offline service; refresh after download/remove.                                                                             |
| [profile_screen.dart](lib/presentation/profile/profile_screen.dart)                     | Add Downloads tab or Downloads tile that navigates to the overview page.                                                                                                   |
| New screen                                                                              | Downloads overview page: list of downloaded trips (from getDownloadedTripIds + trip metadata), Open and Remove from offline.                                               |
| [nav.dart](lib/nav.dart)                                                                | New route for Downloads overview (e.g. `/profile/downloads`).                                                                                                              |
| architecture.md                                                                         | Document offline trip download, drawer download icon, Profile Downloads.                                                                                                   |


---

## Out of scope

- PDF or other export.
- Offline tracking (GPS).
- Offline map tiles (already exist separately).

