import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { ProjectDetail, ServiceSummary } from "../api/types";

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [sourceMode, setSourceMode] = useState<"GIT" | "ZIP">("GIT");
  const [repoUrl, setRepoUrl] = useState("");
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<"APP" | "DATABASE">("APP");

  async function load() {
    if (!projectId) {
      return;
    }
    try {
      setProject(await api<ProjectDetail>(`/api/projects/${projectId}`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được project");
    }
  }

  useEffect(() => {
    void load();
  }, [projectId]);

  async function createService(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await api<ServiceSummary>(`/api/projects/${projectId}/services`, {
        method: "POST",
        body: JSON.stringify({
          name,
          type,
          repoUrl: type === "APP" && sourceMode === "GIT" ? repoUrl || null : null,
        }),
      });
      if (type === "APP" && sourceMode === "ZIP" && zipFile) {
        const form = new FormData();
        form.append("file", zipFile);
        const upload = await api<{ uploadId: number }>(`/api/services/${created.id}/uploads`, {
          method: "POST",
          body: form,
        });
        await api(`/api/services/${created.id}/deployments`, {
          method: "POST",
          body: JSON.stringify({ uploadId: upload.uploadId }),
        });
      }
      setOpen(false);
      setName("");
      setRepoUrl("");
      setZipFile(null);
      setSourceMode("GIT");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không tạo được service");
    } finally {
      setCreating(false);
    }
  }

  async function renameProject() {
    const next = window.prompt("Tên mới của project", project?.name)?.trim();
    if (!next) {
      return;
    }
    try {
      await api(`/api/projects/${projectId}`, { method: "PUT", body: JSON.stringify({ name: next }) });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không đổi được tên project");
    }
  }

  if (!project) {
    return error ? <p className="error">{error}</p> : <p className="muted">Đang tải...</p>;
  }

  const totalMemory = project.services.reduce((sum, service) => sum + service.memoryMb, 0);
  const running = project.services.filter((s) => s.status === "RUNNING" || s.status === "LIVE").length;

  return (
    <section>
      <div className="topbar">
        <div>
          <h1>{project.name}</h1>
          <p className="muted page-sub">Các service trong project này.</p>
        </div>
        <div className="btn-row">
          <button className="btn secondary" type="button" onClick={() => void renameProject()}>
            Đổi tên project
          </button>
          <button className="btn" type="button" onClick={() => setOpen(true)}>
            + Thêm service
          </button>
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}

      <div className="stat-grid" style={{ marginBottom: 24 }}>
        <article className="card stat">
          <p className="muted">Service</p>
          <strong>{project.services.length}</strong>
        </article>
        <article className="card stat">
          <p className="muted">Đang chạy</p>
          <strong>{running}</strong>
        </article>
        <article className="card stat">
          <p className="muted">RAM đã cấp</p>
          <strong>
            {totalMemory}
            <small style={{ fontSize: 14, fontWeight: 500 }}> MB</small>
          </strong>
        </article>
      </div>

      {project.services.length > 0 ? (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Loại</th>
                <th>RAM</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {project.services.map((service) => (
                <tr
                  key={service.id}
                  className="row-link"
                  onClick={() => navigate(`/projects/${project.id}/services/${service.id}`)}
                >
                  <td>
                    <Link to={`/projects/${project.id}/services/${service.id}`}>
                      <b>{service.name}</b>
                    </Link>
                    <div className="url">{service.slug}</div>
                  </td>
                  <td>
                    <span className="badge">{service.type}</span>
                  </td>
                  <td>{service.memoryMb} MB</td>
                  <td>
                    <span className={`status ${service.status}`}>{service.status}</span>
                  </td>
                  <td style={{ textAlign: "right", color: "var(--muted)" }}>→</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">Chưa có service. Thêm một app để xem log build.</div>
      )}

      {open ? (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <form
            className="card modal"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => void createService(event)}
          >
            <h2>Service mới</h2>
            <div className="field">
              <label htmlFor="svc-name">Tên</label>
              <input id="svc-name" value={name} onChange={(event) => setName(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="svc-type">Loại</label>
              <select
                id="svc-type"
                value={type}
                onChange={(event) => setType(event.target.value as "APP" | "DATABASE")}
              >
                <option value="APP">App</option>
                <option value="DATABASE">Database</option>
              </select>
            </div>
            {type === "APP" ? (
              <>
                <div className="field">
                  <label>Nguồn mã (tuỳ chọn)</label>
                  <div className="btn-row">
                    <button
                      type="button"
                      className={sourceMode === "GIT" ? "btn" : "btn secondary"}
                      onClick={() => setSourceMode("GIT")}
                    >
                      Git URL
                    </button>
                    <button
                      type="button"
                      className={sourceMode === "ZIP" ? "btn" : "btn secondary"}
                      onClick={() => setSourceMode("ZIP")}
                    >
                      Upload file .zip
                    </button>
                  </div>
                </div>
                {sourceMode === "GIT" ? (
                  <div className="field">
                    <label htmlFor="repo">Git URL (tuỳ chọn)</label>
                    <input
                      id="repo"
                      value={repoUrl}
                      onChange={(event) => setRepoUrl(event.target.value)}
                      placeholder="https://github.com/..."
                    />
                  </div>
                ) : (
                  <div className="field">
                    <label htmlFor="svc-zip">Chọn file .zip (hoặc .html)</label>
                    <input
                      id="svc-zip"
                      type="file"
                      accept=".zip,.html,.htm"
                      disabled={creating}
                      onChange={(event) => setZipFile(event.target.files?.[0] ?? null)}
                    />
                    {zipFile ? (
                      <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>
                        {zipFile.name} · {(zipFile.size / 1024).toFixed(1)} KB
                      </p>
                    ) : null}
                  </div>
                )}
              </>
            ) : null}
            <div className="btn-row">
              <button className="btn" type="submit" disabled={creating}>
                {creating ? "Đang tạo..." : "Tạo"}
              </button>
              <button className="btn secondary" type="button" disabled={creating} onClick={() => setOpen(false)}>
                Huỷ
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}