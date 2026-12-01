// fmt.js — the one place that turns a date, a time, a number or an amount into text for the screen (Decision 626).
// The locale is the phone's (undefined lets Intl use it). The clock follows the phone's 12 or 24 hour setting when the
// native bridge can tell (window.ArklyNav.hourFormat(), ArklyNavBridge.java); otherwise the locale's own default.
// Stored text and exported text are not made here: Money.formatPlain keeps its fixed form, coordinates keep a dot.

const hourCycle = () => {
  try {
    const w = typeof window !== 'undefined' ? window.ArklyNav : null;
    const v = w && typeof w.hourFormat === 'function' ? w.hourFormat() : '';
    if (v === '24') return 'h23';
    if (v === '12') return 'h12';
  } catch { /* the locale's default */ }
  return undefined;
};

// Adds the phone's hour cycle to options that show an hour, unless the caller set one.
function withClock(opts) {
  const o = opts ? { ...opts } : {};
  const hc = hourCycle();
  if (hc && !('hourCycle' in o) && !('hour12' in o)) o.hourCycle = hc;
  return o;
}

const asDate = (v) => (v instanceof Date ? v : new Date(v));

// Date only. Options as Intl.DateTimeFormat; none gives the locale's short date.
export const date = (v, opts) => asDate(v).toLocaleDateString(undefined, opts);

// Date and time. With no options: the locale's date and time.
export const dateTime = (v, opts) => asDate(v).toLocaleString(undefined, withClock(opts));

// Time only. With no options: the locale's time with seconds; pass { hour: '2-digit', minute: '2-digit' } for hours and minutes.
export const time = (v, opts) => asDate(v).toLocaleTimeString(undefined, withClock(opts));

// A month and year, as a heading.
export const monthYear = (v) => date(v, { month: 'long', year: 'numeric' });

// A number with the locale's separators; digits fixes the decimals when given.
export const num = (n, digits) => (digits === undefined
  ? Number(n).toLocaleString()
  : Number(n).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }));

// A money amount in minor units without a symbol: the locale's separators, always two decimals. Indian grouping
// (1,00,000.00) only when asked, as Money.formatPlain does for the rupee symbols.
export const amount = (minor, indian = false) => (Math.round(minor) / 100).toLocaleString(indian ? 'en-IN' : undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The decimal and grouping characters of the phone's locale.
export function separators() {
  const parts = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1 }).formatToParts(12345.6);
  return { decimal: (parts.find((p) => p.type === 'decimal') || { value: '.' }).value, group: (parts.find((p) => p.type === 'group') || { value: ',' }).value };
}
