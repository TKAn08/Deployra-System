import React, { useState } from "react";
import { api } from "../api/client";
import { UploadResponse } from "../api/types";

interface SourceUploadCardProps {
  serviceId: number;
  onDeployed: (deploymentId: number) => void;
}

export const SourceUploadCard: React.FC<SourceUploadCardProps> = ({ serviceId, onDeployed }) => {
  const [tab, setTab] = useState<"ZIP" | "GIT">("ZIP");
  const [file, setFile] = useState<File | null>(null);
  const [gitUrl, setGitUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleZipDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadRes = await api.post<UploadResponse>(`/api/services/${serviceId}/uploads`, formData);

      //kích hoạt deployment
      const deployRes = await api.post<{ deploymentId: number }>(`/api/services/${serviceId}/deployments`, {
        uploadId: uploadRes.uploadId,
      });

      onDeployed(deployRes.deploymentId);
    } catch (err: any) {
      setErrorMsg(err.message || "Tải lên tệp và triển khai thất bại");
    } finally {
      setLoading(false);
    }
  };

  const handleGitDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gitUrl) return;
    setLoading(true);
    setErrorMsg("");

    try {
      // lưu cấu hình repo vào service
      await api.put(`/api/services/${serviceId}/repo`, { repoUrl: gitUrl, branch });

      // kích hoạt deployment từ Git
      const deployRes = await api.post<{ deploymentId: number }>(`/api/services/${serviceId}/deployments`, {});

      onDeployed(deployRes.deploymentId);
    } catch (err: any) {
      setErrorMsg(err.message || "Triển khai từ Git repository thất bại");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card bg-base-100 shadow p-6 border border-base-200">
      <h3 className="text-lg font-bold mb-4">Triển khai nguồn mã</h3>
      <div className="tabs tabs-boxed mb-4">
        <button className={`tab ${tab === "ZIP" ? "tab-active" : ""}`} onClick={() => setTab("ZIP")}>
          Tải file ZIP 
        </button>
        <button className={`tab ${tab === "GIT" ? "tab-active" : ""}`} onClick={() => setTab("GIT")}>
          Git Repository
        </button>
      </div>

      {errorMsg && <div className="alert alert-error text-sm mb-4">{errorMsg}</div>}

      {tab === "ZIP" ? (
        <form onSubmit={handleZipDeploy} className="space-y-4">
          <input
            type="file"
            accept=".zip,.html"
            className="file-input file-input-bordered w-full"
            onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)}
          />
          <button type="submit" disabled={!file || loading} className="btn btn-primary w-full">
            {loading ? "Đang tải lên & triển khai..." : "Tải lên & Bắt đầu Deploy"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleGitDeploy} className="space-y-3">
          <div>
            <label className="label">Git Clone URL</label>
            <input
              type="text"
              required
              className="input input-bordered w-full"
              placeholder="https://github.com/username/repo"
              value={gitUrl}
              onChange={(e) => setGitUrl(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Branch</label>
            <input
              type="text"
              className="input input-bordered w-full"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            />
          </div>
          <button type="submit" disabled={loading} className="btn btn-primary w-full mt-2">
            {loading ? "Đang lưu và khởi chạy..." : "Lưu Repo & Deploy"}
          </button>
        </form>
      )}
    </div>
  );
};