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

/** Short names that everybody knows. Most of them are no official code. */
const ALSO_CALLED: Record<string, string> = {
  us: "us",
  usa: "us",
  uk: "gb",
  uae: "ae",
  "united states of america": "us",
};

let countriesPromise: Promise<Map<string, CountryRow>> | null = null;

const readCountries = async () =>
  new Map(
    (await readAsset<CountryRow[]>("country.json")).flatMap((row) => [
      [row.name.toLowerCase(), row],
      [row.isoCode.toLowerCase(), row],
    ]),
  );

const getCountries = () => {
  countriesPromise ??= readCountries().catch((error) => {
    countriesPromise = null;
    throw error;
  });
  return countriesPromise;
};

/** A country by its name or code, however it is written. */
export const findCountry = async (text: string): Promise<CountryRow | undefined> => {
  const word = text.trim().toLowerCase();
  return (await getCountries()).get(ALSO_CALLED[word] ?? word);
};

/** Cities that many people call by another name than the list has. */
const CITIES_ALSO_CALLED: Record<string, string> = {
  bangalore: "bengaluru",
  bombay: "mumbai",
  gurugram: "gurgaon",
  kochi: "cochin",
  mangalore: "mangaluru",
  mysore: "mysuru",
  trivandrum: "thiruvananthapuram",
  vizag: "visakhapatnam",
};

/** A country, or a state or city in it. */
interface Spot {
  countryCode: string;
  state?: StateRow;
  city?: string;
  /** Only two or three letters say so, and they mean something else in other countries. */
  isCode?: boolean;
}

const spotsNamed = async (name: string): Promise<Spot[]> => {
  const { states, cities } = await getIndex();
  const word = name.toLowerCase();
  const city = CITIES_ALSO_CALLED[word] ?? word;
  const country = await findCountry(name);
  if (country && ALSO_CALLED[word]) return [{ countryCode: country.isoCode }];
  const isCode = country?.isoCode.toLowerCase() === word;
  const spots: Spot[] = country ? [{ countryCode: country.isoCode, isCode }] : [];
  for (const [countryCode, rows] of states) {
    for (const state of rows) {
      if (state.name.toLowerCase() === word) spots.push({ countryCode, state });
      else if (state.isoCode.toLowerCase() === word) spots.push({ countryCode, state, isCode: true });
    }
  }
  for (const [countryCode, byState] of cities) {
    for (const [stateCode, names] of byState) {
      // The length first, because there are 150,000 of them.
      const found = names.find((one) => one.length === city.length && one.toLowerCase() === city);
      if (!found) continue;
      const state = states.get(countryCode)?.find(({ isoCode }) => isoCode === stateCode);
      spots.push({ countryCode, state, city: found });
    }
  }
  return spots;
};

const isIn = (spot: Spot, wider: Spot) =>
  spot.countryCode === wider.countryCode &&
  (!wider.state || wider.state === spot.state) &&
  (!wider.city || wider.city === spot.city);

/** What all of them have in common. */
const sameIn = <T>(values: (T | undefined)[]): T | null => {
  const known = [...new Set(values.filter((value) => value !== undefined))];
  return known.length === 1 ? known[0]! : null;
};

export interface Place {
  country: string;
  state: string | null;
  city: string | null;
}

const MOST_PLACES = 5;

/**
 * Where a location is that somebody typed, such as "Hyderabad", "Austin, TX" or
 * "Baner, Pune, India": one place for each country that has it. The country with
 * the most cities comes first, because more people mean that one.
 */
export const findPlaces = async (text: string): Promise<Place[]> => {
  const parts = text.split(/[,;/()]| - /).flatMap((part) => part.trim() || []);
  let found: Spot[] = [];
  // From the widest to the narrowest. A part that nobody knows, such as a street, changes nothing.
  for (const part of parts.reverse()) {
    const spots = await spotsNamed(part);
    const within = spots.flatMap((spot) =>
      found.some((wider) => isIn(spot, wider)) ? { ...spot, isCode: false } : [],
    );
    if (within.length > 0) found = within;
    else if (found.every(({ isCode }) => isCode)) found = [...found, ...spots];
  }

  const { cities } = await getIndex();
  const sizeOf = (countryCode: string) => [...(cities.get(countryCode)?.values() ?? [])].flat().length;
  const countries = await getCountries();
  const sure = found.filter(({ isCode }) => !isCode);
  return [...new Set(sure.map(({ countryCode }) => countryCode))]
    .sort((a, b) => sizeOf(b) - sizeOf(a))
    .slice(0, MOST_PLACES)
    .map((code) => {
      const here = sure.filter(({ countryCode }) => countryCode === code);
      return {
        country: countries.get(code.toLowerCase())!.name,
        state: sameIn(here.map(({ state }) => state))?.name ?? null,
        city: sameIn(here.map(({ city }) => city)),
      };
    });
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
