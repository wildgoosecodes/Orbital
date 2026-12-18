import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

// Styled to read like chat, not a document: compact spacing, text tokens only.
// react-markdown never renders raw HTML from the reply, so model output can't inject markup.
const components: Components = {
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-orbital-text">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-orbital-text-faint">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:text-orbital-text-faint">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  h1: ({ children }) => <p className="mb-1 mt-3 font-display text-base font-bold text-orbital-text first:mt-0">{children}</p>,
  h2: ({ children }) => <p className="mb-1 mt-3 font-display text-base font-bold text-orbital-text first:mt-0">{children}</p>,
  h3: ({ children }) => <p className="mb-1 mt-3 font-semibold text-orbital-text first:mt-0">{children}</p>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-orbital-accent-2 underline underline-offset-2">
      {children}
    </a>
  ),
  // Block code scrolls inside its own box instead of widening the whole chat.
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-cosmic-surface-3 p-3 font-mono text-[13px] [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => <code className="rounded bg-cosmic-surface-3 px-1 py-0.5 font-mono text-[13px]">{children}</code>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-cosmic-border pl-3 text-orbital-text-muted">{children}</blockquote>,
  hr: () => <hr className="my-3 border-cosmic-border" />,
  // Never fetch an image (see below); show its alt text in its place.
  img: ({ alt }) => (alt ? <span className="text-orbital-text-muted">[{alt}]</span> : null),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-xl border border-cosmic-border">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  ),
  // style carries GFM column alignment (---: / :---:).
  th: ({ children, style }) => (
    <th style={style} className="border-b border-cosmic-border px-3 py-1.5 text-xs font-semibold text-orbital-text-faint">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="border-b border-cosmic-border/50 px-3 py-1.5">
      {children}
    </td>
  ),
};

/** Renders an Orbital reply's Markdown (bold, lists, headings, tables, links, line breaks).
 *  Images are dropped, keeping only their alt text: an image URL in a reply would load from an
 *  arbitrary server, a channel injected text could use to send the user's data out. */
export default function MessageMarkdown({ children }: { children: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm, remarkBreaks]} components={components}>
      {children}
    </Markdown>
  );
}
