import { getErrorMessage, getErrorStatus, getFieldErrors } from "@/lib/errors";
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { queryClient } from "@/lib/queryClient";
import { endDemo, isSomeoneElse, saveUser, storedToken, storedUser } from "@/lib/session";
import { authService } from "@/services/authService";
import {
  User,
  UserRole,
  AuthContextType,
  SignupRequest,
  LoginRequest,
  LoginResponse,
  LoginOTPRequest,
  VerifyOTPRequest,
  ResendOTPRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  ChangePasswordRequest,
} from "@/types/auth";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

interface AuthProviderProps {
  children: React.ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Set user helper
  const setUserData = useCallback((userData: User) => {
    setUser(userData);
    saveUser(userData);
  }, []);

  // Load latest profile from backend
  const loadProfile = useCallback(async () => {
    const profile = await authService.getProfile();
    setUserData(profile.user);
    return profile.user;
  }, [setUserData]);

  // Initialize auth state from localStorage
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const known = storedUser();
        const knownToken = storedToken();

        // What was stored before people came with their access can't open a page yet.
        if (known?.may && knownToken) {
          // Show the page straight away; the profile is refreshed behind it.
          setUserData(known);
          setToken(knownToken);
          setIsLoading(false);
        }

        if (!knownToken) {
          setIsLoading(false);
          return;
        }

        setToken(knownToken);
        await loadProfile();
      } catch (error) {
        console.error("Error initializing auth:", error);
        // Anything but a refusal, such as a server that restarts, leaves people signed in.
        if (getErrorStatus(error) !== 401) return;
        authService.clearAuthData();
        setUser(null);
        setToken(null);
      } finally {
        setIsLoading(false);
      }
    };

    initializeAuth();
  }, [loadProfile, setUserData]);

  // All tabs share one sign-in. What this one shows, or is about to save, would be somebody else's now.
  useEffect(() => {
    if (!user) return;
    const followOtherTabs = ({ key }: StorageEvent) => {
      if (key === "user" && isSomeoneElse(user, storedUser())) window.location.assign("/dashboard");
    };
    window.addEventListener("storage", followOtherTabs);
    return () => window.removeEventListener("storage", followOtherTabs);
  }, [user]);

  // The page loads anew, so that nothing of the other data is left.
  const openDemo = useCallback(async () => {
    try {
      await authService.openDemo();
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't open the demo data"));
    }
  }, []);

  const leaveDemo = useCallback(() => {
    endDemo();
    window.location.assign("/dashboard");
  }, []);

  // Signup
  const signup = useCallback(async (data: SignupRequest) => {
    try {
      setIsLoading(true);
      const response = await authService.signup(data);

      // The next page says so itself when no code went out.
      if (response.emailSent !== false) toast.success("Account created. Check your email for the code");
      return response;
    } catch (error) {
      // What is about a field is shown at that field.
      if (Object.keys(getFieldErrors(error)).length === 0) {
        toast.error(getErrorMessage(error, "Couldn't create your account"));
      }
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Verify OTP
  const verifyOTP = useCallback(
    async (data: VerifyOTPRequest) => {
      try {
        setIsLoading(true);
        const response = await authService.verifyOTP(data);
        // Somebody else may have been signed in on this device.
        queryClient.clear();
        setUserData(response.user);
        setToken(response.token);
        toast.success("Email verified");
        return response;
      } catch (error) {
        toast.error(getErrorMessage(error, "Couldn't check the code"));
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [setUserData],
  );

  const enterWith = useCallback(
    async (signIn: () => Promise<LoginResponse>) => {
      setIsLoading(true);
      try {
        const response = await signIn();
        // Somebody else may have been signed in on this device.
        queryClient.clear();
        setUserData(response.user);
        setToken(response.token);
      } finally {
        setIsLoading(false);
      }
    },
    [setUserData],
  );

  // Resend OTP
  const resendOTP = useCallback(async (data: ResendOTPRequest) => {
    try {
      await authService.resendOTP(data);
      toast.success(
        data.signupToken
          ? "A new code is on its way"
          : "If this email is still to be confirmed, a new code is on its way",
      );
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't send a new code"));
      throw error;
    }
  }, []);

  // Login. The page shows what went wrong: an unconfirmed email is sent on to its own page.
  const login = useCallback(
    async (data: LoginRequest) => {
      try {
        setIsLoading(true);
        const response = await authService.login(data);
        queryClient.clear();
        setUserData(response.user);
        setToken(response.token);
        toast.success("Signed in");
        return response;
      } finally {
        setIsLoading(false);
      }
    },
    [setUserData],
  );

  // Request login OTP
  const requestLoginOTP = useCallback(async (data: ResendOTPRequest) => {
    try {
      setIsLoading(true);
      await authService.requestLoginOTP(data);
      toast.success("If this email has an account, a code is on its way");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't send login code"));
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Login with OTP
  const loginWithOTP = useCallback(
    async (data: LoginOTPRequest) => {
      try {
        setIsLoading(true);
        const response = await authService.loginWithOTP(data);
        setUserData(response.user);
        setToken(response.token);
        toast.success("Signed in");
        return response;
      } finally {
        setIsLoading(false);
      }
    },
    [setUserData],
  );

  // Logout
  const logout = useCallback(async () => {
    // The next person to sign in must not see this person's data.
    queryClient.clear();
    try {
      setIsLoading(true);
      await authService.logout();
      setUser(null);
      setToken(null);
      toast.success("Signed out");
    } catch (error) {
      console.error("Logout error:", error);
      // Clear local state even if API call fails
      setUser(null);
      setToken(null);
      authService.clearAuthData();
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Forgot Password
  const forgotPassword = useCallback(async (data: ForgotPasswordRequest) => {
    try {
      await authService.forgotPassword(data);
      toast.success("Password reset link sent to your email");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't send reset email"));
      throw error;
    }
  }, []);

  // Reset Password
  const resetPassword = useCallback(async (data: ResetPasswordRequest) => {
    try {
      await authService.resetPassword(data);
      toast.success("Password reset");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't reset your password"));
      throw error;
    }
  }, []);

  // Change Password
  const changePassword = useCallback(async (data: ChangePasswordRequest) => {
    try {
      await authService.changePassword(data);
      toast.success("Password changed");
    } catch (error) {
      toast.error(getErrorMessage(error, "Couldn't change your password"));
      throw error;
    }
  }, []);

  // Clear auth state
  const clearAuth = useCallback(() => {
    setUser(null);
    setToken(null);
    authService.clearAuthData();
  }, []);

  // Memoized so consumers of useAuth() don't re-render on every AuthProvider
  // render (e.g. isLoading toggling during any in-flight auth call) - every
  // value below is already a stable useCallback reference, so this object
  // only changes when one of them actually does.
  const value: AuthContextType = useMemo(
    () => ({
      // State
      user,
      token,
      isAuthenticated: !!(user && token),
      isLoading,

      // Actions
      signup,
      enterWith,
      verifyOTP,
      resendOTP,
      login,
      loginWithOTP,
      requestLoginOTP,
      logout,
      openDemo,
      leaveDemo,
      forgotPassword,
      resetPassword,
      changePassword,

      // Utilities
      clearAuth,
      setUser: setUserData,
      loadProfile,
    }),
    [
      user,
      token,
      isLoading,
      enterWith,
      signup,
      verifyOTP,
      resendOTP,
      login,
      loginWithOTP,
      requestLoginOTP,
      logout,
      openDemo,
      leaveDemo,
      forgotPassword,
      resetPassword,
      changePassword,
      clearAuth,
      setUserData,
      loadProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// Re-export types for convenience
export type { User, UserRole };
