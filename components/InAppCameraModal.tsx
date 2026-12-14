"use client";

import { Camera, Images, SwitchCamera, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { compressCaptureFile, jpegFromCapture } from "@/lib/image";

type Facing = "environment" | "user";
type Phase = "starting" | "live" | "fallback";

export type CapturedPhoto = { base64: string; mimeType: "image/jpeg" };

export type CaptureBundle = {
  photos: CapturedPhoto[];
  pdfBase64?: string;
};

const KAKAO_HINT =
  "매번 허용을 누르기 번거로우시면 우측 상단 ⋮ 메뉴에서 '다른 브라우저로 열기' 또는 홈 화면에 추가해 주세요";

type CameraHold = { facing: Facing; stream: MediaStream };

let heldCamera: CameraHold | null = null;
let openingCamera: Promise<MediaStream> | null = null;
let openingFacing: Facing | null = null;
let cameraTicket = 0;
let releaseTimer = 0;

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function streamLive(stream: MediaStream | null) {
  return Boolean(stream?.getVideoTracks().some((track) => track.readyState === "live"));
}

function inKakaoTalk(): boolean {
  return typeof navigator !== "undefined" && /KAKAOTALK/i.test(navigator.userAgent);
}

async function cameraDenied(): Promise<boolean> {
  try {
    if (!navigator.permissions?.query) return false;
    const status = await navigator.permissions.query({ name: "camera" as PermissionName });
    return status.state === "denied";
  } catch {
    return false;
  }
}

function acquireCamera(facing: Facing): Promise<MediaStream> {
  window.clearTimeout(releaseTimer);
  if (heldCamera && heldCamera.facing === facing && streamLive(heldCamera.stream)) {
    return Promise.resolve(heldCamera.stream);
  }
  if (openingCamera && openingFacing === facing) return openingCamera;
  const mine = ++cameraTicket;
  if (heldCamera) {
    stopStream(heldCamera.stream);
    heldCamera = null;
  }
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) return Promise.reject(new Error("camera-unavailable"));
  const request = devices
    .getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 3840 },
        height: { ideal: 2160 },
      },
    })
    .catch((error: unknown) => {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") throw error;
      return devices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing } },
      });
    });
  openingCamera = request;
  openingFacing = facing;
  return request.then(
    (stream) => {
      if (openingCamera === request) {
        openingCamera = null;
        openingFacing = null;
      }
      if (mine !== cameraTicket) {
        stopStream(stream);
        throw new Error("camera-cancelled");
      }
      heldCamera = { facing, stream };
      return stream;
    },
    (error) => {
      if (openingCamera === request) {
        openingCamera = null;
        openingFacing = null;
      }
      throw error;
    },
  );
}

function releaseCameraSoon() {
  window.clearTimeout(releaseTimer);
  releaseTimer = window.setTimeout(() => {
    cameraTicket += 1;
    openingCamera = null;
    openingFacing = null;
    stopStream(heldCamera?.stream ?? null);
    heldCamera = null;
  }, 180);
}

function releaseCameraNow() {
  window.clearTimeout(releaseTimer);
  cameraTicket += 1;
  openingCamera = null;
  openingFacing = null;
  stopStream(heldCamera?.stream ?? null);
  heldCamera = null;
}

type StillCamera = {
  takePhoto: () => Promise<Blob>;
};

async function captureStill(video: HTMLVideoElement, stream: MediaStream | null) {
  const track = stream?.getVideoTracks().find((item) => item.readyState === "live");
  const Still = (window as Window & { ImageCapture?: new (track: MediaStreamTrack) => StillCamera }).ImageCapture;
  if (track && Still) {
    try {
      const blob = await new Still(track).takePhoto();
      if (blob.size > 0) {
        const bitmap = await createImageBitmap(blob);
        try {
          return await jpegFromCapture(bitmap, bitmap.width, bitmap.height);
        } finally {
          bitmap.close();
        }
      }
    } catch {
      // 기기 사진 촬영이 없으면 미리보기 프레임으로 남긴다.
    }
  }
  return jpegFromCapture(video, video.videoWidth, video.videoHeight);
}

let shutterCtx: AudioContext | null = null;

function shutterContext(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!shutterCtx || shutterCtx.state === "closed") shutterCtx = new Ctor();
  if (shutterCtx.state === "suspended") void shutterCtx.resume();
  return shutterCtx;
}

