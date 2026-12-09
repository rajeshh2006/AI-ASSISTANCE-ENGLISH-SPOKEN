import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Compass,
  Loader2,
  MessageSquareText,
  PhoneOff,
  Sun,
  Volume2,
  X,
} from "lucide-react";
import { TopicStarterModal } from "./components/TopicStarterBar";
import { TranscriptDrawer } from "./components/TranscriptDrawer";
import { VoiceOrb } from "./components/VoiceOrb";
import { CONVERSATION_MODES, SPEECH_LANGUAGES, VOICES } from "./constants/conversation";
import { useBackendWarmup } from "./hooks/useBackendWarmup";
import { useConversationLoop } from "./hooks/useConversationLoop";
import { useWakeLock } from "./hooks/useWakeLock";

const MALE_VOICE_IDS = new Set([
  "en-US-BrianMultilingualNeural",
  "en-IN-PrabhatNeural",
  "hi-IN-MadhurNeural",
  "orpheus:austin",
  "orpheus:daniel",
]);

const STATUS_META = {
  idle: {
    label: "Ready",
    dot: "bg-slate-400",
    pill: "border-white/10 bg-white/[0.04] text-slate-300",
  },
  listening: {
    label: "Listening...",
    dot: "bg-emerald-400 animate-pulse",
    pill: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  thinking: {
    label: "Thinking...",
    dot: "bg-violet-400 animate-ping",
    pill: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  },
  speaking: {
    label: "Speaking...",
    dot: "bg-sky-400 animate-pulse",
    pill: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
};

export default function App() {
  const [selectedVoice, setSelectedVoice] = useState(VOICES[0].id);
  const [speechLang, setSpeechLang] = useState(VOICES[0].lang);
  const [conversationMode, setConversationMode] = useState("english");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isTopicOpen, setIsTopicOpen] = useState(false);

  const {
    status,
    isCallActive,
    messages,
    liveTranscript,
    thinkingSeconds,
    error,
    speechSupported,
    startConversation,
    endConversation,
    handleOrbPress,
    triggerTopicStarter,
    sendManualMessage,
    clearConversation,
    dismissError,
  } = useConversationLoop({ selectedVoice, speechLang, conversationMode });

  const backendWarmup = useBackendWarmup();
  const wakeLock = useWakeLock(isCallActive);
  const statusMeta = STATUS_META[status] || STATUS_META.idle;

  const latestAssistantReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant") {
        return messages[i].content;
      }
    }
    return null;
  }, [messages]);

  const activeModeMeta = useMemo(
    () => CONVERSATION_MODES.find((m) => m.id === conversationMode) || CONVERSATION_MODES[0],
    [conversationMode]
  );

  const handleVoiceChange = (e) => {
    const nextVoiceId = e.target.value;
    setSelectedVoice(nextVoiceId);
    if (conversationMode === "english") {
      const matched = VOICES.find((v) => v.id === nextVoiceId);
      if (matched) {
        setSpeechLang(matched.lang);
      }
    }
  };

  const handleModeChange = (nextMode) => {
    setConversationMode(nextMode);
    if (nextMode === "english") {
      const matched = VOICES.find((v) => v.id === selectedVoice);
      setSpeechLang(matched?.lang || "en-US");
    } else if (nextMode === "hinglish_to_english") {
      setSpeechLang("hi-IN");
    } else if (nextMode === "hinglish") {
      setSpeechLang("hi-IN");
      if (!selectedVoice.startsWith("hi-IN-")) {
        setSelectedVoice(
          MALE_VOICE_IDS.has(selectedVoice) ? "hi-IN-MadhurNeural" : "hi-IN-SwaraNeural"
        );
      }
    }
  };

  const toggleSpeechLang = () => {
    setSpeechLang((prev) => {
      const idx = SPEECH_LANGUAGES.findIndex((item) => item.code === prev);
      const next = SPEECH_LANGUAGES[(idx + 1) % SPEECH_LANGUAGES.length];
      return next.code;
    });
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden bg-[#07090f] text-slate-100">
      {/* Top Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/20">
            SB
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white">SpeakBuddy</h1>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Voice Call Mode</span>
              {wakeLock.isActive && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
                  title="Screen Wake Lock active"
                >
                  <Sun className="h-2.5 w-2.5" />
                  Awake
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Voice & Speech Accent Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSpeechLang}
            title={`Mic recognition language: ${
              SPEECH_LANGUAGES.find((l) => l.code === speechLang)?.label || speechLang
            }`}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.08] active:scale-95 transition-all"
          >
            Mic: {speechLang}
          </button>

          <div className="relative">
            <Volume2
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-400"
              aria-hidden="true"
            />
            <select
              aria-label="Select AI partner voice"
              value={selectedVoice}
              onChange={handleVoiceChange}
              className="appearance-none rounded-xl border border-white/10 bg-white/[0.05] py-2 pl-8 pr-7 text-xs font-medium text-slate-100 hover:bg-white/[0.09] focus:border-emerald-400/60 focus:outline-none"
            >
              {VOICES.map((voice) => (
                <option key={voice.id} value={voice.id} className="bg-[#0e1422] text-slate-100">
                  {voice.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
          </div>
        </div>
      </header>

      {/* Mode Switcher Bar */}
      <div className="relative z-10 mx-auto w-full max-w-xl px-4 pt-1">
        <div
          role="tablist"
          aria-label="Conversation mode"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1"
        >
          {CONVERSATION_MODES.map((modeItem) => {
            const active = conversationMode === modeItem.id;
            return (
              <button
                key={modeItem.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeChange(modeItem.id)}
                className={`rounded-xl px-2 py-2 text-[11px] sm:text-xs font-medium transition-all ${
                  active
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                {modeItem.label}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-center text-[11px] text-slate-400">
          {activeModeMeta.hint}
        </p>
      </div>

      {/* Cold-Start / Error / Browser Notice Banner */}
      <div className="mx-auto w-full max-w-xl px-4">
        {backendWarmup.isWaking && !error && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
          >
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
              <span>
                Waking up server (Render free tier can take 30–50s)... {backendWarmup.elapsedSeconds}s
              </span>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-2 flex items-start justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Dismiss error"
              className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!speechSupported && !error && (
          <div className="mt-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
            Speech recognition works best in Chrome or Edge on Android/Desktop. You can still type in the Transcript drawer.
          </div>
        )}
      </div>

      {/* Main Center Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-4">
        {/* Live Status Pill */}
        <div
          aria-live="polite"
          className={`mb-8 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold tracking-wide transition-colors duration-300 ${statusMeta.pill}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
          <span>{statusMeta.label}</span>
        </div>

        {/* Central Animated Orb */}
        <VoiceOrb
          status={status}
          hasLiveTranscript={Boolean(liveTranscript.trim())}
          onPress={isCallActive ? handleOrbPress : startConversation}
        />

        {/* Live Subtitle / Caption Area */}
        <div className="mt-7 min-h-[3.5rem] w-full max-w-md text-center">
          {status === "thinking" && thinkingSeconds >= 4 ? (
            <p className="inline-flex items-center gap-2 text-xs text-violet-200/95">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
              Waking up server... first reply can take 30–50s ({thinkingSeconds}s)
            </p>
          ) : liveTranscript ? (
            <p className="text-sm text-emerald-200/95 leading-relaxed line-clamp-3">
              &ldquo;{liveTranscript}&rdquo;
            </p>
          ) : latestAssistantReply ? (
            <p className="text-sm text-slate-300/90 leading-relaxed line-clamp-3">
              {latestAssistantReply}
            </p>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">
              Tap the orb to start a hands-free English call, or choose a Topic Starter below.
            </p>
          )}
        </div>

        {/* End Call Action (shown during active call) */}
        {isCallActive && (
          <button
            type="button"
            onClick={endConversation}
            className="mt-5 inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/15 px-5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 active:scale-95 transition-all"
          >
            <PhoneOff className="h-4 w-4" />
            End Conversation
          </button>
        )}
      </main>

      {/* Bottom Action Dock */}
      <footer className="relative z-10 mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 pb-6 pt-2">
        <button
          type="button"
          onClick={() => setIsTopicOpen(true)}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-sm font-medium text-slate-200 hover:border-emerald-400/40 hover:bg-white/[0.08] active:scale-[0.98] transition-all"
        >
          <Compass className="h-4 w-4 text-emerald-400" />
          <span>Topic Starter</span>
        </button>

        <button
          type="button"
          onClick={() => setIsDrawerOpen(true)}
          className="relative flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-sm font-medium text-slate-200 hover:border-sky-400/40 hover:bg-white/[0.08] active:scale-[0.98] transition-all"
        >
          <MessageSquareText className="h-4 w-4 text-sky-400" />
          <span>Transcript</span>
          {messages.length > 0 && (
            <span className="ml-0.5 rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {messages.length}
            </span>
          )}
        </button>
      </footer>

      {/* Topic Starter Modal */}
      <TopicStarterModal
        isOpen={isTopicOpen}
        onClose={() => setIsTopicOpen(false)}
        onSelectTopic={triggerTopicStarter}
        disabled={status === "thinking"}
      />

      {/* Collapsible Chat Transcript Drawer */}
      <TranscriptDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        messages={messages}
        liveTranscript={liveTranscript}
        isThinking={status === "thinking"}
        thinkingSeconds={thinkingSeconds}
        error={error}
        onDismissError={dismissError}
        onSendManualMessage={sendManualMessage}
        onClear={clearConversation}
      />
    </div>
  );
}
