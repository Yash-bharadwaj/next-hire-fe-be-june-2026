import type { ICountry } from "country-state-city";
import { apiClient } from "@/lib/api";

let countryCache: ICountry[] | null = null;

// The list of countries is small, but still only downloaded when a form needs it.
export async function getCountries(): Promise<ICountry[]> {
  if (countryCache) return countryCache;
  const { default: countryApi } = await import("country-state-city/lib/country");
  countryCache = countryApi.getAllCountries();
  return countryCache;
}

/** Short names that are no official code. */
const ALSO_CALLED: Record<string, string> = { usa: "us", uk: "gb", uae: "ae", "united states of america": "us" };

/** A country by its name, its two letters or a short name that people use. */
export async function findCountry(text: string): Promise<ICountry | undefined> {
  const typed = text.trim().toLowerCase();
  const word = ALSO_CALLED[typed] ?? typed;
  return (await getCountries()).find(({ name, isoCode }) => [name.toLowerCase(), isoCode.toLowerCase()].includes(word));
}

export async function getStates(country: string, signal?: AbortSignal): Promise<string[]> {
  const response = await apiClient.get<string[]>("/locations/states", { country }, undefined, signal);
  return response.data.data ?? [];
}

export async function getCities(country: string, state?: string, signal?: AbortSignal): Promise<string[]> {
  const response = await apiClient.get<string[]>("/locations/cities", { country, state }, undefined, signal);
  return response.data.data ?? [];
}

export interface Place {
  country: string;
  state: string | null;
  city: string | null;
}

/** Where a location is that somebody typed, such as "Hyderabad" or "Austin, TX": one place for each country that has it. */
export async function findPlaces(text: string): Promise<Place[]> {
  const response = await apiClient.get<Place[]>("/locations/find", { text });
  return response.data.data ?? [];
}

// Friendly names for the most commonly used currencies. Any currency code
// without an entry here just falls back to displaying the bare ISO code.
const CURRENCY_NAMES: Record<string, string> = {
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
  INR: "Indian Rupee",
  CAD: "Canadian Dollar",
  AUD: "Australian Dollar",
  JPY: "Japanese Yen",
  CNY: "Chinese Yuan",
  SGD: "Singapore Dollar",
  AED: "UAE Dirham",
  CHF: "Swiss Franc",
  HKD: "Hong Kong Dollar",
  NZD: "New Zealand Dollar",
  ZAR: "South African Rand",
  SEK: "Swedish Krona",
  NOK: "Norwegian Krone",
  DKK: "Danish Krone",
  PLN: "Polish Zloty",
  MXN: "Mexican Peso",
  BRL: "Brazilian Real",
  PHP: "Philippine Peso",
  IDR: "Indonesian Rupiah",
  MYR: "Malaysian Ringgit",
  THB: "Thai Baht",
  VND: "Vietnamese Dong",
  KRW: "South Korean Won",
  TRY: "Turkish Lira",
  SAR: "Saudi Riyal",
  QAR: "Qatari Riyal",
  ILS: "Israeli New Shekel",
  EGP: "Egyptian Pound",
  PKR: "Pakistani Rupee",
  BDT: "Bangladeshi Taka",
  LKR: "Sri Lankan Rupee",
  NGN: "Nigerian Naira",
  KES: "Kenyan Shilling",
  RUB: "Russian Ruble",
  UAH: "Ukrainian Hryvnia",
  CZK: "Czech Koruna",
  HUF: "Hungarian Forint",
  RON: "Romanian Leu",
  ARS: "Argentine Peso",
  CLP: "Chilean Peso",
  COP: "Colombian Peso",
  PEN: "Peruvian Sol",
};

export async function getCurrencies(): Promise<{ code: string; name: string }[]> {
  const countries = await getCountries();
  const codes = new Set<string>();
  for (const country of countries) {
    if (country.currency) codes.add(country.currency);
  }
  return Array.from(codes)
    .sort()
    .map((code) => ({ code, name: CURRENCY_NAMES[code] || code }));
}
