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

export function DahaeHistory() {
  const router = useRouter();
  const routerRef = useRef(router);
  const exitArmedRef = useRef(false);
  const exitTimerRef = useRef(0);
  routerRef.current = router;

  useEffect(() => {
    window.history.replaceState({ dahaeBase: true }, "");
    window.history.pushState({ dahaeGuard: true }, "");

    const onPop = () => {
      const layers = registeredLayers.current;
      const state = window.history.state as { dahaeBase?: boolean; dahaeGuard?: boolean } | null;
      if (layers.length > 0) {
        window.clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        for (const id of [...layers].reverse()) registeredClose.current(id);
        if (!state?.dahaeGuard) window.history.pushState({ dahaeGuard: true }, "");
        return;
      }
      if (state?.dahaeGuard || window.location.pathname !== "/") {
        window.clearTimeout(exitTimerRef.current);
        exitArmedRef.current = false;
        if (window.location.pathname !== "/") routerRef.current.replace("/");
        if (!state?.dahaeGuard) window.history.pushState({ dahaeGuard: true }, "");
        return;
      }
      if (!exitArmedRef.current) {
        registeredConfirm.current();
        exitArmedRef.current = true;
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = window.setTimeout(() => {
          exitArmedRef.current = false;
          window.history.pushState({ dahaeGuard: true }, "");
        }, 2500);
        return;
      }
    };

    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  return null;
}
