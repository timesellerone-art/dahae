"use client";

import { useEffect } from "react";
import { warmVoices } from "@/lib/speech";

export function PwaRegister() {
  useEffect(() => {
    warmVoices();
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
