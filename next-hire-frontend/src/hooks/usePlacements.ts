import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { placementService, CreatePlacementRequest, UpdatePlacementRequest } from "@/services/placementService";
import { useAuth } from "@/contexts/AuthContext";

export const usePlacementDetail = (placementId: string | undefined) => {
  const { user } = useAuth();
  const { data: placement, ...query } = useApiQuery({
    key: ["placement", placementId],
    load: async () => (await placementService.getPlacementById(placementId!)).data.placement,
    enabled: !!placementId && !!user,
    failureMessage: "Couldn't load placement",
  });
  return { placement, ...query };
};

export const PLACEMENT_TYPES_KEY = ["company", "placement-types"];

/** The kinds of employment of the company. */
export const usePlacementTypes = (enabled = true) =>
  useApiQuery({
    key: PLACEMENT_TYPES_KEY,
    load: () => placementService.getPlacementTypes(),
    enabled,
    failureMessage: "Couldn't load placement types",
    missingShownByPage: true,
  });

export const usePlacementManagement = () => {
  const { busy, run, runAndConfirm } = useAction();

  const createPlacement = (data: CreatePlacementRequest) =>
    run(async () => (await placementService.createPlacement(data)).data.placement, {
      success: "Placement created",
      failure: "Couldn't create placement",
    });

  const updatePlacement = (placementId: string, data: UpdatePlacementRequest) =>
    run(async () => (await placementService.updatePlacement(placementId, data)).data.placement, {
      success: "Placement updated",
      failure: "Couldn't update placement",
    });

  const deletePlacement = (placementId: string) =>
    runAndConfirm(() => placementService.deletePlacement(placementId), {
      success: "Placement deleted",
      failure: "Couldn't delete placement",
    });

  return { loading: busy, createPlacement, updatePlacement, deletePlacement };
};

export const usePlacementStats = () => {
  const { user } = useAuth();
  const { data: stats, ...query } = useApiQuery({
    key: ["placements", "stats"],
    load: async () => (await placementService.getPlacementStats()).data,
    enabled: !!user,
    failureMessage: "Couldn't fetch placement statistics",
    missingShownByPage: true,
  });
  return { stats, ...query };
};
