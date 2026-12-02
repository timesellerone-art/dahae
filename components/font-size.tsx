"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";

const KEY = "dahae-font";
const listeners = new Set<() => void>();

function readLarge() {
  try {
    return localStorage.getItem(KEY) === "lg";
  } catch {
    return false;
  }
}

function applyFont(large: boolean) {
  document.documentElement.dataset.font = large ? "lg" : "md";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return readLarge();
}

function getServerSnapshot() {
  return false;
}

function emit() {
  applyFont(readLarge());
  listeners.forEach((listener) => listener());
}

const FontSizeContext = createContext({
  large: false,
  toggle: () => {},
});

export function FontSizeProvider({ children }: { children: React.ReactNode }) {
  const large = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    applyFont(readLarge());
  }, []);

  const toggle = () => {
    localStorage.setItem(KEY, readLarge() ? "md" : "lg");
    emit();
  };

  return <FontSizeContext.Provider value={{ large, toggle }}>{children}</FontSizeContext.Provider>;
}

export function useFontSize() {
  return useContext(FontSizeContext);
}
