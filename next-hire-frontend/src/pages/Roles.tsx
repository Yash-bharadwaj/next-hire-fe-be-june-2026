import { sampleToast } from "@/lib/sampleToast";
import { useConfirm } from "@/hooks/use-confirm";
import { PageHeader } from "@/components/shared/PageHeader";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { CheckField } from "@/components/shared/CheckField";
import type { FormField } from "@/lib/valueForm";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Plus, Eye, Pencil, Trash2, User, Copy } from "lucide-react";
import rolesData from "@/data/roles.json";
import permissionsData from "@/data/permissions.json";

type SampleRole = (typeof rolesData.roles)[number];

type RoleDraft = Pick<SampleRole, "name" | "slug" | "permissions" | "isDefault"> & { isNew: boolean };

const EMPTY_ROLE: RoleDraft = { name: "", slug: "", permissions: [], isDefault: false, isNew: true };
const ROLE_TEMPLATE: RoleDraft = { ...EMPTY_ROLE, permissions: ["jobs.view", "candidates.view"] };

const ROLE_FIELDS: FormField[] = [
  { name: "name", label: "Role Name", required: true, placeholder: "Enter role name" },
  { name: "slug", label: "Slug", required: true, placeholder: "Enter role slug" },
];

const RoleDialog = ({ role, onClose }: { role: RoleDraft; onClose: () => void }) => {
  const [isDefault, setIsDefault] = useState(role.isDefault);
  const [granted, setGranted] = useState(role.permissions);

  const togglePermission = (slug: string) =>
    setGranted((known) => (known.includes(slug) ? known.filter((entry) => entry !== slug) : [...known, slug]));

  return (
    <ValueFormDialog
      title={role.isNew ? "Create Role" : "Edit Role"}
      description="Choose a name and what people with this role can do."
      confirmText={role.isNew ? "Create Role" : "Update Role"}
      size="lg"
      fields={ROLE_FIELDS}
      record={role}
      onSave={() => {
        sampleToast(role.isNew ? "Role created" : "Role updated");
        onClose();
      }}
      onClose={onClose}
    >
      <CheckField checked={isDefault} onChange={setIsDefault} label="Set as Default Role" />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Permissions</legend>
        <div className="max-h-60 space-y-3 overflow-y-auto rounded-lg border p-4">
          {permissionsData.permissions.map(({ slug, name, description }) => (
            <CheckField
              key={slug}
              checked={granted.includes(slug)}
              onChange={() => togglePermission(slug)}
              label={
                <>
                  <span className="font-medium text-foreground">{name}</span>
                  <span className="block text-sm text-muted-foreground">{description}</span>
                </>
              }
            />
          ))}
        </div>
      </fieldset>
    </ValueFormDialog>
  );
};

const Roles = () => {
  const confirm = useConfirm();
  const { roles } = rolesData;
  const [editing, setEditing] = useState<RoleDraft | null>(null);

  const handleDeleteRole = async (role: SampleRole) => {
    if (
      !(await confirm({
        title: `Delete the role ${role.name}?`,
        description: "This can't be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    sampleToast(`Role "${role.name}" deleted`);
  };

  const handleCloneRole = (role: SampleRole) =>
    setEditing({ ...role, name: `${role.name} Copy`, slug: `${role.slug}-copy`, isDefault: false, isNew: true });

  const columns: DataGridColumn<SampleRole>[] = [
    {
      field: "name",
      headerName: "Role",
      width: 200,
      renderCell: (row) => (
        <div className="flex items-center gap-3">
          {row.isDefault && <User className="size-4 text-blue-500" />}
          <div className="flex flex-col">
            <span className="text-foreground font-medium text-sm">{row.name}</span>
            {row.isDefault && <ToneBadge tone="blue">default</ToneBadge>}
          </div>
        </div>
      ),
    },
    {
      field: "slug",
      headerName: "Slug",
      width: 180,
    },
    {
      field: "permissions",
      headerName: "Permissions",
      width: 400,
      renderCell: (row) => (
        <div className="flex items-center gap-2 flex-wrap">
          {row.permissions.length === 0 ? (
            <span className="text-muted-foreground">-</span>
          ) : (
            <>
              {row.permissions.slice(0, 3).map((permission, index) => (
                <ToneBadge tone="gray" key={index}>
                  {permission}
                </ToneBadge>
              ))}
              {row.morePermissions > 0 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <ToneBadge tone="blue" className="cursor-help">
                      +{row.morePermissions} more
                    </ToneBadge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <div className="space-y-1">
                      <p className="font-medium">Additional permissions:</p>
                      {row.permissions.slice(3).map((permission, index) => (
                        <p key={index} className="text-xs">
                          {permission}
                        </p>
                      ))}
                    </div>
                  </TooltipContent>
                </Tooltip>
              )}
            </>
          )}
        </div>
      ),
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
            <DropdownMenuItem onClick={() => setEditing({ ...row, isNew: false })}>
              <Eye />
              View Details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditing({ ...row, isNew: false })}>
              <Pencil />
              Edit Role
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleCloneRole(row)}>
              <Copy />
              Clone Role
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditing(ROLE_TEMPLATE)}>
              <Pencil />
              Create from Template
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => handleDeleteRole(row)}>
              <Trash2 />
              Delete Role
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
        title="Roles"
        description="What each kind of user can see and do"
        actions={
          <Button onClick={() => setEditing(EMPTY_ROLE)}>
            <Plus />
            Create Role
          </Button>
        }
      />

      {editing && <RoleDialog role={editing} onClose={() => setEditing(null)} />}

      {/* Data Table */}
      <Card className="border-border shadow-sm overflow-hidden">
        <CardContent className="p-0">
          <DataGrid rows={roles} columns={columns} />
        </CardContent>
      </Card>
    </div>
  );
};

export default Roles;
