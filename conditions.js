// Weather from Open-Meteo and snow depth from USDA SNOTEL sensors. Both allow
// calls straight from the browser, so the numbers are current on every visit.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const SENSORS = 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data';

const round = (v) => Math.round(v * 10) / 10;
export const sum = (days) => round(days.reduce((t, d) => t + (d.snow ?? 0), 0));

/** Split one Open-Meteo answer into past days, and today onwards. */
export function readWeather(answer, today) {
  const { time, snowfall_sum: snow, temperature_2m_max: high, temperature_2m_min: low } = answer.daily;
  const days = time.map((date, i) => ({ date, snow: snow[i], high: high[i], low: low[i] }));
  return { past: days.filter((d) => d.date < today).slice(-7), next: days.filter((d) => d.date >= today).slice(0, 7) };
}

/** Latest reading per sensor id. */
export function readSensors(answer) {
  return Object.fromEntries(answer.flatMap((s) => {
    const last = s.data?.[0]?.values?.filter((v) => typeof v.value === 'number').at(-1);
    return last ? [[s.stationTriplet, { inches: last.value, date: last.date }]] : [];
  }));
}

const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.json();
};

export const todayIn = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

export async function loadWeather(resorts) {
  const list = (f) => resorts.map(f).join(',');
  const answers = await get(`${FORECAST}?latitude=${list((r) => r.lat)}&longitude=${list((r) => r.lon)}&elevation=${list((r) => r.top)}&timezone=${list((r) => encodeURIComponent(r.timezone))}&daily=snowfall_sum,temperature_2m_max,temperature_2m_min&past_days=7&forecast_days=8&temperature_unit=fahrenheit&precipitation_unit=inch`);
  return Object.fromEntries(resorts.map((r, i) => [r.id, readWeather([answers].flat()[i], todayIn(r.timezone))]));
}

export async function loadSensors(resorts) {
  const ids = [...new Set(resorts.flatMap((r) => r.sensor?.id ?? []))];
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  return readSensors(await get(`${SENSORS}?stationTriplets=${ids.join(',')}&elements=SNWD&duration=DAILY&beginDate=${from}&endDate=${to}`));
}
