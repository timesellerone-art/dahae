export type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecEvent = {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type SpeechCtor = new () => SpeechRec;

function recognitionCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function canListen(): boolean {
  return recognitionCtor() !== null;
}

export function createRecognition(): SpeechRec | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = "ko-KR";
  rec.interimResults = true;
  rec.continuous = false;
  return rec;
}

export function speechErrorMessage(code: string): string {
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "마이크 권한을 허용해 주세요.";
  }
  if (code === "no-speech") return "음성이 들리지 않았어요. 다시 눌러 주세요.";
  if (code === "audio-capture") return "마이크를 찾지 못했어요. 글로 입력해 주세요.";
  if (code === "network") return "음성 인식 연결이 필요해요. 글로 입력해 주셔도 돼요.";
  return "음성 인식을 시작하지 못했어요. 다시 눌러 주세요.";
}

export const SPEECH_BLOCKED_MESSAGE =
  "카카오톡 내 브라우저에서는 소리 재생이 제한될 수 있어요. 우측 상단 메뉴에서 다른 브라우저로 열어 주세요";

function koreanVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return (
    voices.find((voice) => voice.lang.toLowerCase().replace("_", "-").startsWith("ko")) ??
    voices.find((voice) => voice.default) ??
    voices[0]
  );
}

function withVoice(run: (voice: SpeechSynthesisVoice | undefined) => void) {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    run(koreanVoice(voices));
    return;
  }
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    window.speechSynthesis.removeEventListener("voiceschanged", finish);
    run(koreanVoice(window.speechSynthesis.getVoices()));
  };
  window.speechSynthesis.addEventListener("voiceschanged", finish);
  window.setTimeout(finish, 300);
}

let speakToken = 0;

export function shortenForSpeech(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 380) return clean;
  return `${clean.slice(0, 380).replace(/\s+\S*$/, "")}.`;
}

export function speak(text: string, onUnavailable?: (message: string) => void): boolean {
  if (
    typeof window === "undefined" ||
    !window.speechSynthesis ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
    return false;
  }
  const spoken = shortenForSpeech(text);
  if (!spoken) {
    onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
    return false;
  }
  const token = ++speakToken;
  try {
    window.speechSynthesis.cancel();
  } catch {
    onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
    return false;
  }
  window.setTimeout(() => {
    if (token !== speakToken) return;
    withVoice((voice) => {
      if (token !== speakToken) return;
      try {
        const utterance = new SpeechSynthesisUtterance(spoken);
        utterance.lang = "ko-KR";
        utterance.rate = 0.95;
        if (voice) utterance.voice = voice;
        let started = false;
        utterance.onstart = () => {
          started = true;
        };
        utterance.onerror = (event) => {
          if (event.error === "interrupted" || event.error === "canceled") return;
          onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
        };
        window.speechSynthesis.speak(utterance);
        window.setTimeout(() => {
          if (token !== speakToken || started) return;
          if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
          }
        }, 900);
      } catch {
        onUnavailable?.(SPEECH_BLOCKED_MESSAGE);
      }
    });
  }, 80);
  return true;
}

let voicesWarmed = false;

export function warmVoices(): void {
  if (voicesWarmed || typeof window === "undefined" || !window.speechSynthesis) return;
  voicesWarmed = true;
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener("voiceschanged", () => {
    window.speechSynthesis.getVoices();
  });
}

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel();
}
