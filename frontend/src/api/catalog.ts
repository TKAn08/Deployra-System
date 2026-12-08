import { api } from "./client";
import { PlanView, AddonView, SubscribeResponse } from "./types";

export const catalogApi = {
  getPlans: (): Promise<PlanView[]> => api.get<PlanView[]>("/api/plans"),
  getAddons: (): Promise<AddonView[]> => api.get<AddonView[]>("/api/addons"),
  subscribePlan: (planCode: string): Promise<SubscribeResponse> =>
    api.post<SubscribeResponse>("/api/subscribe", { planCode }),
};