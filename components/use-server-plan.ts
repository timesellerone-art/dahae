"use client";

import { useEffect } from "react";
import { refreshAccount } from "@/lib/remain";

export function useServerPlan() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshAccount();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
}
