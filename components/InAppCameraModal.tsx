"use client";

import { Camera, Images, SwitchCamera, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { playShutter } from "@/lib/cues";
import { compressCaptureFile, jpegFromSource } from "@/lib/image";

type Facing = "environment" | "user";
type Phase = "starting" | "live" | "fallback";

export type CapturedPhoto = { base64: string; mimeType: "image/jpeg" };

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function InAppCameraModal({
  onClose,
  onCapture,
}: {
  onClose: () => void;
  onCapture: (photo: CapturedPhoto) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const [phase, setPhase] = useState<Phase>("starting");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [freezeUrl, setFreezeUrl] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;
    let stream: MediaStream | null = null;

    async function start() {
      const devices = navigator.mediaDevices;
      if (!devices?.getUserMedia) {
        await Promise.resolve();
        if (!cancelled) setPhase("fallback");
        return;
      }
      try {
        stream = await devices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing } },
        });
        if (cancelled) {
          stopStream(stream);
          stream = null;
          return;
        }
        streamRef.current = stream;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // The stream stays attached. autoPlay covers the gesture that already opened the modal.
          }
        }
        if (!cancelled) setPhase("live");
      } catch {
        stopStream(stream);
        stream = null;
        streamRef.current = null;
        if (!cancelled) setPhase("fallback");
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopStream(stream);
      streamRef.current = null;
      if (video) video.srcObject = null;
    };
  }, [facing]);

  function release() {
    stopStream(streamRef.current);
    streamRef.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }

  function close() {
    release();
    onClose();
  }

  async function shutter() {
    const video = videoRef.current;
    if (!video || video.videoWidth < 1 || busy) return;
    setBusy(true);
    setPressed(true);
    setFlash(true);
    playShutter();
    window.setTimeout(() => setFlash(false), 200);
    window.setTimeout(() => setPressed(false), 220);
    try {
      const photo = await jpegFromSource(video, video.videoWidth, video.videoHeight);
      setFreezeUrl(`data:image/jpeg;base64,${photo.base64}`);
      release();
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      onCapture(photo);
    } catch {
      release();
      setFreezeUrl("");
      setBusy(false);
      setPhase("fallback");
    }
  }

  async function onAlbum(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/") || busy) return;
    setBusy(true);
    try {
      const photo = await compressCaptureFile(file);
      release();
      onCapture(photo);
    } catch {
      release();
      setBusy(false);
      setPhase("fallback");
    }
  }

  const albumInput = (
    <input ref={albumRef} type="file" accept="image/*" className="sr-only" onChange={(event) => void onAlbum(event)} />
  );

  if (phase === "fallback") {
    return (
      <div className="fixed inset-0 z-[70] flex flex-col bg-[#F7F8F6]" role="dialog" aria-modal="true" aria-labelledby="camera-fallback-title">
        {albumInput}
        <div className="flex justify-end px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <button type="button" onClick={close} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-4 font-bold text-[#1F2937] shadow-[0_10px_24px_-16px_rgba(31,41,55,0.45)]">
            <X size={18} strokeWidth={2.4} aria-hidden />
            닫기
          </button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-[#E7F3EC] text-[#1B4332]">
            <Images size={28} strokeWidth={2.2} aria-hidden />
          </span>
          <h2 id="camera-fallback-title" className="text-[1.35rem] font-black tracking-[-0.03em] text-[#1F2937]">
            찍어 둔 사진을 골라 주세요
          </h2>
          <p className="max-w-sm font-medium text-[#4B5563]">지금 이 기기에서는 카메라를 바로 열 수 없어요. 앨범에 있는 사진으로 이어서 물어볼 수 있어요.</p>
          <button
            type="button"
            onClick={() => albumRef.current?.click()}
            className="inline-flex min-h-14 items-center justify-center rounded-full bg-[#1B4332] px-6 font-black text-white shadow-[0_16px_28px_-16px_rgba(27,67,50,0.7)]"
          >
            사진 파일 선택하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] bg-[#111827] text-white" role="dialog" aria-modal="true" aria-label="카메라">
      {albumInput}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/55" />
      <button
        type="button"
        onClick={close}
        className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-4 z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-black/40 px-4 font-bold backdrop-blur-md"
      >
        <X size={18} strokeWidth={2.4} aria-hidden />
        닫기
      </button>
      <div className="pointer-events-none absolute inset-x-0 top-[14%] flex flex-col items-center gap-4 px-8">
        <div className="aspect-[3/4] w-[min(78%,18.5rem)] rounded-[32px] shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.62)]" />
        <p className="max-w-[15rem] text-center text-[0.92rem] leading-snug font-semibold text-balance text-white drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)]">
          {phase === "starting" ? "카메라를 켜는 중" : "물건이나 글자가 잘 보이게 비춰주세요"}
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-0 z-10 grid grid-cols-3 items-end px-5 pt-4 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => albumRef.current?.click()} className="flex flex-col items-center gap-1.5 justify-self-start pb-2">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/16 backdrop-blur-md">
            <Images size={20} strokeWidth={2.3} aria-hidden />
          </span>
          <span className="text-[0.72rem] font-bold whitespace-nowrap">앨범에서 선택</span>
        </button>
        <button
          type="button"
          aria-label="찰칵 찍기"
          disabled={phase !== "live" || busy}
          onClick={() => void shutter()}
          className={`mx-auto grid h-24 w-24 place-items-center rounded-full bg-white shadow-[0_16px_30px_-12px_rgba(0,0,0,0.65)] disabled:opacity-60 ${pressed ? "animate-shutter" : ""}`}
        >
          <span className="grid h-[4.7rem] w-[4.7rem] place-items-center rounded-full bg-[#1B4332] text-white">
            <Camera size={30} strokeWidth={2.2} aria-hidden />
          </span>
          <span className="sr-only">찰칵 찍기</span>
        </button>
        <button
          type="button"
          aria-label="전면 후면 카메라 전환"
          onClick={() => setFacing((current) => (current === "environment" ? "user" : "environment"))}
          className="flex flex-col items-center gap-1.5 justify-self-end pb-2"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/16 backdrop-blur-md">
            <SwitchCamera size={20} strokeWidth={2.3} aria-hidden />
          </span>
          <span className="text-[0.72rem] font-bold whitespace-nowrap">카메라 전환</span>
        </button>
      </div>
      <p className="pointer-events-none absolute inset-x-0 bottom-[max(7.6rem,calc(env(safe-area-inset-bottom)+6.4rem))] z-10 text-center text-[0.92rem] font-black">찰칵 찍기</p>
      {freezeUrl ? (
        <>
          <div className="absolute inset-0 z-20 bg-cover bg-center" style={{ backgroundImage: `url("${freezeUrl}")` }} role="img" aria-label="방금 찍은 사진" />
          <p className="absolute top-1/2 left-1/2 z-30 max-w-[18rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/60 px-4 py-2.5 text-center text-[0.95rem] font-black text-white">
            찰칵! AI가 사진을 살펴보고 있어요...
          </p>
        </>
      ) : null}
      {flash ? <div className="animate-flash pointer-events-none absolute inset-0 z-40 bg-white" /> : null}
    </div>
  );
}
