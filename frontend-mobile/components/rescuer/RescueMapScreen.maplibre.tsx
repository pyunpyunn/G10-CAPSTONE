import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Network from 'expo-network';
import { useIsFocused } from '@react-navigation/native';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { api } from '@/api/client';
import { useMapGps } from '@/hooks/useMapGps';
import { palette, radius, spacing } from '@/constants/resqTheme';
import { getActivePack, getCachedCenterRoute, saveCachedCenterRoute } from '@/utils/navigationStore';
import { navigationPackStatus } from '@/utils/navigationPacks';
import { decodePolyline6, downsampleRouteCoordinates, rankEvacuationCenters, type Coordinate } from '@/utils/routeGeometry';
import {
  EvacuationCenterDetailsCard,
  EvacuationCenterTypeIcon,
  getEvacuationCenterIcon,
  getEvacuationCenterRoadDistanceKm,
  getEvacuationCenterTravelMetrics,
} from './EvacuationCenterDetailsCard';
import { ActionButton, EmptyState, RescuerSelect, SectionHeader } from './RescuerUI';

type RescueMapProps = {
  active?: boolean;
  assignments: any[];
  evacuationCenters: any[];
  activeAssignment: any;
  selectedAssignment?: any;
  showNavigationButton?: boolean;
  onOpenNavigation?: () => void;
};

type MapPoint = { latitude: number; longitude: number; accuracy_m?: number | null };
type CachedRoute = Awaited<ReturnType<typeof getCachedCenterRoute>>;

const defaultCenter: Coordinate = [123.8854, 10.3157];
const streetStyle = {
  version: 8 as const,
  sources: {
    osm: {
      type: 'raster' as const,
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'streets', type: 'raster' as const, source: 'osm' }],
};

