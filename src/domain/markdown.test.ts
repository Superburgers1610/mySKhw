import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown } from './markdown';

describe('parseMarkdown (safe subset)', () => {
  it('splits paragraphs and lists', () => {
    const blocks = parseMarkdown(
      "Write up Tuesday's lab. **Include** the error analysis.\n\n- Data table\n- *Two* sources\n\n1. First\n2. Second",
    );
    expect(blocks.map((b) => b.kind)).toEqual(['paragraph', 'list', 'list']);
    expect(blocks[1]).toMatchObject({
      ordered: false,
      items: [[{ text: 'Data table' }], expect.any(Array)],
    });
    expect(blocks[2]).toMatchObject({ ordered: true });
  });

  it('keeps line breaks inside a paragraph', () => {
    expect(parseMarkdown('one\ntwo')).toEqual([
      {
        kind: 'paragraph',
        lines: [[{ kind: 'text', text: 'one' }], [{ kind: 'text', text: 'two' }]],
      },
    ]);
  });

  it('parses bold, italic, code and safe links', () => {
    expect(parseInline('a **b** _c_ `d` [e](https://x.org)')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'bold', children: [{ kind: 'text', text: 'b' }] },
      { kind: 'text', text: ' ' },
      { kind: 'italic', children: [{ kind: 'text', text: 'c' }] },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: 'd' },
      { kind: 'text', text: ' ' },
      { kind: 'link', href: 'https://x.org', children: [{ kind: 'text', text: 'e' }] },
    ]);
  });

  it('never turns HTML or unsafe links into markup', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'text', text: '<img src=x onerror=alert(1)>' },
    ]);
    expect(parseInline('[x](javascript:alert(1))')).toEqual([
      { kind: 'text', text: '[x](javascript:alert(1))' },
    ]);
  });
});
