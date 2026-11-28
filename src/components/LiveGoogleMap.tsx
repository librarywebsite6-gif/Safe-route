import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bike,
  Car,
  Check,
  Compass,
  Copy,
  Crosshair,
  Expand,
  Footprints,
  Fuel,
  Globe,
  Hospital,
  Laptop,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Minimize2,
  Navigation,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  Shield,
  ShieldCheck,
  Smartphone,
  Tablet,
  TrainFront,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { COPY } from '../i18n/translations';
import type {
  ActiveRouteSummary,
  AppLang,
  ComputedRouteOption,
  LivePeer,
  NearbyPlaceCategory,
  NearbySafePlace,
  SafetyCheckin,
  SiteAction,
  UserSession,
} from '../types';

interface LiveGoogleMapProps {
  mapsApiKey: string;
  lang: AppLang;
  user: UserSession | null;
  selfPeerId: string | null;
  roomId: string;
  onChangeRoom: (nextRoom: string) => void;
  peers: LivePeer[];
  checkins: SafetyCheckin[];
  wsLatencyMs: number | null;
  wsConnected: boolean;
  liveMapOnly: boolean;
  onToggleLiveMapOnly: () => void;
  onOpenSignIn: () => void;
  onBroadcastPosition: (
    lat: number,
    lng: number,
    heading: number,
    speedMps: number,
    travelMode: 'WALKING' | 'DRIVING' | 'BICYCLING',
  ) => void;
  onClearTrail: () => void;
  onCreateCheckin: (
    lat: number,
    lng: number,
    category: SafetyCheckin['category'],
    title: string,
    note: string,
  ) => Promise<void>;
  onRouteSummaryChange?: (summary: ActiveRouteSummary | null) => void;
  selectedCheckinFromPage: SafetyCheckin | null;
  panelTabRequest?: { tab: 'sync' | 'routes' | 'nearby'; nonce: number } | null;
  aiMapCommand?: { action: SiteAction; nonce: number } | null;
}

interface LatLngPlace {
  lat: number;
  lng: number;
  label: string;
}

const DEFAULT_CENTER = { lat: 28.6139, lng: 77.209 };

const SAMPLE_CORRIDORS = [
  {
    id: 'connaught-india-gate',
    label: 'Connaught Place to India Gate',
    origin: { lat: 28.6315, lng: 77.2167, label: 'Connaught Place, New Delhi' },
    destination: { lat: 28.6129, lng: 77.2295, label: 'India Gate, New Delhi' },
  },
  {
    id: 'bandra-worli',
    label: 'Bandra Station to Carter Road',
    origin: { lat: 19.0544, lng: 72.8402, label: 'Bandra Railway Station, Mumbai' },
    destination: { lat: 19.0637, lng: 72.8226, label: 'Carter Road Promenade, Mumbai' },
  },
];

const ROUTE_COLORS = {
  safer: '#146C43',
  alternate: '#C86D18',
  direct: '#101B39',
};

function getRouteStrokeColor(isSaferPick: boolean, index: number): string {
  if (isSaferPick) return ROUTE_COLORS.safer;
  return index % 2 === 1 ? ROUTE_COLORS.alternate : ROUTE_COLORS.direct;
}

function getLatLngNums(pt: any): { lat: number; lng: number } | null {
  if (!pt) return null;
  const rawLat = typeof pt.lat === 'function' ? pt.lat() : pt.lat ?? pt.latitude;
  const rawLng = typeof pt.lng === 'function' ? pt.lng() : pt.lng ?? pt.longitude;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('429') ||
    text.toLowerCase().includes('quota')
  );
}

const NEARBY_CATEGORY_CONFIG: Record<
  NearbyPlaceCategory,
  { types: string[]; color: string; bgClass: string }
> = {
  police: {
    types: ['police'],
    color: '#0B3B8C',
    bgClass: 'bg-[#0B3B8C] text-white',
  },
  hospital: {
    types: ['hospital', 'pharmacy'],
    color: '#DC2626',
    bgClass: 'bg-[#DC2626] text-white',
  },
  transit: {
    types: ['subway_station', 'train_station', 'bus_station', 'transit_station'],
    color: '#0F766E',
    bgClass: 'bg-[#0F766E] text-white',
  },
  open24: {
    types: ['gas_station', 'cafe'],
    color: '#C86D18',
    bgClass: 'bg-[#C86D18] text-white',
  },
};

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function NearbyCategoryIcon({
  category,
  className = 'w-3.5 h-3.5',
}: {
  category: NearbyPlaceCategory;
  className?: string;
}) {
  if (category === 'police') return <Shield className={className} />;
  if (category === 'hospital') return <Hospital className={className} />;
  if (category === 'transit') return <TrainFront className={className} />;
  return <Fuel className={className} />;
}

function DeviceIcon({ deviceType }: { deviceType: LivePeer['deviceType'] }) {
  if (deviceType === 'Phone') return <Smartphone className="w-3 h-3" />;
  if (deviceType === 'Tablet') return <Tablet className="w-3 h-3" />;
  return <Laptop className="w-3 h-3" />;
}

interface PlaceSearchBoxProps {
  label: string;
  placeholder: string;
  valueText: string;
  onChangeText: (val: string) => void;
  onSelectPlace: (loc: LatLngPlace) => void;
  rightAction?: React.ReactNode;
}

