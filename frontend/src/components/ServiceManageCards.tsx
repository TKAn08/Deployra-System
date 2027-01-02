import { FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { ServiceDetail } from "../api/types";

type DeploymentSummary = {
  deploymentId: number;
  status: string;
  sourceType: string;
  trigger: string;
  createdAt: string;
};

type Props = {
  service: ServiceDetail;
  /** Trạng thái deployment mới nhất, đổi thì tải lại lịch sử. */
  latestStatus: string | undefined;
  onSaved: () => void;
  onRolledBack: () => void;
};

function messageOf(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

/** Sửa cấu hình, đổi repo, rollback và xóa service. */
export function ServiceManageCards({ service, latestStatus, onSaved, onRolledBack }: Props) {
  const navigate = useNavigate();
  const isApp = service.type === "APP";
  const [name, setName] = useState(service.name);
  const [port, setPort] = useState(String(service.port ?? ""));
  const [healthPath, setHealthPath] = useState(service.healthcheckPath ?? "");
  const [repoUrl, setRepoUrl] = useState(service.repoUrl ?? "");
  const [branch, setBranch] = useState(service.branch ?? "");
  const [history, setHistory] = useState<DeploymentSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!isApp) {
      return;
    }
    try {
      setHistory(await api<DeploymentSummary[]>(`/api/services/${service.id}/deployments`));
    } catch (err) {
      setError(messageOf(err, "Không tải được lịch sử deploy"));
    }
  }, [isApp, service.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, latestStatus]);

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await work();
    } catch (err) {
      setError(messageOf(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function saveConfig(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api(`/api/services/${service.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name,
          port: isApp && port ? Number(port) : null,
          healthcheckPath: isApp && healthPath.trim() ? healthPath.trim() : null,
        }),
      });
      setMessage("Đã lưu cấu hình. Bấm Deploy lại để áp dụng.");
      onSaved();
    }, "Không lưu được cấu hình");
  }

  function saveRepo(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api(`/api/services/${service.id}/repo`, {
        method: "PUT",
        body: JSON.stringify({ repoUrl, branch: branch.trim() || null }),
      });
      setMessage("Đã đổi repo. Bấm Deploy để build từ repo mới.");
      onSaved();
    }, "Repo không dùng được (cần repo công khai, đúng nhánh, có Dockerfile)");
  }

  function rollback(deploymentId: number) {
    if (!window.confirm(`Quay lại bản deploy #${deploymentId}?`)) {
      return;
    }
    void run(async () => {
      await api(`/api/services/${service.id}/deployments/${deploymentId}/rollback`, { method: "POST" });
      setMessage(`Đang rollback về bản #${deploymentId}.`);
      onRolledBack();
      await loadHistory();
    }, "Không rollback được");
  }

  function remove() {
    if (!window.confirm(`Xóa service "${service.name}"? Không hoàn tác được trên web.`)) {
      return;
    }
    void run(async () => {
      await api(`/api/services/${service.id}`, { method: "DELETE" });
      navigate(`/projects/${service.projectId}`);
    }, "Không xóa được service");
  }

  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="success">{message}</p> : null}

      <div className="two-even">
        <form className="card meta-card" onSubmit={saveConfig}>
          <h2>Cấu hình</h2>
          <div className="field">
            <label htmlFor="cfg-name">Tên</label>
            <input id="cfg-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          {isApp ? (
            <>
              <div className="field">
                <label htmlFor="cfg-port">Cổng</label>
                <input id="cfg-port" type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="cfg-health">Đường dẫn health check</label>
                <input id="cfg-health" value={healthPath} placeholder="/" onChange={(e) => setHealthPath(e.target.value)} />
              </div>
            </>
          ) : null}
          <button className="btn" type="submit" disabled={busy}>
            Lưu cấu hình
          </button>
        </form>

        {isApp ? (
          <form className="card meta-card" onSubmit={saveRepo}>
            <h2>Đổi repo Git</h2>
            <div className="field">
              <label htmlFor="cfg-repo">Git URL (repo công khai)</label>
              <input id="cfg-repo" value={repoUrl} placeholder="https://github.com/..." onChange={(e) => setRepoUrl(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="cfg-branch">Nhánh (bỏ trống = nhánh mặc định)</label>
              <input id="cfg-branch" value={branch} onChange={(e) => setBranch(e.target.value)} />
            </div>
            <button className="btn" type="submit" disabled={busy}>
              Lưu repo
            </button>
          </form>
        ) : null}
      </div>

      {isApp ? (
        <div className="card table-wrap" style={{ marginTop: 20 }}>
          <h2>Lịch sử deploy</h2>
          {history.length === 0 ? (
            <p className="muted">Chưa có lần deploy nào.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Bản</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {history.map((d) => (
                  <tr key={d.deploymentId}>
                    <td>#{d.deploymentId}</td>
                    <td>{new Date(d.createdAt).toLocaleString("vi-VN")}</td>
                    <td>
                      <span className={`status ${d.status}`}>{d.status}</span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {d.status === "INACTIVE" ? (
                        <button className="btn secondary" type="button" disabled={busy} onClick={() => rollback(d.deploymentId)}>
                          Rollback
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      <div className="card meta-card" style={{ marginTop: 20 }}>
        <h2>Xóa service</h2>
        <p className="muted" style={{ fontSize: 13 }}>Dừng container và gỡ service khỏi project.</p>
        <button className="btn danger" type="button" disabled={busy} onClick={remove}>
          Xóa service
        </button>
      </div>
    </>
  );
}
