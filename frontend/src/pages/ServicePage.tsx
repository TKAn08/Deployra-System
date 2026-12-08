import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { ServiceDetail } from "../api/types";
import { EnvVariablesCard } from "../components/EnvVariablesCard";
import { SourceUploadCard } from "../components/SourceUploadCard";
import { useBuildLog } from "../hooks/useBuildLog";

const BASE_DOMAIN: string =
  import.meta.env.VITE_BASE_DOMAIN ?? "deployra.local";

const STEPS = ["Xếp hàng", "Build", "Triển khai", "Hoạt động"];

/** Suy ra bước hiện tại của thanh tiến trình từ trạng thái deployment. */
function stepState(status: string | undefined): {
  index: number;
  failed: boolean;
} {
  switch (status) {
    case "QUEUED":
      return { index: 0, failed: false };
    case "BUILDING":
      return { index: 1, failed: false };
    case "DEPLOYING":
      return { index: 2, failed: false };
    case "LIVE":
      return { index: STEPS.length, failed: false };
    case "FAILED":
      return { index: 1, failed: true };
    default:
      return { index: -1, failed: false };
  }
}

function formatTime(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString("vi-VN") : "—";
}

export function ServicePage() {
  const { serviceId } = useParams();
  const [service, setService] = useState<ServiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const parsedServiceId = Number(serviceId);

  const [deploymentId, setDeploymentId] = useState<number | null>(null);
  const numericServiceId =
    Number.isSafeInteger(parsedServiceId) && parsedServiceId > 0
      ? parsedServiceId
      : null;
  const {logs, deployment, error: logError,
  } = useBuildLog(numericServiceId, deploymentId);
  const logRef = useRef<HTMLPreElement>(null);

  async function loadService(id: string) {
    try {
      const data = await api<ServiceDetail>(`/api/services/${id}`);
      setService(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không tải được service");
    }
  }

  useEffect(() => {
    if (!serviceId) {
      return;
    }
    void loadService(serviceId);
  }, [serviceId]);

  // Tự cuộn log xuống dòng mới nhất
  useEffect(() => {
    const el = logRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs]);

  async function deploy() {
    if (!serviceId) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ deploymentId: number }>(`/api/services/${serviceId}/deployments`,
);
      setDeploymentId(result.deploymentId);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không enqueue được deploy",
      );
    } finally {
      setBusy(false);
    }
  }

  async function control(action: "start" | "stop" | "restart") {
    if (!serviceId) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await api(`/api/services/${serviceId}/${action}`, { method: "POST" });
      await loadService(serviceId);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : `Không ${action} được service`,
      );
    } finally {
      setActionBusy(false);
    }
  }

  const serviceUrl = service
    ? (service.accessUrl ?? `https://${service.slug}.${BASE_DOMAIN}`)
    : "";

  if (!service) {
    return error ? (
      <p className="error">{error}</p>
    ) : (
      <p className="muted">Đang tải...</p>
    );
  }

  const { index, failed } = stepState(deployment?.status);

  return (
    <section>
      <div className="topbar">
        <div>
          <h1>{service.name}</h1>
          <p className="muted page-sub">
            {service.slug} · {service.type} · {service.memoryMb} MB
          </p>
        </div>
        <div className="btn-row">
          <span className={`status ${service.status}`}>{service.status}</span>
          <button
            className="btn"
            type="button"
            disabled={busy || actionBusy}
            onClick={() => void deploy()}
          >
            {busy ? "Đang xếp hàng..." : "Deploy"}
          </button>
          {service.status === "RUNNING" ? (
            <>
              <button
                className="btn secondary"
                type="button"
                disabled={actionBusy}
                onClick={() => void control("restart")}
              >
                Restart
              </button>
              <button
                className="btn danger"
                type="button"
                disabled={actionBusy}
                onClick={() => void control("stop")}
              >
                Stop
              </button>
            </>
          ) : (
            <button
              className="btn secondary"
              type="button"
              disabled={actionBusy}
              onClick={() => void control("start")}
            >
              Start
            </button>
          )}
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}

      {deployment ? (
        <div className="card steps">
          {STEPS.map((label, i) => {
            const cls =
              failed && i === index
                ? "fail"
                : i < index
                  ? "done"
                  : i === index
                    ? "now"
                    : "";
            const mark = cls === "fail" ? "!" : cls === "done" ? "✓" : i + 1;
            return (
              <div key={label} className={`step ${cls}`}>
                <i>{mark}</i>
                {label}
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="two-col">
        <div>
          {logError ? <p className="error">{logError}</p> : null}
          <div className="log-box">
            <div className="log-head">
              <span>
                {deployment
                  ? `Build log · lần deploy #${deployment.deploymentId}`
                  : "Build log"}
              </span>
              <span>{deployment?.status ?? "chưa có"}</span>
            </div>
            <pre ref={logRef} className="log">
              {logs || "Chưa có log. Bấm Deploy để xếp hàng."}
            </pre>
          </div>
          <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>
            Tự làm mới mỗi 1,5 giây khi trạng thái còn QUEUED / BUILDING /
            DEPLOYING.
          </p>
        </div>

        <aside className="card meta-card">
          <h2>Thông tin</h2>
          <dl className="meta-list">
            <div>
              <dt>Địa chỉ</dt>
              <dd>
                {deployment?.status === "LIVE" ? (
                  <a
                    className="url"
                    href={serviceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {serviceUrl}
                  </a>
                ) : (
                  <code className="url">{serviceUrl}</code>
                )}
              </dd>
            </div>
            <div>
              <dt>Repo</dt>
              <dd>{service.repoUrl ?? "—"}</dd>
            </div>
            <div>
              <dt>Nhánh</dt>
              <dd>{service.branch ?? "—"}</dd>
            </div>
            <div>
              <dt>Cổng</dt>
              <dd>{service.port ?? "—"}</dd>
            </div>
            <div>
              <dt>Tài nguyên</dt>
              <dd>
                {service.memoryMb} MB · {service.cpuMillicores}m CPU
              </dd>
            </div>
            <div>
              <dt>Lần deploy gần nhất</dt>
              <dd>
                {deployment
                  ? `${formatTime(deployment.createdAt)}${deployment.buildSeconds != null ? ` · ${deployment.buildSeconds}s` : ""}`
                  : "Chưa có"}
              </dd>
            </div>
          </dl>
        </aside>
      </div>

      {service.type === "APP" && serviceId && numericServiceId !== null ? (
        <div className="two-even">
          <SourceUploadCard
            serviceId={numericServiceId}
            onDeployed={setDeploymentId}
          />
          <EnvVariablesCard serviceId={serviceId} />
        </div>
      ) : null}
    </section>
  );
}
