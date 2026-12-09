import React from "react";
import { Mic, Sparkles } from "lucide-react";

const ORB_STYLES = {
  idle: {
    aura: "from-emerald-500/20 via-cyan-500/10 to-transparent",
    ring: "border-white/15 hover:border-emerald-400/50",
    core: "from-slate-800 via-slate-900 to-slate-950",
    iconColor: "text-emerald-300",
    shadow: "shadow-[0_0_50px_-12px_rgba(16,185,129,0.35)]",
  },
  listening: {
    aura: "from-emerald-500/35 via-teal-400/20 to-transparent",
    ring: "border-emerald-400/70",
    core: "from-emerald-600 via-emerald-700 to-teal-900",
    iconColor: "text-white",
    shadow: "shadow-[0_0_80px_-8px_rgba(16,185,129,0.65)]",
  },
  thinking: {
    aura: "from-violet-500/35 via-fuchsia-500/20 to-transparent",
    ring: "border-violet-400/70",
    core: "from-violet-600 via-indigo-700 to-slate-900",
    iconColor: "text-violet-100",
    shadow: "shadow-[0_0_80px_-8px_rgba(139,92,246,0.6)]",
  },
  speaking: {
    aura: "from-sky-500/35 via-cyan-400/20 to-transparent",
    ring: "border-sky-400/75",
    core: "from-sky-500 via-blue-600 to-indigo-900",
    iconColor: "text-white",
    shadow: "shadow-[0_0_85px_-8px_rgba(56,189,248,0.65)]",
  },
};

export function VoiceOrb({ status, hasLiveTranscript, onPress }) {
  const theme = ORB_STYLES[status] || ORB_STYLES.idle;

  let actionHint = "Start Conversation";
  if (status === "listening") {
    actionHint = hasLiveTranscript ? "Tap to send now" : "Speak naturally";
  } else if (status === "thinking") {
    actionHint = "Tap to interrupt";
  } else if (status === "speaking") {
    actionHint = "Tap to interrupt & speak";
  }

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Ambient radial glow */}
      <div
        className={`pointer-events-none absolute h-72 w-72 rounded-full bg-gradient-to-tr ${theme.aura} blur-3xl transition-all duration-700`}
        aria-hidden="true"
      />

      {/* Ripple rings when listening */}
      {status === "listening" && (
        <>
          <span
            className="pointer-events-none absolute h-44 w-44 rounded-full border border-emerald-400/45 animate-orb-ripple"
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute h-44 w-44 rounded-full border border-teal-300/35 animate-orb-ripple-delayed"
            aria-hidden="true"
          />
        </>
      )}

      {/* Rotating conic halo when thinking */}
      {status === "thinking" && (
        <span
          className="pointer-events-none absolute h-48 w-48 rounded-full bg-gradient-to-tr from-violet-400/40 via-transparent to-fuchsia-400/40 blur-sm animate-orb-spin-slow"
          aria-hidden="true"
        />
      )}

      {/* Speaking outer pulse */}
      {status === "speaking" && (
        <span
          className="pointer-events-none absolute h-48 w-48 rounded-full border border-sky-400/45 animate-orb-ripple"
          aria-hidden="true"
        />
      )}

      {/* Main interactive orb button */}
      <button
        type="button"
        onClick={onPress}
        aria-label={actionHint}
        className={`group relative flex h-40 w-40 sm:h-44 sm:w-44 items-center justify-center rounded-full border-2 bg-gradient-to-b ${theme.core} ${theme.ring} ${theme.shadow} transition-all duration-300 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#07090f] ${
          status === "idle" ? "animate-orb-breathe" : ""
        }`}
      >
        {/* Subtle inner glass highlight */}
        <span
          className="pointer-events-none absolute inset-2 rounded-full bg-gradient-to-b from-white/15 to-transparent opacity-80"
          aria-hidden="true"
        />

        {status === "speaking" ? (
          <div className="relative flex items-center gap-1.5 h-12" aria-hidden="true">
            {[0, 150, 300, 100, 250].map((delay, idx) => (
              <span
                key={idx}
                style={{ animationDelay: `${delay}ms` }}
                className="w-1.5 h-10 rounded-full bg-white/95 animate-wave-bar origin-center"
              />
            ))}
          </div>
        ) : status === "thinking" ? (
          <Sparkles className={`relative h-12 w-12 ${theme.iconColor} animate-pulse`} />
        ) : (
          <Mic
            className={`relative h-12 w-12 ${theme.iconColor} transition-transform duration-200 group-hover:scale-110`}
          />
        )}
      </button>

      <span className="mt-5 text-sm font-medium tracking-wide text-slate-300">
        {actionHint}
      </span>
    </div>
  );
}
