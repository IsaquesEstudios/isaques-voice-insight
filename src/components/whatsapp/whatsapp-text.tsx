import { Fragment, type ReactNode } from "react";

type Rule = { re: RegExp; render: (inner: ReactNode, key: string) => ReactNode };

// Regras do WhatsApp: o marcador precisa estar colado ao texto e fora de palavras.
const RULES: Rule[] = [
  { re: /(^|[^\w`])```([\s\S]+?)```(?=$|[^\w`])/, render: (c, k) => <code key={k} className="font-mono text-[0.92em]">{c}</code> },
  { re: /(^|[^\w`])`([^`\n]+?)`(?=$|[^\w`])/, render: (c, k) => <code key={k} className="rounded bg-foreground/10 px-1 font-mono text-[0.9em]">{c}</code> },
  { re: /(^|[^\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?=$|[^\w*])/, render: (c, k) => <strong key={k} className="font-bold">{c}</strong> },
  { re: /(^|[^\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?=$|[^\w_])/, render: (c, k) => <em key={k}>{c}</em> },
  { re: /(^|[^\w~])~(?!\s)([^~\n]+?)(?<!\s)~(?=$|[^\w~])/, render: (c, k) => <s key={k}>{c}</s> },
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

export function WhatsAppText({ text }: { text: string | null | undefined }) {
  const lines = (text ?? "").split("\n");
  return (
    <>
      {lines.map((line, i) => {
        const k = `l${i}`;
        const br = i < lines.length - 1 ? "\n" : "";
        const quote = /^>\s?(.*)$/.exec(line);
        if (quote) {
          return (
            <span key={k} className="block border-l-4 border-foreground/30 pl-2 opacity-90">
              {inline(quote[1], k)}
            </span>
          );
        }
        const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
        if (bullet) return <Fragment key={k}>{"• "}{inline(bullet[1], k)}{br}</Fragment>;
        return <Fragment key={k}>{inline(line, k)}{br}</Fragment>;
      })}
    </>
  );
}
