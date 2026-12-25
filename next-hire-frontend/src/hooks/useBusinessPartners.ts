import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import {
  businessPartnerService,
  CreateBusinessPartnerRequest,
  UpdateBusinessPartnerRequest,
} from "@/services/businessPartnerService";
import { useAccess } from "@/hooks/useAccess";

export const useBusinessPartnerManagement = () => {
  const { busy, run, runAndConfirm } = useAction();

  const createBusinessPartner = (data: CreateBusinessPartnerRequest) =>
    run(async () => (await businessPartnerService.createBusinessPartner(data)).data.businessPartner, {
      success: "Business partner created",
      failure: "Couldn't create business partner",
    });

  const updateBusinessPartner = (partnerId: string, data: UpdateBusinessPartnerRequest) =>
    run(async () => (await businessPartnerService.updateBusinessPartner(partnerId, data)).data.businessPartner, {
      success: "Business partner updated",
      failure: "Couldn't update business partner",
    });

  const deleteBusinessPartner = (partnerId: string) =>
    runAndConfirm(() => businessPartnerService.deleteBusinessPartner(partnerId), {
      success: "Business partner deleted",
      failure: "Couldn't delete business partner",
    });

  return { loading: busy, createBusinessPartner, updateBusinessPartner, deleteBusinessPartner };
};

export const useBusinessPartnerStats = () => {
  const { may } = useAccess();
  const { data: stats, ...query } = useApiQuery({
    key: ["business-partners", "stats"],
    load: async () => (await businessPartnerService.getBusinessPartnerStats()).data,
    enabled: may("client.list"),
    failureMessage: "Couldn't fetch business partner statistics",
    missingShownByPage: true,
  });
  return { stats, ...query };
};

export const useBusinessPartner = (id: string | undefined) => {
  const { may } = useAccess();
  const { data: businessPartner, ...query } = useApiQuery({
    key: ["business-partner", id],
    load: async () => (await businessPartnerService.getBusinessPartnerById(id!)).data.businessPartner,
    enabled: !!id && may("client.manage"),
    failureMessage: "Couldn't fetch business partner",
  });
  return { businessPartner, ...query };
};

const NONE: never[] = [];

/** The figures, history and lists on a business partner's page. */
export const useBusinessPartnerDetails = (id: string | undefined) => {
  const source = <T>(part: string, load: (partnerId: string) => Promise<T>) => ({
    key: ["business-partner", id, part],
    load: () => load(id!),
    enabled: !!id,
    failureMessage: `Couldn't load ${part}`,
  });
  const stats = useApiQuery(
    source("figures", async (partner) => (await businessPartnerService.getDetailStats(partner)).data),
  );
  const activity = useApiQuery(
    source("activity", async (partner) => (await businessPartnerService.getActivity(partner)).data.activity),
  );
  const revenue = useApiQuery(
    source("revenue", async (partner) => (await businessPartnerService.getRevenueTrend(partner)).data.trend),
  );
  const jobs = useApiQuery(
    source("jobs", async (partner) => (await businessPartnerService.getJobs(partner)).data.jobs),
  );
  const contacts = useApiQuery(source("contacts", (partner) => businessPartnerService.getContacts(partner)));

  return {
    detailStats: stats.data,
    loading: {
      stats: stats.loading,
      activity: activity.loading,
      revenue: revenue.loading,
      jobs: jobs.loading,
      contacts: contacts.loading,
    },
    refreshStats: stats.refresh,
    activity: activity.data ?? NONE,
    revenueTrend: revenue.data ?? NONE,
    partnerJobs: jobs.data ?? NONE,
    contacts: contacts.data ?? NONE,
    refreshContacts: contacts.refresh,
  };
};
