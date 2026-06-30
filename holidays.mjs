// Public holiday lookup via the free Nager.Date API (https://date.nager.at), no key required.
// Results are cached in memory; active country sets are kept warm so the background
// scheduler can check per-schedule holiday rules synchronously.

const HOLIDAY_API = "https://date.nager.at/api/v3";
const TTL_MS = 12 * 60 * 60 * 1000;

const countriesCache = { at: 0, data: null };
const holidayYearCache = new Map(); // `${country}:${year}` -> { at, items: [{ date, name, label }] }

let activeHolidayKeys = new Set();
let activeHolidayNames = {};
let activeHolidayCountry = "";
const activeHolidayDataByCountry = new Map(); // country -> { keys: Set<string>, names: Record<string, string> }

export function normalizeCountryCode(value) {
  const code = String(value || "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : "";
}

// Nager.Date v3 supported countries. Used as a fallback so the country picker still works
// even when the live AvailableCountries endpoint is slow or unreachable.
const FALLBACK_COUNTRY_CODES = [
  "AD", "AL", "AM", "AR", "AT", "AU", "AX", "BA", "BB", "BE", "BG", "BJ", "BO", "BR", "BS", "BW",
  "BY", "BZ", "CA", "CH", "CL", "CN", "CO", "CR", "CU", "CY", "CZ", "DE", "DK", "DO", "EC", "EE",
  "EG", "ES", "FI", "FO", "FR", "GA", "GB", "GD", "GE", "GG", "GI", "GL", "GM", "GR", "GT", "GY",
  "HK", "HN", "HR", "HT", "HU", "ID", "IE", "IM", "IS", "IT", "JE", "JM", "JP", "KR", "KZ", "LI",
  "LS", "LT", "LU", "LV", "MA", "MC", "MD", "ME", "MG", "MK", "MN", "MS", "MT", "MX", "MZ", "NA",
  "NE", "NG", "NI", "NL", "NO", "NZ", "PA", "PE", "PG", "PL", "PR", "PT", "PY", "RO", "RS", "RU",
  "SE", "SG", "SI", "SJ", "SK", "SM", "SR", "SV", "TN", "TR", "UA", "US", "UY", "VA", "VE", "VN",
  "ZA", "ZW"
];

function fallbackCountries() {
  return FALLBACK_COUNTRY_CODES.map((code) => ({ code, name: code }));
}

// Always resolves to a usable country list: the live list when available, otherwise the
// built-in fallback. The live result is cached; the fallback is not (so the next call retries).
export async function fetchAvailableCountries() {
  if (countriesCache.data && Date.now() - countriesCache.at < TTL_MS) return countriesCache.data;
  try {
    const response = await fetch(`${HOLIDAY_API}/AvailableCountries`);
    if (!response.ok) throw new Error(`status ${response.status}`);
    const data = (await response.json())
      .map((country) => ({ code: country.countryCode, name: country.name || country.countryName || country.countryCode }))
      .filter((country) => normalizeCountryCode(country.code))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!data.length) throw new Error("empty list");
    countriesCache.data = data;
    countriesCache.at = Date.now();
    return data;
  } catch {
    return fallbackCountries();
  }
}

async function fetchHolidaysForYear(country, year) {
  const cacheKey = `${country}:${year}`;
  const cached = holidayYearCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) return cached;
  const response = await fetch(`${HOLIDAY_API}/PublicHolidays/${year}/${country}`);
  if (response.status === 404) {
    const empty = { at: Date.now(), items: [] };
    holidayYearCache.set(cacheKey, empty);
    return empty;
  }
  if (!response.ok) {
    throw Object.assign(new Error(`Could not load public holidays for ${country}.`), { statusCode: 502 });
  }
  const items = (await response.json())
    .map((holiday) => {
      const date = String(holiday.date || "").slice(0, 10);
      const name = displayHolidayName(holiday);
      return { date, name, label: displayHolidayLabel(holiday, date, country) };
    })
    .filter((holiday) => /^\d{4}-\d{2}-\d{2}$/.test(holiday.date));
  const entry = { at: Date.now(), items };
  holidayYearCache.set(cacheKey, entry);
  return entry;
}

function displayHolidayName(holiday = {}) {
  // Nager.Date sometimes uses broad local/saint-day labels in localName while
  // name carries the country-specific public holiday title (for example ZA
  // 26 Dec: localName "St. Stephen's Day", name "Day of Goodwill").
  return String(holiday.name || holiday.localName || "Public holiday").trim() || "Public holiday";
}

