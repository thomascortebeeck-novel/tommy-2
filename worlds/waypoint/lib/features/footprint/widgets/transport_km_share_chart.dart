import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/core/theme/spacing.dart';
import 'package:waypoint/features/footprint/footprint_result.dart';

/// Label for each transport mode (for legend/chart).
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

/// Color for a transport mode from FootprintPalette (by enum index).
Color _colorForMode(FootprintTransportMode mode) {
  final index = FootprintTransportMode.values.indexOf(mode);
  final colors = FootprintPalette.transportModeColors;
  return colors[index % colors.length];
}

/// Section showing share of distance (km) per transport method. Empty state when no legs.
class TransportKmShareChart extends StatelessWidget {
  final FootprintResult result;
  final double chartSize;

  const TransportKmShareChart({
    super.key,
    required this.result,
    this.chartSize = 140,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final kmShare = result.kmShareByMode;

    if (result.transportLegs.isEmpty || kmShare.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Distance by transport',
            style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: theme.colorScheme.onSurface,
                ),
          ),
          const SizedBox(height: WaypointSpacing.sm),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(WaypointSpacing.lg),
              child: Center(
                child: Text(
                  'No transport data',
                  style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                ),
              ),
            ),
          ),
        ],
      );
    }

    final totalKm = result.totalTransportKm;
    final sections = <PieChartSectionData>[];
    final entries = kmShare.entries.toList()
      ..sort((a, b) => b.value.share.compareTo(a.value.share));

    for (final e in entries) {
      sections.add(
        PieChartSectionData(
          value: e.value.km,
          color: _colorForMode(e.key),
          title: '',
          radius: chartSize / 2 - 16,
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Distance by transport',
          style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
                color: theme.colorScheme.onSurface,
              ),
        ),
        const SizedBox(height: WaypointSpacing.sm),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(WaypointSpacing.md),
            child: Column(
              children: [
                SizedBox(
                  width: chartSize,
                  height: chartSize,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      PieChart(
                        PieChartData(
                          sections: sections,
                          sectionsSpace: 1,
                          centerSpaceRadius: chartSize / 4,
                          pieTouchData: PieTouchData(enabled: false),
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            '${totalKm.toStringAsFixed(0)} km',
                            style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: theme.colorScheme.onSurface,
                                ),
                          ),
                          Text(
                            'total',
                            style: theme.textTheme.labelSmall?.copyWith(
                                  color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                                ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: WaypointSpacing.md),
                Wrap(
                  spacing: WaypointSpacing.sm,
                  runSpacing: WaypointSpacing.xs,
                  children: entries.map((e) {
                    final pct = (e.value.share * 100).round();
                    return Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 12,
                          height: 12,
                          decoration: BoxDecoration(
                            color: _colorForMode(e.key),
                            shape: BoxShape.rectangle,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '${_labelForMode(e.key)} $pct%',
                          style: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onSurface,
                              ),
                        ),
                      ],
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
