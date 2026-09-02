import 'package:flutter/material.dart';
import 'package:waypoint/core/models/waypoint_category.dart';

/// Expense category keys stored in Firestore (trips/expenses).
/// Matches the 4 waypoint categories: Sleep, Eat & Drink, Do & See, Move.
class ExpenseCategoryKeys {
  ExpenseCategoryKeys._();

  static const String sleep = 'sleep';
  static const String eatDrink = 'eat_drink';
  static const String doSee = 'do_see';
  static const String move = 'move';

  static const List<String> all = [sleep, eatDrink, doSee, move];
}

/// Single source of truth for expense category labels and icons (Treasure tab, add/edit screen).
/// Uses [WaypointCategoryLabels] for consistent wording across the app.
class ExpenseCategoryInfo {
  ExpenseCategoryInfo._();

  static String label(String? categoryKey) {
    if (categoryKey == null || categoryKey.isEmpty) return 'Other';
    switch (categoryKey) {
      case ExpenseCategoryKeys.sleep:
        return WaypointCategoryLabels.sleep;
      case ExpenseCategoryKeys.eatDrink:
        return WaypointCategoryLabels.eat;
      case ExpenseCategoryKeys.doSee:
        return WaypointCategoryLabels.doAndSee;
      case ExpenseCategoryKeys.move:
        return WaypointCategoryLabels.move;
      default:
        return 'Other';
    }
  }

  static IconData icon(String? categoryKey) {
    if (categoryKey == null || categoryKey.isEmpty) return Icons.payments_outlined;
    switch (categoryKey) {
      case ExpenseCategoryKeys.sleep:
        return Icons.bed_outlined;
      case ExpenseCategoryKeys.eatDrink:
        return Icons.restaurant_outlined;
      case ExpenseCategoryKeys.doSee:
        return Icons.explore_outlined;
      case ExpenseCategoryKeys.move:
        return Icons.directions_car_outlined;
      default:
        return Icons.payments_outlined;
    }
  }

  /// Index for ordering (Sleep=0, Eat=1, Do=2, Move=3). Used for donut segment order.
  static int index(String? categoryKey) {
    if (categoryKey == null || categoryKey.isEmpty) return -1;
    final i = ExpenseCategoryKeys.all.indexOf(categoryKey);
    return i >= 0 ? i : -1;
  }
}
