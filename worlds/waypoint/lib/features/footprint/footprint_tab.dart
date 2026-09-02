import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:waypoint/core/constants/breakpoints.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/core/theme/spacing.dart';
import 'package:waypoint/features/footprint/footprint_calculator.dart';
import 'package:waypoint/features/footprint/footprint_input_builder.dart';
import 'package:waypoint/features/footprint/footprint_result.dart';
import 'package:waypoint/features/footprint/widgets/category_breakdown_row.dart';
import 'package:waypoint/features/footprint/widgets/co2_donut_chart.dart'
    show Co2DonutChart, Co2DonutChartLegend;
import 'package:waypoint/features/footprint/widgets/eco_tips.dart';
import 'package:waypoint/features/footprint/widgets/footprint_equivalents.dart';
import 'package:waypoint/models/plan_model.dart';
import 'package:waypoint/models/trip_selection_model.dart';
import 'package:waypoint/models/trip_waypoint_override_model.dart';

/// Data needed to build the footprint tab (plan or trip).
class FootprintTabData {
  final Plan plan;
  final PlanVersion version;
  final Map<int, TripDaySelection>? daySelections;
  final int personCount;
  /// When on trip: overrides from navigation overview (keyed by TripWaypointOverride.docId(dayNum, waypointId)).
  /// Used to apply user-customized transport per segment.
  final Map<String, TripWaypointOverride>? waypointOverrides;

  FootprintTabData({
    required this.plan,
    required this.version,
    this.daySelections,
    this.personCount = 1,
    this.waypointOverrides,
  });

  bool get isTrip => daySelections != null;
}

/// Footprint tab: CO2 summary, breakdown, equivalents, 1% profit line, tips.
class FootprintTab extends StatelessWidget {
  final FootprintTabData data;

  const FootprintTab({
    super.key,
    required this.data,
  });

  @override
  Widget build(BuildContext context) {
    final input = data.isTrip
        ? FootprintInputBuilder.fromTrip(
            data.version,
            data.daySelections!,
            personCount: data.personCount,
            waypointOverrides: data.waypointOverrides,
          )
        : FootprintInputBuilder.fromPlanVersion(
            data.version,
            personCount: data.personCount,
          );
    final result = FootprintCalculator().calculate(input);
    final tips = FootprintCalculator().generateTips(result);

    final width = MediaQuery.sizeOf(context).width;
    final horizontalPadding = WaypointBreakpoints.isDesktop(width)
        ? WaypointSpacing.contentHPadding
        : WaypointSpacing.md;

    final theme = Theme.of(context);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: WaypointSpacing.layoutMaxWidth),
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: horizontalPadding),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: WaypointSpacing.contentMaxWidth),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(WaypointSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // ── What you do (first overview) ─────────────────────────────
                  Text(
                    'What you do',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: theme.colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: WaypointSpacing.sm),
                  _HeaderCard(result: result),
                  const SizedBox(height: WaypointSpacing.lg),
                  _MoveMethodsSection(result: result),
                  if (result.transportLegs.isNotEmpty) ...[
                    const SizedBox(height: WaypointSpacing.lg),
                    _TransportLegsSection(legs: result.transportLegs),
                  ],
                  const SizedBox(height: WaypointSpacing.lg),
                  _GiveBackSection(
                    result: result,
                    locationName: data.plan.locations.isNotEmpty
                        ? data.plan.locations.first.shortName
                        : data.plan.location,
                  ),
                  if (tips.isNotEmpty) ...[
                    const SizedBox(height: WaypointSpacing.lg),
                    EcoTips(tips: tips),
                  ],
                  const SizedBox(height: WaypointSpacing.lg),
                  const _CommitmentBlock(),
                  const SizedBox(height: WaypointSpacing.xxl),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HeaderCard extends StatelessWidget {
  final FootprintResult result;

  const _HeaderCard({required this.result});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    final width = MediaQuery.sizeOf(context).width;
    final isDesktop = WaypointBreakpoints.isDesktop(width);
    final donutSize = isDesktop ? 160.0 : 120.0;

    return Card(
      color: theme.colorScheme.surfaceContainer,
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(WaypointSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Card title ──────────────────────────────────────────────────
            Text(
              'Total CO2 impact by category',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
                color: theme.colorScheme.onSurface.withValues(alpha: 0.8),
              ),
            ),

            const SizedBox(height: WaypointSpacing.sm),

            // ── Donut only (total is shown in the circle) ────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Co2DonutChart(
                  result: result,
                  size: donutSize,
                  showLegend: false,
                  centerLabelOnly: true,
                ),
              ],
            ),

            const SizedBox(height: WaypointSpacing.md),

            // ── Legend: horizontal list, no kg values ─────────────────────────
            Co2DonutChartLegend(result: result, showValues: false),
          ],
        ),
      ),
    );
  }
}

