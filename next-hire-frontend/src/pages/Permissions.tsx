import { sampleToast } from "@/lib/sampleToast";
import { useConfirm } from "@/hooks/use-confirm";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import type { FormField } from "@/lib/valueForm";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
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
import { Plus, Eye, Pencil, Trash2, Users } from "lucide-react";
import permissionsData from "@/data/permissions.json";

type SamplePermission = (typeof permissionsData.permissions)[number];

const PERMISSION_FIELDS: FormField[] = [
  { name: "name", label: "Permission Name", required: true, placeholder: "Enter permission name" },
  { name: "slug", label: "Slug", required: true, placeholder: "For example jobs.create" },
  { name: "permissionGroup", label: "Permission Group", placeholder: "For example Jobs or Candidates" },
  { name: "description", label: "Description", type: "multiline", placeholder: "Enter permission description" },
];

const Permissions = () => {
  const confirm = useConfirm();
  const { permissions } = permissionsData;
  /** The permission being edited, or "new" while adding one. */
  const [editing, setEditing] = useState<SamplePermission | "new" | null>(null);

  const handleDeletePermission = async (permission: SamplePermission) => {
    if (
      !(await confirm({
        title: `Delete the permission ${permission.name}?`,
        description: "This can't be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    sampleToast(`Permission "${permission.name}" deleted`);
  };

  const handleCreateRoleTemplate = () => {
    sampleToast("Creating role template");
  };

  const columns: DataGridColumn<SamplePermission>[] = [
    {
      field: "name",
      headerName: "Permission",
      width: 200,
    },
    {
      field: "slug",
      headerName: "Slug",
      width: 200,
    },
    {
      field: "description",
      headerName: "Description",
      width: 300,
    },
    {
      field: "createdAt",
      headerName: "Created At",
      width: 180,
      format: (row) => formatDateTime(row.createdAt),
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
            <DropdownMenuItem onClick={() => setEditing(row)}>
              <Eye />
              View Details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditing(row)}>
              <Pencil />
              Edit Permission
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => handleDeletePermission(row)}>
              <Trash2 />
              Delete Permission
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
        title="Permissions"
        description="Single things a role can be allowed to do"
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                <Plus />
                Create
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setEditing("new")}>
                <Pencil />
                Permission
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleCreateRoleTemplate}>
                <Users />
                Role Template
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {editing && (
        <ValueFormDialog
          {...(editing === "new"
            ? {
                title: "Add New Permission",
                description: "A permission lets a role do one thing in one module.",
                confirmText: "Create Permission",
              }
            : {
                title: "Edit Permission",
                description: "Change what this permission is called and what it covers.",
                confirmText: "Update Permission",
                record: editing,
              })}
          fields={PERMISSION_FIELDS}
          onSave={() => {
            sampleToast(editing === "new" ? "Permission created" : "Permission updated");
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {/* Data Table */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardContent className="p-0">
          <DataGrid rows={permissions} columns={columns} />
        </CardContent>
      </Card>
    </div>
  );
};

export default Permissions;
