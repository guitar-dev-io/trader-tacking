// Several MT5 accounts at once (desktop): the account list + link state + positions per account from the main process,
// which account feeds the main chart (S.chartAcc, '' = automatic: the first connected account), the account chips in
// the status bar, and the one-time notice for desktop users whose saved source was VCG.
// Nothing here trades: logins are typed in MT5 itself, and orders go through app/trading.ts only.
import { writable, type Readable } from 'svelte/store';
import { mount } from 'svelte';
import { def } from '../pt';
import { S, store } from '../state';
import { ui } from '../ui/registry';
import { MODAL, MODAL_BOX, MODAL_H, ROW_END } from '../ui/chrome/dialog';
import { HAS_VCG } from '../platform/flags';
import type { AccountsView } from '../main/ipc';
import type { AccountStatus } from '../main/types';
import AccountsBar from '../ui/accounts/AccountsBar.svelte';

const EMPTY: AccountsView = { list: [], positions: {} };
let cur: AccountsView = EMPTY;
const w = writable<AccountsView>(EMPTY);
/** every account (state, login, currency…) and its last positions snapshot */
export const accounts: Readable<AccountsView> = { subscribe: w.subscribe };
export const accountsNow = (): AccountsView => cur;
/** desktop with the multi-account main process */
export const hasAccounts = (): boolean => !!(typeof vcg !== 'undefined' && vcg.capabilities && vcg.capabilities.accounts && vcg.mt5Accounts);
export const multiAccount = (): boolean => cur.list.length > 1;
export const primaryId = (): string | null => (cur.list.find((a) => a.primary) || null)?.id || null;
export const accById = (id?: string | null): AccountStatus | null => (id ? cur.list.find((a) => a.id === id) || null : null);
/** "บัญชีหลัก · #12345 · USC" */
export function accLabel(a: Pick<AccountStatus, 'nickname' | 'login' | 'currency'> | null | undefined): string {
  if (!a) return 'อัตโนมัติ';
  return [a.nickname, a.login ? '#' + a.login : '', a.currency || ''].filter(Boolean).join(' · ');
}
function set(v: AccountsView | null | undefined): void {
  if (!v || !Array.isArray(v.list)) return;
  cur = { list: v.list, positions: v.positions || {} };
  if (S.chartAcc && !cur.list.some((a) => a.id === S.chartAcc && a.enabled)) setChartAccount('');   // that account was removed / disabled
  w.set(cur);
}

// ------------------------------------------------------------ which account feeds the main chart
S.chartAcc = store.get<string>('chartAcc', '');
/** account for the main chart's requests (undefined = the main process picks the primary account) */
export const chartAccount = (): string | undefined => (S.source === 'mt5' && S.chartAcc) || undefined;
/** the main chart reads another account than the watchlist quotes → don't build its forming candle from those quotes */
export const chartOnOtherAccount = (): boolean => !!chartAccount() && chartAccount() !== primaryId();
let reload: (() => void) | null = null;
export function onChartAccount(fn: () => void): void { reload = fn; }
export function setChartAccount(id: string): void {
  if ((S.chartAcc || '') === id) return;
  S.chartAcc = id; store.set('chartAcc', id);
  if (reload) reload();
}

// phone linked to a desktop ('host' source, web / Android): the desktop's accounts come with its status (a public subset: id,
// nickname, login, currency, primary…). The primary one receives orders sent from the phone (still checked again on the desktop).
if (!hasAccounts() && typeof vcg !== 'undefined' && vcg.onStatus) {
  vcg.onStatus((st: { accounts?: AccountStatus[]; source?: string }) => {
    if (S.source === 'host' && st && Array.isArray(st.accounts)) set({ list: st.accounts.map((a) => ({ ...a, enabled: true })), positions: {} });
    else if (S.source !== 'host' && cur.list.length) set(EMPTY);
  });
}
if (hasAccounts()) {
  vcg.onAccounts((v: AccountsView) => set(v));
  vcg.mt5Accounts().then(set, () => { /* older main process */ });
  vcg.onStatus((st: { accounts?: AccountStatus[] }) => { if (st && Array.isArray(st.accounts)) set({ list: st.accounts, positions: cur.positions }); });
  // status bar: one chip per account (shown with 2+ accounts)
  const host = document.getElementById('titlebar'), before = document.getElementById('conn');
  if (host) {
    const el = document.createElement('div'); el.id = 'acc-bar';
    host.insertBefore(el, before || null);
    mount(AccountsBar, { target: el });
  }
}

