import { accessRouter } from "../access/accessRouter";
import { body } from "express-validator";
import {
  signup,
  verifyOTP,
  resendOTP,
  login,
  requestLoginOTP,
  loginWithOTP,
  refreshToken,
  forgotPassword,
  resetPassword,
  changePassword,
  logout,
  getCurrentUserProfile,
  uploadAvatar,
  getInvitation,
  joinTeam,
  checkSetup,
  setUp,
  openDemo,
} from "../controllers/authController";
import { validate } from "../middleware/validation";
import { avatarUpload } from "../middleware/upload";
import { codeLimiter, emailSendLimiter, loginLimiter, passwordLimiter } from "../middleware/rateLimits";
import { companyDetailRules } from "../validation/companyDetails";
import { accountEmailValidation } from "../validators/emailValidator";

const router = accessRouter();

// Validation rules
const signupValidation = [
  accountEmailValidation(),
  body("password").isLength({ min: 8 }).withMessage("Password must be at least 8 characters"),
  body("role").isIn(["candidate", "recruiter", "vendor"]).withMessage("Valid role is required"),
  body("first_name").optional().isString().trim().withMessage("First name must be a string"),
  body("last_name").optional().isString().trim().withMessage("Last name must be a string"),
  body("phone").optional().isString().trim().withMessage("Phone must be a string"),
  body("company_name")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 120 })
    .withMessage("Company name can have up to 120 characters"),
  body("job_title")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 100 })
    .withMessage("Job title can have up to 100 characters"),
  ...companyDetailRules("company."),
  body("contact_name").optional().isString().trim().withMessage("Contact name must be a string"),
];

const verifyOTPValidation = [
  accountEmailValidation(),
  body("otp").isLength({ min: 6, max: 6 }).withMessage("OTP must be 6 digits"),
];

const resendOTPValidation = [accountEmailValidation()];

const loginValidation = [accountEmailValidation(), body("password").notEmpty().withMessage("Password is required")];

const refreshTokenValidation = [body("refreshToken").notEmpty().withMessage("Refresh token is required")];

const forgotPasswordValidation = [accountEmailValidation()];

const resetPasswordValidation = [
  body("token").notEmpty().withMessage("Reset token is required"),
  body("newPassword").isLength({ min: 8 }).withMessage("Password must be at least 8 characters"),
];

const changePasswordValidation = [
  body("currentPassword").notEmpty().withMessage("Current password is required"),
  body("newPassword").isLength({ min: 8 }).withMessage("New password must be at least 8 characters"),
];

const keyValidation = body("key").isString().isLength({ min: 20, max: 100 }).withMessage("This link isn't complete");
const joinValidation = [
  keyValidation,
  body("password").isLength({ min: 8 }).withMessage("Password must be at least 8 characters"),
  body("first_name").isString().trim().isLength({ min: 1, max: 60 }).withMessage("First name is required"),
  // Many people have one name only.
  body("last_name")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 60 })
    .withMessage("Last name can have up to 60 characters"),
];
const setUpValidation = [...joinValidation, accountEmailValidation()];

// Routes
router.post("/signup", "account.enter", signupValidation, validate, signup);
router.post("/verify-otp", "account.enter", codeLimiter, verifyOTPValidation, validate, verifyOTP);
router.post("/resend-otp", "account.enter", emailSendLimiter, resendOTPValidation, validate, resendOTP);
router.post("/login", "account.enter", loginLimiter, loginValidation, validate, login);
router.post("/login-otp/request", "account.enter", emailSendLimiter, resendOTPValidation, validate, requestLoginOTP);
router.post("/login-otp/verify", "account.enter", codeLimiter, verifyOTPValidation, validate, loginWithOTP);
router.post("/invitation", "account.join", loginLimiter, keyValidation, validate, getInvitation);
router.post("/invitation/accept", "account.join", loginLimiter, joinValidation, validate, joinTeam);
router.post("/set-up/check", "account.setUp", loginLimiter, keyValidation, validate, checkSetup);
router.post("/set-up", "account.setUp", loginLimiter, setUpValidation, validate, setUp);
router.post("/refresh-token", "account.stay", refreshTokenValidation, validate, refreshToken);
router.post("/forgot-password", "account.enter", emailSendLimiter, forgotPasswordValidation, validate, forgotPassword);
router.post("/reset-password", "account.resetPassword", loginLimiter, resetPasswordValidation, validate, resetPassword);
router.post("/change-password", "account.own", passwordLimiter, changePasswordValidation, validate, changePassword);
router.post("/logout", "account.own", logout);
router.post("/demo", "demo.open", openDemo);
router.get("/me", "account.own", getCurrentUserProfile);
router.post("/me/avatar", "account.own", avatarUpload.single("avatar"), uploadAvatar);

export default router;
