<script lang="ts">
  // Settings → แหล่งราคา → MT5: "แสดงราคาอ้างอิงเมื่อ MT5 ปิด" (src/app/ref-feed.ts). Off by default; saved at once.
  import { refEnabled, setRefEnabled, REF_LABEL } from '../../app/ref-feed';
  let on = $state(refEnabled());
</script>

<div class="ea-auto ref-opt mt-2 mb-0.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
  <label class="chk" title="เฉพาะคริปโต (BTCUSD, ETHUSD …) จาก Binance — ทองคำ/forex ไม่มีราคาอ้างอิง"><input type="checkbox" id="st-ref-closed" bind:checked={on} onchange={() => setRefEnabled(on)}> {REF_LABEL}</label>
</div>
<p class="muted ea-auto-note mt-0.5 mb-1.5 text-sm">เมื่อ MT5 ปิดหรือ EA หลุด กราฟคริปโตจะแสดงราคาอ้างอิงจาก Binance พร้อมป้าย "ราคาอ้างอิง (Binance) — ไม่ใช่ราคาโบรกเกอร์" · ทองคำและ forex ไม่มีราคาอ้างอิง · ออเดอร์ เงิน ความเสี่ยง และการแจ้งเตือนยังใช้ข้อมูลล่าสุดจาก MT5 (แสดงว่าค้าง) · MT5 กลับมาแล้วสลับกลับและโหลดกราฟโบรกเกอร์ใหม่เอง</p>
