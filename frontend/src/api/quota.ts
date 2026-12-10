import { api } from "./client";
import type { PurchaseResponse, QuotaReport, RamWarning } from "./types";

export function getQuota() {
  return api<QuotaReport>("/api/me/quota");
}

export function purchaseAddon(packageId: number) {
  return api<PurchaseResponse>(`/api/me/addons/${packageId}/purchase`, { method: "POST" });
}

export async function getRamWarning(): Promise<RamWarning | null> {
  const result = await api<RamWarning | undefined>("/api/me/quota/warning");
  return result ?? null;
}