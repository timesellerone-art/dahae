export type AdviceArea = {
  lat: number;
  lng: number;
  sido: string;
  sigungu: string;
  label: string;
};

const SHORT_SIDO: Record<string, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원도: "강원",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
};

const ALIAS: Record<string, { sido: string; sigungu: string }> = {
  서울: { sido: "서울특별시", sigungu: "" },
  강남: { sido: "서울특별시", sigungu: "강남구" },
  서초: { sido: "서울특별시", sigungu: "서초구" },
  송파: { sido: "서울특별시", sigungu: "송파구" },
  강동: { sido: "서울특별시", sigungu: "강동구" },
  마포: { sido: "서울특별시", sigungu: "마포구" },
  영등포: { sido: "서울특별시", sigungu: "영등포구" },
  용산: { sido: "서울특별시", sigungu: "용산구" },
  종로: { sido: "서울특별시", sigungu: "종로구" },
  성동: { sido: "서울특별시", sigungu: "성동구" },
  광진: { sido: "서울특별시", sigungu: "광진구" },
  중랑: { sido: "서울특별시", sigungu: "중랑구" },
  성북: { sido: "서울특별시", sigungu: "성북구" },
  강북: { sido: "서울특별시", sigungu: "강북구" },
  도봉: { sido: "서울특별시", sigungu: "도봉구" },
  노원: { sido: "서울특별시", sigungu: "노원구" },
  은평: { sido: "서울특별시", sigungu: "은평구" },
  서대문: { sido: "서울특별시", sigungu: "서대문구" },
  양천: { sido: "서울특별시", sigungu: "양천구" },
  구로: { sido: "서울특별시", sigungu: "구로구" },
  금천: { sido: "서울특별시", sigungu: "금천구" },
  동작: { sido: "서울특별시", sigungu: "동작구" },
  관악: { sido: "서울특별시", sigungu: "관악구" },
  강서: { sido: "서울특별시", sigungu: "강서구" },
  잠실: { sido: "서울특별시", sigungu: "송파구" },
  부산: { sido: "부산광역시", sigungu: "" },
  해운대: { sido: "부산광역시", sigungu: "해운대구" },
  대구: { sido: "대구광역시", sigungu: "" },
  인천: { sido: "인천광역시", sigungu: "" },
  광주: { sido: "광주광역시", sigungu: "" },
  대전: { sido: "대전광역시", sigungu: "" },
  울산: { sido: "울산광역시", sigungu: "" },
  세종: { sido: "세종특별자치시", sigungu: "세종시" },
  수원: { sido: "경기도", sigungu: "수원시" },
  성남: { sido: "경기도", sigungu: "성남시" },
  분당: { sido: "경기도", sigungu: "성남시" },
  고양: { sido: "경기도", sigungu: "고양시" },
  용인: { sido: "경기도", sigungu: "용인시" },
  부천: { sido: "경기도", sigungu: "부천시" },
  안양: { sido: "경기도", sigungu: "안양시" },
  안산: { sido: "경기도", sigungu: "안산시" },
  화성: { sido: "경기도", sigungu: "화성시" },
  평택: { sido: "경기도", sigungu: "평택시" },
  의정부: { sido: "경기도", sigungu: "의정부시" },
  시흥: { sido: "경기도", sigungu: "시흥시" },
  파주: { sido: "경기도", sigungu: "파주시" },
  김포: { sido: "경기도", sigungu: "김포시" },
  광명: { sido: "경기도", sigungu: "광명시" },
  포천: { sido: "경기도", sigungu: "포천시" },
  이천: { sido: "경기도", sigungu: "이천시" },
  남양주: { sido: "경기도", sigungu: "남양주시" },
  하남: { sido: "경기도", sigungu: "하남시" },
  오산: { sido: "경기도", sigungu: "오산시" },
  구리: { sido: "경기도", sigungu: "구리시" },
  군포: { sido: "경기도", sigungu: "군포시" },
  의왕: { sido: "경기도", sigungu: "의왕시" },
  과천: { sido: "경기도", sigungu: "과천시" },
  여주: { sido: "경기도", sigungu: "여주시" },
  양주: { sido: "경기도", sigungu: "양주시" },
  동두천: { sido: "경기도", sigungu: "동두천시" },
  천안: { sido: "충청남도", sigungu: "천안시" },
  아산: { sido: "충청남도", sigungu: "아산시" },
  공주: { sido: "충청남도", sigungu: "공주시" },
  논산: { sido: "충청남도", sigungu: "논산시" },
  보령: { sido: "충청남도", sigungu: "보령시" },
  서산: { sido: "충청남도", sigungu: "서산시" },
  당진: { sido: "충청남도", sigungu: "당진시" },
  계룡: { sido: "충청남도", sigungu: "계룡시" },
  청주: { sido: "충청북도", sigungu: "청주시" },
  충주: { sido: "충청북도", sigungu: "충주시" },
  제천: { sido: "충청북도", sigungu: "제천시" },
  전주: { sido: "전북특별자치도", sigungu: "전주시" },
  군산: { sido: "전북특별자치도", sigungu: "군산시" },
  익산: { sido: "전북특별자치도", sigungu: "익산시" },
  정읍: { sido: "전북특별자치도", sigungu: "정읍시" },
  남원: { sido: "전북특별자치도", sigungu: "남원시" },
  김제: { sido: "전북특별자치도", sigungu: "김제시" },
  목포: { sido: "전라남도", sigungu: "목포시" },
  여수: { sido: "전라남도", sigungu: "여수시" },
  순천: { sido: "전라남도", sigungu: "순천시" },
  광양: { sido: "전라남도", sigungu: "광양시" },
  나주: { sido: "전라남도", sigungu: "나주시" },
  포항: { sido: "경상북도", sigungu: "포항시" },
  경주: { sido: "경상북도", sigungu: "경주시" },
  구미: { sido: "경상북도", sigungu: "구미시" },
  김천: { sido: "경상북도", sigungu: "김천시" },
  안동: { sido: "경상북도", sigungu: "안동시" },
  영주: { sido: "경상북도", sigungu: "영주시" },
  영천: { sido: "경상북도", sigungu: "영천시" },
  상주: { sido: "경상북도", sigungu: "상주시" },
  문경: { sido: "경상북도", sigungu: "문경시" },
  경산: { sido: "경상북도", sigungu: "경산시" },
  창원: { sido: "경상남도", sigungu: "창원시" },
  김해: { sido: "경상남도", sigungu: "김해시" },
  진주: { sido: "경상남도", sigungu: "진주시" },
  양산: { sido: "경상남도", sigungu: "양산시" },
  거제: { sido: "경상남도", sigungu: "거제시" },
  통영: { sido: "경상남도", sigungu: "통영시" },
  사천: { sido: "경상남도", sigungu: "사천시" },
  밀양: { sido: "경상남도", sigungu: "밀양시" },
  제주: { sido: "제주특별자치도", sigungu: "제주시" },
  서귀포: { sido: "제주특별자치도", sigungu: "서귀포시" },
  춘천: { sido: "강원특별자치도", sigungu: "춘천시" },
  원주: { sido: "강원특별자치도", sigungu: "원주시" },
  강릉: { sido: "강원특별자치도", sigungu: "강릉시" },
  동해: { sido: "강원특별자치도", sigungu: "동해시" },
  속초: { sido: "강원특별자치도", sigungu: "속초시" },
  삼척: { sido: "강원특별자치도", sigungu: "삼척시" },
  태백: { sido: "강원특별자치도", sigungu: "태백시" },
};

