export function GiftJump({ href, fallback }: { href: string; fallback: string }) {
  const jump = `location.replace(${JSON.stringify(href)});setTimeout(function(){location.replace(${JSON.stringify(fallback)})},500);`;
  return <script dangerouslySetInnerHTML={{ __html: jump }} />;
}
