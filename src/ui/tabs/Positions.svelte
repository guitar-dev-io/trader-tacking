<script lang="ts">
  // "ออเดอร์ของฉัน (MT5)" panel in the ราคา tab — the user's MT5 account, positions, pending orders and (optionally)
  // deal history. Read-only by default. When the user turned trading on (Settings → การเชื่อมต่อ) each row gets a
  // checkbox and a bulk bar closes / sets SL+TP for the ticked rows; those buttons only open the confirmation window
  // (app/trading.ts), nothing is sent from here. positions.ts owns the data and pushes a snapshot into `posView`.
  // Styled with Tailwind + shadcn-svelte (src/lib/components/ui). The pos-* / risk-* class names and data-* attributes
  // stay: the UI tests (tests/ui) and positions.ts select on them.
  import Icon from '../Icon.svelte';
  import { posView } from './positions-view';
  import { conn } from '../../state';
  import { fmtMoney, creditOf, realEquity, usdEquivalent, fmtPct, signCls } from '../../core/money';
  import RiskBar from '../risk/RiskBar.svelte';
  import { ui } from '../registry';
  import { tradeCfg, tradeSel } from '../trade/trade-store';
  import { cn } from '../../lib/utils';
  import { Badge, type BadgeVariant } from '../../lib/components/ui/badge';
  import { Button } from '../../lib/components/ui/button';
  import { Checkbox } from '../../lib/components/ui/checkbox';
  import { Input } from '../../lib/components/ui/input';
  import { Label } from '../../lib/components/ui/label';
  import { NativeSelect } from '../../lib/components/ui/native-select';
  import * as Table from '../../lib/components/ui/table';

  let { onRow, onOpt, onAcc }: { onRow: (sym: string) => void; onOpt: (k: 'onChart' | 'hist' | 'days', v: boolean | number) => void; onAcc?: (id: string) => void } = $props();
  const ORD: Record<string, string> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop', buy_stop_limit: 'Buy Stop Limit', sell_stop_limit: 'Sell Stop Limit' };
  /** the legacy up/down class (tests, other CSS) plus its Tailwind colour */
  const cls = (x: number | null | undefined) => { const c = signCls(x); return c === 'up' ? 'up text-up' : c === 'down' ? 'down text-down' : c; };
  const side = (s: string) => (s === 'buy' ? 'up text-up' : 'down text-down');

  const v = $derived($posView);
  // trading UI: only while the main process says trading is on for the shown account
  const tOn = $derived(!!$tradeCfg && $tradeCfg.enabled && !!v.trade);
  const sel = $derived(new Set($tradeSel));
  const allT = $derived(v.data ? [...v.data.positions.map((p: any) => p.ticket), ...v.data.orders.map((o: any) => o.ticket)] : []);
  const syms = $derived(v.data ? [...new Set([...v.data.positions, ...v.data.orders].map((x: any) => x.s))] as string[] : []);
  let bsl = $state(''), btp = $state(''), bmode: 'abs' | 'pts' = $state('abs');
  const flip = (t: number) => tradeSel.update((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t]));
  const pickSym = (sym: string) => { if (sym) tradeSel.set([...v.data.positions, ...v.data.orders].filter((x: any) => x.s === sym).map((x: any) => x.ticket)); };
  /** state badge: read-only until trading is on; then DEMO / LIVE of the shown account */
  const mode = $derived(!tOn ? { k: 'ro', t: 'อ่านอย่างเดียว', tip: $tradeCfg && !$tradeCfg.enabled ? 'การส่งออเดอร์ปิดอยู่ — เปิดได้ที่ ตั้งค่า → การเชื่อมต่อ' : 'แอปนี้อ่านอย่างเดียว ส่ง/แก้/ปิดออเดอร์ไม่ได้' }
    : v.trade!.demo ? { k: 'demo', t: 'ส่งออเดอร์ได้: DEMO', tip: 'บัญชีทดลอง — ทุกคำสั่งต้องยืนยันก่อนส่ง' }
    : $tradeCfg!.live ? { k: 'live', t: 'ส่งออเดอร์ได้: LIVE', tip: 'บัญชีจริง — ต้องพิมพ์ LIVE ยืนยันทุกครั้ง' }
    : { k: 'locked', t: 'บัญชีจริง: ล็อก', tip: 'บัญชีนี้เป็นบัญชีจริง ยังไม่ได้อนุญาตในตั้งค่า' });
  const MODE_BADGE: Record<string, BadgeVariant> = { ro: 'outline', demo: 'warn', live: 'destructive', locked: 'down' };
  const C = $derived((v.m && v.m.cur) || (v.data && v.data.acct && v.data.acct.currency) || 'USD');
  const money = (x: number | null | undefined, sign = true) => fmtMoney(x, C, { sign });
  const eq = (x: number | null | undefined, sign = true) => usdEquivalent(x, C, { sign });
  const row = (t: number) => (v.m ? v.m.rows.find((r: any) => r.ticket === t) : null);
  /** badge for a position/order that crosses one of the user's own risk rules (title = the rule messages) */
  const RK_TXT: Record<string, string> = { violation: 'เกินกฎ', warning: 'ใกล้กฎ' };
  const RK_CLS: Record<string, string> = { violation: 'border-down bg-down/12 text-down', warning: 'border-warn bg-warn/12 text-warn' };
  const CR_TIP = 'เครดิต/โบนัสจากโบรกเกอร์ — ใช้เป็นเงินเทรดได้ แต่ถอนไม่ได้ · รวมอยู่ใน Equity ไม่รวมใน Balance · % ความเสี่ยงคิดจาก Balance';
  const FL_TIP = 'กำไร/ขาดทุนลอยตัวตาม MT5 = profit + swap (ค่าคอมมิชชันตอนเปิดไม้ถูกหักไปจาก Balance แล้ว)';
  const a = $derived((v.data && v.data.acct) || {});
  const hist = $derived.by(() => {
    if (!v.deals) return null;
    const closed = v.deals.filter((x: any) => x.entry === 'out' || x.entry === 'inout' || x.entry === 'outby');
    const net = closed.reduce((s: number, x: any) => s + x.profit + x.commission + x.swap, 0) + v.deals.filter((x: any) => x.entry === 'in').reduce((s: number, x: any) => s + x.commission, 0);
    const win = closed.filter((x: any) => x.profit + x.commission + x.swap > 0).length;
    return { closed, net, wr: closed.length ? Math.round((win / closed.length) * 100) : 0, days: byDay(v.deals, closed) };
  });
  /** closed deals grouped by local calendar day, newest day first; a day's net also takes the entry commissions paid that day
   *  (same rule as the total above, so the day nets add up to it) */
  const dayKey = (t: number) => { const d = new Date(t * 1000); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  function byDay(all: any[], closed: any[]) {
    const m = new Map<number, { key: number; t: number; rows: any[]; net: number; win: number }>();
    const get = (t: number) => { const k = dayKey(t); let g = m.get(k); if (!g) m.set(k, (g = { key: k, t, rows: [], net: 0, win: 0 })); return g; };
    for (const x of closed) { const g = get(x.time), n = x.profit + x.commission + x.swap; g.rows.push(x); g.net += n; if (n > 0) g.win++; }
    for (const x of all) if (x.entry === 'in' && x.commission) get(x.time).net += x.commission;
    return [...m.values()].sort((a, b) => b.key - a.key).map((g) => ({ ...g, rows: g.rows.slice().reverse(), wr: g.rows.length ? Math.round((g.win / g.rows.length) * 100) : 0 }));
  }
  const dayName = (t: number) => {
    const k = dayKey(t), now = Date.now() / 1000;
    if (k === dayKey(now)) return 'วันนี้';
    if (k === dayKey(now - 86400)) return 'เมื่อวาน';
    return new Date(t * 1000).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  /** which days are open: the newest day starts open, the others closed; the user's clicks win */
  let dayOpen: Record<number, boolean> = $state({});
  const isOpen = (k: number, i: number) => dayOpen[k] ?? i === 0;

  // shared looks
  /** a figure: small muted label, the value in <b>, a note in <small> (pos-acct / pos-risk) */
  const STAT = 'flex min-w-0 flex-col text-2xs text-muted-foreground [&>b]:text-foreground [&>b]:font-semibold [&>b]:tabular-nums [&>small]:text-2xs [&>small]:leading-snug [&>small]:tabular-nums [&>b.up]:text-up [&>b.down]:text-down';
  /** one tile of the risk grid */
  const TILE = 'rounded-lg border bg-muted px-2.5 py-2 [&>b]:my-px [&>b]:text-sm [&>b.up]:bg-up/14 [&>b.down]:bg-down/14 [&>b.up]:-ml-1.5 [&>b.down]:-ml-1.5 [&>b.up]:self-start [&>b.down]:self-start [&>b.up]:rounded-sm [&>b.down]:rounded-sm [&>b.up]:px-1.5 [&>b.down]:px-1.5';
  /** the positions / history tables: right-aligned last column, notes under a value, the chart's symbol marked */
  const TBL = 'pos-t text-xs [&_td:last-child]:text-right [&_td_small]:block [&_td_small]:text-2xs [&_td_small]:text-muted-foreground [&_tr.cur>td:first-child]:shadow-[inset_2px_0_0_var(--accent)] [&_tr.cur>td:first-child]:pl-2';
  const ROW = 'cursor-pointer border-b-0 border-t border-border/70 hover:bg-primary/8';
  const CELL = 'px-1 py-1.5';
  /** small inline flag next to a symbol */
  const FLAG = 'ml-1.5 inline-flex rounded-sm border px-1 align-[1px] text-2xs leading-[15px]';
  const EMPTY = 'flex items-start gap-2.5 rounded-lg border border-dashed bg-muted/60 px-3 py-2.5 text-muted-foreground';
</script>

<div class="pos-h mb-2.5 flex items-center gap-1.5 border-b pb-2 [&>.ic]:text-muted-foreground">
  <Icon name="wallet" size={15} /><b class="mr-auto text-base font-semibold text-foreground">ออเดอร์ของฉัน (MT5)</b>
  <Badge variant={MODE_BADGE[mode.k]} class="pos-ro" data-mode={mode.k} title={mode.tip}><Icon name={mode.k === 'ro' || mode.k === 'locked' ? 'lock' : 'lock-open'} size={11} />{mode.t}</Badge>
  {#if v.data}<Badge variant={a.demo ? 'warn' : 'up'} class="pos-acc {a.demo ? 'demo' : 'real'} font-semibold tracking-wide">{a.demo ? 'DEMO' : 'REAL'}</Badge>{/if}
</div>
{#if v.acc}<div class="pos-accsel mb-2"><Label class="text-muted-foreground">บัญชี <NativeSelect data-o="acc" value={v.acc.sel} wrapClass="min-w-0 flex-1" class="h-7 text-xs text-foreground" onchange={(e) => onAcc && onAcc((e.currentTarget as HTMLSelectElement).value)}>
  <option value="">อัตโนมัติ (บัญชีหลัก)</option><option value="all">ทุกบัญชีรวมกัน</option>{#each v.acc.list as x (x.id)}<option value={x.id}>{x.label}</option>{/each}</NativeSelect></Label></div>{/if}
{#if v.acc && v.acc.all}{@const A = v.acc.all}
  <div class="pos-all" data-view="all">
    <Table.Root wrap={false} class="{TBL} pos-accs">
      <Table.Header><Table.Row class="hover:bg-transparent"><Table.Head class="px-1">บัญชี</Table.Head><Table.Head class="px-1">Balance</Table.Head><Table.Head class="px-1">Equity</Table.Head><Table.Head class="px-1">ลอยตัว</Table.Head><Table.Head class="px-1 text-right">ไม้</Table.Head></Table.Row></Table.Header>
      <Table.Body>
        {#each A.rows as r (r.id)}<Table.Row data-acc={r.id} class={ROW}><Table.Cell class={CELL}>{r.label}{#if r.credit}<small title={CR_TIP}>เครดิต/โบนัส {fmtMoney(r.credit, r.currency, { sign: false })}</small>{/if}</Table.Cell>{#if r.has}<Table.Cell class={CELL}>{fmtMoney(r.balance, r.currency, { sign: false })}</Table.Cell><Table.Cell class={CELL}>{fmtMoney(r.equity, r.currency, { sign: false })}</Table.Cell><Table.Cell class="{CELL} {cls(r.floating)}">{fmtMoney(r.floating, r.currency)}</Table.Cell><Table.Cell class={CELL}>{r.positions}</Table.Cell>{:else}<Table.Cell colspan={4} class="{CELL} text-muted-foreground">ยังไม่มีข้อมูลจาก EA</Table.Cell>{/if}</Table.Row>{/each}
      </Table.Body>
    </Table.Root>
    <div class="pos-tot my-2 flex flex-col gap-1 rounded-lg border bg-muted px-2.5 py-2 text-xs" title="บัญชีเซ็นต์ (USC) แปลงเป็น USD (100 USC = 1 USD) · สกุลอื่นแยกบรรทัด ไม่แปลงอัตราแลกเปลี่ยน">
      {#each A.totals as t (t.currency)}<div data-cur={t.currency}><b>รวม {t.currency}</b> · Balance {fmtMoney(t.balance, t.currency, { sign: false })} · Equity {fmtMoney(t.equity, t.currency, { sign: false })}{#if t.credit} (รวมเครดิต/โบนัส {fmtMoney(t.credit, t.currency, { sign: false })}){/if} · ลอยตัว <span class={cls(t.floating)}>{fmtMoney(t.floating, t.currency)}</span><small class="text-muted-foreground"> · {t.accounts} บัญชี{t.fromCent ? ` (รวม USC ${t.fromCent} บัญชี แปลงเป็น USD)` : ''}</small></div>{/each}
      {#if A.totals.length > 1}<small class="text-muted-foreground">สกุลเงินต่างกันแสดงแยกกัน — แอปไม่เดาอัตราแลกเปลี่ยน</small>{/if}
    </div>
    {#if A.positions.length}<Table.Root wrap={false} class={TBL}><Table.Body>{#each A.positions as p (p.acc + ':' + p.ticket)}<Table.Row data-s={p.s} data-acc={p.acc} class={cn(ROW, v.same(p.s) && 'cur')} onclick={() => onRow(p.s)}><Table.Cell class={CELL}>{p.s}<small>{p.accName}</small></Table.Cell><Table.Cell class="{CELL} {side(p.side)}">{p.side === 'buy' ? 'Buy' : 'Sell'} {p.vol}</Table.Cell><Table.Cell class={CELL}>{p.open}<small>→ {p.price}</small></Table.Cell><Table.Cell class="{CELL} {cls(p.profit + p.swap)}">{fmtMoney(p.profit + p.swap, p.cur)}</Table.Cell></Table.Row>{/each}</Table.Body></Table.Root>
    {:else}<p class="pos-empty my-1 text-muted-foreground">ไม่มีออเดอร์เปิดอยู่ในทุกบัญชี</p>{/if}
  </div>
{:else}
{#if !v.data}
  {@const why = !v.mt5.connected ? 'off' : v.mt5.eaVersion && v.mt5.eaVersion < 2 ? 'old' : 'wait'}
  <div class={cn('pos-nodata mb-2 [&>.ic]:mt-px [&>.ic]:flex-none', EMPTY, why === 'old' && '[&>.ic]:text-warn')} data-why={why} role="status">
    <Icon name={why === 'wait' ? 'hourglass' : 'plug'} size={18} />
    <div><b class="text-sm text-foreground">ยังไม่มีข้อมูลบัญชีจาก MT5</b>
      <p class="my-1 leading-relaxed">{why === 'off' ? 'EA ใน MT5 ยังไม่ได้เชื่อมต่อ — เปิด MT5 แล้วลาก EA PriceTrackerBridge ลงกราฟ (หรือกด "เปิด MT5 พร้อม EA" ในคู่มือ)' : why === 'old' ? 'EA ใน MT5 เป็นรุ่นเก่า — กด "เปิด MT5 พร้อม EA" ในคู่มือ หรือติดตั้ง EA ใหม่ เพื่อดูออเดอร์ของคุณ' : 'เชื่อมต่อ EA แล้ว กำลังอ่านข้อมูลบัญชี…'}</p>
      <small class="block text-2xs leading-snug">Balance, Equity, กำไร/ขาดทุน และเงินที่ SL/TP จะแสดงเมื่อ EA ส่งข้อมูลบัญชีมา (ตอนนี้ไม่ใช่ 0 แต่ยังไม่รู้)</small></div>
  </div>
{:else}
  {@const t = v.m && v.m.t}
  {@const cr = creditOf(a)}
  {@const fl = t ? t.floating : (a.equity || 0) - (a.balance || 0) - cr}
  {#if $conn.mt5 && $conn.mt5.connected === false}<div class="pos-stale mb-2 flex items-center gap-1.5 rounded-md bg-warn-bg px-2.5 py-1.5 text-xs text-warn-fg" role="status" data-stale="1" title="ตัวเลขเงิน ความเสี่ยง และการแจ้งเตือนใช้ข้อมูลล่าสุดจาก MT5 เท่านั้น — ไม่ใช้ราคาอ้างอิง"><Icon name="triangle-alert" size={13} /> ข้อมูลล่าสุดจาก MT5 (ค้าง) — MT5 ไม่ได้เชื่อมต่อ</div>{/if}
  <div class="pos-acct mb-2.5 flex flex-wrap items-start gap-x-5 gap-y-1.5 [&>span>b]:mt-px [&>span>b]:text-lg [&>span>b]:leading-tight">
    <span class={STAT}>Balance<b>{money(a.balance, false)}</b>{#if eq(a.balance, false)}<small>{eq(a.balance, false)}</small>{/if}</span>
    <span class={STAT}>Equity<b>{money(a.equity, false)}</b>{#if eq(a.equity, false)}<small>{eq(a.equity, false)}</small>{/if}</span>
    <span class={STAT} title={FL_TIP}>ลอยตัว<b class={cls(fl)}>{money(fl)}</b>{#if eq(fl)}<small>{eq(fl)}</small>{/if}</span>
    {#if cr}<span class="pos-credit {STAT}" title={CR_TIP + ' · เงินจริง (Equity − เครดิต) = ' + money(realEquity(a), false)}>เครดิต/โบนัส<b>{money(cr, false)}</b><small>ถอนไม่ได้{eq(cr, false) ? ' · ' + eq(cr, false) : ''}</small></span>{/if}
    <small class="pos-cur ml-auto rounded-full border px-2 py-px text-2xs text-muted-foreground">{C}{a.leverage ? ' · 1:' + a.leverage : ''}</small>
  </div>
  {#if t}<div class="pos-risk mb-2.5 grid grid-cols-2 gap-1.5 [&>span:last-child:nth-child(odd)]:col-span-2">
    <span class="pos-margin {STAT} {TILE}" title="Margin ที่ใช้อยู่ · Margin level = Equity ÷ Margin">Margin<b>{money(t.margin, false)}</b><small>{t.marginLevel != null ? 'level ' + t.marginLevel.toFixed(0) + '%' : 'ไม่มีไม้เปิด'}</small></span>
    <span class="pos-free {STAT} {TILE}" title="Free margin = Equity − Margin">Free margin<b>{money(t.free, false)}</b>{#if eq(t.free, false)}<small>{eq(t.free, false)}</small>{/if}</span>
    <span class="pos-today {STAT} {TILE}" title="กำไร/ขาดทุนที่ปิดแล้ววันนี้ (รวมค่าคอม + swap ไม่รวมฝาก/ถอน)">ปิดแล้ววันนี้<b class={cls(v.m.todayRealized)}>{v.m.todayRealized != null ? money(v.m.todayRealized) : '—'}</b><small>{v.m.today != null ? 'รวมลอยตัว ' + money(v.m.today) : 'กำลังอ่านประวัติ…'}</small></span>
    {#if v.data.positions.length}<span class="pos-sl {STAT} {TILE}" title="ถ้าทุกไม้โดน SL พร้อมกัน (เฉพาะไม้ที่ตั้ง SL)">ถ้าโดน SL ทั้งหมด<b class={cls(t.risk)}>{money(t.risk)}</b><small>{t.riskPct != null ? fmtPct(t.riskPct) + ' ของ Balance' : ''}{t.noSL ? ` · ${t.noSL} ไม้ไม่มี SL` : ''}</small></span>
    <span class="{STAT} {TILE}" title="ถ้าทุกไม้ถึง TP (เฉพาะไม้ที่ตั้ง TP)">ถ้าถึง TP ทั้งหมด<b class={cls(t.reward)}>{money(t.reward)}</b><small>{t.noTP ? `${t.noTP} ไม้ไม่มี TP` : ''}</small></span>{/if}
  </div>{/if}
  {#if v.m && v.m.risk}<RiskBar risk={v.m.risk} />{/if}
  {#if v.data.positions.length || v.data.orders.length}
    {#if tOn}
      <div class="pos-bulk mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border bg-muted px-2 py-1.5" data-bulk>
        <Label class="chk"><Checkbox data-o="selall" aria-label="เลือกทั้งหมด" checked={allT.length > 0 && sel.size === allT.length} onchange={(e) => tradeSel.set((e.currentTarget as HTMLInputElement).checked ? allT : [])} /> ทั้งหมด</Label>
        <NativeSelect data-o="selsym" aria-label="เลือกตาม symbol" class="h-6 text-xs" onchange={(e) => { pickSym((e.currentTarget as HTMLSelectElement).value); (e.currentTarget as HTMLSelectElement).value = ''; }}><option value="">เลือกตาม symbol…</option>{#each syms as sy}<option value={sy}>{sy}</option>{/each}</NativeSelect>
        <span class="text-xs text-muted-foreground" data-sel-count>เลือก {sel.size}</span>
        <span class="ml-auto flex gap-1">
          <Button size="xs" variant="outline" data-act="close-sel" disabled={!sel.size} onclick={() => ui.trading?.closeSelected()}>ปิดที่เลือก</Button>
          <Button size="xs" variant="destructive" data-act="close-all" disabled={!v.data.positions.length} onclick={() => ui.trading?.closeAll()}>ปิดทั้งหมด</Button>
        </span>
        <span class="pos-bulk-sltp flex w-full flex-wrap items-center gap-1 border-t pt-1.5 text-xs text-muted-foreground">SL <Input data-o="bsl" type="text" inputmode="decimal" placeholder="คงเดิม" aria-label="SL ใหม่" class="h-6 w-[74px] text-xs" bind:value={bsl} /> TP <Input data-o="btp" type="text" inputmode="decimal" placeholder="คงเดิม" aria-label="TP ใหม่" class="h-6 w-[74px] text-xs" bind:value={btp} />
          <NativeSelect data-o="bmode" aria-label="หน่วย SL/TP" class="h-6 text-xs" bind:value={bmode}><option value="abs">ราคา</option><option value="pts">points จากราคาเปิด</option></NativeSelect>
          <Button size="xs" variant="secondary" data-act="sltp-sel" disabled={!sel.size} title="ช่องว่าง = คงค่าเดิม · 0 = ลบ SL/TP" onclick={() => ui.trading?.setSltp({ sl: bsl, tp: btp, mode: bmode })}>ตั้ง TP/SL ที่เลือก</Button></span>
      </div>
    {/if}
    <Table.Root wrap={false} class={TBL}><Table.Body>
      {#each v.data.positions as p}{@const r = row(p.ticket)}<Table.Row data-s={p.s} data-ticket={p.ticket} class={cn(ROW, v.same(p.s) && 'cur')} onclick={() => onRow(p.s)}>{#if tOn}<Table.Cell class="pos-sel w-[22px] px-1"><Checkbox data-sel={p.ticket} aria-label={`เลือก ${p.s} #${p.ticket}`} checked={sel.has(p.ticket)} onclick={(e) => e.stopPropagation()} onchange={() => flip(p.ticket)} /></Table.Cell>{/if}<Table.Cell class="{CELL} font-medium">{p.s}{#if r && r.noSL}<span class="pos-nosl {FLAG} border-warn bg-warn-bg text-warn-fg" title="ไม้นี้ไม่ได้ตั้ง Stop Loss — ความเสี่ยงไม่จำกัด">ไม่มี SL</span>{/if}{#if r && r.rk}<span class="pos-rk {r.rk.level} {FLAG} {RK_CLS[r.rk.level] || ''} cursor-help" data-rk={r.rk.level} title={r.rk.msgs.join('\n')}>{RK_TXT[r.rk.level] || 'กฎ'}</span>{/if}</Table.Cell>
        <Table.Cell class="{CELL} {side(p.side)}">{p.side === 'buy' ? 'Buy' : 'Sell'} {p.vol}</Table.Cell><Table.Cell class={CELL}>{p.open}<small>→ {p.price}{r && r.pts != null ? ` · ${r.pts.toLocaleString('en-US')} pts` : ''}</small></Table.Cell>
        <Table.Cell class="{CELL} font-medium {cls(p.profit + p.swap)}" title={FL_TIP}>{money(p.profit + p.swap)}{#if r && (r.sl != null || r.tp != null)}<small class="pos-sltp font-normal [&>span+span]:before:content-['_·_']">{#if r.sl != null}<span data-k="sl">SL {money(r.sl)}{r.slPct != null ? ` (${fmtPct(r.slPct, 2)})` : ''}</span>{/if}{#if r.tp != null}<span data-k="tp">TP {money(r.tp)}</span>{/if}</small>{/if}</Table.Cell></Table.Row>{/each}
      {#each (v.m && v.m.groups) || [] as g}<Table.Row class="pos-sub cursor-default border-b-0 border-t border-dashed text-2xs text-muted-foreground hover:bg-transparent [&>td:last-child]:font-semibold" data-sub={g.sym}>{#if tOn}<Table.Cell class="px-1"></Table.Cell>{/if}<Table.Cell class={CELL}>รวม {g.sym}</Table.Cell><Table.Cell class={CELL}>{g.n} ไม้ · {g.lots} lot</Table.Cell><Table.Cell class={CELL}>{g.be != null ? 'คุ้มทุน ' + g.be.toFixed(2) : 'hedge เท่ากัน'}</Table.Cell><Table.Cell class="{CELL} {cls(g.floating)}">{money(g.floating)}</Table.Cell></Table.Row>{/each}
      {#each v.data.orders as o}{@const ork = v.m && v.m.orderRk ? v.m.orderRk[o.ticket] : null}<Table.Row data-s={o.s} data-ticket={o.ticket} class={cn(ROW, v.same(o.s) && 'cur')} onclick={() => onRow(o.s)}>{#if tOn}<Table.Cell class="pos-sel w-[22px] px-1"><Checkbox data-sel={o.ticket} aria-label={`เลือก ${o.s} #${o.ticket}`} checked={sel.has(o.ticket)} onclick={(e) => e.stopPropagation()} onchange={() => flip(o.ticket)} /></Table.Cell>{/if}<Table.Cell class="{CELL} font-medium">{o.s}{#if ork}<span class="pos-rk {ork.level} {FLAG} {RK_CLS[ork.level] || ''} cursor-help" data-rk={ork.level} title={ork.msgs.join('\n')}>{RK_TXT[ork.level] || 'กฎ'}</span>{/if}</Table.Cell><Table.Cell class={CELL}>{ORD[o.type] || o.type} {o.vol}</Table.Cell><Table.Cell class={CELL}>{o.price}</Table.Cell><Table.Cell class="{CELL} text-muted-foreground"><Badge variant="outline">รอ</Badge></Table.Cell></Table.Row>{/each}
    </Table.Body></Table.Root>
  {:else}<p class="pos-empty mb-2 text-muted-foreground">ไม่มีออเดอร์เปิดอยู่</p>{/if}
{/if}
{/if}
<div class="pos-opts mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-2">
  <Label class="chk text-text-2"><Checkbox data-o="onChart" checked={v.opt.onChart} onchange={(e) => onOpt('onChart', (e.currentTarget as HTMLInputElement).checked)} /> เส้นบนกราฟ</Label>
  <Label class="chk text-text-2"><Checkbox data-o="hist" checked={v.opt.hist} onchange={(e) => onOpt('hist', (e.currentTarget as HTMLInputElement).checked)} /> ประวัติ</Label>
  {#if v.opt.hist}<NativeSelect data-o="days" value={v.opt.days} wrapClass="ml-auto" class="h-7 min-w-[76px] text-xs" onchange={(e) => onOpt('days', +(e.currentTarget as HTMLSelectElement).value)}>{#each [1, 7, 30, 90] as n}<option value={n}>{n} วัน</option>{/each}</NativeSelect>{/if}
</div>
{#if hist}
  <div class="pos-hist mt-2">{#if hist.closed.length}<div class="pos-sum mb-2 text-muted-foreground tabular-nums [&_b]:text-foreground [&_b.up]:text-up [&_b.down]:text-down">ปิดไป <b>{hist.closed.length}</b> ครั้ง · ชนะ <b>{hist.wr}%</b> · สุทธิ <b class={cls(hist.net)}>{money(hist.net)}</b>{#if eq(hist.net)} <small>{eq(hist.net)}</small>{/if}</div>{/if}
    {#if hist.days.length}<Table.Root wrap={false} class="{TBL} pos-days"><Table.Body>{#each hist.days as d, i (d.key)}{@const open = isOpen(d.key, i)}
      <Table.Row class="pos-day cursor-pointer border-b-0 border-t bg-muted font-semibold hover:bg-hover" data-day={d.key} aria-expanded={open} onclick={() => (dayOpen[d.key] = !open)}><Table.Cell class="{CELL} [&>.ic]:text-muted-foreground"><Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} /> {dayName(d.t)}</Table.Cell><Table.Cell colspan={2} class="{CELL} font-normal text-muted-foreground">{d.rows.length ? `ปิด ${d.rows.length} ครั้ง · ชนะ ${d.wr}%` : 'ไม่มีไม้ที่ปิด'}</Table.Cell><Table.Cell class="{CELL} {cls(d.net)}" title="กำไรสุทธิของวันนั้น =profit + ค่าคอม + swap ของไม้ที่ปิดในวัน (รวมค่าคอมตอนเปิดไม้ของวันนั้น)">{money(d.net)}</Table.Cell></Table.Row>
      {#if open}{#each d.rows as x}<Table.Row class="pos-dayrow {ROW}" data-s={x.s} onclick={() => onRow(x.s)}><Table.Cell class="{CELL} pl-[18px] text-muted-foreground">{hhmm(x.time)}</Table.Cell><Table.Cell class={CELL}>{x.s}</Table.Cell><Table.Cell class="{CELL} {side(x.side === 'sell' ? 'buy' : 'sell')}">{x.side === 'sell' ? 'ปิด Buy' : 'ปิด Sell'} {x.vol}</Table.Cell><Table.Cell class="{CELL} {cls(x.profit + x.commission + x.swap)}" title="กำไรสุทธิ = profit + ค่าคอม + swap">{money(x.profit + x.commission + x.swap)}</Table.Cell></Table.Row>{/each}{/if}
    {/each}</Table.Body></Table.Root>
    {:else}<div class="pos-hempty {EMPTY} [&>.ic]:mt-px [&>.ic]:flex-none" data-empty="hist" role="status"><Icon name="clock" size={16} /><div><b class="block text-sm font-medium text-text-2">ยังไม่มีออเดอร์ที่ปิดใน {v.opt.days} วันล่าสุด</b><small class="mt-0.5 block text-2xs leading-snug">สถิติชนะ/แพ้และกำไรสุทธิจะแสดงเมื่อมีการปิดออเดอร์</small></div></div>{/if}</div>
{/if}
