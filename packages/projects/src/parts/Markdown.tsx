// The text of a document or work item. Other people wrote it: react-markdown drops raw HTML, links open outside of the
// application, and images are not loaded, because their address could tell somebody who reads the document.
import type { MouseEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useProjects } from "../context.tsx";

interface Node {
  type: string;
  value?: string;
  children?: Node[];
}

/** Keeps the lines as they were written, as comments on GitHub do. */
function remarkLines() {
  const visit = (node: Node) => {
    node.children = node.children?.flatMap((child) => {
      visit(child);
      if (child.type !== "text" || !child.value?.includes("\n")) return [child];
      const lines = child.value.split("\n").map((value): Node => ({ type: "text", value }));
      return lines.flatMap((line, index) => (index === 0 ? [line] : [{ type: "break" }, line]));
    });
  };
  return visit;
}

const PLUGINS = [remarkGfm];
const LINES = [remarkGfm, remarkLines];

/** `lines` is for short texts that people also write without thinking of Markdown: a new line stays one. */
export function Markdown({ text, lines = false }: { text: string; lines?: boolean }) {
  const { openLink } = useProjects();
  const components: Components = {
    a: ({ href, children }) => {
      const open = (event: MouseEvent) => {
        event.preventDefault();
        if (href && /^https?:/i.test(href)) openLink(href);
      };
      return (
        <a href={href} title={href} onClick={open} onAuxClick={open}>
          {children}
        </a>
      );
    },
    img: ({ alt, src }) => <span className="p-muted">{alt || String(src ?? "")}</span>,
  };
  return (
    <div className="p-document">
      <ReactMarkdown remarkPlugins={lines ? LINES : PLUGINS} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
