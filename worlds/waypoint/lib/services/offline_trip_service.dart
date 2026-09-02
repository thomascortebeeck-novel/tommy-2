import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:waypoint/services/plan_service.dart';
import 'package:waypoint/services/trip_service.dart';
import 'package:waypoint/utils/logger.dart';

/// Maximum number of trip IDs to keep in the downloaded list (LRU-style: newest first).
const int kOfflineDownloadedTripIdsMax = 20;

const String _kPrefKeyDownloadedTripIds = 'offline_downloaded_trip_ids';

/// Service for marking trips as "downloaded for offline" and persisting the list.
/// Does not duplicate Firestore logic; uses [TripService] and [PlanService] to
/// preload data so Firestore's offline cache is populated.
/// Trip/Plan services are created lazily so unit tests can exercise persistence
/// without initializing Firebase.
class OfflineTripService {
  TripService? _tripService;
  PlanService? _planService;
  TripService get _trip => _tripService ??= TripService();
  PlanService get _plan => _planService ??= PlanService();

  /// Preloads trip + full plan (and optional trip subcollections) into Firestore
  /// cache, then adds [tripId] to the local downloaded list.
  /// Call when the user has network (e.g. "Download for offline" in the drawer).
  /// [userId] optional; if provided we still preload so cache is filled.
  Future<void> downloadTripForOffline(String tripId, {String? userId}) async {
    try {
      final trip = await _trip.getTripById(tripId);
      if (trip == null) {
        Log.w('OfflineTrip', 'Trip not found: $tripId');
        throw Exception('Trip not found');
      }

      await _plan.loadFullPlan(trip.planId);

      try {
        await _trip.getDaySelections(tripId);
        await _trip.getWaypointOverrides(tripId);
      } catch (e) {
        if (kDebugMode) debugPrint('OfflineTrip: optional subcollections failed: $e');
      }

      final prefs = await SharedPreferences.getInstance();
      final list = await _getDownloadedTripIdsFromPrefs(prefs);
      if (list.contains(tripId)) {
        return;
      }
      list.insert(0, tripId);
      while (list.length > kOfflineDownloadedTripIdsMax) {
        list.removeLast();
      }
      await prefs.setString(_kPrefKeyDownloadedTripIds, jsonEncode(list));
      Log.i('OfflineTrip', 'Downloaded for offline: $tripId');
    } catch (e) {
      Log.e('OfflineTrip', 'downloadTripForOffline failed', e);
      rethrow;
    }
  }

  Future<void> removeDownloadedTrip(String tripId) async {
    final prefs = await SharedPreferences.getInstance();
    final list = await _getDownloadedTripIdsFromPrefs(prefs);
    list.remove(tripId);
    await prefs.setString(_kPrefKeyDownloadedTripIds, jsonEncode(list));
    Log.i('OfflineTrip', 'Removed from offline: $tripId');
  }

  Future<List<String>> getDownloadedTripIds() async {
    final prefs = await SharedPreferences.getInstance();
    return _getDownloadedTripIdsFromPrefs(prefs);
  }

  Future<bool> isTripDownloaded(String tripId) async {
    final list = await getDownloadedTripIds();
    return list.contains(tripId);
  }

  Future<List<String>> _getDownloadedTripIdsFromPrefs(SharedPreferences prefs) async {
    final raw = prefs.getString(_kPrefKeyDownloadedTripIds);
    if (raw == null || raw.isEmpty) return [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return [];
      return List<String>.from(decoded.whereType<String>());
    } catch (_) {
      return [];
    }
  }
}
