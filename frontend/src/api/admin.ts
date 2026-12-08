import { api } from "./client";
import {
  AdminOverview,
  AdminUserRow,
  AdminUserDetail,
  AdminEntitlementKey,
  AdminOverrideItem,
  AdminServiceRow,
} from "./types";

export const adminApi = {
  overview: (): Promise<AdminOverview> =>
    api.get<AdminOverview>("/api/admin/overview"),
  users: (): Promise<AdminUserRow[]> =>
    api.get<AdminUserRow[]>("/api/admin/users"),
  user: (id: number): Promise<AdminUserDetail> =>
    api.get<AdminUserDetail>(`/api/admin/users/${id}`),
  setActive: (id: number, active: boolean): Promise<AdminUserRow> =>
    api.patch<AdminUserRow>(`/api/admin/users/${id}/active`, { active }),
  keys: (): Promise<AdminEntitlementKey[]> =>
    api.get<AdminEntitlementKey[]>("/api/admin/entitlement-keys"),
  saveOverride: (
    id: number,
    body: AdminOverrideItem,
  ): Promise<AdminOverrideItem> =>
    api.put<AdminOverrideItem>(`/api/admin/users/${id}/overrides`, body),
  deleteOverride: (id: number, key: string): Promise<void> =>
    api.delete<void>(`/api/admin/users/${id}/overrides/${key}`),
  services: (): Promise<AdminServiceRow[]> =>
    api.get<AdminServiceRow[]>("/api/admin/services"),
};
