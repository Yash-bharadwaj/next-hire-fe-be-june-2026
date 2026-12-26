import { body } from "express-validator";
import { isCurrency } from "../utils/currency";

// Digits with the usual separators, an optional country code and an optional extension:
// "+1 (415) 555-0100", "020 7946 0958", "415-555-0100 ext. 12".
const PHONE = /^\+?\d?[\d\s().-]{6,22}(?:\s*(?:x|ext\.?)\s*\d{1,6})?$/i;

/** People write phone numbers in many ways, so this only refuses what can't be one. */
export const isPhoneNumber = (value: unknown): boolean => {
  if (typeof value !== "string" || !PHONE.test(value.trim())) return false;
  const digits = value.replace(/(?:x|ext).*$/i, "").replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
};

/** For the currency of a salary, such as "INR". */
export const currencyValidation = () =>
  body("salary_currency")
    .customSanitizer((value) => (typeof value === "string" && value.trim().toUpperCase()) || undefined)
    .optional({ values: "falsy" })
    .custom(isCurrency)
    .withMessage("The currency needs three letters, such as INR");

export const phoneValidation = () =>
  body("phone").optional({ values: "falsy" }).custom(isPhoneNumber).withMessage("Valid phone number is required");
