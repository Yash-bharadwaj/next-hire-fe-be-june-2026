import type { ExportOptions } from "@/components/shared/ExportMenu";
import type { Report, ReportBar, ReportClient, ReportIndustry } from "@/services/reportService";
import type { CsvColumn } from "@/utils/csv";

type Row = ReportBar | ReportClient | ReportIndustry;

/** What is exported of a tab: the numbers behind its charts, or its table. */
export const exportOf = (
  report: Report,
  tab: string,
  titleOfBar: (bar: ReportBar) => string,
): Pick<ExportOptions<Row>, "name" | "fileName" | "columns" | "fetchRows"> => {
  const revenue = report.currencies.map((currency) => ({
    header: `Revenue (${currency})`,
    accessor: (row: Row) => row.revenue[currency] ?? 0,
  }));
  const build = <One extends Row>(name: string, rows: One[], columns: CsvColumn<One>[]) => ({
    name,
    fileName: name.toLowerCase().replace(" ", "-"),
    columns: [...columns, ...revenue] as CsvColumn<Row>[],
    fetchRows: () => rows,
  });
  const work: CsvColumn<ReportClient | ReportIndustry>[] = [
    { header: "Active Jobs", accessor: (row) => row.active_jobs },
    { header: "Applications", accessor: (row) => row.applications },
    { header: "Placements", accessor: (row) => row.placements },
  ];
  const time: CsvColumn<ReportBar> = { header: "Period", accessor: titleOfBar };

  if (tab === "clients") {
    return build("Client report", report.clients, [
      { header: "Client", accessor: ({ name }) => name },
      { header: "Industry", accessor: ({ industry }) => industry },
      ...work,
    ]);
  }
  if (tab === "industries") {
    return build("Industry report", report.industries, [
      { header: "Industry", accessor: ({ name }) => name },
      { header: "Clients", accessor: ({ clients }) => clients },
      ...work,
    ]);
  }
  if (tab === "financial") {
    return build("Financial report", report.series, [
      time,
      { header: "Placements", accessor: (bar) => bar.placements },
    ]);
  }
  return build("Performance report", report.series, [
    time,
    { header: "Applications", accessor: (bar) => bar.applications },
    { header: "Of These Rejected", accessor: (bar) => bar.rejected },
    { header: "Of These Withdrawn", accessor: (bar) => bar.withdrawn },
    { header: "Interviews", accessor: (bar) => bar.interviews },
    { header: "Placements", accessor: (bar) => bar.placements },
  ]);
};