class _BreakdownSection extends StatelessWidget {
  final FootprintResult result;

  const _BreakdownSection({required this.result});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Breakdown',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: theme.colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        Card(
          color: theme.colorScheme.surfaceContainer,
          elevation: 0,
          child: Padding(
            padding: const EdgeInsets.all(WaypointSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CategoryBreakdownRow(
                  icon: Icons.hiking_outlined,
                  label: 'See & Do',
                  share: result.activityShare,
                  kgCO2: result.activityKgCO2,
                  color: FootprintPalette.activities,
                ),
                CategoryBreakdownRow(
                  icon: Icons.restaurant_outlined,
                  label: 'Eat & Drink',
                  share: result.restaurantShare,
                  kgCO2: result.restaurantKgCO2,
                  color: FootprintPalette.restaurants,
                ),
                CategoryBreakdownRow(
                  icon: Icons.hotel_outlined,
                  label: 'Sleep',
                  share: result.accommodationShare,
                  kgCO2: result.accommodationKgCO2,
                  color: FootprintPalette.accommodation,
                ),
                CategoryBreakdownRow(
                  icon: Icons.directions_car_outlined,
                  label: 'Move',
                  share: result.transportShare,
                  kgCO2: result.transportKgCO2,
                  color: FootprintPalette.transport,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Second card: breakdown of move methods (how you move between waypoints).
class _MoveMethodsSection extends StatelessWidget {
  final FootprintResult result;

  const _MoveMethodsSection({required this.result});

  String _labelForMode(FootprintTransportMode mode) {
    switch (mode) {
      case FootprintTransportMode.foot:
        return 'Foot';
      case FootprintTransportMode.bike:
        return 'Bike';
      case FootprintTransportMode.eScooter:
        return 'E-scooter';
      case FootprintTransportMode.publicTransport:
        return 'Public transport';
      case FootprintTransportMode.car:
        return 'Car';
      case FootprintTransportMode.taxi:
        return 'Taxi';
      case FootprintTransportMode.train:
        return 'Train';
      case FootprintTransportMode.flight:
        return 'Flight';
      case FootprintTransportMode.boat:
        return 'Boat';
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final legs = result.transportLegs;

    // Aggregate CO2 per transport mode (only modes that appear in legs).
    final byMode = <FootprintTransportMode, double>{};
    for (final leg in legs) {
      byMode[leg.mode] = (byMode[leg.mode] ?? 0) + leg.kgCO2;
    }

    final totalKg =
        byMode.values.fold<double>(0, (previousValue, element) => previousValue + element);

    // Show all transport types in the legend, even when 0 kg.
    final allModes = FootprintTransportMode.values;
    final allEntries = allModes
        .map((mode) => MapEntry(mode, byMode[mode] ?? 0.0))
        .toList()
      ..sort((a, b) => b.value.compareTo(a.value));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'How you move',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: theme.colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        Card(
          color: theme.colorScheme.surfaceContainer,
          elevation: 0,
          child: Padding(
            padding: const EdgeInsets.all(WaypointSpacing.md),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Donut on the left (only non-zero segments when there is data)
                SizedBox(
                  width: 160,
                  height: 160,
                  child: _MoveMethodsDonut(byMode: byMode, totalKg: totalKg),
                ),
                const SizedBox(width: WaypointSpacing.lg),
                // Legend: all transportation types, including 0 kg
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: allEntries.map((entry) {
                      final mode = entry.key;
                      final kg = entry.value;
                      final sharePct = totalKg > 0
                          ? (kg / totalKg * 100).round()
                          : 0;
                      final colorIndex =
                          FootprintTransportMode.values.indexOf(mode) %
                              FootprintPalette.transportModeColors.length;
                      final color = FootprintPalette
                          .transportModeColors[colorIndex];
                      return Padding(
                        padding:
                            const EdgeInsets.symmetric(vertical: WaypointSpacing.xs),
                        child: Row(
                          children: [
                            Container(
                              width: 10,
                              height: 10,
                              decoration: BoxDecoration(
                                color: color,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              '${_labelForMode(mode)}  ${kg.toStringAsFixed(1)} kg  ($sharePct%)',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.onSurface,
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Donut specifically for move methods (transport modes).
/// Shows only modes with non-zero kg; when totalKg is 0 shows a placeholder.
class _MoveMethodsDonut extends StatelessWidget {
  final Map<FootprintTransportMode, double> byMode;
  final double totalKg;

  const _MoveMethodsDonut({required this.byMode, required this.totalKg});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (totalKg <= 0) {
      return Center(
        child: Text(
          'No transport',
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.5),
          ),
        ),
      );
    }

    final entries = byMode.entries.toList()
      ..sort((a, b) => b.value.compareTo(a.value));

    const size = 160.0;
    final halfSize = size / 2;
    final centerHoleRadius = halfSize * 0.52;
    final ringRadius = halfSize - centerHoleRadius - 4;

    final sections = <PieChartSectionData>[];
    for (final entry in entries) {
      final mode = entry.key;
      final kg = entry.value;
      final index =
          FootprintTransportMode.values.indexOf(mode) %
              FootprintPalette.transportModeColors.length;
      final color = FootprintPalette.transportModeColors[index];
      sections.add(
        PieChartSectionData(
          value: kg,
          color: color,
          title: '',
          radius: ringRadius,
        ),
      );
    }

    return Stack(
      alignment: Alignment.center,
      children: [
        PieChart(
          PieChartData(
            sections: sections,
            sectionsSpace: 2,
            centerSpaceRadius: centerHoleRadius,
            pieTouchData: PieTouchData(enabled: true),
            startDegreeOffset: -90,
          ),
        ),
      ],
    );
  }
}

class _TransportLegsSection extends StatelessWidget {
  final List<FootprintLeg> legs;

  const _TransportLegsSection({required this.legs});

  /// Group legs by day and aggregate km + CO2 per day.
  static Map<int, ({double km, double kg})> _aggregateByDay(List<FootprintLeg> legs) {
    final byDay = <int, ({double km, double kg})>{};
    for (final l in legs) {
      final day = l.dayNum;
      final existing = byDay[day] ?? (km: 0.0, kg: 0.0);
      byDay[day] = (km: existing.km + l.distanceKm, kg: existing.kg + l.kgCO2);
    }
    return byDay;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final byDay = _aggregateByDay(legs);
    final dayNumbers = byDay.keys.toList()..sort();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Transport legs',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: theme.colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        Card(
          color: theme.colorScheme.surfaceContainer,
          elevation: 0,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: WaypointSpacing.md,
              vertical: WaypointSpacing.sm,
            ),
            child: Column(
              children: dayNumbers.map((dayNum) {
                final agg = byDay[dayNum]!;
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: WaypointSpacing.xs),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Day $dayNum',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      ),
                      Text(
                        '${agg.km.toStringAsFixed(1)} km',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(alpha: 0.8),
                        ),
                      ),
                      const SizedBox(width: WaypointSpacing.sm),
                      Text(
                        '${agg.kg.toStringAsFixed(1)} kg',
                        style: theme.textTheme.labelSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ),
        ),
      ],
    );
  }
}

class _GiveBackSection extends StatelessWidget {
  final FootprintResult result;
  final String locationName;

  const _GiveBackSection({
    required this.result,
    required this.locationName,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Give back to Nature',
          style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
                color: theme.colorScheme.onSurface,
              ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        Text(
          'Your trip to $locationName produces an average of ${result.totalKgCO2.toStringAsFixed(1)} kg of CO2. This is equivalent to:',
          style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurface,
              ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        FootprintEquivalents(
          equivalents: result.equivalents,
          introText: '',
          cardBackgroundColor: SemanticColors.infoLight,
        ),
      ],
    );
  }
}

class _CommitmentBlock extends StatelessWidget {
  const _CommitmentBlock();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withValues(alpha: 0.75);
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: WaypointSpacing.sm),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Waypoint is committed to the planet.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: muted,
                fontWeight: FontWeight.w500,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: WaypointSpacing.xs),
            Text(
              '1% of our profit goes directly to reforestation projects.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: muted,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
