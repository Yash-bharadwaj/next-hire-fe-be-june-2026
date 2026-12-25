/** Where the person is, so that the server writes days and times as they know them. */
export const hereAndNow = () => ({ time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
