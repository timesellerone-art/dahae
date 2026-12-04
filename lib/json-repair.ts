const COMMANDS = [
  "overrightarrow", "underline", "overline", "underbrace", "overbrace", "displaystyle", "operatorname",
  "varepsilon", "varnothing", "therefore", "impliedby", "rightarrow", "leftarrow", "infty", "dfrac",
  "tfrac", "cfrac", "sqrt", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "theta", "alpha",
  "beta", "gamma", "delta", "epsilon", "lambda", "sigma", "omega", "varphi", "begin", "mathbb",
  "mathcal", "mathfrak", "langle", "rangle", "lfloor", "rfloor", "newline", "implies", "because",
  "parallel", "triangle", "partial", "nabla", "subset", "subseteq", "notin", "mapsto", "forall",
  "exists", "approx", "equiv", "qquad", "mathrm", "mathbf", "mathit", "binom", "degree", "limits",
  "cancel", "boxed", "propto", "simeq", "emptyset", "setminus", "oplus", "otimes", "cdots", "ldots",
  "vdots", "ddots", "textstyle", "right", "left", "frac", "sqrt", "sinh", "cosh", "tanh", "sin",
  "cos", "tan", "cot", "sec", "csc", "log", "lim", "phi", "psi", "rho", "tau", "eta", "kappa", "sum",
  "prod", "int", "oint", "hat", "bar", "vec", "tilde", "dot", "ddot", "times", "cdot", "div", "leq",
  "geq", "neq", "approx", "quad", "text", "circ", "angle", "perp", "prime", "max", "min", "exp",
  "gcd", "det", "dim", "inf", "sup", "bigg", "Bigg", "nless", "ngtr", "nleq", "ngeq", "nmid", "land",
  "vert", "Vert", "lceil", "rceil", "wedge", "bullet", "pi", "mu", "nu", "xi", "ne", "pm", "mp", "to",
  "in", "ni", "ll", "gg", "cap", "cup", "vee", "sim", "cong", "mid", "top", "bot", "neg", "iff", "not",
  "big", "Big", "ln", "le", "ge",
].sort((left, right) => right.length - left.length);

function commandAt(source: string): string {
  for (const name of COMMANDS) {
    if (!source.startsWith(name)) continue;
    const next = source[name.length] ?? "";
    if (!/[A-Za-z]/.test(next)) return name;
  }
  if (source.length >= 2 && /^[A-Za-z]+$/.test(source) && COMMANDS.some((name) => name.startsWith(source))) return source;
  return "";
}

export function repairJson(input: string): string {
  let out = "";
  let inString = false;
  const stack: string[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (inString) {
      if (char === "\\") {
        const rest = input.slice(index + 1);
        const command = commandAt(rest);
        if (command) {
          out += `\\\\${command}`;
          index += command.length;
          continue;
        }
        const next = rest[0] ?? "";
        if (next === "u" && /^[0-9a-fA-F]{4}/.test(rest.slice(1, 5)) && !/[A-Za-z]/.test(rest[5] ?? "")) {
          out += input.slice(index, index + 6);
          index += 5;
          continue;
        }
        if (next && "\"\\/bfnrt".includes(next)) {
          out += `\\${next}`;
          index += 1;
          continue;
        }
        out += "\\\\";
        continue;
      }
      if (char === "\"") {
        inString = false;
        out += char;
        continue;
      }
      if (char === "\n" || char === "\r") {
        out += "\\n";
        continue;
      }
      if (char < " ") continue;
      out += char;
      continue;
    }
    if (char === "\"") {
      inString = true;
      out += char;
      continue;
    }
    if (char === "{" || char === "[") stack.push(char);
    else if ((char === "}" || char === "]") && stack.at(-1) === (char === "}" ? "{" : "[")) stack.pop();
    out += char;
  }
  if (inString) out += "\"";
  out = out.replace(/,\s*$/g, "");
  while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  return out.replace(/,(\s*[}\]])/g, "$1");
}

export function parseLooseJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = trimmed.search(/[\[{]/);
  const body = start >= 0 ? trimmed.slice(start) : trimmed;
  const repaired = repairJson(body);
  try {
    return JSON.parse(repaired);
  } catch {
    return JSON.parse(body);
  }
}

export function salvageStudyText(raw: string): string {
  try {
    const data = parseLooseJson(raw) as { reply?: unknown };
    if (data && typeof data === "object" && typeof data.reply === "string" && data.reply.trim()) return data.reply.trim();
  } catch {
    // 아래 헤더 추출로 이어간다.
  }
  const header = raw.search(/(?:^|\n)\s*\[?\s*(?:인식된\s*문제\s*핵심\s*조건|Step\s*1\b|1\s*[.)]\s*정답)/);
  if (header < 0) return "";
  return raw
    .slice(header)
    .replace(/```/g, "")
    .replace(/"\s*,\s*"speech"[\s\S]*$/i, "")
    .replace(/"\s*}\s*$/g, "")
    .trim();
}

export function looksLikeJson(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.startsWith("```") || /"reply"\s*:/.test(trimmed);
}
