import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Navigation,
  PhoneCall,
  PhoneOff,
  Radio,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { COPY } from '../i18n/translations';
import type { ActiveRouteSummary, AppLang, AssistantMessage, SiteAction } from '../types';

interface VoiceCompanionDrawerProps {
  open: boolean;
  lang: AppLang;
  onChangeLang: (next: AppLang) => void;
  onClose: () => void;
  activeRouteSummary: ActiveRouteSummary | null;
  onOpenMapTab?: (tab: 'routes' | 'nearby' | 'sync') => void;
  onExecuteSiteAction?: (action: SiteAction) => void;
}

function describeSiteAction(action: SiteAction, lang: AppLang): string {
  const hi = lang === 'hi';
  switch (action.type) {
    case 'find_safe_route':
      return hi ? `रास्ता: ${action.destText}` : `Route to ${action.destText}`;
    case 'select_route_option':
      return hi ? `रास्ता विकल्प: ${action.choice}` : `Route: ${action.choice}`;
    case 'find_nearby_safe_places':
      return hi ? `पास की मदद: ${action.category}` : `Nearby: ${action.category}`;
    case 'control_map_view': {
      const parts: string[] = [];
      if (action.mapType === 'hybrid') parts.push(hi ? 'सैटेलाइट' : 'Satellite');
      if (action.mapType === 'roadmap') parts.push(hi ? 'सड़क मैप' : 'Road view');
      if (typeof action.traffic === 'boolean') {
        parts.push(action.traffic ? (hi ? 'ट्रैफिक चालू' : 'Traffic on') : hi ? 'ट्रैफिक बंद' : 'Traffic off');
      }
      if (typeof action.fullScreen === 'boolean') {
        parts.push(action.fullScreen ? (hi ? 'पूरा मैप' : 'Full map') : hi ? 'छोटा मैप' : 'Exit full map');
      }
      if (typeof action.liveGps === 'boolean') {
        parts.push(action.liveGps ? 'GPS On' : 'GPS Off');
      }
      if (typeof action.testMovingPin === 'boolean') {
        parts.push(action.testMovingPin ? 'Test Pin On' : 'Test Pin Off');
      }
      if (action.centerMap) parts.push(hi ? 'मैप केंद्र' : 'Centered');
      return parts.join(' · ') || (hi ? 'मैप बदला गया' : 'Map updated');
    }
    case 'switch_website_section_or_tab':
      return hi
        ? `खोला: ${action.tab || action.section || action.safetyFilter}`
        : `Opened ${action.tab || action.section || action.safetyFilter}`;
    case 'manage_live_sharing':
      if (action.copyLink) return hi ? 'शेयर लिंक कॉपी हुआ' : 'Share link copied';
      if (action.roomName) return hi ? `रूम: ${action.roomName}` : `Room: ${action.roomName}`;
      return hi ? 'लाइव शेयर अपडेट' : 'Live share updated';
    case 'open_account_or_language':
      if (action.language) return action.language === 'hi' ? 'भाषा: हिंदी' : 'Language: EN';
      if (action.openSignIn) return hi ? 'साइन इन खुला' : 'Sign In opened';
      if (action.signOut) return hi ? 'साइन आउट' : 'Signed out';
      return hi ? 'खाता अपडेट' : 'Account updated';
    case 'post_safety_note':
      return hi ? `नोट जोड़ा: ${action.title}` : `Note: ${action.title}`;
    default:
      return '';
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return window.btoa(binary);
}

function floatToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return uint8ArrayToBase64(new Uint8Array(int16.buffer));
}

