import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  Laptop,
  LogOut,
  MapPin,
  Mic,
  Radio,
  Smartphone,
  Tablet,
  UserCheck,
} from 'lucide-react';
import { LiveGoogleMap } from './components/LiveGoogleMap';
import { AppShowcaseGallery } from './components/AppShowcaseGallery';
import { SignInModal } from './components/SignInModal';
import { VoiceCompanionDrawer } from './components/VoiceCompanionDrawer';
import { COPY } from './i18n/translations';
import heroBannerImg from './assets/images/saferoute_app_hero_1795839763245.jpg';
import type {
  ActiveRouteSummary,
  AppLang,
  LivePeer,
  OtpChannel,
  SafetyCheckin,
  SiteAction,
  UserSession,
} from './types';

function detectDeviceType(): 'Phone' | 'Tablet' | 'Laptop' {
  if (typeof window === 'undefined') return 'Laptop';
  const ua = navigator.userAgent || '';
  const width = window.innerWidth;
  if (/iPad|Tablet/i.test(ua) || (width >= 640 && width <= 1024 && 'ontouchstart' in window)) {
    return 'Tablet';
  }
  if (/Mobi|Android|iPhone/i.test(ua) || width < 640) {
    return 'Phone';
  }
  return 'Laptop';
}

function getInitialRoomId(): string {
  if (typeof window === 'undefined') return 'public-lounge';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') || 'public-lounge';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'public-lounge';
}

