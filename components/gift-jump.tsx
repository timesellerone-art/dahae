export function GiftJump({ url, inKakao }: { url: string; inKakao: boolean }) {
  const open = inKakao
    ? `window.open(${JSON.stringify(url)},"_blank","noopener");`
    : `window.location.replace(${JSON.stringify(url)});`;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F7F8F6] px-6">
      {inKakao ? null : <meta httpEquiv="refresh" content={`0;url=${url}`} />}
      <a
        href={url}
        target={inKakao ? "_blank" : undefined}
        rel="noopener noreferrer"
        className="flex min-h-16 w-full max-w-sm items-center justify-center rounded-full bg-[#1B4332] px-6 text-center text-[1.35rem] font-black text-white"
      >
        쿠팡에서 바로 사주기
      </a>
      <script dangerouslySetInnerHTML={{ __html: open }} />
    </main>
  );
}
