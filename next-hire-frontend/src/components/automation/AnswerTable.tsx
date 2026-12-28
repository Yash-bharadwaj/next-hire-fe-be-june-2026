import { ExternalLink } from "lucide-react";
import { hostOf } from "@/lib/automations";
import type { WebSources } from "@/services/templateService";

interface AnswerTableProps {
  name: string;
  columns: string[];
  rows: string[][];
  /** What the agent read on the web, for the names of the sites that it links to. */
  web?: WebSources | null;
}

const isAddress = (text: string) => /^https?:\/\/\S+$/i.test(text);

/** A table that an AI agent answered with. An address in it is a link to its page. */
export const AnswerTable = ({ name, columns, rows, web }: AnswerTableProps) => (
  <div className="overflow-x-auto rounded-md border bg-background">
    <table aria-label={name} className="w-full text-left text-sm [overflow-wrap:break-word]">
      <thead className="border-b bg-surface text-xs text-muted-foreground">
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col" className="px-3 py-2 font-medium">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((row, index) => (
          <tr key={index} className="align-top">
            {row.map((cell, column) => (
              <td key={columns[column]} className={column === 0 ? "whitespace-nowrap px-3 py-2" : "min-w-32 px-3 py-2"}>
                {isAddress(cell) ? (
                  <a
                    href={cell}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 whitespace-nowrap text-blue-700 hover:underline"
                  >
                    {web?.pages.find(({ url }) => url === cell)?.site ?? hostOf(cell).replace(/^www\./, "")}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : (
                  cell || "—"
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
