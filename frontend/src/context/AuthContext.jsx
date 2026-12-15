import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { authApi, getToken, setToken } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
    const onUnauthorized = () => setUser(null);
    window.addEventListener("rgp:unauthorized", onUnauthorized);
    return () => window.removeEventListener("rgp:unauthorized", onUnauthorized);
  }, [loadUser]);

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    const token = res.access_token || res.token;
    if (!token) throw new Error("Login succeeded but no token was returned.");
    setToken(token);
    await loadUser();
  };

  const register = async (name, email, password) => {
    await authApi.register({ name, email, password });
    await login(email, password);
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refresh: loadUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