export const VoiceCompanionDrawer: React.FC<VoiceCompanionDrawerProps> = ({
  open,
  lang,
  onChangeLang,
  onClose,
  activeRouteSummary,
  onOpenMapTab,
  onExecuteSiteAction,
}) => {
  const t = COPY[lang];

  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: COPY[lang].sathiWelcome,
      createdAt: Date.now(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingActions, setStreamingActions] = useState<string[]>([]);
  const [voiceAutoPlay, setVoiceAutoPlay] = useState(true);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Live Real-Time Gemini Voice Call state (/ws/voice -> gemini-3.8-live)
  const [callStatus, setCallStatus] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [callMuted, setCallMuted] = useState(false);
  const [liveUserTranscript, setLiveUserTranscript] = useState('');
  const [liveAiTranscript, setLiveAiTranscript] = useState('');
  const [liveActionBadges, setLiveActionBadges] = useState<string[]>([]);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Shared 24kHz gapless raw PCM AudioContext for both /api/assistant/tts-stream and /ws/voice
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const ttsAbortSetRef = useRef<Set<AbortController>>(new Set());
  const ttsQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingStreamsCountRef = useRef<number>(0);
  const ttsGenerationRef = useRef<number>(0);

  // Live Call WebSocket + 16kHz Mic Capture refs (no stale closures inside onaudioprocess)
  const voiceWsRef = useRef<WebSocket | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const callActiveRef = useRef<boolean>(false);
  const callMutedRef = useRef<boolean>(false);
  const liveUserBufRef = useRef<string>('');
  const liveAiBufRef = useRef<string>('');
  const liveActionBufRef = useRef<string[]>([]);

  const executeSiteActionRef = useRef(onExecuteSiteAction);
  useEffect(() => {
    executeSiteActionRef.current = onExecuteSiteAction;
  }, [onExecuteSiteAction]);

  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    callMutedRef.current = callMuted;
  }, [callMuted]);

  // Sync welcome greeting when user hasn't sent a message yet and flips EN <-> HI
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [{ ...prev[0], text: COPY[lang].sathiWelcome }];
      }
      return prev;
    });
  }, [lang]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, liveUserTranscript, liveAiTranscript, open]);

  const ensurePlaybackContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      playbackCtxRef.current = new AudioCtx({ sampleRate: 24000 });
    }
    if (playbackCtxRef.current.state === 'suspended') {
      void playbackCtxRef.current.resume().catch(() => {});
    }
    return playbackCtxRef.current;
  }, []);

  const scheduleRawPcmChunk = useCallback(
    (base64Pcm: string, onLastEnded?: () => void) => {
      const ctx = ensurePlaybackContext();
      if (!ctx || !base64Pcm) return;

      const bytes = base64ToUint8Array(base64Pcm);
      if (bytes.byteLength < 2) return;
      const evenByteLen = bytes.byteLength - (bytes.byteLength % 2);
      const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, evenByteLen / 2);
      if (int16.length === 0) return;

      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i += 1) {
        float32[i] = int16[i] / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32, 0);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0 && pendingStreamsCountRef.current === 0) {
          nextPlayTimeRef.current = 0;
          onLastEnded?.();
        }
      };
      source.start(startAt);
    },
    [ensurePlaybackContext],
  );

  const stopScheduledAudio = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore already-stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
  }, []);

  const stopAudioPlayback = useCallback(() => {
    ttsGenerationRef.current += 1;
    pendingStreamsCountRef.current = 0;
    for (const ctrl of ttsAbortSetRef.current) {
      ctrl.abort();
    }
    ttsAbortSetRef.current.clear();
    ttsQueueRef.current = Promise.resolve();
    stopScheduledAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setLoadingAudioId(null);
  }, [stopScheduledAudio]);

  const flushLiveTranscripts = useCallback(() => {
    const userTxt = liveUserBufRef.current.trim();
    const aiTxt = liveAiBufRef.current.trim();
    const actionsSnapshot = [...liveActionBufRef.current];
    liveUserBufRef.current = '';
    liveAiBufRef.current = '';
    liveActionBufRef.current = [];
    setLiveUserTranscript('');
    setLiveAiTranscript('');
    setLiveActionBadges([]);

    if (!userTxt && !aiTxt && actionsSnapshot.length === 0) return;
    setMessages((prev) => {
      const next = [...prev];
      if (userTxt) {
        next.push({
          id: `lu_${Date.now()}`,
          role: 'user',
          text: userTxt,
          createdAt: Date.now(),
        });
      }
      if (aiTxt || actionsSnapshot.length > 0) {
        next.push({
          id: `la_${Date.now() + 1}`,
          role: 'assistant',
          text: aiTxt || (langRef.current === 'hi' ? 'हो गया।' : 'Done.'),
          actionsTaken: actionsSnapshot.length > 0 ? actionsSnapshot : undefined,
          createdAt: Date.now() + 1,
        });
      }
      return next;
    });
  }, []);

  const stopLiveCall = useCallback(() => {
    callActiveRef.current = false;
    setCallStatus('idle');
    setCallMuted(false);

    if (voiceWsRef.current) {
      try {
        voiceWsRef.current.close();
      } catch {
        // ignore
      }
      voiceWsRef.current = null;
    }

    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.onaudioprocess = null;
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current = null;
    }

    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      micSourceRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (micCtxRef.current && micCtxRef.current.state !== 'closed') {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }

    stopScheduledAudio();
    flushLiveTranscripts();
  }, [flushLiveTranscripts, stopScheduledAudio]);

  useEffect(() => {
    if (!open) {
      stopAudioPlayback();
      stopLiveCall();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setListening(false);
      }
    }
  }, [open, stopAudioPlayback, stopLiveCall]);

  useEffect(() => {
    return () => {
      stopLiveCall();
      stopAudioPlayback();
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
        void playbackCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopAudioPlayback, stopLiveCall]);

  const speakWithBrowserFallback = useCallback(
    (text: string, msgId: string, preferredLang: AppLang) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingMsgId(null);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      utter.lang = hasDevanagari || preferredLang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 1.04;
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(utter.lang.toLowerCase())) ||
        voices.find((v) => v.lang.toLowerCase().includes('in'));
      if (matchedVoice) utter.voice = matchedVoice;
      utter.onend = () => setSpeakingMsgId(null);
      utter.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(msgId);
      window.speechSynthesis.speak(utter);
    },
    [],
  );

  // Streams raw 24kHz PCM from /api/assistant/tts-stream into AudioContext sequentially per sentence
  const streamSpeechChunk = useCallback(
    async (clean: string, msgId: string, generation: number) => {
      if (!clean || ttsGenerationRef.current !== generation) return;

      const controller = new AbortController();
      ttsAbortSetRef.current.add(controller);
      pendingStreamsCountRef.current += 1;
      setLoadingAudioId(msgId);

      try {
        const res = await fetch('/api/assistant/tts-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SafeRoute',
          },
          body: JSON.stringify({
            text: clean.slice(0, 580),
            lang: /[\u0900-\u097F]/.test(clean) ? 'hi' : langRef.current,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          if (ttsGenerationRef.current === generation) {
            speakWithBrowserFallback(clean, msgId, langRef.current);
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let startedAudio = false;

        while (true) {
          if (ttsGenerationRef.current !== generation) break;
          const { done, value } = await reader.read();
          if (done) break;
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
              if (payload.error) {
                throw new Error(payload.error);
              }
              if (payload.audio && ttsGenerationRef.current === generation) {
                if (!startedAudio) {
                  startedAudio = true;
                  setLoadingAudioId(null);
                  setSpeakingMsgId(msgId);
                }
                scheduleRawPcmChunk(payload.audio, () => {
                  if (ttsGenerationRef.current === generation && pendingStreamsCountRef.current === 0) {
                    setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
                  }
                });
              }
            } catch {
              // skip malformed chunk
            }
          }
        }

        if (!startedAudio && ttsGenerationRef.current === generation) {
          speakWithBrowserFallback(clean, msgId, langRef.current);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError' && ttsGenerationRef.current === generation) {
          speakWithBrowserFallback(clean, msgId, langRef.current);
        }
      } finally {
        ttsAbortSetRef.current.delete(controller);
        pendingStreamsCountRef.current = Math.max(0, pendingStreamsCountRef.current - 1);
        setLoadingAudioId((cur) => (cur === msgId ? null : cur));
        if (
          pendingStreamsCountRef.current === 0 &&
          activeSourcesRef.current.size === 0 &&
          ttsGenerationRef.current === generation
        ) {
          setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
        }
      }
    },
    [scheduleRawPcmChunk, speakWithBrowserFallback],
  );

  const enqueueSentenceSpeech = useCallback(
    (sentence: string, msgId: string, generation: number) => {
      const clean = sentence.trim();
      if (!clean) return;
      ttsQueueRef.current = ttsQueueRef.current
        .then(() => streamSpeechChunk(clean, msgId, generation))
        .catch(() => {});
    },
    [streamSpeechChunk],
  );

  const speakText = useCallback(
    async (text: string, msgId: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (speakingMsgId === msgId) {
        stopAudioPlayback();
        return;
      }
      stopAudioPlayback();
      ensurePlaybackContext();
      const generation = ttsGenerationRef.current;
      enqueueSentenceSpeech(clean, msgId, generation);
    },
    [ensurePlaybackContext, enqueueSentenceSpeech, speakingMsgId, stopAudioPlayback],
  );

  const startLiveCall = useCallback(async () => {
    setError(null);
    if (callStatus !== 'idle') {
      stopLiveCall();
      return;
    }

    stopAudioPlayback();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        lang === 'hi'
          ? 'इस ब्राउज़र में लाइव कॉल माइक सपोर्ट नहीं है।'
          : 'Live microphone is not supported in this browser.',
      );
      return;
    }

    ensurePlaybackContext();
    setCallStatus('connecting');
    callActiveRef.current = true;
    liveUserBufRef.current = '';
    liveAiBufRef.current = '';
    liveActionBufRef.current = [];
    setLiveUserTranscript('');
    setLiveAiTranscript('');
    setLiveActionBadges([]);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!callActiveRef.current) {
        for (const tr of stream.getTracks()) tr.stop();
        return;
      }
      micStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const micCtx = new AudioCtx({ sampleRate: 16000 });
      micCtxRef.current = micCtx;

      const source = micCtx.createMediaStreamSource(stream);
      micSourceRef.current = source;

      const processor = micCtx.createScriptProcessor(4096, 1, 1);
      micProcessorRef.current = processor;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ lang });
      if (activeRouteSummary) {
        const compactTrip = `${activeRouteSummary.originLabel} to ${activeRouteSummary.destLabel} (${activeRouteSummary.routeLabel}, ${activeRouteSummary.summary})`;
        params.set('trip', compactTrip.slice(0, 300));
      }

      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/voice?${params.toString()}`);
      voiceWsRef.current = ws;

      processor.onaudioprocess = (ev) => {
        if (!callActiveRef.current || callMutedRef.current) return;
        if (ws.readyState !== WebSocket.OPEN) return;
        const channelData = ev.inputBuffer.getChannelData(0);
        const encoded = floatToInt16Base64(channelData);
        ws.send(JSON.stringify({ type: 'audio', data: encoded }));
      };

      source.connect(processor);
      processor.connect(micCtx.destination);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            data?: string;
            text?: string;
            error?: string;
            action?: SiteAction;
          };
          if (msg.type === 'ready') {
            setCallStatus('active');
          } else if (msg.type === 'audio' && msg.data) {
            scheduleRawPcmChunk(msg.data);
          } else if (msg.type === 'action' && msg.action) {
            executeSiteActionRef.current?.(msg.action);
            const badge = describeSiteAction(msg.action, langRef.current);
            if (badge) {
              liveActionBufRef.current = [...liveActionBufRef.current, badge];
              setLiveActionBadges(liveActionBufRef.current);
            }
          } else if (msg.type === 'input_transcript' && msg.text) {
            liveUserBufRef.current += msg.text;
            setLiveUserTranscript(liveUserBufRef.current);
          } else if (msg.type === 'output_transcript' && msg.text) {
            liveAiBufRef.current += msg.text;
            setLiveAiTranscript(liveAiBufRef.current);
          } else if (msg.type === 'interrupted') {
            stopScheduledAudio();
            if (liveAiBufRef.current.trim() || liveActionBufRef.current.length > 0) {
              flushLiveTranscripts();
            }
          } else if (msg.type === 'turn_complete') {
            flushLiveTranscripts();
          } else if (msg.type === 'error') {
            setError(msg.error || 'Live voice call hit a connection error.');
            stopLiveCall();
          } else if (msg.type === 'closed') {
            stopLiveCall();
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        setError(
          lang === 'hi'
            ? 'लाइव कॉल कनेक्शन टूट गया। कृपया फिर से कोशिश करें।'
            : 'Could not connect live voice call. Please try again.',
        );
        stopLiveCall();
      };

      ws.onclose = () => {
        if (callActiveRef.current) {
          stopLiveCall();
        }
      };
    } catch {
      setError(
        lang === 'hi'
          ? 'माइक की अनुमति नहीं मिली। कृपया Mic Allow करें।'
          : 'Microphone permission was denied. Allow mic access for Live Voice Call.',
      );
      stopLiveCall();
    }
  }, [
    activeRouteSummary,
    callStatus,
    ensurePlaybackContext,
    flushLiveTranscripts,
    lang,
    scheduleRawPcmChunk,
    stopAudioPlayback,
    stopLiveCall,
    stopScheduledAudio,
  ]);

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const promptText = rawText.trim();
      if (!promptText || streaming) return;

      // If user is currently in a live voice call and sends text, send it over /ws/voice
      if (callStatus === 'active' && voiceWsRef.current?.readyState === WebSocket.OPEN) {
        setInputText('');
        setMessages((prev) => [
          ...prev,
          { id: `u_${Date.now()}`, role: 'user', text: promptText, createdAt: Date.now() },
        ]);
        voiceWsRef.current.send(JSON.stringify({ type: 'text', text: promptText }));
        return;
      }

      stopAudioPlayback();
      ensurePlaybackContext();
      setError(null);
      setInputText('');
      setInterimTranscript('');
      setStreamingActions([]);

      const userMsg: AssistantMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: promptText,
        createdAt: Date.now(),
      };

      const historySnapshot = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setStreaming(true);
      setStreamingText('');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const assistantId = `a_${Date.now()}`;
      const audioGeneration = ttsGenerationRef.current;

      try {
        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SafeRoute',
          },
          body: JSON.stringify({
            message: promptText,
            lang,
            history: historySnapshot,
            routeContext: activeRouteSummary,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const errBody = await res.json().catch(() => null);
          throw new Error(errBody?.error || 'Could not reach voice companion.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let assembled = '';
        let spokenCursor = 0;
        const actionLabels: string[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const payload = JSON.parse(jsonStr) as {
                delta?: string;
                action?: SiteAction;
                done?: boolean;
                error?: string;
              };
              if (payload.error) {
                throw new Error(payload.error);
              }
              if (payload.action) {
                executeSiteActionRef.current?.(payload.action);
                const label = describeSiteAction(payload.action, langRef.current);
                if (label) {
                  actionLabels.push(label);
                  setStreamingActions([...actionLabels]);
                }
              }
              if (payload.delta) {
                assembled += payload.delta;
                setStreamingText(assembled);

                if (voiceAutoPlay) {
                  const unspoken = assembled.slice(spokenCursor);
                  const match = unspoken.match(/^([\s\S]*?[.।!?])(?:\s|$)/);
                  if (match && match[1].trim().length >= 8) {
                    enqueueSentenceSpeech(match[1], assistantId, audioGeneration);
                    spokenCursor += match[0].length;
                  }
                }
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !jsonStr.startsWith('{')) {
                // ignore partial line
              } else if (parseErr instanceof Error) {
                throw parseErr;
              }
            }
          }
        }

        const finalText = assembled.trim();
        if (finalText || actionLabels.length > 0) {
          const displayText = finalText || (lang === 'hi' ? 'हो गया!' : 'Done!');
          setMessages((prev) => [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              text: displayText,
              actionsTaken: actionLabels.length > 0 ? actionLabels : undefined,
              createdAt: Date.now(),
            },
          ]);
          setStreamingText('');
          setStreamingActions([]);

          if (voiceAutoPlay) {
            const remaining = assembled.slice(spokenCursor).trim() || (finalText ? '' : displayText);
            if (remaining) {
              enqueueSentenceSpeech(remaining, assistantId, audioGeneration);
            }
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Unable to get reply right now.');
        }
      } finally {
        setStreaming(false);
        setStreamingText('');
        setStreamingActions([]);
        abortControllerRef.current = null;
      }
    },
    [
      streaming,
      callStatus,
      stopAudioPlayback,
      ensurePlaybackContext,
      messages,
      lang,
      activeRouteSummary,
      voiceAutoPlay,
      enqueueSentenceSpeech,
    ],
  );

  const toggleVoiceMic = () => {
    setError(null);
    if (callStatus !== 'idle') {
      setCallMuted((m) => !m);
      return;
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError(
        lang === 'hi'
          ? 'इस ब्राउज़र में माइक उपलब्ध नहीं है। ऊपर Live Voice Call या नीचे लिखकर पूछें।'
          : 'Dictation mic is not supported here. Tap Live Voice Call above or type below.',
      );
      return;
    }

    stopAudioPlayback();
    const recognition = new SpeechRec();
    recognition.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let latestFinal = '';

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          latestFinal += `${txt} `;
        } else {
          interim += txt;
        }
      }
      setInterimTranscript(interim || latestFinal);
    };

    recognition.onerror = (ev: any) => {
      setListening(false);
      setInterimTranscript('');
      if (ev?.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
        setError(
          lang === 'hi'
            ? 'माइक की अनुमति नहीं मिली। ब्राउज़र में Mic Allow करें।'
            : 'Microphone permission was blocked. Allow mic access to speak.',
        );
      }
    };

    recognition.onend = () => {
      setListening(false);
      const spoken = latestFinal.trim();
      setInterimTranscript('');
      if (spoken) {
        void sendPrompt(spoken);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#0E172C]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={t.sathiTitle}
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-[#F6F5F0] border-l border-[#E2DED3] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="bg-white border-b border-[#E2DED3] px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#146C43] text-white flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-[#101B39] truncate">
                    {t.sathiTitle}
                  </h2>
                  <p className="text-xs text-[#6B7280] truncate">{t.sathiSubtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-xl bg-[#EFECE4] p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => onChangeLang('en')}
                    className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                      lang === 'en' ? 'bg-white text-[#101B39] shadow-2xs' : 'text-[#4A5368]'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLang('hi')}
                    className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                      lang === 'hi' ? 'bg-white text-[#101B39] shadow-2xs' : 'text-[#4A5368]'
                    }`}
                  >
                    हिंदी
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (voiceAutoPlay) stopAudioPlayback();
                    setVoiceAutoPlay((v) => !v);
                  }}
                  title={voiceAutoPlay ? t.sathiVoiceOn : t.sathiVoiceOff}
                  className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    voiceAutoPlay
                      ? 'bg-[#ECF6F0] border-[#B8DFC9] text-[#146C43]'
                      : 'bg-[#F8F7F2] border-[#E2DED3] text-[#6B7280]'
                  }`}
                >
                  {voiceAutoPlay ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {voiceAutoPlay ? t.sathiVoiceOn : t.sathiVoiceOff}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.close}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#101B39] hover:bg-[#EFECE4] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Real-Time Human Voice Call Bar (Gemini Live bidirectional audio + full site control) */}
            <div
              className={`px-5 py-3 border-b transition-colors ${
                callStatus === 'active'
                  ? 'bg-[#146C43] border-[#0F5333] text-white'
                  : callStatus === 'connecting'
                    ? 'bg-[#101B39] border-[#091127] text-white'
                    : 'bg-[#FAF9F5] border-[#E2DED3] text-[#101B39]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold flex items-center gap-2">
                    {callStatus === 'active' && (
                      <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-ping shrink-0" />
                    )}
                    <span className="truncate">
                      {callStatus === 'active'
                        ? t.liveCallActive
                        : callStatus === 'connecting'
                          ? t.liveCallConnecting
                          : t.liveCallStart}
                    </span>
                  </p>
                  <p
                    className={`text-[11px] truncate mt-0.5 ${
                      callStatus === 'idle' ? 'text-[#6B7280]' : 'text-white/85'
                    }`}
                  >
                    {t.liveCallHint}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {callStatus === 'active' && (
                    <button
                      type="button"
                      onClick={() => setCallMuted((m) => !m)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {callMuted ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                      <span>{callMuted ? t.liveCallUnmute : t.liveCallMute}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void startLiveCall()}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                      callStatus === 'idle'
                        ? 'bg-[#146C43] hover:bg-[#0F5333] text-white shadow-2xs'
                        : 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                    }`}
                  >
                    {callStatus === 'connecting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : callStatus === 'active' ? (
                      <PhoneOff className="w-3.5 h-3.5" />
                    ) : (
                      <PhoneCall className="w-3.5 h-3.5" />
                    )}
                    <span>{callStatus === 'idle' ? t.liveCallStart : t.liveCallEnd}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Active Trip Shortcut Banner if Route exists */}
            {activeRouteSummary && (
              <div className="bg-[#0E172C] text-white px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">
                    {activeRouteSummary.originLabel} → {activeRouteSummary.destLabel}
                  </p>
                  <p className="text-[#C7CFDE] text-[11px] truncate">
                    {activeRouteSummary.routeLabel} · {activeRouteSummary.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void sendPrompt(
                      lang === 'hi'
                        ? 'मेरे अभी के रास्ते को आसान हिंदी में समझाओ — कहाँ से कहाँ जाना है और कौन से मोड़ लेने हैं?'
                        : 'Explain my active route steps clearly and briefly.',
                    )
                  }
                  disabled={streaming}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#146C43] hover:bg-[#0F5333] text-white font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Navigation className="w-3 h-3" />
                  <span>{t.sathiReadMyRoute}</span>
                </button>
              </div>
            )}

            {/* Chat & Live Call Transcript Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isPlaying = speakingMsgId === msg.id;
                const isLoadingAudio = loadingAudioId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[#101B39] text-white'
                          : 'bg-white border border-[#E2DED3] text-[#101B39] shadow-2xs'
                      }`}
                    >
                      {msg.actionsTaken && msg.actionsTaken.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {msg.actionsTaken.map((act, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECF6F0] border border-[#B8DFC9] text-[11px] font-semibold text-[#146C43]"
                            >
                              <Check className="w-3 h-3" />
                              <span>{act}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      {!isUser && (
                        <div className="mt-2 pt-2 border-t border-[#EFECE4] flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => void speakText(msg.text, msg.id)}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                              isPlaying ? 'text-[#C86D18]' : 'text-[#146C43] hover:underline'
                            }`}
                          >
                            {isLoadingAudio ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>{isPlaying ? t.stopSpeaking : t.sathiListen}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {liveUserTranscript && (
                <div className="flex flex-col items-end">
                  <div className="max-w-[88%] rounded-2xl px-4 py-2.5 text-sm bg-[#101B39]/85 text-white">
                    <p className="whitespace-pre-wrap">{liveUserTranscript}</p>
                  </div>
                </div>
              )}

              {(liveAiTranscript || liveActionBadges.length > 0) && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] rounded-2xl px-4 py-3 text-sm bg-white border border-[#B8DFC9] text-[#101B39] shadow-2xs space-y-2">
                    {liveActionBadges.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {liveActionBadges.map((act, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECF6F0] border border-[#B8DFC9] text-[11px] font-semibold text-[#146C43]"
                          >
                            <Check className="w-3 h-3" />
                            <span>{act}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {liveAiTranscript && <p className="whitespace-pre-wrap">{liveAiTranscript}</p>}
                  </div>
                </div>
              )}

              {streaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed bg-white border border-[#E2DED3] text-[#101B39] shadow-2xs space-y-2">
                    {streamingActions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {streamingActions.map((act, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECF6F0] border border-[#B8DFC9] text-[11px] font-semibold text-[#146C43]"
                          >
                            <Check className="w-3 h-3" />
                            <span>{act}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {streamingText ? (
                      <p className="whitespace-pre-wrap">
                        {streamingText}
                        <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#146C43] align-middle animate-pulse" />
                      </p>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-xs text-[#6B7280]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#146C43]" />
                        <span>{t.sathiThinking}</span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-[#FDF3E7] border border-[#F2D2AC] px-3.5 py-2.5 text-xs text-[#6B3B0C]">
                  {error}
                </div>
              )}

              <div ref={listEndRef} />
            </div>

            {/* Smart Map Quick Actions + Question Starters */}
            <div className="px-4 pb-2 space-y-2">
              {onOpenMapTab && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenMapTab('nearby')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ECF6F0] hover:bg-[#DCF0E4] border border-[#B8DFC9] text-[11px] font-semibold text-[#146C43] cursor-pointer"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>{t.sathiQuickNearby}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMapTab('routes')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#E2DED3] text-[11px] font-semibold text-[#101B39] cursor-pointer"
                  >
                    <MapPin className="w-3 h-3 text-[#C86D18]" />
                    <span>{t.sathiQuickRoutes}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMapTab('sync')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#E2DED3] text-[11px] font-semibold text-[#101B39] cursor-pointer"
                  >
                    <Radio className="w-3 h-3 text-[#146C43]" />
                    <span>{t.sathiQuickShare}</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {t.sathiChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={streaming}
                    onClick={() => void sendPrompt(chip.prompt)}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#E2DED3] text-[11px] font-semibold text-[#101B39] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Input & Real Hindi/English Voice Mic */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt(inputText);
              }}
              className="bg-white border-t border-[#E2DED3] p-3 space-y-2"
            >
              {(listening || interimTranscript) && (
                <div className="rounded-xl bg-[#ECF6F0] border border-[#B8DFC9] px-3 py-2 text-xs text-[#146C43] flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    {interimTranscript || t.sathiListening}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#146C43] animate-ping shrink-0" />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceMic}
                  disabled={streaming}
                  aria-label={listening ? t.sathiStopMic : t.sathiTapToSpeak}
                  className={`min-h-[44px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                    listening || (callStatus === 'active' && !callMuted)
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#C86D18] hover:bg-[#AD5C12] text-white'
                  }`}
                >
                  {listening || (callStatus === 'active' && callMuted) ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  <span>
                    {callStatus === 'active'
                      ? callMuted
                        ? t.liveCallUnmute
                        : t.liveCallMute
                      : listening
                        ? t.sathiStopMic
                        : t.sathiTapToSpeak}
                  </span>
                </button>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={t.sathiPlaceholder}
                  disabled={streaming}
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#F8F7F2] border border-[#E2DED3] px-3.5 py-2 text-xs text-[#101B39] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#146C43]"
                />

                <button
                  type="submit"
                  disabled={!inputText.trim() || streaming}
                  aria-label="Send message"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#146C43] hover:bg-[#0F5333] disabled:opacity-45 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