function shutterStrike(ctx: AudioContext, when: number, bright: boolean) {
  const burst = bright ? 0.016 : 0.022;
  const length = Math.max(1, Math.floor(ctx.sampleRate * burst));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    const damp = Math.exp(-index / (length * (bright ? 0.16 : 0.24)));
    data[index] = (Math.random() * 2 - 1) * damp;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.setValueAtTime(bright ? 3400 : 2100, when);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(bright ? 0.62 : 0.46, when);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, when + (bright ? 0.02 : 0.03));
  noise.connect(highpass);
  highpass.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(when);
  noise.stop(when + 0.04);

  const osc = ctx.createOscillator();
  const pulse = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(bright ? 220 : 130, when);
  osc.frequency.exponentialRampToValueAtTime(bright ? 52 : 40, when + 0.05);
  pulse.gain.setValueAtTime(0.0001, when);
  pulse.gain.exponentialRampToValueAtTime(bright ? 0.4 : 0.48, when + 0.003);
  pulse.gain.exponentialRampToValueAtTime(0.0001, when + (bright ? 0.05 : 0.07));
  osc.connect(pulse);
  pulse.connect(ctx.destination);
  osc.start(when);
  osc.stop(when + 0.08);
}

function playCameraShutter() {
  const ctx = shutterContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  shutterStrike(ctx, now, true);
  shutterStrike(ctx, now + 0.055, false);
}

