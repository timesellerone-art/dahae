import { NextResponse } from "next/server";

type SharePayload = {
  title: string;
  text: string;
  url: string;
  imageBase64?: string;
  imageMimeType?: string;
};

function bridgeHtml(payload: SharePayload): string {
  const json = JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ORBA</title>
</head>
<body>
  <p>받은 내용을 열고 있어요.</p>
  <script>
    try { sessionStorage.setItem("dahae-share", ${JSON.stringify(json)}); } catch (e) {}
    location.replace("/");
  </script>
</body>
</html>`;
}

function messageHtml(message: string): string {
  return `<!doctype html>
<html lang="ko">
<head><meta charset="utf-8" /><title>ORBA</title></head>
<body>
  <p>${message}</p>
  <p><a href="/">ORBA 열기</a></p>
</body>
</html>`;
}

export async function GET(request: Request) {
  return NextResponse.redirect(new URL("/", request.url));
}

export async function POST(request: Request) {
  const form = await request.formData();
  const payload: SharePayload = {
    title: String(form.get("title") ?? "").slice(0, 300),
    text: String(form.get("text") ?? "").slice(0, 4000),
    url: String(form.get("url") ?? "").slice(0, 1000),
  };
  const media = form.get("media");
  if (media instanceof Blob && media.size > 0) {
    if (media.size > 1_200_000) {
      return new NextResponse(messageHtml("사진이 커요. 앱에서 사진 버튼을 눌러 주세요."), {
        status: 413,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    const bytes = Buffer.from(await media.arrayBuffer());
    payload.imageBase64 = bytes.toString("base64");
    payload.imageMimeType = media.type || "image/jpeg";
  }
  if (!payload.title && !payload.text && !payload.url && !payload.imageBase64) {
    return new NextResponse(messageHtml("공유된 내용이 비어 있어요."), {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  return new NextResponse(bridgeHtml(payload), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
