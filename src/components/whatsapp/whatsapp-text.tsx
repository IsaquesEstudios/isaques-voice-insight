import { Fragment, type ReactNode } from "react";

type Rule = { re: RegExp; render: (inner: ReactNode, key: string) => ReactNode };

// Regras do WhatsApp: o marcador precisa estar colado ao texto e fora de palavras.
const RULES: Rule[] = [
  { re: /(^|[^\w`])```([\s\S]+?)```(?=$|[^\w`])/, render: (c, k) => <code key={k} className="font-mono text-[0.92em]">{c}</code> },
  { re: /(^|[^\p{L}\p{N}`])`([^`\n]+?)`(?=$|[^\p{L}\p{N}`])/u, render: (c, k) => <code key={k} className="font-mono text-[0.92em]">{c}</code> },
  { re: /(^|[^\p{L}\p{N}*])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?=$|[^\p{L}\p{N}*])/u, render: (c, k) => <strong key={k} className="font-bold">{c}</strong> },
  { re: /(^|[^\p{L}\p{N}_])_(?![\s_])([^_\n]+?)(?<!\s)_(?=$|[^\p{L}\p{N}_])/u, render: (c, k) => <em key={k}>{c}</em> },
  { re: /(^|[^\p{L}\p{N}~])~(?![\s~])([^~\n]+?)(?<!\s)~(?=$|[^\p{L}\p{N}~])/u, render: (c, k) => <s key={k}>{c}</s> },
];

function inline(text: string, key: string, depth = 0): ReactNode[] {
  if (!text) return [];
  let best: { m: RegExpExecArray; rule: Rule; idx: number } | null = null;
  RULES.forEach((rule, idx) => {
    const m = rule.re.exec(text);
    if (m && (!best || m.index + m[1].length < best.m.index + best.m[1].length)) best = { m, rule, idx };
  });
  if (!best) return [text];
  const { m, rule, idx } = best as { m: RegExpExecArray; rule: Rule; idx: number };
  const start = m.index + m[1].length;
  const end = m.index + m[0].length;
  const isCode = idx < 2;
  const inner = isCode || depth > 4 ? m[2] : inline(m[2], `${key}i`, depth + 1);
  return [text.slice(0, start), rule.render(inner, `${key}-${start}`), ...inline(text.slice(end), `${key}r${end}`, depth)];
}

function formattedLines(text: string, key: string, startsLine: boolean) {
  const lines = text.split("\n");
  return (
    <Fragment key={key}>
      {lines.map((line, i) => {
        const k = `${key}l${i}`;
        const br = i < lines.length - 1 ? "\n" : "";
        const atLineStart = startsLine || i > 0;
        // A referência mantém "> " e a numeração visíveis; só os marcadores viram "• ".
        const bullet = atLineStart ? /^([ \t]*)[-*] (.+)$/.exec(line) : null;
        if (bullet) return <Fragment key={k}>{bullet[1]}{"• "}{inline(bullet[2], k)}{br}</Fragment>;
        return <Fragment key={k}>{inline(line, k)}{br}</Fragment>;
      })}
    </Fragment>
  );
}

export function WhatsAppText({ text }: { text: string | null | undefined }) {
  const source = (text ?? "").replace(/\r\n?/g, "\n");
  const nodes: ReactNode[] = [];
  // Separar código antes das linhas preserva blocos multilinha e seus marcadores literais.
  const code = /(^|[^\p{L}\p{N}`])(```([\s\S]+?)```|`([^`\n]+?)`)(?=$|[^\p{L}\p{N}`])/gu;
  let cursor = 0;
  for (const match of source.matchAll(code)) {
    const start = match.index + match[1].length;
    nodes.push(formattedLines(source.slice(cursor, start), `text${cursor}`, cursor === 0 || source[cursor - 1] === "\n"));
    nodes.push(<code key={`code${start}`} className="font-mono text-[0.92em]">{match[3] ?? match[4]}</code>);
    cursor = match.index + match[0].length;
  }
  nodes.push(formattedLines(source.slice(cursor), `text${cursor}`, cursor === 0 || source[cursor - 1] === "\n"));
  return <>{nodes}</>;
}
