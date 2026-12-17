import { useEffect, useRef, useState } from "react";
import { difference, sample } from "./difference";

export const ROLLING_VISION_MS = 60_000;
const SAMPLE_MS = 1000;

/** Compare two coarse samples. Erase the older sample immediately and the last on stop. */
export function rollingComparison() {
  let previous: Uint8Array | undefined;
  return {
    observe(frame: Uint8Array) {
      const old = previous;
      previous = frame;
      try {
        return old ? difference(old, frame) : null;
      } finally {
        old?.fill(0);
      }
    },
    clear() {
      previous?.fill(0);
      previous = undefined;
    },
  };
}

/** Local change detection only; never serializes/transmits images or emits an action. */
export function RollingVision({
  video,
  deadline,
  stop,
}: {
  video: { readonly current: HTMLVideoElement | null };
  deadline: number;
  stop: () => void;
}) {
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const [change, setChange] = useState<number | null>(null);
  useEffect(() => {
    const comparison = rollingComparison();
    const expiration = setTimeout(() => stopRef.current(), Math.max(0, deadline - performance.now()));
    const timer = setInterval(() => {
      if (document.hidden || performance.now() >= deadline) {
        stopRef.current();
        return;
      }
      const el = video.current;
      if (!el || el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        comparison.clear();
        setChange(null);
        return;
      }
      try {
        setChange(comparison.observe(sample(el)));
      } catch {
        stopRef.current();
      }
    }, SAMPLE_MS);
    return () => {
      clearTimeout(expiration);
      clearInterval(timer);
      comparison.clear();
    };
  }, [video, deadline]);
  return (
    <div>
      <strong role="status">● LIVE · Local observation · 60-second limit</strong>
      <p>
        {change === null
          ? "Waiting for two usable frames."
          : `${(100 * change).toFixed(1)}% of sampled pixels changed since the previous sample.`}
        {" "}Reports visual change only, not what is on screen.
      </p>
    </div>
  );
}
