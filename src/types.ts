export type AppLang = 'en' | 'hi';
export type OtpChannel = 'whatsapp' | 'sms';

export interface UserSession {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  avatarColor: string;
  statusNote: string;
  deviceType: 'Phone' | 'Tablet' | 'Laptop';
  authProvider?: 'google' | 'phone' | 'whatsapp' | 'guest';
  verified?: boolean;
  signedInAt: number;
}

export interface TrailPoint {
  lat: number;
  lng: number;
  ts: number;
}

export interface LivePeer {
  id: string;
  displayName: string;
  handle: string;
  avatarColor: string;
  deviceType: 'Phone' | 'Tablet' | 'Laptop';
  lat: number;
  lng: number;
  heading: number;
  speedMps: number;
  distanceMeters: number;
  statusNote: string;
  travelMode: 'WALKING' | 'DRIVING' | 'BICYCLING';
  safeShieldOn: boolean;
  trail: TrailPoint[];
  updatedAt: number;
}

export interface SafetyCheckin {
  id: string;
  authorName: string;
  authorHandle: string;
  lat: number;
  lng: number;
  category: 'lit_corridor' | 'open_venue' | 'patrol_post' | 'caution_zone';
  title: string;
  note: string;
  createdAt: number;
}

export interface ComputedRouteOption {
  index: number;
  label: string;
  isSaferPick: boolean;
  distanceMeters: number;
  durationMillis: number;
  safetyScore: number;
  lightingCoveragePct: number;
  openVenuesCount: number;
  crosswalkScore: string;
  summary: string;
  steps: { instruction: string; distanceText: string }[];
}

export type NearbyPlaceCategory = 'police' | 'hospital' | 'transit' | 'open24';

export interface NearbySafePlace {
  id: string;
  category: NearbyPlaceCategory;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  openNow: boolean | null;
  phone?: string;
}

export interface ActiveRouteSummary {
  originLabel: string;
  destLabel: string;
  travelMode: 'WALKING' | 'BICYCLING' | 'DRIVING';
  routeLabel: string;
  summary: string;
  lightingCoveragePct: number;
  steps: { instruction: string; distanceText: string }[];
}

export type SiteAction =
  | {
      type: 'find_safe_route';
      originText?: string;
      destText: string;
      travelMode?: 'WALKING' | 'BICYCLING' | 'DRIVING';
      useMyGps?: boolean;
    }
  | {
      type: 'select_route_option';
      choice: 'safer' | 'alternate' | 'fastest' | 'clear' | 'speak_steps';
    }
  | {
      type: 'find_nearby_safe_places';
      category: NearbyPlaceCategory;
    }
  | {
      type: 'control_map_view';
      mapType?: 'roadmap' | 'hybrid';
      traffic?: boolean;
      centerMap?: boolean;
      fullScreen?: boolean;
      liveGps?: boolean;
      testMovingPin?: boolean;
      showTrails?: boolean;
      clickMode?: 'teleport' | 'checkin';
    }
  | {
      type: 'switch_website_section_or_tab';
      tab?: 'routes' | 'nearby' | 'sync';
      section?: 'top-hero' | 'live-map' | 'how-it-works' | 'safe-info' | 'app-photos';
      safetyFilter?: 'all' | SafetyCheckin['category'];
    }
  | {
      type: 'manage_live_sharing';
      roomName?: string;
      copyLink?: boolean;
      clearTrail?: boolean;
    }
  | {
      type: 'open_account_or_language';
      language?: AppLang;
      openSignIn?: boolean;
      otpChannel?: OtpChannel;
      signOut?: boolean;
    }
  | {
      type: 'post_safety_note';
      title: string;
      category: SafetyCheckin['category'];
      note?: string;
    };

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actionsTaken?: string[];
  createdAt: number;
}

export interface AppPhoto {
  id: string;
  title: string;
  caption: string;
  src: string;
  featureTarget: 'livemap' | 'routes' | 'safety';
  ctaLabel: string;
}
