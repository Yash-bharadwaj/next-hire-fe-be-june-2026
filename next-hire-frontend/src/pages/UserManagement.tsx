import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Building2, Crown, FileUp, Mail, MailPlus, Network, Plus, Shield, UserCheck, Users, UserX } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { BulkPeopleDialog, type BulkField } from "@/components/team/BulkPeopleDialog";
import { ImportPeopleDialog } from "@/components/team/ImportPeopleDialog";
import { PersonName } from "@/components/team/PersonName";
import { usePersonActions } from "@/components/team/usePersonActions";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatCardGrid } from "@/components/shared/StatCard";
import { ErrorState } from "@/components/shared/States";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePeople } from "@/hooks/useTeam";
import { emailEveryone } from "@/lib/bulk";
import { formatDate, formatDateTime } from "@/lib/format";
import { getStatus } from "@/lib/status";
import { levelLabel, teamUrls } from "@/lib/team";
import type { Member } from "@/services/teamService";

/** The table searches, sorts and filters on plain values. */
const toRow = (person: Member) => ({
  ...person,
  role: person.role?.name ?? null,
  department: person.department?.name ?? null,
  manager: person.manager?.name ?? null,
  level: person.level === null ? null : levelLabel(person.level),
  status: getStatus("user", person.status).label,
  person,
});
type Row = ReturnType<typeof toRow>;

/** The cards above the table, each with the filter it sets. */
const VIEWS = [
  { id: "all", title: "Total Users", icon: Users, tone: "blue", filters: {} },
  { id: "active", title: "Active", icon: UserCheck, tone: "green", filters: { status: ["Active"] } },
  { id: "invited", title: "Invited", icon: MailPlus, tone: "amber", filters: { status: ["Invited"] } },
  { id: "deactivated", title: "Deactivated", icon: UserX, tone: "gray", filters: { status: ["Deactivated"] } },
  { id: "administrators", title: "Administrators", icon: Crown, tone: "purple", filters: { role: ["Administrator"] } },
] as const;

const countIn = (rows: Row[], filters: Record<string, readonly string[]>) =>
  rows.filter((row) => Object.entries(filters).every(([field, values]) => values.includes(row[field as "status"])))
    .length;

const EXPORT_COLUMNS = [
  { header: "First Name", accessor: (row: Row) => row.first_name },
  { header: "Last Name", accessor: (row: Row) => row.last_name },
  { header: "Email", accessor: (row: Row) => row.email },
  { header: "Phone", accessor: (row: Row) => row.phone },
  { header: "Job Title", accessor: (row: Row) => row.job_title },
  { header: "Role", accessor: (row: Row) => row.role },
  { header: "Department", accessor: (row: Row) => row.department },
  { header: "Reports To", accessor: (row: Row) => row.manager },
  { header: "Level", accessor: (row: Row) => row.level },
  { header: "Status", accessor: (row: Row) => row.status },
  { header: "Last Sign In", accessor: (row: Row) => row.last_login_at && formatDateTime(row.last_login_at) },
];

const BULK_ACTIONS: { field: BulkField; label: string; icon: typeof Shield }[] = [
  { field: "role_id", label: "Role", icon: Shield },
  { field: "department_id", label: "Department", icon: Building2 },
  { field: "manager_id", label: "Reports To", icon: Network },
];

const UserManagement = () => {
  const { data, loading, missing, error, refresh } = usePeople();
  const { menuFor, dialogs, addPerson } = usePersonActions();
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("all");
  const [bulk, setBulk] = useState<{ field: BulkField; people: Member[] } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  // From a link to everyone with one role.
  const askedRole = useSearchParams()[0].get("role");
  const rows = useMemo(() => (data ?? []).map(toRow), [data]);

  const columns: DataGridColumn<Row>[] = [
    {
      field: "name",
      headerName: "User",
      width: 250,
      filterable: false,
      renderCell: ({ person }) => <PersonName person={person} detail={person.email} />,
    },
    { field: "email", headerName: "Email", width: 220, hidden: true, filterable: false },
    { field: "job_title", headerName: "Job Title", width: 180 },
    { field: "role", headerName: "Role", width: 140 },
    { field: "department", headerName: "Department", width: 160 },
    {
      field: "manager",
      headerName: "Reports To",
      width: 160,
      link: ({ person }) => (person.manager ? teamUrls.person(person.manager.id) : undefined),
    },
    { field: "level", headerName: "Level", width: 80, whole: true },
    {
      field: "status",
      headerName: "Status",
      width: 110,
      renderCell: ({ person }) => <StatusBadge kind="user" value={person.status} />,
    },
    {
      field: "last_login_at",
      headerName: "Last Sign In",
      width: 130,
      whole: true,
      filterable: false,
      format: ({ last_login_at }) => last_login_at && formatDate(last_login_at),
    },
    { field: "phone", headerName: "Phone", width: 140, hidden: true, filterable: false },
    {
      field: "actions",
      headerName: "Actions",
      width: 80,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: ({ person }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <RowActionsTrigger />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{menuFor(person)}</DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const exportAll = { columns: EXPORT_COLUMNS, fileName: "users", name: "Users" };
  const filters = (view === "all" && askedRole
    ? { role: [askedRole] }
    : VIEWS.find(({ id }) => id === view)!.filters) as unknown as Record<string, string[]>;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Users"
        description="Everyone in your team, what they may do and who they report to"
        actions={
          <>
            <ExportMenu {...exportAll} fetchRows={() => rows} />
            <Button variant="outline" onClick={() => setIsImporting(true)}>
              <FileUp />
              Import
            </Button>
            <Button onClick={() => addPerson()}>
              <Plus />
              Add User
            </Button>
          </>
        }
      />

      <StatCardGrid
        activeId={view}
        loading={loading}
        missing={missing}
        cards={VIEWS.map(({ id, title, icon, tone, filters }) => ({
          id,
          title,
          icon,
          tone,
          value: countIn(rows, filters),
          onClick: () => setView(id),
        }))}
      />

      {dialogs}
      {bulk && <BulkPeopleDialog {...bulk} onClose={() => setBulk(null)} />}
      {isImporting && <ImportPeopleDialog onClose={() => setIsImporting(false)} />}

      {loading && <TableSkeleton label="Loading users" />}
      {missing && <ErrorState title="Couldn't load the users" message={error} onRetry={refresh} />}
      {data && (
        <Card className="overflow-hidden border-border shadow-sm">
          <CardContent className="p-0">
            <DataGrid
              rows={rows}
              columns={columns}
              initialFilters={filters}
              bulkActions={(selected) => (
                <>
                  {BULK_ACTIONS.map(({ field, label, icon: Icon }) => (
                    <Button
                      key={field}
                      variant="outline"
                      size="sm"
                      onClick={() => setBulk({ field, people: selected.map(({ person }) => person) })}
                    >
                      <Icon />
                      {label}
                    </Button>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => emailEveryone(selected.map(({ email }) => email))}>
                    <Mail />
                    Email
                  </Button>
                  <ExportMenu {...exportAll} fetchRows={() => selected} />
                </>
              )}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default UserManagement;