export default function App() {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [deviceType] = useState<'Phone' | 'Tablet' | 'Laptop'>(() => detectDeviceType());
  const [roomId, setRoomId] = useState<string>(() => getInitialRoomId());
  const [selfPeerId, setSelfPeerId] = useState<string | null>(null);

  const [user, setUser] = useState<UserSession | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [defaultOtpChannel, setDefaultOtpChannel] = useState<OtpChannel>('whatsapp');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const [peers, setPeers] = useState<LivePeer[]>([]);
  const [checkins, setCheckins] = useState<SafetyCheckin[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsLatencyMs, setWsLatencyMs] = useState<number | null>(null);

  const [lang, setLang] = useState<AppLang>('en');
  const t = COPY[lang];

  const [liveMapOnly, setLiveMapOnly] = useState(false);
  const [safetyFilter, setSafetyFilter] = useState<'all' | SafetyCheckin['category']>('all');
  const [selectedCheckinFromPage, setSelectedCheckinFromPage] = useState<SafetyCheckin | null>(null);
  const [panelTabRequest, setPanelTabRequest] = useState<{
    tab: 'sync' | 'routes' | 'nearby';
    nonce: number;
  } | null>(null);
  const [aiMapCommand, setAiMapCommand] = useState<{
    action: SiteAction;
    nonce: number;
  } | null>(null);
  const [copiedHeroInvite, setCopiedHeroInvite] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [activeRouteSummary, setActiveRouteSummary] = useState<ActiveRouteSummary | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowIntro(false), 620);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    if (!mapsApiKey) {
      fetch('/api/runtime-config')
        .then((r) => r.json())
        .then((d) => {
          if (d?.mapsApiKey) setMapsApiKey(d.mapsApiKey);
        })
        .catch(() => {});
    }

    fetch('/api/safety/checkins')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.checkins)) setCheckins(d.checkins);
      })
      .catch(() => {});

    fetch('/api/auth/me', {
      credentials: 'include',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});
  }, [mapsApiKey, authToken]);

  const handleChangeRoom = useCallback((nextRoomRaw: string) => {
    const cleaned = nextRoomRaw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'public-lounge';
    setRoomId(cleaned);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', cleaned);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
  }, []);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      room: roomId,
      device: deviceType,
    });
    if (authToken) {
      params.set('token', authToken);
    }

    let socket: WebSocket | null = null;
    let pingTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      socket = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      wsRef.current = socket;

      socket.onopen = () => {
        setWsConnected(true);
        socket?.send(JSON.stringify({ type: 'ping', clientTime: performance.now() }));
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping', clientTime: performance.now() }));
          }
        }, 2500);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'pong' && typeof msg.clientTime === 'number') {
            const rtt = Math.max(1, Math.round(performance.now() - msg.clientTime));
            setWsLatencyMs(rtt);
          } else if (msg.type === 'snapshot') {
            if (typeof msg.selfPeerId === 'string') setSelfPeerId(msg.selfPeerId);
            if (Array.isArray(msg.peers)) setPeers(msg.peers);
            if (Array.isArray(msg.checkins)) setCheckins(msg.checkins);
          } else if (msg.type === 'identity' && typeof msg.selfPeerId === 'string') {
            setSelfPeerId(msg.selfPeerId);
          } else if (msg.type === 'peer:update' && msg.peer) {
            setPeers((prev) => {
              const idx = prev.findIndex((p) => p.id === msg.peer.id);
              if (idx === -1) return [...prev, msg.peer];
              const next = [...prev];
              next[idx] = msg.peer;
              return next;
            });
          } else if (msg.type === 'peer:leave' && msg.peerId) {
            setPeers((prev) => prev.filter((p) => p.id !== msg.peerId));
          } else if (msg.type === 'checkin:new' && msg.checkin) {
            setCheckins((prev) => {
              if (prev.some((c) => c.id === msg.checkin.id)) return prev;
              return [msg.checkin, ...prev];
            });
          }
        } catch {
          // ignore malformed packet
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (!unmounted) {
          reconnectTimer = window.setTimeout(connect, 900);
        }
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [roomId, deviceType, authToken]);

  const handleSignedIn = useCallback(
    (signedUser: UserSession, token: string) => {
      setUser(signedUser);
      setAuthToken(token);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'auth', token }));
        wsRef.current.send(
          JSON.stringify({
            type: 'pos',
            lat: 28.6139,
            lng: 77.209,
            heading: 0,
            speedMps: 1.4,
            travelMode: 'WALKING',
            deviceType: signedUser.deviceType || deviceType,
            statusNote: signedUser.statusNote,
            safeShieldOn: true,
          }),
        );
      }
    },
    [deviceType],
  );

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'SafeRoute' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      await fetch('/api/auth/signout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {
      // ignore
    }
    setUser(null);
    setAuthToken(null);
  };

  const broadcastPosition = useCallback(
    (
      lat: number,
      lng: number,
      heading: number,
      speedMps: number,
      travelMode: 'WALKING' | 'DRIVING' | 'BICYCLING',
    ) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(
        JSON.stringify({
          type: 'pos',
          lat,
          lng,
          heading,
          speedMps,
          travelMode,
          deviceType: user?.deviceType || deviceType,
          statusNote: user?.statusNote || 'Sharing live location',
          safeShieldOn: true,
        }),
      );
    },
    [user, deviceType],
  );

  const handleClearTrail = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'clear_trail' }));
  }, []);

  const handleCreateCheckin = useCallback(
    async (
      lat: number,
      lng: number,
      category: SafetyCheckin['category'],
      title: string,
      note: string,
    ) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SafeRoute',
      };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      await fetch('/api/safety/checkins', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          lat,
          lng,
          category,
          title,
          note,
          authorName: user?.displayName || `${deviceType} Terminal`,
        }),
      });
    },
    [authToken, user, deviceType],
  );

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openMapTab = (tab: 'sync' | 'routes' | 'nearby') => {
    setPanelTabRequest({ tab, nonce: Date.now() });
    scrollToSection('live-map');
  };

  const copyPublicRoomLink = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedHeroInvite(true);
    window.setTimeout(() => setCopiedHeroInvite(false), 2200);
  }, [roomId]);

  const handleSiteAction = useCallback(
    (action: SiteAction) => {
      if (action.type === 'open_account_or_language') {
        if (action.language) setLang(action.language);
        if (action.otpChannel) setDefaultOtpChannel(action.otpChannel);
        if (action.openSignIn) setSignInOpen(true);
        if (action.signOut) void handleSignOut();
        return;
      }

      if (action.type === 'manage_live_sharing') {
        if (action.roomName) handleChangeRoom(action.roomName);
        if (action.copyLink) copyPublicRoomLink();
        if (action.clearTrail) handleClearTrail();
        return;
      }

      if (action.type === 'switch_website_section_or_tab') {
        if (action.safetyFilter) setSafetyFilter(action.safetyFilter);
        if (action.section) scrollToSection(action.section);
        if (action.tab) {
          setPanelTabRequest({ tab: action.tab, nonce: Date.now() });
          if (!action.section && !liveMapOnly) scrollToSection('live-map');
        }
        return;
      }

      if (action.type === 'control_map_view') {
        if (typeof action.fullScreen === 'boolean') {
          setLiveMapOnly(action.fullScreen);
        } else if (!liveMapOnly) {
          scrollToSection('live-map');
        }
        setAiMapCommand({ action, nonce: Date.now() });
        return;
      }

      if (
        action.type === 'find_safe_route' ||
        action.type === 'select_route_option' ||
        action.type === 'find_nearby_safe_places' ||
        action.type === 'post_safety_note'
      ) {
        if (!liveMapOnly) scrollToSection('live-map');
        setAiMapCommand({ action, nonce: Date.now() });
      }
    },
    [copyPublicRoomLink, handleChangeRoom, handleClearTrail, liveMapOnly],
  );

  const filteredCheckins = useMemo(() => {
    if (safetyFilter === 'all') return checkins;
    return checkins.filter((c) => c.category === safetyFilter);
  }, [checkins, safetyFilter]);

  const DeviceBadgeIcon =
    deviceType === 'Phone' ? Smartphone : deviceType === 'Tablet' ? Tablet : Laptop;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F6F5F0] text-[#101B39] overflow-x-clip">
        {/* Non-blocking smooth opening curtain */}
        <AnimatePresence>
          {showIntro && (
            <motion.div
              key="opening-curtain"
              initial={{ y: '0%' }}
              animate={{ y: '0%' }}
              exit={{ y: '-100%' }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              aria-hidden="true"
              className="fixed inset-0 z-50 pointer-events-none bg-[#0E172C] flex flex-col items-center justify-center"
            >
              <div className="w-24 h-1 rounded-full overflow-hidden flex mb-4">
                <span className="flex-1 bg-[#E07A22]" />
                <span className="flex-1 bg-[#F6F5F0]" />
                <span className="flex-1 bg-[#146C43]" />
              </div>
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="text-center px-6"
              >
                <span className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                  SafeRoute
                </span>
                <p className="text-xs text-[#C7CFDE] mt-2 tracking-wide">{t.openingTagline}</p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Demo Key Quota Banner */}
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Crisp 3px Refined Tiranga Accent Edge */}
        <div className="h-[3px] w-full flex" aria-hidden="true">
          <div className="flex-1 bg-[#E07A22]" />
          <div className="flex-1 bg-[#F6F5F0]" />
          <div className="flex-1 bg-[#146C43]" />
        </div>

        {/* Strict 3-Zone Top Navigation */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="sticky top-0 z-30 bg-[#F6F5F0]/95 backdrop-blur-md border-b border-[#E2DED3]"
        >
          <div className="max-w-[1360px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
            <a
              href="#top-hero"
              className="font-display text-xl font-semibold tracking-tight text-[#101B39] whitespace-nowrap shrink-0"
            >
              SafeRoute
            </a>

            <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#4A5368]">
              <button
                type="button"
                onClick={() => openMapTab('routes')}
                className="hover:text-[#101B39] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.navRoutes}
              </button>
              <button
                type="button"
                onClick={() => openMapTab('nearby')}
                className="hover:text-[#101B39] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.tabNearby}
              </button>
              <button
                type="button"
                onClick={() => openMapTab('sync')}
                className="hover:text-[#101B39] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.navLiveMap}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className="hover:text-[#101B39] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.navHowItWorks}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('app-photos')}
                className="hover:text-[#101B39] hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.navPhotos}
              </button>
            </nav>

            <div className="relative shrink-0">
              {!user ? (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => setSignInOpen(true)}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#146C43] hover:bg-[#0F5333] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{t.signIn}</span>
                </motion.button>
              ) : (
                <div>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => setAccountMenuOpen((o) => !o)}
                    className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E2DED3] hover:border-[#146C43] text-[#101B39] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-2xs"
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: user.avatarColor }}
                      />
                    )}
                    <span className="max-w-[120px] truncate">{user.displayName}</span>
                    {user.verified && (
                      <span className="text-[10px] font-semibold text-[#146C43]">{t.verified}</span>
                    )}
                  </motion.button>

                  <AnimatePresence>
                    {accountMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.16 }}
                        className="absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-[#E2DED3] p-3.5 shadow-xl z-40"
                      >
                        <p className="text-xs font-semibold text-[#101B39] truncate">{user.displayName}</p>
                        <p className="text-xs text-[#6B7280] truncate mt-0.5">
                          {user.authProvider === 'google'
                            ? `Google · ${user.email}`
                            : user.authProvider === 'whatsapp'
                              ? `WhatsApp · ${user.phone}`
                              : user.authProvider === 'phone'
                                ? `Phone Verified · ${user.phone}`
                                : user.statusNote}
                        </p>
                        <div className="mt-3 pt-2.5 border-t border-[#EFECE4] flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              setLiveMapOnly(true);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-xl text-xs font-medium text-[#101B39] hover:bg-[#F6F5F0] transition-colors cursor-pointer"
                          >
                            {t.openFullScreenMap}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              setSignInOpen(true);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-xl text-xs font-medium text-[#101B39] hover:bg-[#F6F5F0] transition-colors cursor-pointer"
                          >
                            {t.changeAccount}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSignOut()}
                            className="w-full inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>{t.signOut}</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>
        </motion.header>

        <main className="max-w-[1360px] mx-auto px-5 sm:px-8">
          {/* Hero */}
          <section id="top-hero" className="pt-10 pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="lg:col-span-6 flex flex-col justify-center space-y-6"
              >
                {/* Clean Language Toggle inside Hero (not inside top header bar) */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl bg-[#EFECE4] p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setLang('en')}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        lang === 'en' ? 'bg-white text-[#101B39] shadow-2xs' : 'text-[#4A5368]'
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => setLang('hi')}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        lang === 'hi' ? 'bg-white text-[#101B39] shadow-2xs' : 'text-[#4A5368]'
                      }`}
                    >
                      हिंदी
                    </button>
                  </div>
                </div>

                <h1
                  className="font-display font-semibold text-[#101B39] tracking-tight leading-[1.06]"
                  style={{ fontSize: 'clamp(2.35rem, 4.3vw, 3.85rem)', textWrap: 'balance' }}
                >
                  {t.heroTitle}
                </h1>

                <p className="text-base text-[#4A5368] leading-relaxed max-w-xl">{t.heroSubtitle}</p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <motion.button
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    type="button"
                    onClick={() => openMapTab('routes')}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#146C43] hover:bg-[#0F5333] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>{t.heroFindRoute}</span>
                  </motion.button>

                  <motion.button
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    type="button"
                    onClick={() => setVoiceOpen(true)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#101B39] hover:bg-[#091127] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <Mic className="w-4 h-4 text-[#F59E0B]" />
                    <span>{t.heroTalkHindi}</span>
                  </motion.button>

                  <motion.button
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    type="button"
                    onClick={() => setLiveMapOnly(true)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#EFECE4] border border-[#E2DED3] text-[#101B39] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Radio className="w-4 h-4 text-[#C86D18]" />
                    <span>{t.heroOpenFullMap}</span>
                  </motion.button>

                  <button
                    type="button"
                    onClick={copyPublicRoomLink}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[#101B39] hover:text-[#146C43] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedHeroInvite ? (
                      <Check className="w-4 h-4 text-[#146C43]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#C86D18]" />
                    )}
                    <span>{copiedHeroInvite ? t.heroCopied : t.heroCopyLink}</span>
                  </button>
                </div>

                <div className="pt-4 flex flex-wrap items-center gap-3 text-xs text-[#4A5368] font-mono-nums border-t border-[#E2DED3]">
                  <span className="inline-flex items-center gap-1.5 text-[#101B39] font-medium">
                    <DeviceBadgeIcon className="w-3.5 h-3.5 text-[#146C43]" />
                    <span>
                      {t.deviceLabel}: {deviceType}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.roomLabel}: {roomId}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{wsConnected ? `${t.liveStatus} (${wsLatencyMs ?? 4} ms)` : t.connecting}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {peers.length} {t.onlineCount}
                  </span>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, scale: 1.03, y: 18 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.68, delay: 0.48, ease: [0.22, 1, 0.36, 1] }}
                className="lg:col-span-6"
              >
                <div className="h-full min-h-[280px] rounded-3xl p-2 bg-white border border-[#E2DED3] shadow-[0_20px_50px_-15px_rgba(16,27,57,0.14)]">
                  <div className="h-full w-full rounded-2xl overflow-hidden bg-[#EFECE4]">
                    <img
                      src={heroBannerImg}
                      alt="SafeRoute map showing bright green safe road"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </motion.div>
            </div>
          </section>

          {/* Real Google Map + Safe Routes & Live Location Tracker */}
          <motion.section
            id="live-map"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.08 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="py-12 lg:py-14 border-t border-[#E2DED3]"
          >
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-display text-3xl lg:text-4xl font-semibold text-[#101B39] tracking-tight">
                  {t.mapSectionTitle}
                </h2>
                <p className="text-sm text-[#4A5368] mt-1.5">{t.mapSectionDesc}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#4A5368] font-mono-nums">
                <span>
                  {wsConnected ? `${t.connectedLabel} (${wsLatencyMs ?? 4} ms)` : t.reconnecting}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {peers.length} {t.peopleOnline}
                </span>
              </div>
            </div>

            <LiveGoogleMap
              mapsApiKey={mapsApiKey}
              lang={lang}
              user={user}
              selfPeerId={selfPeerId}
              roomId={roomId}
              onChangeRoom={handleChangeRoom}
              peers={peers}
              checkins={checkins}
              wsLatencyMs={wsLatencyMs}
              wsConnected={wsConnected}
              liveMapOnly={liveMapOnly}
              onToggleLiveMapOnly={() => setLiveMapOnly((v) => !v)}
              onOpenSignIn={() => setSignInOpen(true)}
              onBroadcastPosition={broadcastPosition}
              onClearTrail={handleClearTrail}
              onCreateCheckin={handleCreateCheckin}
              onRouteSummaryChange={setActiveRouteSummary}
              selectedCheckinFromPage={selectedCheckinFromPage}
              panelTabRequest={panelTabRequest}
              aiMapCommand={aiMapCommand}
            />
          </motion.section>

          {/* Simple 3-Step Guide (Deep Midnight Contrast Section) */}
          <motion.section
            id="how-it-works"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.08 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="my-6 rounded-3xl bg-[#0E172C] text-[#F6F5F0] px-7 py-12 lg:px-12 lg:py-16 shadow-[0_24px_60px_-20px_rgba(14,23,44,0.4)]"
          >
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-3xl lg:text-4xl font-semibold text-white tracking-tight">
                {t.howTitle}
              </h2>
              <p className="text-sm text-[#C7CFDE] mt-2 leading-relaxed">{t.howSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-white/15 pt-8">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#F59E0B]">{t.step1Eyebrow}</p>
                <h3 className="font-display text-xl font-semibold text-white">{t.step1Title}</h3>
                <p className="text-sm text-[#C7CFDE] leading-relaxed">{t.step1Desc}</p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#4ADE80]">{t.step2Eyebrow}</p>
                <h3 className="font-display text-xl font-semibold text-white">{t.step2Title}</h3>
                <p className="text-sm text-[#C7CFDE] leading-relaxed">{t.step2Desc}</p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#93C5FD]">{t.step3Eyebrow}</p>
                <h3 className="font-display text-xl font-semibold text-white">{t.step3Title}</h3>
                <p className="text-sm text-[#C7CFDE] leading-relaxed">{t.step3Desc}</p>
              </div>
            </div>
          </motion.section>

          {/* Street Safety Notes */}
          <motion.section
            id="safe-info"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.08 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="py-14 lg:py-16"
          >
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-display text-3xl lg:text-4xl font-semibold text-[#101B39] tracking-tight">
                  {t.safetyTitle}
                </h2>
                <p className="text-sm text-[#4A5368] mt-1.5">{t.safetyDesc}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFECE4] rounded-xl">
                {(
                  [
                    { id: 'all', label: t.filterAll },
                    { id: 'lit_corridor', label: t.filterBright },
                    { id: 'open_venue', label: t.filterShop },
                    { id: 'patrol_post', label: t.filterHelp },
                    { id: 'caution_zone', label: t.filterCareful },
                  ] as const
                ).map((tab) => {
                  const active = safetyFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSafetyFilter(tab.id)}
                      className={`relative px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active ? 'text-[#101B39]' : 'text-[#4A5368] hover:text-[#101B39]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="safetyFilterPill"
                          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                          className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E2DED3] divide-y divide-[#E2DED3]">
              <AnimatePresence mode="popLayout">
                {filteredCheckins.map((chk) => {
                  const badgeColor =
                    chk.category === 'caution_zone'
                      ? 'text-[#C86D18]'
                      : chk.category === 'open_venue'
                        ? 'text-[#101B39]'
                        : 'text-[#146C43]';
                  return (
                    <motion.article
                      layout
                      key={chk.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="py-5 px-3 -mx-3 rounded-xl hover:bg-white transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                          <span className={`font-semibold ${badgeColor}`}>
                            {chk.category === 'lit_corridor'
                              ? t.filterBright
                              : chk.category === 'open_venue'
                                ? t.filterShop
                                : chk.category === 'patrol_post'
                                  ? t.filterHelp
                                  : t.filterCareful}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{chk.authorHandle}</span>
                        </div>
                        <h3 className="font-display text-xl font-semibold text-[#101B39]">
                          {chk.title}
                        </h3>
                        <p className="text-sm text-[#4A5368] leading-relaxed">{chk.note}</p>
                      </div>

                      <motion.button
                        whileTap={{ scale: 0.97 }}
                        type="button"
                        onClick={() => {
                          setSelectedCheckinFromPage(chk);
                          scrollToSection('live-map');
                        }}
                        className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#E2DED3] hover:border-[#146C43] text-xs font-semibold text-[#101B39] hover:text-[#146C43] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-center"
                      >
                        <span>{t.seeOnMap}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </motion.button>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          </motion.section>

          {/* App Showcase Photos */}
          <AppShowcaseGallery
            lang={lang}
            onActivateFeature={(target) => {
              if (target === 'livemap') {
                setLiveMapOnly(true);
              } else if (target === 'safety') {
                scrollToSection('safe-info');
              } else {
                openMapTab('routes');
              }
            }}
          />
        </main>

        <footer className="border-t border-[#E2DED3] py-10 mt-6">
          <div className="max-w-[1360px] mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#6B7280]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-display font-semibold text-[#101B39] text-sm">SafeRoute</span>
              <span aria-hidden="true">·</span>
              <span>{t.footerTagline}</span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => openMapTab('routes')}
                className="hover:text-[#101B39] transition-colors cursor-pointer"
              >
                {t.footerRoutes}
              </button>
              <button
                type="button"
                onClick={() => openMapTab('nearby')}
                className="hover:text-[#101B39] transition-colors cursor-pointer"
              >
                {t.tabNearby}
              </button>
              <button
                type="button"
                onClick={() => setLiveMapOnly(true)}
                className="hover:text-[#101B39] transition-colors cursor-pointer"
              >
                {t.footerFullMap}
              </button>
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                className="hover:text-[#146C43] transition-colors cursor-pointer"
              >
                {user ? user.displayName : t.signIn}
              </button>
              <a
                href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#101B39] transition-colors"
              >
                {t.footerRules}
              </a>
            </div>
          </div>
        </footer>

        {/* Subtle Quick-Launch Voice Sathi Button */}
        {!voiceOpen && (
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => setVoiceOpen(true)}
            className="fixed bottom-5 right-5 z-40 h-12 px-4 rounded-xl bg-[#0E172C] hover:bg-[#146C43] text-white border border-white/15 shadow-xl inline-flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4 text-[#F59E0B]" />
            <span>{t.sathiLauncherLabel}</span>
          </motion.button>
        )}

        <VoiceCompanionDrawer
          open={voiceOpen}
          lang={lang}
          onChangeLang={setLang}
          onClose={() => setVoiceOpen(false)}
          activeRouteSummary={activeRouteSummary}
          onOpenMapTab={(tab) => {
            openMapTab(tab);
            setVoiceOpen(false);
          }}
          onExecuteSiteAction={handleSiteAction}
        />

        <SignInModal
          open={signInOpen}
          lang={lang}
          defaultOtpChannel={defaultOtpChannel}
          defaultDevice={deviceType}
          onClose={() => setSignInOpen(false)}
          onSignedIn={handleSignedIn}
        />
      </div>
    </MotionConfig>
  );
}
