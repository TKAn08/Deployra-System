import { api } from "./client";
import type { AddonView, PaymentResponse, PlanView } from "./types";

export function listPlans() {
  return api<PlanView[]>("/api/plans");
}

export function listAddons() {
  return api<AddonView[]>("/api/addons");
}

export function subscribePlan(planCode: string) {
  return api<PaymentResponse>("/api/subscribe", {
    method: "POST",
    body: JSON.stringify({ planCode }),
  });
}