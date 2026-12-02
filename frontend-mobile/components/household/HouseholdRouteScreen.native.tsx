import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Path, Rect } from 'react-native-svg';
import { MobileLeafletMap } from '@/components/MobileLeafletMap.native';
import { palette, radius, spacing } from '@/constants/resqTheme';
import { HouseholdEmpty, HouseholdSection } from './HouseholdUI';
import { useMapGps } from '@/hooks/useMapGps';
import { RescuerSelect } from '@/components/rescuer/RescuerUI';

type RouteProps = {
  active?: boolean;
  geotag: any;
  evacuationCenters: any[];
};

type RoadRoute = {
  coordinates: { latitude: number; longitude: number }[];
  distance_km: number;
  duration_min: number;
};

type CenterRouteEstimate = {
  distance_km: number;
  duration_min: number;
};

const recentGpsMaxAgeMs = 5 * 60 * 1000;
const taxiAverageSpeedKph = 20;
const motorcycleAverageSpeedKph = 24;
const walkingAverageSpeedKph = 4;

const defaultRegion = {
  latitude: 10.3157,
  longitude: 123.8854,
  latitudeDelta: 0.035,
  longitudeDelta: 0.035,
};

export function HouseholdRouteScreen({ geotag, evacuationCenters, active = true }: RouteProps) {
  const centers = useMemo(() => (evacuationCenters || []).filter((center) => {
    const status = String(center.status || 'active').trim().toLowerCase();
    return center.route_available !== false
      && center.vacancy != null && Number(center.vacancy) > 0
      && ['active', 'open', 'available'].includes(status)
      && center.latitude != null && center.longitude != null
      && Number.isFinite(Number(center.latitude)) && Math.abs(Number(center.latitude)) <= 90
      && Number.isFinite(Number(center.longitude)) && Math.abs(Number(center.longitude)) <= 180;
  }), [evacuationCenters]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [originMode, setOriginMode] = useState<'geotag' | 'live'>('geotag');
  const [mapFitRequest, setMapFitRequest] = useState(0);
  const [roadRouteState, setRoadRouteState] = useState<{ key: string; route: RoadRoute } | null>(null);
  const [centerRouteEstimateState, setCenterRouteEstimateState] = useState<{
    key: string;
    estimates: Record<string, CenterRouteEstimate>;
  }>({ key: '', estimates: {} });
  const [routeError, setRouteError] = useState('');
  const successfulRoute = useRef<{ key: string; route: { coordinates: { latitude: number; longitude: number }[]; distance_km: number; duration_min: number } } | null>(null);
  const gps = useMapGps(active && originMode === 'live');
  const lastGpsFix = useRef<{ position: NonNullable<typeof gps.position>; capturedAt: number } | null>(null);

  useEffect(() => {
    if (gps.position) lastGpsFix.current = { position: gps.position, capturedAt: Date.now() };
  }, [gps.position]);

  const householdPoint = geotag && geotag.latitude != null && geotag.longitude != null && Number.isFinite(Number(geotag.latitude)) && Number.isFinite(Number(geotag.longitude))
    ? {
        latitude: Number(geotag.latitude),
        longitude: Number(geotag.longitude),
      }
    : null;

  const recentGpsPoint = lastGpsFix.current && Date.now() - lastGpsFix.current.capturedAt <= recentGpsMaxAgeMs
    ? lastGpsFix.current.position
    : null;
  const livePosition = gps.position || recentGpsPoint;
  const originPoint = originMode === 'live' ? livePosition : householdPoint;
  const centerEstimateKey = JSON.stringify([
    originPoint?.latitude,
    originPoint?.longitude,
  ]);
  const centerRouteEstimates = centerRouteEstimateState.key === centerEstimateKey
    ? centerRouteEstimateState.estimates
    : {};
  const orderedCenters = useMemo(() => {
    if (!originPoint) return [...centers];

    return [...centers].sort((first, second) => {
      const firstKey = String(first.evacuation_center_id);
      const secondKey = String(second.evacuation_center_id);
      const firstRoad = centerRouteEstimates[firstKey];
      const secondRoad = centerRouteEstimates[secondKey];
      const firstDistance = firstRoad?.distance_km ?? distanceBetween(originPoint, {
        latitude: Number(first.latitude),
        longitude: Number(first.longitude),
      });
      const secondDistance = secondRoad?.distance_km ?? distanceBetween(originPoint, {
        latitude: Number(second.latitude),
        longitude: Number(second.longitude),
      });
      return firstDistance - secondDistance;
    });
  }, [centers, originPoint?.latitude, originPoint?.longitude, centerRouteEstimates]);

  const selectedCenter = useMemo(() => {
    return orderedCenters.find((center) => String(center.evacuation_center_id) === selectedId)
      || orderedCenters[0]
      || null;
  }, [orderedCenters, selectedId]);

  const selectedPoint = selectedCenter
    ? {
        latitude: Number(selectedCenter.latitude),
        longitude: Number(selectedCenter.longitude),
      }
    : null;
  const originLatitude = originPoint?.latitude;
  const originLongitude = originPoint?.longitude;
  const centerLatitude = selectedPoint?.latitude;
  const centerLongitude = selectedPoint?.longitude;

  useEffect(() => {
    if (orderedCenters.length) {
      setSelectedId(String(orderedCenters[0].evacuation_center_id));
    } else {
      setSelectedId('');
    }
  }, [originMode, originLatitude, originLongitude]);

  useEffect(() => {
    if (originLatitude == null || originLongitude == null || orderedCenters.length === 0) {
      setCenterRouteEstimateState({ key: centerEstimateKey, estimates: {} });
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadCenterRoutes() {
      const coordinates = [
        `${originLongitude},${originLatitude}`,
        ...centers.map((center) => `${Number(center.longitude)},${Number(center.latitude)}`),
      ];
      const destinations = centers.map((_, index) => index + 1).join(';');
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const response = await fetch(
          `https://router.project-osrm.org/table/v1/driving/${coordinates.join(';')}?sources=0&destinations=${destinations}&annotations=distance,duration`,
          { signal: controller.signal },
        );
        const data = await response.json();

        if (!response.ok || data.code !== 'Ok'
          || !Array.isArray(data.distances?.[0])
          || !Array.isArray(data.durations?.[0])) {
          throw new Error('Road estimates unavailable.');
        }

        const estimates: Record<string, CenterRouteEstimate> = {};
        centers.forEach((center, index) => {
          const distanceMeters = data.distances[0][index];
          const durationSeconds = data.durations[0][index];
          if (Number.isFinite(distanceMeters) && Number.isFinite(durationSeconds)) {
            estimates[String(center.evacuation_center_id)] = {
              distance_km: Number((distanceMeters / 1000).toFixed(2)),
              duration_min: Math.max(1, Math.round(durationSeconds / 60)),
            };
          }
        });

        if (!cancelled) {
          setCenterRouteEstimateState({ key: centerEstimateKey, estimates });
          const nearestCenter = [...centers].sort((first, second) => {
            const firstDistance = estimates[String(first.evacuation_center_id)]?.distance_km
              ?? (originLatitude != null && originLongitude != null ? distanceBetween(
                { latitude: originLatitude, longitude: originLongitude },
                { latitude: Number(first.latitude), longitude: Number(first.longitude) },
              ) : Number.POSITIVE_INFINITY);
            const secondDistance = estimates[String(second.evacuation_center_id)]?.distance_km
              ?? (originLatitude != null && originLongitude != null ? distanceBetween(
                { latitude: originLatitude, longitude: originLongitude },
                { latitude: Number(second.latitude), longitude: Number(second.longitude) },
              ) : Number.POSITIVE_INFINITY);
            return firstDistance - secondDistance;
          })[0];
          if (nearestCenter) setSelectedId(String(nearestCenter.evacuation_center_id));
        }
      } catch {
        if (!cancelled) setCenterRouteEstimateState({ key: centerEstimateKey, estimates: {} });
      } finally {
        clearTimeout(timeout);
      }
    }

    loadCenterRoutes();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [originLatitude, originLongitude, centers, centerEstimateKey]);

  const routeKey = JSON.stringify([originLatitude, originLongitude, centerLatitude, centerLongitude]);
  const roadRoute = roadRouteState?.key === routeKey ? roadRouteState.route : null;
  const originStatus = originMode === 'live'
    ? gps.position ? 'fresh' : livePosition ? 'recent' : 'waiting'
    : householdPoint ? 'geotag' : 'missing';
  const fitBoundsKey = `${mapFitRequest}:${originMode}:${selectedId}:${originStatus}`;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const controller = new AbortController();

    async function loadRoute() {
      if (originLatitude === undefined || originLongitude === undefined || centerLatitude === undefined || centerLongitude === undefined) {
        setRoadRouteState(null);
        setRouteError('');
        return;
      }

      const cachedRoute = successfulRoute.current;
      if (cachedRoute?.key === routeKey) {
        setRoadRouteState(cachedRoute);
        setRouteError('');
        return;
      }

      setRoadRouteState(null);
      setRouteError('');
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const start = `${originLongitude},${originLatitude}`;
        const end = `${centerLongitude},${centerLatitude}`;
        const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${start};${end}?overview=full&geometries=geojson`, { signal: controller.signal });
        const data = await response.json();
        const route = data.routes?.[0];

        if (!response.ok || data.code !== 'Ok' || !route || !Array.isArray(route.geometry?.coordinates) || route.geometry.coordinates.length < 2) {
          throw new Error('No road route is available for these locations.');
        }

        if (!cancelled) {
          const nextRoute = {
            distance_km: Number((route.distance / 1000).toFixed(2)),
            duration_min: Math.max(1, Math.round(route.duration / 60)),
            coordinates: route.geometry.coordinates.map((point: number[]) => ({ latitude: point[1], longitude: point[0] })),
          };
          successfulRoute.current = { key: routeKey, route: nextRoute };
          setRoadRouteState({ key: routeKey, route: nextRoute });
        }
      } catch {
        if (!cancelled) {
          setRoadRouteState(null);
          setRouteError('Could not load a road route. Check your connection and try again.');
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    loadRoute();
    return () => { cancelled = true; controller.abort(); };
  }, [active, originLatitude, originLongitude, centerLatitude, centerLongitude, routeKey]);

  function selectOriginMode(mode: 'geotag' | 'live') {
    if (mode === 'live') setRouteError('');
    setOriginMode(mode);
    setMapFitRequest((request) => request + 1);
  }

  const mapMarkers = [
    ...(originPoint ? [{
      ...originPoint,
      label: originMode === 'live'
        ? gps.position ? 'Live GPS location' : 'Last known GPS location'
        : 'Your household',
      color: palette.navActive,
    }] : []),
    ...(selectedPoint ? [{ ...selectedPoint, label: selectedCenter?.name || 'Evacuation center', color: palette.safe }] : []),
  ];
  const mapRoutes = roadRoute ? [{ id: 'household-evacuation-route', label: 'Route to evacuation center', coordinates: roadRoute.coordinates, color: palette.safe }] : [];
  const centerOptions = orderedCenters.map((center) => {
    const key = String(center.evacuation_center_id);
    const roadEstimate = centerRouteEstimates[key];

    return {
      key,
      label: center.name || 'Evacuation center',
      icon: centerIcon(center),
      ...getCenterTravelMetrics(originPoint, center, roadEstimate),
    };
  });
  const selectedCenterOption = centerOptions.find(
    (option) => option.key === String(selectedCenter?.evacuation_center_id),
  );
  const distanceKm = selectedCenterOption?.travelDistanceKm ?? null;
  const taxiMinutes = selectedCenterOption?.travelTimes.find((time) => time.mode === 'taxi')?.minutes ?? null;
  const motorcycleMinutes = selectedCenterOption?.travelTimes.find((time) => time.mode === 'motorcycle')?.minutes ?? null;
  const walkingMinutes = selectedCenterOption?.travelTimes.find((time) => time.mode === 'walk')?.minutes ?? null;

  return (
    <View style={styles.stack}>
      <View style={styles.card}>
        <HouseholdSection title="Evacuation route" />

        <View style={styles.originSwitch} accessibilityRole="radiogroup">
          <Pressable
            style={[styles.originOption, originMode === 'geotag' && styles.originOptionActive]}
            onPress={() => selectOriginMode('geotag')}
            accessibilityRole="radio"
            accessibilityState={{ selected: originMode === 'geotag' }}
          >
            <Text style={[styles.originOptionText, originMode === 'geotag' && styles.originOptionTextActive]}>Household geotag</Text>
          </Pressable>
          <Pressable
            style={[styles.originOption, originMode === 'live' && styles.originOptionActive]}
            onPress={() => selectOriginMode('live')}
            accessibilityRole="radio"
            accessibilityState={{ selected: originMode === 'live' }}
          >
            <Text style={[styles.originOptionText, originMode === 'live' && styles.originOptionTextActive]}>Use live GPS</Text>
          </Pressable>
        </View>

        {active ? (
          <MobileLeafletMap markers={mapMarkers} routes={mapRoutes} center={originPoint || selectedPoint || defaultRegion} fitBoundsKey={fitBoundsKey} showFollowControl={false} />
        ) : null}
        {gps.error ? <Text style={styles.routeError}>{gps.error}</Text> : null}
        {routeError ? <Text style={styles.routeError}>{routeError}</Text> : null}
        {!householdPoint ? (
          <HouseholdEmpty
            icon="location-outline"
            title="No household geotag yet"
          />
        ) : null}
      </View>

      <View style={styles.selectedCard}>
        <View style={styles.selectedHeader}>
          <Text style={styles.selectedEyebrow}>SELECTED CENTER</Text>
        </View>
        {selectedCenter ? (
          <>
            <View style={styles.selectedMain}>
              <View style={styles.selectedIcon}>
                <CenterTypeIcon
                  icon={centerIcon(selectedCenter)}
                  size={34}
                  color={palette.navActive}
                  backgroundColor={palette.card}
                />
              </View>
              <View style={styles.selectedTitleBlock}>
                <Text style={styles.centerTitle}>{selectedCenter.name}</Text>
                <Text style={styles.centerMeta}>{selectedCenter.address || 'Address unavailable'}</Text>
              </View>
            </View>
            <View style={styles.selectedMetrics}>
              <CenterMetric
                icon="map-marker-distance"
                value={distanceKm == null
                  ? '—'
                  : `${selectedCenterOption?.travelDistanceEstimated ? '~' : ''}${distanceKm.toFixed(2)} km`}
                label="Distance"
                borderRight
              />
              <CenterMetric
                icon="taxi"
                value={taxiMinutes == null ? '—' : `~${taxiMinutes} min`}
                label="Taxi"
                borderRight
              />
              <CenterMetric
                icon="motorbike"
                value={motorcycleMinutes == null ? '—' : `~${motorcycleMinutes} min`}
                label="Motorcycle"
                borderRight
              />
              <CenterMetric
                icon="walk"
                value={walkingMinutes == null ? '—' : `~${walkingMinutes} min`}
                label="Walk"
              />
            </View>
          </>
        ) : (
          <HouseholdEmpty icon="business-outline" title="No vacant evacuation centers available" />
        )}
      </View>

      {centers.length === 0 ? (
        <HouseholdEmpty icon="business-outline" title="No vacant evacuation centers available" />
      ) : (
        <View style={styles.selectorWrap}>
          <RescuerSelect
            title="Select evacuation center"
            placeholder="Vacant evacuation centers"
            options={centerOptions}
            value={selectedId}
            onChange={setSelectedId}
            accessibilityLabel="Choose evacuation center"
            showLabel={false}
            highlightSelectedOption
            highlightedOptionIconSize={34}
            renderHighlightedOptionIcon={(icon, isSelected) => (
              <CenterTypeIcon
                icon={icon}
                size={34}
                color={isSelected ? palette.card : palette.navActive}
                backgroundColor={isSelected ? palette.nav : palette.secondary}
              />
            )}
            triggerTone="nav"
            triggerLabel="Vacant evacuation centers"
            triggerVariant="trustedAction"
          />
        </View>
      )}
    </View>
  );
}

function CenterMetric({
  icon,
  value,
  label,
  borderRight = false,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  value: string;
  label: string;
  borderRight?: boolean;
}) {
  return (
    <View
      style={[styles.metric, borderRight && styles.metricDivider]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <MaterialCommunityIcons name={icon} size={13} color={palette.safe} />
      <Text style={styles.metricValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function centerIcon(center: any): keyof typeof MaterialCommunityIcons.glyphMap {
  const type = `${center.center_type || ''} ${center.name || ''}`.toLowerCase();

  if (type.includes('school')) return 'school';
  if (type.includes('barangay hall')) return 'town-hall';
  if (type.includes('gymnasium') || type.includes('covered court')) return 'home-city';

  return 'domain';
}

function CenterTypeIcon({
  icon,
  size,
  color,
  backgroundColor,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  size: number;
  color: string;
  backgroundColor: string;
}) {
  if (icon === 'school') {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Rect x={23} y={2} width={2} height={10} fill={color} />
        <Path d="M25 2H33.5A1.5 1.5 0 0 1 35 3.5V6.5A1.5 1.5 0 0 1 33.5 8H25Z" fill={color} />
        <Path d="M2 28L5.3 20H14L24 12L34 20H42.7L46 28H32L24 21.5L16 28Z" fill={color} />
        <Path d="M6 28H16L24 21.5L32 28H42V43H28V33H20V43H6Z" fill={color} />
        <Rect x={9} y={31} width={5} height={3} rx={0.5} fill={backgroundColor} />
        <Rect x={9} y={36} width={5} height={3} rx={0.5} fill={backgroundColor} />
        <Rect x={9} y={40} width={5} height={2} rx={0.5} fill={backgroundColor} />
        <Rect x={34} y={31} width={5} height={3} rx={0.5} fill={backgroundColor} />
        <Rect x={34} y={36} width={5} height={3} rx={0.5} fill={backgroundColor} />
        <Rect x={34} y={40} width={5} height={2} rx={0.5} fill={backgroundColor} />
        <Rect x={3} y={44} width={42} height={2} fill={color} />
      </Svg>
    );
  }

  if (icon === 'home-city') {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Path
          d="M4 23C11 7 37 7 44 23"
          fill="none"
          stroke={color}
          strokeWidth={2.8}
          strokeLinecap="round"
        />
        <Rect x={8} y={22} width={32} height={14} fill={color} />
        <Rect x={10} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={14} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={18} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={22.75} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={27.5} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={31.5} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={35.5} y={24} width={2.5} height={1.5} fill={backgroundColor} />
        <Rect x={21} y={28} width={6} height={8} fill={backgroundColor} />
        <Path d="M24 28V36" stroke={color} strokeWidth={0.8} />
        <Rect x={7} y={37} width={34} height={1.5} fill={color} />
      </Svg>
    );
  }

  return <MaterialCommunityIcons name={icon} size={size} color={color} />;
}

function getCenterTravelMetrics(
  origin: { latitude: number; longitude: number } | null,
  center: any,
  roadEstimate?: CenterRouteEstimate,
) {
  if (!origin) return { travelTimes: [] };

  const latitude = Number(center.latitude);
  const longitude = Number(center.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return { travelTimes: [] };

  const directDistanceKm = distanceBetween(origin, { latitude, longitude });
  const distanceKm = roadEstimate?.distance_km ?? directDistanceKm;
  const taxiMinutes = Math.max(1, Math.round((distanceKm / taxiAverageSpeedKph) * 60));
  const motorcycleMinutes = Math.max(1, Math.round((distanceKm / motorcycleAverageSpeedKph) * 60));
  const walkingMinutes = Math.max(1, Math.round((distanceKm / walkingAverageSpeedKph) * 60));

  return {
    travelDistanceKm: distanceKm,
    travelDistanceEstimated: !roadEstimate,
    travelTimes: [
      { mode: 'taxi' as const, minutes: taxiMinutes },
      { mode: 'motorcycle' as const, minutes: motorcycleMinutes },
      { mode: 'walk' as const, minutes: walkingMinutes },
    ],
  };
}

function distanceBetween(start: { latitude: number; longitude: number }, end: { latitude: number; longitude: number }) {
  const toRadians = (degrees: number) => degrees * (Math.PI / 180);
  const latitudeDifference = toRadians(end.latitude - start.latitude);
  const longitudeDifference = toRadians(end.longitude - start.longitude);
  const value = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(toRadians(start.latitude))
    * Math.cos(toRadians(end.latitude))
    * Math.sin(longitudeDifference / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.md,
  },
  card: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    backgroundColor: palette.card,
  },
  selectedCard: {
    gap: 14,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.lg,
    padding: 18,
    backgroundColor: palette.card,
    shadowColor: palette.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  selectedEyebrow: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '900',
  },
  selectedMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.md,
    padding: 18,
    backgroundColor: palette.secondary,
  },
  selectedIcon: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: palette.card,
  },
  selectedTitleBlock: {
    flex: 1,
  },
  selectedMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: -4,
  },
  metric: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  metricDivider: {
    borderRightWidth: 1,
    borderRightColor: palette.border,
  },
  metricValue: {
    color: palette.text,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
  },
  selectorWrap: {
    marginTop: -2,
  },
  originSwitch: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: radius.md,
    padding: 4,
    backgroundColor: palette.secondary,
  },
  originOption: { flex: 1, alignItems: 'center', borderRadius: radius.sm, paddingVertical: 9 },
  originOptionActive: { backgroundColor: palette.nav },
  originOptionText: { color: palette.textSoft, fontSize: 12, fontWeight: '800' },
  originOptionTextActive: { color: palette.card, fontWeight: '900' },
  routeError: { color: palette.unsafe, fontSize: 12, fontWeight: '800' },
  retryRoute: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingVertical: 6 },
  retryRouteText: { color: palette.navActive, fontSize: 12, fontWeight: '900' },
  centerTitle: {
    color: palette.text,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '900',
  },
  centerMeta: {
    marginTop: 3,
    color: palette.textSoft,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    paddingTop: spacing.md,
  },
  centerRowActive: {
    borderRadius: radius.md,
    borderTopWidth: 0,
    padding: spacing.sm,
    backgroundColor: palette.secondary,
  },
  rowIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: palette.card,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    color: palette.text,
    fontSize: 13,
    fontWeight: '900',
  },
  rowMeta: {
    marginTop: 2,
    color: palette.textSoft,
    fontSize: 12,
    fontWeight: '700',
  },
});
