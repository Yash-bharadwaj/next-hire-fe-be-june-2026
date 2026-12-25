import { readFile } from "fs/promises";
import path from "path";

type CityRow = [name: string, countryCode: string, stateCode: string, ...rest: unknown[]];
interface CountryRow {
  name: string;
  isoCode: string;
  currency: string;
}
interface StateRow {
  name: string;
  isoCode: string;
  countryCode: string;
}

interface LocationIndex {
  countryCodes: Map<string, string>;
  states: Map<string, StateRow[]>;
  /** City names by country code, then by state code. */
  cities: Map<string, Map<string, string[]>>;
}

const assetsFolder = path.join(path.dirname(require.resolve("country-state-city/package.json")), "lib/assets");
const readAsset = async <T>(file: string): Promise<T> =>
  JSON.parse(await readFile(path.join(assetsFolder, file), "utf8"));

// Only names are kept in memory. The source files hold coordinates and more.
const buildIndex = async (): Promise<LocationIndex> => {
  const [countryRows, stateRows, cityRows] = await Promise.all([
    readAsset<CountryRow[]>("country.json"),
    readAsset<StateRow[]>("state.json"),
    readAsset<CityRow[]>("city.json"),
  ]);

  const countryCodes = new Map(
    // Also by code, for records that hold "US" instead of the name.
    countryRows.flatMap(({ name, isoCode }) => [
      [name, isoCode],
      [isoCode, isoCode],
    ]),
  );

  const states: LocationIndex["states"] = new Map();
  for (const { name, isoCode, countryCode } of stateRows) {
    if (!states.has(countryCode)) states.set(countryCode, []);
    states.get(countryCode)!.push({ name, isoCode, countryCode });
  }

  const cities: LocationIndex["cities"] = new Map();
  for (const [name, countryCode, stateCode] of cityRows) {
    if (!cities.has(countryCode)) cities.set(countryCode, new Map());
    const byState = cities.get(countryCode)!;
    if (!byState.has(stateCode)) byState.set(stateCode, []);
    byState.get(stateCode)!.push(name);
  }

  return { countryCodes, states, cities };
};

let indexPromise: Promise<LocationIndex> | null = null;

// Built the first time someone opens a state or city list, then reused.
const getIndex = () => {
  indexPromise ??= buildIndex().catch((error) => {
    indexPromise = null;
    throw error;
  });
  return indexPromise;
};

/** Short names that are no official code. */
const ALSO_CALLED: Record<string, string> = { usa: "us", uk: "gb", uae: "ae", "united states of america": "us" };

let countriesPromise: Promise<Map<string, CountryRow>> | null = null;

const readCountries = async () =>
  new Map(
    (await readAsset<CountryRow[]>("country.json")).flatMap((row) => [
      [row.name.toLowerCase(), row],
      [row.isoCode.toLowerCase(), row],
    ]),
  );

/** A country by its name or code, however it is written. */
export const findCountry = async (text: string): Promise<CountryRow | undefined> => {
  countriesPromise ??= readCountries().catch((error) => {
    countriesPromise = null;
    throw error;
  });
  const word = text.trim().toLowerCase();
  return (await countriesPromise).get(ALSO_CALLED[word] ?? word);
};

const sortedUnique = (names: string[]) => [...new Set(names)].sort((a, b) => a.localeCompare(b));

export const listStates = async (country: string): Promise<string[]> => {
  const { countryCodes, states } = await getIndex();
  return sortedUnique((states.get(countryCodes.get(country) ?? "") ?? []).map((state) => state.name));
};

/** Cities of a country, or only those of one state when it is recognised. */
export const listCities = async (country: string, state?: string): Promise<string[]> => {
  const { countryCodes, states, cities } = await getIndex();
  const countryCode = countryCodes.get(country) ?? "";
  const byState = cities.get(countryCode);
  if (!byState) return [];
  const stateCode = state && states.get(countryCode)?.find((row) => row.name === state)?.isoCode;
  return sortedUnique(stateCode ? (byState.get(stateCode) ?? []) : [...byState.values()].flat());
};
