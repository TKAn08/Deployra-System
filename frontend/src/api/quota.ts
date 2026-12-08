import { api } from "./client";
import { QuotaReport, QuotaWarning, PurchaseResponse } from "./types";

export const quotaApi = {
  getQuota: (): Promise<QuotaReport> => api.get<QuotaReport>("/api/me/quota"),
  getWarning: async (): Promise<QuotaWarning | null> => {
    try {
      const res = await api.get<QuotaWarning>("/api/me/quota/warning");
      return res || null;
    } catch {
      return null;
    }
  },
  purchaseAddon: (packageId: number): Promise<PurchaseResponse> =>
    api.post<PurchaseResponse>(`/api/me/addons/${packageId}/purchase`),
};