export function InAppCameraModal({
  onClose,
  onCapture,
  allowMulti = true,
  onUpgrade,
}: {
  onClose: () => void;
  onCapture: (bundle: CaptureBundle) => void;
  allowMulti?: boolean;
  onUpgrade?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const [phase, setPhase] = useState<Phase>("starting");
  const [busy, setBusy] = useState(false);
  const [albumNote, setAlbumNote] = useState("");
  const submitted = useRef(false);
  const [flash, setFlash] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [freezeUrl, setFreezeUrl] = useState("");
  const [queue, setQueue] = useState<CapturedPhoto[]>([]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content");
    meta?.setAttribute("content", "#000000");
    return () => {
      if (previous) meta?.setAttribute("content", previous);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;
    window.clearTimeout(releaseTimer);

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setPhase("fallback");
        return;
      }
      if (await cameraDenied()) {
        if (!cancelled) setPhase("fallback");
        return;
      }
      try {
        const stream = await acquireCamera(facing);
        if (cancelled) return;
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
      } catch (error) {
        if (error instanceof Error && error.message === "camera-cancelled") return;
        if (!cancelled) {
          streamRef.current = null;
          setPhase("fallback");
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      streamRef.current = null;
      if (video) video.srcObject = null;
      releaseCameraSoon();
    };
  }, [facing]);

  function release() {
    releaseCameraNow();
    streamRef.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }

  function close() {
    release();
    onClose();
  }

  function askUpgrade() {
    onUpgrade?.();
  }

  function removeAt(index: number) {
    setQueue((current) => current.filter((_, item) => item !== index));
  }

  async function shutter() {
    const video = videoRef.current;
    if (!video || video.videoWidth < 1 || busy || queue.length >= 5) return;
    if (!allowMulti && queue.length >= 1) {
      askUpgrade();
      return;
    }
    setBusy(true);
    setPressed(true);
    setFlash(true);
    playCameraShutter();
    window.setTimeout(() => setFlash(false), 200);
    window.setTimeout(() => setPressed(false), 220);
    try {
      const photo = await captureStill(video, streamRef.current);
      setFreezeUrl(`data:image/jpeg;base64,${photo.base64}`);
      setQueue((prev) => (prev.length >= 5 ? prev : [...prev, photo]));
      window.setTimeout(() => setFreezeUrl(""), 280);
    } catch {
      setFreezeUrl("");
      setPhase("fallback");
    } finally {
      setBusy(false);
    }
  }

  async function readBase64(file: File): Promise<string> {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("read"));
      reader.readAsDataURL(file);
    });
    return data.split(",")[1] ?? "";
  }

  async function onAlbum(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length || busy) return;
    const pdf = files.find((item) => item.type === "application/pdf" || item.name.toLowerCase().endsWith(".pdf"));
    if (pdf) {
      if (!allowMulti) {
        askUpgrade();
        return;
      }
      if (pdf.size > 20 * 1024 * 1024) {
        setAlbumNote("PDF가 너무 커요. 20MB 이하로 다시 올려 주세요.");
        return;
      }
      setBusy(true);
      try {
        const pdfBase64 = await readBase64(pdf);
        if (!pdfBase64) {
          setAlbumNote("PDF를 읽지 못했어요. 글자가 보이게 사진으로 찍어 주세요.");
          return;
        }
        setAlbumNote("");
        submitted.current = true;
        onCapture({ photos: [], pdfBase64 });
      } catch {
        setAlbumNote("PDF를 읽지 못했어요. 글자가 보이게 사진으로 찍어 주세요.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const images = files.filter((item) => item.type.startsWith("image/"));
    if (!images.length) {
      setAlbumNote("사진이나 PDF만 올릴 수 있어요.");
      return;
    }
    if (!allowMulti && (queue.length >= 1 || images.length > 1)) {
      if (queue.length === 0 && images[0]) {
        setBusy(true);
        try {
          const photo = await readPhoto(images[0]);
          if (photo) {
            setQueue([photo]);
            setAlbumNote("");
          } else setAlbumNote("이 사진은 읽지 못했어요. 밝게 다시 찍어 주세요.");
        } finally {
          setBusy(false);
        }
      }
      askUpgrade();
      return;
    }
    setBusy(true);
    try {
      const room = Math.max(0, 5 - queue.length);
      const next: CapturedPhoto[] = [];
      for (const item of images.slice(0, room)) {
        const photo = await readPhoto(item);
        if (photo) next.push(photo);
      }
      if (next.length) {
        setQueue((prev) => [...prev, ...next].slice(0, 5));
        setAlbumNote("");
      } else setAlbumNote("이 사진은 읽지 못했어요. 밝게 다시 찍어 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function readPhoto(file: File): Promise<CapturedPhoto | null> {
    if (file.size > 30 * 1024 * 1024) return null;
    try {
      return await compressCaptureFile(file);
    } catch {
      return null;
    }
  }

  function analyze() {
    if (submitted.current || busy || !queue.length) return;
    submitted.current = true;
    release();
    onCapture({ photos: queue });
  }

  const albumInput = (
    <input ref={albumRef} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(event) => void onAlbum(event)} />
  );

  const thumbs = queue.length ? (
    <div className="flex w-full max-w-full flex-wrap justify-center gap-x-3 gap-y-2 px-4">
      {queue.map((photo, index) => (
        <div key={`${photo.base64.slice(0, 24)}-${index}`} className="relative h-14 w-14 shrink-0">
          <img src={`data:${photo.mimeType};base64,${photo.base64}`} alt={`${index + 1}번째 페이지`} className="h-14 w-14 rounded-lg object-cover" />
          <span className="absolute top-1 left-1 rounded bg-black/70 px-1 text-[10px] font-black text-white">{index + 1}</span>
          <button
            type="button"
            aria-label={`${index + 1}번째 사진 빼기`}
            onClick={() => removeAt(index)}
            className="absolute top-0.5 right-0.5 grid h-5 w-5 place-items-center rounded-full bg-black text-white"
          >
            <X size={12} strokeWidth={2.6} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  ) : null;

  const queueBar = queue.length ? (
    <div className="flex items-center justify-center gap-2">
      <span className="text-[0.82rem] font-black">{queue.length}/5장</span>
      <button type="button" onClick={analyze} disabled={busy} className="inline-flex min-h-11 items-center rounded-full bg-[#1B4332] px-4 text-[0.9rem] font-black text-white disabled:opacity-60">
        {busy ? "읽고 있어요..." : `${queue.length}장 분석`}
      </button>
    </div>
  ) : null;

  if (phase === "fallback") {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col bg-[#F7F8F6]" role="dialog" aria-modal="true" aria-labelledby="camera-fallback-title">
        {albumInput}
        {inKakaoTalk() ? (
          <p className="mx-4 mt-[max(0.75rem,env(safe-area-inset-top))] rounded-2xl bg-white px-3 py-2 text-center text-[12px] leading-snug font-bold break-keep text-[#1F2937] shadow-[0_10px_24px_-16px_rgba(31,41,55,0.45)]">
            {KAKAO_HINT}
          </p>
        ) : null}
        <div className={`flex justify-end px-4 ${inKakaoTalk() ? "pt-2" : "pt-[max(0.75rem,env(safe-area-inset-top))]"}`}>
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
          <p className="max-w-sm text-[12px] leading-snug font-medium break-keep text-[#6B7280]">분석 후 원본 즉시 파기 · 개인정보 비저장</p>
          <button
            type="button"
            onClick={() => albumRef.current?.click()}
            className="inline-flex min-h-14 items-center justify-center rounded-full bg-[#1B4332] px-6 font-black text-white shadow-[0_16px_28px_-16px_rgba(27,67,50,0.7)]"
          >
            사진 파일 선택하기
          </button>
          <p className="max-w-sm text-[13px] font-medium text-[#4B5563]">사진과 PDF를 함께 고를 수 있어요. 무료는 사진 1장까지이고, 2장 이상과 PDF는 플러스부터예요.</p>
          {albumNote ? <p className="max-w-sm text-[13px] font-medium break-keep text-[#9F1239]">{albumNote}</p> : null}
          {thumbs}
          {queueBar}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black pt-[env(safe-area-inset-top)] text-white" role="dialog" aria-modal="true" aria-label="카메라">
      {albumInput}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[env(safe-area-inset-top)] bg-black" />
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/55" />
      {inKakaoTalk() ? (
        <p className="absolute inset-x-3 top-[max(3.5rem,calc(env(safe-area-inset-top)+2.8rem))] z-10 rounded-2xl bg-black/55 px-3 py-1.5 text-center text-[11px] leading-snug font-bold break-keep text-white backdrop-blur-md">
          {KAKAO_HINT}
        </p>
      ) : null}
      <button
        type="button"
        onClick={close}
        className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-4 z-30 inline-flex min-h-11 items-center gap-1 rounded-full bg-black/40 px-4 font-bold backdrop-blur-md"
      >
        <X size={18} strokeWidth={2.4} aria-hidden />
        닫기
      </button>
      <p className="pointer-events-none absolute inset-x-6 top-[max(4.5rem,calc(env(safe-area-inset-top)+3.2rem))] z-10 text-center text-[11px] leading-snug font-semibold break-keep text-white/80">
        분석 후 원본 즉시 파기 · 개인정보 비저장
      </p>
      <p className="pointer-events-none absolute inset-x-8 top-[62%] z-10 text-center text-[0.92rem] leading-snug font-semibold text-balance text-white/65 drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)]">
        {phase === "starting" ? "카메라를 켜는 중" : "물건이나 글자가 잘 보이게 비춰주세요"}
      </p>
      <div className="absolute inset-x-0 bottom-0 z-10 grid grid-cols-3 items-end px-5 pt-4 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        <button type="button" aria-label="갤러리" onClick={() => albumRef.current?.click()} className="flex flex-col items-center gap-1.5 justify-self-start pb-2">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/16 backdrop-blur-md">
            <Images size={20} strokeWidth={2.3} aria-hidden />
          </span>
          <span className="text-[0.72rem] font-bold whitespace-nowrap">갤러리</span>
        </button>
        <button
          type="button"
          aria-label="찰칵 찍기"
          disabled={phase !== "live" || busy || queue.length >= 5}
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
      <div className="absolute inset-x-0 bottom-[max(7.6rem,calc(env(safe-area-inset-bottom)+6.4rem))] z-10 flex flex-col items-center gap-2">
        {albumNote ? <p className="px-4 text-center text-[12px] font-bold break-keep text-[#F5D061]">{albumNote}</p> : null}
        {thumbs}
        {queueBar}
        <p className="pointer-events-none px-4 text-center text-[0.82rem] leading-snug font-black text-balance">찰칵 찍기 · 최대 5장 · PDF는 갤러리</p>
      </div>
      {freezeUrl ? (
        <>
          <div className="absolute inset-0 z-20 bg-cover bg-center" style={{ backgroundImage: `url("${freezeUrl}")` }} role="img" aria-label="방금 찍은 사진" />
          <p className="absolute top-1/2 left-1/2 z-30 max-w-[18rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/60 px-4 py-2.5 text-center text-[0.95rem] font-black text-white">
            {queue.length}/5장 담았어요
          </p>
        </>
      ) : null}
      {flash ? <div className="animate-flash pointer-events-none absolute inset-0 z-40 bg-white" /> : null}
    </div>
  );
}
