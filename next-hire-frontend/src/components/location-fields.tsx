import type { ICountry } from "country-state-city";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Combobox, ComboboxOption } from "@/components/ui/combobox";
import { getCountries, getStates, getCities, getCurrencies } from "@/lib/location-data";

interface CountrySelectProps {
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

// Searchable dropdown over the full ISO list of countries. Values/labels are
// both the country name (e.g. "United States") so they read naturally
// wherever city/state/country are stored or displayed as plain strings.
export function CountrySelect({ value, onChange, disabled, className }: CountrySelectProps) {
  const [countries, setCountries] = React.useState<ICountry[]>([]);
  const loading = countries.length === 0;

  React.useEffect(() => {
    let active = true;
    getCountries().then((loaded) => active && setCountries(loaded));
    return () => {
      active = false;
    };
  }, []);
  const options = React.useMemo<ComboboxOption[]>(
    () => countries.map(({ name }) => ({ value: name, label: name })),
    [countries],
  );
  // Imported records can hold a code such as "US" instead of the name.
  const chosen = countries.find((country) => country.isoCode === value)?.name ?? value;

  return (
    <Combobox
      options={options}
      value={chosen}
      onChange={onChange}
      placeholder="Select country"
      searchPlaceholder="Search country..."
      emptyText="No country found."
      disabled={disabled}
      loading={loading}
      className={className}
    />
  );
}

interface StateSelectProps {
  country?: string;
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

// States and cities come from the server for the chosen country (and state).
const useLocationOptions = (kind: "states" | "cities", country?: string, state?: string) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["locations", kind, country, state],
    queryFn: ({ signal }) => (kind === "states" ? getStates(country!, signal) : getCities(country!, state, signal)),
    enabled: !!country,
    staleTime: Infinity,
  });
  const options = React.useMemo<ComboboxOption[]>(
    () => (data ?? []).map((name) => ({ value: name, label: name })),
    [data],
  );
  return { options, loading: isLoading, failed: isError };
};

// States/provinces for the selected country. Disabled until a country is
// chosen, and falls back gracefully for countries with no state-level data.
export function StateSelect({ country, value, onChange, disabled, className }: StateSelectProps) {
  const { options, loading, failed } = useLocationOptions("states", country);
  const noStates = !loading && !failed && !!country && options.length === 0;

  return (
    <Combobox
      options={options}
      value={value}
      onChange={onChange}
      placeholder={!country ? "Select country first" : noStates ? "Not applicable" : "Select state"}
      searchPlaceholder="Search state..."
      emptyText={failed ? "Couldn't load states. Try again later." : "No state found."}
      disabled={disabled || !country || noStates}
      loading={loading}
      className={className}
    />
  );
}

interface CitySelectProps {
  country?: string;
  state?: string;
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

// Cities for the selected country, narrowed further by state when one is
// chosen. Requires a country to be selected first.
export function CitySelect({ country, state, value, onChange, disabled, className }: CitySelectProps) {
  const { options, loading, failed } = useLocationOptions("cities", country, state);

  return (
    <Combobox
      options={options}
      value={value}
      onChange={onChange}
      placeholder={!country ? "Select country first" : "Select city"}
      searchPlaceholder="Search city..."
      emptyText={failed ? "Couldn't load cities. Try again later." : "No city found."}
      disabled={disabled || !country}
      loading={loading}
      className={className}
    />
  );
}

interface CurrencySelectProps {
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

// Searchable dropdown over ISO currency codes used by countries worldwide.
export function CurrencySelect({ value, onChange, disabled, className }: CurrencySelectProps) {
  const [options, setOptions] = React.useState<ComboboxOption[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    getCurrencies().then((currencies) => {
      if (!active) return;
      setOptions(
        currencies.map((c) => ({
          value: c.code,
          label: c.name === c.code ? c.code : `${c.code} - ${c.name}`,
        })),
      );
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Combobox
      options={options}
      value={value}
      onChange={onChange}
      placeholder="Select currency"
      searchPlaceholder="Search currency..."
      emptyText="No currency found."
      disabled={disabled}
      loading={loading}
      className={className}
    />
  );
}
