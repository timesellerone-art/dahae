"use client";

import { useEffect, useState } from "react";

export function RollingHint({ hints, wrap = false }: { hints: readonly string[]; wrap?: boolean }) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let fade = 0;
    const timer = window.setInterval(() => {
      setVisible(false);
      fade = window.setTimeout(() => {
        setIndex((current) => (current + 1) % hints.length);
        setVisible(true);
      }, 280);
    }, 3800);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fade);
    };
  }, [hints.length]);

  return (
    <span aria-hidden className={`block transition-opacity duration-300 ${wrap ? "leading-tight break-keep" : "truncate"} ${visible ? "opacity-100" : "opacity-0"}`}>
      {hints[index]}
    </span>
  );
}
