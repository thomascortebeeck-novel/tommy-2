import 'package:flutter/material.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/core/theme/spacing.dart';
import 'package:waypoint/features/footprint/footprint_result.dart';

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

/// Transport efficiency subsection: shows share of distance by mode (e.g. Flight 85%, Train 10%, Car 5%).
class TransportEfficiencyRow extends StatelessWidget {
  final FootprintResult result;

  const TransportEfficiencyRow({super.key, required this.result});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final kmShare = result.kmShareByMode;
    if (kmShare.isEmpty) return const SizedBox.shrink();

    final entries = kmShare.entries.toList()
      ..sort((a, b) => b.value.share.compareTo(a.value.share));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: WaypointSpacing.md),
        Padding(
          padding: const EdgeInsets.only(bottom: WaypointSpacing.xs),
          child: Text(
            'Transport efficiency',
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w600,
              color: theme.colorScheme.onSurface,
            ),
          ),
        ),
        Wrap(
          spacing: WaypointSpacing.md,
          runSpacing: WaypointSpacing.xs,
          children: entries.map((e) {
            final pct = (e.value.share * 100).round();
            final index = FootprintTransportMode.values.indexOf(e.key);
            final color = FootprintPalette.transportModeColors[index % FootprintPalette.transportModeColors.length];
            return Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: color,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  '${_labelForMode(e.key)} $pct%',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface,
                  ),
                ),
              ],
            );
          }).toList(),
        ),
      ],
    );
  }
}
