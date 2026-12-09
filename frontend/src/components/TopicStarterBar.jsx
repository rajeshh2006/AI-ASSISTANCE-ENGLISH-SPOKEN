import React from "react";
import { Compass, X } from "lucide-react";
import { TOPIC_STARTERS } from "../constants/conversation";

export function TopicStarterModal({ isOpen, onClose, onSelectTopic, disabled }) {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0e1422] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Choose a conversation topic"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Topic Starters</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close topic starters"
            className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4">
          Pick a topic and your partner will kick off the conversation out loud right away.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {TOPIC_STARTERS.map((topic) => (
            <button
              key={topic.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onSelectTopic(topic);
                onClose();
              }}
              className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left text-sm font-medium text-slate-100 hover:border-emerald-400/50 hover:bg-emerald-500/10 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              <span>{topic.label}</span>
              <span className="text-xs text-emerald-400">Start &rarr;</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
