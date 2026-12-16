import { create } from "zustand";
import { useCallback } from "react";

const drafts = create<Map<string | null, string>>(() => new Map());
type Change = string | ((previous: string) => string);
export function changeDraft(id: string | null, change: Change) {
  drafts.setState((previous) => {
    const copy = new Map(previous);
    const value =
      typeof change === "function" ? change(copy.get(id) ?? "") : change;
    if (value) copy.set(id, value);
    else copy.delete(id);
    return copy;
  }, true);
}
export function useDraft(id: string | null) {
  const value = drafts((d) => d.get(id) ?? "");
  const update = useCallback((change: Change) => changeDraft(id, change), [id]);
  return [value, update] as const;
}

export function clearDrafts() {
  drafts.setState(new Map(), true);
}
