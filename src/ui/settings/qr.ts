// QR code for the phone pairing link (Settings → มือถือ). The matrix comes from qrcode-generator; we draw it ourselves as one
// SVG path, so no library markup is put into the page with {@html}.
import qrcode from 'qrcode-generator';

export interface QrPath { size: number; d: string }
/** text → an SVG path of the dark modules (1 unit per module) plus the quiet zone `margin` */
export function qrPath(text: string, margin = 2): QrPath {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  return { size: n + margin * 2, d };
}
