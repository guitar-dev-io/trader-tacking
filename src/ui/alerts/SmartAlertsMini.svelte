<script lang="ts">
  // Compact smart-alerts block in the ราคา tab (under the price alerts): quick presets for the open chart,
  // active rule count, the last few fired alerts (click = jump), and the button for the full manager.
  import Icon from '../Icon.svelte';
  import { alertsUI } from '../../app/smart-alerts';
  import type { AlertsApi } from '../../app/smart-alerts';
  import { Badge } from '../../lib/components/ui/badge';
  import { Button } from '../../lib/components/ui/button';
  let { api }: { api: AlertsApi } = $props();
  const v = $derived($alertsUI);
  const QUICK = ['demand', 'supply', 'choch', 'sweep'];
  const quick = $derived(api.presets.filter((p) => QUICK.includes(p.key)));
  const active = $derived(v.rules.filter((r) => r.enabled && (r.symbol === '*' || r.symbol === v.symbol)).length);
</script>

<div class="sa-mini mt-2 border-t border-dashed pt-2">
  <div class="sa-mini-h mb-2 flex items-center gap-1 text-sm text-muted-foreground"><Icon name="sparkles" size={14} /> อัจฉริยะ · ใช้งาน <Badge variant="outline" class="px-1.5 tabular-nums">{active}</Badge> กฎ
    <Button size="xs" variant="outline" class="sa-open ml-auto" onclick={api.open}><Icon name="settings" size={13} /> จัดการการแจ้งเตือน</Button></div>
  <div class="sa-quick flex flex-wrap gap-1.5">
    {#each quick as p}<Button size="xs" variant="secondary" class="sa-preset rounded-full px-2.5 hover:border-primary" data-preset={p.key} title={p.hint} onclick={() => api.addPreset(p.key)}>+ {p.label}</Button>{/each}
  </div>
  {#if v.history.length}
    <ul class="sa-last mt-1.5 list-none p-0">
      {#each v.history.slice(0, 3) as h, i (h.time + h.ruleId + i)}
        <li><button class="sa-jump flex w-full cursor-pointer gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left text-xs text-foreground shadow-none hover:bg-accent" data-slot="button" onclick={() => api.jump(h)} title="เลื่อนกราฟไปที่จุดนี้"><span class="sa-t text-muted-foreground tabular-nums">{api.hhmm(h.time)}</span> {h.symbol} · {h.title}</button></li>
      {/each}
    </ul>
  {/if}
</div>
