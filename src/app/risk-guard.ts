// Risk guardrails runtime (renderer): after each Positions update, tells the user — once per breach — when their own
// rules (src/core/risk-rules.ts, set in การตั้งค่า → กฎความเสี่ยง) are crossed: an in-app toast, a desktop notification
// (skipped during the smart-alerts quiet hours) and a banner when the daily loss limit is reached / a cool-down runs.
// INFORMATION ONLY: these warnings never place, change or close an order (orders are sent only by the user, through the confirmation window of app/trading.ts).
import { RISK_BANNER } from '../ui/chrome/shell';
import { toast } from '../ui/toast';
import { store } from '../state';
import { inQuiet } from '../core/alert-rules';
import type { QuietHours } from '../core/alert-rules';
import type { RiskReport, RiskRules } from '../core/risk-rules';
import { fmtMoney } from '../core/money';
import { def } from '../pt';
import { getRiskRules, setRiskRules } from '../ui/risk/risk-store';

const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
/** quiet hours of smart alerts, when the user set them there */
const quiet = (): QuietHours | null => { const c = store.get<{ quiet?: QuietHours } | null>('salerts.cfg', null); return c && c.quiet ? c.quiet : null; };

interface Sent { day: string; ids: string[] }
const loadSent = (): Sent => { const s = store.get<Sent | null>('risk.notified', null); return s && s.day === dayKey() && Array.isArray(s.ids) ? s : { day: dayKey(), ids: [] }; };

/** notify about new violations (and cool-down reminders) once per account / rule / target per day */
function notify(reports: RiskReport[], rules: RiskRules): void {
  const sent = loadSent(), fresh: { title: string; msg: string }[] = [];
  for (const r of reports) for (const x of r.issues) {
    if (x.level !== 'violation' && x.rule !== 'coolDown') continue;
    const key = `${r.account ?? ''}|${x.id}`;
    if (sent.ids.includes(key)) continue;
    sent.ids.push(key);
    fresh.push({ title: x.rule === 'dailyLoss' ? 'ถึงขีดขาดทุนต่อวันตามกฎของคุณ' : x.rule === 'coolDown' ? 'เตือนพักตามกฎของคุณ' : 'เกินกฎความเสี่ยงที่คุณตั้งไว้', msg: x.msg });
  }
  if (!fresh.length) return;
  store.set('risk.notified', { day: sent.day, ids: sent.ids.slice(-300) });
  const first = fresh[0], more = fresh.length > 1 ? ` (และอีก ${fresh.length - 1} ข้อ)` : '';
  toast(`${first.title}: ${first.msg}${more}`, 'warn', 12000);
  vcg.log('info', `กฎความเสี่ยง: ${fresh.length} ข้อใหม่`, fresh.map((f) => f.msg), 'risk');
  if (!rules.notify || inQuiet(quiet(), new Date())) return;
  try { new Notification(`Price Tracker · ${first.title}`, { body: first.msg + more + '\nแอปนี้อ่านอย่างเดียว ไม่ได้ปิด/แก้ออเดอร์ให้' }); } catch (_) { /* no permission */ }
  notified++;
}
let notified = 0;

// ------------------------------------------------------------ banner (daily loss reached / cool-down)
let bannerEl: HTMLDivElement | null = null;
function banner(reports: RiskReport[]): void {
  const hit = reports.find((r) => r.dailyLossHit), cool = reports.find((r) => r.coolingDown);
  const kind = hit ? 'daily' : cool ? 'cool' : '';
  const dismissed = store.get<string>('risk.bannerHidden', '');
  const key = `${dayKey()}|${kind}`;
  if (!bannerEl) {
    bannerEl = document.createElement('div'); bannerEl.id = 'risk-banner'; bannerEl.className = RISK_BANNER + ' hidden'; bannerEl.setAttribute('role', 'status');
    document.body.appendChild(bannerEl);
  }
  if (!kind || dismissed === key) { bannerEl.classList.add('hidden'); bannerEl.dataset.kind = ''; return; }
  let text: string;
  if (hit) {
    const s = hit.summary;
    text = `ขาดทุนวันนี้ ${fmtMoney(s.dailyLoss, s.currency, { sign: false })} ถึงขีดขาดทุนต่อวัน ${fmtMoney(s.dailyLimit, s.currency, { sign: false })} ตามกฎที่คุณตั้งไว้ — พักก่อนดีไหม`;
  } else {
    const s = cool!.summary, until = new Date((s.coolUntil || 0) * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    text = `ขาดทุนติดกัน ${s.lossStreak} ไม้ — ตามกฎที่คุณตั้งไว้ ช่วงพักถึง ${until} น.`;
  }
  if (bannerEl.dataset.t !== text) {
    bannerEl.dataset.t = text; bannerEl.dataset.kind = kind;
    bannerEl.replaceChildren();
    const sp = document.createElement('span'); sp.textContent = text;
    const ro = document.createElement('small'); ro.textContent = 'ข้อมูลเท่านั้น · แอปไม่ได้ปิดหรือหยุดออเดอร์ให้';
    const x = document.createElement('button'); x.type = 'button'; x.textContent = 'ซ่อนวันนี้'; x.onclick = () => { store.set('risk.bannerHidden', key); bannerEl!.classList.add('hidden'); };
    bannerEl.append(sp, ro, x);
  }
  bannerEl.classList.remove('hidden');
}

/** called by positions.ts after every evaluation (reports = [] when there is no MT5 data or no rule is on) */
export function riskUpdate(reports: RiskReport[], rules: RiskRules): void {
  notify(reports, rules);
  banner(reports);
}
export const riskGuardStats = () => ({ notified });
def({ RISK: [() => ({ get: getRiskRules, set: setRiskRules, stats: riskGuardStats })] });   // tests: PT.RISK.set({...})
