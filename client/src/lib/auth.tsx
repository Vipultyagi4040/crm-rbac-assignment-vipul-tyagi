import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onApiError } from './api';
import type { Catalog, Me } from './types';

interface AuthState {
  me: Me | null;
  catalog: Catalog | null;
  loading: boolean;
  login: (workspace: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
  /** Demo helper: show buttons the user lacks permission for, to prove the API blocks them. */
  showRestricted: boolean;
  setShowRestricted: (value: boolean) => void;
}

const AuthContext = createContext<AuthState | null>(null);

const RESTRICTED_KEY = 'crm.showRestricted';

function readFlag(): boolean {
  try {
    return localStorage.getItem(RESTRICTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRestricted, setShowRestrictedState] = useState(readFlag);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.get<Me>('/api/auth/me'));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The permission catalogue is static per deployment - load it once after login.
  useEffect(() => {
    if (me && !catalog) api.get<Catalog>('/api/meta/catalog').then(setCatalog).catch(() => {});
  }, [me, catalog]);

  // Permissions live on the server and can change at any time (the owner edits a template).
  // Re-sync when the tab regains focus and whenever the API says "forbidden".
  useEffect(() => {
    const onFocus = () => me && refresh();
    window.addEventListener('focus', onFocus);
    const off = onApiError((status) => {
      if (status === 401) setMe(null);
      if (status === 403) refresh();
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      off();
    };
  }, [me, refresh]);

  const value = useMemo<AuthState>(() => ({
    me,
    catalog,
    loading,
    async login(workspace, email, password) {
      await api.post('/api/auth/login', { workspace, email, password });
      await refresh();
    },
    async logout() {
      await api.post('/api/auth/logout');
      setMe(null);
    },
    refresh,
    can: (permission) => !!me?.permissions.includes(permission),
    showRestricted,
    setShowRestricted(v) {
      setShowRestrictedState(v);
      try {
        localStorage.setItem(RESTRICTED_KEY, v ? '1' : '0');
      } catch {
        /* storage unavailable */
      }
    },
  }), [me, catalog, loading, refresh, showRestricted]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Signed-in variant: components under the protected layout can rely on `me` being set. */
export function useMe(): AuthState & { me: Me; catalog: Catalog } {
  const auth = useAuth();
  if (!auth.me || !auth.catalog) throw new Error('useMe used outside of a signed-in route');
  return auth as AuthState & { me: Me; catalog: Catalog };
}
