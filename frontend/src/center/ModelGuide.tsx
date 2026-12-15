import { useEffect, useState } from "react";
import { fetchRecommendedModel } from "../lib/api";
export function ModelGuide({ ram }: { ram?: number }) {
  const [suggestion, set] = useState<{ model: string; reason: string }>();
  useEffect(() => {
    fetchRecommendedModel()
      .then(set)
      .catch(() => {});
  }, []);
  return (
    <>
      {suggestion?.model && (
        <p>
          Provider recommendation · {suggestion.model} · {suggestion.reason}
        </p>
      )}
      {ram && (
        <p>
          RAM starting point ·{" "}
          {ram < 8
            ? "Try a sub-2B quantized model"
            : ram < 16
              ? "Try a quantized 2–4B model"
              : "Start with a quantized 4–8B model"}
          . Check free memory and context size before loading. This estimate
          uses system RAM only.
        </p>
      )}
    </>
  );
}
