import { Plus } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { TableSkeleton } from "@/components/Skeletons";
import { useRoleActions } from "@/components/team/useRoleActions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useRoles } from "@/hooks/useTeam";
import { formatPeople, REACHES } from "@/lib/team";
import type { Permission, TeamRole } from "@/services/teamService";

const toRow = (role: TeamRole, permissions: Permission[]) => ({
  id: role.id,
  name: role.name,
  description: role.description,
  reach: REACHES[role.reach].label,
  people: role.people,
  allowed: role.permissions.length,
  labels: permissions
    .filter(({ key }) => role.permissions.includes(key))
    .map(({ label }) => label)
    .join(", "),
  role,
});
type Row = ReturnType<typeof toRow>;

const Roles = () => {
  const { data, loading, missing, error, refresh } = useRoles();
  const { menuFor, dialogs, createRole } = useRoleActions();

  const columns: DataGridColumn<Row>[] = [
    {
      field: "name",
      headerName: "Role",
      width: 220,
      filterable: false,
      renderCell: ({ role }) => (
        <span className="flex items-center gap-2 font-medium">
          {role.name}
          {role.is_default && <ToneBadge tone="blue">Default</ToneBadge>}
        </span>
      ),
    },
    { field: "description", headerName: "Description", width: 340, filterable: false },
    { field: "reach", headerName: "Whose Work They See", width: 190 },
    {
      field: "allowed",
      headerName: "Permissions",
      width: 130,
      filterable: false,
      renderCell: ({ role, allowed, labels }) => (
        <span title={labels}>
          {allowed === data?.permissions.length || role.is_administrator
            ? "Everything"
            : `${allowed} of ${data?.permissions.length}`}
        </span>
      ),
    },
    {
      field: "people",
      headerName: "Users",
      width: 100,
      filterable: false,
      renderCell: ({ people }) => formatPeople(people),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 80,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: ({ role }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <RowActionsTrigger />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{menuFor(role)}</DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {dialogs}
      <PageHeader
        title="Roles"
        description="What the people in your team may do, and whose work they see"
        actions={
          <Button onClick={createRole}>
            <Plus />
            Create Role
          </Button>
        }
      />
      {loading && <TableSkeleton label="Loading roles" />}
      {missing && <ErrorState title="Couldn't load the roles" message={error} onRetry={refresh} />}
      {data && (
        <Card className="overflow-hidden border-border shadow-sm">
          <CardContent className="p-0">
            <DataGrid rows={data.roles.map((role) => toRow(role, data.permissions))} columns={columns} />
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default Roles;
