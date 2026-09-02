import 'dart:async';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart' as ll;
import 'package:waypoint/features/map/adaptive_map_widget.dart';
import 'package:waypoint/features/map/map_configuration.dart';
import 'package:waypoint/features/map/waypoint_map_controller.dart';
import 'package:waypoint/integrations/google_places_service.dart';
import 'package:waypoint/models/plan_model.dart';
import 'package:waypoint/services/plan_service.dart';
import 'package:waypoint/services/user_service.dart';
import 'package:waypoint/theme.dart';
import 'package:waypoint/utils/activity_icons.dart';
import 'package:waypoint/utils/plan_display_utils.dart';

/// Map view for Explore: Google Map with plan markers colored by activity category.
/// Back button, search bar, and activity filter chips at top; waypoint-style pins on the map.
class ExploreMapScreen extends StatefulWidget {
  const ExploreMapScreen({super.key});

  @override
  State<ExploreMapScreen> createState() => _ExploreMapScreenState();
}

/// Approximate card width for the bottom carousel (matches design).
const double _kPlanCardWidth = 280.0;

/// Height of the bottom plan cards strip (card + padding).
const double _kPlanCardsStripHeight = 200.0;

class _ExploreMapScreenState extends State<ExploreMapScreen> {
  final PlanService _planService = PlanService();
  final GooglePlacesService _placesService = GooglePlacesService();
  final TextEditingController _searchController = TextEditingController();
  final ScrollController _cardsScrollController = ScrollController();

  List<Plan> _allPlans = [];
  List<Plan> _filteredPlans = [];
  bool _isLoading = true;
  ActivityCategory? _selectedCategory;

  /// Active (selected) plan id in the bottom carousel; when user taps a card it becomes active.
  String? _activePlanId;

  /// Current map view for filtering plans in viewport. Updated from onCameraChanged (debounced).
  double? _viewCenterLat;
  double? _viewCenterLng;
  double? _viewZoom;
  Timer? _cameraDebounce;

  /// Geocoded positions for plans that only have a location string (no lat/lng in Firestore).
  /// Key: plan id. Populated asynchronously so Seville / Lapland etc. appear on the map.
  final Map<String, ll.LatLng> _resolvedPositions = {};
  /// Cache address -> coords to avoid re-geocoding the same place.
  final Map<String, ll.LatLng> _geocodeCache = {};

  @override
  void initState() {
    super.initState();
    _loadPlans();
    _searchController.addListener(_applyFilters);
  }

  @override
  void dispose() {
    _cameraDebounce?.cancel();
    _searchController.removeListener(_applyFilters);
    _searchController.dispose();
    _cardsScrollController.dispose();
    super.dispose();
  }

