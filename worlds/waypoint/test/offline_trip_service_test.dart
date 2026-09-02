import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:waypoint/services/offline_trip_service.dart';

void main() {
  group('OfflineTripService', () {
    setUp(() {
      SharedPreferences.setMockInitialValues({});
    });

    test('getDownloadedTripIds returns empty when none stored', () async {
      final service = OfflineTripService();
      final ids = await service.getDownloadedTripIds();
      expect(ids, isEmpty);
    });

    test('getDownloadedTripIds returns stored list', () async {
      SharedPreferences.setMockInitialValues({
        'offline_downloaded_trip_ids': jsonEncode(['trip1', 'trip2']),
      });
      final service = OfflineTripService();
      final ids = await service.getDownloadedTripIds();
      expect(ids, ['trip1', 'trip2']);
    });

    test('removeDownloadedTrip removes id from list', () async {
      SharedPreferences.setMockInitialValues({
        'offline_downloaded_trip_ids': jsonEncode(['trip1', 'trip2']),
      });
      final service = OfflineTripService();
      await service.removeDownloadedTrip('trip1');
      final ids = await service.getDownloadedTripIds();
      expect(ids, ['trip2']);
    });

    test('isTripDownloaded returns true when id in list', () async {
      SharedPreferences.setMockInitialValues({
        'offline_downloaded_trip_ids': jsonEncode(['trip1']),
      });
      final service = OfflineTripService();
      expect(await service.isTripDownloaded('trip1'), isTrue);
      expect(await service.isTripDownloaded('trip2'), isFalse);
    });
  });
}
