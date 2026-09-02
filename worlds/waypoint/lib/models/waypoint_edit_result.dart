import 'package:waypoint/models/plan_model.dart';

/// Result of the waypoint add/edit full-page flow.
/// Caller uses [context.push<WaypointEditResult>] and switches on the subtype.
sealed class WaypointEditResult {}

/// User saved the waypoint (add or update). Apply [route] to the day's route.
/// For trail-type waypoints, optional [trailDisplayName], [trailDescription], [komootLink], [allTrailsLink]
/// are applied to the day's Route & links state by the caller.
class WaypointSaved extends WaypointEditResult {
  final DayRoute route;
  final String? trailDisplayName;
  final String? trailDescription;
  final String? komootLink;
  final String? allTrailsLink;
  WaypointSaved(
    this.route, {
    this.trailDisplayName,
    this.trailDescription,
    this.komootLink,
    this.allTrailsLink,
  });
}

/// User deleted the waypoint (edit mode only). Remove waypoint [waypointId] from the day's poiWaypoints.
class WaypointDeleted extends WaypointEditResult {
  final String waypointId;
  WaypointDeleted(this.waypointId);
}
