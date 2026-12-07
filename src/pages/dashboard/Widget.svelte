<script lang="ts">
  import { fmtMoney, usdEquivalent, signCls } from '../../core/money';
  // One dashboard widget: header (drag handle, icon, symbol/name, settings, remove) + its body. The body mounts
  // lazily — only once the widget has been on screen while the dashboard is shown (charts and feeds are costly).
  import { S, store } from '../../state';
  import { renderAlerts } from '../../app/app-data';
  import { NEWS } from '../../app/extras';
  import { HEADLINES } from '../../app/news';
  import { POSITIONS } from '../../app/positions';
  import { accountsNow, accById } from '../../app/accounts';
  import ChartBody from './ChartBody.svelte';
  import { hub, chipInfo } from '../../chart/link';
  import { LINK_COLORS, nextGroup, normGroup } from '../../core/mtf-link';
  import { save } from './model.svelte';
  import BounceBody from './BounceBody.svelte';
  import { IC, svg } from './icons';
  import { dash, mobile, TYPES, tfOf, fx, guessDigits, quote, quoteSyms, sparks, sparkPoints, ago, SESS, localHour, type WidgetCfg } from './model.svelte';

  let { w, onsym }: { w: WidgetCfg; onsym: (sym: string, tf?: number) => void } = $props();
  const T = $derived(TYPES[w.type]);
  let head = $state<{ px: number | null; ch: number | null } | null>(null);
  let seen = $state(false);
  const mounted = $derived(seen);
  // the body is rebuilt when the widget's data source changes (symbol / timeframe / symbol list)
  const bodyKey = $derived(`${w.opts.symbol}|${w.opts.tf}|${w.opts.symbols}|${w.opts.relevant}|${w.opts.acc || ''}`);

  const bodyKeyL = $derived(`${bodyKey}|${!!w.opts.htf}`);   // + the HTF overlay option

  function lazy(node: HTMLElement) {
    const on = () => { if (dash.active && !seen) seen = true; };
    if (!('IntersectionObserver' in window)) { const t = setInterval(() => { if (dash.active) { seen = true; clearInterval(t); } }, 250); return { destroy() { clearInterval(t); } }; }
    const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) on(); }), { root: null, rootMargin: '200px' });
    io.observe(node);
    // when the dashboard becomes active, mount what is already on screen
    const stop = $effect.root(() => { $effect(() => { if (dash.active && !seen) requestAnimationFrame(() => { const r = node.getBoundingClientRect(); if (r.bottom > -200 && r.top < innerHeight + 200) on(); }); }); });
    return { destroy() { io.disconnect(); stop(); } };
  }
  // list widgets: view models recomputed every second (dash.tick) — the data (quotes, news, …) is not reactive
  const vm = $derived.by(() => {
    void dash.tick;
    switch (w.type) {
      case 'quotes': return { rows: quoteSyms(w.opts).map((s) => { const q = quote(s); return { s, q, d: q ? q.digits : guessDigits(s), p: q && q.changePct, sp: sparkPoints(sparks.get(s)) }; }) };
      // a chosen MT5 account (multi-account) or the panel's current view
      case 'positions': return { pos: S.source !== 'mt5' ? null : w.opts.acc ? accountsNow().positions[w.opts.acc] || null : typeof POSITIONS !== 'undefined' && POSITIONS.data ? POSITIONS.data() : null, src: S.source };
      case 'news': return { list: typeof HEADLINES !== 'undefined' && HEADLINES.list ? HEADLINES.list({ relevant: !!w.opts.relevant, limit: 12 }).map((n: any) => ({ ...n, ago: ago(n.time) })) : [] };
      case 'calendar': return { ev: typeof NEWS !== 'undefined' && NEWS.upcoming ? NEWS.upcoming(8) : [] };
      case 'sessions': { const now = new Date(); return { clock: now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }), sess: SESS.map(([n, z, o, c]) => {
        const lh = localHour(z, now), weekend = lh.wd === 'Sat' || lh.wd === 'Sun', open = !weekend && lh.h >= o && lh.h < c;
        const left = open ? c - lh.h : (lh.h < o ? o - lh.h : 24 - lh.h + o), hm = `${Math.floor(left)}:${String(Math.round((left % 1) * 60)).padStart(2, '0')}`;
        return { n, open, pct: open ? ((lh.h - o) / (c - o)) * 100 : 0, txt: weekend ? 'ปิดเสาร์–อาทิตย์' : open ? 'เปิด · ปิดใน ' + hm : 'ปิด · เปิดใน ' + hm };
      }) }; }
      case 'alerts': return { al: [...(S.alerts || [])] };
      default: return {};
    }
  }) as any;
  // link group chip (chart / bounce widgets): none → A → B → C; the widget you link leads (the group takes its symbol)
  const linkG = $derived(normGroup(w.opts.link));
  function cycleLink() {
    const g = nextGroup(w.opts.link); w.opts.link = g || ''; save();
    if (g && w.opts.symbol) hub.send(g, { kind: 'symbol', symbol: w.opts.symbol }, w.id);
  }
  function rmAlert(id: string) { S.alerts = S.alerts.filter((a: { id: unknown }) => String(a.id) !== id); store.set('alerts', S.alerts); if (typeof renderAlerts === 'function') renderAlerts(); dash.tick++; }
  const pctCls = (p: number | null | undefined) => (p == null ? '' : p > 0 ? 'up' : p < 0 ? 'down' : '');
  const C = () => (vm && vm.pos && vm.pos.acct && vm.pos.acct.currency) || 'USD';
  const pnl = (v: number) => fmtMoney(v, C());
  const amt = (v: number | null | undefined) => fmtMoney(v, C(), { sign: false });
  // chart widgets: "fit to screen" → ChartBody listens for pt-fit on its chart element
  function fitBody(e: MouseEvent) { (e.currentTarget as HTMLElement).closest('.wd')?.querySelector('.wd-cv')?.dispatchEvent(new CustomEvent('pt-fit')); }
  import { cn } from '../../lib/utils';
  import { IB } from './ui';
  const EMPTY = 'wd-empty m-0 px-3 py-[18px] text-center leading-relaxed text-muted-foreground';
  const Q = 'wd-q w-full border-collapse tabular-nums [&_th]:sticky [&_th]:top-0 [&_th]:bg-panel [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-right [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_td]:border-t [&_td]:px-2 [&_td]:py-1.5 [&_td]:text-right [&_td]:whitespace-nowrap [&_th:first-child]:text-left [&_td:first-child]:text-left [&_td:last-child]:w-16 [&_td:last-child]:pl-1 [&_tr[data-sym]]:cursor-pointer [&_tr[data-sym]:hover_td]:bg-primary/7';
  const LIST = 'm-0 list-none py-1';
  const TF = 'wd-tf min-w-0 flex-initial truncate rounded-[5px] bg-muted-foreground/15 px-1.5 py-px text-xs text-muted-foreground';
