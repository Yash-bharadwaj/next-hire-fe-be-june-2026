import { StatCardGrid } from "@/components/shared/StatCard";
import { sampleToast } from "@/lib/sampleToast";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useConfirm } from "@/hooks/use-confirm";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import type { FormField } from "@/lib/valueForm";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { RowActionsTrigger, ActionsMenuTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
import { emailEveryone } from "@/lib/bulk";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Users,
  UserCheck,
  UserX,
  Shield,
  Crown,
  Eye,
  Pencil,
  Trash2,
  Mail,
  Import,
  Bot,
  RotateCcw,
  Activity,
  TrendingUp,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import usersData from "@/data/users.json";

type SampleUser = (typeof usersData.users)[number] & { userType?: string; organization?: string };

const toOptions = (names: string[]) => names.map((name) => ({ value: name, label: name }));

const USER_FIELDS: FormField[] = [
  { name: "name", label: "Full Name", required: true, placeholder: "Enter full name" },
  { name: "email", label: "Email Address", type: "email", required: true, placeholder: "Enter email address" },
  {
    name: "role",
    label: "Role",
    type: "select",
    required: true,
    options: toOptions(["Administrator", "HR Manager", "Recruiter", "Account Manager", "Team Lead"]),
  },
  { name: "status", label: "Status", type: "select", options: toOptions(["Active", "Inactive"]) },
  {
    name: "userType",
    label: "User type",
    type: "select",
    options: toOptions([
      "Recruiter",
      "Hiring Manager/Account manager (Light users)",
      "Client",
      "Vendor",
      "Candidate",
      "Employee",
    ]),
  },
  {
    name: "organization",
    label: "Organization",
    type: "select",
    options: toOptions([
      "Executive Team",
      "Human Resources",
      "Engineering",
      "Sales",
      "Marketing",
      "Finance",
      "Operations",
    ]),
  },
];

const UserManagement = () => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { users } = usersData;
  const [activeFilters, setActiveFilters] = useState<Record<string, string[]>>({});
  /** The person being edited, or "new" while adding one. */
  const [editing, setEditing] = useState<SampleUser | "new" | null>(null);

  const handleDeleteUser = async (user: SampleUser) => {
    if (
      !(await confirm({
        title: `Move ${user.name} to the trash?`,
        description: "They can no longer sign in.",
        confirmText: "Move to trash",
        variant: "destructive",
      }))
    )
      return;
    sampleToast(`User "${user.name}" moved to trash`);
  };

  const exportOptions = {
    fetchRows: async () => users,
    columns: [
      { header: "Name", accessor: (row: SampleUser) => row.name },
      { header: "Email", accessor: (row: SampleUser) => row.email },
      { header: "Role", accessor: (row: SampleUser) => row.role },
      { header: "Status", accessor: (row: SampleUser) => row.status },
      { header: "Joined", accessor: (row: SampleUser) => row.joinedDate },
      { header: "Last Sign In", accessor: (row: SampleUser) => row.lastSignIn },
    ],
    fileName: "users",
    name: "Users",
  };

  const totalUsers = users.length;
  const activeUsers = users.filter((user) => user.status === "Active").length;
  const inactiveUsers = users.filter((user) => user.status === "Inactive").length;
  const administrators = users.filter((user) => user.role === "Administrator").length;
  const trashedUsers = users.filter((user) => user.trashed).length;

  const handleActiveUsersClick = () => {
    setActiveFilters({
      status: ["Active"],
    });
  };

  const handleInactiveUsersClick = () => {
    setActiveFilters({
      status: ["Inactive"],
    });
  };

  const handleAdminsClick = () => {
    setActiveFilters({
      role: ["Administrator"],
    });
  };

  const handleTrashedClick = () => {
    setActiveFilters({
      trashed: ["true"],
    });
  };

  const navigationCards = [
    {
      title: "Total Users",
      value: totalUsers.toString(),
      icon: Users,
      tone: "blue" as const,
      onClick: () => setActiveFilters({}),
    },
    {
      title: "Active Users",
      value: activeUsers.toString(),
      icon: UserCheck,
      tone: "green" as const,
      onClick: handleActiveUsersClick,
    },
    {
      title: "Inactive Users",
      value: inactiveUsers.toString(),
      icon: UserX,
      tone: "amber" as const,
      onClick: handleInactiveUsersClick,
    },
    {
      title: "Administrators",
      value: administrators.toString(),
      icon: Crown,
      tone: "purple" as const,
      onClick: handleAdminsClick,
    },
    {
      title: "Trashed",
      value: trashedUsers.toString(),
      icon: Trash2,
      tone: "red" as const,
      onClick: handleTrashedClick,
    },
  ];

  const columns: DataGridColumn<SampleUser>[] = [
    {
      field: "id",
      headerName: "ID",
      width: 110,
    },
    {
      field: "user",
      headerName: "User",
      width: 250,
      renderCell: (row) => (
        <div className="flex items-center gap-3">
          <UserAvatar name={row.name} />
          <div className="flex flex-col">
            <Link
              to={`/dashboard/users/${row.id}`}
              className="font-medium text-blue-600 hover:text-blue-800 hover:underline"
            >
              {row.name}
            </Link>
            <span className="text-muted-foreground text-xs">{row.email}</span>
          </div>
        </div>
      ),
    },
    {
      field: "role",
      headerName: "Role",
      width: 120,
      renderCell: (row) => (
        <ToneBadge
          tone={
            row.role === "Administrator" || row.role === "admin" ? "purple" : row.role === "Customer" ? "blue" : "gray"
          }
        >
          {row.role}
        </ToneBadge>
      ),
    },
    {
      field: "organization",
      headerName: "Organization",
      width: 150,
    },
    {
      field: "status",
      headerName: "Status",
      width: 100,
      renderCell: (row) => {
        if (row.trashed) {
          return (
            <div className="flex items-center gap-2">
              <StatusBadge kind="user" value={"trashed"} />
            </div>
          );
        }
        return <StatusBadge kind="user" value={row.status} />;
      },
    },
    {
      field: "joinedDate",
      headerName: "Joined",
      width: 100,
      format: (row) => formatDate(row.joinedDate),
    },
    {
      field: "lastSignIn",
      headerName: "Last Sign In",
      width: 120,
      format: (row) => row.lastSignIn && formatDate(row.lastSignIn),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 80,
      sortable: false,
      filterable: false,
      renderCell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <RowActionsTrigger />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => navigate(`/dashboard/users/${row.id}`)}>
              <Eye />
              View Details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditing(row)}>
              <Pencil />
              Edit User
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => emailEveryone([row.email])}>
              <Mail />
              Send Email
            </DropdownMenuItem>
            <SoonMenuItem icon={Shield} label="Permissions" />
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => handleDeleteUser(row)}>
              <Trash2 />
              {row.trashed ? "Delete Permanently" : "Move to Trash"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="User Management"
        actions={
          <>
            <ExportMenu {...exportOptions} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ActionsMenuTrigger />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <SoonMenuItem icon={UserCheck} label="Activate Selected" />
                <SoonMenuItem icon={UserX} label="Deactivate Selected" />
                <SoonMenuItem icon={Activity} label="Change Role" />
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/dashboard/settings?tab=application-usage")}>
                  <TrendingUp />
                  Monitor Application Usage
                </DropdownMenuItem>
                <SoonMenuItem icon={RotateCcw} label="Mass Changes" />
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>
                  <Plus />
                  <span className="hidden sm:inline">Add User</span>
                  <span className="sm:hidden">Add</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEditing("new")}>
                  <Pencil />
                  Manual User
                </DropdownMenuItem>
                <SoonMenuItem icon={Import} label="Import from CSV" />
                <SoonMenuItem icon={Bot} label="AI Assistant" />
                <SoonMenuItem icon={Mail} label="Invite via Email" />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {/* Navigation Cards */}
      <StatCardGrid cards={navigationCards} />

      {editing && (
        <ValueFormDialog
          {...(editing === "new"
            ? {
                title: "Add New User",
                description: "They sign in with the email address you enter.",
                confirmText: "Create User",
                record: { status: "Active" },
              }
            : {
                title: "Edit User",
                description: "Change this person's details, role or access.",
                confirmText: "Update User",
                record: editing,
              })}
          fields={USER_FIELDS}
          onSave={() => {
            sampleToast(editing === "new" ? "User created" : "User updated");
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {/* Data Table */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardContent className="p-0">
          <DataGrid
            rows={users}
            columns={columns}
            initialFilters={activeFilters}
            bulkActions={(selected) => (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => emailEveryone(selected.map((person) => person.email))}
                >
                  <Mail />
                  Email
                </Button>
                <ExportMenu {...exportOptions} fetchRows={() => selected} />
              </>
            )}
          />
        </CardContent>
      </Card>
    </div>
  );
};

export default UserManagement;
