import { ImageResponse } from "next/og";

export const instant = false;

const FONT_URL = "https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-kr@5.2.8/korean-700-normal.woff";
let fontData: ArrayBuffer | null = null;

async function koreanGothic(): Promise<ArrayBuffer> {
  if (fontData) return fontData;
  const response = await fetch(FONT_URL);
  if (!response.ok) throw new Error("상품 카드 글꼴을 불러오지 못했어요.");
  fontData = await response.arrayBuffer();
  return fontData;
}

export async function GET(request: Request) {
  const item = new URL(request.url).searchParams.get("item")?.trim().slice(0, 40) || "선물";
  const font = await koreanGothic();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F7F4EC",
          padding: "40px 56px",
          wordBreak: "keep-all",
          textAlign: "center",
          fontFamily: "Noto Sans KR",
        }}
      >
        <div style={{ display: "flex" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: 999,
              background: "#14452F",
              color: "#FFFFFF",
              fontSize: 28,
              fontWeight: 700,
              padding: "12px 22px",
            }}
          >
            🎁 다해줘 선물 조르기
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            wordBreak: "keep-all",
            color: "#1F2937",
            fontSize: item.length > 14 ? 52 : 72,
            fontWeight: 700,
            lineHeight: 1.25,
          }}
        >
          {item}
        </div>
        <div style={{ display: "flex", color: "#14452F", fontSize: 30, fontWeight: 700 }}>
          눌러서 쿠팡 최저가로 바로 사주기 →
        </div>
      </div>
    ),
    {
      width: 800,
      height: 420,
      emoji: "twemoji",
      fonts: [{ name: "Noto Sans KR", data: font, weight: 700, style: "normal" }],
    },
  );
}