const ALIAS_KEYS = Object.keys(ALIAS).sort((a, b) => b.length - a.length);

export function placeLabel(sido: string, sigungu: string): string {
  const left = SHORT_SIDO[sido] || sido.replace(/(특별자치시|특별자치도|특별시|광역시|도)$/g, "");
  return [left, sigungu].filter(Boolean).join(" ");
}

function mentions(text: string, key: string): boolean {
  let from = 0;
  while (from < text.length) {
    const index = text.indexOf(key, from);
    if (index < 0) return false;
    const before = index === 0 ? "" : text[index - 1];
    const after = text.slice(index + key.length);
    const leftOk = !before || !/[가-힣]/.test(before);
    const rightOk = after.length === 0 || /^(?:역|인데|으로|에서|이야|야|쪽|지역|기준|시|군|구|[^가-힣])/.test(after);
    if (leftOk && rightOk) return true;
    from = index + key.length;
  }
  return false;
}

export function spokenArea(text: string): { sido: string; sigungu: string } | null {
  const compact = text.replace(/\s+/g, "");
  for (const key of ALIAS_KEYS) {
    if (mentions(compact, key)) return ALIAS[key];
  }
  const suffixed = compact.match(/([가-힣]{2,8})(특별자치시|특별시|광역시|시|군|구)/g);
  const last = suffixed?.at(-1) ?? "";
  if (!last) return null;
  return { sido: "", sigungu: last };
}

const HIRA_SGGU: Record<string, string> = {
  아산시: "340500",
  동작구: "110008",
};

export function hiraSggu(name: string): string {
  const compact = name.replace(/\s/g, "");
  for (const [key, code] of Object.entries(HIRA_SGGU)) {
    if (compact.includes(key)) return code;
  }
  return "";
}

