import { useCallback, useEffect, useState } from "react";
import { pingHealth } from "../services/api";

const WAKING_THRESHOLD_MS = 1800;
const HEALTH_TIMEOUT_MS = 65000;

/**
 * Pings /api/health on startup and exposes a lightweight waking-up state
 * whenever the backend takes longer than ~1.8s (such as Render free-tier cold starts).
 */
export function useBackendWarmup() {
  const [phase, setPhase] = useState("checking"); // "checking" | "waking" | "ready" | "error"
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const runHealthCheck = useCallback(() => {
    const controller = new AbortController();
    const startedAt = Date.now();
    let settled = false;

    setPhase("checking");
    setElapsedSeconds(0);

    const wakingTimer = setTimeout(() => {
      if (!settled) {
        setPhase("waking");
      }
    }, WAKING_THRESHOLD_MS);

    const tickInterval = setInterval(() => {
      if (!settled) {
        setElapsedSeconds(Math.max(1, Math.floor((Date.now() - startedAt) / 1000)));
      }
    }, 1000);

    const timeoutTimer = setTimeout(() => {
      controller.abort();
    }, HEALTH_TIMEOUT_MS);

    pingHealth({ signal: controller.signal })
      .then(() => {
        settled = true;
        clearTimeout(wakingTimer);
        clearTimeout(timeoutTimer);
        clearInterval(tickInterval);
        setPhase("ready");
      })
      .catch((err) => {
        settled = true;
        clearTimeout(wakingTimer);
        clearTimeout(timeoutTimer);
        clearInterval(tickInterval);
        if (err?.name === "AbortError") {
          setPhase("error");
          return;
        }
        // Render may briefly return 502/503 while booting; surface gentle error state.
        setPhase("error");
      });

    return () => {
      settled = true;
      clearTimeout(wakingTimer);
      clearTimeout(timeoutTimer);
      clearInterval(tickInterval);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const cleanup = runHealthCheck();
    return cleanup;
  }, [runHealthCheck]);

  return {
    phase,
    isWaking: phase === "waking",
    isReady: phase === "ready",
    elapsedSeconds,
    retry: runHealthCheck,
  };
}
