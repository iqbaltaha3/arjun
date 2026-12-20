import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface LeafletPolygonStyle {
  fillColor: string;
  fillOpacity: number;
  color: string;
  weight: number;
  tooltipHtml?: string;
  labelText?: string;
}

export interface LeafletPointItem {
  id: string;
  lat: number;
  lon: number;
  color: string;
  radius?: number;
  strokeColor?: string;
  strokeWidth?: number;
  label?: string;
  showLabel?: boolean;
  tooltipHtml: string;
  onClick?: () => void;
}

interface GeoJsonFeature {
  type: "Feature";
  properties?: Record<string, unknown>;
  geometry: unknown;
}

interface GeoJsonCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

export function LeafletMapView({
  baseLayer,
  height = 580,
  geojsonUrl,
  polygonStyle,
  onPolygonClick,
  points,
  selectedPointId,
  center = [25.55, 81.95],
  zoom = 9,
  fitBoundsKey,
  showPolygonLabels = true,
  emptyMessage,
}: {
  baseLayer: "road" | "satellite";
  height?: number | string;
  geojsonUrl?: string;
  polygonStyle?: (acNo: number, props: Record<string, unknown>) => LeafletPolygonStyle;
  onPolygonClick?: (acNo: number) => void;
  points?: LeafletPointItem[];
  selectedPointId?: string | null;
  center?: [number, number];
  zoom?: number;
  fitBoundsKey?: string | number;
  showPolygonLabels?: boolean;
  emptyMessage?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayersRef = useRef<L.LayerGroup | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);
  const labelLayerRef = useRef<L.LayerGroup | null>(null);
  const pointsLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFitKeyRef = useRef<string | number | undefined>(undefined);

  const polygonStyleRef = useRef(polygonStyle);
  polygonStyleRef.current = polygonStyle;
  const onPolygonClickRef = useRef(onPolygonClick);
  onPolygonClickRef.current = onPolygonClick;

  const [geoData, setGeoData] = useState<GeoJsonCollection | null>(null);

  // Fetch GeoJSON boundaries once when URL is provided
  useEffect(() => {
    if (!geojsonUrl) {
      setGeoData(null);
      return;
    }
    let cancelled = false;
    fetch(geojsonUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.features) setGeoData(data as GeoJsonCollection);
      })
      .catch(() => {
        if (!cancelled) setGeoData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [geojsonUrl]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center,
      zoom,
      zoomControl: true,
      preferCanvas: true,
      attributionControl: true,
    });

    const baseGroup = L.layerGroup().addTo(map);
    const labelGroup = L.layerGroup().addTo(map);
    const pointGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    baseLayersRef.current = baseGroup;
    labelLayerRef.current = labelGroup;
    pointsLayerRef.current = pointGroup;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayersRef.current = null;
      geoLayerRef.current = null;
      labelLayerRef.current = null;
      pointsLayerRef.current = null;
    };
  }, []);

  // Re-invalidate when container height changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.invalidateSize({ animate: false }), 120);
    return () => window.clearTimeout(t);
  }, [height]);

  // Switch road vs satellite tile layers
  useEffect(() => {
    const group = baseLayersRef.current;
    if (!group) return;
    group.clearLayers();

    if (baseLayer === "satellite") {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Imagery &copy; Esri",
          maxZoom: 18,
        },
      ).addTo(group);
      L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
        {
          attribution: "&copy; CARTO",
          subdomains: "abcd",
          maxZoom: 19,
          opacity: 0.92,
        },
      ).addTo(group);
    } else {
      L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
        {
          attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
          subdomains: "abcd",
          maxZoom: 19,
        },
      ).addTo(group);
    }
  }, [baseLayer]);

  // Render GeoJSON polygons + optional AC labels
  useEffect(() => {
    const map = mapRef.current;
    const labelGroup = labelLayerRef.current;
    if (!map || !labelGroup) return;

    if (geoLayerRef.current) {
      map.removeLayer(geoLayerRef.current);
      geoLayerRef.current = null;
    }
    labelGroup.clearLayers();

    if (!geoData?.features?.length) return;

    const layer = L.geoJSON(geoData as never, {
      style: (feature) => {
        const props = ((feature as GeoJsonFeature | undefined)?.properties || {}) as Record<string, unknown>;
        const acNo = Number(props.ac_no ?? props.AC_NO ?? 0);
        if (polygonStyleRef.current) {
          const s = polygonStyleRef.current(acNo, props);
          return {
            fillColor: s.fillColor,
            fillOpacity: s.fillOpacity,
            color: s.color,
            weight: s.weight,
          };
        }
        return {
          fillColor: "#F6EFE2",
          fillOpacity: 0.25,
          color: "#821912",
          weight: 1.5,
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = ((feature as GeoJsonFeature)?.properties || {}) as Record<string, unknown>;
        const acNo = Number(props.ac_no ?? props.AC_NO ?? 0);
        const s = polygonStyleRef.current ? polygonStyleRef.current(acNo, props) : null;
        if (s?.tooltipHtml) {
          featureLayer.bindTooltip(s.tooltipHtml, {
            sticky: true,
            direction: "top",
            opacity: 0.96,
          });
        }
        featureLayer.on("click", () => {
          if (acNo && onPolygonClickRef.current) {
            onPolygonClickRef.current(acNo);
          }
        });
        if (showPolygonLabels && s?.labelText && "getBounds" in featureLayer) {
          const bounds = (featureLayer as L.Polygon).getBounds();
          if (bounds.isValid()) {
            const centerPt = bounds.getCenter();
            L.marker(centerPt, {
              interactive: false,
              icon: L.divIcon({
                className: "prayag-map-label",
                html: s.labelText,
                iconSize: undefined,
              }),
            }).addTo(labelGroup);
          }
        }
      },
    }).addTo(map);

    geoLayerRef.current = layer;

    if (!points?.length) {
      const bounds = layer.getBounds();
      if (bounds.isValid() && lastFitKeyRef.current !== `geo-${fitBoundsKey ?? "init"}`) {
        lastFitKeyRef.current = `geo-${fitBoundsKey ?? "init"}`;
        map.fitBounds(bounds, { padding: [18, 18], maxZoom: 11 });
      }
    }
  }, [geoData, polygonStyle, showPolygonLabels, fitBoundsKey, points?.length]);

  // Render clickable booth/cluster point markers
  useEffect(() => {
    const map = mapRef.current;
    const pointGroup = pointsLayerRef.current;
    if (!map || !pointGroup) return;

    pointGroup.clearLayers();
    if (!points?.length) return;

    const latLngs: L.LatLngExpression[] = [];
    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      latLngs.push([p.lat, p.lon]);
      const isSelected = selectedPointId === p.id;
      const radius = isSelected ? Math.max(9, (p.radius ?? 6) + 3) : p.radius ?? 6;
      const marker = L.circleMarker([p.lat, p.lon], {
        radius,
        fillColor: p.color,
        fillOpacity: isSelected ? 0.98 : 0.88,
        color: isSelected ? "#1F1815" : p.strokeColor || "#FFFDF8",
        weight: isSelected ? 2.8 : p.strokeWidth ?? 1.4,
      });

      marker.bindTooltip(p.tooltipHtml, {
        direction: "top",
        opacity: 0.96,
      });

      if (p.showLabel && p.label) {
        L.marker([p.lat, p.lon], {
          interactive: false,
          icon: L.divIcon({
            className: "prayag-map-label",
            html: p.label,
            iconAnchor: [-8, 8],
          }),
        }).addTo(pointGroup);
      }

      if (p.onClick) {
        const handler = p.onClick;
        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          handler();
        });
      }

      marker.addTo(pointGroup);
    }

    const fitSig = `pts-${fitBoundsKey ?? points.length}`;
    if (latLngs.length > 0 && lastFitKeyRef.current !== fitSig) {
      lastFitKeyRef.current = fitSig;
      if (latLngs.length === 1) {
        map.setView(latLngs[0], 13);
      } else {
        map.fitBounds(L.latLngBounds(latLngs), { padding: [26, 26], maxZoom: 13 });
      }
    }
  }, [points, selectedPointId, fitBoundsKey]);

  const heightStyle = typeof height === "number" ? `${height}px` : height;

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-[#E5D7BF] bg-[#FAF5EC]" style={{ height: heightStyle }}>
      <div ref={containerRef} className="h-full w-full" />
      {emptyMessage && (
        <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[400] flex justify-center">
          <div className="rounded-lg border border-[#E8DBC2] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#5C493C] shadow-xs">
            {emptyMessage}
          </div>
        </div>
      )}
    </div>
  );
}
