import axios, { AxiosError, AxiosRequestConfig } from "axios";

const TOKEN_KEY = "deployra_token";

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export const saveToken = (token: string): void =>
  localStorage.setItem(TOKEN_KEY, token);
export const clearToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem("user");
};
export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const hasToken = (): boolean => Boolean(getToken());
export const apiClient = axios.create({
  baseURL: "", // Để rỗng vì Vite proxy đã map đường dẫn bắt đầu bằng /api sang http://localhost:8080
});

apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Nếu body là FormData, để trình duyệt tự động sinh Content-Type kèm boundary
  if (config.data instanceof FormData && config.headers) {
    delete config.headers["Content-Type"];
  } else if (config.headers && !config.headers["Content-Type"]) {
    config.headers["Content-Type"] = "application/json";
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (error: AxiosError<any>) => {
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message;
    if (status === 401 && window.location.pathname !== "/login") {
      clearToken();
      window.location.href = "/login";
    }
    return Promise.reject(new ApiError(message, status, error.response?.data));
  },
);

async function request<T = any>(
  url: string,
  options?: {
    method?: string;
    body?: any;
    params?: any;
    headers?: Record<string, string>;
  },
): Promise<T> {
  const res = await apiClient.request<T>({
    url,
    method: (options?.method || "GET").toUpperCase(),
    params: options?.params,
    headers: options?.headers,
    data: options?.body,
  });
  return res.data;
}

request.get = async <T = any>(url: string, params?: any): Promise<T> => {
  const res = await apiClient.get<T>(url, { params });
  return res.data;
};
request.post = async <T = any>(
  url: string,
  body?: any,
  config?: AxiosRequestConfig,
): Promise<T> => {
  const res = await apiClient.post<T>(url, body, config);
  return res.data;
};
request.put = async <T = any>(url: string, body?: any): Promise<T> => {
  const res = await apiClient.put<T>(url, body);
  return res.data;
};
request.patch = async <T = any>(url: string, body?: any): Promise<T> => {
  const res = await apiClient.patch<T>(url, body);
  return res.data;
};
request.delete = async <T = any>(url: string): Promise<T> => {
  const res = await apiClient.delete<T>(url);
  return res.data;
};

export const api = request;
export default api;
