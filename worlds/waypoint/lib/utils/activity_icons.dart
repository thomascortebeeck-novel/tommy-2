import 'package:flutter/material.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/models/plan_model.dart';

/// Shared color for activity category map markers (explore map, waypoint-style pins).
Color getActivityCategoryColor(ActivityCategory category) {
  switch (category) {
    case ActivityCategory.hiking:
      return BrandColors.primary;
    case ActivityCategory.cycling:
      return SemanticColors.info;
    case ActivityCategory.skis:
      return BrandColors.primaryLight;
    case ActivityCategory.climbing:
      return BrandColors.secondaryDark;
    case ActivityCategory.cityTrips:
      return SemanticColors.error;
    case ActivityCategory.tours:
      return BrandColors.successGreen;
    case ActivityCategory.roadTripping:
      return BrandColors.secondary;
  }
}

/// Shared IconData for activity categories (one source of truth app-wide).
IconData getActivityIconData(ActivityCategory category) {
  switch (category) {
    case ActivityCategory.hiking:
      return Icons.hiking;
    case ActivityCategory.cycling:
      return Icons.directions_bike;
    case ActivityCategory.skis:
      return Icons.downhill_skiing;
    case ActivityCategory.climbing:
      return Icons.terrain;
    case ActivityCategory.cityTrips:
      return Icons.location_city;
    case ActivityCategory.tours:
      return Icons.tour;
    case ActivityCategory.roadTripping:
      return Icons.directions_car;
  }
}

/// Shared IconData for accommodation types.
IconData getAccommodationIconData(AccommodationType type) {
  switch (type) {
    case AccommodationType.comfort:
      return Icons.hotel;
    case AccommodationType.adventure:
      return Icons.terrain; // or Icons.camping
  }
}

/// Icon for season chips (label carries the range, e.g. "Feb – Mar").
const IconData seasonChipIcon = Icons.calendar_month;

/// Icon for location chips.
const IconData locationChipIcon = Icons.location_on;
