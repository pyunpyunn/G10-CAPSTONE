import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { palette, radius, spacing } from '@/constants/resqTheme';

const taxiAverageSpeedKph = 20;
const motorcycleAverageSpeedKph = 24;
const walkingAverageSpeedKph = 4;

export function EvacuationCenterDetailsCard({
  center,
  straightLineDistanceKm,
  roadDistanceKm,
}: {
  center: any;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
}) {
  if (!center) return null;

  const icon = getEvacuationCenterIcon(center);
  const distanceKm = roadDistanceKm ?? straightLineDistanceKm;
  const metrics = [
    {
      icon: 'map-marker-distance' as const,
      label: 'Distance',
      value: distanceKm == null
        ? '—'
        : `${roadDistanceKm == null ? '~' : ''}${distanceKm.toFixed(2)} km`,
    },
    {
      icon: 'taxi' as const,
      label: 'Taxi',
      value: getTravelMinutes(distanceKm, taxiAverageSpeedKph),
    },
    {
      icon: 'motorbike' as const,
      label: 'Motorcycle',
      value: getTravelMinutes(distanceKm, motorcycleAverageSpeedKph),
    },
    {
      icon: 'walk' as const,
      label: 'Walk',
      value: getTravelMinutes(distanceKm, walkingAverageSpeedKph),
    },
  ];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>SELECTED CENTER</Text>
      </View>
      <View style={styles.main}>
        <View style={styles.centerIcon}>
          <EvacuationCenterTypeIcon
            icon={icon}
            size={34}
            color={palette.navActive}
            backgroundColor={palette.card}
          />
        </View>
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={1}>
            {center.name || center.center_name || 'Evacuation center'}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {center.address || 'Address unavailable'}
          </Text>
        </View>
      </View>
      <View style={styles.metrics}>
        {metrics.map((metric, index) => (
          <View
            key={metric.label}
            style={[styles.metric, index < metrics.length - 1 && styles.metricDivider]}
            accessible
            accessibilityLabel={`${metric.label}: ${metric.value}`}
          >
            <MaterialCommunityIcons name={metric.icon} size={13} color={palette.safe} />
            <Text style={styles.metricValue} numberOfLines={1}>{metric.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function getEvacuationCenterIcon(center: any): keyof typeof MaterialCommunityIcons.glyphMap {
  const type = `${center.center_type || ''} ${center.name || center.center_name || ''}`.toLowerCase();
  if (type.includes('school')) return 'school';
  if (type.includes('barangay hall')) return 'town-hall';
  if (type.includes('gymnasium') || type.includes('covered court')) return 'home-city';
  return 'domain';
}

export function getEvacuationCenterTravelMetrics(
  distanceMeters: number | null | undefined,
  roadDistanceKm: number | null = null,
) {
  const straightLineDistanceKm = distanceMeters != null && Number.isFinite(distanceMeters)
    ? distanceMeters / 1000
    : null;
  const distanceKm = roadDistanceKm ?? straightLineDistanceKm;
  if (distanceKm == null) return { travelTimes: [] };

  return {
    travelDistanceKm: distanceKm,
    travelDistanceEstimated: roadDistanceKm == null,
    travelTimes: [
      { mode: 'taxi' as const, minutes: getTravelMinutesValue(distanceKm, taxiAverageSpeedKph) },
      { mode: 'motorcycle' as const, minutes: getTravelMinutesValue(distanceKm, motorcycleAverageSpeedKph) },
      { mode: 'walk' as const, minutes: getTravelMinutesValue(distanceKm, walkingAverageSpeedKph) },
    ],
  };
}

export function getEvacuationCenterRoadDistanceKm(route: any): number | null {
  if (!route) return null;
  const distanceKm = route.distance_km != null
    ? Number(route.distance_km)
    : route.distance_m != null
      ? Number(route.distance_m) / 1000
      : Number.NaN;
  return Number.isFinite(distanceKm) ? distanceKm : null;
}

function getTravelMinutes(distanceKm: number | null, speedKph: number) {
  return distanceKm == null ? '—' : `~${getTravelMinutesValue(distanceKm, speedKph)} min`;
}

function getTravelMinutesValue(distanceKm: number, speedKph: number) {
  return Math.max(1, Math.round((distanceKm / speedKph) * 60));
}

export function EvacuationCenterTypeIcon({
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
        <Path d="M4 23C11 7 37 7 44 23" fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round" />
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

const styles = StyleSheet.create({
  card: {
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  eyebrow: { color: palette.text, fontSize: 13, fontWeight: '900' },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.md,
    padding: 18,
    backgroundColor: palette.secondary,
  },
  centerIcon: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: palette.card,
  },
  titleBlock: { flex: 1 },
  title: { color: palette.text, fontSize: 20, lineHeight: 22, fontWeight: '900' },
  meta: { marginTop: 3, color: palette.textSoft, fontSize: 10, lineHeight: 14, fontWeight: '700' },
  metrics: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -4 },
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
  metricDivider: { borderRightWidth: 1, borderRightColor: palette.border },
  metricValue: { color: palette.text, flexShrink: 1, fontSize: 11, fontWeight: '900' },
});
