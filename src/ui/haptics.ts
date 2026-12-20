import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticKind = 'tap' | 'selection' | 'success' | 'longPress';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  selection: 5,
  success: [8, 24, 12],
  longPress: [12, 18, 8],
};

/** Use the platform's lightweight vibration when a touch device supports it. */
export function haptic(kind: HapticKind = 'tap') {
  if (Capacitor.isNativePlatform()) {
    const feedback = kind === 'success'
      ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: kind === 'longPress' ? ImpactStyle.Medium : ImpactStyle.Light });
    void feedback.catch(() => {});
    return;
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (typeof window !== 'undefined' && window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) return;
  navigator.vibrate(PATTERNS[kind]);
}
