"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const registeredLayers = { current: [] as string[] };
const registeredClose = { current: (_id: string) => {} };
const registeredConfirm = { current: () => {} };
let activeOwner: object | null = null;

export function useDahaeStack(layers: readonly string[], close: (id: string) => void, onConfirmExit?: () => void) {
  const owner = useRef({});
  const layersRef = useRef(layers);
  const closeRef = useRef(close);
  const confirmRef = useRef(onConfirmExit);
  layersRef.current = layers;
  closeRef.current = close;
  confirmRef.current = onConfirmExit;
  const key = layers.join("\n");

  useEffect(() => {
    const token = owner.current;
    activeOwner = token;
    registeredLayers.current = layersRef.current.filter((id) => id !== "tab");
    registeredClose.current = (id: string) => {
      if (activeOwner !== token) return;
      closeRef.current(id);
    };
    if (confirmRef.current) {
      registeredConfirm.current = () => {
        if (activeOwner !== token) return;
        confirmRef.current?.();
      };
    }
    return () => {
      if (activeOwner !== token) return;
      activeOwner = null;
      registeredLayers.current = [];
      registeredClose.current = () => {};
      registeredConfirm.current = () => {};
    };
  }, [key]);
}

type Hist = { dahaeGuard?: boolean; __NA?: boolean };

// Next.js reloads the document when a popped entry has no __NA flag.
// On the launch entry that reload closes the standalone app. On a later entry it
// remounts this component, which used to push a fresh guard and reset the exit arm.
function markedGuard(): Hist {
  const current = (window.history.state ?? {}) as Hist;
  return { ...current, dahaeGuard: true };
}

function historyIndex(): number | null {
  const nav = (window as Window & { navigation?: { currentEntry?: { index?: number } | null } }).navigation;
  const index = nav?.currentEntry?.index;
  return typeof index === "number" && index >= 0 ? index : null;
}

function atBase(): boolean {
  const index = historyIndex();
  if (index !== null) return index <= 0;
  return !(window.history.state as Hist | null)?.dahaeGuard;
}

function ensureInitialGuard() {
  if ((window.history.state as Hist | null)?.dahaeGuard) return;
  const index = historyIndex();
  if (index !== null && index > 0) return;
  window.history.pushState(markedGuard(), "");
}

function restoreGuardIfBase() {
  if (atBase()) window.history.pushState(markedGuard(), "");
}

export function DahaeHistory() {
  const router = useRouter();
  const routerRef = useRef(router);
  const exitArmedRef = useRef(false);
  const exitTimerRef = useRef(0);
  routerRef.current = router;

  useEffect(() => {
    ensureInitialGuard();

    const onPop = (event: PopStateEvent) => {
      const state = window.history.state as Hist | null;
      if (state && state.__NA !== true) {
        event.stopImmediatePropagation();
        routerRef.current.replace(window.location.pathname + window.location.search);
      }
      const layers = registeredLayers.current;
      if (layers.length > 0) {
        window.clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        for (const id of [...layers].reverse()) registeredClose.current(id);
        restoreGuardIfBase();
        return;
      }
      if (window.location.pathname !== "/") {
        window.clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        routerRef.current.replace("/");
        restoreGuardIfBase();
        return;
      }
      if (!atBase()) {
        window.clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        return;
      }
      if (!exitArmedRef.current) {
        registeredConfirm.current();
        exitArmedRef.current = true;
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = window.setTimeout(() => {
          exitArmedRef.current = false;
          if (atBase() && window.location.pathname === "/") window.history.pushState(markedGuard(), "");
        }, 2500);
      }
    };

    window.addEventListener("popstate", onPop, true);
    const retry = window.setTimeout(ensureInitialGuard, 0);
    return () => {
      window.removeEventListener("popstate", onPop, true);
      window.clearTimeout(retry);
      window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  return null;
}
