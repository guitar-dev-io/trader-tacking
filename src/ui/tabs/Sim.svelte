<script lang="ts">
  import { PANEL_H } from '../../ui/chrome/panel';
  // Paper-trading panel (simulated orders on live or replay data). learn.ts SIM owns the account; this only renders
  // the snapshot and calls back. Same ids/data-attributes as the old HTML (tests + muscle memory).
  import { simView } from './practice-view';
  import { cn } from '../../lib/utils';
  import { Button } from '../../lib/components/ui/button';
  import { Input } from '../../lib/components/ui/input';
  import { NativeSelect } from '../../lib/components/ui/native-select';
  import * as Table from '../../lib/components/ui/table';
  let { api }: { api: any } = $props();
  const v = $derived($simView);
  let armed = $state(false);
  const set = (k: string, val: any) => api.setTicket(k, val);
  const val = (e: Event) => (e.currentTarget as HTMLInputElement).value;
  function placeOnce(e: MouseEvent) {
    const b = e.currentTarget as HTMLButtonElement; if (b.disabled) return;
    b.disabled = true; setTimeout(() => { b.disabled = false; }, 800);   // one order per click
    api.place();
  }
  function reset() { if (!armed) { armed = true; return; } armed = false; api.reset(); }

  // looks (Tailwind)
  const SEG_BTN = 'h-7 flex-1 rounded-[5px] px-2 text-sm text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground';
  const FIELD = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
  const H4 = 'mt-4 mb-2 flex items-center gap-2 text-sm font-semibold text-foreground';
  const SUM = 'sum grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1 rounded-lg border bg-muted px-2.5 py-2 tabular-nums [&>span]:text-muted-foreground [&>b]:text-right [&>b.up]:text-up [&>b.down]:text-down';
  const TBL = 'stat text-xs [&_td]:text-right [&_td:first-child]:text-left [&_th]:text-right [&_th:first-child]:text-left [&_td.up]:text-up [&_td.down]:text-down';
  const TR = 'border-b-0 border-t border-border/70';
  const TD = 'px-1 py-1';
</script>