  Future<void> _loadPlans() async {
    setState(() => _isLoading = true);
    try {
      final plans = await _planService.getAllPlans();
      if (mounted) {
        setState(() {
          _allPlans = plans;
          _isLoading = false;
        });
        _applyFilters();
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to load adventures: $e')),
        );
      }
    }
  }

  void _applyFilters() {
    final query = _searchController.text.trim().toLowerCase();
    setState(() {
      _filteredPlans = _allPlans.where((plan) {
        if (query.isNotEmpty) {
          final matchesSearch = plan.name.toLowerCase().contains(query) ||
              plan.description.toLowerCase().contains(query) ||
              plan.location.toLowerCase().contains(query);
          if (!matchesSearch) return false;
        }
        if (_selectedCategory != null) {
          if (plan.activityCategory != _selectedCategory) return false;
        }
        return true;
      }).toList();
    });
    _resolveMissingPositions();
  }

  /// First location with lat/lng from Firestore, or null if plan has no stored coordinates.
  static ll.LatLng? _planPosition(Plan plan) {
    for (final loc in plan.locations) {
      if (loc.latitude != null && loc.longitude != null) {
        return ll.LatLng(loc.latitude!, loc.longitude!);
      }
    }
    return null;
  }

  /// Position for map: stored coords, or geocoded from location string (populated async).
  ll.LatLng? planPositionForMap(Plan plan) {
    return _planPosition(plan) ?? _resolvedPositions[plan.id];
  }

  /// Geocode plans that only have a location string so they appear on the map.
  Future<void> _resolveMissingPositions() async {
    for (final plan in _filteredPlans) {
      if (!mounted) return;
      if (_planPosition(plan) != null) continue;
      if (_resolvedPositions.containsKey(plan.id)) continue;
      final address = plan.location.trim().isNotEmpty
          ? plan.location.trim()
          : (plan.locations.isNotEmpty ? plan.locations.first.fullAddress.trim() : '');
      if (address.isEmpty) continue;
      ll.LatLng? coords = _geocodeCache[address];
      if (coords == null) {
        coords = await _placesService.geocodeAddress(address);
        if (coords != null) _geocodeCache[address] = coords;
      }
      if (coords != null && mounted) {
        setState(() => _resolvedPositions[plan.id] = coords!);
      }
    }
  }

  /// Build map annotations for plans that have a position; color by activity category.
  List<MapAnnotation> _buildAnnotations() {
    final list = <MapAnnotation>[];
    for (final plan in _filteredPlans) {
      final position = planPositionForMap(plan);
      if (position == null) continue;
      final category = plan.activityCategory ?? ActivityCategory.hiking;
      list.add(MapAnnotation(
        id: plan.id,
        position: position,
        icon: getActivityIconData(category),
        color: getActivityCategoryColor(category),
        label: plan.name,
        draggable: false,
        showInfoWindow: false,
        markerSize: 28,
        iconSize: 16,
        onTap: () {
          if (context.mounted) context.push('/details/${plan.id}');
        },
      ));
    }
    return list;
  }

  /// Default center when no plans have coordinates; otherwise center on first marker or bounds.
  ll.LatLng _initialCenter() {
    final annotations = _buildAnnotations();
    if (annotations.isEmpty) return const ll.LatLng(50.0, 10.0);
    if (annotations.length == 1) return annotations.single.position;
    final lats = annotations.map((a) => a.position.latitude).toList();
    final lngs = annotations.map((a) => a.position.longitude).toList();
    final minLat = lats.reduce((a, b) => a < b ? a : b);
    final maxLat = lats.reduce((a, b) => a > b ? a : b);
    final minLng = lngs.reduce((a, b) => a < b ? a : b);
    final maxLng = lngs.reduce((a, b) => a > b ? a : b);
    return ll.LatLng(
      (minLat + maxLat) / 2,
      (minLng + maxLng) / 2,
    );
  }

  String _getCategoryLabel(ActivityCategory category) {
    switch (category) {
      case ActivityCategory.hiking:
        return 'Hiking';
      case ActivityCategory.cycling:
        return 'Cycling';
      case ActivityCategory.skis:
        return 'Skiing';
      case ActivityCategory.climbing:
        return 'Climbing';
      case ActivityCategory.cityTrips:
        return 'City Trips';
      case ActivityCategory.tours:
        return 'Tours';
      case ActivityCategory.roadTripping:
        return 'Road Trips';
    }
  }

  /// Plans that have a position and (when view is known) lie within the visible map bounds.
  List<Plan> _plansInView() {
    final withPosition = _filteredPlans
        .where((p) => planPositionForMap(p) != null)
        .toList();
    if (withPosition.isEmpty) return [];
    if (_viewCenterLat == null || _viewCenterLng == null || _viewZoom == null) {
      return withPosition;
    }
    final zoom = _viewZoom!.clamp(1.0, 20.0);
    final span = 360.0 / (1 << zoom.toInt());
    final half = span / 2;
    final minLat = _viewCenterLat! - half;
    final maxLat = _viewCenterLat! + half;
    final minLng = _viewCenterLng! - half;
    final maxLng = _viewCenterLng! + half;
    return withPosition.where((plan) {
      final pos = planPositionForMap(plan)!;
      return pos.latitude >= minLat &&
          pos.latitude <= maxLat &&
          pos.longitude >= minLng &&
          pos.longitude <= maxLng;
    }).toList();
  }

  void _onCameraChanged(CameraPosition position) {
    _cameraDebounce?.cancel();
    _cameraDebounce = Timer(const Duration(milliseconds: 200), () {
      if (!mounted) return;
      setState(() {
        _viewCenterLat = position.center.latitude;
        _viewCenterLng = position.center.longitude;
        _viewZoom = position.zoom;
      });
    });
  }

  void _onMapCreated(WaypointMapController controller) {
    final pos = controller.currentPosition;
    if (pos != null && mounted) {
      setState(() {
        _viewCenterLat = pos.center.latitude;
        _viewCenterLng = pos.center.longitude;
        _viewZoom = pos.zoom;
      });
    }
  }

  void _onPlanCardTap(Plan plan, int index) {
    setState(() => _activePlanId = plan.id);
    const paddingLeft = 16.0;
    final offset = paddingLeft + index * (_kPlanCardWidth + 12);
    final maxOffset = _cardsScrollController.position.maxScrollExtent;
    _cardsScrollController.animateTo(
      offset.clamp(0.0, maxOffset),
      duration: const Duration(milliseconds: 300),
      curve: Curves.easeOutCubic,
    );
  }

  @override
  Widget build(BuildContext context) {
    final safeTop = MediaQuery.of(context).padding.top;
    final annotations = _buildAnnotations();

    return Scaffold(
      body: Stack(
        children: [
          AdaptiveMapWidget(
            key: ValueKey(_isLoading),
            initialCenter: _initialCenter(),
            configuration: MapConfiguration.mainMap(
              enable3DTerrain: false,
              initialZoom: annotations.isEmpty ? 4.0 : (annotations.length == 1 ? 12.0 : 6.0),
            ),
            annotations: annotations,
            polylines: const [],
            onCameraChanged: _onCameraChanged,
            onMapCreated: _onMapCreated,
          ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: Container(
              padding: EdgeInsets.fromLTRB(16, safeTop + 8, 16, 16),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      IconButton(
                        icon: const Icon(Icons.arrow_back),
                        onPressed: () {
                          if (context.canPop()) {
                            context.pop();
                          } else {
                            context.go('/explore');
                          }
                        },
                        style: IconButton.styleFrom(
                          backgroundColor: Theme.of(context).colorScheme.surfaceContainerHighest,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: WaypointSearchBar(
                          placeholder: 'Search for adventures...',
                          showFilterIcon: true,
                          controller: _searchController,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 48,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      padding: EdgeInsets.zero,
                      children: [
                        WaypointCreamChip(
                          label: 'All',
                          selected: _selectedCategory == null,
                          prominent: true,
                          onTap: () {
                            setState(() {
                              _selectedCategory = null;
                              _applyFilters();
                            });
                          },
                        ),
                        const SizedBox(width: 8),
                        ...ActivityCategory.values.map((category) => Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: WaypointCreamChip(
                            label: _getCategoryLabel(category),
                            selected: _selectedCategory == category,
                            prominent: true,
                            icon: getActivityIconData(category),
                            onTap: () {
                              setState(() {
                                _selectedCategory = category;
                                _applyFilters();
                              });
                            },
                          ),
                        )),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_isLoading)
            const Positioned(
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              child: ColoredBox(
                color: Color(0x1A000000),
                child: Center(child: CircularProgressIndicator()),
              ),
            ),
          _buildBottomPlanCards(context),
        ],
      ),
    );
  }

  Widget _buildBottomPlanCards(BuildContext context) {
    final plansInView = _plansInView();
    final bottomPadding = MediaQuery.of(context).padding.bottom;

    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: Container(
        height: _kPlanCardsStripHeight + bottomPadding,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surface,
        ),
        child: SafeArea(
          top: false,
          child: plansInView.isEmpty
              ? Padding(
                  padding: const EdgeInsets.symmetric(vertical: 24),
                  child: Center(
                    child: Text(
                      'No adventures in this area',
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.7),
                          ),
                    ),
                  ),
                )
              : ListView.builder(
                  controller: _cardsScrollController,
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  itemCount: plansInView.length,
                  itemBuilder: (context, index) {
                    final plan = plansInView[index];
                    final isActive = _activePlanId == plan.id;
                    return Padding(
                      padding: const EdgeInsets.only(right: 12),
                      child: SizedBox(
                        width: _kPlanCardWidth,
                        child: _MapPlanCard(
                          plan: plan,
                          isActive: isActive,
                          onTap: () => _onPlanCardTap(plan, index),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

/// Single plan card for the map bottom carousel; reuses [WaypointFeaturedPlanCard] with active state.
class _MapPlanCard extends StatelessWidget {
  const _MapPlanCard({
    required this.plan,
    required this.isActive,
    required this.onTap,
  });

  final Plan plan;
  final bool isActive;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final tagLabels = activityTagLabelsForPlan(plan);
    return FutureBuilder(
      future: UserService().getUserById(plan.creatorId),
      builder: (context, userSnap) {
        final user = userSnap.data;
        final creatorAvatarUrl = user?.photoUrl;
        String initialsStr;
        if (user != null &&
            user.firstName != null &&
            user.firstName!.isNotEmpty &&
            user.lastName != null &&
            user.lastName!.isNotEmpty) {
          initialsStr = '${user.firstName![0]}${user.lastName![0]}'.toUpperCase();
        } else {
          final parts = plan.creatorName.trim().split(RegExp(r'\s+')).where((s) => s.isNotEmpty).take(2);
          initialsStr = parts.isEmpty
              ? '?'
              : parts.length == 1
                  ? parts.first[0].toUpperCase()
                  : '${parts.first[0]}${parts.elementAt(1)[0]}'.toUpperCase();
        }
        return Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isActive ? Theme.of(context).colorScheme.primary : Theme.of(context).colorScheme.outline,
              width: isActive ? 2.5 : 1,
            ),
            boxShadow: isActive
                ? [
                    BoxShadow(
                      color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.25),
                      blurRadius: 8,
                      offset: const Offset(0, 2),
                    ),
                  ]
                : null,
          ),
          clipBehavior: Clip.antiAlias,
          child: WaypointFeaturedPlanCard(
            title: plan.name,
            creatorName: plan.creatorName,
            rating: plan.reviewStats?.averageRating ?? 0.0,
            reviewCount: (plan.reviewStats?.totalReviews ?? 0) > 0 ? plan.reviewStats!.totalReviews : null,
            price: plan.minPrice > 0 ? plan.minPrice : null,
            location: plan.location.isNotEmpty ? plan.location : null,
            isFree: plan.minPrice == 0,
            imageWidget: plan.heroImageUrl.isNotEmpty
                ? CachedNetworkImage(
                    imageUrl: plan.heroImageUrl,
                    fit: BoxFit.cover,
                    placeholder: (_, __) => Container(color: BrandingLightTokens.surface),
                    errorWidget: (_, __, ___) => Container(
                      color: BrandingLightTokens.surface,
                      child: const Icon(Icons.landscape_outlined),
                    ),
                  )
                : null,
            initials: [initialsStr],
            creatorAvatarUrl: creatorAvatarUrl,
            tagLabels: tagLabels,
            onTap: () {
              onTap();
              context.push('/details/${plan.id}');
            },
          ),
        );
      },
    );
  }
}
