import { Request, Response } from "express";
import { rulesFor } from "../access/permissions";
import { createHmac } from "crypto";
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { User, Candidate, Department, Recruiter, TeamRole, Vendor, sequelize } from "../models";
import { viewerOf } from "../access/viewer";
import { currentDatabase, hasDemo, inDatabase } from "../config/database";
import { copyAccount } from "../services/accounts/copyAccount";
import { generateTokens, getJwtSecret, verifyToken } from "../utils/jwt";
import { generateOTP, generateOTPExpiry, isOTPExpired, generateSecureToken } from "../utils/otp";
import { sendOTPEmail, sendPasswordResetEmail } from "../services/accountEmails";
import { createError, asyncHandler } from "../middleware/errorHandler";
import { createFieldError } from "../utils/appError";
import { canSendEmail } from "../utils/email";
import { takesEmails } from "../utils/mailDomain";
import { deleteStoredDocument } from "../services/storageService";
import { assertMaySetUp, setUpAdministrator } from "../services/team/firstAdministrator";
import { readDetails } from "../services/companyProfile";
import { acceptInvitation, readInvitation } from "../services/team/invitations";
import { runInBackground } from "../utils/background";
import { AuthRequest, findSignedIn } from "../middleware/auth";

/** The candidate, recruiter or vendor profile that belongs to this person's role. */
const profileOf = (user: User) => {
  if (user.role === "candidate") return user.candidateProfile;
  if (user.role === "recruiter") return user.recruiterProfile;
  if (user.role === "vendor") return user.vendorProfile;
  return null;
};

/** A vendor is a company: greet its contact person, or the company when there is none. */
const nameOf = (profile: ReturnType<typeof profileOf>) => {
  if (profile && "contact_person_name" in profile) {
    const [first, ...rest] = (profile.contact_person_name ?? "").trim().split(/\s+/);
    return first
      ? { first_name: first, last_name: rest.join(" ") || null }
      : { first_name: profile.company_name, last_name: null };
  }
  return {
    first_name: (profile && "first_name" in profile && profile.first_name) || null,
    last_name: (profile && "last_name" in profile && profile.last_name) || null,
  };
};

const PROFILES = [
  { model: Candidate, as: "candidateProfile" },
  {
    model: Recruiter,
    as: "recruiterProfile",
    attributes: { exclude: ["invite_hash", "invite_expires_at"] },
    include: [
      { model: TeamRole, as: "teamRole" },
      { model: Department, as: "department", attributes: ["id", "name"] },
    ],
  },
  { model: Vendor, as: "vendorProfile" },
];

const isInDemo = () => currentDatabase() === "demo";

/** What the app knows about the person who is signed in. Load the user with PROFILES. */
const signedInUser = async (user: User) => {
  // The first time, this also gives them a company and a role in it.
  const viewer = await viewerOf(user);
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    status: user.status,
    email_verified: user.email_verified,
    ...nameOf(profileOf(user)),
    profile_image_url: user.profile_image_url || null,
    created_at: user.created_at,
    updated_at: user.updated_at,
    last_login_at: user.last_login_at,
    /** Their role in the team, for people who are in it. */
    team_role: user.recruiterProfile?.teamRole?.name ?? null,
    /** Where their company is, and so most likely its jobs. */
    company_country: viewer.company?.country ?? null,
    /** Whether they are looking at the demo data, and whether this server has any. */
    is_demo: isInDemo(),
    has_demo: hasDemo,
    may: rulesFor(viewer),
  };
};

const signIn = (user: User) =>
  generateTokens({
    userId: user.id,
    email: user.email!,
    role: user.role,
    session: user.session_version,
    database: currentDatabase(),
  });

const hashPassword = (password: string) => bcrypt.hash(password, 12);

/** One answer whether or not the address has an account, so nobody can find out who has one. */
const CODE_SENT = { success: true, message: "If this email has an account, a code is on its way" };
const WRONG_CODE = "This code is wrong or has expired";

const setNewCode = async (user: User) => {
  const otp = generateOTP();
  await user.update({ otp, otp_expires_at: generateOTPExpiry() });
  return otp;
};

/** Gives the account a new code and emails it. Not waited for: the time it takes would show there is an account. */
const sendNewCode = async (user: User) => {
  const otp = await setNewCode(user);
  runInBackground("sign-in code email", () => sendOTPEmail(user.email!, otp));
};

const hasValidCode = (user: User | null, otp: string): user is User =>
  !!user?.otp && user.otp === otp && !!user.otp_expires_at && !isOTPExpired(user.otp_expires_at);

