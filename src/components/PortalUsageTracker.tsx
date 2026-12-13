import { useEffect, useRef } from 'react';
import { apiFetch } from '../lib/api';
import { getDhakaDateStr } from '../lib/dhakaTime';
import { isTourDemoActive } from '../tour/demoInterceptor';

export const IN_APP_IDLE_LIMIT_MS = 2 * 60 * 1000; // 2 minutes
export const IN_APP_HEARTBEAT_INTERVAL_MS = 30 * 1000; // 30 seconds

export function shouldCountUsageTick(params: {
  visibilityState: DocumentVisibilityState | 'visible' | 'hidden';
  nowMs: number;
  lastActivityMs: number;
  idleLimitMs?: number;
}): boolean {
  if (params.visibilityState !== 'visible') return false;
  const idleLimit = params.idleLimitMs ?? IN_APP_IDLE_LIMIT_MS;
  return params.nowMs - params.lastActivityMs < idleLimit;
}

export default function PortalUsageTracker() {
  const lastActivityRef = useRef<number>(Date.now());
  const pendingSecondsRef = useRef<number>(0);

  useEffect(() => {
    let lastTouchRecorded = 0;
    const markActivity = () => {
      const now = Date.now();
      if (now - lastTouchRecorded >= 1000) {
        lastTouchRecorded = now;
        lastActivityRef.current = now;
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const ev of activityEvents) {
      window.addEventListener(ev, markActivity, { passive: true });
    }

    const flushHeartbeat = (useKeepalive = false) => {
      if (isTourDemoActive()) return;
      const delta = Math.min(120, Math.round(pendingSecondsRef.current));
      if (delta < 3) return;
      pendingSecondsRef.current = 0;
      const payload = JSON.stringify({
        sessionDate: getDhakaDateStr(0),
        deltaSeconds: delta,
      });

      if (useKeepalive) {
        const token = localStorage.getItem('kotbari_auth_token');
        fetch('/api/my-time/usage-heartbeat', {
          method: 'POST',
          keepalive: true,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: payload,
        }).catch(() => {});
        return;
      }

      apiFetch('/api/my-time/usage-heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }).catch(() => {});
    };

    // 1-second lightweight accumulator guarded by Page Visibility + 2-minute idle check
    const tickTimer = window.setInterval(() => {
      if (isTourDemoActive()) return;
      if (
        shouldCountUsageTick({
          visibilityState: document.visibilityState,
          nowMs: Date.now(),
          lastActivityMs: lastActivityRef.current,
        })
      ) {
        pendingSecondsRef.current += 1;
      }
    }, 1000);

    const flushTimer = window.setInterval(() => {
      if (!isTourDemoActive() && document.visibilityState === 'visible' && pendingSecondsRef.current >= 5) {
        flushHeartbeat(false);
      }
    }, IN_APP_HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushHeartbeat(true);
      } else {
        lastActivityRef.current = Date.now();
      }
    };

    const handlePageHide = () => {
      flushHeartbeat(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(flushTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      for (const ev of activityEvents) {
        window.removeEventListener(ev, markActivity);
      }
      flushHeartbeat(true);
    };
  }, []);

  return null;
}
