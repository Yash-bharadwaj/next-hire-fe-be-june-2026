import type { WebSources } from "@/services/templateService";
import { More } from "./More";

/** The pages on the web that an answer is based on. */
export const WebPages = ({ web: { pages, suggestions } }: { web: WebSources }) => (
  <div className="space-y-2">
    {pages.length > 0 && (
      <More title={`Sources (${pages.length})`}>
        <ul className="space-y-1 text-sm">
          {pages.map(({ url, title, site }) => (
            <li key={url} className="[overflow-wrap:anywhere]">
              <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                {title}
              </a>{" "}
              {site !== title && <span className="text-xs text-muted-foreground">{site}</span>}
            </li>
          ))}
        </ul>
      </More>
    )}
    {suggestions && (
      // Google wants its own searches shown beside what was found with them. They can only open a new tab.
      <iframe
        title="Google Search"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={`<base target="_blank"><style>body { margin: 0 }</style>${suggestions}`}
        className="h-16 w-full"
      />
    )}
  </div>
);
