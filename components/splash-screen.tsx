"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

const HOLD_MS = 2300;
const FADE_MS = 500;

export function SplashScreen({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"hold" | "leave" | "done">("hold");

  useEffect(() => {
    const hold = window.setTimeout(() => setPhase("leave"), HOLD_MS);
    return () => window.clearTimeout(hold);
  }, []);

  useEffect(() => {
    if (phase !== "leave") return;
    const gone = window.setTimeout(() => setPhase("done"), FADE_MS);
    return () => window.clearTimeout(gone);
  }, [phase]);

  return (
    <>
      <div className={phase === "hold" ? "opacity-0" : "opacity-100 transition-opacity duration-500 ease-out"}>{children}</div>
      {phase === "done" ? null : (
        <motion.div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#020504]"
          animate={{ opacity: phase === "leave" ? 0 : 1 }}
          transition={{ duration: phase === "leave" ? 0.5 : 0, ease: "easeOut" }}
          style={{ pointerEvents: phase === "leave" ? "none" : "auto" }}
          aria-hidden={phase === "leave"}
        >
          <div className="relative flex flex-col items-center">
            <div className="relative flex h-[240px] w-[240px] items-center justify-center">
              <motion.div
                aria-hidden
                className="pointer-events-none absolute h-[320px] w-[320px] rounded-full"
                style={{
                  background:
                    "radial-gradient(circle, rgba(110,231,183,0.42) 0%, rgba(16,140,100,0.16) 42%, transparent 70%)",
                }}
                initial={{ scale: 0.45, opacity: 0 }}
                animate={{ scale: [0.45, 1.35, 1.08], opacity: [0, 0.9, 0.42] }}
                transition={{ duration: 1.45, ease: "easeOut" }}
              />
              <motion.div
                aria-hidden
                className="pointer-events-none absolute h-[240px] w-[240px] rounded-full border border-[#7CE0C3]/35"
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: [0.72, 1.85], opacity: [0.5, 0] }}
                transition={{ duration: 1.25, ease: "easeOut", delay: 0.12 }}
              />
              <motion.div
                initial={{ scale: 0.3, filter: "blur(12px)" }}
                animate={{ scale: [0.3, 1.1, 1], filter: ["blur(12px)", "blur(0px)", "blur(0px)"] }}
                transition={{ duration: 0.25, times: [0, 0.58, 1], ease: [0.16, 0.84, 0.3, 1] }}
                className="relative"
              >
                <Image
                  src="/images/orba-symbol.png"
                  alt="ORBA"
                  width={240}
                  height={240}
                  priority
                  className="h-[240px] w-[240px]"
                  style={{
                    maskImage: "radial-gradient(circle, #000 62%, transparent 76%)",
                    WebkitMaskImage: "radial-gradient(circle, #000 62%, transparent 76%)",
                  }}
                />
              </motion.div>
              <motion.span
                aria-hidden
                className="pointer-events-none absolute bottom-3 text-[13px] text-white drop-shadow-[0_0_8px_rgba(124,224,195,0.9)]"
                initial={{ opacity: 0, scale: 0.2 }}
                animate={{ opacity: [0, 1, 0], scale: [0.2, 1.35, 0.85] }}
                transition={{ delay: 1.1, duration: 0.42, times: [0, 0.28, 1], ease: "easeOut" }}
              >
                ✦
              </motion.span>
            </div>
            <motion.p
              initial={{ opacity: 0, y: 12, letterSpacing: "0.45em" }}
              animate={{ opacity: 1, y: 0, letterSpacing: "0.22em" }}
              transition={{ delay: 0.8, duration: 0.65, ease: "easeOut" }}
              className="mt-7 text-center text-[13px] font-medium text-white"
            >
              세상의 모든 지식
            </motion.p>
            <motion.div
              aria-hidden
              className="mt-3 h-[1px] w-[80px] origin-center bg-gradient-to-r from-transparent via-[#7CE0C3]/50 to-transparent"
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ delay: 0.9, duration: 0.55, ease: "easeOut" }}
            />
          </div>
        </motion.div>
      )}
    </>
  );
}
