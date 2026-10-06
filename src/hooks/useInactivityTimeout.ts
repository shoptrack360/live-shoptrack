/**
 * useInactivityTimeout
 *
 * Calls `onTimeout` after `timeoutMs` of user inactivity (no mouse move,
 * keydown, touchstart, or click). Resets the timer on any of those events.
 *
 * Only active when `enabled` is true — pass `false` to disable for demo
 * sessions or when the user is already logged out.
 *
 * Shows a 60-second warning before the timeout fires so the user can tap
 * the screen to stay logged in. The warning state is exposed via the
 * returned `warningSecs` value (null = no warning active).
 */

import { useEffect, useRef, useState, useCallback } from 'react';

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'click',
  'scroll',
] as const;

const WARNING_LEAD_MS = 60_000; // show warning 60 s before timeout

interface UseInactivityTimeoutOptions {
  timeoutMs: number;
  onTimeout: () => void;
  enabled: boolean;
}

export function useInactivityTimeout({
  timeoutMs,
  onTimeout,
  enabled,
}: UseInactivityTimeoutOptions): {
  warningSecs: number | null;
  resetTimer: () => void;
} {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [warningSecs, setWarningSecs] = useState<number | null>(null);

  const clearAll = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (warningRef.current) clearTimeout(warningRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    timeoutRef.current = null;
    warningRef.current = null;
    intervalRef.current = null;
    setWarningSecs(null);
  }, []);

  const startTimer = useCallback(() => {
    clearAll();
    if (!enabled) return;

    // Warning fires WARNING_LEAD_MS before the timeout
    const warningDelay = timeoutMs - WARNING_LEAD_MS;

    if (warningDelay > 0) {
      warningRef.current = setTimeout(() => {
        // Start countdown display
        let secs = Math.round(WARNING_LEAD_MS / 1000);
        setWarningSecs(secs);
        intervalRef.current = setInterval(() => {
          secs -= 1;
          if (secs <= 0) {
            if (intervalRef.current) clearInterval(intervalRef.current);
            setWarningSecs(null);
          } else {
            setWarningSecs(secs);
          }
        }, 1000);
      }, warningDelay);
    }

    timeoutRef.current = setTimeout(() => {
      clearAll();
      onTimeout();
    }, timeoutMs);
  }, [enabled, timeoutMs, onTimeout, clearAll]);

  const resetTimer = useCallback(() => {
    startTimer();
  }, [startTimer]);

  useEffect(() => {
    if (!enabled) {
      clearAll();
      return;
    }

    startTimer();

    const handleActivity = () => {
      // Only reset if we're not already in the warning window — once the
      // warning is showing, any activity dismisses it and resets the full timer.
      startTimer();
    };

    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, handleActivity, { passive: true })
    );

    return () => {
      clearAll();
      ACTIVITY_EVENTS.forEach((evt) =>
        window.removeEventListener(evt, handleActivity)
      );
    };
  }, [enabled, startTimer, clearAll]);

  return { warningSecs, resetTimer };
}
