import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:waypoint/layout/waypoint_breakpoints.dart';
import 'package:waypoint/models/plan_meta_model.dart';
import 'package:waypoint/models/plan_model.dart';
import 'package:waypoint/models/trip_model.dart';
import 'package:waypoint/services/offline_trip_service.dart';
import 'package:waypoint/services/plan_service.dart';
import 'package:waypoint/services/trip_service.dart';
import 'package:waypoint/theme.dart' hide WaypointBreakpoints;
import 'package:waypoint/nav.dart' show kDesktopNavHeight;

/// Overview of trips the user has downloaded for offline access.
/// Open a trip or remove it from the downloaded list.
class DownloadsOverviewScreen extends StatefulWidget {
  const DownloadsOverviewScreen({super.key});

  @override
  State<DownloadsOverviewScreen> createState() => _DownloadsOverviewScreenState();
}

class _DownloadsOverviewScreenState extends State<DownloadsOverviewScreen> {
  final OfflineTripService _offlineTripService = OfflineTripService();
  final TripService _tripService = TripService();
  final PlanService _planService = PlanService();

  List<String> _tripIds = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final ids = await _offlineTripService.getDownloadedTripIds();
    if (mounted) setState(() {
      _tripIds = ids;
      _loading = false;
    });
  }

  Future<void> _remove(String tripId) async {
    await _offlineTripService.removeDownloadedTrip(tripId);
    if (mounted) {
      setState(() => _tripIds = _tripIds.where((id) => id != tripId).toList());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Removed from offline')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final screenWidth = MediaQuery.of(context).size.width;
    final isDesktop = screenWidth >= 1024;
    final topPadding = isDesktop ? kDesktopNavHeight : MediaQuery.of(context).padding.top;

    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.background,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.go('/profile');
            }
          },
        ),
        title: Text(
          'Downloads',
          style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w600),
        ),
      ),
      body: Column(
        children: [
          SizedBox(height: topPadding > 0 ? 0 : 8),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _tripIds.isEmpty
                    ? _buildEmptyState()
                    : _buildList(),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.download_outlined,
              size: 64,
              color: context.colors.onSurface.withValues(alpha: 0.4),
            ),
            const SizedBox(height: 24),
            Text(
              'No downloaded trips',
              style: context.textStyles.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Open a trip and tap the download icon in the sidebar to add it here. You can then view it offline.',
              textAlign: TextAlign.center,
              style: context.textStyles.bodyMedium?.copyWith(
                color: context.colors.onSurface.withValues(alpha: 0.7),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildList() {
    final padding = WaypointBreakpoints.isDesktop(MediaQuery.of(context).size.width)
        ? 32.0
        : 16.0;

    return ListView.builder(
      padding: EdgeInsets.fromLTRB(padding, 8, padding, 24),
      itemCount: _tripIds.length,
      itemBuilder: (context, index) {
        final tripId = _tripIds[index];
        return _DownloadedTripTile(
          tripId: tripId,
          tripService: _tripService,
          planService: _planService,
          onOpen: () {
            context.go('/trip/$tripId');
          },
          onRemove: () => _remove(tripId),
        );
      },
    );
  }
}

class _DownloadedTripTile extends StatelessWidget {
  const _DownloadedTripTile({
    required this.tripId,
    required this.tripService,
    required this.planService,
    required this.onOpen,
    required this.onRemove,
  });

  final String tripId;
  final TripService tripService;
  final PlanService planService;
  final VoidCallback onOpen;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Trip?>(
      future: tripService.getTripById(tripId),
      builder: (context, tripSnap) {
        final trip = tripSnap.data;
        return FutureBuilder<PlanMeta?>(
          future: trip != null ? planService.getPlanMetaById(trip.planId) : Future.value(null),
          builder: (context, planSnap) {
            final plan = planSnap.data;
            final title = trip?.title ?? plan?.name ?? 'Trip';
            final subtitle = plan != null ? 'Based on: ${plan.name}' : 'Trip $tripId';

            return Card(
              margin: const EdgeInsets.only(bottom: 12),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                title: Text(
                  title,
                  style: context.textStyles.titleSmall?.copyWith(fontWeight: FontWeight.w600),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    subtitle,
                    style: context.textStyles.bodySmall?.copyWith(
                      color: context.colors.onSurface.withValues(alpha: 0.7),
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextButton(
                      onPressed: onRemove,
                      child: const Text('Remove'),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: onOpen,
                      child: const Text('Open'),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}
