// Safe markdown subset for item descriptions: bold, italic, bullet and numbered lists,
// links and inline code. It parses to a small tree the UI renders as React elements, so raw
// HTML can never reach the page (no innerHTML anywhere).

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  { kind: 'paragraph'; lines: Inline[][] } | { kind: 'list'; ordered: boolean; items: Inline[][] };

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/** Blocks are split by blank lines; consecutive list lines form one list. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: Inline[][] | null = null;
  let list: Extract<Block, { kind: 'list' }> | null = null;
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (!line.trim()) {
      paragraph = null;
      list = null;
    } else if (bullet || numbered) {
      paragraph = null;
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        list = { kind: 'list', ordered, items: [] };
        blocks.push(list);
      }
      list.items.push(parseInline((bullet ?? numbered)![1]!));
    } else {
      list = null;
      if (!paragraph) {
        paragraph = [];
        blocks.push({ kind: 'paragraph', lines: paragraph });
      }
      paragraph.push(parseInline(line.trim()));
    }
  }
  return blocks;
}

/** Only web and mail links; anything else (javascript:, data:…) stays plain text. */
const isSafeHref = (href: string): boolean => /^(https?:\/\/|mailto:)/i.test(href);

// `code`, **bold**, *italic* / _italic_, [text](url), in that order of precedence.
const TOKEN =
  /`([^`]+)`|\*\*(.+?)\*\*|\*([^*\s][^*]*?)\*|_([^_\s][^_]*?)_|\[([^\]]+)\]\(([^)\s]+)\)/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let rest = text;
  while (rest) {
    const m = TOKEN.exec(rest);
    if (!m) {
      out.push({ kind: 'text', text: rest });
      break;
    }
    if (m.index > 0) out.push({ kind: 'text', text: rest.slice(0, m.index) });
    const [whole, code, bold, star, underscore, label, href] = m;
    if (code !== undefined) out.push({ kind: 'code', text: code });
    else if (bold !== undefined) out.push({ kind: 'bold', children: parseInline(bold) });
    else if (star !== undefined || underscore !== undefined)
      out.push({ kind: 'italic', children: parseInline((star ?? underscore)!) });
    else if (isSafeHref(href!))
      out.push({ kind: 'link', href: href!, children: parseInline(label!) });
    else out.push({ kind: 'text', text: whole });
    rest = rest.slice(m.index + whole.length);
  }
  // Merge neighbouring text runs (e.g. an unsafe link kept as text).
  return out.reduce<Inline[]>((acc, node) => {
    const last = acc[acc.length - 1];
    if (node.kind === 'text' && last?.kind === 'text') last.text += node.text;
    else acc.push(node);
    return acc;
  }, []);
}