/**
 * Given to whoever chose this account's password, and asked for with the
 * emailed code. The code alone proves who owns the address, not who chose the
 * password: anyone can sign up with someone else's address.
 */
const signupToken = (user: User) =>
  createHmac("sha256", getJwtSecret()).update(`signup:${user.id}:${user.password}`).digest("hex");

/**
 * A profile someone else added for this person, such as a vendor. It must
 * survive their sign-up: nobody has proven yet that the address is theirs.
 */
const isAddedByOthers = (user: User | null) =>
  !!user?.candidateProfile?.created_by && user.candidateProfile.created_by !== user.id;

/** Whether an administrator asked this person to join and they haven't yet. */
const isInvited = async (user_id: string) =>
  (await Recruiter.count({ where: { user_id, invite_hash: { [Op.ne]: null } } })) > 0;

const NOT_AN_ADDRESS = "Enter a valid email address. This one can't receive emails";
const NOT_REACHED = "We couldn't send a code to this address. Check it, or use another one";

// Sign up with OTP verification
export const signup = asyncHandler(async (req: Request, res: Response) => {
  const { email, password, role, first_name, last_name, phone, company_name, contact_name, job_title, company } =
    req.body;

  // Validate input
  if (!email || !password || !role) {
    throw createError("Email, password, and role are required", 400);
  }

  if (!["candidate", "recruiter", "vendor"].includes(role)) {
    throw createError("Invalid role", 400);
  }

  // Check if user already exists
  const existingUser = await User.findOne({ where: { email: email.toLowerCase() }, include: PROFILES });
  const addedByOthers = isAddedByOthers(existingUser);
  // Signing up again would throw away the role and manager they were given.
  if (existingUser && (await isInvited(existingUser.id))) {
    throw createError("You've been invited with this address. Open the link in your invitation to join", 409);
  }
  if (existingUser?.email_verified || (addedByOthers && role !== "candidate")) {
    throw createFieldError("email", "User already exists with this email", 409);
  }
  // Said on the form, because the code would never arrive.
  if (!(await takesEmails(email))) throw createFieldError("email", NOT_AN_ADDRESS);

  const hashedPassword = await hashPassword(password);

  // Generate OTP
  const otp = generateOTP();
  const otpExpiry = generateOTPExpiry();

  const user = await sequelize.transaction(async (transaction) => {
    // The profile someone added becomes this person's own once they confirm the email.
    if (existingUser && addedByOthers) {
      return existingUser.update({ password: hashedPassword, otp, otp_expires_at: otpExpiry }, { transaction });
    }

    // An earlier sign-up that was never verified. Removing it (and with it, its
    // profile) lets the person sign up again.
    await existingUser?.destroy({ transaction });

    const created = await User.create(
      {
        email: email.toLowerCase(),
        password: hashedPassword,
        role,
        otp,
        otp_expires_at: otpExpiry,
        status: "inactive", // Will be activated after OTP verification
      },
      { transaction },
    );

    const profile = { user_id: created.id };
    if (role === "candidate") {
      await Candidate.create({ ...profile, created_by: created.id, first_name, last_name, phone }, { transaction });
    } else if (role === "recruiter") {
      // Their company itself is made when they first come in, once the address is known to be theirs.
      await Recruiter.create(
        {
          ...profile,
          first_name,
          last_name,
          phone: phone || undefined,
          job_title: job_title || undefined,
          company_name: company_name || undefined,
          company_details: company ? readDetails(company) : null,
        },
        { transaction },
      );
    } else if (role === "vendor") {
      await Vendor.create(
        {
          ...profile,
          company_name,
          contact_person_name: contact_name || [first_name, last_name].filter(Boolean).join(" ") || undefined,
        },
        { transaction },
      );
    }
    return created;
  });

  const problem = await sendOTPEmail(email, otp);
  if (problem && canSendEmail()) {
    // Nobody gets further without the code, so they stay on the form and can use another address.
    if (!addedByOthers) await user.destroy();
    if (problem === "unverified") throw createFieldError("email", NOT_REACHED);
    throw createError("We couldn't send the code. Please try again in a few minutes", 502);
  }

  res.status(201).json({
    success: true,
    message: "Account created",
    data: {
      userId: user.id,
      email: user.email,
      role: user.role,
      signupToken: signupToken(user),
      // Without a mail server, such as on a developer's computer, the code is only in the database.
      emailSent: !problem,
    },
  });
});

