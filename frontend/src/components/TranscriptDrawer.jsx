import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, MessageSquareText, Send, Trash2, X } from "lucide-react";
import { VOICES } from "../constants/conversation";

function getVoiceShortLabel(voiceId) {
  return VOICES.find((v) => v.id === voiceId)?.shortLabel || "AI Partner";
}

export function TranscriptDrawer({
  isOpen,
  onClose,
  messages,
  liveTranscript,
  isThinking,
  thinkingSeconds = 0,
  error,
  onDismissError,
  onSendManualMessage,
  onClear,
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, messages, liveTranscript, isThinking, error]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isThinking) {
      return;
    }
    setDraft("");
    onSendManualMessage(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        className="flex h-[82dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-white/10 bg-[#0b101b] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Conversation transcript"
      >
        {/* Drawer handle */}
        <div className="flex justify-center pt-3 pb-1">
          <span className="h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
        </div>

        {/* Header */}
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <MessageSquareText className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Conversation Transcript</h2>
              <p className="text-[11px] text-slate-400">
                Review phrasing &amp; subtle grammar refinements
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                aria-label="Clear transcript"
                className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-rose-300 transition-colors"
                title="Clear conversation"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close transcript"
              className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Error banner inside drawer */}
        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Messages list */}
        <div className="transcript-scroll flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {messages.length === 0 && !liveTranscript && !isThinking ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-6">
              <p className="text-sm text-slate-300 font-medium">No messages yet</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Tap &ldquo;Start Conversation&rdquo; or pick a Topic Starter to begin practicing spoken English.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <span className="mb-1 px-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    {isUser
                      ? msg.topicLabel
                        ? `You • Topic: ${msg.topicLabel}`
                        : "You"
                      : getVoiceShortLabel(msg.voice)}
                  </span>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "rounded-br-sm bg-emerald-600/25 border border-emerald-400/25 text-emerald-50"
                        : "rounded-bl-sm bg-white/[0.06] border border-white/10 text-slate-100"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })
          )}

          {liveTranscript && (
            <div className="flex flex-col items-end">
              <span className="mb-1 px-1 text-[10px] font-medium uppercase tracking-wider text-emerald-400">
                You (listening...)
              </span>
              <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-dashed border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-sm italic text-emerald-100">
                {liveTranscript}
              </div>
            </div>
          )}

          {isThinking && (
            <div className="flex flex-col items-start">
              <span className="mb-1 px-1 text-[10px] font-medium uppercase tracking-wider text-violet-400">
                AI Partner
              </span>
              <div className="rounded-2xl rounded-bl-sm border border-violet-400/25 bg-violet-500/10 px-4 py-2.5 text-sm text-violet-200 animate-pulse">
                {thinkingSeconds >= 4
                  ? `Waking up server (can take 30-50s on free tier)... ${thinkingSeconds}s`
                  : "Thinking..."}
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Manual text input fallback */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-white/10 bg-[#090d16] px-4 py-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a reply instead..."
            disabled={isThinking}
            className="flex-1 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400/60 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            aria-label="Send text message"
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-40 disabled:hover:bg-emerald-500 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
