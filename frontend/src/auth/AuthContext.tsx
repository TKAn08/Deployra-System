import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, clearToken, hasToken, saveToken } from "../api/client";
import type { LoginRequest, LoginResponse, MeResponse } from "../api/types";

type AuthState = {
  user: MeResponse | null;
  loading: boolean;
  login: (req: LoginRequest) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!hasToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api<MeResponse>("/api/me");
      setUser(me);
    } catch {
      clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = async (req: LoginRequest) => {
    const res = await api.post<LoginResponse>("/api/auth/login", req);
    saveToken(res.accessToken);

    const profile = await api.get<MeResponse>("/api/me");
    setUser(profile);
  };

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      clearToken();
      setUser(null);
    }
  };

  const value = useMemo(
    () => ({ user, loading, login, logout, refresh }),
    [user, loading, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth phải dùng trong AuthProvider");
  }
  return ctx;
}