// Verify OTP and activate account
export const verifyOTP = asyncHandler(async (req: Request, res: Response) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    throw createError("Email and OTP are required", 400);
  }

  const user = await User.findOne({ where: { email: email.toLowerCase() }, include: PROFILES });
  if (!hasValidCode(user, otp) || user.status === "suspended") throw createError(WRONG_CODE, 400);
  if (!user.email_verified && req.body.signupToken !== signupToken(user)) {
    throw createError("This sign-up was replaced by a newer one. Please sign up again", 409);
  }

  // Activate user and clear OTP
  await user.update({
    status: "active",
    email_verified: true,
    email_verified_at: new Date(),
    last_login_at: new Date(),
    otp: null,
    otp_expires_at: null,
  });

  // Generate tokens
  const tokens = signIn(user);

  res.json({
    success: true,
    message: "Email verified successfully",
    data: {
      user: await signedInUser(user),
      ...tokens,
    },
  });
});

/** Signs someone in who has just set up their account with a link instead of a code. */
const enterAs = async (res: Response, userId: string, message: string) => {
  const user = await User.findByPk(userId, { include: PROFILES, rejectOnEmpty: true });
  res.json({ success: true, message, data: { user: await signedInUser(user), ...signIn(user) } });
};

export const getInvitation = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: { invitation: await readInvitation(req.body.key) } });
});

export const joinTeam = asyncHandler(async (req: Request, res: Response) => {
  const { key, password, first_name, last_name } = req.body;
  const details = { password: await hashPassword(password), first_name, last_name: last_name || null };
  await enterAs(res, await acceptInvitation(key, details), "Welcome to the team");
});

export const checkSetup = asyncHandler(async (req: Request, res: Response) => {
  await assertMaySetUp(req.body.key);
  res.json({ success: true });
});

export const setUp = asyncHandler(async (req: Request, res: Response) => {
  const { key, email, password, first_name, last_name } = req.body;
  const userId = await setUpAdministrator({
    key,
    email,
    first_name,
    last_name: last_name || null,
    password: await hashPassword(password),
    opens: (user) => bcrypt.compare(password, user.password),
  });
  await enterAs(res, userId, "You are the administrator now");
});

/** Signs whoever runs the app in to the demo data. Their account there is made the first time. */
export const openDemo = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!hasDemo || isInDemo()) throw createError("There is no other data to open", 409);
  const { userId, email } = req.user!;
  const findThere = () => inDatabase("demo", () => User.findOne({ where: { email } }));
  if (!(await findThere())) await copyAccount(userId, "demo");
  const { id, status, email_verified } = (await findThere())!;
  if (status !== "active" || !email_verified) throw createError("Your account in the demo data is closed", 409);
  await inDatabase("demo", () => enterAs(res, id, "This is the demo data"));
});

// Resend OTP
export const resendOTP = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findOne({ where: { email: req.body.email.toLowerCase() } });
  if (!user || user.email_verified) return res.json(CODE_SENT);

  // Whoever is finishing their own sign-up may know whether the email went out. Anyone else gets the usual answer.
  if (req.body.signupToken !== signupToken(user)) await sendNewCode(user);
  else if (await sendOTPEmail(user.email!, await setNewCode(user))) {
    throw createError("We couldn't send the email. Please try again in a few minutes", 502);
  }
  res.json(CODE_SENT);
});

// Request login OTP for existing verified user
export const requestLoginOTP = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findOne({ where: { email: req.body.email.toLowerCase() } });
  if (user?.email_verified && user.status === "active") await sendNewCode(user);
  res.json(CODE_SENT);
});

// Login using OTP (no password)
export const loginWithOTP = asyncHandler(async (req: Request, res: Response) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    throw createError("Email and OTP are required", 400);
  }

  const user = await User.findOne({ where: { email: email.toLowerCase() }, include: PROFILES });
  if (!hasValidCode(user, otp) || !user.email_verified || user.status !== "active") throw createError(WRONG_CODE, 400);

  // Clear OTP after successful login
  await user.update({
    otp: null,
    otp_expires_at: null,
    last_login_at: new Date(),
  });

  const tokens = signIn(user);

  res.json({
    success: true,
    message: "Login successful",
    data: {
      user: await signedInUser(user),
      ...tokens,
    },
  });
});