</script>

{#snippet quotesBody()}{#if !vm.rows.length}<p class={EMPTY}>ยังไม่มี symbol — ตั้งค่า widget เพื่อเพิ่ม</p>{:else}<table class={Q}><thead><tr><th>Symbol</th><th>Bid</th><th>Ask</th><th>%</th><th></th></tr></thead><tbody>{#each vm.rows as r}<tr data-sym={r.s} onclick={() => onsym(r.s)}><td><b>{r.s}</b></td><td>{fx(r.q && r.q.bid, r.d)}</td><td>{fx(r.q && r.q.ask, r.d)}</td><td class={r.p > 0 ? 'up' : r.p < 0 ? 'down' : ''}>{r.p == null ? '—' : (r.p >= 0 ? '+' : '') + r.p.toFixed(2)}</td><td>{#if r.sp}<svg width="56" height="20" class={cn('spark ml-auto block', r.sp.up ? 'up text-up' : 'down text-down')}><polyline points={r.sp.pts} fill="none" stroke="currentColor" stroke-width="1.5"/></svg>{:else}<svg width="56" height="20"></svg>{/if}</td></tr>{/each}</tbody></table>{/if}{/snippet}

{#snippet positionsBody()}{#if vm.src !== 'mt5'}<p class={EMPTY}>ใช้ได้เมื่อเลือก MT5 เป็นแหล่งราคา<br><small>อ่านออเดอร์ของคุณอย่างเดียว ส่งออเดอร์ไม่ได้</small></p>{:else if !vm.pos}<p class={EMPTY}>รอข้อมูลบัญชีจาก EA…</p>{:else}{@const a = vm.pos.acct || {}}{@const fl = (vm.pos.positions || []).reduce((s: number, p: any) => s + p.profit + p.swap, 0)}<div class="wd-acct flex gap-4 px-2.5 py-2 text-xs text-muted-foreground [&>span]:flex [&>span]:flex-col [&_b]:text-[14px] [&_b]:text-foreground [&_b]:tabular-nums [&_b.up]:text-up [&_b.down]:text-down [&_small]:text-2xs [&_small]:text-muted-foreground"><span>Balance<b>{amt(a.balance)}</b></span><span>Equity<b>{amt(a.equity)}</b></span><span title="profit + swap ของไม้ที่เปิดอยู่">ลอยตัว<b class={signCls(fl)}>{pnl(fl)}</b>{#if usdEquivalent(fl, C())}<small>{usdEquivalent(fl, C())}</small>{/if}</span></div>
        {#if vm.pos.positions.length}<table class={Q}><tbody>{#each vm.pos.positions as p}<tr data-sym={p.s} onclick={() => onsym(p.s)}><td><b>{p.s}</b></td><td class={p.side === 'buy' ? 'up' : 'down'}>{p.side === 'buy' ? 'Buy' : 'Sell'} {p.vol}</td><td>{p.open}</td><td class={signCls(p.profit + p.swap)}>{pnl(p.profit + p.swap)}{#if !(p.sl > 0)} <small class="wd-nosl rounded-[5px] border border-warn px-1 text-[9.5px] text-warn-fg" title="ไม่ได้ตั้ง Stop Loss">ไม่มี SL</small>{/if}</td></tr>{/each}</tbody></table>{:else}<p class={EMPTY}>ไม่มีโพซิชันเปิดอยู่</p>{/if}{/if}{/snippet}

{#snippet newsBody()}{#if !vm.list.length}<p class={EMPTY}>ยังไม่มีข่าว (กำลังโหลด)</p>{:else}<ul class={cn(LIST, 'wd-news')}>{#each vm.list as n}<li class="border-b px-3 py-[7px]"><a class="block leading-[1.4] text-foreground no-underline hover:text-primary" href={n.link} target="_blank" rel="noopener">{n.title}</a><small class="text-xs text-muted-foreground">{n.source} · {n.ago}</small></li>{/each}</ul>{/if}{/snippet}

{#snippet calendarBody()}{#if !vm.ev.length}<p class={EMPTY}>ไม่มีข่าวสำคัญที่กำลังจะมา</p>{:else}<ul class={cn(LIST, 'wd-cal')}>{#each vm.ev as e}{@const im = String(e.impact || '').toLowerCase()}<li class="grid grid-cols-[8px_44px_34px_1fr] items-center gap-2 border-b px-3 py-1.5"><span class={cn('imp m-0 size-2 rounded-full', im, im === 'high' ? 'bg-down' : im === 'medium' ? 'bg-warn' : 'bg-muted-foreground')}></span><b>{e.when || ''}</b><span class="ccy text-xs text-muted-foreground">{e.ccy || ''}</span><span class="t truncate">{e.title}</span></li>{/each}</ul>{/if}{/snippet}

{#snippet sessionsBody()}<div class="wd-clock px-3 pt-1.5 text-[17px] font-bold tabular-nums">{vm.clock}<small class="ml-2 text-xs font-normal text-muted-foreground">เวลาเครื่อง</small></div><ul class={cn(LIST, 'wd-sess pt-0.5')}>{#each vm.sess as x}<li class={cn('grid grid-cols-[64px_1fr_auto] items-center gap-2.5 px-3 py-0.5 leading-[1.45]', x.open && 'open')}><b class={cn('font-medium', x.open ? 'text-foreground' : 'text-muted-foreground')}>{x.n}</b><span class="bar h-1.5 overflow-hidden rounded-[3px] bg-muted-foreground/18"><i class="block h-full rounded-[3px] bg-up" style="width:{x.pct.toFixed(0)}%"></i></span><small class={cn('whitespace-nowrap text-xs', x.open ? 'text-up' : 'text-muted-foreground')}>{x.txt}</small></li>{/each}</ul>{/snippet}

{#snippet alertsBody()}{#if !vm.al.length}<p class={EMPTY}>ยังไม่มีแจ้งเตือน — ตั้งได้ที่แท็บราคา</p>{:else}<ul class={cn(LIST, 'wd-al')}>{#each vm.al as a}<li class={cn('grid grid-cols-[1fr_auto_auto_24px] items-center gap-2 border-b py-[5px] pr-2 pl-3 tabular-nums', a.fired && 'fired opacity-55')}><b>{a.symbol}</b><span>{a.dir === 'down' ? '≤' : '≥'} {a.price}</span><small class="text-muted-foreground">{a.fired ? 'แจ้งแล้ว' : 'รอ'}</small><button data-slot="button" class={IB} data-rm={a.id} title="ลบ" onclick={() => rmAlert(String(a.id))}>{@html svg(IC.x, 13)}</button></li>{/each}</ul>{/if}{/snippet}

<section class={cn('wd group/wd relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[10px] border bg-panel transition-[box-shadow,border-color] duration-150 hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--line))] [&.flash]:shadow-[0_0_0_2px_var(--accent)] [.editing_&]:border-dashed [.editing_&]:border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] [&_.up]:text-up [&_.down]:text-down', 'wd-' + w.type, dash.dragId === w.id && 'dragging z-50 cursor-grabbing opacity-95 shadow-[0_16px_40px_rgba(0,0,0,.35)] transition-none')} data-id={w.id} style:grid-column="span {mobile ? 12 : w.w}" style:grid-row="span {w.h}" use:lazy><header class="wd-h flex h-[34px] flex-none items-center gap-1.5 border-b pr-1.5 pl-2.5 text-[12.5px]">
        <span class="wd-drag -ml-1 inline-flex flex-none cursor-grab touch-none text-muted-foreground [.dash:not(.editing)_&]:hidden" title="ลากเพื่อย้าย">{@html svg(IC.grip, 14)}</span>
        <span class="wd-ic inline-flex flex-none text-muted-foreground">{@html svg(T.icon, 14)}</span>{#if w.opts.symbol}<button data-slot="button" class="wd-sym min-w-0 flex-initial cursor-pointer truncate text-base font-bold text-foreground hover:text-primary hover:underline" title="เปิดในกราฟหลัก" onclick={() => onsym(w.opts.symbol, w.opts.tf)}>{w.opts.symbol}</button><span class={TF}>{tfOf(w.opts.tf).label}</span>{#if w.type === 'chart' || w.type === 'bounce'}<button data-slot="button" class={cn(IB, 'wd-link w-auto min-w-[22px] gap-0.5 px-1 [&_b]:text-2xs', !!linkG && 'on text-[var(--lk)] shadow-[inset_0_0_0_1px_var(--lk)] hover:text-[var(--lk)]')} data-g={linkG || ''} style:--lk={linkG ? LINK_COLORS[linkG] : null} title={chipInfo(linkG).title} onclick={cycleLink}>{@html svg(IC.link, 12)}{#if linkG}<b>{linkG}</b>{/if}</button>{/if}{#if w.opts.htf}<span class="wd-htf min-w-0 flex-initial truncate rounded-[5px] bg-[#ce93d81f] px-[5px] py-px text-2xs text-[#ce93d8]" title="แสดงโซน/โครงสร้างของ TF ใหญ่ (จาง ๆ)">HTF</span>{/if}{#if w.opts.acc}<span class={TF} title="ข้อมูลจากบัญชี MT5 นี้">{accById(w.opts.acc)?.nickname || w.opts.acc}</span>{/if}<span class="wd-px ml-1 inline-flex min-w-0 flex-initial items-baseline gap-1.5 truncate tabular-nums [&>b]:text-base [&>span]:text-[11.5px]">{#if head}<b>{fx(head.px, guessDigits(w.opts.symbol))}</b><span class={pctCls(head.ch)}>{head.ch == null ? '' : (head.ch >= 0 ? '+' : '') + head.ch.toFixed(2) + '%'}</span>{/if}</span>{:else}<b class="wd-name min-w-0 flex-initial truncate font-semibold">{w.opts.title || T.name}</b>{/if}
        <span class="grow flex-1"></span>
        {#if mobile}<button data-slot="button" class={cn(IB, 'wd-mv [.dash:not(.editing)_&]:hidden')} data-mv="-1" title="เลื่อนขึ้น">{@html svg(IC.up, 14)}</button><button data-slot="button" class={cn(IB, 'wd-mv hidden [.editing_&]:inline-flex')} data-mv="1" title="เลื่อนลง">{@html svg(IC.down, 14)}</button>{/if}
        {#if w.type === 'chart'}<button data-slot="button" class={cn(IB, 'wd-fit')} title="พอดีหน้าจอ" aria-label="พอดีหน้าจอ" onclick={fitBody}>{@html svg(IC.fit, 14)}</button>{/if}
        <button data-slot="button" class={cn(IB, 'wd-set opacity-0 transition-opacity group-hover/wd:opacity-100 mobile:opacity-100 [.editing_&]:opacity-100')} title="ตั้งค่า widget">{@html svg(IC.gear, 14)}</button>
        <button data-slot="button" class={cn(IB, 'wd-rm opacity-0 transition-opacity group-hover/wd:opacity-100 hover:text-down focus-visible:opacity-100 [.editing_&]:opacity-100 [@media(hover:none)]:hidden [@media(hover:none)]:[.editing_&]:inline-flex')} title="ลบ widget">{@html svg(IC.x, 14)}</button>
      </header><div class={cn('wd-b relative min-h-0 flex-1 overflow-auto text-[12.5px] [scrollbar-width:thin] [.editing_&]:pointer-events-none [.editing_&]:opacity-92', w.type === 'chart' && 'overflow-hidden')}>{#if mounted}{#key bodyKeyL}{#if w.type === 'chart'}<ChartBody {w} onhead={(px, ch) => { head = { px, ch }; }} />{:else if w.type === 'bounce'}<BounceBody {w} />{:else if w.type === 'quotes'}{@render quotesBody()}{:else if w.type === 'positions'}{@render positionsBody()}{:else if w.type === 'news'}{@render newsBody()}{:else if w.type === 'calendar'}{@render calendarBody()}{:else if w.type === 'sessions'}{@render sessionsBody()}{:else if w.type === 'alerts'}{@render alertsBody()}{:else if w.type === 'notes'}<textarea data-slot="textarea" class="wd-note size-full resize-none px-3 py-2.5 leading-[1.55] text-foreground" placeholder="แผนวันนี้: รอราคาย่อมาโซน… / ข่าว CPI 19:30 / ไม่เทรดก่อนข่าว" value={store.get('dash.note.' + w.id, '')} oninput={(e) => store.set('dash.note.' + w.id, e.currentTarget.value)}></textarea>{/if}{/key}{/if}</div>{#if !mobile}<span class="wd-rs absolute right-0.5 bottom-0.5 z-[4] inline-flex size-4 cursor-nwse-resize touch-none items-center justify-center text-muted-foreground [.dash:not(.editing)_&]:hidden" title="ลากเพื่อปรับขนาด">{@html svg(IC.resize, 12)}</span>{/if}</section>
