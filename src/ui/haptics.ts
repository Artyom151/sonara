import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticKind =
  | 'tap'
  | 'playback'
  | 'selection'
  | 'toggle'
  | 'like'
  | 'unlike'
  | 'success'
  | 'warning'
  | 'error'
  | 'snap'
  | 'longPress';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  playback: [14, 24, 10],
  selection: 6,
  toggle: [9, 18, 7],
  like: [10, 22, 16],
  unlike: 7,
  success: [10, 28, 16, 20, 12],
  warning: [18, 36, 18],
  error: [22, 32, 22, 32, 14],
  snap: [6, 14, 12],
  longPress: [14, 22, 10],
};

const throttledAt = new Map<string, number>();

/** Use the platform's tailored tactile vibration pattern when a touch device supports it. */
export function haptic(kind: HapticKind = 'tap') {
  if (Capacitor.isNativePlatform()) {
    const feedback = kind === 'success'
      ? Haptics.notification({ type: NotificationType.Success })
      : kind === 'warning'
        ? Haptics.notification({ type: NotificationType.Warning })
        : kind === 'error'
          ? Haptics.notification({ type: NotificationType.Error })
          : kind === 'selection'
            ? Haptics.selectionStart().then(() => Haptics.selectionChanged()).finally(() => Haptics.selectionEnd())
            : Haptics.impact({
                style: kind === 'longPress' || kind === 'like'
                  ? ImpactStyle.Heavy
                  : kind === 'playback' || kind === 'toggle' || kind === 'snap'
                    ? ImpactStyle.Medium
                    : ImpactStyle.Light,
              });
    void feedback.catch(() => {});
    return;
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (typeof window !== 'undefined' && window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) return;
  navigator.vibrate(PATTERNS[kind]);
}

/** Emit a rate-limited haptic pulse for continuous scrubbers, sliders, and drag gestures. */
export function hapticThrottle(kind: HapticKind = 'selection', ms = 45, key: string = kind) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = throttledAt.get(key) ?? -Infinity;
  if (now - prev < ms) return false;
  throttledAt.set(key, now);
  haptic(kind);
  return true;
}
