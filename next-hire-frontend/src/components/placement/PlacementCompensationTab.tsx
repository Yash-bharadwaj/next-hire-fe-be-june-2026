import { Banknote, Wallet } from "lucide-react";
import { Fact, FactGrid } from "@/components/shared/Facts";
import { IconCard } from "@/components/shared/IconCard";
import { EditableFields, EditableRows } from "@/components/shared/RecordEdit";
import { EmptyState } from "@/components/shared/States";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RecordEdit } from "@/hooks/useRecordEdit";
import { PAY_NAMES } from "@/lib/placementFields";
import { amountOf, COMPENSATION_LIST, fromRows, KIND_LABELS, PERIOD_LABELS, totalsOf } from "@/lib/placementTypes";
import type { CompensationItem, Placement } from "@/services/placementService";
import { formatMoney } from "./placementReports";

/** What the person is paid: the agreed salary and what it is made of. */
export const PlacementCompensationTab = ({ placement, edit }: { placement: Placement; edit: RecordEdit }) => {
  const currency = edit.editing ? String(edit.values.salary_currency) : placement.salary_currency;
  const salary = Number(edit.editing ? edit.values.salary : placement.salary) || 0;
  const items = edit.editing
    ? fromRows<CompensationItem>(COMPENSATION_LIST, edit.rowsOf("compensation"))
    : (placement.compensation ?? []);
  const money = (amount?: number | null) => formatMoney(amount, currency);
  const totals = totalsOf(items, salary);

  return (
    <div className="space-y-4">
      <IconCard icon={Banknote} title="Pay">
        <EditableFields edit={edit} names={PAY_NAMES}>
          <FactGrid columns={2}>
            <Fact label="Employment Type">{placement.employment_type}</Fact>
            <Fact label="Salary / Rate">
              {money(placement.salary)}
              {placement.pay_period && ` ${PERIOD_LABELS[placement.pay_period].toLowerCase()}`}
            </Fact>
            <Fact label="Billing Rate">{placement.billing_rate != null && `${money(placement.billing_rate)}/hr`}</Fact>
            <Fact label="Commission">{money(placement.commission_amount)}</Fact>
            <Fact label="Commission %">
              {placement.commission_percentage != null && `${placement.commission_percentage}%`}
            </Fact>
          </FactGrid>
        </EditableFields>
      </IconCard>

      <IconCard
        icon={Wallet}
        title="Compensation"
        description="What the pay is made of. The components come from the employment type and can be changed here."
      >
        <EditableRows edit={edit} name="compensation">
          {items.length === 0 ? (
            <EmptyState
              compact
              title="No components yet"
              description="Edit the placement and choose an employment type."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Component</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead className="text-right">% of Salary</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.name}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>{KIND_LABELS[item.kind]}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {item.basis === "percent" && item.value !== null ? `${item.value}%` : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(amountOf(item, salary)) || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </EditableRows>
        {items.length > 0 && (
          <FactGrid columns={2}>
            <Fact label="Total Earnings">{money(totals.earnings)}</Fact>
            <Fact label="Total Deductions">{money(totals.deductions)}</Fact>
            <Fact label="Take-Home Pay">{money(totals.takeHome)}</Fact>
            <Fact label="Cost to Employer">{money(totals.cost)}</Fact>
          </FactGrid>
        )}
      </IconCard>
    </div>
  );
};
