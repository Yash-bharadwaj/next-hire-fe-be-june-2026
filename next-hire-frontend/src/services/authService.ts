import { apiClient } from "@/lib/api";
import { endSession, saveTokens, saveUser, startDemo, startSession, type Session } from "@/lib/session";
import {
  SignupRequest,
  SignupResponse,
  LoginRequest,
  LoginOTPRequest,
  LoginResponse,
  InvitedPerson,
  NewAccountRequest,
  VerifyOTPRequest,
  ResendOTPRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  ChangePasswordRequest,
  AuthProfileResponse,
} from "@/types/auth";

/** The server calls the token "accessToken". */
type AuthReply = Omit<LoginResponse, "token"> & { token?: string; accessToken?: string };

class AuthService {
  /**
   * User signup
   */
  async signup(data: SignupRequest): Promise<SignupResponse> {
    const response = await apiClient.post<SignupResponse>("/auth/signup", data);
    return response.data.data!;
  }

  /**
   * Verify OTP after signup
   */
  async verifyOTP(data: VerifyOTPRequest): Promise<LoginResponse> {
    const response = await apiClient.post<AuthReply>("/auth/verify-otp", data);
    return this.storeAuthData(response.data.data);
  }

  /**
   * Resend OTP
   */
  async resendOTP(data: ResendOTPRequest): Promise<void> {
    await apiClient.post("/auth/resend-otp", data);
  }

  /**
   * User login
   */
  async login(data: LoginRequest): Promise<LoginResponse> {
    const response = await apiClient.post<AuthReply>("/auth/login", data);
    return this.storeAuthData(response.data.data);
  }

  /**
   * Request login OTP for passwordless login
   */
  async requestLoginOTP(data: ResendOTPRequest): Promise<void> {
    await apiClient.post("/auth/login-otp/request", data);
  }

  /**
   * Login with OTP (passwordless)
   */
  async loginWithOTP(data: LoginOTPRequest): Promise<LoginResponse> {
    const response = await apiClient.post<AuthReply>("/auth/login-otp/verify", data);
    return this.storeAuthData(response.data.data);
  }

  /** Whom an invitation is for. */
  async readInvitation(key: string): Promise<InvitedPerson> {
    return (await apiClient.post<{ invitation: InvitedPerson }>("/auth/invitation", { key })).data.data.invitation;
  }

  /** Opens the account of someone who was invited, and signs them in. */
  async acceptInvitation(data: NewAccountRequest): Promise<LoginResponse> {
    return this.storeAuthData((await apiClient.post<AuthReply>("/auth/invitation/accept", data)).data.data);
  }

  /** Fails when there is an administrator already, or the key is wrong. */
  async checkSetup(key: string): Promise<true> {
    await apiClient.post("/auth/set-up/check", { key });
    return true;
  }

  /** Makes this account the first administrator, and signs in with it. */
  async setUp(data: NewAccountRequest & { email: string }): Promise<LoginResponse> {
    return this.storeAuthData((await apiClient.post<AuthReply>("/auth/set-up", data)).data.data);
  }

  /**
   * User logout
   */
  async logout(): Promise<void> {
    try {
      await apiClient.post("/auth/logout");
    } catch (error) {
      // Continue with logout even if API call fails
      console.warn("Logout API call failed:", error);
    } finally {
      this.clearAuthData();
    }
  }

  /**
   * Forgot password
   */
  async forgotPassword(data: ForgotPasswordRequest): Promise<void> {
    await apiClient.post("/auth/forgot-password", data);
  }

  /**
   * Reset password with token
   */
  async resetPassword(data: ResetPasswordRequest): Promise<void> {
    await apiClient.post("/auth/reset-password", data);
  }

  /**
   * Change password (authenticated)
   */
  async changePassword(data: ChangePasswordRequest): Promise<void> {
    // Ends every sign-in from before, so this device gets a new one.
    const response = await apiClient.post<{ accessToken: string; refreshToken: string }>("/auth/change-password", data);
    const { accessToken, refreshToken } = response.data.data;
    saveTokens({ token: accessToken, refreshToken });
  }

  /**
   * Fetch current authenticated user profile
   */
  async getProfile(): Promise<AuthProfileResponse> {
    const response = await apiClient.get<AuthProfileResponse>("/auth/me");
    const profileData = response.data.data;

    if (!profileData || !profileData.user) {
      throw new Error("Invalid profile response");
    }

    saveUser(profileData.user);

    return profileData;
  }

  /**
   * Upload/update the current user's profile photo (all roles)
   */
  async uploadAvatar(file: File): Promise<{ profile_image_url: string }> {
    const formData = new FormData();
    formData.append("avatar", file);

    const response = await apiClient.upload<{ profile_image_url: string }>("/auth/me/avatar", formData);

    return response.data.data!;
  }

  /** Signs whoever runs the app in to the demo data. Their own sign-in waits until they go back. */
  async openDemo(): Promise<void> {
    startDemo(this.sessionOf((await apiClient.post<AuthReply>("/auth/demo")).data.data));
  }

  private sessionOf({ token, accessToken, refreshToken, user }: AuthReply): Session {
    return { token: token ?? accessToken ?? "", refreshToken, user };
  }

  /**
   * Store authentication data
   */
  private storeAuthData(data: AuthReply): LoginResponse {
    const session = this.sessionOf(data);
    startSession(session);
    return session;
  }

  /**
   * Clear authentication data
   */
  clearAuthData(): void {
    endSession();
  }
}

// Export singleton instance
export const authService = new AuthService();
export default authService;
