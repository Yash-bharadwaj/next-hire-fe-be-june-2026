/** Browsers can still use the old names of these places. */
const RENAMED: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
};

/** "Asia/Kolkata" */
export const myTimeZone = () => {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return RENAMED[timeZone] ?? timeZone;
};

/** Where the person is, so that the server writes days and times as they know them. */
export const hereAndNow = () => ({ time_zone: myTimeZone() });
