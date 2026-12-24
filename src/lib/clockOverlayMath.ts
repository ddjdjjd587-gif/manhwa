/**
 * Pure math helpers for code-rendered analog clock overlays.
 * Ensures exact hand positioning for timestamps like "23:49", "00:00", "03:15", or "12:30:45".
 */
export interface AnalogClockAngles {
  hours: number;
  minutes: number;
  seconds: number;
  hasSeconds: boolean;
  hourDeg: number;
  minuteDeg: number;
  secondDeg: number;
  formattedTime: string;
}

export function computeAnalogClockAngles(rawTimestamp?: string): AnalogClockAngles {
  const src = (rawTimestamp || "23:49").trim();
  const m = src.match(/(\d{1,2})\s*[:：]\s*(\d{2})(?:\s*[:：]\s*(\d{2}))?/);
  const rawH = m ? Number(m[1]) : 23;
  const rawM = m ? Number(m[2]) : 49;
  const hasSeconds = Boolean(m && typeof m[3] === "string");
  const rawS = hasSeconds ? Number(m![3]) : 0;

  const hours = Number.isFinite(rawH) ? Math.max(0, Math.min(23, rawH)) : 0;
  const minutes = Number.isFinite(rawM) ? Math.max(0, Math.min(59, rawM)) : 0;
  const seconds = Number.isFinite(rawS) ? Math.max(0, Math.min(59, rawS)) : 0;

  const hour12 = hours % 12;
  const secondDeg = seconds * 6;
  const minuteDeg = minutes * 6 + seconds * 0.1;
  const hourDeg = hour12 * 30 + minutes * 0.5 + seconds * (0.5 / 60);

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return {
    hours,
    minutes,
    seconds,
    hasSeconds,
    hourDeg,
    minuteDeg,
    secondDeg,
    formattedTime: hasSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`,
  };
}
