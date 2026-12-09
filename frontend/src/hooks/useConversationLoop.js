import { useCallback, useEffect, useRef, useState } from "react";
import { sendChatTurn } from "../services/api";

const SILENCE_COMMIT_MS = 2000;
const RESTART_DELAY_MS = 150;
const MOBILE_RESTART_DELAY_MS = 350;
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function isMobileBrowser() {
  if (typeof navigator === "undefined") {
    return false;
  }
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
}

function getSpeechRecognitionConstructor() {
  if (typeof window === "undefined") {
    return null;
  }
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function createMessage(role, content, extra = {}) {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    role,
    content,
    timestamp: new Date().toISOString(),
    ...extra,
  };
}

/**
 * Orchestrates the hands-free phone-call voice loop:
 * Mic (Web Speech API) -> Silence detection -> /chat -> Base64 MP3 playback -> Auto-resume Mic.
 */
export function useConversationLoop({ selectedVoice, speechLang, conversationMode = "english" }) {
  const [status, setStatus] = useState("idle"); // "idle" | "listening" | "thinking" | "speaking"
  const [isCallActive, setIsCallActive] = useState(false);
  const [messages, setMessages] = useState([]);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [thinkingSeconds, setThinkingSeconds] = useState(0);
  const [error, setError] = useState(null);

  const speechSupported = Boolean(getSpeechRecognitionConstructor());

  // Refs synced for safe access inside async / browser event callbacks.
  const statusRef = useRef("idle");
  const isCallActiveRef = useRef(false);
  const selectedVoiceRef = useRef(selectedVoice);
  const speechLangRef = useRef(speechLang);
  const conversationModeRef = useRef(conversationMode);
  const messagesRef = useRef(messages);

  const recognitionRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioRef = useRef(null);
  const abortControllerRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const restartTimerRef = useRef(null);

  const finalTranscriptRef = useRef("");
  const interimTranscriptRef = useRef("");
  const isSubmittingRef = useRef(false);
  const audioCaptureRetriedRef = useRef(false);
  const micPermissionGrantedRef = useRef(false);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    speechLangRef.current = speechLang;
  }, [speechLang]);

  useEffect(() => {
    conversationModeRef.current = conversationMode;
  }, [conversationMode]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    let mounted = true;
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "microphone" })
        .then((permStatus) => {
          if (!mounted) {
            return;
          }
          micPermissionGrantedRef.current = permStatus.state === "granted";
          permStatus.onchange = () => {
            micPermissionGrantedRef.current = permStatus.state === "granted";
          };
        })
        .catch(() => {
          // Permissions API for microphone is not supported on all browsers.
        });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (status !== "thinking") {
      setThinkingSeconds(0);
      return;
    }
    setThinkingSeconds(0);
    const interval = setInterval(() => {
      setThinkingSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [status]);

  const updateStatus = useCallback((nextStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopMediaStream = useCallback(() => {
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup failures.
        }
      });
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearTimers();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.onspeechend = null;
      try {
        recognition.abort();
      } catch {
        // Ignore abort errors when recognition already stopped.
      }
    }
  }, [clearTimers]);

  const stopAudioPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore audio reset errors.
      }
    }
  }, []);

  const cancelInFlightRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const unlockAudioElement = useCallback(() => {
    if (typeof Audio === "undefined") {
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = "auto";
    }
    const audio = audioRef.current;
    // Prime playback inside the user's tap gesture so Android Chrome allows async reply audio.
    if (!audio.src || audio.paused) {
      const prevMuted = audio.muted;
      audio.muted = true;
      audio.src = SILENT_WAV_DATA_URI;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = prevMuted;
          })
          .catch(() => {
            audio.muted = prevMuted;
          });
      } else {
        audio.muted = prevMuted;
      }
    }
  }, []);

  const ensureMicrophonePermission = useCallback(async () => {
    if (!navigator?.mediaDevices?.getUserMedia) {
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
      },
    });
    // Release the MediaStream tracks immediately so Android SpeechRecognition
    // has exclusive hardware access to the microphone.
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore cleanup errors.
      }
    });
    micPermissionGrantedRef.current = true;
  }, []);

  const beginListeningRef = useRef(null);

  const playReplyAudio = useCallback(
    async (audioBase64, audioMimeType = "audio/mp3") => {
      stopRecognition();
      updateStatus("speaking");

      const audio = audioRef.current || new Audio();
      audioRef.current = audio;

      return new Promise((resolve) => {
        let settled = false;
        const finish = (resumeMic) => {
          if (settled) {
            return;
          }
          settled = true;
          audio.onended = null;
          audio.onerror = null;

          if (resumeMic && isCallActiveRef.current && statusRef.current === "speaking") {
            beginListeningRef.current?.();
          } else if (!isCallActiveRef.current) {
            updateStatus("idle");
          }
          resolve();
        };

        audio.onended = () => finish(true);
        audio.onerror = () => {
          setError("Could not play voice audio. Resuming microphone...");
          finish(true);
        };

        audio.muted = false;
        audio.src = `data:${audioMimeType};base64,${audioBase64}`;

        const playResult = audio.play();
        if (playResult && typeof playResult.catch === "function") {
          playResult.catch(() => {
            setError("Tap the orb to resume audio or start speaking.");
            finish(true);
          });
        }
      });
    },
    [stopRecognition, updateStatus]
  );

  const submitTurn = useCallback(
    async (rawText, { displayLabel = null } = {}) => {
      const cleaned = rawText.trim();
      if (!cleaned) {
        isSubmittingRef.current = false;
        if (isCallActiveRef.current) {
          beginListeningRef.current?.();
        }
        return;
      }

      isSubmittingRef.current = true;
      stopRecognition();
      stopAudioPlayback();
      cancelInFlightRequest();
      setError(null);
      setLiveTranscript("");

      const historySnapshot = messagesRef.current.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      const userEntry = createMessage("user", cleaned, {
        ...(displayLabel ? { topicLabel: displayLabel } : {}),
      });
      setMessages((prev) => {
        const next = [...prev, userEntry];
        messagesRef.current = next;
        return next;
      });

      updateStatus("thinking");
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const voiceForTurn = selectedVoiceRef.current;
        const modeForTurn = conversationModeRef.current;
        const data = await sendChatTurn({
          message: cleaned,
          history: historySnapshot,
          voice: voiceForTurn,
          mode: modeForTurn,
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          return;
        }

        const assistantEntry = createMessage("assistant", data.reply_text, {
          voice: voiceForTurn,
        });
        setMessages((prev) => {
          const next = [...prev, assistantEntry];
          messagesRef.current = next;
          return next;
        });

        isSubmittingRef.current = false;
        await playReplyAudio(data.audio_base64, data.audio_mime_type || "audio/mp3");
      } catch (err) {
        if (err?.name === "AbortError") {
          return;
        }
        setError(err?.message || "Failed to reach the conversation backend.");
        if (isCallActiveRef.current) {
          restartTimerRef.current = setTimeout(() => {
            if (isCallActiveRef.current) {
              beginListeningRef.current?.();
            }
          }, 600);
        } else {
          updateStatus("idle");
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        isSubmittingRef.current = false;
      }
    },
    [cancelInFlightRequest, playReplyAudio, stopAudioPlayback, stopRecognition, updateStatus]
  );

  const commitCurrentSpeech = useCallback(() => {
    if (isSubmittingRef.current) {
      return;
    }
    const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    if (!combined) {
      return;
    }
    submitTurn(combined);
  }, [submitTurn]);

  const beginListening = useCallback(() => {
    if (!isCallActiveRef.current) {
      updateStatus("idle");
      return;
    }

    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) {
      setError("Speech recognition isn't supported in this browser. Use the transcript drawer to type instead.");
      isCallActiveRef.current = false;
      setIsCallActive(false);
      updateStatus("idle");
      return;
    }

    stopRecognition();
    stopAudioPlayback();
    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    isSubmittingRef.current = false;
    setLiveTranscript("");
    updateStatus("listening");

    const mobile = isMobileBrowser();
    const recognition = new SpeechRecognition();
    recognition.lang = speechLangRef.current || "en-US";
    // Android Chrome's SpeechRecognition is far more reliable with continuous = false
    // and automatic restart on onend rather than continuous = true.
    recognition.continuous = !mobile;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      if (!isCallActiveRef.current || statusRef.current !== "listening") {
        return;
      }

      let finalText = "";
      let interimText = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || "";
        if (result.isFinal) {
          finalText += `${transcript} `;
        } else {
          interimText += `${transcript} `;
        }
      }

      finalTranscriptRef.current = finalText.trim();
      interimTranscriptRef.current = interimText.trim();

      const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
      setLiveTranscript(combined);

      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      if (combined) {
        silenceTimerRef.current = setTimeout(() => {
          commitCurrentSpeech();
        }, SILENCE_COMMIT_MS);
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error;
      if (code === "aborted" || code === "no-speech") {
        return;
      }

      if (code === "audio-capture" && !audioCaptureRetriedRef.current) {
        // Some Android devices reject concurrent SpeechRecognition while a MediaStream holds the mic.
        audioCaptureRetriedRef.current = true;
        stopMediaStream();
        stopRecognition();
        restartTimerRef.current = setTimeout(() => {
          if (isCallActiveRef.current) {
            beginListeningRef.current?.();
          }
        }, 200);
        return;
      }

      if (code === "not-allowed" || code === "service-not-allowed") {
        micPermissionGrantedRef.current = false;
        setError("Microphone permission denied. Allow Microphone in Chrome site settings and Google app permissions.");
        isCallActiveRef.current = false;
        setIsCallActive(false);
        stopMediaStream();
        stopRecognition();
        updateStatus("idle");
        return;
      }

      if (code === "network") {
        setError("Speech recognition network error. Check your internet connection and try again.");
        isCallActiveRef.current = false;
        setIsCallActive(false);
        stopRecognition();
        updateStatus("idle");
        return;
      }

      if (code === "language-not-supported") {
        setError(`Mic language (${speechLangRef.current}) is not supported on this device. Switching to en-US...`);
        speechLangRef.current = "en-US";
        return;
      }

      setError(`Speech recognition error (${code || "unknown"}). Retrying...`);
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      if (!isCallActiveRef.current || statusRef.current !== "listening") {
        return;
      }

      const pendingText = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
      if (pendingText && !isSubmittingRef.current) {
        commitCurrentSpeech();
        return;
      }

      // Keep hands-free loop alive if browser stopped recognition after silence.
      const restartDelay = isMobileBrowser() ? MOBILE_RESTART_DELAY_MS : RESTART_DELAY_MS;
      restartTimerRef.current = setTimeout(() => {
        if (isCallActiveRef.current && statusRef.current === "listening") {
          beginListeningRef.current?.();
        }
      }, restartDelay);
    };

    try {
      recognition.start();
    } catch {
      restartTimerRef.current = setTimeout(() => {
        if (isCallActiveRef.current && statusRef.current === "listening") {
          beginListeningRef.current?.();
        }
      }, 250);
    }
  }, [commitCurrentSpeech, stopAudioPlayback, stopMediaStream, stopRecognition, updateStatus]);

  useEffect(() => {
    beginListeningRef.current = beginListening;
  }, [beginListening]);

  const startConversation = useCallback(async () => {
    setError(null);
    audioCaptureRetriedRef.current = false;
    unlockAudioElement();

    if (!getSpeechRecognitionConstructor()) {
      setError("Web Speech API isn't supported in this browser. Open the transcript drawer to chat via text.");
      return;
    }

    // If mic permission is already granted, start SpeechRecognition synchronously
    // inside the user's tap gesture so Android Chrome doesn't drop audio focus.
    if (!micPermissionGrantedRef.current) {
      try {
        await ensureMicrophonePermission();
      } catch (err) {
        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
          const msg = String(err?.message || "").toLowerCase();
          if (msg.includes("system")) {
            setError(
              "System Microphone permission blocked for your browser. Open System Settings -> Privacy & Security -> Microphone and enable your browser, then reload."
            );
          } else {
            setError(
              "Microphone permission blocked. Click the site settings icon in your browser address bar, set Microphone to Allow, and reload."
            );
          }
          return;
        }
        // Continue cleanly if getUserMedia constraints aren't supported; SpeechRecognition requests mic itself.
      }
    }

    isCallActiveRef.current = true;
    setIsCallActive(true);
    beginListening();
  }, [beginListening, ensureMicrophonePermission, unlockAudioElement]);

  const endConversation = useCallback(() => {
    isCallActiveRef.current = false;
    setIsCallActive(false);
    isSubmittingRef.current = false;
    finalTranscriptRef.current = "";
    interimTranscriptRef.current = "";
    setLiveTranscript("");
    cancelInFlightRequest();
    stopRecognition();
    stopAudioPlayback();
    stopMediaStream();
    updateStatus("idle");
  }, [cancelInFlightRequest, stopAudioPlayback, stopMediaStream, stopRecognition, updateStatus]);

  const handleOrbPress = useCallback(() => {
    if (!isCallActiveRef.current || statusRef.current === "idle") {
      startConversation();
      return;
    }

    if (statusRef.current === "speaking") {
      // Interrupt AI speech immediately and open microphone for the user's turn.
      stopAudioPlayback();
      beginListening();
      return;
    }

    if (statusRef.current === "thinking") {
      // Abort pending reply and let the user speak immediately.
      cancelInFlightRequest();
      isSubmittingRef.current = false;
      beginListening();
      return;
    }

    if (statusRef.current === "listening") {
      const pending = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
      if (pending) {
        commitCurrentSpeech();
      }
    }
  }, [beginListening, cancelInFlightRequest, commitCurrentSpeech, startConversation, stopAudioPlayback]);

  const triggerTopicStarter = useCallback(
    async (topic) => {
      unlockAudioElement();
      if (!isCallActiveRef.current && getSpeechRecognitionConstructor()) {
        let micReady = true;
        if (!micPermissionGrantedRef.current) {
          try {
            await ensureMicrophonePermission();
          } catch (err) {
            if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
              micReady = false;
            }
          }
        }
        if (micReady) {
          isCallActiveRef.current = true;
          setIsCallActive(true);
        }
      }
      await submitTurn(topic.prompt, { displayLabel: topic.label });
    },
    [ensureMicrophonePermission, submitTurn, unlockAudioElement]
  );

  const sendManualMessage = useCallback(
    async (text) => {
      unlockAudioElement();
      await submitTurn(text);
    },
    [submitTurn, unlockAudioElement]
  );

  const clearConversation = useCallback(() => {
    setMessages([]);
    messagesRef.current = [];
    setError(null);
  }, []);

  // Restart recognition smoothly when user changes speech recognition language mid-listen.
  useEffect(() => {
    if (isCallActiveRef.current && statusRef.current === "listening") {
      beginListening();
    }
  }, [speechLang, beginListening]);

  useEffect(() => {
    return () => {
      isCallActiveRef.current = false;
      cancelInFlightRequest();
      stopRecognition();
      stopAudioPlayback();
      stopMediaStream();
    };
  }, [cancelInFlightRequest, stopAudioPlayback, stopMediaStream, stopRecognition]);

  return {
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
    dismissError: () => setError(null),
  };
}
