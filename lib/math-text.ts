const SUP: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
};

const COMMANDS: Record<string, string> = {
  times: "×",
  cdot: "·",
  div: "÷",
  pm: "±",
  mp: "∓",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  infty: "∞",
  pi: "π",
  theta: "θ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  degree: "°",
  circ: "°",
  ldots: "…",
  cdots: "⋯",
  quad: " ",
  qquad: " ",
};

const SKIP = new Set(["left", "right", "text", "mathrm", "mathbf", "operatorname", "displaystyle", "limits", "big", "Big"]);

function readGroup(source: string, start: number): { inner: string; end: number } | null {
  let index = start;
  while (source[index] === " ") index += 1;
  if (source[index] !== "{") return null;
  let depth = 0;
  for (let cursor = index; cursor < source.length; cursor += 1) {
    if (source[cursor] === "{") depth += 1;
    else if (source[cursor] === "}") {
      depth -= 1;
      if (depth === 0) return { inner: source.slice(index + 1, cursor), end: cursor + 1 };
    }
  }
  return null;
}

function readParen(source: string, start: number): { inner: string; end: number } | null {
  if (source[start] !== "(") return null;
  let depth = 0;
  for (let cursor = start; cursor < source.length; cursor += 1) {
    if (source[cursor] === "(") depth += 1;
    else if (source[cursor] === ")") {
      depth -= 1;
      if (depth === 0) return { inner: source.slice(start + 1, cursor), end: cursor + 1 };
    }
  }
  return null;
}

function formatExp(inner: string): string {
  const exp = inner.trim();
  if (SUP[exp]) return SUP[exp];
  return `^(${exp})`;
}

function convertExpr(source: string): string {
  let index = 0;
  let out = "";
  while (index < source.length) {
    if (source.startsWith("\\dfrac", index) || source.startsWith("\\tfrac", index) || source.startsWith("\\frac", index)) {
      const width = source.startsWith("\\frac", index) ? 5 : 6;
      let cursor = index + width;
      const num = readGroup(source, cursor);
      const den = num ? readGroup(source, num.end) : null;
      if (num && den) {
        const left = convertExpr(num.inner).trim();
        const right = convertExpr(den.inner).trim();
        const wrap = (part: string) => (/[+\-−×÷/]/.test(part) ? `(${part})` : part);
        out += `${wrap(left)}/${wrap(right)}`;
        index = den.end;
        continue;
      }
    }
    if (source.startsWith("\\sqrt", index)) {
      let cursor = index + 5;
      let root = "";
      if (source[cursor] === "[") {
        const end = source.indexOf("]", cursor);
        if (end > cursor) {
          root = convertExpr(source.slice(cursor + 1, end)).trim();
          cursor = end + 1;
        }
      }
      const body = readGroup(source, cursor);
      if (body) {
        const inside = convertExpr(body.inner).trim();
        const mark = !root || root === "2" ? "" : SUP[root] || root;
        const shown = /[+\-−×÷/]/.test(inside) ? `(${inside})` : inside;
        out += `${mark}√${shown}`;
        index = body.end;
        continue;
      }
    }
    if (source[index] === "^") {
      let cursor = index + 1;
      while (source[cursor] === " ") cursor += 1;
      if (source[cursor] === "{") {
        const group = readGroup(source, cursor);
        if (group) {
          out += formatExp(convertExpr(group.inner));
          index = group.end;
          continue;
        }
      }
      const paren = source[cursor] === "(" ? readParen(source, cursor) : null;
      if (paren) {
        out += formatExp(convertExpr(paren.inner));
        index = paren.end;
        continue;
      }
      const digit = source.slice(cursor).match(/^[0-9]/);
      if (digit) {
        out += formatExp(digit[0]);
        index = cursor + 1;
        continue;
      }
    }
    if (source[index] === "\\" && /[a-zA-Z]/.test(source[index + 1] || "")) {
      const name = source.slice(index + 1).match(/^[a-zA-Z]+/)?.[0] ?? "";
      if (COMMANDS[name] || SKIP.has(name)) {
        out += COMMANDS[name] ?? "";
        index += 1 + name.length;
        continue;
      }
    }
    if (source[index] === "{" || source[index] === "}") {
      index += 1;
      continue;
    }
    out += source[index];
    index += 1;
  }
  return out;
}

