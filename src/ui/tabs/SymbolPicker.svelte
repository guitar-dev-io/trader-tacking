<script lang="ts">
  // Symbol picker under the watchlist's add box (MT5 only): the symbols the connected account offers (EA ≥ 1.09 SYMS,
  // or the Market Watch names of an older EA), searchable by name / description and by Thai shortcut chips.
  // Picking fills the add box and submits the form, so the existing add path (duplicate check, upper-case) runs.
  import { searchCatalog, groupOf, QUICK, type CatalogEntry, type SymbolCatalog } from '../../core/symbol-catalog';
  let { input, form, enabled, load, inList }: {
    input: HTMLInputElement; form: HTMLFormElement; enabled: () => boolean; load: () => Promise<SymbolCatalog>; inList: (s: string) => string | null;
  } = $props();
  let open = $state(false), cat = $state<SymbolCatalog>({ from: 'none', list: [] }), chip = $state(''), text = $state(''), hi = $state(-1);
  let pop: HTMLElement | undefined = $state();
  const filter = $derived(chip || text);
  const rows = $derived(searchCatalog(cat.list, filter, 50));
  const rid = (i: number) => 'sp-opt-' + i;
  function show() {
    if (open || !enabled()) return;
    open = true; text = input.value; chip = ''; hi = -1;
    load().then((c) => { if (c && Array.isArray(c.list)) cat = c; }, () => { /* keep the previous list ('none' at first) */ });
  }
  function close() { open = false; hi = -1; input.removeAttribute('aria-activedescendant'); }
  function pick(e: CatalogEntry) { input.value = e.s; close(); form.requestSubmit(); }
  $effect(() => {
    const onFocus = () => show();
    const onInput = () => { if (!open) show(); text = input.value; hi = -1; };
    const onKey = (ev: KeyboardEvent) => {
      if (!open) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (!rows.length) return;
        ev.preventDefault();
        hi = ev.key === 'ArrowDown' ? Math.min(rows.length - 1, hi + 1) : Math.max(0, hi - 1);
        input.setAttribute('aria-activedescendant', rid(hi));
        pop?.querySelector('#' + rid(hi))?.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter') {
        if (hi >= 0 && rows[hi]) { ev.preventDefault(); pick(rows[hi]); } else close();
      } else if (ev.key === 'Escape') close();
    };
    const onDown = (ev: PointerEvent) => {
      const t = ev.target as Node;
      if (t === input) { show(); return; }
      if (open && !(pop && pop.contains(t))) close();
    };
    input.addEventListener('focus', onFocus); input.addEventListener('input', onInput); input.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      input.removeEventListener('focus', onFocus); input.removeEventListener('input', onInput); input.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  });
  const keep = (e: Event) => e.preventDefault();   // the add box keeps focus
  import { cn } from '../../lib/utils';
</script>
{#if open}
  <div class="sp-pop absolute top-[calc(100%+4px)] right-0 left-0 z-20 max-h-80 overflow-auto rounded-lg border bg-background p-2 shadow-[0_8px_24px_rgba(0,0,0,.28)]" role="listbox" aria-label="เลือก symbol จากโบรกเกอร์" bind:this={pop}>
    <div class="sp-src mb-2 text-xs leading-[1.4] text-muted-foreground">{#if cat.from === 'broker'}รายชื่อจากโบรกเกอร์ (MT5) · {cat.list.length} symbol{:else if cat.from === 'marketwatch'}แสดงเฉพาะ symbol ใน Market Watch — อัปเดต EA (ตั้งค่า → แหล่งราคา) เพื่อดูทุก symbol ของโบรกเกอร์{:else}เชื่อมต่อ MT5 ก่อนเพื่อเลือกจากรายชื่อของโบรกเกอร์ · พิมพ์ชื่อเองแล้วกด + ได้{/if}</div>
    <div class="sp-chips mb-1.5 flex flex-wrap gap-1">{#each QUICK as c (c.q)}<button type="button" data-slot="button" class={cn('sp-chip cursor-pointer rounded-full border px-2.5 py-0.5 text-xs text-text-2 hover:bg-[var(--tint)]', chip === c.q && 'on border-[var(--accent-line)] bg-[var(--info-bg)] text-link')} data-q={c.q} aria-pressed={chip === c.q} onpointerdown={keep} onclick={() => { chip = chip === c.q ? '' : c.q; hi = -1; }}>{c.label}</button>{/each}</div>
    {#each rows as e, i}
      {@const dup = inList(e.s)}
      <button type="button" data-slot="button" class={cn('sp-row grid w-full cursor-pointer grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md px-1.5 py-[5px] text-left text-sm text-foreground hover:bg-[var(--tint)] [&_b]:font-semibold [&_b]:whitespace-nowrap [&_small]:truncate [&_small]:text-[10.5px] [&_small]:text-muted-foreground', i === hi && 'hi bg-[var(--tint)]')} id={rid(i)} data-s={e.s} role="option" aria-selected={i === hi} onpointerdown={keep} onclick={() => pick(e)}><b>{e.s}</b><small>{e.d || ''}</small><span class="sp-g truncate text-[10.5px] text-muted-foreground">{groupOf(e)}</span>{#if dup}<span class="sp-in rounded-sm bg-surface-2 px-1.5 text-[10px] whitespace-nowrap text-muted-foreground" title="อยู่ใน Watchlist แล้ว ({dup})">อยู่ใน Watchlist</span>{/if}</button>
    {:else}
      {#if cat.list.length}<div class="sp-empty p-1.5 text-xs text-muted-foreground">{chip ? 'ไม่พบ symbol กลุ่มนี้ในโบรกเกอร์' : `ไม่พบ "${filter}" ในรายชื่อของโบรกเกอร์ — กด Enter เพื่อเพิ่มชื่อนี้เอง`}</div>{/if}
    {/each}
  </div>
{/if}
