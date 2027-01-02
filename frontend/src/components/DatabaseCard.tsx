import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { DatabaseConnectionInfo, ProjectDetail, ServiceSummary } from "../api/types";

type Props = {
  projectId: string;
  serviceId: string;
  onChanged: () => void;
};

/** Quản lý vòng đời PostgreSQL service: provision, xem DATABASE_URL và gắn vào app cùng project. */
export function DatabaseCard({ projectId, serviceId, onChanged }: Props) {
  const [info, setInfo] = useState<DatabaseConnectionInfo | null>(null);
  const [apps, setApps] = useState<ServiceSummary[]>([]);
  const [targetAppId, setTargetAppId] = useState("");
  const [logs, setLogs] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [dbInfo, project] = await Promise.all([
        api<DatabaseConnectionInfo>(`/api/services/${serviceId}/database/info`),
        api<ProjectDetail>(`/api/projects/${projectId}`),
      ]);
      setInfo(dbInfo);
      const appList = project.services.filter((s) => s.type === "APP");
      setApps(appList);
      if (appList.length > 0) {
        setTargetAppId((prev) => prev || String(appList[0].id));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không tải được thông tin database");
    }
  }, [projectId, serviceId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function provision() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const data = await api<DatabaseConnectionInfo>(`/api/services/${serviceId}/database/provision`, {
        method: "POST",
      });
      setInfo(data);
      setMessage("Đã khởi tạo container PostgreSQL và sinh DATABASE_URL.");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không khởi tạo được database");
    } finally {
      setBusy(false);
    }
  }

  async function linkToApp() {
    if (!targetAppId) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api(`/api/services/${serviceId}/database/link/${targetAppId}`, { method: "POST" });
      setMessage("Đã truyền biến DATABASE_URL vào app đã chọn (hãy redeploy app để áp dụng).");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không liên kết được với app");
    } finally {
      setBusy(false);
    }
  }

  async function fetchLogs() {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ logs: string }>(`/api/services/${serviceId}/database/logs?lines=100`);
      setLogs(data.logs || "(Chưa có log)");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không đọc được log database");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="two-even">
      <div className="card meta-card">
        <h2>PostgreSQL Database</h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Bấm Khởi tạo để tạo volume dữ liệu, chạy container PostgreSQL và sinh chuỗi kết nối nội bộ.
        </p>
        {error ? <p className="error">{error}</p> : null}
        {message ? <p className="success">{message}</p> : null}

        {info ? (
          <dl className="meta-list" style={{ marginBottom: 16 }}>
            <div>
              <dt>Host nội bộ</dt>
              <dd>
                <code>{info.host}</code>
              </dd>
            </div>
            <div>
              <dt>Cổng</dt>
              <dd>{info.port}</dd>
            </div>
            <div>
              <dt>Database</dt>
              <dd>
                <code>{info.database || "—"}</code>
              </dd>
            </div>
            <div>
              <dt>Username</dt>
              <dd>
                <code>{info.username || "—"}</code>
              </dd>
            </div>
            <div>
              <dt>DATABASE_URL</dt>
              <dd>
                <code className="url" style={{ wordBreak: "break-all" }}>
                  {info.database ? info.databaseUrl : "Chưa provision"}
                </code>
              </dd>
            </div>
          </dl>
        ) : null}

        <div className="btn-row">
          <button className="btn" type="button" disabled={busy} onClick={() => void provision()}>
            {busy ? "Đang xử lý..." : info?.database ? "Provision lại" : "Khởi tạo Database"}
          </button>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => void fetchLogs()}>
            Xem log DB
          </button>
        </div>

        {logs !== null ? (
          <div className="log-box" style={{ marginTop: 14 }}>
            <div className="log-head">
              <span>Database logs</span>
              <span>100 dòng gần nhất</span>
            </div>
            <pre className="log" style={{ maxHeight: 240 }}>
              {logs}
            </pre>
          </div>
        ) : null}
      </div>

      <div className="card meta-card">
        <h2>Liên kết với App</h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Tự động thêm biến <code>DATABASE_URL</code> vào biến môi trường của một App service cùng project.
        </p>
        {apps.length === 0 ? (
          <p className="muted">Project chưa có App service nào để liên kết.</p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="db-link-app">Chọn App đích</label>
              <select id="db-link-app" value={targetAppId} onChange={(e) => setTargetAppId(e.target.value)}>
                {apps.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.name} ({app.slug})
                  </option>
                ))}
              </select>
            </div>
            <div className="btn-row">
              <button className="btn" type="button" disabled={busy || !targetAppId} onClick={() => void linkToApp()}>
                Gắn DATABASE_URL vào App
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
