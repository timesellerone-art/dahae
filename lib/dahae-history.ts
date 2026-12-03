"use client";

import { useEffect, useRef } from "react";

function markerState(): { dahaeView: true } {
  const current = window.history.state;
  const base = current !== null && typeof current === "object" ? (current as Record<string, unknown>) : {};
  return { ...base, dahaeView: true };
}

function sharedPrefix(prev: readonly string[], next: readonly string[]) {
  let index = 0;
  while (index < prev.length && index < next.length && prev[index] === next[index]) index += 1;
  return index;
}

export function useDahaeStack(layers: readonly string[], close: (id: string) => void) {
  const layersRef = useRef(layers);
  const closeRef = useRef(close);
  const owned = useRef<string[]>([]);
  const mute = useRef(0);
  layersRef.current = layers;
  closeRef.current = close;
  const key = layers.join("\n");

  useEffect(() => {
    const onPop = () => {
      if (mute.current > 0) {
        mute.current -= 1;
        return;
      }
      const current = owned.current;
      if (current.length === 0) return;
      const top = current[current.length - 1];
      owned.current = current.slice(0, -1);
      mute.current += 1;
      closeRef.current(top);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const next = layersRef.current.slice();
    if (mute.current > 0) {
      mute.current -= 1;
      owned.current = next;
      return;
    }
    const prev = owned.current;
    if (prev.join("\n") === next.join("\n")) return;
    owned.current = next;
    const keep = sharedPrefix(prev, next);
    const remove = prev.length - keep;
    const add = next.length - keep;
    if (remove === 0) {
      for (let index = 0; index < add; index += 1) window.history.pushState(markerState(), "");
      return;
    }
    if (add === 0) {
      mute.current += 1;
      window.history.go(-remove);
      return;
    }
    window.history.replaceState(markerState(), "");
    if (add === remove) return;
    if (add > remove) {
      for (let index = 0; index < add - remove; index += 1) window.history.pushState(markerState(), "");
      return;
    }
    mute.current += 1;
    window.history.go(-(remove - add));
  }, [key]);
}
