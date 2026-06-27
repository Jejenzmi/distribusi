import axios from "axios";

const KEY = "erp-portal-token";

export const portalApi = axios.create({ baseURL: "/api/portal" });
portalApi.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export const getPortalToken = () => localStorage.getItem(KEY);
export const setPortalToken = (t: string) => localStorage.setItem(KEY, t);
export const clearPortalToken = () => localStorage.removeItem(KEY);

export async function portalUnwrap<T>(p: Promise<{ data: { data: T } }>): Promise<T> {
  return (await p).data.data;
}