const GLOBAL_FIXED_HOLIDAY_DATES = {
  "all saints' day": "11-01",
  "armistice day": "11-11",
  "assumption day": "08-15",
  "boxing day": "12-26",
  "christmas day": "12-25",
  "christmas eve": "12-24",
  "day of goodwill": "12-26",
  "epiphany": "01-06",
  "immaculate conception": "12-08",
  "international workers' day": "05-01",
  "may day": "05-01",
  "new year's day": "01-01",
  "new year's eve": "12-31",
  "st. stephen's day": "12-26",
  "veterans day": "11-11",
  "workers' day": "05-01"
};

const COUNTRY_FIXED_HOLIDAY_DATES = {
  US: {
    "independence day": "07-04",
    "juneteenth national independence day": "06-19",
    "lincoln's birthday": "02-12",
    "truman day": "05-08"
  },
  ZA: {
    "day of reconciliation": "12-16",
    "freedom day": "04-27",
    "heritage day": "09-24",
    "human rights day": "03-21",
    "national women's day": "08-09",
    "youth day": "06-16"
  }
};

function normalizeHolidayTitle(value) {
  return String(value || "").trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
}

function fixedHolidayMonthDay(country, name) {
  const code = normalizeCountryCode(country);
  const key = normalizeHolidayTitle(name);
  return COUNTRY_FIXED_HOLIDAY_DATES[code]?.[key] || GLOBAL_FIXED_HOLIDAY_DATES[key] || "";
}

function isObservedFixedHoliday(date, country, name) {
  const dateKey = String(date || "").slice(0, 10);
  const actualMonthDay = fixedHolidayMonthDay(country, name);
  return Boolean(actualMonthDay && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey.slice(5) !== actualMonthDay);
}

function displayHolidayLabel(holiday = {}, date = "", country = "") {
  const name = displayHolidayName(holiday);
  return isObservedFixedHoliday(date, country || holiday.countryCode, name) ? `${name} (observed)` : name;
}

// Holidays for a country across the given years (defaults to this year and next).
export async function getHolidays(country, years) {
  const code = normalizeCountryCode(country);
  if (!code) return { country: "", dates: [], names: {} };
  const thisYear = new Date().getFullYear();
  const yearList = years && years.length ? years : [thisYear, thisYear + 1];
  const names = {};
  const labels = {};
  const set = new Set();
  for (const year of yearList) {
    const entry = await fetchHolidaysForYear(code, year);
    for (const item of entry.items) {
      set.add(item.date);
      names[item.date] = item.name;
      labels[item.date] = item.label || item.name;
    }
  }
  return { country: code, dates: [...set].sort(), names, labels };
}

// Refresh the single active holiday set used by the background scheduler.
export async function refreshActiveHolidays(country) {
  const code = normalizeCountryCode(country);
  if (code && activeHolidayDataByCountry.has(code)) {
    const active = activeHolidayDataByCountry.get(code);
    activeHolidayCountry = code;
    activeHolidayKeys = active.keys;
    activeHolidayNames = active.names;
    return;
  }
  if (code === activeHolidayCountry && activeHolidayKeys.size) return;
  activeHolidayCountry = code;
  if (!code) {
    activeHolidayKeys = new Set();
    activeHolidayNames = {};
    return;
  }
  try {
    const { dates, names } = await getHolidays(code);
    activeHolidayKeys = new Set(dates);
    activeHolidayNames = names || {};
    activeHolidayDataByCountry.set(code, { keys: activeHolidayKeys, names: activeHolidayNames });
  } catch {
    // Keep whatever set we already have; holiday filtering degrades to "ignore" when empty.
  }
}

export async function refreshScheduleHolidays(schedule) {
  const countries = new Set();
  const rawSchedules = Array.isArray(schedule?.schedules) ? schedule.schedules : [schedule];
  rawSchedules.forEach((sub) => {
    const country = normalizeCountryCode(sub?.holidayCountry);
    if (country) countries.add(country);
  });
  await Promise.all([...countries].map((country) => refreshActiveHolidays(country)));
}

export function activeHolidayKeySet() {
  return activeHolidayKeys;
}

export function activeHolidayNameMap() {
  return activeHolidayNames;
}

export function activeHolidayKeySetForCountry(country) {
  const code = normalizeCountryCode(country);
  return activeHolidayDataByCountry.get(code)?.keys || new Set();
}

export function activeHolidayNameMapForCountry(country) {
  const code = normalizeCountryCode(country);
  return activeHolidayDataByCountry.get(code)?.names || {};
}
