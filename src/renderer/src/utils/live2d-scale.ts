/**
 * Idempotent Live2D kScale resolution.
 *
 * The backend config carries a RAW kScale; the client applies a viewport
 * factor (1.45 mobile / 2 desktop) exactly once to get the applied scale
 * the SDK consumes. Callers that toggle unrelated flags feed the current
 * (already inflated) modelInfo back into setModelInfo, so the raw value
 * must travel alongside the applied one (`rawKScale`) — otherwise every
 * toggle multiplies the scale again and the model grows exponentially.
 */

export const KSCALE_MIN = 0.5;
export const KSCALE_MAX = 4.5;
export const KSCALE_DEFAULT_RAW = 0.5;

export function clampKScale(value: number): number {
  if (!Number.isFinite(value)) return KSCALE_DEFAULT_RAW;
  return Math.min(KSCALE_MAX, Math.max(KSCALE_MIN, value));
}

export function kScaleFactorForWidth(viewportWidth: number): number {
  return viewportWidth < 768 ? 1.45 : 2;
}

export interface ResolvedKScale {
  /** Raw config value, persisted so re-entry never re-inflates. */
  rawKScale: number;
  /** Applied scale consumed by the SDK (raw * factor, clamped). */
  kScale: number;
}

/**
 * Resolve raw + applied scale from an incoming model-info-like object.
 * - Fresh config (no rawKScale): `kScale` is the raw value.
 * - Feedback of current state (rawKScale present): raw wins, the factor
 *   is re-applied to the same raw value, so repeated calls are stable
 *   even if the viewport crossed the mobile breakpoint meanwhile.
 */
export function resolveKScale(
  info: { kScale?: number | string; rawKScale?: number | string },
  viewportWidth: number,
): ResolvedKScale {
  const rawCandidate = Number(info.rawKScale);
  const rawKScale =
    Number.isFinite(rawCandidate) && rawCandidate > 0
      ? rawCandidate
      : Number(info.kScale) > 0
        ? Number(info.kScale)
        : KSCALE_DEFAULT_RAW;
  return {
    rawKScale,
    kScale: clampKScale(rawKScale * kScaleFactorForWidth(viewportWidth)),
  };
}