// Login
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw createError("Email and password are required", 400);
  }

  // Find user
  const user = await User.findOne({
    where: { email: email.toLowerCase() },
    include: PROFILES,
  });

  if (!user) {
    throw createError("Invalid credentials", 401);
  }

  // Check password
  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw createError("Invalid credentials", 401);
  }

  // Check if email is verified
  if (!user.email_verified) {
    // The right password was given, so this person may finish the sign-up.
    return res.status(401).json({
      success: false,
      message: "Please verify your email before logging in",
      data: { signupToken: signupToken(user) },
    });
  }

  // Check if user is active
  if (user.status !== "active") {
    throw createError("Account is not active", 401);
  }

  // Update last login
  const currentLoginTime = new Date();
  await user.update({ last_login_at: currentLoginTime });
  user.last_login_at = currentLoginTime;

  // Generate tokens
  const tokens = signIn(user);

  res.json({
    success: true,
    message: "Login successful",
    data: {
      user: await signedInUser(user),
      ...tokens,
    },
  });
});

// Refresh token
export const refreshToken = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    throw createError("Refresh token is required", 400);
  }

  const user = await findSignedIn(verifyToken(refreshToken, true));
  if (!user) {
    throw createError("Invalid refresh token", 401);
  }

  // Generate new tokens
  const tokens = signIn(user);

  res.json({
    success: true,
    message: "Token refreshed successfully",
    data: tokens,
  });
});

// Forgot password
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    throw createError("Email is required", 400);
  }

  const user = await User.findOne({ where: { email: email.toLowerCase() } });
  if (!user) {
    // Don't reveal if user exists or not
    res.json({
      success: true,
      message: "If the email exists, a password reset link will be sent",
    });
    return;
  }

  // Generate reset token
  const resetToken = generateSecureToken();
  const resetExpiry = new Date();
  resetExpiry.setHours(resetExpiry.getHours() + 1); // 1 hour expiry

  await user.update({
    reset_token: resetToken,
    reset_token_expires_at: resetExpiry,
  });

  // Not waited for or reported: either would show whether the account exists.
  runInBackground("password reset email", () => sendPasswordResetEmail(email, resetToken));

  res.json({
    success: true,
    message: "If the email exists, a password reset link will be sent",
  });
});

// Reset password
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    throw createError("Token and new password are required", 400);
  }

  const user = await User.findOne({
    where: {
      reset_token: token,
      reset_token_expires_at: {
        [Op.gt]: new Date(),
      },
    },
  });

  if (!user) {
    throw createError("Invalid or expired reset token", 400);
  }

  // Update password and clear reset token
  await user.update({
    password: await hashPassword(newPassword),
    session_version: user.session_version + 1,
    reset_token: null,
    reset_token_expires_at: null,
  });

  res.json({
    success: true,
    message: "Password reset successfully",
  });
});

// Change password (for authenticated users)
export const changePassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;
  const userId = req.user?.userId;

  if (!currentPassword || !newPassword) {
    throw createError("Current password and new password are required", 400);
  }

  const user = await User.findByPk(userId);
  if (!user) {
    throw createError("User not found", 404);
  }

  // Verify current password
  const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
  if (!isCurrentPasswordValid) {
    throw createError("Current password is incorrect", 400);
  }

  await user.update({
    password: await hashPassword(newPassword),
    session_version: user.session_version + 1,
  });

  // Every other device is signed out. This one goes on with a new sign-in.
  res.json({
    success: true,
    message: "Password changed successfully",
    data: signIn(user),
  });
});

// Logout (optional - mainly for clearing client-side tokens)
export const logout = asyncHandler(async (req: Request, res: Response) => {
  res.json({
    success: true,
    message: "Logged out successfully",
  });
});

// Get current authenticated user profile
export const getCurrentUserProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  if (!userId) {
    throw createError("Authentication required", 401);
  }

  const user = await User.findByPk(userId, {
    include: PROFILES,
  });

  if (!user) {
    throw createError("User not found", 404);
  }

  const profile = profileOf(user);

  const profileData = profile ? profile.toJSON() : null;

  res.json({
    success: true,
    message: "Profile fetched successfully",
    data: {
      user: await signedInUser(user),
      profile: profileData,
    },
  });
});

// Upload/update the current user's profile photo (all roles)
export const uploadAvatar = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user?.userId;

  if (!req.file) {
    throw createError("Avatar image file is required", 400);
  }

  const user = await User.findByPk(userId);
  if (!user) {
    throw createError("User not found", 404);
  }

  const profile_image_url = `/uploads/avatars/${req.file.filename}`;
  const replaced = user.profile_image_url;
  await user.update({ profile_image_url });
  if (replaced) await deleteStoredDocument(replaced);

  res.json({
    success: true,
    message: "Profile photo updated successfully",
    data: { profile_image_url },
  });
});
