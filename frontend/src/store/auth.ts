import { create } from "zustand";
import { persist } from "zustand/middleware";
import axios from "axios";

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: string;
  permissions: string[];
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<void>;
  refresh: () => Promise<string | null>;
  logout: () => void;
  can: (perm: string) => boolean;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,

      login: async (username, password) => {
        const res = await axios.post("/api/auth/login", { username, password });
        const { accessToken, refreshToken, user } = res.data.data;
        set({ accessToken, refreshToken, user });
      },

      refresh: async () => {
        const rt = get().refreshToken;
        if (!rt) return null;
        try {
          const res = await axios.post("/api/auth/refresh", { refreshToken: rt });
          const { accessToken, refreshToken } = res.data.data;
          set({ accessToken, refreshToken });
          return accessToken as string;
        } catch {
          set({ accessToken: null, refreshToken: null, user: null });
          return null;
        }
      },

      logout: () => set({ accessToken: null, refreshToken: null, user: null }),

      can: (perm) => {
        const u = get().user;
        if (!u) return false;
        return u.role === "admin" || u.permissions.includes(perm);
      },
    }),
    { name: "erp-auth" },
  ),
);
