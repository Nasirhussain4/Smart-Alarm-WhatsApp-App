import React, { createContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  api,
  getDefaultApiBaseUrl,
  getStoredApiBaseUrl,
  setStoredApiBaseUrl,
} from '../utils/api';

const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

export const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [apiBaseUrl, setApiBaseUrl] = useState(getDefaultApiBaseUrl());
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    async function restoreSession() {
      try {
        const [savedToken, savedUser, savedUrl] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
          getStoredApiBaseUrl(),
        ]);

        setApiBaseUrl(savedUrl);
        if (savedToken && savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
        }
      } catch (error) {
        console.log('Session restore error:', error);
      } finally {
        setAuthLoading(false);
      }
    }

    restoreSession();
  }, []);

  const persistSession = async (nextToken, nextUser) => {
    await Promise.all([
      AsyncStorage.setItem(TOKEN_KEY, nextToken),
      AsyncStorage.setItem(USER_KEY, JSON.stringify(nextUser)),
    ]);
    setToken(nextToken);
    setUser(nextUser);
  };

  const login = async (email, password, customUrl) => {
    const targetUrl = customUrl ? await setStoredApiBaseUrl(customUrl) : apiBaseUrl;
    if (customUrl) setApiBaseUrl(targetUrl);

    const data = await api.login({ email, password }, targetUrl);
    await persistSession(data.token, data.user);
    return data.user;
  };

  const register = async (name, email, password, customUrl) => {
    const targetUrl = customUrl ? await setStoredApiBaseUrl(customUrl) : apiBaseUrl;
    if (customUrl) setApiBaseUrl(targetUrl);

    const data = await api.register({ name, email, password }, targetUrl);
    await persistSession(data.token, data.user);
    return data.user;
  };

  const logout = async () => {
    await Promise.all([
      AsyncStorage.removeItem(TOKEN_KEY),
      AsyncStorage.removeItem(USER_KEY),
    ]);
    setToken(null);
    setUser(null);
  };

  const updateApiBaseUrl = async (newUrl) => {
    const saved = await setStoredApiBaseUrl(newUrl);
    setApiBaseUrl(saved);
    return saved;
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        apiBaseUrl,
        authLoading,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        logout,
        updateApiBaseUrl,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
