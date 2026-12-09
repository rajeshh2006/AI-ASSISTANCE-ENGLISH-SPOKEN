import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps the mobile screen awake via the Screen Wake Lock API while `enabled` is true.
 * Automatically re-acquires the lock when the user returns to the foreground tab.
 */
export function useWakeLock(enabled) {
  const sentinelRef = useRef(null);
  const [isActive, setIsActive] = useState(false);
  const isSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;

  const releaseWakeLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors if already released by the browser.
      }
    }
    setIsActive(false);
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!isSupported || !enabled || document.visibilityState !== "visible") {
      return;
    }
    if (sentinelRef.current && !sentinelRef.current.released) {
      setIsActive(true);
      return;
    }

    try {
      const sentinel = await navigator.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      setIsActive(true);

      sentinel.addEventListener("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setIsActive(false);
        }
      });
    } catch {
      setIsActive(false);
    }
  }, [enabled, isSupported]);

  useEffect(() => {
    if (enabled) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
  }, [enabled, requestWakeLock, releaseWakeLock]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (enabled && document.visibilityState === "visible") {
        requestWakeLock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      releaseWakeLock();
    };
  }, [enabled, requestWakeLock, releaseWakeLock]);

  return {
    isSupported,
    isActive,
  };
}
