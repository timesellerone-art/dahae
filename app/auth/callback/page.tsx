"use client";

import { useEffect, useState } from "react";
import { completeAuthCallback } from "@/lib/account";

export default function AuthCallbackPage() {
  const [message, setMessage] = useState("로그인을 마치고 있어요");

  useEffect(() => {
    void completeAuthCallback()
      .then((next) => {
        window.location.replace(next);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "로그인을 마치지 못했습니다.");
      });
  }, []);

  return (
    <main className="grid min-h-[100lvh] place-items-center bg-[#07090E] px-6 text-center text-[#F3F4F6]">
      <p className="text-[16px] leading-relaxed">{message}</p>
    </main>
  );
}
