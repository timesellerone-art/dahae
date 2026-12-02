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

function koreanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((voice) => voice.lang.toLowerCase().startsWith("ko"));
}

export function shortenForSpeech(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 380) return clean;
  return `${clean.slice(0, 380).replace(/\s+\S*$/, "")}.`;
}

export function speak(text: string): boolean {
  if (typeof window === "undefined" || !window.speechSynthesis) return false;
  const spoken = shortenForSpeech(text);
  if (!spoken) return false;
  const utterance = new SpeechSynthesisUtterance(spoken);
  utterance.lang = "ko-KR";
  utterance.rate = 0.95;
  const voice = koreanVoice();
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function warmVoices(): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.getVoices();
}

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel();
}