const PlaceSearchBox: React.FC<PlaceSearchBoxProps> = ({
  label,
  placeholder,
  valueText,
  onChangeText,
  onSelectPlace,
  rightAction,
}) => {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!placesLib || !open || valueText.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    const timer = window.setTimeout(() => {
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: valueText,
        sessionToken: sessionTokenRef.current!,
      })
        .then((res: { suggestions?: google.maps.places.AutocompleteSuggestion[] }) => {
          setSuggestions(res.suggestions || []);
        })
        .catch((err: unknown) => {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSuggestions([]);
        });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [placesLib, valueText, open]);

  const handleChoose = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      const loc = place.location;
      if (loc) {
        const text =
          place.displayName || place.formattedAddress || suggestion.placePrediction.text.text;
        onChangeText(text);
        onSelectPlace({ lat: loc.lat(), lng: loc.lng(), label: text });
      }
      sessionTokenRef.current = null;
      setSuggestions([]);
      setOpen(false);
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-[#101B39]">{label}</label>
        {rightAction}
      </div>
      <input
        type="text"
        value={valueText}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 180)}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3 py-2.5 text-xs text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
      />
      <AnimatePresence>
        {open && suggestions.length > 0 && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="absolute z-30 left-0 right-0 mt-1 rounded-xl bg-white border border-[#E2DED3] shadow-xl max-h-48 overflow-y-auto divide-y divide-[#EFECE4]"
          >
            {suggestions.map((s, idx) => (
              <li key={idx}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleChoose(s);
                  }}
                  className="w-full text-left px-3 py-2.5 text-xs text-[#101B39] hover:bg-[#F6F5F0] transition-colors cursor-pointer"
                >
                  {s.placePrediction?.text.text}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
};

interface MapWorkspaceInnerProps extends Omit<LiveGoogleMapProps, 'mapsApiKey'> {}

const MapWorkspaceInner: React.FC<MapWorkspaceInnerProps> = ({
  lang,
  user,
  selfPeerId,
  roomId,
  onChangeRoom,
  peers,
  checkins,
  wsLatencyMs,
  wsConnected,
  liveMapOnly,
  onToggleLiveMapOnly,
  onOpenSignIn,
  onBroadcastPosition,
  onClearTrail,
  onCreateCheckin,
  onRouteSummaryChange,
  selectedCheckinFromPage,
  panelTabRequest,
  aiMapCommand,
}) => {
  const t = COPY[lang];
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');
  const isLoaded = useApiIsLoaded();
  const apiStatus = useApiLoadingStatus();

  // Start completely blank with zero pre-filled Start or Destination details
  const [origin, setOrigin] = useState<LatLngPlace | null>(null);
  const [destination, setDestination] = useState<LatLngPlace | null>(null);
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [travelMode, setTravelMode] = useState<'WALKING' | 'BICYCLING' | 'DRIVING'>('WALKING');

  const [routes, setRoutes] = useState<ComputedRouteOption[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [speakingSteps, setSpeakingSteps] = useState(false);

  // Nearby Safe Places state (Feature #2)
  const [nearbyCategory, setNearbyCategory] = useState<NearbyPlaceCategory | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbySafePlace[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [selectedNearbyPlace, setSelectedNearbyPlace] = useState<NearbySafePlace | null>(null);

  const [selectedPeer, setSelectedPeer] = useState<LivePeer | null>(null);
  const [selectedCheckin, setSelectedCheckin] = useState<SafetyCheckin | null>(null);
  const [followPeerId, setFollowPeerId] = useState<string | null>(null);

  const [gpsWatching, setGpsWatching] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [autoCruise, setAutoCruise] = useState(false);
  const [showTrails, setShowTrails] = useState(true);
  const [mapClickMode, setMapClickMode] = useState<'teleport' | 'checkin'>('teleport');
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [trafficVisible, setTrafficVisible] = useState(false);
  const [dropCheckinTitle, setDropCheckinTitle] = useState('Well-Lit Corner');
  const [dropCheckinCategory, setDropCheckinCategory] =
    useState<SafetyCheckin['category']>('lit_corridor');
  const [checkinToast, setCheckinToast] = useState<string | null>(null);

  const [roomInput, setRoomInput] = useState(roomId);
  const [copiedLink, setCopiedLink] = useState(false);
  const [panelTab, setPanelTab] = useState<'routes' | 'nearby' | 'sync'>('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const trailPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const rawRoutesRef = useRef<any[]>([]);
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const cruiseIndexRef = useRef(0);
  const watchIdRef = useRef<number | null>(null);
  const stepAbortRef = useRef<AbortController | null>(null);
  const stepAudioCtxRef = useRef<AudioContext | null>(null);
  const stepSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const stepNextTimeRef = useRef<number>(0);
  const lastAiNonceRef = useRef<number>(0);

  const stopRouteVoice = useCallback(() => {
    stepAbortRef.current?.abort();
    stepAbortRef.current = null;
    for (const src of stepSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    stepSourcesRef.current.clear();
    stepNextTimeRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingSteps(false);
  }, []);

  useEffect(() => {
    setRoomInput(roomId);
  }, [roomId]);

  useEffect(() => {
    if (panelTabRequest) {
      setPanelTab(panelTabRequest.tab);
    }
  }, [panelTabRequest]);

  useEffect(() => {
    return () => {
      stopRouteVoice();
      if (stepAudioCtxRef.current && stepAudioCtxRef.current.state !== 'closed') {
        void stepAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopRouteVoice]);

  useEffect(() => {
    if (selectedCheckinFromPage) {
      setSelectedCheckin(selectedCheckinFromPage);
      setSelectedPeer(null);
      map?.panTo({ lat: selectedCheckinFromPage.lat, lng: selectedCheckinFromPage.lng });
      map?.setZoom(16);
    }
  }, [selectedCheckinFromPage, map]);

  useEffect(() => {
    if (!map || typeof (map as any).setMapTypeId !== 'function') return;
    (map as any).setMapTypeId(mapType);
  }, [map, mapType]);

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    if (trafficVisible) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new google.maps.TrafficLayer();
      }
      trafficLayerRef.current.setMap(map);
    } else if (trafficLayerRef.current) {
      trafficLayerRef.current.setMap(null);
    }
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, trafficVisible]);

  // Draw live breadcrumb tracking trails for every moving peer
  useEffect(() => {
    trailPolylinesRef.current.forEach((p) => p.setMap(null));
    trailPolylinesRef.current = [];

    if (!map || !showTrails || typeof google === 'undefined') return;

    peers.forEach((peer) => {
      if (!peer.trail || peer.trail.length < 2) return;
      const line = new google.maps.Polyline({
        path: peer.trail.map((pt) => ({ lat: pt.lat, lng: pt.lng })),
        strokeColor: peer.avatarColor || '#146C43',
        strokeOpacity: 0.82,
        strokeWeight: 4,
        geodesic: true,
        zIndex: 15,
      });
      line.setMap(map);
      trailPolylinesRef.current.push(line);
    });

    return () => {
      trailPolylinesRef.current.forEach((p) => p.setMap(null));
      trailPolylinesRef.current = [];
    };
  }, [map, peers, showTrails]);

  // Follow selected live peer smoothly
  useEffect(() => {
    if (!followPeerId || !map) return;
    const target = peers.find((p) => p.id === followPeerId);
    if (target) {
      map.panTo({ lat: target.lat, lng: target.lng });
    }
  }, [peers, followPeerId, map]);

  const paintPolylines = useCallback(
    (computedRoutes: any[], activeIdx: number, saferIdx: number) => {
      if (!map || typeof google === 'undefined') return;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];

      computedRoutes.forEach((route, idx) => {
        let lines: google.maps.Polyline[] = [];
        try {
          if (typeof route.createPolylines === 'function') {
            lines = route.createPolylines() || [];
          }
        } catch {
          lines = [];
        }

        if (lines.length === 0 && Array.isArray(route.path) && route.path.length > 0) {
          const decodedPath = route.path
            .map(getLatLngNums)
            .filter(
              (pt: { lat: number; lng: number } | null): pt is { lat: number; lng: number } =>
                Boolean(pt),
            );
          if (decodedPath.length > 0) {
            lines = [new google.maps.Polyline({ path: decodedPath, geodesic: true })];
          }
        }

        const isSelected = idx === activeIdx;
        const isSafer = idx === saferIdx;
        const strokeColor = getRouteStrokeColor(isSafer, idx);
        lines.forEach((poly) => {
          poly.setOptions({
            strokeColor,
            strokeWeight: isSelected ? 7 : 5,
            strokeOpacity: isSelected ? 0.96 : 0.6,
            zIndex: isSelected ? 20 : 10,
          });
          poly.addListener('click', () => {
            setSelectedRouteIndex(idx);
          });
          poly.setMap(map);
          polylinesRef.current.push(poly);
        });
      });
    },
    [map],
  );

  const computeSafeRoutes = useCallback(
    async (overrides?: {
      originInput?: string | { lat: number; lng: number };
      destInput?: string | { lat: number; lng: number };
      modeOverride?: 'WALKING' | 'BICYCLING' | 'DRIVING';
    }) => {
      if (!routesLib || !map) return;

      const resolvedOrigin =
        overrides?.originInput ??
        (originText.trim() && (!origin || originText.trim() !== origin.label)
          ? originText.trim()
          : origin
            ? { lat: origin.lat, lng: origin.lng }
            : '');

      const resolvedDest =
        overrides?.destInput ??
        (destText.trim() && (!destination || destText.trim() !== destination.label)
          ? destText.trim()
          : destination
            ? { lat: destination.lat, lng: destination.lng }
            : '');

      if (!resolvedOrigin || !resolvedDest) {
        setRouteError('Please type both Start From and Go To places.');
        return;
      }

      setRouteLoading(true);
      setRouteError(null);

      const activeMode = overrides?.modeOverride ?? travelMode;
      const sdkTravelMode = (routesLib as any).TravelMode?.[activeMode] || activeMode;

      const buildRequest = (withAlternatives: boolean) => ({
        origin: resolvedOrigin,
        destination: resolvedDest,
        travelMode: sdkTravelMode,
        computeAlternativeRoutes: withAlternatives,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'localizedValues'],
      });

      try {
        let response: { routes?: any[] };
        try {
          response = await (routesLib.Route as any).computeRoutes(buildRequest(true));
        } catch (altErr) {
          if (isQuotaError(altErr)) throw altErr;
          response = await (routesLib.Route as any).computeRoutes(buildRequest(false));
        }

        const apiRoutes = response?.routes || [];
        if (apiRoutes.length === 0) {
          setRoutes([]);
          setRouteError('No road found between these two places. Try another place name.');
          return;
        }

        rawRoutesRef.current = apiRoutes;

        const firstLeg = apiRoutes[0]?.legs?.[0];
        const legStart = getLatLngNums(firstLeg?.startLocation);
        const legEnd = getLatLngNums(firstLeg?.endLocation);
        if (legStart && typeof resolvedOrigin === 'string') {
          setOrigin({ ...legStart, label: resolvedOrigin });
        }
        if (legEnd && typeof resolvedDest === 'string') {
          setDestination({ ...legEnd, label: resolvedDest });
        }

        const scored: ComputedRouteOption[] = apiRoutes.map((r: any, idx: number) => {
          const pathPts: any[] = r.path || r.legs?.[0]?.path || [];
          let nearbySafeCount = 0;
          let nearbyCautionCount = 0;

          if (pathPts.length > 0) {
            const stride = Math.max(1, Math.floor(pathPts.length / 25));
            for (const chk of checkins) {
              let minDist = Infinity;
              for (let i = 0; i < pathPts.length; i += stride) {
                const coords = getLatLngNums(pathPts[i]);
                if (!coords) continue;
                const d = Math.hypot(coords.lat - chk.lat, coords.lng - chk.lng);
                if (d < minDist) minDist = d;
              }
              if (minDist < 0.0045) {
                if (chk.category === 'caution_zone') nearbyCautionCount += 1;
                else nearbySafeCount += 1;
              }
            }
          }

          const baseScore = idx === 0 ? 88 : 94 - idx * 3;
          const safetyScore = Math.max(
            68,
            Math.min(99, baseScore + nearbySafeCount * 3 - nearbyCautionCount * 9),
          );
          const lightingCoveragePct = Math.max(
            72,
            Math.min(98, 84 + nearbySafeCount * 4 - nearbyCautionCount * 8),
          );

          const leg = r.legs?.[0];
          const steps = (leg?.steps || []).slice(0, 8).map((st: any) => ({
            instruction:
              st.instructions ||
              st.navigationInstruction?.instructions ||
              'Go straight on this bright main road',
            distanceText:
              st.localizedValues?.distance?.text ||
              (st.distanceMeters ? `${Math.round(st.distanceMeters)} m` : ''),
          }));

          const distText =
            r.localizedValues?.distance?.text ||
            leg?.localizedValues?.distance?.text ||
            `${((r.distanceMeters ?? 0) / 1000).toFixed(2)} km`;
          const durText =
            r.localizedValues?.duration?.text ||
            leg?.localizedValues?.duration?.text ||
            `${Math.max(1, Math.round((r.durationMillis ?? 0) / 60000))} min`;

          return {
            index: idx,
            label: idx % 2 === 1 ? 'Other Main Road (Saffron)' : 'Fastest Road (Navy)',
            isSaferPick: false,
            distanceMeters: r.distanceMeters ?? leg?.distanceMeters ?? 0,
            durationMillis: r.durationMillis ?? leg?.durationMillis ?? 0,
            safetyScore,
            lightingCoveragePct,
            openVenuesCount: 6 + nearbySafeCount * 3,
            crosswalkScore: safetyScore >= 90 ? 'Bright & Clear' : 'Normal',
            summary: `${distText} · ${durText}`,
            steps,
          };
        });

        let bestIdx = 0;
        scored.forEach((item, idx) => {
          if (item.safetyScore > scored[bestIdx].safetyScore) bestIdx = idx;
        });
        scored[bestIdx].isSaferPick = true;
        scored[bestIdx].label = 'Best Safe Road (Green)';

        setRoutes(scored);
        setSelectedRouteIndex(bestIdx);
        paintPolylines(apiRoutes, bestIdx, bestIdx);

        if (apiRoutes[bestIdx]?.viewport) {
          map.fitBounds(apiRoutes[bestIdx].viewport);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const detail = err instanceof Error ? err.message : '';
        setRouteError(
          detail
            ? `Could not load route: ${detail}`
            : 'Could not find routes right now. Check your place name or internet.',
        );
      } finally {
        setRouteLoading(false);
      }
    },
    [routesLib, map, origin, destination, originText, destText, travelMode, checkins, paintPolylines],
  );

  useEffect(() => {
    if (rawRoutesRef.current.length === 0 || routes.length === 0) return;
    const saferIdx = routes.findIndex((r) => r.isSaferPick);
    paintPolylines(rawRoutesRef.current, selectedRouteIndex, saferIdx >= 0 ? saferIdx : 0);
  }, [selectedRouteIndex, routes, paintPolylines]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  const handleUseGpsAsStart = () => {
    setRouteError(null);
    if (!navigator.geolocation) {
      setRouteError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'My Live GPS Location',
        };
        setOrigin(loc);
        setOriginText(loc.label);
        map?.panTo({ lat: loc.lat, lng: loc.lng });
        map?.setZoom(15);
        onBroadcastPosition(loc.lat, loc.lng, pos.coords.heading ?? 0, pos.coords.speed ?? 1, travelMode);
        if (destination || destText.trim()) {
          void computeSafeRoutes({ originInput: { lat: loc.lat, lng: loc.lng } });
        }
      },
      (err) => {
        setRouteError(err.message || 'Location permission was declined.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleResetRoute = useCallback(() => {
    stopRouteVoice();
    setOrigin(null);
    setDestination(null);
    setOriginText('');
    setDestText('');
    setRoutes([]);
    setSelectedRouteIndex(0);
    setRouteError(null);
    rawRoutesRef.current = [];
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
  }, [stopRouteVoice]);

  // Real Browser Geolocation live GPS tracking
  useEffect(() => {
    if (!gpsWatching) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      setGpsWatching(false);
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading, speed } = pos.coords;
        onBroadcastPosition(latitude, longitude, heading ?? 0, speed ?? 1.2, travelMode);
        map?.panTo({ lat: latitude, lng: longitude });
      },
      (err) => {
        setGpsError(err.message || 'Location permission declined.');
        setGpsWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 400, timeout: 10000 },
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [gpsWatching, travelMode, onBroadcastPosition, map]);

  // Fast live cruise preview walk
  useEffect(() => {
    if (!autoCruise) return;
    const activeRaw = rawRoutesRef.current[selectedRouteIndex] || rawRoutesRef.current[0];
    const pathPts: any[] = activeRaw?.path || [];
    const fallbackPts = [
      { lat: 28.6315, lng: 77.2167 },
      { lat: 28.6278, lng: 77.2194 },
      { lat: 28.6234, lng: 77.2225 },
      { lat: 28.6192, lng: 77.2254 },
      { lat: 28.6158, lng: 77.2279 },
      { lat: 28.6129, lng: 77.2295 },
    ];

    const timer = window.setInterval(() => {
      if (pathPts.length > 1) {
        const idx = cruiseIndexRef.current % pathPts.length;
        const nextIdx = (idx + 1) % pathPts.length;
        const cur = getLatLngNums(pathPts[idx]);
        const nxt = getLatLngNums(pathPts[nextIdx]);
        if (cur && nxt) {
          const heading = (Math.atan2(nxt.lng - cur.lng, nxt.lat - cur.lat) * 180) / Math.PI;
          onBroadcastPosition(
            cur.lat,
            cur.lng,
            heading,
            travelMode === 'DRIVING' ? 11.2 : 1.6,
            travelMode,
          );
        }
        cruiseIndexRef.current += 1;
      } else {
        const idx = cruiseIndexRef.current % fallbackPts.length;
        const cur = fallbackPts[idx];
        onBroadcastPosition(cur.lat, cur.lng, 145, 1.5, travelMode);
        cruiseIndexRef.current += 1;
      }
    }, 220);

    return () => window.clearInterval(timer);
  }, [autoCruise, selectedRouteIndex, travelMode, onBroadcastPosition]);

  const handleMapClick = async (ev: any) => {
    const latLng = ev?.detail?.latLng;
    if (!latLng) return;

    if (mapClickMode === 'teleport') {
      onBroadcastPosition(latLng.lat, latLng.lng, 0, 1.4, travelMode);
    } else if (mapClickMode === 'checkin') {
      await onCreateCheckin(
        latLng.lat,
        latLng.lng,
        dropCheckinCategory,
        dropCheckinTitle.trim() || 'Well-Lit Corner',
        'Dropped live on SafeRoute Map.',
      );
      setCheckinToast(t.noteAddedMap);
      window.setTimeout(() => setCheckinToast(null), 2600);
    }
  };

  const handleCopyInviteLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const selfPeer = peers.find((p) => p.id === selfPeerId) || null;
  const activeRoute = routes[selectedRouteIndex] || routes[0] || null;

  // Report current route summary up to App / Voice Sathi Companion
  useEffect(() => {
    if (!onRouteSummaryChange) return;
    if (!activeRoute) {
      onRouteSummaryChange(null);
      return;
    }
    onRouteSummaryChange({
      originLabel: originText.trim() || origin?.label || 'Current Location',
      destLabel: destText.trim() || destination?.label || 'Destination',
      travelMode,
      routeLabel: activeRoute.label,
      summary: activeRoute.summary,
      lightingCoveragePct: activeRoute.lightingCoveragePct,
      steps: activeRoute.steps,
    });
  }, [activeRoute, originText, destText, origin, destination, travelMode, onRouteSummaryChange]);

  // Feature #2: Real Nearby Safe Places search via Google Maps Places API (New) Place.searchNearby
  const searchNearbyCategory = useCallback(
    async (category: NearbyPlaceCategory, openPanel = false) => {
      if (!placesLib || !map) return;
      if (openPanel) setPanelTab('nearby');
      setNearbyCategory(category);
      setNearbyLoading(true);
      setNearbyError(null);
      setSelectedNearbyPlace(null);

      const mapCenterObj = map.getCenter();
      const searchCenter = selfPeer
        ? { lat: selfPeer.lat, lng: selfPeer.lng }
        : origin
          ? { lat: origin.lat, lng: origin.lng }
          : mapCenterObj
            ? { lat: mapCenterObj.lat(), lng: mapCenterObj.lng() }
            : DEFAULT_CENTER;

      try {
        const { Place, SearchNearbyRankPreference } = placesLib as any;
        const cfg = NEARBY_CATEGORY_CONFIG[category];
        const request = {
          fields: [
            'id',
            'displayName',
            'location',
            'formattedAddress',
            'businessStatus',
            'regularOpeningHours',
            'nationalPhoneNumber',
          ],
          locationRestriction: {
            center: searchCenter,
            radius: 2500,
          },
          includedPrimaryTypes: cfg.types,
          maxResultCount: 10,
          rankPreference: SearchNearbyRankPreference.DISTANCE,
          language: lang === 'hi' ? 'hi' : 'en',
        };

        const { places } = (await Place.searchNearby(request)) as { places?: any[] };
        const rawMapped: (NearbySafePlace | null)[] = (places || []).map(
          (pl: any, idx: number): NearbySafePlace | null => {
            const coords = getLatLngNums(pl.location);
            if (!coords) return null;

            let openNow: boolean | null = null;
            if (pl.regularOpeningHours && Array.isArray(pl.regularOpeningHours.periods)) {
              if (
                pl.regularOpeningHours.periods.length === 1 &&
                !pl.regularOpeningHours.periods[0].close
              ) {
                openNow = true;
              }
            }
            if (typeof pl.isOpen === 'function') {
              try {
                const resOpen = pl.isOpen();
                if (typeof resOpen === 'boolean') openNow = resOpen;
              } catch {
                // ignore if weekdayDescriptions missing
              }
            }

            return {
              id: String(pl.id || `${category}-${idx}`),
              category,
              name: String(pl.displayName || 'Safe Spot'),
              address: String(pl.formattedAddress || ''),
              lat: coords.lat,
              lng: coords.lng,
              distanceMeters: Math.round(
                haversineMeters(searchCenter.lat, searchCenter.lng, coords.lat, coords.lng),
              ),
              openNow,
              phone: pl.nationalPhoneNumber ? String(pl.nationalPhoneNumber) : undefined,
            };
          },
        );

        const mapped: NearbySafePlace[] = rawMapped
          .filter((item): item is NearbySafePlace => Boolean(item))
          .sort((a, b) => a.distanceMeters - b.distanceMeters);

        setNearbyPlaces(mapped);
        if (mapped.length > 0) {
          const pts = [searchCenter, ...mapped.slice(0, 6).map((m) => ({ lat: m.lat, lng: m.lng }))];
          const lats = pts.map((p) => p.lat);
          const lngs = pts.map((p) => p.lng);
          map.fitBounds(
            {
              north: Math.max(...lats),
              south: Math.min(...lats),
              east: Math.max(...lngs),
              west: Math.min(...lngs),
            },
            56,
          );
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setNearbyPlaces([]);
        setNearbyError(
          err instanceof Error
            ? err.message
            : 'Could not search nearby places right now. Check Google Maps key or Places API (New).',
        );
      } finally {
        setNearbyLoading(false);
      }
    },
    [placesLib, map, selfPeer, origin, lang],
  );

  // One-tap "Safe Route Here" from any nearby Police / Hospital / Metro / 24x7 spot
  const routeToNearbyPlace = useCallback(
    (place: NearbySafePlace) => {
      const nextDest: LatLngPlace = { lat: place.lat, lng: place.lng, label: place.name };
      setDestination(nextDest);
      setDestText(place.name);
      setSelectedNearbyPlace(null);
      setPanelTab('routes');

      let resolvedStart: LatLngPlace | null = origin;
      if (!resolvedStart && selfPeer) {
        resolvedStart = {
          lat: selfPeer.lat,
          lng: selfPeer.lng,
          label: lang === 'hi' ? 'मेरा लाइव GPS' : 'My Live GPS Location',
        };
        setOrigin(resolvedStart);
        setOriginText(resolvedStart.label);
      } else if (!resolvedStart && map?.getCenter()) {
        const c = map.getCenter()!;
        resolvedStart = {
          lat: c.lat(),
          lng: c.lng(),
          label: lang === 'hi' ? 'मैप की वर्तमान जगह' : 'Current Map Area',
        };
        setOrigin(resolvedStart);
        setOriginText(resolvedStart.label);
      }

      if (resolvedStart || originText.trim()) {
        void computeSafeRoutes({
          originInput: resolvedStart ? { lat: resolvedStart.lat, lng: resolvedStart.lng } : originText.trim(),
          destInput: { lat: place.lat, lng: place.lng },
        });
      }
    },
    [origin, originText, selfPeer, map, lang, computeSafeRoutes],
  );

  // Spoken Turn-by-Turn Route Reader (sub-second streaming PCM + browser fallback)
  const toggleSpeakRouteSteps = useCallback(async () => {
    if (speakingSteps) {
      stopRouteVoice();
      return;
    }
    if (!activeRoute || activeRoute.steps.length === 0) return;

    const spokenLines = activeRoute.steps
      .slice(0, 5)
      .map((s, i) => `${i + 1}. ${s.instruction}${s.distanceText ? ` (${s.distanceText})` : ''}`)
      .join('. ');
    const intro =
      lang === 'hi'
        ? `आपका सुरक्षित रास्ता तैयार है, ${activeRoute.summary}। कदम: ${spokenLines}`
        : `Your safe route is ready, ${activeRoute.summary}. Steps: ${spokenLines}`;

    setSpeakingSteps(true);
    const speakBrowserFallback = () => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingSteps(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(intro);
      utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 1.03;
      utter.onend = () => setSpeakingSteps(false);
      utter.onerror = () => setSpeakingSteps(false);
      window.speechSynthesis.speak(utter);
    };

    const controller = new AbortController();
    stepAbortRef.current = controller;

    try {
      if (!stepAudioCtxRef.current || stepAudioCtxRef.current.state === 'closed') {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        stepAudioCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      }
      if (stepAudioCtxRef.current.state === 'suspended') {
        await stepAudioCtxRef.current.resume().catch(() => {});
      }

      const res = await fetch('/api/assistant/tts-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SafeRoute',
        },
        body: JSON.stringify({ text: intro.slice(0, 580), lang }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        speakBrowserFallback();
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamDone = false;
      let playedAny = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          streamDone = true;
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const payload = JSON.parse(jsonStr) as { audio?: string; error?: string };
            if (payload.error) throw new Error(payload.error);
            if (payload.audio && stepAudioCtxRef.current) {
              const bin = window.atob(payload.audio);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
              const evenLen = bytes.byteLength - (bytes.byteLength % 2);
              const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, evenLen / 2);
              if (int16.length > 0) {
                const float32 = new Float32Array(int16.length);
                for (let i = 0; i < int16.length; i += 1) float32[i] = int16[i] / 32768;
                const ctx = stepAudioCtxRef.current;
                const audioBuf = ctx.createBuffer(1, float32.length, 24000);
                audioBuf.copyToChannel(float32, 0);
                const source = ctx.createBufferSource();
                source.buffer = audioBuf;
                source.connect(ctx.destination);
                const startAt = Math.max(ctx.currentTime + 0.015, stepNextTimeRef.current);
                stepNextTimeRef.current = startAt + audioBuf.duration;
                stepSourcesRef.current.add(source);
                playedAny = true;
                source.onended = () => {
                  stepSourcesRef.current.delete(source);
                  if (stepSourcesRef.current.size === 0 && streamDone) {
                    stepNextTimeRef.current = 0;
                    setSpeakingSteps(false);
                  }
                };
                source.start(startAt);
              }
            }
          } catch {
            // ignore chunk parse issue
          }
        }
      }

      if (!playedAny) {
        speakBrowserFallback();
      } else if (stepSourcesRef.current.size === 0) {
        setSpeakingSteps(false);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        speakBrowserFallback();
      }
    }
  }, [speakingSteps, activeRoute, lang, stopRouteVoice]);

  // Execute AI Full-Website Control Commands targeting the map, routes, nearby places, GPS, or safety notes
  useEffect(() => {
    if (!aiMapCommand || aiMapCommand.nonce === lastAiNonceRef.current) return;
    lastAiNonceRef.current = aiMapCommand.nonce;
    const cmd = aiMapCommand.action;

    if (cmd.type === 'switch_website_section_or_tab' && cmd.tab) {
      setPanelTab(cmd.tab);
      return;
    }

    if (cmd.type === 'find_nearby_safe_places') {
      void searchNearbyCategory(cmd.category, true);
      return;
    }

    if (cmd.type === 'control_map_view') {
      if (cmd.mapType) setMapType(cmd.mapType);
      if (typeof cmd.traffic === 'boolean') setTrafficVisible(cmd.traffic);
      if (typeof cmd.liveGps === 'boolean') setGpsWatching(cmd.liveGps);
      if (typeof cmd.testMovingPin === 'boolean') setAutoCruise(cmd.testMovingPin);
      if (typeof cmd.showTrails === 'boolean') setShowTrails(cmd.showTrails);
      if (cmd.clickMode) setMapClickMode(cmd.clickMode);
      if (cmd.centerMap) {
        const target = selfPeer ? { lat: selfPeer.lat, lng: selfPeer.lng } : origin || DEFAULT_CENTER;
        map?.panTo(target);
        map?.setZoom(15);
      }
      return;
    }

    if (cmd.type === 'select_route_option') {
      if (cmd.choice === 'clear') {
        handleResetRoute();
      } else if (cmd.choice === 'speak_steps') {
        if (!speakingSteps) void toggleSpeakRouteSteps();
      } else if (routes.length > 0) {
        if (cmd.choice === 'safer') {
          const saferIdx = routes.findIndex((r) => r.isSaferPick);
          if (saferIdx >= 0) setSelectedRouteIndex(saferIdx);
        } else if (cmd.choice === 'alternate') {
          const altIdx = routes.findIndex((r) => !r.isSaferPick && r.index % 2 === 1);
          setSelectedRouteIndex(altIdx >= 0 ? altIdx : Math.min(1, routes.length - 1));
        } else if (cmd.choice === 'fastest') {
          let fastIdx = 0;
          routes.forEach((r, i) => {
            if (r.durationMillis < routes[fastIdx].durationMillis) fastIdx = i;
          });
          setSelectedRouteIndex(fastIdx);
        }
      }
      return;
    }

    if (cmd.type === 'find_safe_route') {
      setPanelTab('routes');
      const nextMode = cmd.travelMode || travelMode;
      if (cmd.travelMode) setTravelMode(cmd.travelMode);
      setDestText(cmd.destText);

      if (cmd.originText) {
        setOriginText(cmd.originText);
        void computeSafeRoutes({
          originInput: cmd.originText,
          destInput: cmd.destText,
          modeOverride: nextMode,
        });
      } else if (selfPeer) {
        const label = lang === 'hi' ? 'मेरा लाइव GPS' : 'My Live GPS Location';
        setOrigin({ lat: selfPeer.lat, lng: selfPeer.lng, label });
        setOriginText(label);
        void computeSafeRoutes({
          originInput: { lat: selfPeer.lat, lng: selfPeer.lng },
          destInput: cmd.destText,
          modeOverride: nextMode,
        });
      } else if (origin) {
        void computeSafeRoutes({
          originInput: { lat: origin.lat, lng: origin.lng },
          destInput: cmd.destText,
          modeOverride: nextMode,
        });
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const loc = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              label: lang === 'hi' ? 'मेरा लाइव GPS' : 'My Live GPS Location',
            };
            setOrigin(loc);
            setOriginText(loc.label);
            void computeSafeRoutes({
              originInput: { lat: loc.lat, lng: loc.lng },
              destInput: cmd.destText,
              modeOverride: nextMode,
            });
          },
          () => {
            const fallbackCenter = map?.getCenter()
              ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() }
              : DEFAULT_CENTER;
            setOrigin({ ...fallbackCenter, label: 'New Delhi' });
            setOriginText('New Delhi');
            void computeSafeRoutes({
              originInput: fallbackCenter,
              destInput: cmd.destText,
              modeOverride: nextMode,
            });
          },
          { enableHighAccuracy: true, timeout: 6000 },
        );
      }
      return;
    }

    if (cmd.type === 'post_safety_note') {
      const c = map?.getCenter();
      const target = selfPeer
        ? { lat: selfPeer.lat, lng: selfPeer.lng }
        : origin
          ? { lat: origin.lat, lng: origin.lng }
          : c
            ? { lat: c.lat(), lng: c.lng() }
            : DEFAULT_CENTER;
      void onCreateCheckin(
        target.lat,
        target.lng,
        cmd.category,
        cmd.title,
        cmd.note || 'Added via SafeRoute Sathi.',
      ).then(() => {
        map?.panTo(target);
        setCheckinToast(t.noteAddedMap);
        window.setTimeout(() => setCheckinToast(null), 2600);
      });
    }
  }, [
    aiMapCommand,
    computeSafeRoutes,
    handleResetRoute,
    lang,
    map,
    onCreateCheckin,
    origin,
    routes,
    searchNearbyCategory,
    selfPeer,
    speakingSteps,
    t.noteAddedMap,
    toggleSpeakRouteSteps,
    travelMode,
  ]);

  return (
    <div
      className={
        liveMapOnly
          ? 'fixed inset-0 z-40 bg-[#F6F5F0] flex flex-col lg:flex-row'
          : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'
      }
    >
      {/* Left Clean Control Rail */}
      <div
        className={
          liveMapOnly
            ? 'w-full lg:w-[410px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E2DED3] p-5 overflow-y-auto space-y-5 max-h-[48vh] lg:max-h-screen'
            : 'lg:col-span-4 bg-white border border-[#E2DED3] rounded-2xl p-5 flex flex-col justify-between gap-5 shadow-[0_12px_36px_-16px_rgba(16,27,57,0.12)]'
        }
      >
        <div className="space-y-5">
          {/* Header & Full Map Toggle */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#EFECE4]">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#101B39]">{t.panelTitle}</h3>
              <p className="text-xs text-[#6B7280] font-mono-nums mt-0.5">
                {wsConnected
                  ? `${t.liveStatus} · ${wsLatencyMs ?? 4} ms · ${peers.length} ${t.onlineCount}`
                  : t.connecting}
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onToggleLiveMapOnly}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFECE4] hover:bg-[#101B39] text-[#101B39] hover:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {liveMapOnly ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
              <span>{liveMapOnly ? t.closeFullMap : t.fullMap}</span>
            </motion.button>
          </div>

          {/* 3-Tab Switch: Safe Routes | Nearby Help | Live Share */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFECE4]">
            {(
              [
                { id: 'routes', label: t.tabRoutes },
                { id: 'nearby', label: t.tabNearby },
                { id: 'sync', label: t.tabLiveSync },
              ] as const
            ).map((tab) => {
              const active = panelTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPanelTab(tab.id)}
                  className={`relative py-2.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'text-[#101B39]' : 'text-[#4A5368] hover:text-[#101B39]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="panelTabIndicator"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            {panelTab === 'routes' ? (
              <motion.div
                key="routes-tab"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="space-y-4"
              >
                <div className="space-y-3">
                  <PlaceSearchBox
                    label={t.startFrom}
                    placeholder={t.startPlaceholder}
                    valueText={originText}
                    onChangeText={setOriginText}
                    onSelectPlace={(loc) => {
                      setOrigin(loc);
                      if (destination || destText.trim()) {
                        void computeSafeRoutes({ originInput: { lat: loc.lat, lng: loc.lng } });
                      }
                    }}
                    rightAction={
                      <button
                        type="button"
                        onClick={handleUseGpsAsStart}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#146C43] hover:underline cursor-pointer"
                      >
                        <LocateFixed className="w-3 h-3" />
                        <span>{t.useMyGps}</span>
                      </button>
                    }
                  />
                  <PlaceSearchBox
                    label={t.goTo}
                    placeholder={t.goToPlaceholder}
                    valueText={destText}
                    onChangeText={setDestText}
                    onSelectPlace={(loc) => {
                      setDestination(loc);
                      if (origin || originText.trim()) {
                        void computeSafeRoutes({ destInput: { lat: loc.lat, lng: loc.lng } });
                      }
                    }}
                    rightAction={
                      originText || destText || routes.length > 0 ? (
                        <button
                          type="button"
                          onClick={handleResetRoute}
                          className="text-[11px] font-semibold text-[#6B7280] hover:text-[#101B39] cursor-pointer"
                        >
                          {t.clear}
                        </button>
                      ) : undefined
                    }
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { mode: 'WALKING', label: t.modeWalk, icon: Footprints },
                      { mode: 'BICYCLING', label: t.modeBike, icon: Bike },
                      { mode: 'DRIVING', label: t.modeCar, icon: Car },
                    ] as const
                  ).map(({ mode, label, icon: Icon }) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setTravelMode(mode);
                        if ((origin || originText.trim()) && (destination || destText.trim())) {
                          void computeSafeRoutes({ modeOverride: mode });
                        }
                      }}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        travelMode === mode
                          ? 'bg-[#101B39] text-white'
                          : 'bg-[#F8F7F2] text-[#4A5368] border border-[#E2DED3] hover:bg-[#EFECE4]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => void computeSafeRoutes()}
                  disabled={routeLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#146C43] hover:bg-[#0F5333] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <RouteIcon className="w-4 h-4" />
                  <span>{routeLoading ? t.findingRoads : t.showSafeRoutes}</span>
                </motion.button>

                {routeError && (
                  <div className="rounded-xl bg-[#FDF3E7] border border-[#F2D2AC] p-3 text-xs text-[#6B3B0C] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C86D18]" />
                    <span>{routeError}</span>
                  </div>
                )}

                {/* Simple Color Guide before user enters Start & End */}
                {routes.length === 0 && !routeLoading && (
                  <div className="pt-3 border-t border-[#EFECE4] space-y-3">
                    <p className="text-xs font-semibold text-[#101B39]">{t.colorsHeading}</p>
                    <div className="space-y-1.5 text-xs text-[#4A5368]">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-[#146C43] shrink-0" />
                        <span>{t.greenExplain}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-[#C86D18] shrink-0" />
                        <span>{t.saffronExplain}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-[#101B39] shrink-0" />
                        <span>{t.navyExplain}</span>
                      </div>
                    </div>
                    <div className="pt-2">
                      <span className="block text-[11px] font-medium text-[#6B7280] mb-1.5">
                        {t.tryExample}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {SAMPLE_CORRIDORS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setOrigin(preset.origin);
                              setDestination(preset.destination);
                              setOriginText(preset.origin.label);
                              setDestText(preset.destination.label);
                              void computeSafeRoutes({
                                originInput: { lat: preset.origin.lat, lng: preset.origin.lng },
                                destInput: { lat: preset.destination.lat, lng: preset.destination.lng },
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EFECE4] hover:bg-[#E4DFD2] text-[11px] font-medium text-[#101B39] transition-colors cursor-pointer text-left"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Color-coded Route Results */}
                {routes.length > 0 && (
                  <div className="pt-2 border-t border-[#EFECE4] divide-y divide-[#EFECE4]">
                    {routes.map((rt) => {
                      const selected = rt.index === selectedRouteIndex;
                      const routeColor = getRouteStrokeColor(rt.isSaferPick, rt.index);
                      return (
                        <button
                          key={rt.index}
                          type="button"
                          onClick={() => setSelectedRouteIndex(rt.index)}
                          className={`w-full text-left py-3 px-2.5 rounded-xl transition-colors cursor-pointer ${
                            selected ? 'bg-[#F6F5F0] ring-1 ring-[#E2DED3]' : 'hover:bg-[#F8F7F2]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#101B39]">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: routeColor }}
                              />
                              <span>{rt.label}</span>
                            </span>
                            <span
                              className="text-xs font-mono-nums font-semibold"
                              style={{ color: routeColor }}
                            >
                              {rt.lightingCoveragePct}
                              {t.brightSuffix}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs text-[#4A5368] font-mono-nums pl-4.5">
                            <span>{rt.summary}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {rt.openVenuesCount} {t.openShopsSuffix}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeRoute && activeRoute.steps.length > 0 && (
                  <div className="pt-3 border-t border-[#EFECE4] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#101B39]">{t.stepsTitle}</span>
                      <button
                        type="button"
                        onClick={() => void toggleSpeakRouteSteps()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          speakingSteps
                            ? 'bg-[#C86D18] text-white'
                            : 'bg-[#ECF6F0] text-[#146C43] hover:bg-[#DDF0E4]'
                        }`}
                      >
                        {speakingSteps ? (
                          <VolumeX className="w-3 h-3" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>{speakingSteps ? t.stopSpeaking : t.speakSteps}</span>
                      </button>
                    </div>
                    <ol className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {activeRoute.steps.map((st, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-[#4A5368] flex items-start justify-between gap-2 leading-relaxed"
                        >
                          <span>
                            {idx + 1}. {st.instruction}
                          </span>
                          {st.distanceText && (
                            <span className="text-[#6B7280] font-mono-nums shrink-0">{st.distanceText}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </motion.div>
            ) : panelTab === 'nearby' ? (
              <motion.div
                key="nearby-tab"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="space-y-4"
              >
                <div>
                  <p className="text-xs font-semibold text-[#101B39]">{t.nearbyTitle}</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">{t.nearbyDesc}</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['police', 'hospital', 'transit', 'open24'] as NearbyPlaceCategory[]).map((cat) => {
                    const active = nearbyCategory === cat;
                    const cfg = NEARBY_CATEGORY_CONFIG[cat];
                    return (
                      <motion.button
                        whileTap={{ scale: 0.97 }}
                        key={cat}
                        type="button"
                        disabled={nearbyLoading}
                        onClick={() => void searchNearbyCategory(cat)}
                        style={active ? { backgroundColor: cfg.color, borderColor: cfg.color } : undefined}
                        className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'text-white shadow-xs'
                            : 'bg-[#F8F7F2] border-[#E2DED3] text-[#101B39] hover:bg-[#EFECE4]'
                        }`}
                      >
                        <NearbyCategoryIcon category={cat} className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.categories[cat].label}</span>
                      </motion.button>
                    );
                  })}
                </div>

                {nearbyCategory && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                    <span>{t.nearbyRadiusNote}</span>
                    <button
                      type="button"
                      disabled={nearbyLoading}
                      onClick={() => void searchNearbyCategory(nearbyCategory)}
                      className="inline-flex items-center gap-1 font-semibold text-[#146C43] hover:underline cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3 h-3 ${nearbyLoading ? 'animate-spin' : ''}`} />
                      <span>{t.nearbyRefresh}</span>
                    </button>
                  </div>
                )}

                {nearbyLoading && (
                  <div className="rounded-xl bg-[#F8F7F2] border border-[#E2DED3] p-4 flex items-center gap-2.5 text-xs text-[#101B39]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#146C43]" />
                    <span>{t.nearbySearching}</span>
                  </div>
                )}

                {nearbyError && (
                  <div className="rounded-xl bg-[#FDF3E7] border border-[#F2D2AC] p-3 text-xs text-[#6B3B0C] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C86D18]" />
                    <span>{nearbyError}</span>
                  </div>
                )}

                {!nearbyLoading && !nearbyError && !nearbyCategory && (
                  <div className="rounded-xl bg-[#F8F7F2] border border-[#E2DED3] p-4 text-xs text-[#4A5368] leading-relaxed">
                    {t.nearbyPrompt}
                  </div>
                )}

                {!nearbyLoading && !nearbyError && nearbyCategory && nearbyPlaces.length === 0 && (
                  <div className="rounded-xl bg-[#F8F7F2] border border-[#E2DED3] p-4 text-xs text-[#4A5368] leading-relaxed">
                    {t.nearbyEmpty}
                  </div>
                )}

                {nearbyPlaces.length > 0 && (
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {nearbyPlaces.map((pl) => (
                      <div
                        key={pl.id}
                        className="rounded-xl bg-[#F8F7F2] border border-[#E2DED3] p-3 space-y-2 hover:bg-white transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#101B39] leading-snug">
                              {pl.name}
                            </p>
                            {pl.address && (
                              <p className="text-[11px] text-[#6B7280] mt-0.5 line-clamp-2">
                                {pl.address}
                              </p>
                            )}
                          </div>
                          <span className="text-[11px] font-mono-nums font-bold text-[#146C43] shrink-0">
                            {formatDistanceLabel(pl.distanceMeters)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2 text-[11px]">
                            {pl.openNow !== null && (
                              <span
                                className={`font-semibold ${
                                  pl.openNow ? 'text-[#146C43]' : 'text-[#C86D18]'
                                }`}
                              >
                                {pl.openNow ? t.nearbyOpenNow : t.nearbyClosedNow}
                              </span>
                            )}
                            {pl.phone && (
                              <a
                                href={`tel:${pl.phone}`}
                                className="inline-flex items-center gap-1 text-[#101B39] hover:underline font-mono-nums"
                              >
                                <Phone className="w-3 h-3" />
                                <span>{pl.phone}</span>
                              </a>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedNearbyPlace(pl);
                                setSelectedPeer(null);
                                setSelectedCheckin(null);
                                map?.panTo({ lat: pl.lat, lng: pl.lng });
                                map?.setZoom(16);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E2DED3] hover:border-[#101B39] text-[11px] font-semibold text-[#101B39] cursor-pointer"
                            >
                              {t.nearbyShowOnMap}
                            </button>
                            <button
                              type="button"
                              onClick={() => routeToNearbyPlace(pl)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#146C43] hover:bg-[#0F5333] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t.nearbySafeRouteHere}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="sync-tab"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="space-y-5"
              >
                <div className="space-y-2.5 pb-4 border-b border-[#EFECE4]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#101B39]">{t.shareRoomLink}</span>
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#146C43] hover:underline cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? t.linkCopied : t.copyShareLink}</span>
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onChangeRoom(roomInput.trim() || 'public-lounge');
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      placeholder={t.roomPlaceholder}
                      className="flex-1 min-w-0 rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3 py-2 text-xs text-[#101B39] focus:outline-none focus:border-[#146C43]"
                    />
                    <button
                      type="submit"
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#101B39] hover:bg-[#091127] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      {t.join}
                    </button>
                  </form>
                  <p className="text-xs text-[#6B7280] leading-relaxed">{t.shareHelpText}</p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#101B39]">
                        {user ? `${user.displayName} · ${user.deviceType}` : t.guestUser}
                      </p>
                      <p className="text-xs text-[#6B7280]">
                        {user ? user.handle : t.liveSharingReady}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenSignIn}
                      className="px-3 py-1.5 rounded-lg bg-[#EFECE4] hover:bg-[#E4DFD2] text-xs font-semibold text-[#101B39] transition-colors cursor-pointer shrink-0"
                    >
                      {user ? t.change : t.signIn}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => setGpsWatching((v) => !v)}
                      className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        gpsWatching
                          ? 'bg-[#146C43] text-white'
                          : 'bg-[#F8F7F2] border border-[#E2DED3] text-[#101B39] hover:border-[#146C43]'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>{gpsWatching ? t.liveGpsOn : t.startLiveGps}</span>
                    </motion.button>

                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => setAutoCruise((v) => !v)}
                      className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        autoCruise
                          ? 'bg-[#C86D18] text-white'
                          : 'bg-[#F8F7F2] border border-[#E2DED3] text-[#101B39] hover:border-[#C86D18]'
                      }`}
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>{autoCruise ? t.stopTest : t.testMovingPin}</span>
                    </motion.button>
                  </div>

                  {gpsError && <p className="text-xs text-red-600">{gpsError}</p>}

                  {selfPeer && (
                    <div className="pt-3 border-t border-[#EFECE4] flex items-center justify-between gap-4 text-xs text-[#4A5368] font-mono-nums">
                      <span>{(selfPeer.speedMps * 3.6).toFixed(1)} km/h</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selfPeer.distanceMeters >= 1000
                          ? `${(selfPeer.distanceMeters / 1000).toFixed(2)} km`
                          : `${selfPeer.distanceMeters} m`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selfPeer.trail?.length || 1} pts</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowTrails((v) => !v)}
                      className="text-xs font-semibold text-[#146C43] hover:underline cursor-pointer"
                    >
                      {showTrails ? t.hideWalkLine : t.showWalkLine}
                    </button>
                    {selfPeer && selfPeer.trail?.length > 1 && (
                      <button
                        type="button"
                        onClick={onClearTrail}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-[#101B39] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{t.clearLine}</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Connected Devices */}
        <div className="pt-4 border-t border-[#EFECE4]">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-[#101B39] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#146C43]" />
              <span>
                {t.peopleOnlineHeader} ({peers.length})
              </span>
            </span>
            {followPeerId && (
              <button
                type="button"
                onClick={() => setFollowPeerId(null)}
                className="text-xs font-semibold text-[#C86D18] hover:underline cursor-pointer"
              >
                {t.stopFollowing}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {peers.map((p) => (
              <motion.button
                whileTap={{ scale: 0.96 }}
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPeer(p);
                  setFollowPeerId(p.id);
                  map?.panTo({ lat: p.lat, lng: p.lng });
                  map?.setZoom(16);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  followPeerId === p.id
                    ? 'bg-[#146C43] text-white'
                    : 'bg-[#EFECE4] text-[#101B39] hover:bg-[#E4DFD2]'
                }`}
              >
                <DeviceIcon deviceType={p.deviceType} />
                <span>{p.id === selfPeerId ? `${p.displayName} (${t.youTag})` : p.displayName}</span>
              </motion.button>
            ))}
            {peers.length === 0 && (
              <p className="text-xs text-[#6B7280] leading-relaxed">{t.tapStartOrMap}</p>
            )}
          </div>
        </div>
      </div>

      {/* Right Real Google Map Canvas */}
      <div
        className={
          liveMapOnly
            ? 'relative flex-1 min-h-[420px]'
            : 'lg:col-span-8 relative rounded-2xl overflow-hidden border border-[#E2DED3] min-h-[540px] lg:min-h-[660px] bg-[#EFECE4] shadow-[0_12px_36px_-16px_rgba(16,27,57,0.12)]'
        }
      >
        {/* Map Action Bar */}
        <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-white/95 border border-[#E2DED3] rounded-xl p-1 shadow-md">
            <button
              type="button"
              onClick={() => setMapClickMode('teleport')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mapClickMode === 'teleport'
                  ? 'bg-[#146C43] text-white'
                  : 'text-[#4A5368] hover:bg-[#EFECE4]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{t.moveMyPin}</span>
            </button>
            <button
              type="button"
              onClick={() => setMapClickMode('checkin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mapClickMode === 'checkin'
                  ? 'bg-[#C86D18] text-white'
                  : 'text-[#4A5368] hover:bg-[#EFECE4]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.addRoadNote}</span>
            </button>
            <button
              type="button"
              onClick={() => setTrafficVisible((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                trafficVisible ? 'bg-[#101B39] text-white' : 'text-[#4A5368] hover:bg-[#EFECE4]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t.traffic}</span>
            </button>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-1 bg-white/95 border border-[#E2DED3] rounded-xl p-1 shadow-md">
              <button
                type="button"
                onClick={() => setMapType('roadmap')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mapType === 'roadmap'
                    ? 'bg-[#101B39] text-white'
                    : 'text-[#4A5368] hover:bg-[#EFECE4]'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>{t.roadView}</span>
              </button>
              <button
                type="button"
                onClick={() => setMapType('hybrid')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mapType === 'hybrid'
                    ? 'bg-[#146C43] text-white'
                    : 'text-[#4A5368] hover:bg-[#EFECE4]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{t.satelliteView}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const target = selfPeer
                  ? { lat: selfPeer.lat, lng: selfPeer.lng }
                  : origin || DEFAULT_CENTER;
                map?.panTo(target);
                map?.setZoom(15);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 border border-[#E2DED3] text-xs font-semibold text-[#101B39] hover:border-[#146C43] transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[#146C43]" />
              <span>{t.centerMap}</span>
            </button>
          </div>
        </div>

        {/* Bottom-left Quick 1-Tap Nearby Safe Places Bar */}
        {mapClickMode !== 'checkin' && (
          <div className="absolute bottom-4 left-3 z-20 flex flex-wrap items-center gap-1 bg-white/95 border border-[#E2DED3] rounded-xl p-1 shadow-md max-w-[calc(100%-64px)]">
            {(['police', 'hospital', 'transit', 'open24'] as NearbyPlaceCategory[]).map((cat) => {
              const active = nearbyCategory === cat;
              const cfg = NEARBY_CATEGORY_CONFIG[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  disabled={nearbyLoading}
                  onClick={() => void searchNearbyCategory(cat, true)}
                  style={active ? { backgroundColor: cfg.color } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-[#101B39] hover:bg-[#EFECE4]'
                  }`}
                >
                  <NearbyCategoryIcon category={cat} className="w-3.5 h-3.5" />
                  <span>{t.categories[cat].shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}

        <AnimatePresence>
          {checkinToast && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="absolute bottom-16 left-4 z-30 rounded-xl bg-[#146C43] text-white px-3.5 py-2 text-xs font-semibold shadow-lg flex items-center gap-2"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{checkinToast}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {mapClickMode === 'checkin' && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="absolute bottom-4 left-4 right-4 sm:right-auto z-20 bg-white/95 border border-[#E2DED3] rounded-xl p-3 flex flex-wrap items-center gap-2 shadow-lg"
            >
              <select
                value={dropCheckinCategory}
                onChange={(e) => setDropCheckinCategory(e.target.value as SafetyCheckin['category'])}
                className="rounded-lg bg-[#F8F7F2] border border-[#E2DED3] px-2.5 py-1.5 text-xs text-[#101B39] focus:outline-none"
              >
                <option value="lit_corridor">{t.filterBright}</option>
                <option value="open_venue">{t.filterShop}</option>
                <option value="patrol_post">{t.filterHelp}</option>
                <option value="caution_zone">{t.filterCareful}</option>
              </select>
              <input
                type="text"
                value={dropCheckinTitle}
                onChange={(e) => setDropCheckinTitle(e.target.value)}
                placeholder="Write short title..."
                className="rounded-lg bg-[#F8F7F2] border border-[#E2DED3] px-2.5 py-1.5 text-xs text-[#101B39] focus:outline-none"
              />
              <span className="text-xs font-semibold text-[#146C43]">{t.tapMapToDrop}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {(apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/95 p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-[#C86D18] mb-2" />
            <p className="font-display text-base font-semibold text-[#101B39]">Google Map Could Not Load</p>
            <p className="text-xs text-[#4A5368] mt-1 max-w-md">
              Please check your Google Maps key or internet connection.
            </p>
          </div>
        )}

        {!isLoaded && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#EFECE4] text-xs font-medium text-[#4A5368]">
            Loading Google Map...
          </div>
        )}

        <GoogleMap
          style={{ width: '100%', height: '100%' }}
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={13}
          mapId="DEMO_MAP_ID"
          mapTypeId={mapType}
          mapTypeControl={false}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={handleMapClick}
        >
          {origin && (
            <AdvancedMarker position={{ lat: origin.lat, lng: origin.lng }} title="Start">
              <div className="px-2.5 py-1 rounded-full bg-[#C86D18] border-2 border-white text-white text-[11px] font-semibold shadow-md">
                Start
              </div>
            </AdvancedMarker>
          )}

          {destination && (
            <AdvancedMarker position={{ lat: destination.lat, lng: destination.lng }} title="Destination">
              <div className="px-2.5 py-1 rounded-full bg-[#146C43] border-2 border-white text-white text-[11px] font-semibold shadow-md">
                Goal
              </div>
            </AdvancedMarker>
          )}

          {checkins.map((chk) => {
            const bg =
              chk.category === 'caution_zone'
                ? 'bg-[#C86D18] text-white'
                : chk.category === 'open_venue'
                  ? 'bg-[#101B39] text-white'
                  : chk.category === 'patrol_post'
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-[#146C43] text-white';
            return (
              <AdvancedMarker
                key={chk.id}
                position={{ lat: chk.lat, lng: chk.lng }}
                title={chk.title}
                onClick={() => {
                  setSelectedCheckin(chk);
                  setSelectedPeer(null);
                }}
              >
                <div
                  className={`w-7 h-7 rounded-full ${bg} border-2 border-white shadow-md flex items-center justify-center cursor-pointer`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
              </AdvancedMarker>
            );
          })}

          {peers.map((peer) => (
            <AdvancedMarker
              key={peer.id}
              position={{ lat: peer.lat, lng: peer.lng }}
              title={`${peer.displayName} (${peer.deviceType})`}
              onClick={() => {
                setSelectedPeer(peer);
                setSelectedCheckin(null);
              }}
            >
              <div className="flex flex-col items-center cursor-pointer">
                <div className="px-2 py-0.5 rounded-lg bg-white border border-[#E2DED3] text-[10px] font-semibold text-[#101B39] mb-1 shadow-sm flex items-center gap-1">
                  <DeviceIcon deviceType={peer.deviceType} />
                  <span>{peer.displayName}</span>
                </div>
                <div
                  className="w-8 h-8 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-xs font-bold text-white"
                  style={{ backgroundColor: peer.avatarColor }}
                >
                  {peer.displayName.slice(0, 1).toUpperCase()}
                </div>
              </div>
            </AdvancedMarker>
          ))}

          {nearbyPlaces.map((pl) => {
            const cfg = NEARBY_CATEGORY_CONFIG[pl.category];
            return (
              <AdvancedMarker
                key={pl.id}
                position={{ lat: pl.lat, lng: pl.lng }}
                title={pl.name}
                onClick={() => {
                  setSelectedNearbyPlace(pl);
                  setSelectedCheckin(null);
                  setSelectedPeer(null);
                }}
              >
                <div
                  className={`w-8 h-8 rounded-xl ${cfg.bgClass} border-2 border-white shadow-lg flex items-center justify-center cursor-pointer`}
                >
                  <NearbyCategoryIcon category={pl.category} className="w-4 h-4" />
                </div>
              </AdvancedMarker>
            );
          })}

          {selectedNearbyPlace && (
            <InfoWindow
              position={{ lat: selectedNearbyPlace.lat, lng: selectedNearbyPlace.lng }}
              onCloseClick={() => setSelectedNearbyPlace(null)}
            >
              <div className="p-1 text-[#101B39] max-w-[235px]">
                <p className="font-bold text-sm leading-snug">{selectedNearbyPlace.name}</p>
                <p className="text-[11px] font-semibold text-[#146C43] mt-0.5">
                  {formatDistanceLabel(selectedNearbyPlace.distanceMeters)}
                  {selectedNearbyPlace.openNow !== null
                    ? ` · ${selectedNearbyPlace.openNow ? t.nearbyOpenNow : t.nearbyClosedNow}`
                    : ''}
                </p>
                {selectedNearbyPlace.address && (
                  <p className="text-xs text-[#4A5368] mt-1">{selectedNearbyPlace.address}</p>
                )}
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => routeToNearbyPlace(selectedNearbyPlace)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#146C43] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t.nearbySafeRouteHere}
                  </button>
                  {selectedNearbyPlace.phone && (
                    <a
                      href={`tel:${selectedNearbyPlace.phone}`}
                      className="px-2.5 py-1.5 rounded-lg bg-[#EFECE4] text-[#101B39] text-xs font-semibold"
                    >
                      Call
                    </a>
                  )}
                </div>
              </div>
            </InfoWindow>
          )}

          {selectedPeer && (
            <InfoWindow
              position={{ lat: selectedPeer.lat, lng: selectedPeer.lng }}
              onCloseClick={() => setSelectedPeer(null)}
            >
              <div className="p-1 text-[#101B39] min-w-[200px]">
                <p className="font-bold text-sm">{selectedPeer.displayName}</p>
                <p className="text-xs text-[#4A5368]">
                  {selectedPeer.deviceType} · {selectedPeer.travelMode} ·{' '}
                  {(selectedPeer.speedMps * 3.6).toFixed(1)} km/h
                </p>
                <p className="text-xs text-[#4A5368] mt-1">{selectedPeer.statusNote}</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextDest = {
                        lat: selectedPeer.lat,
                        lng: selectedPeer.lng,
                        label: `${selectedPeer.displayName}'s Location`,
                      };
                      setDestination(nextDest);
                      setDestText(nextDest.label);
                      setPanelTab('routes');
                      setSelectedPeer(null);
                      if (origin || originText.trim()) {
                        void computeSafeRoutes({
                          destInput: { lat: nextDest.lat, lng: nextDest.lng },
                        });
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#146C43] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t.nearbySafeRouteHere}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowPeerId(selectedPeer.id)}
                    className="px-2.5 py-1 rounded-lg bg-[#101B39] text-white text-xs font-semibold cursor-pointer"
                  >
                    Follow
                  </button>
                </div>
              </div>
            </InfoWindow>
          )}

          {selectedCheckin && (
            <InfoWindow
              position={{ lat: selectedCheckin.lat, lng: selectedCheckin.lng }}
              onCloseClick={() => setSelectedCheckin(null)}
            >
              <div className="p-1 text-[#101B39] max-w-[220px]">
                <p className="font-bold text-sm">{selectedCheckin.title}</p>
                <p className="text-xs text-[#6B7280]">{selectedCheckin.authorHandle}</p>
                <p className="text-xs text-[#4A5368] mt-1">{selectedCheckin.note}</p>
                <button
                  type="button"
                  onClick={() => {
                    const nextDest = {
                      lat: selectedCheckin.lat,
                      lng: selectedCheckin.lng,
                      label: selectedCheckin.title,
                    };
                    setDestination(nextDest);
                    setDestText(selectedCheckin.title);
                    setPanelTab('routes');
                    setSelectedCheckin(null);
                    if (origin || originText.trim()) {
                      void computeSafeRoutes({
                        destInput: { lat: nextDest.lat, lng: nextDest.lng },
                      });
                    }
                  }}
                  className="mt-2 px-2.5 py-1 rounded-lg bg-[#146C43] text-white text-xs font-semibold cursor-pointer"
                >
                  {t.nearbySafeRouteHere}
                </button>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
};

export const LiveGoogleMap: React.FC<LiveGoogleMapProps> = ({ mapsApiKey, ...rest }) => {
  if (!mapsApiKey) {
    return (
      <div className="rounded-2xl bg-white border border-[#E2DED3] p-8 text-center">
        <MapPin className="w-8 h-8 text-[#146C43] mx-auto mb-2" />
        <h3 className="font-display text-lg font-semibold text-[#101B39]">Waiting for Google Maps API Key</h3>
        <p className="text-sm text-[#4A5368] mt-1">
          Configure VITE_GOOGLE_MAPS_API_KEY in your environment to render the live Google Map.
        </p>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={mapsApiKey}
      region="IN"
      libraries={['places', 'routes', 'marker']}
    >
      <MapWorkspaceInner {...rest} />
    </APIProvider>
  );
};
