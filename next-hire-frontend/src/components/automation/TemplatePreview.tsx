import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Banner } from "@/components/shared/Banner";
import { SectionCard } from "@/components/shared/SectionCard";
import { EmptyState } from "@/components/shared/States";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useDebounced } from "@/hooks/useDebounced";
import { getErrorMessage } from "@/lib/errors";
import { findOpenPlaces, templateGap } from "@/lib/templates";
import type { Catalogue } from "@/services/automationService";
import { templateService, type TemplateInput } from "@/services/templateService";
import { FilledPlaces } from "./FilledPlaces";
import { PageActions } from "./PageActions";
import { PagePreview } from "./PagePreview";

/** What someone is writing, filled by the server with their newest record. Follows every change. */
export const TemplatePreview = ({ template, catalogue }: { template: TemplateInput; catalogue: Catalogue }) => {
  const settled = useDebounced(template);
  const gap = templateGap(catalogue, template);
  const isReady = !gap && !templateGap(catalogue, settled);
  // The name isn't part of the page, so typing it changes nothing here.
  const { kind, module, title, content } = settled;
  const { data, error, isFetching } = useQuery({
    queryKey: ["automations", "template-preview", kind, module, title, content],
    queryFn: () => templateService.preview(settled),
    enabled: isReady,
    placeholderData: keepPreviousData,
    // The record can have changed since.
    staleTime: 0,
    gcTime: 60_000,
  });
  const openPlaces = findOpenPlaces(settled);
  const missing = data?.places.filter(({ value }) => value === null).length ?? 0;

  return (
    <>
      <SectionCard
        title="Preview"
        tone="purple"
        action={isFetching && <Spinner className="text-primary" />}
        contentClassName="space-y-3"
      >
        {gap ? (
          <p className="text-sm text-muted-foreground">{gap}. Then the preview follows what you write.</p>
        ) : (
          error && <Banner tone="warning" title={getErrorMessage(error, "Couldn't create the preview")} />
        )}
        {openPlaces.length > 0 && (
          <Banner tone="warning" title="Still to fill in">
            <p className="[overflow-wrap:anywhere]">
              {openPlaces.join(", ")} would be sent like this. Write what belongs there, or insert a detail.
            </p>
          </Banner>
        )}
        {data ? (
          <>
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              Filled with: <span className="text-foreground">{data.record}</span>
            </p>
            {kind === "email" && (
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                Subject: <span className="font-medium text-foreground">{data.title}</span>
              </p>
            )}
            {data.html !== undefined && (
              <>
                <PagePreview html={data.html} title="Preview" />
                <PageActions
                  title={data.title ?? ""}
                  getFile={(format) => templateService.previewFile(template, format)}
                  disabled={!isReady}
                />
              </>
            )}
          </>
        ) : isFetching ? (
          <Skeleton className="h-60 w-full" />
        ) : (
          !gap && !error && <EmptyState compact title="Nothing to show yet" />
        )}
      </SectionCard>
      {data && (
        <SectionCard
          title="Details Used"
          tone="blue"
          action={
            <ToneBadge tone={missing ? "yellow" : "green"}>{missing ? `${missing} Missing` : "All Mapped"}</ToneBadge>
          }
        >
          <FilledPlaces places={data.places} />
        </SectionCard>
      )}
    </>
  );
};