function readable(input: string): string {
  return input
    .replace(/```[a-z]*\n?([\s\S]*?)```/gi, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\/[^/\n]{1,48}\//g, (chunk) => (/[ˈˌəɪʊɛæɑɔʌθðʃʒŋɜː]/.test(chunk) ? "" : chunk))
    .replace(/[ˈˌ\uFFFD]/g, "");
}

export function plainMath(input: string): string {
  const unwrapped = readable(input)
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\\\[([\s\S]*?)\\\]/g, "$1")
    .replace(/\\\(([\s\S]*?)\\\)/g, "$1")
    .replace(/\$([^$\n]+)\$/g, "$1")
    .replace(/\$/g, "");
  return convertExpr(unwrapped)
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function particle(word: string): "은" | "는" {
  const last = word.trim().slice(-1);
  if (/[013678]/.test(last)) return "은";
  if (/[2459]/.test(last)) return "는";
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? "는" : "은";
  return "는";
}

function exponentSpeech(exp: string): string {
  const trimmed = exp.trim();
  const negative = trimmed.startsWith("-") || trimmed.startsWith("−");
  const body = trimmed.replace(/^[-−]\s*/, "");
  const frac = body.match(/^(\d+)\s*\/\s*(\d+)$/);
  const phrase = frac ? `${frac[2]}분의 ${frac[1]}제곱` : body === "2" ? "제곱" : body === "3" ? "세제곱" : `${body}제곱`;
  return negative ? `마이너스 ${phrase}` : phrase;
}

export function speakMath(input: string): string {
  let spoken = plainMath(input);
  spoken = spoken.replace(/([0-9a-zA-Z가-힣π]+)\s*\^\(\s*([^)]+?)\s*\)/g, (_, base: string, exp: string) => `${base}의 ${exponentSpeech(exp)}`);
  spoken = spoken.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹])√\s*\(?([0-9a-zA-Z가-힣.]+)\)?/g, (_, mark: string, body: string) => {
    const name = mark === "³" ? "세제곱근" : mark === "⁴" ? "네제곱근" : "제곱근";
    return `${name} ${body}`;
  });
  spoken = spoken.replace(/√\s*\(?([0-9a-zA-Z가-힣.]+)\)?/g, "제곱근 $1");
  spoken = spoken.replace(/([0-9a-zA-Z가-힣π]+)²/g, "$1의 제곱");
  spoken = spoken.replace(/([0-9a-zA-Z가-힣π]+)³/g, "$1의 세제곱");
  spoken = spoken.replace(/×/g, " 곱하기 ").replace(/÷/g, " 나누기 ").replace(/·/g, " 곱하기 ");
  spoken = spoken.replace(/(\S+)\s*=\s*(\S+)/g, (_, left: string, right: string) => `${left}${particle(left)} ${right}`);
  spoken = spoken.replace(/([A-Za-z])_\{?(\d+)\}?/g, "$1 아래첨자 $2");
  return spoken
    .replace(/[$\\^_{}#*`~|]/g, " ")
    .replace(/\b(frac|sqrt|times|cdot|left|right)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
}

function stripSpeechDump(input: string): string {
  return input
    .replace(/"speech"\s*:\s*"(?:\\.|[^"\\])*"\s*,?/gi, "")
    .replace(/\n[ \t]*"?speech"?[ \t]*[:：][ \t]*[^\n]*$/i, "")
    .replace(/\n[ \t]*"?speech"?[ \t]*[:：]?[ \t]*\n[\s\S]*$/i, "");
}

export function presentStudy(input: string): string {
  return stripSpeechDump(input)
    .replace(/```[a-z]*\n?([\s\S]*?)```/gi, "$1")
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, "")
    .replace(/\/[^/\n]{1,48}\//g, (chunk) => (/[ˈˌəɪʊɛæɑɔʌθðʃʒŋɜː]/.test(chunk) ? "" : chunk))
    .replace(/[ˈˌ\uFFFD]/g, "")
    .replace(/쿠팡 파트너스[\s\S]*?수수료를 제공받습니다\.?/g, "")
    .replace(/일정액의 수수료를 제공받을 수 있습니다\.?/g, "")
    .replace(/https?:\/\/(?:[\w.-]+\.)?(?:coupang\.com|link\.coupang\.com)\S*/gi, "")
    .replace(/[^\n]*쿠팡[^\n]*/g, "")
    .replace(/^\s*\[?\s*풀이\s*요점\s*\]?\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
