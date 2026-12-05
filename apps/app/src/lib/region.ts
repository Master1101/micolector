// País y monedas para elegir idioma y moneda por defecto, sin pedir permisos de ubicación:
// 1) la región del idioma del dispositivo (es-MX, en-US…), 2) la zona horaria, 3) el país que ve la API (IP, en Vercel).

/** Países donde se habla español: si el dispositivo está en otro idioma (p. ej. francés), se elige español por ubicación. */
export const SPANISH_COUNTRIES = new Set([
  "MX", "ES", "AR", "CO", "PE", "CL", "VE", "EC", "GT", "CU", "BO", "DO", "HN", "PY", "SV", "NI", "CR", "PA", "UY", "PR", "GQ",
]);

const EURO = ["AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES", "AD", "MC", "SM", "VA", "ME", "XK"];

/** Moneda local por país (solo las que podemos convertir; si no hay tipo de cambio se usa USD). */
const COUNTRY_CURRENCY: Record<string, string> = {
  ...Object.fromEntries(EURO.map((c) => [c, "EUR"])),
  MX: "MXN", US: "USD", PR: "USD", EC: "USD", SV: "USD", PA: "USD", CA: "CAD", GB: "GBP", JP: "JPY", BR: "BRL",
  AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU", CR: "CRC", GT: "GTQ", DO: "DOP", BO: "BOB", PY: "PYG",
  AU: "AUD", NZ: "NZD", CH: "CHF", LI: "CHF", CN: "CNY", HK: "HKD", KR: "KRW", IN: "INR", ID: "IDR", MY: "MYR",
  PH: "PHP", SG: "SGD", TH: "THB", TR: "TRY", ZA: "ZAR", PL: "PLN", CZ: "CZK", DK: "DKK", HU: "HUF", IS: "ISK",
  IL: "ILS", NO: "NOK", RO: "RON", SE: "SEK", BG: "BGN",
};

export function currencyForCountry(country: string | null | undefined): string | null {
  return country ? (COUNTRY_CURRENCY[country.toUpperCase()] ?? null) : null;
}

/** Zonas horarias de América Latina y algunas más comunes → país. */
const TZ_COUNTRY: Record<string, string> = {
  "America/Mexico_City": "MX", "America/Monterrey": "MX", "America/Merida": "MX", "America/Cancun": "MX", "America/Chihuahua": "MX",
  "America/Ciudad_Juarez": "MX", "America/Hermosillo": "MX", "America/Mazatlan": "MX", "America/Tijuana": "MX", "America/Matamoros": "MX",
  "America/Ojinaga": "MX", "America/Bahia_Banderas": "MX",
  "America/Bogota": "CO", "America/Lima": "PE", "America/Santiago": "CL", "America/Caracas": "VE", "America/Guayaquil": "EC",
  "America/Guatemala": "GT", "America/Havana": "CU", "America/La_Paz": "BO", "America/Santo_Domingo": "DO", "America/Tegucigalpa": "HN",
  "America/Asuncion": "PY", "America/El_Salvador": "SV", "America/Managua": "NI", "America/Costa_Rica": "CR", "America/Panama": "PA",
  "America/Montevideo": "UY", "America/Puerto_Rico": "PR", "America/Argentina/Buenos_Aires": "AR", "America/Buenos_Aires": "AR",
  "America/Argentina/Cordoba": "AR", "America/Argentina/Mendoza": "AR", "America/Sao_Paulo": "BR",
  "Europe/Madrid": "ES", "Atlantic/Canary": "ES", "Europe/London": "GB", "Asia/Tokyo": "JP",
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US",
  "America/Toronto": "CA", "America/Vancouver": "CA",
};

/** Idiomas del dispositivo, en orden de preferencia (web: navigator.languages; celular: el de Intl). */
export function deviceLocales(): string[] {
  const nav = (globalThis as { navigator?: { languages?: readonly string[]; language?: string } }).navigator;
  const list = nav?.languages?.length ? [...nav.languages] : nav?.language ? [nav.language] : [];
  try {
    const intl = Intl.DateTimeFormat().resolvedOptions().locale;
    if (intl) list.push(intl);
  } catch {
    // sin Intl: solo lo del navegador
  }
  return list;
}

/** País adivinado sin red: región del idioma del dispositivo o, si no trae, la zona horaria. */
export function guessCountry(): string | null {
  for (const l of deviceLocales()) {
    const region = l.split(/[-_]/)[1];
    if (region && /^[A-Za-z]{2}$/.test(region)) return region.toUpperCase();
  }
  return timezoneCountry();
}

export function timezoneCountry(): string | null {
  try {
    return TZ_COUNTRY[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? null;
  } catch {
    return null;
  }
}
