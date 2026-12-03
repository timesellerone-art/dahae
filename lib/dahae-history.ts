"use client";

import { useEffect, useRef } from "react";

function markerState(): { dahaeView: true } {
  const current = window.history.state;
  const base = current !== null && typeof current === "object" ? (current as Record<string, unknown>) : {};
  return { ...base, dahaeView: true };
}

function exitState() {
  return { ...markerState(), dahaeExit: true };
}

function fillExitGuards() {
  const state = window.history.state as { dahaeHold?: number } | null;
  let held = typeof state?.dahaeHold === "number" ? state.dahaeHold : 0;
  while (held < 2) {
    held += 1;
    window.history.pushState({ ...exitState(), dahaeHold: held }, "");
  }
}

function sharedPrefix(prev: readonly string[], next: readonly string[]) {
  let index = 0;
  while (index < prev.length && index < next.length && prev[index] === next[index]) index += 1;
  return index;
}

export function useDahaeStack(layers: readonly string[], close: (id: string) => void, onConfirmExit?: () => void) {
  const layersRef = useRef(layers);
  const closeRef = useRef(close);
  const confirmRef = useRef(onConfirmExit);
  const owned = useRef<string[]>([]);
  const mute = useRef(0);
  const trapped = useRef(false);
  const armed = useRef(false);
  const armedAt = useRef(0);
  const armTimer = useRef(0);
  layersRef.current = layers;
  closeRef.current = close;
  confirmRef.current = onConfirmExit;
  const key = layers.join("\n");
  const confirmExit = Boolean(onConfirmExit);

  useEffect(() => {
    if (!confirmExit) return;
    fillExitGuards();
    trapped.current = true;
    return () => window.clearTimeout(armTimer.current);
  }, [confirmExit]);

  useEffect(() => {
    const onPop = () => {
      if (mute.current > 0) {
        mute.current -= 1;
        return;
      }
      const current = owned.current;
      if (current.length === 0) {
        if (!confirmRef.current || !trapped.current) return;
        if (armed.current) {
          if (Date.now() - armedAt.current < 700) {
            window.history.pushState({ ...exitState(), dahaeHold: 2 }, "");
            return;
          }
          armed.current = false;
          window.clearTimeout(armTimer.current);
          trapped.current = false;
          window.history.back();
          return;
        }
        armed.current = true;
        armedAt.current = Date.now();
        window.clearTimeout(armTimer.current);
        armTimer.current = window.setTimeout(() => {
          armed.current = false;
        }, 2000);
        confirmRef.current();
        window.history.pushState({ ...exitState(), dahaeHold: 2 }, "");
        return;
      }
      armed.current = false;
      window.clearTimeout(armTimer.current);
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
    if (next.length > 0) {
      armed.current = false;
      window.clearTimeout(armTimer.current);
    }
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