export function RescueMapScreen({
  active = true,
  assignments,
  evacuationCenters = [],
  activeAssignment,
  selectedAssignment,
  showNavigationButton = false,
  onOpenNavigation,
}: RescueMapProps) {
  const navigationFocused = useIsFocused();
  const isFocused = active && navigationFocused;
  const [tracking, setTracking] = useState(false);
  const { position, error: gpsError } = useMapGps(tracking && isFocused, !activeAssignment?.assignment_id, true);
  const [selectedCenterId, setSelectedCenterId] = useState<string | null>(null);
  const [routePoints, setRoutePoints] = useState<Coordinate[]>([]);
  const [cachedRoute, setCachedRoute] = useState<CachedRoute>(null);
  const [routeSource, setRouteSource] = useState('');
  const [routeError, setRouteError] = useState('');
  const [routeLoading, setRouteLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapStyle, setMapStyle] = useState<any>(streetStyle);
  const camera = useRef<CameraRef>(null);
  const requestSequence = useRef(0);
  const routeRequest = useRef<AbortController | null>(null);
  const gpsCentered = useRef(false);
  const fittedRoute = useRef<Coordinate[] | null>(null);
  const centerSelectionManuallyChosen = useRef(false);

  const visibleCenters = useMemo(() => evacuationCenters.filter((center) =>
    center.latitude !== null && center.latitude !== undefined && center.latitude !== ''
      && center.longitude !== null && center.longitude !== ''
      && Number.isFinite(Number(center.latitude)) && Number.isFinite(Number(center.longitude))
      && Math.abs(Number(center.latitude)) <= 90 && Math.abs(Number(center.longitude)) <= 180
  ), [evacuationCenters]);
  const centerDistances = useMemo(
    () => rankEvacuationCenters(visibleCenters, position),
    [visibleCenters, position],
  );
  const nearestCenter = centerDistances[0]?.center;
  const selectedCenter = visibleCenters.find((center) =>
    String(center.evacuation_center_id || center.center_id) === selectedCenterId
  ) || nearestCenter;
  const selectedCenterKey = String(selectedCenter?.evacuation_center_id || selectedCenter?.center_id || '');
  const selectedCenterDistance = centerDistances.find(({ center }) =>
    String(center.evacuation_center_id || center.center_id) === selectedCenterKey
  )?.distanceMeters;
  const selectedRoadRoute = cachedRoute?.centerId === selectedCenterKey ? cachedRoute.route : null;
  const selectedRoadDistanceKm = getEvacuationCenterRoadDistanceKm(selectedRoadRoute);
  const focusedAssignment = selectedAssignment || activeAssignment;
  const displayRoutePoints = useMemo(() => downsampleRouteCoordinates(routePoints, 800), [routePoints]);
  const activeAssignments = useMemo(() => assignments.filter((item) =>
    ['dispatched', 'accepted', 'en_route', 'on_scene'].includes(
      String(item.status_key || '').replaceAll('-', '_').toLowerCase()
    )
  ), [assignments]);
  const routeFeature = useMemo(() => ({
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: displayRoutePoints },
  }), [displayRoutePoints]);
  const initialCenter: Coordinate = position
    ? [position.longitude, position.latitude]
    : focusedAssignment?.longitude && focusedAssignment?.latitude
      ? [Number(focusedAssignment.longitude), Number(focusedAssignment.latitude)]
      : defaultCenter;

  useEffect(() => {
    let active = true;
    void Promise.all([getActivePack(), navigationPackStatus(), Network.getNetworkStateAsync()]).then(([pack, status, network]) => {
      // Do not replace a visible online map with a stale pack's remote style.
      const offline = network.isConnected === false || network.isInternetReachable === false;
      if (active && offline && status?.state === 'complete' && pack?.style_url) setMapStyle(pack.style_url);
    }).catch((error) => {
      console.error('Saved MapLibre style could not be loaded.', error);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isFocused) {
      requestSequence.current++;
      routeRequest.current?.abort();
      routeRequest.current = null;
      setRouteLoading(false);
      return;
    }
  }, [isFocused]);

  useEffect(() => {
    if (!isFocused || !mapReady || !position || gpsCentered.current) return;
    gpsCentered.current = true;
    camera.current?.jumpTo({ center: [position.longitude, position.latitude], zoom: 15 });
  }, [isFocused, mapReady, position]);

  useEffect(() => {
    if (!isFocused || !mapReady || routePoints.length < 2 || fittedRoute.current === routePoints) return;
    fittedRoute.current = routePoints;
    const bounds = routePoints.reduce<[number, number, number, number]>((value, point) => [
      Math.min(value[0], point[0]), Math.min(value[1], point[1]),
      Math.max(value[2], point[0]), Math.max(value[3], point[1]),
    ], [Infinity, Infinity, -Infinity, -Infinity]);
    camera.current?.fitBounds(bounds, { duration: 250, padding: { top: 50, right: 40, bottom: 50, left: 40 } });
  }, [isFocused, mapReady, routePoints]);

  function cachedRouteMatchesLocation(
    saved: CachedRoute,
    center: any,
    current: MapPoint,
  ): boolean {
    if (!saved || saved.centerId !== String(center.evacuation_center_id || center.center_id)
      || saved.profile !== 'auto' || saved.route?.status === 'failed'
      || !Array.isArray(saved.route?.coordinates) && typeof saved.route?.polyline6 !== 'string') return false;
    const sameDestination = distanceMeters(saved.destination, {
      latitude: Number(center.latitude), longitude: Number(center.longitude),
    }) <= 20;
    return sameDestination && distanceMeters(saved.origin, current) <= 150;
  }

  async function selectCenter(center: any) {
    const requestId = ++requestSequence.current;
    routeRequest.current?.abort();
    const id = String(center.evacuation_center_id || center.center_id);
    setSelectedCenterId(id);
    setRoutePoints([]);
    setCachedRoute(null);
    setRouteSource('');
    setRouteError('');
    setRouteLoading(false);
    try {
      const saved = await getCachedCenterRoute(id, 'auto');
      if (requestId !== requestSequence.current) return;
      if (!saved) {
        if (position) void routeToSelectedCenter(center, position);
        return;
      }
      setCachedRoute(saved);
      if (position && cachedRouteMatchesLocation(saved, center, position)) {
        setRoutePoints(routeCoordinates(saved.route));
        setRouteSource('Saved road route');
        return;
      }
      if (position) void routeToSelectedCenter(center, position);
    } catch (error) {
      console.error('Saved evacuation-center route could not be loaded.', error);
      if (position) void routeToSelectedCenter(center, position);
    }
  }

  const selectCenterRef = useRef(selectCenter);
  selectCenterRef.current = selectCenter;

  useEffect(() => {
    if (selectedCenterId && !visibleCenters.some((center) =>
      String(center.evacuation_center_id || center.center_id) === selectedCenterId
    )) {
      centerSelectionManuallyChosen.current = false;
      setSelectedCenterId(null);
    }
  }, [selectedCenterId, visibleCenters]);

  useEffect(() => {
    const nearestCenterId = nearestCenter
      ? String(nearestCenter.evacuation_center_id || nearestCenter.center_id)
      : null;
    if (!position || !nearestCenter || centerSelectionManuallyChosen.current || selectedCenterId === nearestCenterId) return;
    void selectCenterRef.current(nearestCenter);
  }, [position, nearestCenter, selectedCenterId]);

  async function routeToSelectedCenter(centerOverride = selectedCenter, positionOverride = position) {
    if (!centerOverride || !positionOverride) {
      setRouteError('No saved GPS position yet. Tap Follow GPS once to save your location, then retry.');
      return;
    }
    if (positionOverride.accuracy_m != null && positionOverride.accuracy_m > 75) {
      setRouteError('GPS accuracy is limited. Move to an open area and try again.');
      return;
    }
    if (cachedRouteMatchesLocation(cachedRoute, centerOverride, positionOverride)) {
      setRoutePoints(routeCoordinates(cachedRoute?.route));
      setRouteSource('Saved road route');
      setRouteError('');
      return;
    }

    const requestId = ++requestSequence.current;
    const origin = { latitude: positionOverride.latitude, longitude: positionOverride.longitude };
    const destination = { latitude: Number(centerOverride.latitude), longitude: Number(centerOverride.longitude) };
    const centerId = String(centerOverride.evacuation_center_id || centerOverride.center_id);
    routeRequest.current?.abort();
    const controller = new AbortController();
    routeRequest.current = controller;
    setRouteLoading(true);
    setRouteError('');
    try {
      const response = await api.post(`/rescuer/evacuation-centers/${encodeURIComponent(centerId)}/route`, {
        ...origin,
        profile: 'auto',
      }, { signal: controller.signal });
      if (requestId !== requestSequence.current) return;
      const route = response.data.data;
      const coordinates = routeCoordinates(route);
      if (coordinates.length < 2) throw new Error('The road route to this center is unavailable.');
      const saved = { centerId, profile: 'auto' as const, origin, destination, route, updatedAt: new Date().toISOString() };
      setCachedRoute(saved);
      setRoutePoints(coordinates);
      setRouteSource(tracking ? 'Current road route' : 'Road route from last saved GPS');
      void saveCachedCenterRoute(centerId, 'auto', origin, destination, route).catch((error) => {
        console.error('Evacuation-center route could not be saved for offline reuse.', error);
      });
    } catch (error: any) {
      if (requestId === requestSequence.current) {
        setRouteError(error.response?.data?.message || error.userMessage || error.message || 'Unable to load this road route.');
        if (cachedRoute && routeCoordinates(cachedRoute.route).length > 1) {
          setRoutePoints(routeCoordinates(cachedRoute.route));
          setRouteSource('Showing saved route; live route refresh failed.');
        }
      }
    } finally {
      if (routeRequest.current === controller) routeRequest.current = null;
      if (requestId === requestSequence.current) setRouteLoading(false);
    }
  }

  function handleTrackPress() {
    if (!tracking && !activeAssignment?.assignment_id) {
      Alert.alert('No active assignment', 'GPS can follow your position, but location sharing to HQ needs an active dispatch assignment.');
    }
    setTracking((value) => !value);
  }

  const initialViewState = useRef({ center: initialCenter, zoom: position ? 15 : 12 }).current;
  const onMapReady = useCallback(() => setMapReady(true), []);
  const onMapFailure = useCallback(() => {
    if (mapStyle !== streetStyle) setMapStyle(streetStyle);
    else setRouteError('Map tiles could not load. Check your connection and retry.');
  }, [mapStyle]);
  const assignmentLatitude = focusedAssignment?.latitude;
  const assignmentLongitude = focusedAssignment?.longitude;
  const assignmentId = focusedAssignment?.assignment_id;
  const positionLatitude = position?.latitude;
  const positionLongitude = position?.longitude;
  const mapCanvas = useMemo(() => (
    <View collapsable={false} style={styles.map}>
      <Map
        style={StyleSheet.absoluteFill}
        androidView="texture"
        preferredFramesPerSecond={30}
        mapStyle={mapStyle}
        onDidFinishLoadingMap={onMapReady}
        onDidFailLoadingMap={onMapFailure}
      >
        <Camera ref={camera} initialViewState={initialViewState} />
        {routeFeature.geometry.coordinates.length > 1 ? (
          <GeoJSONSource id="evacuation-center-route" data={routeFeature}>
            <Layer id="evacuation-center-route-line" type="line" paint={{ 'line-color': palette.navActive, 'line-width': 5 }} />
          </GeoJSONSource>
        ) : null}
        {visibleCenters.map((center: any, index: number) => (
          <Marker key={String(center.evacuation_center_id || center.center_id || index)} lngLat={[Number(center.longitude), Number(center.latitude)]}>
            <View style={[styles.centerMarker, selectedCenterId === String(center.evacuation_center_id || center.center_id) && styles.selectedCenterMarker]}>
              <Ionicons name="business" size={13} color="#fff" />
            </View>
          </Marker>
        ))}
        {assignmentLatitude != null && assignmentLongitude != null
          && Number.isFinite(Number(assignmentLatitude)) && Math.abs(Number(assignmentLatitude)) <= 90
          && Number.isFinite(Number(assignmentLongitude)) && Math.abs(Number(assignmentLongitude)) <= 180 ? (
            <Marker key={assignmentId} lngLat={[Number(assignmentLongitude), Number(assignmentLatitude)]}>
              <View style={styles.assignmentMarker}><Ionicons name="alert" size={14} color="#fff" /></View>
            </Marker>
          ) : null}
        {positionLatitude != null && positionLongitude != null ? (
          <Marker lngLat={[positionLongitude, positionLatitude]}><View style={styles.gpsMarker} /></Marker>
        ) : null}
      </Map>
    </View>
  ), [mapStyle, onMapReady, onMapFailure, initialViewState, routeFeature, visibleCenters,
    selectedCenterId, assignmentId, assignmentLatitude, assignmentLongitude, positionLatitude, positionLongitude]);

  return (
    <View style={styles.stack}>
      {showNavigationButton && onOpenNavigation ? (
        <Pressable
          style={({ pressed }) => [styles.navigationButton, pressed && styles.navigationButtonPressed]}
          onPress={onOpenNavigation}
          accessibilityRole="button"
        >
          <Ionicons name="navigate-outline" size={20} color="#fff" />
          <Text style={styles.navigationButtonText}>Dispatch directions / offline navigation</Text>
        </Pressable>
      ) : null}
      <View style={styles.card}>
        <SectionHeader
          title="Barangay rescue map"
          action={
            <ActionButton
              label={tracking ? 'Stop following' : 'Follow GPS'}
              icon={tracking ? 'stop-outline' : 'navigate-outline'}
              tone={tracking ? 'danger' : 'primary'}
              onPress={handleTrackPress}
            />
          }
        />

        <View style={styles.layerDropdown}>
          <View style={styles.layerHeader}>
            <Ionicons name="business-outline" size={18} color={palette.navActive} />
            <Text style={styles.layerTitle}>Evacuation centers</Text>
            <Text style={styles.layerCount}>{visibleCenters.length}</Text>
          </View>
          <View style={styles.layerContent}>
            {visibleCenters.length ? (
              <RescuerSelect
                title="Select evacuation center"
                placeholder="Vacant evacuation centers"
                options={(centerDistances.length ? centerDistances : visibleCenters.map((center) => ({ center, distanceMeters: null }))).map(({ center: item, distanceMeters }, itemIndex) => {
                  const centerKey = String(item.evacuation_center_id || item.center_id || itemIndex);
                  const centerRoute = cachedRoute?.centerId === centerKey ? cachedRoute.route : null;

                  return {
                    key: centerKey,
                    label: item.name || item.center_name || 'Evacuation center',
                    icon: getEvacuationCenterIcon(item),
                    ...getEvacuationCenterTravelMetrics(distanceMeters, getEvacuationCenterRoadDistanceKm(centerRoute)),
                  };
                })}
                value={selectedCenterId || String(nearestCenter?.evacuation_center_id || nearestCenter?.center_id || '')}
                onChange={(value) => {
                  const center = visibleCenters.find((item: any) => String(item.evacuation_center_id || item.center_id) === value);
                  if (center) {
                    centerSelectionManuallyChosen.current = true;
                    void selectCenter(center);
                  }
                }}
                accessibilityLabel="Choose evacuation center"
                showLabel={false}
                highlightSelectedOption
                highlightedOptionIconSize={34}
                renderHighlightedOptionIcon={(icon, isSelected) => (
                  <EvacuationCenterTypeIcon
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
            ) : <Text style={styles.smallText}>No mapped evacuation centers available.</Text>}
            {position ? (
              <>
                <Text style={styles.rowMeta}>Distances from your GPS (straight-line)</Text>
                <ScrollView nestedScrollEnabled style={styles.centerDistanceList}>
                  {centerDistances.map(({ center, distanceMeters }, index) => (
                    <View key={String(center.evacuation_center_id || center.center_id)} style={styles.centerDistanceRow}>
                      <Text style={styles.centerDistanceName}>
                        {index === 0 ? 'Nearest · ' : ''}{center.name || center.center_name || 'Evacuation center'}
                      </Text>
                      <Text style={styles.centerDistanceValue}>{(distanceMeters / 1000).toFixed(1)} km</Text>
                    </View>
                  ))}
                </ScrollView>
                {nearestCenter ? (
                  <ActionButton
                    label={`Route to nearest · ${(centerDistances[0].distanceMeters / 1000).toFixed(1)} km`}
                    icon="navigate-outline"
                    disabled={routeLoading}
                    onPress={() => {
                      centerSelectionManuallyChosen.current = false;
                      void selectCenter(nearestCenter);
                    }}
                  />
                ) : null}
              </>
            ) : <Text style={styles.rowMeta}>Follow GPS to calculate distances to mapped evacuation centers.</Text>}
            {routeLoading ? <Text style={styles.rowMeta}>Loading road route</Text> : null}
            {!!routeSource && <Text style={styles.rowMeta}>{routeSource}</Text>}
            {!tracking && position && <Text style={styles.rowMeta}>Using last saved device GPS. Tap Follow GPS to update your position.</Text>}
          </View>
        </View>

        <EvacuationCenterDetailsCard
          center={selectedCenter}
          straightLineDistanceKm={selectedCenterDistance == null ? null : selectedCenterDistance / 1000}
          roadDistanceKm={selectedRoadDistanceKm}
        />

        {gpsError || routeError ? (
          <View style={styles.errorStrip}>
            <Ionicons name="alert-circle-outline" size={18} color={palette.unsafe} />
            <Text accessibilityRole="alert" style={styles.errorText}>{routeError || gpsError}</Text>
          </View>
        ) : null}

        {mapCanvas}
        {activeAssignments.length === 0 ? (
          <EmptyState icon="location-outline" title="No active dispatch assignments" />
        ) : null}
      </View>
    </View>
  );
}

function routeCoordinates(route: any): Coordinate[] {
  if (typeof route?.polyline6 === 'string') {
    try { return downsampleRouteCoordinates(decodePolyline6(route.polyline6), 800); } catch { return []; }
  }
  const points = (Array.isArray(route?.coordinates) ? route.coordinates : [])
    .filter((point: any) => point != null)
    .map((point: any) => [
      Number(point.longitude ?? point.lng ?? point[0]),
      Number(point.latitude ?? point.lat ?? point[1]),
    ] as Coordinate)
    .filter((point: Coordinate) => Number.isFinite(point[0]) && Number.isFinite(point[1])
      && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90);
  return downsampleRouteCoordinates(points, 800);
}

function distanceMeters(first: { latitude: number; longitude: number }, second: { latitude: number; longitude: number }) {
  const radians = Math.PI / 180;
  const latitude1 = first.latitude * radians;
  const latitudeDelta = (second.latitude - first.latitude) * radians;
  const longitudeDelta = (second.longitude - first.longitude) * radians;
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitude1) * Math.cos(second.latitude * radians) * Math.sin(longitudeDelta / 2) ** 2;
  return 12742000 * Math.atan2(Math.sqrt(haversine), Math.sqrt(Math.max(0, 1 - haversine)));
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  navigationButton: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm, borderRadius: radius.md, paddingHorizontal: spacing.md, backgroundColor: palette.nav,
  },
  navigationButtonPressed: { opacity: 0.85 },
  navigationButtonText: { color: palette.navText, fontWeight: '800' },
  card: {
    gap: spacing.md, borderWidth: 1, borderColor: palette.border, borderRadius: radius.lg,
    padding: spacing.md, backgroundColor: palette.card,
  },
  layerDropdown: {
    overflow: 'hidden', borderWidth: 1, borderColor: palette.border, borderRadius: radius.md,
    backgroundColor: palette.card,
  },
  layerHeader: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, backgroundColor: palette.secondary,
  },
  layerTitle: { flex: 1, color: palette.text, fontSize: 13, fontWeight: '800' },
  layerCount: { color: palette.textSoft, fontSize: 12, fontWeight: '800' },
  layerContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  layerItem: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: palette.border,
  },
  layerItemSelected: { backgroundColor: palette.secondary },
  rowText: { flex: 1 },
  rowTitle: { color: palette.text, fontSize: 13, fontWeight: '900' },
  rowMeta: { marginTop: 2, color: palette.textSoft, fontSize: 12, fontWeight: '700' },
  centerDistanceList: { maxHeight: 160 },
  centerDistanceRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: palette.border },
  centerDistanceName: { flex: 1, color: palette.text, fontSize: 12, fontWeight: '700' },
  centerDistanceValue: { color: palette.navActive, fontSize: 12, fontWeight: '900' },
  errorStrip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md,
    padding: spacing.sm, backgroundColor: '#96202012',
  },
  errorText: { flex: 1, color: palette.unsafe, fontSize: 12, fontWeight: '800' },
  smallText: { paddingVertical: spacing.sm, color: palette.textSoft, fontSize: 13, fontWeight: '800' },
  map: { height: 340, overflow: 'hidden', borderRadius: radius.md, backgroundColor: '#e8eef0' },
  centerMarker: {
    width: 25, height: 25, alignItems: 'center', justifyContent: 'center',
    borderRadius: 13, borderWidth: 2, borderColor: '#fff', backgroundColor: palette.safe,
  },
  selectedCenterMarker: { backgroundColor: palette.navActive, transform: [{ scale: 1.15 }] },
  assignmentMarker: {
    width: 24, height: 24, alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, borderWidth: 2, borderColor: '#fff', backgroundColor: palette.unsafe,
  },
  gpsMarker: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 4,
    borderColor: '#fff', backgroundColor: palette.navActive,
  },
});