export function hiraCode(sido: string): string {
  if (/서울/.test(sido)) return "110000";
  if (/부산/.test(sido)) return "210000";
  if (/대구/.test(sido)) return "220000";
  if (/인천/.test(sido)) return "230000";
  if (/광주/.test(sido)) return "240000";
  if (/대전/.test(sido)) return "250000";
  if (/울산/.test(sido)) return "260000";
  if (/세종/.test(sido)) return "290000";
  if (/경기/.test(sido)) return "310000";
  if (/강원/.test(sido)) return "320000";
  if (/충북|충청북/.test(sido)) return "330000";
  if (/충남|충청남/.test(sido)) return "340000";
  if (/전북|전라북/.test(sido)) return "350000";
  if (/전남|전라남/.test(sido)) return "360000";
  if (/경북|경상북/.test(sido)) return "370000";
  if (/경남|경상남/.test(sido)) return "380000";
  if (/제주/.test(sido)) return "390000";
  return "";
}

export function evCode(sido: string): string {
  if (/서울/.test(sido)) return "11";
  if (/부산/.test(sido)) return "21";
  if (/대구/.test(sido)) return "22";
  if (/인천/.test(sido)) return "23";
  if (/광주/.test(sido)) return "24";
  if (/대전/.test(sido)) return "25";
  if (/울산/.test(sido)) return "26";
  if (/세종/.test(sido)) return "12";
  if (/경기/.test(sido)) return "31";
  if (/강원/.test(sido)) return "32";
  if (/충북|충청북/.test(sido)) return "33";
  if (/충남|충청남/.test(sido)) return "34";
  if (/전북|전라북/.test(sido)) return "35";
  if (/전남|전라남/.test(sido)) return "36";
  if (/경북|경상북/.test(sido)) return "37";
  if (/경남|경상남/.test(sido)) return "38";
  if (/제주/.test(sido)) return "39";
  return "";
}

export function areaStem(sigungu: string): string {
  return sigungu.replace(/(특별자치시|시|군|구)$/g, "");
}

export function matchesArea(blob: string, sigungu: string): boolean {
  if (!sigungu) return true;
  const stem = areaStem(sigungu);
  return blob.includes(sigungu) || (stem.length >= 2 && blob.includes(stem));
}

export async function reverseGeocode(lat: number, lng: number): Promise<AdviceArea | null> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=ko`;
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) return null;
  const data = (await response.json()) as { principalSubdivision?: string; city?: string };
  const sido = data.principalSubdivision?.trim() ?? "";
  const sigungu = data.city?.trim() ?? "";
  if (!sido && !sigungu) return null;
  return { lat, lng, sido, sigungu, label: placeLabel(sido, sigungu) };
}

export async function forwardGeocode(name: string): Promise<AdviceArea | null> {
  const query = name.trim();
  if (!query) return null;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&countrycodes=kr&limit=1&accept-language=ko`;
  const response = await fetch(url, {
    headers: { "User-Agent": "dahae-advice/1.0", "Accept-Language": "ko" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { lat?: string; lon?: string; display_name?: string }[];
  const hit = data[0];
  const lat = Number(hit?.lat);
  const lng = Number(hit?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const parts = (hit.display_name ?? "").split(",").map((part) => part.trim());
  const sigungu = parts.find((part) => /(시|군|구)$/.test(part)) || query;
  const sido = parts.find((part) => /(도|특별시|광역시|특별자치시|특별자치도)$/.test(part)) || "";
  return { lat, lng, sido, sigungu, label: placeLabel(sido, sigungu) };
}

export async function resolveAdviceArea(
  utterance: string,
  saved: { lat: number; lng: number; sido?: string; sigungu?: string } | null,
): Promise<AdviceArea | null> {
  let base = saved;
  if (base && !base.sigungu && Number.isFinite(base.lat) && Number.isFinite(base.lng)) {
    const reversed = await reverseGeocode(base.lat, base.lng);
    if (reversed) base = reversed;
  }
  const named = spokenArea(utterance);
  if (named?.sigungu || named?.sido) {
    const stem = areaStem(named.sigungu);
    const same = base?.sigungu && stem && (base.sigungu.includes(stem) || named.sigungu.includes(areaStem(base.sigungu)));
    if (same && base) {
      return {
        lat: base.lat,
        lng: base.lng,
        sido: named.sido || base.sido || "",
        sigungu: named.sigungu || base.sigungu || "",
        label: placeLabel(named.sido || base.sido || "", named.sigungu || base.sigungu || ""),
      };
    }
    const geo = await forwardGeocode(named.sigungu || named.sido);
    if (geo) return { ...geo, sido: geo.sido || named.sido, sigungu: geo.sigungu || named.sigungu, label: placeLabel(geo.sido || named.sido, geo.sigungu || named.sigungu) };
  }
  if (!base || !Number.isFinite(base.lat) || !Number.isFinite(base.lng)) return null;
  const sido = base.sido ?? "";
  const sigungu = base.sigungu ?? "";
  return { lat: base.lat, lng: base.lng, sido, sigungu, label: placeLabel(sido, sigungu) };
}
