import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";
import metadata from "libphonenumber-js/min/metadata";

/** A phone number the way someone enters it: the country, and the rest of the number. */
export interface PhoneEntry {
  /** Two letters, such as "IN". Empty until it is chosen, and for older numbers saved without a code. */
  country: string;
  number: string;
}

const parse = (text: string, country?: string) =>
  parsePhoneNumberFromString(text, {
    defaultCountry: country && isSupportedCountry(country) ? country : undefined,
    // Only a text that is a number as a whole, not a sentence with one in it.
    extract: false,
  });

const codeOf = (country: string) => `+${getCountryCallingCode(country as CountryCode)}`;

let countryOptions: { value: string; label: string; shortLabel: string }[] | undefined;

/** Every country that has a code, by name: "India (+91)". */
export const getPhoneCountries = () => {
  const names = new Intl.DisplayNames("en", { type: "region" });
  countryOptions ??= getCountries()
    .map((country) => ({
      value: country as string,
      label: `${names.of(country) ?? country} (${codeOf(country)})`,
      shortLabel: `${country} ${codeOf(country)}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return countryOptions;
};

/** A saved number, taken apart for the form. One without a country code stays as it was written. */
export const toPhoneEntry = (phone: string): PhoneEntry => {
  const parsed = phone.trim().startsWith("+") ? parse(phone) : undefined;
  // Some countries share a code. When the number doesn't tell which one it is, the main one will do:
  // the United States for +1.
  const country = parsed && (parsed.country ?? metadata.country_calling_codes[parsed.countryCallingCode]?.[0]);
  if (!country) return { country: "", number: phone };
  return { country, number: parsed.formatInternational().slice(codeOf(country).length).trim() };
};

/**
 * The number to save, such as "+91 98765 43210". It leaves out the zero that is only dialled
 * inside a country, as in "07911 123456" in Britain.
 */
export const toPhone = ({ country, number }: PhoneEntry): string => {
  const text = number.trim();
  if (!text || !country || text.startsWith("+")) return text;
  return parse(text, country)?.formatInternational() ?? `${codeOf(country)} ${text}`;
};

/** What to tell someone about a number they entered, or nothing when it is fine. */
export const findPhoneProblem = (phone: string): string | undefined => {
  if (!/\d/.test(phone)) return "Enter a valid phone number";
  if (!phone.startsWith("+")) return "Choose the country code of the phone number";
  return parse(phone)?.isPossible() ? undefined : "Enter a valid phone number for the country you chose";
};
