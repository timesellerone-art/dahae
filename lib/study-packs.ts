export const STUDY_PACKS = [
  {
    id: "study_1",
    amount: 990,
    credits: 1,
    label: "1문제 바로 풀기",
    badge: "",
    days: 180,
    orderName: "OBRA 문제 풀이권 1회",
  },
  {
    id: "study_10",
    amount: 4900,
    credits: 10,
    label: "10문제 풀이권",
    badge: "인기",
    days: 180,
    orderName: "OBRA 문제 풀이권 10회",
  },
  {
    id: "study_30",
    amount: 9900,
    credits: 30,
    label: "30문제 풀이권",
    badge: "최대 할인",
    days: 180,
    orderName: "OBRA 문제 풀이권 30회",
  },
] as const;

export type StudyPackId = (typeof STUDY_PACKS)[number]["id"];
export type StudyPack = (typeof STUDY_PACKS)[number];

export function studyPackById(value: unknown): StudyPack | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  return STUDY_PACKS.find((pack) => pack.id === key) ?? null;
}

export function studyPackByAmount(amount: number): StudyPack | null {
  return STUDY_PACKS.find((pack) => pack.amount === amount) ?? null;
}
