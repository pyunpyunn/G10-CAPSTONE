import { createElement, useCallback, useEffect, useMemo, useRef } from 'react';
import { mobileLeafletHtml, type LeafletPoint, type LeafletRoute } from '@/utils/mobileLeafletHtml';

export function MobileLeafletMap({ markers, routes, center, fitBoundsKey, height = 340, geotagPicker = false, geotagMode = 'drag', selectedPoint, onMapPress, onPinMoving }: {
  markers: LeafletPoint[]; routes: LeafletRoute[];
  center?: { latitude: number; longitude: number }; height?: number;
  fitBoundsKey?: string;
  geotagPicker?: boolean; selectedPoint?: { latitude: number; longitude: number } | null;
  geotagMode?: 'drag' | 'center';
  onMapPress?: (point: { latitude: number; longitude: number }) => void;
  onPinMoving?: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const initialMap = useRef<string | null>(null);
  if (initialMap.current === null) initialMap.current = mobileLeafletHtml({ markers, routes, center, interactive: !!onMapPress });
  const html = useMemo(() => geotagPicker ? mobileLeafletHtml({ markers: [], routes: [], geotagPicker: true, geotagMode }) : initialMap.current!, [geotagPicker, geotagMode]);
  const layers = useMemo(() => ({ type: 'updateRescueData', markers, routes }), [markers, routes]);
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const updateLayers = useCallback(() => {
    if (!geotagPicker) frame.current?.contentWindow?.postMessage(layers, '*');
  }, [geotagPicker, layers]);
  useEffect(updateLayers, [updateLayers]);
  const fitCurrentLayers = useCallback(() => {
    if (!geotagPicker) frame.current?.contentWindow?.postMessage({ ...layersRef.current, fitBounds: true }, '*');
  }, [geotagPicker]);
  useEffect(() => {
    fitCurrentLayers();
  }, [fitBoundsKey, fitCurrentLayers]);
  const latitude = selectedPoint?.latitude, longitude = selectedPoint?.longitude;
  const updatePin = useCallback(() => {
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      frame.current?.contentWindow?.postMessage({ type: 'setHouseholdPin', latitude, longitude }, '*');
    }
  }, [latitude, longitude]);
  useEffect(updatePin, [updatePin]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const point = event.data;
      if (point?.type === 'mapReady' && !geotagPicker) {
        frame.current?.contentWindow?.postMessage({ ...layersRef.current, fitBounds: true }, '*');
        updatePin();
      }
      if (point?.type === 'pinMoving') onPinMoving?.();
      if (point?.type === 'mapPress' && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) {
        onMapPress?.({ latitude: point.latitude, longitude: point.longitude });
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [geotagPicker, onMapPress, onPinMoving, updatePin]);
  return createElement('iframe', {
    ref: frame, title: 'Household location map', srcDoc: html, onLoad: () => {
      updateLayers();
      updatePin();
      fitCurrentLayers();
    },
    style: { width: '100%', height, border: 0, borderRadius: 8, backgroundColor: '#e8eef0' },
  });
}
