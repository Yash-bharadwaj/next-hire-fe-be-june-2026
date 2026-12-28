import type { CompanyDetails } from "@/lib/company";
// User roles matching backend
export type UserRole = "candidate" | "recruiter" | "vendor" | "admin" | "client";

// User interface matching backend response
export interface User {
  id: string;
  email: string;
  role: UserRole;
  status: "active" | "inactive" | "suspended";
  email_verified: boolean;
  first_name?: string;
  last_name?: string;
  profile_image_url?: string | null;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
  /** The name of their role in the team. */
  team_role?: string | null;
  /** The country of their company, in which most of its jobs are. */
  company_country?: string | null;
  /** The rules that let this person in, for menus, pages and buttons. */
  may?: string[];
  /** They are looking at the demo data. */
  is_demo?: boolean;
  /** There is demo data, for whoever may open it. */
  has_demo?: boolean;
}

// Authentication request/response types
export interface SignupRequest {
  email: string;
  password: string;
  role: UserRole;
  first_name?: string;
  last_name?: string;
  phone?: string;
  company_name?: string;
  contact_name?: string;
  job_title?: string;
  /** What a new company says about itself. */
  company?: Partial<CompanyDetails>;
}

export interface InvitedPerson {
  email: string;
  first_name: string | null;
  last_name: string | null;
}

/** From a link that holds its own proof. */
export interface NewAccountRequest {
  key: string;
  password: string;
  first_name: string;
  last_name: string;
}

export interface SignupResponse {
  userId: string;
  email: string;
  role: UserRole;
  /** Shows that this browser chose the password. Goes along with the emailed code. */
  signupToken: string;
  /** Whether the code went out. */
  emailSent: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginOTPRequest {
  email: string;
  otp: string;
}

export interface LoginResponse {
  token: string;
  refreshToken: string;
  user: User;
}

export interface AuthProfileResponse {
  user: User;
  profile?: Record<string, unknown> | null;
}

export interface VerifyOTPRequest {
  email: string;
  otp: string;
  signupToken?: string;
}

export interface ResendOTPRequest {
  email: string;
  /** Shows that this is the person's own sign-up, so the server may say whether the email went out. */
  signupToken?: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// Auth context types
export interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface AuthContextType {
  // State
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  signup: (data: SignupRequest) => Promise<SignupResponse>;
  /** Signs in with an account that was just set up from a link. */
  enterWith: (signIn: () => Promise<LoginResponse>) => Promise<void>;
  verifyOTP: (data: VerifyOTPRequest) => Promise<LoginResponse>;
  resendOTP: (data: ResendOTPRequest) => Promise<void>;
  login: (data: LoginRequest) => Promise<LoginResponse>;
  loginWithOTP: (data: LoginOTPRequest) => Promise<LoginResponse>;
  requestLoginOTP: (data: ResendOTPRequest) => Promise<void>;
  logout: () => Promise<void>;
  openDemo: () => Promise<void>;
  /** Back to their own data. */
  leaveDemo: () => void;
  forgotPassword: (data: ForgotPasswordRequest) => Promise<void>;
  resetPassword: (data: ResetPasswordRequest) => Promise<void>;
  changePassword: (data: ChangePasswordRequest) => Promise<void>;

  // Utilities
  clearAuth: () => void;
  setUser: (user: User) => void;
  loadProfile: () => Promise<User>;
}

// Error types
export interface AuthError {
  message: string;
  field?: string;
  code?: string;
}

// OTP verification states
export interface OTPVerificationState {
  email: string;
  isVerifying: boolean;
  canResend: boolean;
  timeLeft: number;
}
