import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:waypoint/core/theme/colors.dart';
import 'package:waypoint/core/theme/spacing.dart';
import 'package:waypoint/features/footprint/footprint_result.dart';

/// Segment colors for footprint CO2 categories. Use [FootprintPalette] from theme.
@Deprecated('Use FootprintPalette in waypoint/core/theme/colors.dart')
class FootprintChartColors {
  static const Color transport = FootprintPalette.transport;
  static const Color accommodation = FootprintPalette.accommodation;
  static const Color restaurants = FootprintPalette.restaurants;
  static const Color activities = FootprintPalette.activities;
}

/// Donut chart showing CO2 breakdown by category (trip footprint).
///
/// Design goals:
/// - Well-proportioned ring (not paper-thin, not chunky — ~30% of radius)
/// - No clipping artefacts — chart renders fully within its SizedBox
/// - Segment labels appear on ring when size ≥ 160 and share > 8%
/// - "Total / value" stacked neatly in the center hole
class Co2DonutChart extends StatelessWidget {
  final FootprintResult result;

  /// Diameter of the chart circle in logical pixels.
  final double size;
  final bool showLegend;

  /// When true, center shows only the value (e.g. "19 kg"); no "Total" or category.
  final bool centerLabelOnly;

  const Co2DonutChart({
    super.key,
    required this.result,
    this.size = 180,
    this.showLegend = true,
    this.centerLabelOnly = false,
  });

  static const _categoryLabels = [
    'See & Do',
    'Eat & Drink',
    'Sleep',
    'Move',
  ];
  static const _categoryShortLabels = ['See & Do', 'Eat & Drink', 'Sleep', 'Move'];
  static const _categoryColors = [
    FootprintPalette.activities,
    FootprintPalette.restaurants,
    FootprintPalette.accommodation,
    FootprintPalette.transport,
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = result.totalKgCO2;

    if (total <= 0) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            width: size,
            height: size,
            child: Center(
              child: Text(
                'No data',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.5),
                ),
              ),
            ),
          ),
          if (showLegend) ...[
            const SizedBox(height: WaypointSpacing.md),
            Co2DonutChartLegend(result: result, showValues: false),
          ],
        ],
      );
    }

    // Category order matches _categoryLabels / _categoryColors:
    // 0: See & Do (activities)
    // 1: Eat & Drink (restaurants)
    // 2: Sleep (accommodation)
    // 3: Move (transport)
    final values = [
      result.activityKgCO2,
      result.restaurantKgCO2,
      result.accommodationKgCO2,
      result.transportKgCO2,
    ];

    // Geometry: center hole = 55% of radius, ring = 45% of radius
    // This gives a chunky-enough ring that looks professional at any size.
    final halfSize = size / 2;
    final centerHoleRadius = halfSize * 0.52;
    final ringRadius = halfSize - centerHoleRadius - 4; // 4px breathing room from edge

    final emptySliceColor = theme.colorScheme.onSurface.withValues(alpha: 0.07);
    final showLabels = size >= 160;

    final sections = <PieChartSectionData>[];
    for (var i = 0; i < 4; i++) {
      var value = values[i];
      final isZero = value <= 0;
      // Ghost slice so we always see all 4 color arcs even if a category is zero
      if (isZero) value = total * 0.008;

      final fraction = isZero ? 0.0 : value / total;
      final showLabel = showLabels && !isZero && fraction > 0.08;

      sections.add(
        PieChartSectionData(
          value: value,
          color: isZero ? emptySliceColor : _categoryColors[i],
          title: showLabel ? _categoryShortLabels[i] : '',
          titleStyle: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w700,
            fontSize: 11,
            shadows: [
              Shadow(
                color: Colors.black38,
                offset: Offset(0, 1),
                blurRadius: 2,
              ),
            ],
          ),
          titlePositionPercentageOffset: 0.60,
          radius: ringRadius,
        ),
      );
    }

    final centerValueFontSize = (halfSize * 0.22).clamp(13.0, 20.0);
    final centerLabelFontSize = (centerValueFontSize * 0.60).clamp(9.0, 12.0);

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          width: size,
          height: size,
          child: Stack(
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
              // Center text: only value (e.g. "19 kg") when centerLabelOnly; else "Total" + value
              Center(
                child: centerLabelOnly
                    ? Text(
                        _formatTotal(result.totalKgCO2),
                        style: TextStyle(
                          fontSize: centerValueFontSize,
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.onSurface,
                          letterSpacing: -0.5,
                          height: 1.1,
                        ),
                      )
                    : Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'Total',
                            style: TextStyle(
                              fontSize: centerLabelFontSize,
                              fontWeight: FontWeight.w500,
                              color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
                              height: 1.1,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            _formatTotal(result.totalKgCO2),
                            style: TextStyle(
                              fontSize: centerValueFontSize,
                              fontWeight: FontWeight.w700,
                              color: theme.colorScheme.onSurface,
                              letterSpacing: -0.5,
                              height: 1.1,
                            ),
                          ),
                        ],
                      ),
              ),
            ],
          ),
        ),
        if (showLegend) ...[
          const SizedBox(height: WaypointSpacing.md),
          Co2DonutChartLegend(result: result),
        ],
      ],
    );
  }

  static String _formatTotal(double kg) {
    if (kg >= 1000) return '${(kg / 1000).toStringAsFixed(1)} t';
    return '${kg.toStringAsFixed(0)} kg';
  }
}

/// Standalone legend for CO2 categories.
///
/// Use when [Co2DonutChart] has `showLegend: false` so the legend
/// can span the full card width independently (e.g. in [_HeaderCard]).
class Co2DonutChartLegend extends StatelessWidget {
  final FootprintResult result;
  final bool showValues;

  const Co2DonutChartLegend({
    super.key,
    required this.result,
    this.showValues = true,
  });

  static const _labels = ['Transportation', 'Accommodation', 'Restaurants', 'Activities'];
  static const _colors = [
    FootprintPalette.transport,
    FootprintPalette.accommodation,
    FootprintPalette.restaurants,
    FootprintPalette.activities,
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final values = [
      result.transportKgCO2,
      result.accommodationKgCO2,
      result.restaurantKgCO2,
      result.activityKgCO2,
    ];

    return Wrap(
      alignment: WrapAlignment.start,
      spacing: WaypointSpacing.md,
      runSpacing: WaypointSpacing.xs,
      children: List.generate(4, (i) {
        final hasValue = showValues && values[i] > 0;
        return Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Container(
              width: 9,
              height: 9,
              decoration: BoxDecoration(
                color: _colors[i],
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 5),
            Text(
              showValues && hasValue
                  ? '${_labels[i]} ${values[i].toStringAsFixed(1)} kg'
                  : _labels[i],
              style: theme.textTheme.labelMedium?.copyWith(
                color: theme.colorScheme.onSurface,
                fontWeight: hasValue ? FontWeight.w600 : FontWeight.w400,
              ),
            ),
          ],
        );
      }),
    );
  }
}
