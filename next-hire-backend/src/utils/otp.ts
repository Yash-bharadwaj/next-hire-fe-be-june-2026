import crypto from "crypto";

export const generateOTP = (length: number = 6): string => {
  // For local testing without email. Ignored in production, where it would
  // let anyone into any account.
  if (process.env.FIXED_TEST_OTP && process.env.NODE_ENV !== "production") {
    return process.env.FIXED_TEST_OTP;
  }

  return Array.from({ length }, () => crypto.randomInt(10)).join("");
};

export const generateOTPExpiry = (minutes: number = 10): Date => {
  const expiry = new Date();
  expiry.setMinutes(expiry.getMinutes() + minutes);
  return expiry;
};

export const isOTPExpired = (expiry: Date): boolean => {
  return new Date() > expiry;
};

export const generateSecureToken = (): string => {
  return crypto.randomBytes(32).toString("hex");
};
