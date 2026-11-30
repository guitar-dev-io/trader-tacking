// Economic-calendar source abstraction. Everything that knows WHERE calendar events come from lives here, so the
// provider can be swapped without touching the consumers (chart news markers in extras.ts, pre-news smart alerts and
// the header badge in smart-alerts.ts).
//
// LEGAL NOTE: the only provider today is the Forex Factory weekly JSON feed (nfs.faireconomy.media). Its terms
// forbid redistribution and a legal review flagged it. Do NOT add new call sites for that URL: go through
// `calendarSource()` / `calendarEvents`. The feed is fetched ONLY while the user has opted in to the features built
// on top of it (`calendarFeatures`: chart markers + pre-news alerts, off by default, labelled with the provider
// name) until a licensed provider replaces `FF_SOURCE`. The news tab, the analysis panel, the dashboard calendar
// widget and the old 15-minute "high-impact news" toast no longer read it: the news tab opens Forex Factory's own
// calendar website in its own window (`openCalendarSite`).
import { S, store } from './app-core';
import { view } from '../state';
import { def } from '../pt';

/** one economic-calendar event; t = UTC seconds */
export interface CalEvent { title: string; ccy: string; t: number; impact: string; forecast?: string; previous?: string }

export interface CalendarSource {
  id: string;
  /** shown to the user wherever calendar data is used */
  name: string;
  /** true when the provider's terms restrict use → features on top of it must stay opt-in */
  restricted: boolean;
  /** this week's events */
  fetch: (fetchJSON: (url: string) => Promise<any>) => Promise<CalEvent[]>;
}

// ---- Forex Factory (restricted; isolated here — replace with a licensed source when available) ----
const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const FF_SOURCE: CalendarSource = {
  id: 'forexfactory', name: 'Forex Factory', restricted: true,
  async fetch(fetchJSON) {
    const list = await fetchJSON(FF_URL);
    return (Array.isArray(list) ? list : []).map((e: { title: string; country: string; date: string; impact: string; forecast?: string; previous?: string }) =>
      ({ title: e.title, ccy: e.country, t: Math.floor(Date.parse(e.date) / 1000), impact: e.impact, forecast: e.forecast, previous: e.previous }));
  },
};

let current: CalendarSource = FF_SOURCE;
/** the active calendar provider */
export const calendarSource = (): CalendarSource => current;
/** swap the provider (tests / a future licensed source) */
export const setCalendarSource = (s: CalendarSource): void => { current = s; };

/**
 * Opt-in for the calendar features added on top of the provider: vertical news markers on the chart, pre-news
 * smart alerts and the "ข่าวแรงใน X นาที" header badge. Off by default. Stored in chartCfg.news (the existing
 * chart-settings key for the markers), so one switch controls all of them.
 */
export const calendarFeatures = {
  on: (): boolean => !!(S.chartCfg && S.chartCfg.news),
  set(v: boolean): void { S.chartCfg.news = !!v; store.set('chartCfg', S.chartCfg); view.dirty = true; listeners.forEach((f) => f(!!v)); },
  onChange(f: (v: boolean) => void): void { listeners.push(f); },
  /** the label every opt-in switch uses */
  label: (): string => `ใช้ปฏิทินข่าวจาก ${current.name} (แหล่งภายนอก): เส้นข่าวบนกราฟ + เตือนก่อนข่าว`,
};
const listeners: ((v: boolean) => void)[] = [];

// ---- the events behind the opt-in features: fetched only while calendarFeatures.on() (else: nothing, no request) ----
type Cache = { at: number; list: CalEvent[] };
const EMPTY: Cache = { at: 0, list: [] };
let cache: Cache = calendarFeatures.on() ? store.get<Cache>('news.cache', EMPTY) : EMPTY;
let timer: ReturnType<typeof setInterval> | undefined;
const fetchJSON = (url: string): Promise<any> => (typeof vcg !== 'undefined' && vcg.fetchJSON ? vcg.fetchJSON(url)
  : fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
const evListeners: (() => void)[] = [];
export const calendarEvents = {
  /** this week's events — empty unless the user opted in */
  list: (): CalEvent[] => (calendarFeatures.on() ? cache.list : []),
  loadedAt: (): number => (calendarFeatures.on() ? cache.at : 0),
  /** (re)load from the provider — does nothing while the opt-in is off */
  async refresh(force?: boolean): Promise<void> {
    if (!calendarFeatures.on()) return;
    if (!force && Date.now() - cache.at < 3600e3 && cache.list.length) return;
    try {
      const list = await current.fetch(fetchJSON);
      if (!calendarFeatures.on()) return;                  // switched off while loading
      cache = { at: Date.now(), list }; store.set('news.cache', cache);
      if (typeof vcg !== 'undefined') vcg.log('info', `โหลดปฏิทินข่าว ${list.length} รายการ (${current.name}, เปิดใช้โดยผู้ใช้)`, null, 'news');
    } catch (e) { if (typeof vcg !== 'undefined') vcg.log('warn', 'โหลดปฏิทินข่าวไม่สำเร็จ: ' + (e as Error).message, null, 'news'); }
    view.dirty = true; evListeners.forEach((f) => f());
  },
  onChange(f: () => void): void { evListeners.push(f); },
};
function schedule(on: boolean): void {
  clearInterval(timer); timer = undefined;
  if (on) { void calendarEvents.refresh(); timer = setInterval(() => { void calendarEvents.refresh(true); }, 3600e3); }
  else { cache = EMPTY; store.set('news.cache', EMPTY); store.set('news.warned', []); view.dirty = true; evListeners.forEach((f) => f()); }   // opt-out: drop the stored copy
}
calendarFeatures.onChange(schedule);
if (calendarFeatures.on()) setTimeout(() => schedule(true), 1500);
else if (store.get<Cache>('news.cache', EMPTY).list.length) store.set('news.cache', EMPTY);    // a copy cached by older versions

// ---- Forex Factory's own calendar website (the news tab): in its own window on desktop (`open-site`, allowlisted
// in main.ts), the system browser / a new tab on phone and web (src/platform/bridge.ts → window.open)
export const CALENDAR_SITE = 'https://www.forexfactory.com/calendar';
export function openCalendarSite(url: string = CALENDAR_SITE): void {
  const v = typeof vcg !== 'undefined' ? vcg : null;
  if (v && v.openSite) { Promise.resolve(v.openSite(url)).catch(() => { window.open(url, '_blank', 'noopener'); }); }
  else window.open(url, '_blank', 'noopener');
}
def({ CALENDAR: [() => ({ events: calendarEvents, features: calendarFeatures, open: openCalendarSite })] });   // tests/devtools
