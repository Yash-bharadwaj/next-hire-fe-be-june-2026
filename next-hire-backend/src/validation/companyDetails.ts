import { body } from "express-validator";
import { COMPANY_SIZES } from "../models/Company";
import { isPhoneNumber } from "../validators/phoneValidator";

/** What a company says about itself, when it signs up (`within` "company.") and later in its settings. */
export const companyDetailRules = (within = "") => {
  const text = (name: string, label: string, max: number) =>
    body(`${within}${name}`)
      .optional({ values: "falsy" })
      .isString()
      .trim()
      .isLength({ max })
      .withMessage(`${label} can have up to ${max} characters`);
  return [
    text("industry", "The industry", 60),
    body(`${within}size`)
      .optional({ values: "falsy" })
      .isIn(COMPANY_SIZES)
      .withMessage("Choose the company size from the list"),
    text("website", "The website", 255).isURL().withMessage("Enter the website, such as https://acme.com"),
    text("phone", "The phone number", 40).custom(isPhoneNumber).withMessage("Enter a phone number of the company"),
    text("country", "The country", 100),
    text("state", "The state", 100),
    text("city", "The city", 100),
    text("address", "The address", 255),
    text("postal_code", "The postal code", 20),
    text("tax_id", "The tax ID", 40),
  ];
};

export const companyNameRule = (field = "name") =>
  body(field)
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Enter the name of the company")
    .isLength({ max: 120 })
    .withMessage("The name can have up to 120 characters");
