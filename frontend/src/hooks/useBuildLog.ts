import { useState, useEffect, useRef } from "react";
import { api } from "../api/client";
import { DeploymentLogResponse } from "../api/types";

export const useBuildLog = (serviceId: number | null, deploymentId: number | null) => {
  const [logs, setLogs] = useState<string>("");
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [deployment, setDeployment] = useState<DeploymentLogResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offsetRef = useRef<number>(0);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    // Reset log khi đổi deploymentId
    setLogs("");
    setDeployment(null);
    setError(null);
    setIsFinished(false);
    offsetRef.current = 0;

    if (!serviceId || !deploymentId) return;

    const fetchLogs = async () => {
      try {
        const res = await api.get<DeploymentLogResponse>(
          `/api/services/${serviceId}/deployments/${deploymentId}`,
          { offset: offsetRef.current },
        );
        setDeployment(res);
        setError(null)
        if (res.log) {
          setLogs((prev) => prev + res.log);
        }
        offsetRef.current = res.nextOffset;

        if (res.finished && !res.moreLog) {
          setIsFinished(true);
          clearInterval(timerRef.current);
        }
      } catch (err) {
        console.error("Lỗi khi đọc log deployment:", err);
        setError(err instanceof Error ? err.message : "Không đọc được build log");
      }
    };

    fetchLogs();
    timerRef.current = setInterval(fetchLogs, 1500);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [serviceId, deploymentId]);

  return {
    logs,
    deployment,
    error,
    isFinished,
    clearLogs: () => {
      setLogs("");
      offsetRef.current = 0;
    },
  };
};
