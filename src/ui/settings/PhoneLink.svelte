<script lang="ts">
  // Settings → มือถือ (desktop only): pair a phone with one button so it uses the same MT5 account as this computer.
  // The main process (src/main/remote.ts) does the work; this card shows the one-time QR / link, the paired phones,
  // revoke ("ยกเลิกการเชื่อมต่อมือถือ") and the separate "phone may send orders" switch (off by default).
  // The pairing link holds a one-time secret: it is shown here only, never logged, never stored, and dies after 2 minutes / one use.
  import { onDestroy } from 'svelte';
  import Icon from '../Icon.svelte';
  import { Button } from '../../lib/components/ui/button';
  import { toast } from '../toast';
  import { tradeCfg } from '../trade/trade-store';
  import { qrPath } from './qr';
  import type { RemoteStatus } from '../../main/types';

  const vcg = (window as any).vcg;
  let st = $state<RemoteStatus | null>(null);
  let pair = $state<{ link: string; links: string[]; expiresAt: number } | null>(null);
  let busy = $state(false), msg = $state(''), now = $state(Date.now());
  let askTrade = $state(false), askRevokeAll = $state(false);
  const qr = $derived(pair ? qrPath(pair.link) : null);
  const left = $derived(pair ? Math.max(0, Math.round((pair.expiresAt - now) / 1000)) : 0);
  const tc = $derived($tradeCfg);
  let timer: ReturnType<typeof setInterval> | null = null, seen = 0;

  export async function refresh(): Promise<void> {
    try { st = await vcg.remoteHostStatus(); } catch (e: any) { msg = 'อ่านสถานะไม่ได้: ' + (e?.message || e); }
  }
  function tickStart() {
    if (timer) return;
    timer = setInterval(async () => {
      now = Date.now();
      if (!pair) return;
      if (left <= 0) { pair = null; msg = 'ลิงก์จับคู่หมดอายุ — กด "เชื่อมมือถือ" ใหม่'; return; }
      await refresh();
      if (st && st.devices.length > seen) { pair = null; msg = ''; toast('จับคู่มือถือแล้ว — มือถือใช้บัญชีเดียวกับเครื่องนี้', 'ok', 5000); }
    }, 1000);
  }
  onDestroy(() => { if (timer) clearInterval(timer); });

  async function startPair() {
    if (busy) return;
    busy = true; msg = ''; askRevokeAll = false;
    try {
      await refresh(); seen = st ? st.devices.length : 0;
      const r = await vcg.remotePairStart();
      if (!r.ok) { msg = r.error; pair = null; }
      else { pair = { link: r.link, links: r.links, expiresAt: r.expiresAt }; now = Date.now(); tickStart(); }
      await refresh();
    } catch (e: any) { msg = 'สร้างลิงก์ไม่ได้: ' + (e?.message || e); }
    finally { busy = false; }
  }
  async function cancelPair() { pair = null; st = await vcg.remotePairCancel(); }
  async function copyLink() {
    if (!pair) return;
    try { await navigator.clipboard.writeText(pair.link); toast('คัดลอกลิงก์แล้ว — ส่งให้มือถือของคุณเองเท่านั้น', 'ok', 3500); } catch (_) { toast('คัดลอกไม่ได้ — กดค้างที่ลิงก์แล้วคัดลอกเอง', 'warn'); }
  }
  async function setEnabled(on: boolean) {
    st = await vcg.remoteHostSet({ enabled: on });
    if (!on) pair = null;
  }
  async function setTrade(on: boolean) {
    askTrade = false;
    st = await vcg.remoteHostSet({ allowTrade: on });
  }
  async function revoke(id: string) { st = await vcg.remoteRevoke(id); toast('ยกเลิกการเชื่อมต่อมือถือเครื่องนั้นแล้ว', 'ok'); }
  async function revokeAll() {
    if (!askRevokeAll) { askRevokeAll = true; return; }
    askRevokeAll = false; pair = null;
    st = await vcg.remoteRevokeAll(); toast('ยกเลิกการเชื่อมต่อมือถือทั้งหมดแล้ว — มือถือต้องจับคู่ใหม่', 'ok', 5000);
  }
  const when = (t: number) => (t ? new Date(t).toLocaleString() : '—');
