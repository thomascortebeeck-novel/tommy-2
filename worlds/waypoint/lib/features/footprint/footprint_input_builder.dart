import 'package:waypoint/features/footprint/footprint_input.dart';
import 'package:waypoint/features/footprint/footprint_result.dart';
import 'package:waypoint/models/plan_model.dart';
import 'package:waypoint/models/trip_selection_model.dart';
import 'package:waypoint/models/trip_waypoint_override_model.dart';

/// Builds FootprintInput from plan/trip data.
/// Uses builder-recommended transport per segment (from route waypoints) on plan and as default on trip;
/// on trip, uses user customizations from navigation overview (waypoint overrides) when set.
class FootprintInputBuilder {
  /// Build from plan version: use builder-recommended transport per segment from day.route.poiWaypoints
  /// (activity types like hike/bike/ski can have different modes per segment). Falls back to one leg per day
  /// with version.transportationOptions when route/waypoints are missing.
  static FootprintInput fromPlanVersion(
    PlanVersion version, {
    int personCount = 1,
  }) {
    final transportLegs = _buildTransportLegsFromDays(
      version.days,
      defaultMode: _defaultTransportMode(version),
      overridesByDocId: null,
    );
    final accommodations = <FootprintAccommodationInput>[];
    final restaurants = <FootprintRestaurantInput>[];
    final activities = <FootprintActivityInput>[];

    for (final day in version.days) {

      for (final acc in day.accommodations) {
        accommodations.add(FootprintAccommodationInput(
          type: acc.type,
          nights: 1,
        ));
      }
      if (day.stay != null) {
        accommodations.add(FootprintAccommodationInput(
          type: day.stay!.type,
          nights: 1,
        ));
      }

      for (final rest in day.restaurants) {
        restaurants.add(FootprintRestaurantInput(
          type: rest.mealType.name,
        ));
      }

      for (final act in day.activities) {
        activities.add(FootprintActivityInput(type: act.description));
      }
    }

    return FootprintInput(
      transportLegs: transportLegs,
      accommodations: accommodations,
      restaurants: restaurants,
      activities: activities,
      personCount: personCount,
    );
  }

  /// Build from trip: use builder-recommended transport as default; when user has customized
  /// transport in the navigation overview, [waypointOverrides] (keyed by TripWaypointOverride.docId(dayNum, waypointId))
  /// override the segment mode and distance.
  static FootprintInput fromTrip(
    PlanVersion version,
    Map<int, TripDaySelection> daySelections, {
    int personCount = 1,
    Map<String, TripWaypointOverride>? waypointOverrides,
  }) {
    final transportLegs = _buildTransportLegsFromDays(
      version.days,
      defaultMode: _defaultTransportMode(version),
      overridesByDocId: waypointOverrides,
    );
    final accommodations = <FootprintAccommodationInput>[];
    final restaurants = <FootprintRestaurantInput>[];
    final activities = <FootprintActivityInput>[];

    for (final day in version.days) {
      final selection = daySelections[day.dayNum];

      if (selection?.selectedAccommodation != null) {
        accommodations.add(FootprintAccommodationInput(
          type: selection!.selectedAccommodation!.type,
          nights: 1,
        ));
      }

      for (final rest in selection?.selectedRestaurants.values ?? []) {
        restaurants.add(FootprintRestaurantInput(type: rest.type));
      }

      for (final act in selection?.selectedActivities ?? []) {
        activities.add(FootprintActivityInput(type: act.type));
      }
    }

    return FootprintInput(
      transportLegs: transportLegs,
      accommodations: accommodations,
      restaurants: restaurants,
      activities: activities,
      personCount: personCount,
    );
  }

  static FootprintTransportMode _defaultTransportMode(PlanVersion version) {
    if (version.transportationOptions.isEmpty) {
      return FootprintTransportMode.car;
    }
    final first = version.transportationOptions.first.types;
    if (first.isEmpty) return FootprintTransportMode.car;
    return footprintTransportFromPlan(first.first);
  }

  /// Build transport legs from version days. Uses per-segment mode/distance from day.route.poiWaypoints
  /// (builder-recommended; activity types can have different modes). On trip, [overridesByDocId] overrides per segment.
  static List<FootprintLegInput> _buildTransportLegsFromDays(
    List<DayItinerary> days, {
    required FootprintTransportMode defaultMode,
    Map<String, TripWaypointOverride>? overridesByDocId,
  }) {
    final transportLegs = <FootprintLegInput>[];
    for (final day in days) {
      final poiWaypoints = day.route?.poiWaypoints ?? [];
      if (poiWaypoints.length >= 2) {
        // Per-segment legs from builder waypoints (recommended transport per segment, e.g. hike/bike/ski).
        for (var i = 1; i < poiWaypoints.length; i++) {
          final wp = poiWaypoints[i] as Map<String, dynamic>;
          final waypointId = wp['id'] as String? ?? '';
          final override = overridesByDocId != null && waypointId.isNotEmpty
              ? overridesByDocId[TripWaypointOverride.docId(day.dayNum, waypointId)]
              : null;
          final modeStr = override?.travelMode ?? wp['travelMode'] as String?;
          final mode = modeStr != null && modeStr.isNotEmpty
              ? footprintTransportFromString(modeStr)
              : defaultMode;
          // Waypoint travelDistance is in meters; override travelDistance is in km.
          double distanceKm = 0.0;
          if (override?.travelDistance != null) {
            distanceKm = override!.travelDistance!;
          } else {
            final rawM = (wp['travelDistance'] as num?)?.toDouble();
            if (rawM != null && rawM > 0) distanceKm = rawM / 1000; // meters -> km
          }
          if (distanceKm <= 0) continue;
          transportLegs.add(FootprintLegInput(
            fromName: 'Day ${day.dayNum}',
            toName: 'Day ${day.dayNum}',
            mode: mode,
            distanceKm: distanceKm,
            dayNum: day.dayNum,
          ));
        }
      }
      if (transportLegs.where((l) => l.dayNum == day.dayNum).isEmpty && day.distanceKm > 0) {
        // Fallback: one leg per day (no or single waypoint, or no valid segments).
        transportLegs.add(FootprintLegInput(
          fromName: 'Day ${day.dayNum}',
          toName: 'Day ${day.dayNum}',
          mode: defaultMode,
          distanceKm: day.distanceKm,
          dayNum: day.dayNum,
        ));
      }
    }
    return transportLegs;
  }
}