// ------------------------------------------------------------ desktop: the VCG source is gone → one-time notice
export const VCG_NOTICE = {
  title: 'เปลี่ยนแหล่งราคาเป็น MT5 แล้ว',
  body: [
    'แอปบนคอม (Mac / Windows) เวอร์ชันนี้ไม่มีการเชื่อมต่อ VCG WebTrader แล้ว — แอปเปลี่ยนแหล่งราคาของคุณเป็น <b>MT5</b> ให้อัตโนมัติ',
    '<b>ทำไม:</b> การเปิดหน้าเว็บ WebTrader แบบซ่อนไว้แล้วอ่านราคาจากหน้าเว็บ ผ่านการตรวจสอบด้านกฎหมายแล้วพบว่ามีความเสี่ยงสูง จึงเอาออกจากแอปบนคอม ส่วนบนคอมมี MT5 ที่อ่านราคาผ่าน EA ที่คุณติดตั้งเองใน MetaTrader 5 อยู่แล้ว',
    '<b>ต้องทำอะไร:</b> เปิด MT5 แล้ว login บัญชีโบรกเกอร์ของคุณใน MT5 เอง (แอปไม่เก็บรหัสผ่าน) — ดูขั้นตอนใน "คู่มือเริ่มต้น → MT5" · ยังไม่มี MT5 ใช้ Demo (Binance) ฝึกได้เหมือนเดิม',
    'แอป Android และเว็บยังใช้ VCG ได้เหมือนเดิม',
  ],
};
function showVcgNotice(): void {
  const m = document.createElement('div'); m.id = 'vcg-notice'; m.className = MODAL;
  m.innerHTML = `<div class="${MODAL_BOX}" role="dialog" aria-modal="true" aria-labelledby="vcg-notice-h"><div class="${MODAL_H}" id="vcg-notice-h">${VCG_NOTICE.title}</div>
    ${VCG_NOTICE.body.map((p) => `<p>${p}</p>`).join('')}
    <div class="${ROW_END}"><button data-act="guide">เปิดคู่มือ MT5</button><span style="flex:1"></span><button class="primary" data-act="ok">เข้าใจแล้ว</button></div></div>`;
  document.body.appendChild(m);
  const done = (guide: boolean): void => {
    m.remove(); store.set('vcgNoticeShown', 1);
    if (vcg.ackNotice) vcg.ackNotice('vcg-removed').catch(() => { /* shown anyway */ });
    if (guide) ui.setup?.open('mt5', 0);
  };
  m.querySelector('[data-act=ok]')!.addEventListener('click', () => done(false));
  m.querySelector('[data-act=guide]')!.addEventListener('click', () => done(true));
  vcg.log('info', 'แจ้งผู้ใช้: แหล่งราคา VCG ถูกเปลี่ยนเป็น MT5 (แอปบนคอม)', null, 'source');
}
// main process: settings.json said VCG (notice 'vcg-removed'); window: its own saved choice (localStorage) was VCG —
// read before src/app/extras.ts switches it to MT5
const rendererHadVcg = store.get<string>('source', '') === 'vcg';
if (!HAS_VCG && hasAccounts()) {
  vcg.getSettings().then((c: { notices?: string[] }) => {
    if ((c.notices || []).includes('vcg-removed') || (rendererHadVcg && !store.get('vcgNoticeShown', 0))) setTimeout(showVcgNotice, 1200);
  }, () => { /* no settings: nothing to explain */ });
}

def({ ACCOUNTS: [() => ({ now: accountsNow, setChartAccount, chartAccount, label: accLabel, notice: showVcgNotice })] });   // tests/devtools
