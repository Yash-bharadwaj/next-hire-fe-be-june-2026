import { Link } from "react-router-dom";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/format";
import type { Amounts } from "@/services/reportService";

interface ReportRow {
  name: string;
  active_jobs: number;
  applications: number;
  placements: number;
  revenue: Amounts;
}

interface ReportTableProps<Row extends ReportRow> {
  title: string;
  rows: Row[];
  nameLabel: string;
  linkOf?: (row: Row) => string | undefined;
  /** A column of its own, after the name. */
  more: { label: string; of: (row: Row) => string | number };
  currency: string;
  emptyText: string;
}

/** Clients or industries, with what they brought in. */
export const ReportTable = <Row extends ReportRow>({
  title,
  rows,
  nameLabel,
  linkOf,
  more,
  currency,
  emptyText,
}: ReportTableProps<Row>) => (
  <SectionCard title={title}>
    {rows.length === 0 ? (
      <EmptyState compact title={emptyText} />
    ) : (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{nameLabel}</TableHead>
            <TableHead>{more.label}</TableHead>
            <TableHead className="text-right">Active Jobs</TableHead>
            <TableHead className="text-right">Applications</TableHead>
            <TableHead className="text-right">Placements</TableHead>
            <TableHead className="text-right">Revenue</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const link = linkOf?.(row);
            return (
              <TableRow key={link ?? row.name}>
                <TableCell className="font-medium">
                  {link ? (
                    <Link to={link} className="text-blue-600 hover:text-blue-800 hover:underline">
                      {row.name}
                    </Link>
                  ) : (
                    row.name
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{more.of(row)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.active_jobs}</TableCell>
                <TableCell className="text-right tabular-nums">{row.applications}</TableCell>
                <TableCell className="text-right tabular-nums">{row.placements}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.revenue[currency] ? formatCurrency(row.revenue[currency], currency) : "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    )}
  </SectionCard>
);
