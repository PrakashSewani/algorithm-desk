// A deliberately small Markdown renderer. It produces React elements only —
// no HTML strings, no dangerouslySetInnerHTML — so user-authored statements
// can never inject markup or scripts.
//
// Supported: ATX headings (#..######), paragraphs, **bold** / __bold__,
// *italic* / _italic_, `inline code`, fenced code blocks (``` or ~~~),
// unordered (-, *, +) and ordered (1.) lists, > blockquotes, --- rules,
// and hard line breaks inside paragraphs.

import type { ReactNode } from "react";

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "code"; lang: string; text: string }
  | { type: "list"; ordered: boolean; start: number; items: string[] }
  | { type: "quote"; lines: string[] }
  | { type: "rule" };

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const UL_ITEM = /^\s{0,3}[-*+]\s+(.*)$/;
const OL_ITEM = /^\s{0,3}(\d{1,9})[.)]\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

export function isClosingFence(line: string, marker: string): boolean {
  const match = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
  return Boolean(match && match[1][0] === marker[0] && match[1].length >= marker.length);
}

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !isClosingFence(lines[i], marker)) {
        body.push(lines[i]);
        i++;
      }
      i++; // closing fence (or EOF)
      blocks.push({ type: "code", lang: fence[2] || "", text: body.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        quoteLines.push(lines[i].match(QUOTE)![1]);
        i++;
      }
      blocks.push({ type: "quote", lines: quoteLines });
      continue;
    }

    const ul = line.match(UL_ITEM);
    const ol = line.match(OL_ITEM);
    if (ul || ol) {
      const ordered = Boolean(ol);
      const items: string[] = [];
      const itemPattern = ordered ? OL_ITEM : UL_ITEM;
      while (i < lines.length) {
        const current = lines[i];
        const match = current.match(itemPattern);
        if (match) {
          items.push(ordered ? match[2] : match[1]);
          i++;
        } else if (current.trim() && /^\s{2,}\S/.test(current) && items.length) {
          // Continuation line of the previous item.
          items[items.length - 1] += ` ${current.trim()}`;
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: "list", ordered, start: ordered ? Number(ol![1]) : 1, items });
      continue;
    }

    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !FENCE.test(lines[i]) &&
      !HEADING.test(lines[i]) &&
      !RULE.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !(paragraph.length && (UL_ITEM.test(lines[i]) || OL_ITEM.test(lines[i])))
    ) {
      paragraph.push(lines[i]);
      i++;
    }
    if (paragraph.length === 0) {
      // Defensive: never loop forever on an unexpected line.
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push({ type: "paragraph", lines: paragraph });
  }

  return blocks;
}

// Inline: code spans first (their content is literal), then bold, then italic.
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^*\s](?:[\s\S]*?[^*\s])?)\*|(^|[^\w])_([^_\s](?:[\s\S]*?[^_\s])?)_(?!\w)/;

export function renderInline(text: string, keyPrefix = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let index = 0;
  while (rest) {
    const match = rest.match(INLINE);
    if (!match || match.index === undefined) {
      out.push(rest);
      break;
    }
    let start = match.index;
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) {
      if (start > 0) out.push(rest.slice(0, start));
      out.push(<code key={key}>{match[2].replace(/^ (.*) $/, "$1")}</code>);
    } else if (match[3] !== undefined || match[4] !== undefined) {
      if (start > 0) out.push(rest.slice(0, start));
      out.push(<strong key={key}>{renderInline(match[3] ?? match[4], key)}</strong>);
    } else if (match[5] !== undefined) {
      if (start > 0) out.push(rest.slice(0, start));
      out.push(<em key={key}>{renderInline(match[5], key)}</em>);
    } else {
      // _italic_ — the first group captured the preceding boundary character.
      const boundary = match[6] ?? "";
      start += boundary.length;
      if (start > 0) out.push(rest.slice(0, start));
      out.push(<em key={key}>{renderInline(match[7], key)}</em>);
    }
    rest = rest.slice(match.index + match[0].length);
  }
  return out;
}

function renderParagraphLines(lines: string[], key: string): ReactNode[] {
  const out: ReactNode[] = [];
  lines.forEach((line, index) => {
    const hardBreak = /( {2,}|\\)$/.test(line);
    const content = line.replace(/( {2,}|\\)$/, "").trim();
    out.push(...renderInline(content, `${key}-${index}`));
    if (index < lines.length - 1) out.push(hardBreak ? <br key={`${key}-br-${index}`} /> : " ");
  });
  return out;
}

export function Markdown({ source, className = "ad-markdown" }: { source: string; className?: string }) {
  const blocks = parseBlocks(source);
  return (
    <div className={className}>
      {blocks.map((block, index) => {
        const key = `b${index}`;
        switch (block.type) {
          case "heading": {
            const content = renderInline(block.text, key);
            if (block.level === 1) return <h1 key={key}>{content}</h1>;
            if (block.level === 2) return <h2 key={key}>{content}</h2>;
            if (block.level === 3) return <h3 key={key}>{content}</h3>;
            if (block.level === 4) return <h4 key={key}>{content}</h4>;
            if (block.level === 5) return <h5 key={key}>{content}</h5>;
            return <h6 key={key}>{content}</h6>;
          }
          case "code":
            return (
              <pre key={key} data-language={block.lang || undefined}>
                <code>{block.text}</code>
              </pre>
            );
          case "list": {
            const items = block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{renderInline(item, `${key}-${itemIndex}`)}</li>);
            return block.ordered ? <ol key={key} start={block.start}>{items}</ol> : <ul key={key}>{items}</ul>;
          }
          case "quote":
            return <blockquote key={key}>{renderParagraphLines(block.lines, key)}</blockquote>;
          case "rule":
            return <hr key={key} />;
          default:
            return <p key={key}>{renderParagraphLines(block.lines, key)}</p>;
        }
      })}
    </div>
  );
}
