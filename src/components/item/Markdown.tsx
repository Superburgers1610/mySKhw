import { Fragment } from 'react';
import { parseMarkdown, type Inline } from '@/domain/markdown';

/** An item description: the safe subset, rendered as elements (never as HTML). */
export function Markdown({ source }: { source: string }) {
  return (
    <div className="flex flex-col gap-2">
      {parseMarkdown(source).map((block, i) =>
        block.kind === 'paragraph' ? (
          <p key={i}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inlines nodes={line} />
              </Fragment>
            ))}
          </p>
        ) : (
          (() => {
            const List = block.ordered ? 'ol' : 'ul';
            return (
              <List key={i} className={`pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inlines nodes={item} />
                  </li>
                ))}
              </List>
            );
          })()
        ),
      )}
    </div>
  );
}

function Inlines({ nodes }: { nodes: Inline[] }) {
  return nodes.map((n, i) => {
    switch (n.kind) {
      case 'text':
        return <Fragment key={i}>{n.text}</Fragment>;
      case 'bold':
        return (
          <b key={i} className="font-semibold">
            <Inlines nodes={n.children} />
          </b>
        );
      case 'italic':
        return (
          <i key={i}>
            <Inlines nodes={n.children} />
          </i>
        );
      case 'code':
        return (
          <code key={i} className="rounded-check bg-surface-2 px-1 text-small">
            {n.text}
          </code>
        );
      case 'link':
        return (
          <a
            key={i}
            href={n.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="font-medium text-accent underline underline-offset-2"
          >
            <Inlines nodes={n.children} />
          </a>
        );
    }
  });
}
