import { useState } from "react";
import { Pencil, Play, SlidersHorizontal, Sparkles } from "lucide-react";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { IconCard } from "@/components/shared/IconCard";
import { SimpleTable, type SimpleColumn } from "@/components/shared/SimpleTable";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatTokens } from "@/lib/ai";
import { formatExactCurrency } from "@/lib/format";
import type { AiFeature, AiManagement } from "@/services/aiService";
import { FeatureDialog } from "./FeatureDialog";
import { TryDialog } from "./TryDialog";

const FeatureState = ({ feature: { is_on, problem }, isReached }: { feature: AiFeature; isReached: boolean }) => {
  if (!is_on) return <ToneBadge tone="gray">Off</ToneBadge>;
  // Nothing went wrong yet: there is just no key at all.
  if (problem?.code === "off") return <ToneBadge tone="gray">Needs a Key</ToneBadge>;
  if (problem) {
    return (
      <ToneBadge tone="red" title={`${problem.title}. ${problem.advice}`}>
        Needs Attention
      </ToneBadge>
    );
  }
  if (isReached) return <ToneBadge tone="red">Limit Reached</ToneBadge>;
  return <ToneBadge tone="green">On</ToneBadge>;
};

interface FeaturesCardProps {
  features: AiFeature[];
  /** Only for whoever manages the AI. Without it the table can only be read. */
  manage: AiManagement | null;
  onDone: () => Promise<void>;
  onChooseDefaults?: () => void;
}

/** Everything in the app that uses AI, each with the model that does it. */
export const FeaturesCard = ({ features, manage, onDone, onChooseDefaults }: FeaturesCardProps) => {
  const [open, setOpen] = useState<{ what: "edit" | "try"; feature: AiFeature }>();
  const choiceOf = (feature: AiFeature) => manage?.choices.find(({ key }) => key === feature.key);

  const shared: SimpleColumn<AiFeature>[] = [
    {
      header: "Used For",
      cell: ({ label, description }) => (
        <>
          <p className="font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </>
      ),
    },
    {
      header: "Model",
      cell: (feature) => {
        const { backup, is_exception } = choiceOf(feature) ?? {};
        return (
          <>
            <p className="flex flex-wrap items-center gap-2">
              {feature.model?.label ?? "–"}
              {is_exception && (
                <ToneBadge tone="blue" title="It doesn't use the default models">
                  Exception
                </ToneBadge>
              )}
            </p>
            {backup && <p className="text-xs text-muted-foreground">Backup: {backup.label}</p>}
          </>
        );
      },
    },
  ];
  const forManagers: SimpleColumn<AiFeature>[] = [
    {
      header: "This Month",
      cell: (feature) => {
        const { used, month_cost, month_tokens } = choiceOf(feature)!;
        const limits = [
          month_cost !== null && formatExactCurrency(month_cost),
          month_tokens !== null && `${formatTokens(month_tokens)} tokens`,
        ].filter(Boolean);
        return (
          <>
            <p>{formatExactCurrency(used.cost)}</p>
            <p className="text-xs text-muted-foreground">
              {formatTokens(used.tokens)} tokens
              {limits.length > 0 && `, limit ${limits.join(" or ")}`}
            </p>
          </>
        );
      },
    },
  ];
  const columns: SimpleColumn<AiFeature>[] = [
    ...shared,
    ...(manage ? forManagers : []),
    {
      header: "Status",
      cell: (feature) => <FeatureState feature={feature} isReached={!!choiceOf(feature)?.is_reached} />,
    },
    ...(manage
      ? [
          {
            header: "",
            align: "right" as const,
            cell: (feature: AiFeature) => (
              // The row opens the form too, and must not do so for a click in here.
              <span onClick={(event) => event.stopPropagation()}>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <RowActionsTrigger label={`Actions for ${feature.label}`} disabled={manage.models.length === 0} />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setOpen({ what: "edit", feature })}>
                      <Pencil />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!feature.is_on || !!feature.problem}
                      onClick={() => setOpen({ what: "try", feature })}
                    >
                      <Play />
                      Try It
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            ),
          },
        ]
      : []),
  ];

  const close = () => setOpen(undefined);
  return (
    <IconCard
      icon={Sparkles}
      title="Models for Each Use"
      action={
        !!manage?.models.length && (
          <Button variant="outline" size="sm" onClick={onChooseDefaults}>
            <SlidersHorizontal />
            Default Models
          </Button>
        )
      }
      description={
        manage && "A low-cost model is enough for reading. Judging and writing gain from a more capable one."
      }
    >
      <SimpleTable
        columns={columns}
        rows={features}
        rowKey={({ key }) => key}
        onRowClick={manage?.models.length ? (feature) => setOpen({ what: "edit", feature }) : undefined}
      />
      {open?.what === "edit" && manage && (
        <FeatureDialog
          feature={open.feature}
          choice={choiceOf(open.feature)!}
          manage={manage}
          onDone={onDone}
          onClose={close}
        />
      )}
      {open?.what === "try" && <TryDialog feature={open.feature} onDone={onDone} onClose={close} />}
    </IconCard>
  );
};
