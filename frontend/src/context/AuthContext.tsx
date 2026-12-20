import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { vybeApi } from '@/services/vybeApi';
import {
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
  type StoredAuthUser,
} from '@/utils/authStorage';

interface AuthContextValue {
  user: StoredAuthUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<StoredAuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    vybeApi.setAuthHooks({
      onTokensUpdated: async (session) => {
        await saveAuthSession(session);
        if (active) setUser(session.user);
      },
      onSessionExpired: async () => {
        await clearAuthSession();
        if (active) setUser(null);
      },
    });

    (async () => {
      try {
        const stored = await loadAuthSession();
        if (!stored) {
          if (active) setUser(null);
          return;
        }
        vybeApi.setActiveAuthTokens(stored.accessToken, stored.refreshToken);
        if (active) setUser(stored.user);

        // Verify session silently (triggers refresh if access token expired)
        try {
          const me = await vybeApi.auth.me();
          if (active && me?.user) {
            setUser(me.user);
          }
        } catch {
          await clearAuthSession();
          vybeApi.setActiveAuthTokens(null, null);
          if (active) setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await vybeApi.auth.login(email, password);
    vybeApi.setActiveAuthTokens(res.accessToken, res.refreshToken);
    await saveAuthSession({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      user: res.user,
    });
    setUser(res.user);
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      const res = await vybeApi.auth.register(email, password, name);
      vybeApi.setActiveAuthTokens(res.accessToken, res.refreshToken);
      await saveAuthSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      setUser(res.user);
    },
    []
  );

  const signOut = useCallback(async () => {
    await vybeApi.auth.logout().catch(() => {});
    vybeApi.setActiveAuthTokens(null, null);
    await clearAuthSession();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
