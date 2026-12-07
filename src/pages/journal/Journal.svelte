<script lang="ts">
  // "ผลการเทรด" — trading journal built from the user's own MT5 history (read-only, stored on this computer).
  import Icon from '../../ui/Icon.svelte';
  import { S, connStatus, theme, store } from '../../state';
  import type { Trade } from '../../core/journal';
  import { JOURNAL } from '../../legacy/core';
  import { POSITIONS } from '../../app/positions';
  import { jr, TH_MON, TH_WD, SESS, RANGES, money, moneyC, pct, cls, dur, tz, compute, cur, setRange, setAcc, jrAccounts, type Computed } from './model.svelte';
  import { drawCharts } from './charts';
  import { untrack } from 'svelte';
  import TradeDrawer from './TradeDrawer.svelte';
  import Insights from './Insights.svelte';
  import ImportAll from '../../ui/journal/ImportAll.svelte';
  import { nt, loadNotes, noteOf } from './notes.svelte';

  let { mobile, onclose, onact, ontrade, oncapture }: {
    mobile: boolean; onclose: () => void; onact: (a: string) => void; ontrade: (t: Trade) => void;
    /** journal v2: bring the chart to the front, capture it as a picture of trade `pos`, come back (desktop only) */
    oncapture?: (pos: number) => Promise<void>;
  } = $props();

  const d: Computed | null = $derived(jr.raw ? compute() : null);
  const has = $derived(!!d && d.all.some((t) => t.closed));
  const vcg = (window as any).vcg;
  // journal v2: my notes per trade (reloaded with the journal data)
  $effect(() => { if (jr.raw) untrack(() => { void loadNotes(); }); });
  const selTrade = $derived(d && nt.sel != null ? d.all.find((t) => t.pos === nt.sel) || null : null);
  const selDeals = $derived(selTrade && jr.raw && jr.raw.deals ? jr.raw.deals.filter((x: { pos: number; ticket: number }) => (x.pos || x.ticket) === selTrade.pos) : []);

  // ------------------------------------------------------------ header
  const syncTxt = $derived.by(() => {
    const raw = jr.raw, status = (raw && raw.status) || {};
    return raw && raw.sample ? 'ข้อมูลตัวอย่าง' : status.state === 'backfill' || (raw && raw.syncing) ? status.msg || 'กำลังซิงค์…'
      : status.state === 'error' ? status.msg : status.state === 'offline' ? status.msg
        : raw && raw.syncedAt ? 'ซิงค์ล่าสุด ' + new Date(raw.syncedAt * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '';
  });
  const acct = $derived((jr.raw && jr.raw.account) || {});

  // ------------------------------------------------------------ empty state
  const empty = $derived.by(() => {
    const st = (jr.raw && jr.raw.status) || {}, m = (connStatus || {}).mt5 || {};
    if (!vcg.journalGet) return { h: 'ผลการเทรดใช้ได้ในแอปบนคอม (Mac / Windows)', p: 'แอปจะอ่านประวัติการเทรดจาก MT5 ในเครื่องของคุณ — บนมือถือ/เว็บดูตัวอย่างได้', act: '' };
    if (st.state === 'old-ea' || (m.connected && m.eaVersion && m.eaVersion < 2)) return { h: 'ต้องอัปเดต EA ใน MT5', p: 'EA รุ่นนี้ยังส่งประวัติการเทรดไม่ได้ — ติดตั้ง EA ใหม่ (1.03) แล้ว compile อีกครั้ง', act: 'ea' };
    if (S.source !== 'mt5') return { h: 'เชื่อมต่อ MT5 เพื่อดูผลการเทรดของคุณ', p: 'เลือก MT5 เป็นแหล่งราคาและติด EA PriceTrackerBridge — แอปจะดึงประวัติย้อนหลัง 1 ปีมาเก็บไว้ในเครื่องนี้', act: 'mt5' };
    if (!m.connected) return { h: 'รอ EA ใน MT5 เชื่อมต่อ', p: 'เปิด MT5 และกราฟที่ติด EA ไว้ แล้วกด "ซิงค์"', act: '' };
    if (st.state === 'backfill' || (jr.raw && jr.raw.syncing)) return { h: 'กำลังดึงประวัติย้อนหลัง…', p: st.msg || 'ครั้งแรกอาจใช้เวลาสักครู่', act: '' };
    return { h: 'ยังไม่มีการเทรดที่ปิดแล้วในช่วงนี้', p: 'ลองเลือกช่วงเวลา "ทั้งหมด" หรือกด "ซิงค์"', act: '' };
  });

  // ------------------------------------------------------------ KPIs
  const bal = $derived.by(() => {
    const snap = jr.raw && jr.raw.snapshots && jr.raw.snapshots[jr.raw.snapshots.length - 1];
    const live = !jr.sampleMode && typeof POSITIONS !== 'undefined' && POSITIONS.data && POSITIONS.data()?.acct;
    return { bal: live ? live.balance : snap && snap.balance, eq: live ? live.equity : snap && snap.equity };
  });

  // ------------------------------------------------------------ calendar
  const cal = $derived.by(() => {
    if (!d) return null;
    const k = jr.calMonth || JOURNAL.monthKey(d.ts.length ? d.ts[d.ts.length - 1].close! : (jr.raw && jr.raw.sample ? jr.raw.syncedAt! : Math.floor(Date.now() / 1000)), tz());
    const y = +k.slice(0, 4), m = +k.slice(5, 7) - 1, first = new Date(Date.UTC(y, m, 1)), days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7;
    const byDay = new Map(d.allSt.byDay.map((g) => [g.key, g]));
    const monthDays = [...byDay.values()].filter((g) => g.key.startsWith(k));
    const mx = Math.max(1, ...monthDays.map((g) => Math.abs(g.net)));
    const cells = Array.from({ length: days }, (_, i) => {
      const dd = i + 1, key = `${k}-${String(dd).padStart(2, '0')}`, g = byDay.get(key);
      return { dd, key, g, a: g ? 0.12 + 0.6 * Math.min(1, Math.abs(g.net) / mx) : 0 };
    });
    return { k, y, m, lead, cells, tot: monthDays.reduce((s, g) => s + g.net, 0), n: monthDays.reduce((s, g) => s + g.n, 0) };
  });
  function monthStep(step: number) { const [y, m] = cal!.k.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1 + step, 1)); jr.calMonth = dt.toISOString().slice(0, 7); }
  function pickDay(key: string) {
    jr.dayFilter = jr.dayFilter === key ? null : key; jr.page = 0;
    if (jr.dayFilter) queueMicrotask(() => document.getElementById('jr-trades')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  // ------------------------------------------------------------ monthly table
  const monthly = $derived.by(() => {
    if (!d) return null;
    const by = new Map(d.allSt.byMonth.map((g) => [g.key, g]));
    const years = [...new Set(d.allSt.byMonth.map((g) => g.key.slice(0, 4)))].sort().reverse();
    if (!years.length) return null;
    const mx = Math.max(1, ...d.allSt.byMonth.map((g) => Math.abs(g.net)));
    return years.map((y) => {
      const cells = TH_MON.map((_, i) => by.get(`${y}-${String(i + 1).padStart(2, '0')}`));
      return { y, cells, tot: cells.reduce((s, g) => s + (g ? g.net : 0), 0), mx };
    });
  });

  // ------------------------------------------------------------ breakdowns
  const bd = $derived.by(() => {
    if (!d) return null;
    const s = d.st;
    const side = (k: string) => s.bySide.find((g) => g.key === k) || { n: 0, net: 0, winRate: 0, lots: 0 };
    const sess = ['asia', 'london', 'newyork'].map((k) => s.bySession.find((g) => g.key === k) || { key: k, net: 0, n: 0 });
    const wd = [0, 1, 2, 3, 4, 5, 6].map((i) => s.byWeekday.find((g) => g.key === i) || { key: i, net: 0, n: 0 }).filter((g) => (g.key as number) < 5 || g.n);
    const hmx = Math.max(1, ...s.byHour.map((g) => Math.abs(g.net)));
    const hours = Array.from({ length: 24 }, (_, h) => s.byHour.find((g) => g.key === h) || { key: h, net: 0, n: 0 });
    return { s, buy: side('buy'), sell: side('sell'), sess, wd, hmx, hours };
  });
  const barMax = (list: { net: number }[]) => Math.max(1, ...list.map((g) => Math.abs(g.net)));

  // ------------------------------------------------------------ trades table
  const tbl = $derived.by(() => {
    if (!d) return null;
    let ts = d.ts.slice();
    if (jr.dayFilter) ts = d.all.filter((t) => t.closed && JOURNAL.dayKey(t.close!, tz()) === jr.dayFilter);
    const f = jr.filt;
    if (f.s) ts = ts.filter((t) => t.s === f.s);
    if (f.side) ts = ts.filter((t) => t.side === f.side);
    if (f.res) ts = ts.filter((t) => (f.res === 'win' ? t.net > 0 : t.net < 0));
    const keys: Record<string, (t: Trade) => number | string> = { close: (t) => t.close!, s: (t) => t.s, side: (t) => t.side, vol: (t) => t.vol, dur: (t) => t.duration || 0, net: (t) => t.net };
    const key = keys[jr.sort.k] || keys.close;
    ts.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * jr.sort.dir);
    const per = 15, pages = Math.max(1, Math.ceil(ts.length / per)), page = Math.min(jr.page, pages - 1);
    return { ts, page, pages, rows: ts.slice(page * per, page * per + per), syms: [...new Set(d.all.filter((t) => t.closed).map((t) => t.s))].sort(), sum: ts.reduce((s, t) => s + t.net, 0) };
  });
  const when = (t: number) => new Date((t + tz()) * 1000).toISOString().slice(5, 16).replace('T', ' ').replace('-', '/');
  function sortBy(k: string) { jr.sort = { k, dir: jr.sort.k === k ? -jr.sort.dir : -1 }; }
  function setFilt(k: string, v: string) { jr.filt[k] = v; jr.page = 0; }
  function symRow(sym: string) { jr.filt.s = sym; jr.page = 0; queueMicrotask(() => document.getElementById('jr-trades')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
  function setCustom(k: 'from' | 'to', v: string) { jr.custom = { ...(jr.custom || {}), [k]: v }; store.set('jr.custom', jr.custom); }

  // ------------------------------------------------------------ charts (lightweight-charts), redrawn with the data / theme
  let eqEl: HTMLElement | undefined = $state(), dayEl: HTMLElement | undefined = $state();
  $effect(() => {
    if (!d || !has) return;
    void $theme;
    const data = d, a = eqEl, b = dayEl;
    let charts: { remove(): void }[] = [], dead = false;
    const raf = requestAnimationFrame(() => { if (!dead) charts = drawCharts(data, a, b); });
    return () => { dead = true; cancelAnimationFrame(raf); for (const c of charts) { try { c.remove(); } catch (_) { /* already gone */ } } };
  });
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  const ACT = 'gap-1.5 mobile:px-2 mobile:[&_.lbl]:[display:none]';
  const EMPTY = 'jr-empty mx-auto my-[30px] flex max-w-[520px] flex-col items-center gap-2 rounded-[14px] border border-dashed px-6 py-9 text-center text-muted-foreground [&>svg]:text-primary [&>svg]:opacity-80';
  const SUB = 'jr-sub mt-3 mb-1.5 text-[11.5px] text-muted-foreground';
  // calendar day cell
  const CD = 'jr-cd relative flex min-h-[52px] flex-col items-end justify-end gap-px rounded-lg border bg-transparent px-[5px] py-1 text-foreground mobile:min-h-[44px] mobile:p-[3px]';
  const DD = 'absolute top-[3px] left-1.5 text-xs not-italic text-muted-foreground';
  const SEL = 'sel outline-2 outline-offset-1 outline-primary';
  import { SEG, CARD, CH, TBL, TBL_SM, TW, side } from './ui';
</script>

{#snippet shell()}
  <div class="jr-head flex flex-wrap items-center gap-3.5 mobile:gap-2">
        {#if mobile}<button class="jr-close ib inline-flex rounded-lg p-1.5" aria-label="ปิด" onclick={onclose}><Icon name="arrow-left" size={18} /></button>{/if}
        <div class="jr-title flex flex-col gap-0.5"><h1 class="m-0 flex items-center gap-2.5 text-[22px] mobile:text-[19px] [&_svg]:text-primary"><Icon name="wallet" size={20} />ผลการเทรด</h1>
          <div class="jr-acct flex items-center gap-2 text-base text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">{#if acct.broker}<b>{acct.broker}</b>{:else}<b>บัญชี MT5</b>{/if}{#if acct.demo != null}<span class={cn('jr-badge rounded-md px-[7px] py-px text-[10.5px] font-bold tracking-[.04em]', acct.demo ? 'demo bg-warn-bg text-warn-fg' : 'real bg-ok-bg text-ok-fg')}>{acct.demo ? 'DEMO' : 'REAL'}</span>{/if}
            <small>{[acct.server, cur()].filter(Boolean).join(' · ')}</small></div></div>
        <div class="jr-actions ml-auto flex flex-wrap items-center gap-2 mobile:ml-0 mobile:w-full">
          <span class={cn('jr-sync inline-flex items-center gap-1.5 text-sm', jr.raw && jr.raw.status && jr.raw.status.state === 'error' ? 'bad text-down' : 'text-muted-foreground')}>{#if jr.raw && jr.raw.syncing}<Icon name="loader-circle" size={14} cls="spin" />{/if}{syncTxt}</span>
          {#if !jr.raw || !jr.raw.sample}<Button variant="outline" class={ACT} data-a="sync" title="ดึงประวัติล่าสุดจาก MT5" onclick={() => onact('sync')}><Icon name="refresh-cw" size={15} /><span class="lbl">ซิงค์</span></Button>{/if}
          {#if !jr.sampleMode && (!jr.raw || !jr.raw.sample)}<ImportAll />{/if}
          <Button variant="outline" class={ACT} data-a="csv" title="ส่งออกรายการเทรดเป็น CSV" onclick={() => onact('csv')}><Icon name="download" size={15} /><span class="lbl">CSV</span></Button>
          <Button variant="outline" class={cn(ACT, jr.sampleMode && 'on border-primary text-primary hover:text-primary')} data-a="sample" title="ดูหน้าตาด้วยข้อมูลตัวอย่าง" onclick={() => onact('sample')}><Icon name="sparkles" size={15} /><span class="lbl">{jr.sampleMode ? 'ออกจากตัวอย่าง' : 'ดูตัวอย่าง'}</span></Button>
        </div>
      </div>
      <div class="jr-bar flex flex-wrap items-center gap-3">
        {#if jrAccounts().length > 1}<select class="jr-acc" data-f="acc" aria-label="บัญชี" value={jr.acc} onchange={(e) => setAcc(e.currentTarget.value)}><option value="">ทุกบัญชี</option>{#each jrAccounts() as a (a.id)}<option value={a.id}>{a.nickname}{a.currency ? ' · ' + a.currency : ''}</option>{/each}</select>{#if !jr.acc && new Set(jrAccounts().map((a) => a.currency)).size > 1}<small class="muted" title="ตัวเลขรวมของบัญชีต่างสกุลเงินไม่ได้แปลงค่าเงิน — เลือกทีละบัญชีเพื่อดูตัวเลขที่ถูกต้อง">หลายสกุลเงิน: เลือกทีละบัญชี</small>{/if}{/if}
        <div class={SEG}>{#each RANGES as [k, l]}<button data-r={k} class={jr.range === k ? 'on' : ''} onclick={() => setRange(k)}>{l}</button>{/each}</div>
        {#if jr.range === 'custom'}<div class="jr-custom inline-flex items-center gap-1.5 [&_input]:rounded-[7px] [&_input]:px-2 [&_input]:py-[5px]"><input type="date" data-c="from" value={(jr.custom && jr.custom.from) || ''} onchange={(e) => setCustom('from', e.currentTarget.value)}><span>–</span><input type="date" data-c="to" value={(jr.custom && jr.custom.to) || ''} onchange={(e) => setCustom('to', e.currentTarget.value)}></div>{/if}
        <span class="jr-note ml-auto inline-flex items-center gap-1.5 text-sm text-muted-foreground mobile:ml-0 [&_svg]:text-up"><Icon name="shield-check" size={14} />ข้อมูลอ่านจาก MT5 ของคุณ เก็บไว้ในเครื่องนี้เท่านั้น · อ่านอย่างเดียว</span>
      </div>
      {#if jr.sampleMode}<div class="jr-banner flex items-center gap-2 rounded-[9px] bg-info-bg px-3 py-2 text-base [&_b]:mx-[3px]"><Icon name="info" size={15} />กำลังแสดง<b>ข้อมูลตัวอย่าง</b> — ไม่ใช่บัญชีของคุณ</div>{/if}
{/snippet}

{#snippet kpi(k: string, label: string, val: string, sub: string, icon: string, c: string)}<div class={cn('jr-kpi flex min-w-0 flex-col gap-[3px] rounded-xl border bg-surface px-3.5 py-3 mobile:px-[11px] mobile:py-2.5 mobile:last:col-span-full', k, k === 'big' && 'bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_14%,var(--surface)),var(--surface))] mobile:col-span-full')}><div class="jr-kl flex items-center gap-1.5 text-sm text-muted-foreground"><Icon name={icon} size={14} />{label}</div><div class={cn('jr-kv truncate text-[22px] font-bold tracking-[-.01em] tabular-nums mobile:text-[18px]', k === 'big' && 'text-[26px] mobile:text-[20px]', c)}>{val}</div><div class="jr-ks truncate text-[11.5px] text-muted-foreground">{sub}</div></div>{/snippet}

{#snippet barRows(list: { key: string | number; net: number; n: number }[], label: (g: any) => string)}{@const mx = barMax(list)}{#each list as g}<div class="jr-br my-[5px] grid grid-cols-[74px_1fr_84px] items-center gap-2 text-[12.5px]"><span class="jr-bl [&_small]:ml-[3px] [&_small]:text-muted-foreground">{label(g)} <small>{g.n}</small></span><span class="jr-bt h-2 overflow-hidden rounded bg-surface-2"><i class={cn('block h-full rounded', cls(g.net), g.net >= 0 ? 'bg-up' : 'bg-down')} style="width:{(Math.abs(g.net) / mx * 100).toFixed(1)}%"></i></span><span class={cn('jr-bv text-right tabular-nums', cls(g.net))}>{money(g.net)}</span></div>{/each}{/snippet}

{#if !jr.raw}{@render shell()}<div class={EMPTY}><Icon name="loader-circle" size={28} cls="spin" /></div>{:else if d}<div class="jr-in mx-auto flex max-w-[1320px] flex-col gap-3.5 px-6 pt-[18px] pb-10 mobile:gap-2.5 mobile:px-3 mobile:pt-3 mobile:pb-[30px]">{@render shell()}{#if !has}<div class={EMPTY}><Icon name="chart-column" size={40} /><h3 class="mt-1.5 mb-0 text-lg text-foreground">{empty.h}</h3><p class="m-0">{empty.p}</p><div class="jr-empty-a mt-2.5 flex flex-wrap justify-center gap-2">{#if empty.act === 'ea'}<Button class="primary" data-a="guide" onclick={() => onact('guide')}><Icon name="rocket" size={15} />วิธีอัปเดต EA</Button>{:else if empty.act === 'mt5'}<Button class="primary" data-a="guide" onclick={() => onact('guide')}><Icon name="plug" size={15} />ตัวช่วยเชื่อมต่อ MT5</Button>{/if}<Button variant="outline" data-a="sample" onclick={() => onact('sample')}><Icon name="sparkles" size={15} />ดูตัวอย่าง</Button></div></div>{:else}{@const s = d.st}<div class={cn(SEG, 'jr-views mb-3')} role="tablist">{#each [['overview', 'ภาพรวม', 'chart-column'], ['insights', 'Insights', 'brain']] as [k, l, ic]}<button role="tab" data-view={k} aria-selected={nt.tab === k} class={cn('inline-flex items-center gap-1.5', nt.tab === k && 'on')} onclick={() => { nt.tab = k as typeof nt.tab; }}><Icon name={ic} size={14} />{l}</button>{/each}</div>{#if nt.tab === 'overview'}<div class="jr-kpis grid grid-cols-4 gap-3 max-[1100px]:grid-cols-2 mobile:gap-2">
      {@render kpi('big', 'กำไรสุทธิ', money(s.net), `กำไร ${money(s.gross, false)} · ขาดทุน ${money(-s.grossLoss, false)}`, 'banknote', cls(s.net))}
      {@render kpi('', 'Win rate', pct(s.winRate), `ชนะ ${s.wins} · แพ้ ${s.losses}`, 'target', '')}
      {@render kpi('', 'Profit factor', s.profitFactor === Infinity ? '∞' : s.profitFactor ? s.profitFactor.toFixed(2) : '—', 'กำไรรวม ÷ ขาดทุนรวม', 'scale', s.profitFactor >= 1 ? 'pos' : s.trades ? 'neg' : '')}
      {@render kpi('', 'จำนวนเทรด', s.trades.toLocaleString(), `เฉลี่ยถือ ${dur(s.avgHoldSec)}`, 'list-checks', '')}
      {@render kpi('', 'Lot รวม', s.lots.toFixed(2), `ค่าคอม ${money(s.commission, false)} · swap ${money(s.swap, false)}`, 'layers', '')}
      {@render kpi('', 'Max drawdown', money(-s.maxDrawdown), s.maxDrawdownPct ? pct(s.maxDrawdownPct) + ' จากจุดสูงสุด' : 'จากเส้นกำไรที่ปิดแล้ว', 'trending-down', s.maxDrawdown ? 'neg' : '')}
      {@render kpi('', 'Expectancy', money(s.expectancy), `ชนะเฉลี่ย ${money(s.avgWin)} · แพ้เฉลี่ย ${money(s.avgLoss)}`, 'sigma', cls(s.expectancy))}
      {@render kpi('', 'Balance / Equity', bal.bal != null ? money(bal.bal, false) : '—', bal.eq != null ? `Equity ${money(bal.eq, false)}${d.open.length ? ` · เปิดอยู่ ${d.open.length}` : ''}` : 'อัปเดตเมื่อ MT5 เชื่อมต่อ', 'wallet', '')}
    </div>
      <div class="jr-row2 grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3 max-[1100px]:grid-cols-1"><div class={cn(CARD, 'jr-eq')}><div class={CH}><b><Icon name="chart-area" size={15} />Balance (จากเทรดที่ปิดแล้ว)</b><span class="jr-legend ml-auto inline-flex items-center gap-1.5 text-sm text-muted-foreground"><i class="dep inline-block size-2 rounded-full bg-[#f5a623]"></i>ฝาก/ถอน</span></div><div class="jr-chart h-[280px] mobile:h-[220px]" id="jr-eq" bind:this={eqEl}></div></div>
        {#if cal}<div class={cn(CARD, 'jr-cal')}><div class={CH}><b><Icon name="calendar-days" size={15} />ปฏิทินกำไร/ขาดทุน</b>
        <div class="jr-mnav ml-auto inline-flex items-center gap-1 text-base font-semibold [&_button]:inline-flex [&_button]:rounded-md [&_button]:p-[3px]"><button data-cm="-1" aria-label="เดือนก่อน" onclick={() => monthStep(-1)}><Icon name="chevron-left" size={16} /></button><span>{TH_MON[cal.m]} {cal.y + 543}</span><button data-cm="1" aria-label="เดือนถัดไป" onclick={() => monthStep(1)}><Icon name="chevron-right" size={16} /></button></div>
        <span class={cn('jr-csum text-sm font-semibold', cls(cal.tot))}>{money(cal.tot)} · {cal.n} เทรด</span></div>
      <div class="jr-cgrid @container grid grid-cols-7 gap-1">{#each TH_WD as w}<div class="jr-wd pb-0.5 text-center text-xs text-muted-foreground">{w}</div>{/each}{#each { length: cal.lead } as _}<div class="jr-cd blank"></div>{/each}{#each cal.cells as c}{#if c.g}<button data-slot="button" class={cn(CD, 'cursor-pointer [&_b]:text-foreground', c.g.net >= 0 ? 'pos border-up/45 bg-[color-mix(in_srgb,var(--up)_calc(var(--a)*100%),transparent)]' : 'neg border-down/45 bg-[color-mix(in_srgb,var(--down)_calc(var(--a)*100%),transparent)]', jr.dayFilter === c.key && SEL)} data-day={c.key} style="--a:{c.a.toFixed(2)}" title="{money(c.g.net)} · {c.g.n} เทรด" onclick={() => pickDay(c.key)}>
        <i class={DD}>{c.dd}</i><b class="text-xs whitespace-nowrap tabular-nums mobile:text-2xs"><span class="f @max-[600px]:hidden">{money(c.g.net)}</span><span class="c [display:none] @max-[600px]:inline">{moneyC(c.g.net)}</span></b><small class="text-2xs text-muted-foreground mobile:[display:none]">{c.g.n} เทรด</small></button>{:else}<button data-slot="button" class={cn(CD, 'opacity-55', jr.dayFilter === c.key && SEL)} data-day={c.key} disabled>
        <i class={DD}>{c.dd}</i></button>{/if}{/each}</div></div>{/if}</div>
      <div class="jr-row2b grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-3 max-[1100px]:grid-cols-1"><div class={CARD}><div class={CH}><b><Icon name="chart-column" size={15} />กำไร/ขาดทุนรายวัน</b></div><div class="jr-chart sm h-[220px] mobile:h-[180px]" id="jr-daily" bind:this={dayEl}></div></div>{#if monthly}<div class={cn(CARD, 'jr-monthly')}><div class={CH}><b><Icon name="table-2" size={15} />รายเดือน</b></div><div class="jr-mt-wrap overflow-x-auto"><table class="jr-mt w-full border-separate border-spacing-[3px] text-[11.5px] tabular-nums mobile:w-max mobile:min-w-full [&_th]:px-1 [&_th]:py-0.5 [&_th]:text-center [&_th]:font-medium [&_th]:text-muted-foreground [&_tbody_th]:text-left [&_tbody_th]:font-semibold [&_tbody_th]:text-foreground mobile:[&_tbody_th]:sticky mobile:[&_tbody_th]:left-0 mobile:[&_tbody_th]:bg-surface mobile:[&_thead_th:first-child]:sticky mobile:[&_thead_th:first-child]:left-0 mobile:[&_thead_th:first-child]:bg-surface [&_td]:rounded-md [&_td]:px-[3px] [&_td]:py-[7px] [&_td]:text-center [&_td]:whitespace-nowrap"><thead><tr><th></th>{#each TH_MON as x}<th>{x}</th>{/each}<th>รวม</th></tr></thead><tbody>
      {#each monthly as row}<tr><th>{+row.y + 543}</th>{#each row.cells as g}{#if g}<td class={cn(cls(g.net), 'text-foreground', g.net >= 0 ? 'bg-[color-mix(in_srgb,var(--up)_calc(var(--a)*100%),transparent)]' : 'bg-[color-mix(in_srgb,var(--down)_calc(var(--a)*100%),transparent)]')} style="--a:{(0.1 + 0.55 * Math.min(1, Math.abs(g.net) / row.mx)).toFixed(2)}" title="{money(g.net)} · {g.n} เทรด · win {pct(g.winRate, 0)}">{moneyC(g.net)}</td>{:else}<td class="none text-muted-foreground opacity-50">—</td>{/if}{/each}<td class={cn('tot bg-surface-2 font-bold', cls(row.tot))}>{money(row.tot)}</td></tr>{/each}
      </tbody></table></div></div>{/if}</div>
      {#if bd}<div class="jr-row3 grid grid-cols-2 gap-3 max-[1100px]:grid-cols-1 min-[1400px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.1fr)] [&>:first-child]:col-span-full min-[1400px]:[&>:first-child]:col-auto"><div class={CARD}><div class={CH}><b><Icon name="coins" size={15} />ตาม Symbol</b></div><table class={cn(TBL, TBL_SM)}><thead><tr><th>Symbol</th><th>เทรด</th><th>Win</th><th>Lot</th><th>สุทธิ</th></tr></thead><tbody>
      {#each bd.s.bySymbol as g}<tr data-sym={g.key} onclick={() => symRow(g.key)}><td><b>{g.key}</b></td><td>{g.n}</td><td>{pct(g.winRate, 0)}</td><td>{g.lots.toFixed(2)}</td><td class={cls(g.net)}>{money(g.net)}</td></tr>{:else}<tr><td colspan="5" class="muted">—</td></tr>{/each}</tbody></table></div><div class={CARD}><div class={CH}><b><Icon name="arrow-up-down" size={15} />Buy vs Sell</b></div>
      <div class="jr-sides grid grid-cols-2 gap-2 [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&>div]:rounded-[10px] [&>div]:border [&>div]:px-3 [&>div]:py-2.5 [&_small]:inline-flex [&_small]:items-center [&_small]:gap-[5px] [&_small]:text-muted-foreground [&_b]:text-[18px] [&_b]:tabular-nums [&_span]:text-[11.5px] [&_span]:text-muted-foreground"><div class="buy [&_small_svg]:text-up"><small><Icon name="trending-up" size={14} />Buy</small><b class={cls(bd.buy.net)}>{money(bd.buy.net)}</b><span>{bd.buy.n} เทรด · win {pct(bd.buy.winRate, 0)} · {bd.buy.lots.toFixed(2)} lot</span></div>
      <div class="sell [&_small_svg]:text-down"><small><Icon name="trending-down" size={14} />Sell</small><b class={cls(bd.sell.net)}>{money(bd.sell.net)}</b><span>{bd.sell.n} เทรด · win {pct(bd.sell.winRate, 0)} · {bd.sell.lots.toFixed(2)} lot</span></div></div>
      <div class={SUB}>ช่วงตลาด (เวลาเปิดออเดอร์)</div>{@render barRows(bd.sess, (g) => SESS[g.key])}</div><div class={CARD}><div class={CH}><b><Icon name="clock" size={15} />วันและเวลาที่เทรด</b></div>{@render barRows(bd.wd, (g) => TH_WD[g.key])}
      <div class={SUB}>รายชั่วโมง (เวลากราฟ)</div><div class="jr-hours grid grid-cols-24 gap-0.5">{#each bd.hours as g}<i class={cn('block h-[22px] rounded-[3px]', g.n ? cls(g.net) : 'none bg-surface-2', g.n && (g.net >= 0 ? 'bg-[color-mix(in_srgb,var(--up)_calc(var(--a)*100%),transparent)]' : 'bg-[color-mix(in_srgb,var(--down)_calc(var(--a)*100%),transparent)]'))} style="--a:{g.n ? (0.15 + 0.7 * Math.abs(g.net) / bd.hmx).toFixed(2) : 0}" title="{String(g.key).padStart(2, '0')}:00 · {g.n} เทรด · {money(g.net)}"></i>{/each}</div>
      <div class="jr-hlab mt-[3px] flex justify-between text-[10.5px] text-muted-foreground"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      <div class={SUB}>สถิติอื่น</div><div class="jr-facts grid grid-cols-2 gap-x-3.5 gap-y-1.5 text-sm text-muted-foreground [&>span]:flex [&>span]:justify-between [&>span]:gap-2 [&_b]:text-foreground [&_b]:tabular-nums [&_b.pos]:text-up [&_b.neg]:text-down">
        <span>ชนะติดกันสูงสุด<b>{bd.s.maxConsecWins}</b></span><span>แพ้ติดกันสูงสุด<b>{bd.s.maxConsecLosses}</b></span>
        <span>ไม้ที่ดีที่สุด<b class="pos">{money(bd.s.largestWin)}</b></span><span>ไม้ที่แย่ที่สุด<b class="neg">{money(bd.s.largestLoss)}</b></span>
        <span>วันที่ดีที่สุด<b class="pos">{bd.s.bestDay ? money(bd.s.bestDay.net) : '—'}</b></span><span>วันที่แย่ที่สุด<b class="neg">{bd.s.worstDay ? money(bd.s.worstDay.net) : '—'}</b></span></div></div></div>{/if}{:else}<Insights trades={d.ts} desktop={!!vcg.journalNotesGet && !jr.sampleMode} onpick={(p) => { nt.sel = p; }} />{/if}{#if tbl}<div class={cn(CARD, 'jr-trades')} id="jr-trades"><div class={CH}><b><Icon name="list" size={15} />รายการเทรด</b>
        {#if jr.dayFilter}<span class="jr-chip inline-flex items-center gap-1 rounded-full bg-primary py-0.5 pr-1 pl-2.5 text-sm text-primary-foreground [&_button]:inline-flex [&_button]:cursor-pointer [&_button]:p-0.5">{jr.dayFilter}<button data-slot="button" data-a="clearday" aria-label="ล้างวัน" onclick={() => { jr.dayFilter = null; }}><Icon name="x" size={12} /></button></span>{/if}
        <div class="jr-filters ml-auto inline-flex flex-wrap items-center gap-1.5 text-muted-foreground [&_select]:rounded-[7px] [&_select]:px-2 [&_select]:py-[5px] [&_select]:text-[12.5px]"><Icon name="filter" size={14} /><select data-f="s" value={jr.filt.s} onchange={(e) => setFilt('s', e.currentTarget.value)}><option value="">ทุก Symbol</option>{#each tbl.syms as x}<option value={x}>{x}</option>{/each}</select>
          <select data-f="side" value={jr.filt.side} onchange={(e) => setFilt('side', e.currentTarget.value)}><option value="">Buy + Sell</option><option value="buy">Buy</option><option value="sell">Sell</option></select>
          <select data-f="res" value={jr.filt.res} onchange={(e) => setFilt('res', e.currentTarget.value)}><option value="">ชนะ + แพ้</option><option value="win">ชนะ</option><option value="loss">แพ้</option></select></div></div>
      <div class={TW}><table class={TBL}><thead><tr>{#each [['close', 'ปิดเมื่อ'], ['s', 'Symbol'], ['side', 'ฝั่ง'], ['vol', 'Lot']] as [k, l]}<th data-sort={k} class={cn('cursor-pointer select-none', jr.sort.k === k && 'on text-foreground')} onclick={() => sortBy(k)}>{l}{jr.sort.k === k ? (jr.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>{/each}<th>เข้า → ออก</th>{#each [['dur', 'ถือ'], ['net', 'สุทธิ']] as [k, l]}<th data-sort={k} class={cn('cursor-pointer select-none', jr.sort.k === k && 'on text-foreground')} onclick={() => sortBy(k)}>{l}{jr.sort.k === k ? (jr.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>{/each}</tr></thead><tbody>
      {#each tbl.rows as t}<tr data-pos={t.pos} title="ดูรายละเอียด / บันทึกไม้นี้" class={cn('cursor-pointer', nt.sel === t.pos && 'sel [&>td]:bg-primary/12')} onclick={() => { nt.sel = t.pos; }}><td>{when(t.close!)}</td><td><b>{t.s}</b>{#if noteOf(t.pos)} <span class="jr-noted inline-flex align-middle text-primary" title="มีบันทึก"><Icon name="pencil" size={11} /></span>{/if}{#if t.partial} <small class="muted">แบ่งปิด</small>{/if}</td><td><span class={side(t.side)}>{t.side === 'buy' ? 'Buy' : 'Sell'}</span></td><td>{t.vol.toFixed(2)}</td>
        <td class="px text-muted-foreground">{t.openPrice != null ? +t.openPrice.toFixed(5) : '—'} → {t.closePrice != null ? +t.closePrice.toFixed(5) : '—'}</td><td>{dur(t.duration)}</td><td class={cls(t.net)}><b>{money(t.net)}</b></td></tr>{:else}<tr><td colspan="7" class="muted jr-none p-5! text-center!">ไม่มีรายการ</td></tr>{/each}
      </tbody></table></div>
      <div class="jr-pager mt-2.5 flex items-center justify-between text-[12.5px] text-muted-foreground"><span>{tbl.ts.length} รายการ · รวม <b class={cls(tbl.sum)}>{money(tbl.sum)}</b></span><span class="jr-pg inline-flex items-center gap-2 [&_button]:inline-flex [&_button]:rounded-md [&_button]:p-[3px]"><button data-pg="-1" disabled={!tbl.page} aria-label="ก่อนหน้า" onclick={() => { jr.page = tbl.page - 1; }}><Icon name="chevron-left" size={15} /></button>{tbl.page + 1} / {tbl.pages}<button data-pg="1" disabled={!(tbl.page < tbl.pages - 1)} aria-label="ถัดไป" onclick={() => { jr.page = tbl.page + 1; }}><Icon name="chevron-right" size={15} /></button></span></div></div>{/if}{/if}</div>{/if}
{#if selTrade}<TradeDrawer trade={selTrade} deals={selDeals} {mobile} oncapture={oncapture} onclose={() => { nt.sel = null; }} onchart={(x) => { nt.sel = null; ontrade(x); }} />{/if}
