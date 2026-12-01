// Economic-calendar source abstraction. Everything that knows WHERE calendar events come from lives here, so the
// provider can be swapped without touching the consumers (news tab / analysis panel in extras.ts, chart news
// markers, pre-news smart alerts and the header badge in smart-alerts.ts).
//
// LEGAL NOTE: the only provider today is the Forex Factory weekly JSON feed (nfs.faireconomy.media). Its terms
// forbid redistribution and a legal review flagged it. Do NOT add new call sites for that URL: go through
// `calendarSource()`. The chart markers and pre-news alerts built on top of it are OPT-IN (`calendarFeatures`,
// off by default, labelled with the provider name) until a licensed provider replaces `FF_SOURCE`.
import { S, store } from './app-core';
import { view } from '../state';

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
 * Opt-in for everything built on the provider's data: the in-app calendar (news page, analysis panel, old 15-min
 * toast), vertical news markers on the chart, pre-news
 * smart alerts and the "ข่าวแรงใน X นาที" header badge. Off by default. Stored in chartCfg.news (the existing
 * chart-settings key for the markers), so one switch controls all of them.
 */
export const calendarFeatures = {
  on: (): boolean => !!(S.chartCfg && S.chartCfg.news),
  set(v: boolean): void { S.chartCfg.news = !!v; store.set('chartCfg', S.chartCfg); view.dirty = true; listeners.forEach((f) => f(!!v)); },
  onChange(f: (v: boolean) => void): void { listeners.push(f); },
  /** the label every opt-in switch uses */
  label: (): string => `ใช้ปฏิทินข่าวจาก ${current.name} (แหล่งภายนอก): ปฏิทินในแอป + เส้นข่าวบนกราฟ + เตือนก่อนข่าว`,
};
const listeners: ((v: boolean) => void)[] = [];
