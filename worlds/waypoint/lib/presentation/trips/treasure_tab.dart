import 'package:firebase_auth/firebase_auth.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:waypoint/core/constants/expense_categories.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/models/expense_model.dart';
import 'package:waypoint/models/user_model.dart';
import 'package:waypoint/services/expense_service.dart';
import 'package:waypoint/services/invite_service.dart';
import 'package:waypoint/theme/waypoint_spacing.dart';
import 'package:waypoint/theme/waypoint_typography.dart';
import 'package:waypoint/layout/responsive_content_layout.dart';
import 'package:waypoint/presentation/trips/add_edit_expense_screen.dart';

extension _FirstOrNull<E> on Iterable<E> {
  E? get firstOrNull => isEmpty ? null : first;
}

/// Treasure (expenses) tab content for the trip page: list by date, totals, FAB to add.
class TreasureTab extends StatefulWidget {
  final String tripId;
  final String? tripTitle;

  const TreasureTab({
    super.key,
    required this.tripId,
    this.tripTitle,
  });

  @override
  State<TreasureTab> createState() => _TreasureTabState();
}

class _TreasureTabState extends State<TreasureTab> {
  final ExpenseService _expenseService = ExpenseService();
  final InviteService _inviteService = InviteService();
  List<UserModel> _members = [];
  bool _membersLoaded = false;

  @override
  void initState() {
    super.initState();
    _loadMembers();
  }

  Future<void> _loadMembers() async {
    final list = await _inviteService.getMembersDetails(widget.tripId);
    if (mounted) {
      setState(() {
        _members = list;
        _membersLoaded = true;
      });
    }
  }

  String _userDisplayName(String userId) {
    final me = FirebaseAuth.instance.currentUser?.uid;
    final u = _members.where((m) => m.id == userId).firstOrNull;
    if (u == null) return 'Unknown';
    if (me != null && u.id == me) return '${u.displayName} (Me)';
    return u.displayName;
  }

  String _formatCurrency(String code, double amount) {
    final symbol = _currencySymbol(code);
    return '$symbol ${NumberFormat('#,##0.00', 'en_US').format(amount)}';
  }

