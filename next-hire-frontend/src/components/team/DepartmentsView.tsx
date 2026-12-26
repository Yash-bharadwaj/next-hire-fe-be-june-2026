import { useState } from "react";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { ValueFormDialog } from "@/components/shared/ValueFormDialog";
import { TableSkeleton } from "@/components/Skeletons";
import { MoveToDialog } from "@/components/team/MoveToDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccess } from "@/hooks/useAccess";
import { useAction } from "@/hooks/useAction";
import { useConfirm } from "@/hooks/use-confirm";
import { useDepartments, usePeople, useRefreshTeam } from "@/hooks/useTeam";
import { departmentOptions, departmentPath, formatPeople, isPresent, teamUrls } from "@/lib/team";
import { teamService, type Department, type DepartmentEdit } from "@/services/teamService";

const toRow = (department: Department, departments: Department[]) => ({
  id: department.id,
  name: department.name,
  parent: departments.find(({ id }) => id === department.parent_id)?.name ?? null,
  head: department.head?.name ?? null,
  people: department.people,
  department,
});
type Row = ReturnType<typeof toRow>;

/** Whether this department is the other one, or a part of it. */
const isWithin = (department: Department, id: string, departments: Department[]) => {
  const seen = new Set<string>();
  for (let next: Department | undefined = department; next && !seen.has(next.id);) {
    if (next.id === id) return true;
    seen.add(next.id);
    const above: string | null = next.parent_id;
    next = departments.find((one) => one.id === above);
  }
  return false;
};

const DepartmentDialog = ({ department, onClose }: { department?: Department; onClose: () => void }) => {
  const departments = useDepartments().data ?? [];
  const people = usePeople().data ?? [];
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();

  const save = async (values: Record<string, unknown>) => {
    const edit = values as unknown as DepartmentEdit;
    const done = await runAndConfirm(
      () => (department ? teamService.updateDepartment(department.id, edit) : teamService.createDepartment(edit)),
      {
        success: department ? "Changes saved" : "Department created",
        failure: "Couldn't save the department",
      },
    );
    if (!done) return;
    await refresh();
    onClose();
  };

  return (
    <ValueFormDialog
      title={department ? "Edit Department" : "Create Department"}
      description="A department says where someone works. Who they report to is set for each person."
      confirmText={department ? "Save Changes" : "Create Department"}
      busy={busy}
      record={department && { ...department, head_id: department.head?.id }}
      fields={[
        { name: "name", label: "Name", required: true, placeholder: "e.g., Recruiting" },
        {
          name: "parent_id",
          label: "Part Of",
          type: "search",
          options: [
            { value: "", label: "No other department" },
            ...departmentOptions(departments).filter(
              ({ value }) =>
                !department ||
                !isWithin(
                  departments.find(({ id }) => id === value)!,
                  department.id,
                  departments,
                ),
            ),
          ],
        },
        {
          name: "head_id",
          label: "Head",
          type: "search",
          options: [
            { value: "", label: "Nobody" },
            ...people.filter(isPresent).map(({ id, name }) => ({ value: id, label: name })),
          ],
        },
      ]}
      onSave={save}
      onClose={onClose}
    />
  );
};

/** The departments of the company, each with its head and its people. */
export const DepartmentsView = ({ onShowPeople }: { onShowPeople: (departmentId: string) => void }) => {
  const { data, loading, missing, error, refresh: reload } = useDepartments();
  const mayManage = useAccess().may("department.manage");
  const confirm = useConfirm();
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();
  const [editing, setEditing] = useState<Department | "new" | null>(null);
  const [emptying, setEmptying] = useState<Department | null>(null);

  if (loading) return <TableSkeleton label="Loading departments" />;
  if (missing || !data) return <ErrorState title="Couldn't load the departments" message={error} onRetry={reload} />;

  const remove = async (department: Department, moveTo?: string) => {
    const done = await runAndConfirm(() => teamService.deleteDepartment(department.id, moveTo), {
      success: "Department deleted",
      failure: "Couldn't delete the department",
    });
    if (!done) return;
    setEmptying(null);
    await refresh();
  };
  const askToRemove = async (department: Department) => {
    if (department.people > 0) return setEmptying(department);
    const isSure = await confirm({
      title: `Delete ${department.name}?`,
      description: "Departments that are part of it move up to the one above.",
      confirmText: "Delete",
      variant: "destructive",
    });
    if (isSure) await remove(department);
  };

  const columns: DataGridColumn<Row>[] = [
    { field: "name", headerName: "Department", width: 240, filterable: false },
    { field: "parent", headerName: "Part Of", width: 180 },
    {
      field: "head",
      headerName: "Head",
      width: 200,
      link: ({ department }) => (department.head ? teamUrls.person(department.head.id) : undefined),
    },
    {
      field: "people",
      headerName: "People",
      width: 110,
      filterable: false,
      renderCell: ({ department }) => (
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          disabled={department.people === 0}
          onClick={() => onShowPeople(department.id)}
        >
          {formatPeople(department.people)}
        </Button>
      ),
    },
    ...(mayManage
      ? [
          {
            field: "actions",
            headerName: "Actions",
            width: 80,
            sortable: false,
            filterable: false,
            sticky: "right" as const,
            renderCell: ({ department }: Row) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <RowActionsTrigger />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setEditing(department)}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => askToRemove(department)}>
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          },
        ]
      : []),
  ];

  const createButton = mayManage && (
    <Button size="sm" onClick={() => setEditing("new")}>
      <Plus />
      Create Department
    </Button>
  );

  return (
    <>
      {editing && (
        <DepartmentDialog department={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {emptying && (
        <MoveToDialog
          title={`Delete ${emptying.name}?`}
          description={`First choose where its people go (${formatPeople(emptying.people)}).`}
          label="Department"
          options={departmentOptions(data.filter(({ id }) => id !== emptying.id))}
          busy={busy}
          onConfirm={(id) => remove(emptying, id)}
          onClose={() => setEmptying(null)}
        />
      )}
      <Card className="overflow-hidden border-border shadow-sm">
        <CardContent className="p-0">
          {data.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No departments yet"
              description="Departments show where people work, such as Recruiting or Sales."
              action={createButton}
            />
          ) : (
            <DataGrid
              rows={data
                .map((one) => ({ row: toRow(one, data), path: departmentPath(one, data) }))
                .sort((a, b) => a.path.localeCompare(b.path))
                .map(({ row }) => row)}
              columns={columns}
              tools={createButton}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
};
