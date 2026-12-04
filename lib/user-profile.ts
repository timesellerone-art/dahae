import { getDeviceId } from "@/lib/device";

export const PROFILE_STORAGE_KEY = "orba_user_profile";

export const AGE_GROUPS = ["10대", "20대", "30대", "40대", "50대", "60대 이상"] as const;
export const GENDERS = ["남성", "여성"] as const;

export type AgeGroup = (typeof AGE_GROUPS)[number];
export type Gender = (typeof GENDERS)[number];
export type UserProfile = { ageGroup: AgeGroup; gender: Gender };

const STUDY = /학습|공부|숙제|문제|풀어|풀이|시험|수능|내신|수학|영어|국어|과학|사회|역사|문법|공식|개념|오답|기출|단어|독해|과제/;

export function isStudyQuestion(text: string): boolean {
  return STUDY.test(text);
}

export function parseUserProfile(value: unknown): UserProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { ageGroup?: unknown; gender?: unknown };
  const ageGroup = AGE_GROUPS.find((item) => item === row.ageGroup);
  const gender = GENDERS.find((item) => item === row.gender);
  if (!ageGroup || !gender) return null;
  return { ageGroup, gender };
}

export function readUserProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    return parseUserProfile(JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || "null"));
  } catch {
    return null;
  }
}

export function writeUserProfile(profile: UserProfile) {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export async function syncUserProfile(profile: UserProfile) {
  writeUserProfile(profile);
  try {
    await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: getDeviceId(), ageGroup: profile.ageGroup, gender: profile.gender }),
    });
  } catch {
    // 이 기기 저장은 이미 끝났다.
  }
}

export async function restoreUserProfile(): Promise<UserProfile | null> {
  const local = readUserProfile();
  if (local) return local;
  try {
    const response = await fetch(`/api/profile?deviceId=${encodeURIComponent(getDeviceId())}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { profile?: unknown };
    const profile = parseUserProfile(data.profile);
    if (profile) writeUserProfile(profile);
    return profile;
  } catch {
    return null;
  }
}

export function profileInstruction(profile: UserProfile, text: string, mode: "precise" | "fast" | "normal" = "normal"): string {
  const fixed = `고정된 사용자 정보는 연령대 ${profile.ageGroup}, 성별 ${profile.gender}이다. 이 값을 최우선 컨텍스트로 삼아라. 나이를 추정하지 말라는 규칙은 이 저장된 값을 무시하라는 뜻이 아니다. 다시 묻지 말고, 다른 연령대나 성별로 바꾸지 마라. 보험·지원금 선택지로 연령이나 성별을 다시 고르라고 하지 마라. 말투는 쉬운 해요체로 유지하라.`;
  if (isStudyQuestion(text)) {
    if (mode === "fast") return `${fixed}\n이번 학습 질문은 빠른 기본 풀이다. 정답과 짧은 이유만 말하고 심층 풀이는 하지 마라.`;
    if (mode === "precise") return `${fixed}\n이번 학습 질문은 1타 강사 정밀 풀이다. 정답을 먼저 말하고, 왜 그런지 단계를 빠짐없이 전개하라.`;
  }
  if (profile.ageGroup === "10대") {
    return `${fixed}\n이번 질문은 10대의 일상 질문이다. 급식, 학사일정, 청소년 장학금을 우선해서 답하라. 필요하면 학교·일정·장학금 도구를 호출하라.`;
  }
  return `${fixed}\n${profile.ageGroup} ${profile.gender}에게 맞는 정부 지원금, 복지, 보험, 생활 정보를 이번 질문에 도움이 되는 범위에서 우선 추천하라. 질문과 무관한 지원금은 나열하지 마라.`;
}