{#if v}
  <div class={PANEL_H}>บัญชีจำลอง · {v.mode === 'replay' ? 'Replay' : 'ราคาสด'}</div>
  <div class={SUM}><span>เงินทุน</span><b>{v.balance}</b><span>กำไร/ขาดทุนที่เปิดอยู่</span><b id="sim-open" class={v.open >= 0 ? 'up' : 'down'}>{v.openS}</b><span>Equity</span><b id="sim-eq">{v.eq}</b></div>
  <h4 class={H4}>ส่งคำสั่ง (จำลอง)</h4>
  <div class="seg flex w-full rounded-md border bg-muted p-0.5"><Button variant="ghost" data-t="side" data-v="1" class={cn(SEG_BTN, v.ticket.side === 1 && 'on buy bg-up text-white hover:bg-up hover:text-white')} onclick={() => set('side', 1)}>▲ Buy</Button><Button variant="ghost" data-t="side" data-v="-1" class={cn(SEG_BTN, v.ticket.side === -1 && 'on sell bg-down text-white hover:bg-down hover:text-white')} onclick={() => set('side', -1)}>▼ Sell</Button></div>
  <div class="mt-2 grid grid-cols-2 gap-2">
    <label class={FIELD}>ประเภท<NativeSelect data-k="type" value={v.ticket.type} wrapClass="w-full" class="text-foreground" onchange={(e) => set('type', val(e))}><option value="market">Market</option><option value="limit">Limit</option><option value="stop">Stop</option></NativeSelect></label>
    <label class={FIELD}>ราคา (คำสั่งรอ)<Input data-k="price" type="number" step="any" value={v.ticket.price} disabled={v.ticket.type === 'market'} onchange={(e) => set('price', val(e))} /></label>
    <label class={FIELD}>Lot<Input data-k="lot" type="number" step="0.01" min="0.01" value={v.ticket.lot} onchange={(e) => set('lot', val(e))} /></label>
    <label class={FIELD}>เหตุผล (แท็ก)<NativeSelect data-k="tag" value={v.ticket.tag} wrapClass="w-full" class="text-foreground" onchange={(e) => set('tag', val(e))}>{#each v.tags as [k, t]}<option value={k}>{t}</option>{/each}</NativeSelect></label>
    <label class={FIELD}>SL<Input data-k="sl" type="number" step="any" value={v.ticket.sl} onchange={(e) => set('sl', val(e))} /></label>
    <label class={FIELD}>TP<Input data-k="tp" type="number" step="any" value={v.ticket.tp} onchange={(e) => set('tp', val(e))} /></label>
  </div>
  <label class="note mt-2 {FIELD}">บันทึก (ทำไมถึงเข้า)<Input data-k="note" value={v.ticket.note} placeholder="เช่น ย่อมาแตะ HL + BE ที่โซน H1" onchange={(e) => set('note', val(e))} /></label>
  <div class="btns mt-2.5 grid grid-cols-2 gap-1.5"><Button variant="secondary" size="sm" id="sim-plan" onclick={() => api.fromPlan()}>ใช้ค่าจากเครื่องคำนวณ</Button><Button variant="secondary" size="sm" id="sim-lot" onclick={() => api.riskLot()}>lot ตามความเสี่ยง</Button><Button id="sim-place" class="primary col-span-2" onclick={placeOnce}>ส่งคำสั่ง</Button></div>
  {#if v.positions.length}
    <h4 class={H4}>สถานะที่เปิด ({v.positions.length})</h4>
    <div class="btns bulk mb-1.5 flex flex-wrap gap-1"><Button size="xs" variant="outline" data-bulk="all" onclick={() => api.bulk('all')}>ปิดทั้งหมด</Button><Button size="xs" variant="outline" data-bulk="win" class="upb text-up" onclick={() => api.bulk('win')}>ปิดไม้กำไร</Button><Button size="xs" variant="outline" data-bulk="loss" class="downb text-down" onclick={() => api.bulk('loss')}>ปิดไม้ขาดทุน</Button><Button size="xs" variant="outline" data-bulk="be" title="เลื่อน SL มาที่ราคาเข้า เฉพาะไม้ที่กำไรอยู่" onclick={() => api.bulk('be')}>กันทุน (BE)</Button></div>
    <Table.Root wrap={false} class={TBL}><Table.Body>{#each v.positions as p}<Table.Row class={TR}><Table.Cell class="{TD} {p.buy ? 'up' : 'down'} font-medium">{p.buy ? 'BUY' : 'SELL'} {p.lot}</Table.Cell><Table.Cell class={TD}>{p.at}</Table.Cell><Table.Cell data-pl={p.id} class="{TD} {(p.pl as number) >= 0 ? 'up' : 'down'}">{p.plS}</Table.Cell><Table.Cell class="{TD} w-0"><Button size="xs" variant="ghost" data-close={p.id} onclick={() => api.closePos(p.id)}>ปิด</Button></Table.Cell></Table.Row>{/each}</Table.Body></Table.Root>
  {/if}
  {#if v.orders.length}
    <h4 class={H4}>คำสั่งรอ ({v.orders.length}) <Button size="xs" variant="outline" data-bulk="cancel" class="mini ml-auto font-normal" onclick={() => api.bulk('cancel')}>ยกเลิกทั้งหมด</Button></h4>
    <Table.Root wrap={false} class={TBL}><Table.Body>{#each v.orders as o}<Table.Row class={TR}><Table.Cell class={TD}>{o.text}</Table.Cell><Table.Cell class={TD}>{o.at}</Table.Cell><Table.Cell class="{TD} w-0"><Button size="xs" variant="ghost" data-cancel={o.id} onclick={() => api.cancel(o.id)}>ยกเลิก</Button></Table.Cell></Table.Row>{/each}</Table.Body></Table.Root>
  {/if}
  <h4 class={H4}>สถิติการฝึก ({v.st.n} ไม้)</h4>
  <div class={SUM}><span>ชนะ</span><b>{v.st.win}</b><span>R เฉลี่ย</span><b>{v.st.avgR}</b><span>Profit factor</span><b>{v.st.pf}</b><span>กำไรรวม</span><b class={v.st.totalUp ? 'up' : 'down'}>{v.st.total}</b><span>Drawdown สูงสุด</span><b>{v.st.dd}</b></div>
  {#if v.byTag.length}
    <Table.Root wrap={false} class="{TBL} mt-2"><Table.Header><Table.Row class="hover:bg-transparent"><Table.Head class="px-1">แท็ก</Table.Head><Table.Head class="px-1">ไม้</Table.Head><Table.Head class="px-1">ชนะ</Table.Head><Table.Head class="px-1">R เฉลี่ย</Table.Head></Table.Row></Table.Header><Table.Body>{#each v.byTag as t}<Table.Row class={TR}><Table.Cell class={TD}>{t.label}</Table.Cell><Table.Cell class={TD}>{t.n}</Table.Cell><Table.Cell class={TD}>{t.win}</Table.Cell><Table.Cell class={TD}>{t.avgR}</Table.Cell></Table.Row>{/each}</Table.Body></Table.Root>
  {/if}
  {#if v.history.length}
    <h4 class={H4}>บันทึกการเทรด (ล่าสุด)</h4><div class="journal">{#each v.history as h}<div class="jr border-t border-border/70 py-1.5 text-xs leading-normal"><b class={h.up ? 'up text-up' : 'down text-down'}>{h.head}</b> {h.body}<br><span class="text-muted-foreground">{h.sub}</span></div>{/each}</div>
  {/if}
  <div class="btns mt-3 grid grid-cols-2 gap-1.5"><Button variant="outline" size="sm" id="sim-csv" onclick={() => api.csv()}>ส่งออกบันทึก (CSV)</Button><Button variant={armed ? 'destructive' : 'outline'} size="sm" id="sim-reset" class={cn('danger', !armed && 'text-bad-fg')} data-armed={armed ? '1' : null} onclick={reset}>{armed ? 'กดอีกครั้งเพื่อยืนยัน' : `รีเซ็ตบัญชี${v.mode === 'replay' ? ' Replay' : 'สด'}`}</Button></div>
{/if}
