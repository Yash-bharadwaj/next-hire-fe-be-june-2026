const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

/** Whether these three letters are a currency, such as "INR". */
export const isCurrency = (value: unknown): boolean => typeof value === "string" && CURRENCIES.has(value);
