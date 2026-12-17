import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import * as api from '../api';
import { setAuthExpiredHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    checkSession();
  }, []);

  // When the stored token can no longer be refreshed, clear auth state and
  // send the user back to the login screen.
  useEffect(() => {
    setAuthExpiredHandler(() => {
      setUser(null);
      setIsAuthenticated(false);
      router.replace('/(auth)/SigninScreen');
    });
    return () => setAuthExpiredHandler(null);
  }, []);

  async function checkSession() {
    try {
      const session = await api.getSession();
      if (session?.user) {
        setUser(session.user);
        setIsAuthenticated(true);
      }
    } catch {
      console.log('No existing session');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleLogin(email, password) {
    setIsLoading(true);
    try {
      const { user: u } = await api.login(email, password);
      setUser(u);
      setIsAuthenticated(true);
      return { success: true, user: u };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSignup(username, email, password) {
    setIsLoading(true);
    try {
      const result = await api.signup(email, password, username);
      return {
        success: true,
        message: result.message,
        emailSent: result.emailSent,
      };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCompleteSignup(username, email, password, otp) {
    setIsLoading(true);
    try {
      const { user: u, session } = await api.completeSignup(email, password, otp, username);
      setUser(u);
      setIsAuthenticated(true);
      return { success: true, user: u, session };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResendSignupOtp(username, email, password) {
    setIsLoading(true);
    try {
      const result = await api.resendSignupOtp(email, password, username);
      return {
        success: true,
        message: result.message,
        emailSent: result.emailSent,
      };
    } catch (error) {
      return { success: false, error: error.message };
    } finally {
      setIsLoading(false);
    }
  }

  async function handleLogout() {
    setIsLoading(true);
    try {
      await api.logout();
      setUser(null);
      setIsAuthenticated(false);
    } finally {
      setIsLoading(false);
    }
  }

  const value = useMemo(() => ({
    user,
    isLoading,
    isAuthenticated,
    login: handleLogin,
    signup: handleSignup,
    completeSignup: handleCompleteSignup,
    resendSignupOtp: handleResendSignupOtp,
    logout: handleLogout,
  }), [user, isLoading, isAuthenticated]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}

export { AuthContext };
