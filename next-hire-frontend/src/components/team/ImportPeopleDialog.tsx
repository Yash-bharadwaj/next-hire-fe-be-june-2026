import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/shared/Banner";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { FormDialog } from "@/components/shared/FormDialog";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useRefreshTeam } from "@/hooks/useTeam";
import { formatPeople, IMPORT_COLUMNS, readPeople } from "@/lib/team";
import { teamService, type ImportReport, type ImportRow } from "@/services/teamService";
import { downloadCsv } from "@/utils/csv";

const MOST_PEOPLE = 500;

const EXAMPLE: ImportRow[] = [
  {
    first_name: "Asha",
    last_name: "Rao",
    email: "asha@company.com",
    job_title: "Head of Recruiting",
    phone: "",
    role: "Team Lead",
    department: "Recruiting",
    manager_email: "",
  },
  {
    first_name: "Rohan",
    last_name: "Shah",
    email: "rohan@company.com",
    job_title: "Recruiter",
    phone: "",
    role: "Recruiter",
    department: "Recruiting",
    manager_email: "asha@company.com",
  },
];

interface Checked {
  rows: ImportRow[];
  /** The line of the file that each row is on. */
  lines: number[];
  report: ImportReport;
}

/** Adds everyone in a file: first checked line by line, then added and invited all at once. */
export const ImportPeopleDialog = ({ onClose }: { onClose: () => void }) => {
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const { busy, run } = useAction();
  const refresh = useRefreshTeam();

  const check = async (chosen: File | null) => {
    setFile(chosen);
    setChecked(null);
    if (!chosen) return;
    const { rows, lines, missing } = readPeople(await chosen.text());
    const problem =
      (missing.length > 0 && `The first line needs a column named ${missing.join(" and ")}`) ||
      (rows.length === 0 && "There are no people in this file") ||
      (rows.length > MOST_PEOPLE && `A file can hold up to ${MOST_PEOPLE} people`);
    if (problem) {
      toast.error(problem);
      setFile(null);
      return;
    }
    const report = await run(() => teamService.importPeople(rows, true), { failure: "Couldn't check the file" });
    if (report) setChecked({ rows, lines, report });
    else setFile(null);
  };

  const add = async () => {
    if (!checked) return;
    const report = await run(() => teamService.importPeople(checked.rows, false), {
      failure: "Couldn't add these people",
    });
    if (!report) return;
    if (report.problems.length > 0) return setChecked({ ...checked, report });
    toast.success(`${formatPeople(report.added)} added. Their invitations are on the way`);
    await refresh();
    onClose();
  };

  const problems = checked?.report.problems ?? [];
  const newDepartments = checked?.report.new_departments ?? [];

  return (
    <FormDialog
      title="Import Users"
      description="Add many people from a CSV file. Everyone gets an invitation by email."
      confirmText={checked && !problems.length ? `Add ${formatPeople(checked.rows.length)}` : "Add People"}
      disabled={!checked || problems.length > 0}
      busy={busy}
      size="lg"
      onConfirm={add}
      onClose={onClose}
    >
      <FileDropzone file={file} onChange={check} accept=".csv,text/csv" hint="CSV, up to 500 people" busy={busy} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p className="min-w-0 flex-1 basis-60">
          Name managers by their email address. They can be in the same file, in any order.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsv(
              "users-example.csv",
              EXAMPLE,
              IMPORT_COLUMNS.map(({ field, header }) => ({ header, accessor: (row) => row[field] })),
            )
          }
        >
          <Download />
          Example File
        </Button>
      </div>
      {checked && problems.length === 0 && (
        <Banner tone="success" title={`${formatPeople(checked.rows.length)} ready to add`}>
          {newDepartments.length > 0 && <p>New departments: {newDepartments.join(", ")}</p>}
        </Banner>
      )}
      {checked && problems.length > 0 && (
        <>
          <Banner tone="error" title="Nobody has been added yet">
            Correct these lines in your file and choose it again.
          </Banner>
          <div className="max-h-60 overflow-y-auto rounded-lg border">
            <SimpleTable
              rows={problems}
              rowKey={({ row, message }) => `${row}-${message}`}
              columns={[
                { header: "Line", cell: ({ row }) => checked.lines[row] },
                { header: "User", cell: ({ row }) => checked.rows[row].email || checked.rows[row].first_name || "—" },
                { header: "Problem", cell: ({ message }) => message },
              ]}
            />
          </div>
        </>
      )}
    </FormDialog>
  );
};
