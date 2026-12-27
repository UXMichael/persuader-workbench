// The text of a document. Other people wrote it: react-markdown drops raw HTML, links open outside of the
// application, and images are not loaded, because their address could tell somebody who reads the document.
import type { MouseEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useProjects } from "../context.tsx";

const plugins = [remarkGfm];

export function Markdown({ text }: { text: string }) {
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
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
