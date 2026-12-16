// End a single foreground utterance after sustained sound then a quiet interval.
export function voiceGate(start: number) {
  let sound = 0,
    last = start,
    heard = false;
  return (samples: Uint8Array, now: number) => {
    const rms = Math.sqrt(
      samples.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) /
        samples.length,
    );
    if (rms > 0.025) {
      last = now;
      if (++sound >= 3) heard = true;
    } else sound = 0;
    if (heard && (now - last >= 1000 || now - start >= 30000)) return "submit";
    if (now - start >= 30000) return "discard";
    return "listen";
  };
}