</script>

<div class="phone-link" data-phone-link>
  <h4>เชื่อมมือถือ — ใช้บัญชี MT5 เดียวกับเครื่องนี้</h4>
  <p class="muted">มือถือที่จับคู่แล้วจะเห็นราคา กราฟ ออเดอร์ที่เปิดอยู่ และประวัติ ของบัญชีเดียวกับคอมเครื่องนี้ · ต้องอยู่ใน <b>Wi-Fi เดียวกัน</b> และเปิดแอปนี้ค้างไว้ · ข้อมูลเข้ารหัสตั้งแต่คอมถึงมือถือ · ไม่ต้องกรอกรหัสผ่านโบรกเกอร์บนมือถือ</p>

  <div class="row" style="gap:8px;flex-wrap:wrap">
    <Button size="sm" class="primary" id="st-phone-pair" disabled={busy} onclick={startPair}><Icon name="smartphone" />{busy ? 'กำลังสร้าง…' : pair ? 'สร้างลิงก์ใหม่' : 'เชื่อมมือถือ'}</Button>
    {#if st}<label class="chk" style="margin:0"><input type="checkbox" id="st-phone-on" checked={st.enabled} onchange={(e) => setEnabled((e.currentTarget as HTMLInputElement).checked)}> เปิดให้มือถือเชื่อมต่อ</label>{/if}
  </div>
  {#if msg}<p class="muted" id="st-phone-msg" style="color:var(--down,#ef5350)">{msg}</p>{/if}
  {#if st && st.error}<p class="muted" id="st-phone-err" style="color:var(--down,#ef5350)">{st.error}</p>{/if}

  {#if pair && qr}
    <div class="phone-qr" id="st-phone-qr" style="display:flex;gap:14px;align-items:flex-start;margin:10px 0;flex-wrap:wrap">
      <svg viewBox="0 0 {qr.size} {qr.size}" width="184" height="184" shape-rendering="crispEdges" role="img" aria-label="QR สำหรับจับคู่มือถือ" style="background:#fff;border-radius:6px;flex:none">
        <path d={qr.d} fill="#000" />
      </svg>
      <div style="flex:1;min-width:220px">
        <ol class="muted" style="margin:0 0 6px 18px;padding:0">
          <li>สแกน QR ด้วยกล้องมือถือ (เปิดในเบราว์เซอร์ได้เลย ไม่ต้องติดตั้งแอป)</li>
          <li>หรือในแอป Android: เพิ่มเติม → แหล่งข้อมูล "เครื่องหลัก" → วางลิงก์นี้</li>
        </ol>
        <input id="st-phone-link" readonly value={pair.link} style="width:100%;font-size:11.5px" onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}>
        <div class="row" style="gap:6px;margin-top:6px">
          <Button variant="outline" size="sm" id="st-phone-copy" onclick={copyLink}><Icon name="copy" />คัดลอกลิงก์</Button>
          <Button variant="ghost" size="sm" id="st-phone-cancel" onclick={cancelPair}>ยกเลิก</Button>
          <span class="muted" id="st-phone-left">ใช้ได้ครั้งเดียว · หมดอายุใน {left} วินาที</span>
        </div>
        {#if pair.links.length > 1}<p class="muted" style="margin-top:4px">คอมมีหลายเครือข่าย — ถ้ามือถือเปิดไม่ได้ ลอง IP อื่น: {pair.links.slice(1).map((l) => l.split('/app/')[0]).join(' · ')}</p>{/if}
        {#if st && !st.webApp}<p class="muted">แอปรุ่นนี้ไม่มีหน้าเว็บสำหรับมือถือ — ใช้แอป Android แล้ววางลิงก์แทน</p>{/if}
        <p class="muted">อย่าส่งลิงก์นี้ให้คนอื่น: ใครเปิดก่อนภายใน 2 นาทีจะได้สิทธิ์ดูบัญชีนี้</p>
      </div>
    </div>
  {/if}

  {#if st}
    <h4 style="margin-top:12px">มือถือที่จับคู่แล้ว</h4>
    {#if !st.listening && st.devices.length === 0}
      <p class="muted" id="st-phone-none">{st.enabled ? 'กำลังเปิดการเชื่อมต่อ…' : 'ยังไม่ได้เปิด — กด "เชื่อมมือถือ" เพื่อเริ่ม'}</p>
    {:else if st.devices.length === 0}
      <p class="muted" id="st-phone-none">ยังไม่มี</p>
    {:else}
      <ul class="phone-devs" id="st-phone-devs" style="list-style:none;margin:0;padding:0">
        {#each st.devices as d (d.id)}
          <li class="row" data-dev={d.id} style="gap:8px"><Icon name="smartphone" size={14} /><b>{d.name}</b><span class="muted">จับคู่ {when(d.createdAt)} · ใช้ล่าสุด {when(d.lastSeen)}</span>
            <Button variant="outline" size="sm" class="ml-auto" data-revoke={d.id} onclick={() => revoke(d.id)}>ยกเลิกการเชื่อมต่อ</Button></li>
        {/each}
      </ul>
      <div class="row" style="margin-top:6px"><Button variant={askRevokeAll ? 'destructive' : 'outline'} size="sm" id="st-phone-revoke-all" onclick={revokeAll}>{askRevokeAll ? 'กดอีกครั้งเพื่อยืนยัน — ยกเลิกทุกเครื่อง' : 'ยกเลิกการเชื่อมต่อมือถือทั้งหมด'}</Button></div>
    {/if}

    <h4 style="margin-top:12px">ส่งออเดอร์จากมือถือ</h4>
    <label class="chk"><input type="checkbox" id="st-phone-trade" checked={st.allowTrade} disabled={!st.enabled}
      onchange={(e) => { const el = e.currentTarget as HTMLInputElement; if (el.checked) { el.checked = false; askTrade = true; } else void setTrade(false); }}> ให้มือถือที่จับคู่แล้วส่ง / ปิด / แก้ออเดอร์ผ่านเครื่องนี้ได้</label>
    {#if askTrade}
      <div class="phone-warn" id="st-phone-trade-ask" style="border:1px solid var(--down,#ef5350);border-radius:6px;padding:8px 10px;margin:6px 0">
        <p style="margin:0 0 6px">มือถือที่จับคู่แล้วจะส่งออเดอร์ไปบัญชี MT5 ของเครื่องนี้ได้ — ถ้าบัญชีเป็น<b>เงินจริง</b> ออเดอร์จะเป็นเงินจริง ทุกออเดอร์ยังต้องกดยืนยันบนมือถือ และเครื่องนี้ตรวจซ้ำด้วยกฎเดียวกับบนคอม (การส่งออเดอร์ต้องเปิดอยู่, บัญชีจริงต้องอนุญาตแยก, เพดาน lot)</p>
        <div class="row" style="gap:6px"><Button variant="destructive" size="sm" id="st-phone-trade-yes" onclick={() => setTrade(true)}>ยืนยัน อนุญาต</Button><Button variant="ghost" size="sm" onclick={() => { askTrade = false; }}>ไม่ใช่ตอนนี้</Button></div>
      </div>
    {/if}
    <p class="muted" id="st-phone-trade-note">{st.allowTrade
      ? (tc && tc.enabled ? `เปิดอยู่ · ใช้กฎเดียวกับเครื่องนี้: บัญชีจริง${tc.live ? 'อนุญาตแล้ว' : 'ยังไม่อนุญาต (ส่งได้เฉพาะบัญชีทดลอง)'}${tc.maxExposure ? ` · เพดานรวม ${tc.maxExposure} lot` : ''}` : 'อนุญาตแล้ว แต่ "การส่งออเดอร์" บนเครื่องนี้ยังปิดอยู่ (ตั้งค่า → เน็ต / ความเสถียร) — มือถือจึงยังส่งไม่ได้')
      : 'ปิดอยู่ (ค่าเริ่มต้น): มือถือดูได้อย่างเดียว'}</p>
  {/if}
</div>
