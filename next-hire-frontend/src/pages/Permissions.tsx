import { Fragment } from "react";
import { Check, Minus } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { groupBy } from "@/components/shared/JobGroup";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { TableSkeleton } from "@/components/Skeletons";
import { useRoleActions } from "@/components/team/useRoleActions";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useRoles } from "@/hooks/useTeam";
import { formatPeople, REACHES } from "@/lib/team";

// The names stay in view while the roles scroll sideways.
const FIRST_COLUMN = "sticky left-0 z-10 min-w-44 sm:min-w-64 bg-card";

/** Every permission against every role, to see at a glance who may do what. */
const Permissions = () => {
  const { data, loading, missing, error, refresh } = useRoles();
  const { menuFor, dialogs } = useRoleActions();

  return (
    <div className="space-y-4">
      {dialogs}
      <PageHeader title="Permissions" description="Who may do what, role by role. Change it in the menu of a role" />
      {loading && <TableSkeleton label="Loading permissions" />}
      {missing && <ErrorState title="Couldn't load the permissions" message={error} onRetry={refresh} />}
      {data && (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={FIRST_COLUMN}>Permission</TableHead>
                {data.roles.map((role) => (
                  <TableHead key={role.id} className="min-w-[8.5rem] py-2">
                    <span className="flex items-center justify-center gap-1">
                      <span className="text-center">
                        <span className="block text-foreground">{role.name}</span>
                        <span className="block text-xs font-normal">{formatPeople(role.people)}</span>
                      </span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <RowActionsTrigger label={`Actions for ${role.name}`} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">{menuFor(role)}</DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className={FIRST_COLUMN}>
                  <span className="block font-medium">Whose Work They See</span>
                  <span className="block text-xs text-muted-foreground">
                    Confidential work stays with its own people
                  </span>
                </TableCell>
                {data.roles.map(({ id, reach }) => (
                  <TableCell key={id} className="text-center text-sm">
                    {REACHES[reach].label}
                  </TableCell>
                ))}
              </TableRow>
              {groupBy(data.permissions, ({ group }) => group).map(([group, permissions]) => (
                <Fragment key={group}>
                  <TableRow className="bg-surface hover:bg-surface">
                    <TableHead
                      scope="colgroup"
                      colSpan={data.roles.length + 1}
                      className="h-9 text-xs font-semibold text-foreground"
                    >
                      <span className="sticky left-4">{group}</span>
                    </TableHead>
                  </TableRow>
                  {permissions.map(({ key, label, description }) => (
                    <TableRow key={key}>
                      <TableCell className={FIRST_COLUMN}>
                        <span className="block font-medium">{label}</span>
                        <span className="block text-xs text-muted-foreground">{description}</span>
                      </TableCell>
                      {data.roles.map((role) => (
                        <TableCell key={role.id} className="text-center">
                          {role.permissions.includes(key) ? (
                            <Check aria-label="Yes" className="mx-auto size-4 text-green-600" />
                          ) : (
                            <Minus aria-label="No" className="mx-auto size-4 text-muted-foreground/40" />
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
};

export default Permissions;
