import { begShareText } from "@/lib/commerce";
import { coupangPartnersUrl } from "@/lib/coupang";
import type { SolveAction } from "@/lib/types";
import { currentBegPhoto } from "@/lib/beg-photo";
import { kakaoShareDetail, shareKakaoFeed, shareKakaoText } from "@/lib/kakao";
import { copyText, saveLocalMemo } from "@/lib/local-store";
import { getDeviceId } from "@/lib/device";
import { speak } from "@/lib/speech";

function mapUrl(payload: string): string {
  try {
    const data = JSON.parse(payload) as { name?: string; lat?: number; lng?: number };
    const name = data.name || "목적지";
    if (typeof data.lat === "number" && typeof data.lng === "number") {
      return `https://map.naver.com/p/directions/-/${data.lng},${data.lat},${encodeURIComponent(name)},PLACE_POI/-/walk`;
    }
    if (data.name) return `https://map.naver.com/p/search/${encodeURIComponent(data.name)}`;
  } catch {
    // 검색어 문자열로 처리한다.
  }
  return `https://map.naver.com/p/search/${encodeURIComponent(payload.slice(0, 80))}`;
}

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

async function persistMemo(payload: string) {
  const memo = saveLocalMemo(payload);
  try {
    await fetch("/api/memos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: memo.id,
        deviceId: getDeviceId(),
        title: memo.title,
        body: memo.body,
      }),
    });
  } catch {
    // 기기 저장은 이미 끝났으므로 네트워크 실패는 무시한다.
  }
}

function scheduleAlarm(payload: string): string {
  const [time = "", label = "약속한 시간이에요"] = payload.split("|");
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return "시간 형식을 모르겠어요. 예) 15:30";
  const target = new Date();
  target.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
  const delay = target.getTime() - Date.now();
  window.setTimeout(() => {
    if (Notification.permission === "granted") {
      new Notification("ORBA", { body: label });
    }
    speak(label);
  }, delay);
  if (Notification.permission === "default") {
    void Notification.requestPermission();
  }
  const when = `${target.getMonth() + 1}월 ${target.getDate()}일 ${match[1]}:${match[2]}`;
  if (delay > 6 * 60 * 60 * 1000) {
    return `${when}에 알려 드려요. 이 창을 오래 켜 두기 어려우면 기기 시계 알림도 같이 맞춰 주세요.`;
  }
  return `${when}에 알려 드려요. 이 창을 켜 둔 동안 소리로 알려 드려요.`;
}

export async function runAction(action: SolveAction): Promise<string> {
  switch (action.type) {
    case "ITEM_BEG_SHARE": {
      const [nameLine = "", typeLine = ""] = action.payload.split("\n").map((line) => line.trim());
      const name = nameLine.replace(/https?:\/\/\S+/g, "").trim() || "이거";
      const type = typeLine === "food" || typeLine === "pass" ? typeLine : "shopping";
      const message = begShareText(name, "");
      const photo = currentBegPhoto();
      const channel = await shareKakaoFeed({ itemName: name, type, message, photo: photo ?? undefined });
      const detail = kakaoShareDetail();
      if (detail) return detail;
      if (channel === "copy") return "공유 창이 없어 조르기 링크를 복사했어요.";
      return channel === "kakao" ? "Kakao.Share.sendDefault 성공" : "navigator.share로 넘김";
    }
    case "KAKAO_SHARE":
    case "NOTIFY_PARTNER": {
      const text = action.type === "NOTIFY_PARTNER" ? `함께 확인해요.\n${action.payload}` : action.payload;
      const channel = await shareKakaoText(text);
      if (channel === "copy") {
        await copyText(text);
        return "공유 창이 없어 문장을 복사했어요.";
      }
      return channel === "kakao" ? "카카오 공유 창을 열었어요." : "공유 창을 열었어요.";
    }
    case "PHONE_CALL": {
      const phone = action.payload.split("|")[0]?.replace(/[^\d+]/g, "") ?? "";
      if (phone.length < 8) return "전화번호가 없어 걸 수 없어요.";
      window.location.href = `tel:${phone}`;
      return "전화 화면을 열었어요.";
    }
    case "MAP_DIRECTION":
      openExternal(mapUrl(action.payload));
      return "지도를 열었어요.";
    case "COUPANG_SEARCH": {
      const payload = action.payload.trim();
      const url = /^https?:\/\//.test(payload) ? payload : coupangPartnersUrl(payload);
      openExternal(url);
      return "쿠팡 최저가를 열었어요.";
    }
    case "COPY_TEXT":
      await copyText(action.payload);
      return "복사했어요.";
    case "SAVE_MEMO":
      await persistMemo(action.payload);
      return "메모함에 저장했어요.";
    case "SET_ALARM":
      return scheduleAlarm(action.payload);
    case "TAXI_CALL":
      await copyText(action.payload);
      openExternal("https://taxi.kakao.com");
      return "목적지를 복사하고 택시 화면을 열었어요.";
    default:
      return "이 버튼은 아직 연결되지 않았어요.";
  }
}
