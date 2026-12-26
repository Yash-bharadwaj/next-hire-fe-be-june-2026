import { useState } from "react";
import { Pencil, UserPlus } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { AddToCompanyDialog, CompanyDialog } from "@/components/company/CompanyDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { TableSkeleton } from "@/components/Skeletons";
import { Card, CardContent } from "@/components/ui/card";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApiQuery } from "@/hooks/useApiQuery";
import { formatCount, formatDate, formatExactCurrency } from "@/lib/format";
import { companyService, type Company } from "@/services/companyService";

const keyOf = ({ has_own_key, may_use_our_key }: Company) =>
  has_own_key ? "Own key" : may_use_our_key ? "Our key" : "No AI";

const limitOf = ({ our_key_limit }: Company) =>
  our_key_limit === null ? "no limit" : `up to ${formatExactCurrency(our_key_limit)}`;

const toRow = (company: Company) => ({
  id: company.id,
  name: company.name,
  owner: company.owner?.name ?? "Nobody",
  people: company.people.length,
  ai: keyOf(company),
  cost: company.our_key_cost,
  created_at: company.created_at,
  company,
});
type Row = ReturnType<typeof toRow>;

/** Settings > Companies: who uses the app, for whoever runs it. */
const Companies = () => {
  const [open, setOpen] = useState<{ what: "edit" | "add"; company: Company }>();
  const { data, loading, missing, error, refresh } = useApiQuery({
    key: ["companies"],
    load: companyService.list,
    failureMessage: "Couldn't load the companies",
    missingShownByPage: true,
    refreshOnReturn: true,
  });
  const companies = data ?? [];
  const close = () => setOpen(undefined);

  const columns: DataGridColumn<Row>[] = [
    {
      field: "name",
      headerName: "Company",
      width: 260,
      filterable: false,
      renderCell: ({ name, company }) => (
        <span className="flex items-center gap-2 whitespace-nowrap font-medium">
          {name}
          {company.is_host && <ToneBadge tone="blue">Runs the App</ToneBadge>}
        </span>
      ),
    },
    {
      field: "owner",
      headerName: "Owner",
      width: 200,
      filterable: false,
      renderCell: ({ owner, company }) =>
        company.owner && !company.owner.is_active ? `${owner} (Deactivated)` : owner,
    },
    {
      field: "people",
      headerName: "Users",
      width: 110,
      filterable: false,
      renderCell: ({ people, company }) => (
        <span title={company.people.map(({ name }) => name).join(", ")}>{formatCount(people, "user")}</span>
      ),
    },
    {
      field: "ai",
      headerName: "AI",
      width: 200,
      renderCell: ({ ai, company }) => (ai === "Our key" ? `${ai}, ${limitOf(company)}` : ai),
    },
    {
      field: "cost",
      headerName: "Our Cost This Month",
      width: 180,
      filterable: false,
      renderCell: ({ cost }) => formatExactCurrency(cost),
    },
    {
      field: "created_at",
      headerName: "Since",
      width: 140,
      filterable: false,
      renderCell: ({ created_at }) => formatDate(created_at),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 80,
      sortable: false,
      filterable: false,
      sticky: "right",
      renderCell: ({ company }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <RowActionsTrigger label={`Actions for ${company.name}`} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setOpen({ what: "edit", company })}>
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOpen({ what: "add", company })}>
              <UserPlus />
              Add User
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Companies"
        count={companies.length}
        description="Who uses the app, and whether their AI runs on their own key or on ours"
      />
      {loading && <TableSkeleton label="Loading companies" />}
      {missing && <ErrorState title="Couldn't load the companies" message={error} onRetry={refresh} />}
      {data && (
        <Card className="overflow-hidden border-border shadow-sm">
          <CardContent className="p-0">
            <DataGrid rows={companies.map(toRow)} columns={columns} />
          </CardContent>
        </Card>
      )}
      {open?.what === "edit" && <CompanyDialog company={open.company} onDone={refresh} onClose={close} />}
      {open?.what === "add" && (
        <AddToCompanyDialog company={open.company} companies={companies} onDone={refresh} onClose={close} />
      )}
    </div>
  );
};

export default Companies;
