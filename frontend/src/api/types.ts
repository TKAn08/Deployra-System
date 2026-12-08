// Auth
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  expiresIn: number;
  role: "ROLE_USER" | "ROLE_ADMIN";
}

export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface RegisterResponse {
  id: number;
  email: string;
}

export interface MeResponse {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  planCode: string;
  planName: string;
  admin: boolean;
}

// Project & Service
export interface ProjectSummary {
  id: number;
  name: string;
  ownerId: number;
  createdAt: string;
  serviceCount: number;
}

export interface ProjectServiceItem {
  id: number;
  name: string;
  slug: string;
  type: "APP" | "DATABASE";
  status: "IDLE" | "RUNNING" | "SLEEPING" | "STOPPED" | "FAILED" | "SUSPENDED";
  port: number;
  memoryMb: number;
}

export interface ProjectDetail {
  id: number;
  name: string;
  ownerId: number;
  createdAt: string;
  services: ProjectServiceItem[];
}

export interface ServiceDetail {
  id: number;
  projectId: number;
  name: string;
  slug: string;
  type: "APP" | "DATABASE";
  status: "IDLE" | "RUNNING" | "SLEEPING" | "STOPPED" | "FAILED" | "SUSPENDED";
  accessUrl?: string | null;
  port: number;
  healthcheckPath?: string | null;
  memoryMb: number;
  cpuMillicores: number;
  repoUrl?: string | null;
  branch?: string | null;
  lastActiveAt?: string | null;
  createdAt: string;
}

// Upload & Deployment
export interface UploadResponse {
  uploadId: string;
  sizeBytes: number;
  sha256: string;
  expiresAt: string;
}

export interface DeploymentSummary {
  deploymentId: number;
  status:
    | "QUEUED"
    | "BUILDING"
    | "DEPLOYING"
    | "LIVE"
    | "INACTIVE"
    | "FAILED"
    | "CANCELLED";
  sourceType: string;
  trigger: string;
  buildSeconds?: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}


export interface DeploymentLogResponse {
  deploymentId: number;
  status: string;
  commitSha: string | null;
  createdAt: string;
  buildSeconds: number | null;
  finished: boolean;
  log: string;
  nextOffset: number;
  moreLog: boolean;
}

// Quota & Catalog
export type PlanLimit = Record<string, number | null>;

export interface PlanView {
  id: number;
  code: string;
  name: string;
  price: number;
  currency: string;
  billingPeriodDays: number;
  limits: PlanLimit;
}

export interface AddonView {
  id: number;
  name: string;
  entitlementKey: string;
  delta: number;
  validityType: string;
  validityDays: number;
  price: number;
}

export interface QuotaLine {
  key: string;
  description: string;
  unit: string;
  unlimited: boolean;
  limit: number | null;
  used: number;
}

export interface ActiveAddon {
  id: number;
  name: string;
  entitlementKey: string;
  delta: number;
  expiresAt: string;
}

export interface QuotaReport {
  planCode: string;
  planName: string;
  lines: QuotaLine[];
  activeAddons: ActiveAddon[];
}

export interface QuotaWarning {
  allocatedMb: number;
  limitMb: number;
  checkedAt: string;
  deadline: string;
}

export interface SubscribeResponse {
  paymentId: number;
  planCode: string;
  amount: number;
  currency: string;
  status: string;
  paymentUrl: string;
}

export interface PurchaseResponse {
  paymentId: number;
  addonId: number;
  expiresAt: string;
  amount: number;
  currency: string;
  status: string;
  paymentUrl: string;
}

// Admin
export interface AdminOverview {
  users: number;
  projects: number;
  runningServices: number;
  failedServices: number;
}

export interface AdminUserRow {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  active: boolean;
  planCode: string;
  createdAt: string;
  admin: boolean;
}

export interface AdminUserDetail {
  user: AdminUserRow;
  overrides: AdminOverrideItem[];
}

export interface AdminOverrideItem {
  id?: number;
  entitlementKey: string;
  limitValue: number | null;
  reason?: string;
  expiresAt?: string | null;
}

export interface AdminEntitlementKey {
  code: string;
  description: string;
  unit: string;
}

export interface AdminServiceRow {
  id: number;
  name: string;
  slug: string;
  ownerEmail: string;
  projectId: number;
  projectName: string;
  type: string;
  status: string;
  suspendedReason?: string | null;
  memoryMb: number;
}
