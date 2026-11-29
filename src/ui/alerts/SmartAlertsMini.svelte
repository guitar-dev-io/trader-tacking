<script lang="ts">
  // Compact smart-alerts block in the ราคา tab (under the price alerts): quick presets for the open chart,
  // active rule count, the last few fired alerts (click = jump), and the button for the full manager.
  import Icon from '../Icon.svelte';
  import { alertsUI } from '../../app/smart-alerts';
  import type { AlertsApi } from '../../app/smart-alerts';
  let { api }: { api: AlertsApi } = $props();
  const v = $derived($alertsUI);
  const QUICK = ['demand', 'supply', 'choch', 'sweep'];
  const quick = $derived(api.presets.filter((p) => QUICK.includes(p.key)));
  const active = $derived(v.rules.filter((r) => r.enabled && (r.symbol === '*' || r.symbol === v.symbol)).length);
</script>

<div class="sa-mini">
  <div class="sa-mini-h"><Icon name="sparkles" size={14} /> อัจฉริยะ · ใช้งาน {active} กฎ
    <button class="sa-open" onclick={api.open}><Icon name="settings" size={14} /> จัดการการแจ้งเตือน</button></div>
  <div class="sa-quick">
    {#each quick as p}<button class="sa-preset" data-preset={p.key} title={p.hint} onclick={() => api.addPreset(p.key)}>+ {p.label}</button>{/each}
  </div>
  {#if v.history.length}
    <ul class="sa-last">
      {#each v.history.slice(0, 3) as h, i (h.time + h.ruleId + i)}
        <li><button class="sa-jump" onclick={() => api.jump(h)} title="เลื่อนกราฟไปที่จุดนี้"><span class="sa-t">{api.hhmm(h.time)}</span> {h.symbol} · {h.title}</button></li>
      {/each}
    </ul>
  {/if}
</div>
