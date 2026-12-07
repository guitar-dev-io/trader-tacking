<script lang="ts">
  // ราคา tab → "การเชื่อมต่อ & เครื่องมือ": reconnect (+ WebTrader login on Android / web), CSV tick log, local API status.
  import Icon from '../Icon.svelte';
  import { tools, type ToolsApi } from './tools-view';
  import { HAS_VCG } from '../../platform/flags';
  let { api }: { api: ToolsApi } = $props();
  const a = $derived($tools.api);
  import { Button } from '../../lib/components/ui/button';
</script>

<div class="btns flex flex-row flex-wrap gap-1.5 mobile:[&>*]:flex-auto">
  {#if HAS_VCG && api.showTrader}{@const st = api.showTrader}<Button variant="outline" size="sm" id="show-trader" onclick={() => st()}>เปิด WebTrader / Login</Button>{/if}
  <Button variant="outline" size="sm" id="reload-trader" onclick={() => api.reload()}><i data-icon="refresh-cw" class="inline-flex not-italic"><Icon name="refresh-cw" size={16} bare /></i>เชื่อมต่อใหม่</Button>
</div>
<label class="chk"><input type="checkbox" id="csv" checked={$tools.csv} onchange={() => api.toggleCsv()}> บันทึกทุก tick ลง CSV</label>
<div class="btns flex flex-row flex-wrap gap-1.5 mobile:[&>*]:flex-auto"><Button variant="outline" size="sm" id="open-csv" onclick={() => api.openCsv()}>เปิดโฟลเดอร์ CSV</Button></div>
<p class="muted" id="api-info">{#if a && a.enabled}API: <b>http://127.0.0.1:{a.port}</b>{a.lan ? ' (เปิดให้วง LAN)' : ''}{:else if a}API: ปิดอยู่{/if}</p>