  String _currencySymbol(String code) {
    switch (code.toUpperCase()) {
      case 'EUR':
        return '€';
      case 'USD':
        return '\$';
      case 'GBP':
        return '£';
      default:
        return code;
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: MediaQuery.of(context).size.height,
        ),
        child: ResponsiveContentLayout(
          content: StreamBuilder<List<TripExpense>>(
            stream: _expenseService.streamExpenses(widget.tripId),
            builder: (context, snapshot) {
              final expenses = snapshot.data ?? [];
              final hasData = snapshot.hasData;
              final isLoading = snapshot.connectionState == ConnectionState.waiting && !snapshot.hasData;

              if (isLoading) {
                return const Padding(
                  padding: EdgeInsets.all(48),
                  child: Center(child: CircularProgressIndicator()),
                );
              }

              final currentUserId = FirebaseAuth.instance.currentUser?.uid;
              double myTotal = 0;
              double totalAll = 0;
              for (final e in expenses) {
                totalAll += e.amount;
                if (currentUserId != null && e.participantIds.contains(currentUserId)) {
                  final share = _shareForUser(e, currentUserId);
                  myTotal += share;
                }
              }

              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: WaypointSpacing.sectionGap),
                  // Page header
                  Text(
                    'Treasure',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Track and split trip expenses',
                    style: WaypointTypography.bodyMedium.copyWith(
                      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.75),
                    ),
                  ),
                  const SizedBox(height: WaypointSpacing.sectionGap),
                  // Summary row
                  Row(
                    children: [
                      Expanded(
                        child: _SummaryChip(
                          label: 'My expenses',
                          amount: myTotal,
                          currencyCode: expenses.isNotEmpty ? expenses.first.currencyCode : 'EUR',
                          format: _formatCurrency,
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: _SummaryChip(
                          label: 'Total expenses',
                          amount: totalAll,
                          currencyCode: expenses.isNotEmpty ? expenses.first.currencyCode : 'EUR',
                          format: _formatCurrency,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: WaypointSpacing.subsectionGap),
                  // Spending by category (donut) when we have expenses
                  if (hasData && expenses.isNotEmpty) ...[
                    _SpendingByCategoryCard(
                      expenses: expenses,
                      currencyCode: expenses.first.currencyCode,
                      formatCurrency: _formatCurrency,
                    ),
                    const SizedBox(height: WaypointSpacing.sectionGap),
                  ],
                  if (!hasData || expenses.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Center(
                        child: Column(
                          children: [
                            Icon(Icons.savings_outlined, size: 64, color: Theme.of(context).colorScheme.outline),
                            const SizedBox(height: 16),
                            Text(
                              'No expenses yet',
                              style: WaypointTypography.titleMedium.copyWith(
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Tap + to add your first expense',
                              style: WaypointTypography.bodyMedium.copyWith(
                                color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.75),
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                  else
                    ..._buildGroupedExpenses(expenses),
                  const SizedBox(height: 80),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  double _shareForUser(TripExpense e, String userId) {
    if (!e.participantIds.contains(userId)) return 0;
    switch (e.splitType) {
      case ExpenseSplitType.equal:
        return e.participantIds.isEmpty ? 0 : e.amount / e.participantIds.length;
      case ExpenseSplitType.amounts:
        return e.splitAmounts[userId] ?? 0;
      case ExpenseSplitType.parts:
        final totalParts = e.splitParts.values.fold<int>(0, (a, b) => a + b);
        if (totalParts == 0) return 0;
        final parts = e.splitParts[userId] ?? 0;
        return e.amount * (parts / totalParts);
    }
  }

  List<Widget> _buildGroupedExpenses(List<TripExpense> expenses) {
    final byDate = <String, List<TripExpense>>{};
    for (final e in expenses) {
      final key = DateFormat('d MMM yyyy').format(e.date).toUpperCase();
      byDate.putIfAbsent(key, () => []).add(e);
    }
    final sortedDates = byDate.keys.toList()..sort((a, b) {
      final d1 = byDate[a]!.first.date;
      final d2 = byDate[b]!.first.date;
      return d2.compareTo(d1);
    });

    return sortedDates.map((dateKey) {
      final list = byDate[dateKey]!;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 16, bottom: 8),
            child: Text(
              dateKey,
              style: WaypointTypography.titleSmall.copyWith(
                color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.85),
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          ...list.map((e) => _ExpenseTile(
                expense: e,
                paidByName: _userDisplayName(e.paidByUserId),
                formatCurrency: (code, amount) => _formatCurrency(code, amount),
                onTap: () => _openEditExpense(e),
                onDelete: () => _deleteExpense(e),
              )),
        ],
      );
    }).toList();
  }

  Future<void> _openEditExpense(TripExpense expense) async {
    if (!_membersLoaded) return;
    final updated = await Navigator.of(context).push<TripExpense>(
      MaterialPageRoute(
        builder: (context) => AddEditExpenseScreen(
          tripId: widget.tripId,
          members: _members,
          existing: expense,
        ),
      ),
    );
    if (updated != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Expense updated'), behavior: SnackBarBehavior.floating),
      );
    }
  }

  Future<void> _deleteExpense(TripExpense expense) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete expense'),
        content: Text('Delete "${expense.title}"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.error),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await _expenseService.deleteExpense(widget.tripId, expense.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Expense deleted'), behavior: SnackBarBehavior.floating),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to delete: $e'), behavior: SnackBarBehavior.floating),
        );
      }
    }
  }

}

class _SummaryChip extends StatelessWidget {
  final String label;
  final double amount;
  final String currencyCode;
  final String Function(String code, double amount) format;

  const _SummaryChip({
    required this.label,
    required this.amount,
    required this.currencyCode,
    required this.format,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(WaypointSpacing.radiusMd),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: WaypointTypography.bodySmall.copyWith(
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.8),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            format(currencyCode, amount),
            style: WaypointTypography.titleMedium.copyWith(
              fontWeight: FontWeight.w700,
              color: Theme.of(context).colorScheme.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

class _ExpenseTile extends StatelessWidget {
  final TripExpense expense;
  final String paidByName;
  final String Function(String code, double amount) formatCurrency;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  const _ExpenseTile({
    required this.expense,
    required this.paidByName,
    required this.formatCurrency,
    required this.onTap,
    required this.onDelete,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: WaypointSpacing.cardGap),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(WaypointSpacing.cardRadius),
        child: Padding(
          padding: const EdgeInsets.all(WaypointSpacing.cardPadding),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  ExpenseCategoryInfo.icon(expense.categoryKey),
                  size: 24,
                  color: theme.colorScheme.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      expense.title,
                      style: WaypointTypography.bodyMedium.copyWith(
                        fontWeight: FontWeight.w600,
                        color: theme.colorScheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Paid by $paidByName',
                      style: WaypointTypography.bodySmall.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),
              Text(
                formatCurrency(expense.currencyCode, expense.amount),
                style: WaypointTypography.bodyMedium.copyWith(
                  fontWeight: FontWeight.w600,
                  color: theme.colorScheme.onSurface,
                ),
              ),
              PopupMenuButton<String>(
                icon: Icon(Icons.more_vert, size: 20, color: theme.colorScheme.onSurface),
                onSelected: (v) {
                  if (v == 'delete') onDelete();
                },
                itemBuilder: (ctx) => [
                  const PopupMenuItem(value: 'delete', child: Text('Delete')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

}

/// Spending by category donut card (Sleep, Eat & Drink, Do & See, Move).
/// Uses [FootprintPalette] for segment colors to match branding.
class _SpendingByCategoryCard extends StatelessWidget {
  final List<TripExpense> expenses;
  final String currencyCode;
  final String Function(String code, double amount) formatCurrency;

  const _SpendingByCategoryCard({
    required this.expenses,
    required this.currencyCode,
    required this.formatCurrency,
  });

  static const _categoryKeys = [
    ExpenseCategoryKeys.sleep,
    ExpenseCategoryKeys.eatDrink,
    ExpenseCategoryKeys.doSee,
    ExpenseCategoryKeys.move,
  ];
  static const _categoryColors = [
    FootprintPalette.accommodation,
    FootprintPalette.restaurants,
    FootprintPalette.activities,
    FootprintPalette.transport,
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final amounts = <String, double>{};
    for (final k in _categoryKeys) {
      amounts[k] = 0.0;
    }
    for (final e in expenses) {
      final key = e.categoryKey != null && e.categoryKey!.isNotEmpty
          ? e.categoryKey!
          : ExpenseCategoryKeys.doSee;
      amounts[key] = (amounts[key] ?? 0) + e.amount;
    }
    final values = _categoryKeys.map((k) => amounts[k] ?? 0).toList();
    final total = values.fold<double>(0, (a, b) => a + b);

    if (total <= 0) {
      return const SizedBox.shrink();
    }

    // Donut ~200px; center hole ~55% of radius, legend below (matches footprint pattern).
    const chartSize = 200.0;
    final halfSize = chartSize / 2;
    final centerHoleRadius = halfSize * 0.52;
    final ringRadius = halfSize - centerHoleRadius - 4;
    final emptyColor = theme.colorScheme.onSurface.withValues(alpha: 0.07);

    final sections = <PieChartSectionData>[];
    for (var i = 0; i < 4; i++) {
      var value = values[i];
      final isZero = value <= 0;
      if (isZero) value = total * 0.008;
      final fraction = isZero ? 0.0 : value / total;
      final showLabel = !isZero && fraction > 0.08;
      sections.add(
        PieChartSectionData(
          value: value,
          color: isZero ? emptyColor : _categoryColors[i],
          title: showLabel ? ExpenseCategoryInfo.label(_categoryKeys[i]) : '',
          titleStyle: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w700,
            fontSize: 10,
            shadows: [
              Shadow(color: Colors.black38, offset: Offset(0, 1), blurRadius: 2),
            ],
          ),
          titlePositionPercentageOffset: 0.60,
          radius: ringRadius,
        ),
      );
    }

    final centerValueFontSize = (halfSize * 0.22).clamp(11.0, 14.0);
    final centerLabelFontSize = (centerValueFontSize * 0.6).clamp(8.0, 10.0);

    return Container(
      padding: const EdgeInsets.all(WaypointSpacing.cardPadding),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(WaypointSpacing.cardRadius),
        border: Border.all(color: theme.colorScheme.outline.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Spending by Category',
            style: WaypointTypography.titleSmall.copyWith(
              fontWeight: FontWeight.w600,
              color: theme.colorScheme.onSurface,
            ),
          ),
          const SizedBox(height: 12),
          Center(
            child: SizedBox(
              width: chartSize,
              height: chartSize,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  PieChart(
                    PieChartData(
                      sections: sections,
                      sectionsSpace: 2,
                      centerSpaceRadius: centerHoleRadius,
                      pieTouchData: PieTouchData(enabled: false),
                      startDegreeOffset: -90,
                    ),
                  ),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        'Total',
                        style: TextStyle(
                          fontSize: centerLabelFontSize,
                          fontWeight: FontWeight.w500,
                          color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                        ),
                      ),
                      const SizedBox(height: 1),
                      Text(
                        formatCurrency(currencyCode, total),
                        style: TextStyle(
                          fontSize: centerValueFontSize,
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 6,
            children: List.generate(4, (i) {
              final amt = values[i];
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: _categoryColors[i],
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    '${ExpenseCategoryInfo.label(_categoryKeys[i])} ${formatCurrency(currencyCode, amt)}',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              );
            }),
          ),
        ],
      ),
    );
  }
}
