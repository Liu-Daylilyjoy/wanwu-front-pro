import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AuthState, WanwuLoginData } from "./authTypes";

export const AUTH_STORAGE_KEY = "wanwu.frontend.auth";

interface AuthActions {
  setLoginData: (loginData: WanwuLoginData) => void;
  selectOrganization: (orgId: string) => void;
  setToken: (token: string) => void;
  clearAuthState: () => void;
}

export type AuthStoreState = AuthState & AuthActions;

function createClientId() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `client_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );
}

const emptyAuthState: AuthState = {
  token: "",
  expiresAt: 0,
  orgId: "",
  clientId: "",
  user: null,
};

export const useAuthStore = create<AuthStoreState>()(
  persist(
    (set, get) => ({
      ...emptyAuthState,
      setLoginData(loginData) {
        set((state) => ({
          token: loginData.token,
          expiresAt: loginData.expiresAt,
          user: loginData,
          clientId: state.clientId || createClientId(),
          orgId:
            loginData.orgs?.length === 1 ? loginData.orgs[0].id : state.orgId,
        }));
      },
      selectOrganization(orgId) {
        const allowed = get().user?.orgs?.some((org) => org.id === orgId);
        if (!allowed) throw new Error("当前用户不属于该组织");
        set({ orgId });
      },
      setToken(token) {
        set({ token });
      },
      clearAuthState() {
        set({ ...emptyAuthState });
        localStorage.removeItem(AUTH_STORAGE_KEY);
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      partialize: (state) => ({
        token: state.token,
        expiresAt: state.expiresAt,
        orgId: state.orgId,
        clientId: state.clientId,
        user: state.user,
      }),
    },
  ),
);

export function setLoginData(loginData: WanwuLoginData) {
  useAuthStore.getState().setLoginData(loginData);
}

export function selectOrganization(orgId: string) {
  useAuthStore.getState().selectOrganization(orgId);
}

export function clearAuthState() {
  useAuthStore.getState().clearAuthState();
}

export function setAuthToken(token: string) {
  useAuthStore.getState().setToken(token);
}

export function getAuthSnapshot(): AuthState {
  const { token, expiresAt, orgId, clientId, user } = useAuthStore.getState();
  return { token, expiresAt, orgId, clientId, user };
}

export function getAuthHeaders(extraHeaders: Record<string, string> = {}) {
  const state = useAuthStore.getState();
  if (!state.token) throw new Error("尚未登录");
  if (!state.orgId) throw new Error("尚未选择组织");

  const clientId = state.clientId || createClientId();
  if (!state.clientId) useAuthStore.setState({ clientId });

  return {
    Authorization: `Bearer ${state.token}`,
    "x-org-id": state.orgId,
    "x-client-id": clientId,
    "x-language": "zh",
    ...extraHeaders,
  };
}
