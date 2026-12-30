export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const inch = (v) => (v === null || v === undefined ? '–' : `${v < 1 ? Math.round(v * 10) / 10 : Math.round(v)}"`);
export const dayName = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
export const ago = (iso) => {
  const h = (Date.now() - Date.parse(iso)) / 3.6e6;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  return h < 48 ? `${Math.round(h)} hr ago` : `${Math.round(h / 24)} days ago`;
};
