// Update the app itself from the project's GitHub Releases: download the build for this computer, put it in place of
// the running copy and start it again. macOS: the zip of the .app (ad-hoc signed, same as the manual download);
// Windows: the installer, run silently (portable copies only get the download page). Nothing runs without the user
// pressing "อัปเดตเลย", and a download that does not match the size / sha256 GitHub publishes is thrown away.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

export const REPO = 'guitar-dev-io/trader-tacking';
export interface ReleaseAsset { name: string; browser_download_url: string; size?: number; digest?: string | null }
export interface Release { tag_name: string; html_url: string; draft?: boolean; prerelease?: boolean; assets: ReleaseAsset[] }

/** "v3.2.1" vs "3.10.0" → negative / 0 / positive */
export function cmpVersion(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0), pb = b.replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
/** The file of a release for this computer, or null (then only the release page is offered). */
export function pickAsset(assets: ReleaseAsset[], platform: string, arch: string, portable = false): ReleaseAsset | null {
  if (platform === 'darwin') return assets.find((x) => x.name === `Price-Tracker-mac-${arch === 'arm64' ? 'arm64' : 'x64'}.zip`) || null;
  if (platform === 'win32' && !portable) return assets.find((x) => /^Price-Tracker-Setup-[\d.]+\.exe$/i.test(x.name)) || null;
  return null;
}
/** the .app bundle that holds the running executable (…/Price Tracker.app/Contents/MacOS/Price Tracker) */
export function bundleOf(exe: string): string | null {
  const i = exe.lastIndexOf('.app' + path.sep + 'Contents' + path.sep);
  return i < 0 ? null : exe.slice(0, i + 4);
}
const q = (s: string): string => "'" + s.replace(/'/g, "'\\''") + "'";
/** macOS: a small shell script that waits for the app to quit, swaps the bundles (the old one is kept as .old until the
 *  new one is in place) and opens the new one. */
export function macSwapScript(o: { pid: number; oldApp: string; newApp: string }): string {
  const bak = o.oldApp.replace(/\.app$/, '') + '.old.app';
  return [
    '#!/bin/sh',
    `while kill -0 ${o.pid} 2>/dev/null; do sleep 0.5; done`,
    `rm -rf ${q(bak)}`,
    `mv ${q(o.oldApp)} ${q(bak)} || exit 1`,
    `if mv ${q(o.newApp)} ${q(o.oldApp)}; then rm -rf ${q(bak)}; else mv ${q(bak)} ${q(o.oldApp)}; fi`,
    `xattr -cr ${q(o.oldApp)} 2>/dev/null`,
    `open ${q(o.oldApp)}`,
    '',
  ].join('\n');
}

// ------------------------------------------------------------------------------------------------ the work (impure)
export interface UpdateDeps {
  fetchJson(url: string): Promise<unknown>;
  download(url: string, file: string, progress: (got: number, total: number) => void): Promise<void>;
  run(cmd: string, args: string[]): Promise<number | null>;
  spawnDetached(cmd: string, args: string[]): void;
  log(level: 'info' | 'warn', msg: string): void;
}
export interface UpdateCtx { version: string; platform: string; arch: string; exe: string; pid: number; dir: string; portable: boolean }
export type UpdateResult = { ok: true; quit: true; msg: string } | { ok: false; msg: string; url?: string };

export async function latest(d: Pick<UpdateDeps, 'fetchJson'>): Promise<Release> {
  const r = await d.fetchJson(`https://api.github.com/repos/${REPO}/releases/latest`) as Release;
  if (!r || typeof r.tag_name !== 'string' || !Array.isArray(r.assets)) throw new Error('ข้อมูลรุ่นจาก GitHub ไม่ถูกต้อง');
  return r;
}
async function sha256(file: string): Promise<string> {
  const h = crypto.createHash('sha256');
  await new Promise<void>((res, rej) => fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', () => res()).on('error', rej));
  return h.digest('hex');
}
/** Download + install the newest release. On success the caller quits the app (the installer / swap script restarts it). */
export async function install(c: UpdateCtx, d: UpdateDeps, progress: (pct: number, msg: string) => void): Promise<UpdateResult> {
  const r = await latest(d);
  if (cmpVersion(r.tag_name, c.version) <= 0) return { ok: false, msg: `ใช้เวอร์ชันล่าสุดแล้ว (${c.version})` };
  const a = pickAsset(r.assets, c.platform, c.arch, c.portable);
  if (!a) return { ok: false, msg: 'อัปเดตเองไม่ได้สำหรับเครื่องนี้ — ดาวน์โหลดจากหน้ารุ่นใหม่', url: r.html_url };
  let bundle: string | null = null;
  if (c.platform === 'darwin') {
    bundle = bundleOf(c.exe);
    if (!bundle) return { ok: false, msg: 'หาตำแหน่งแอปไม่เจอ — ดาวน์โหลดเอง', url: r.html_url };
    try { fs.accessSync(path.dirname(bundle), fs.constants.W_OK); } catch (_) { return { ok: false, msg: `ไม่มีสิทธิ์เขียนในโฟลเดอร์ ${path.dirname(bundle)} — ดาวน์โหลดเอง`, url: r.html_url }; }
  }
  const dir = path.join(c.dir, r.tag_name.replace(/[^\w.-]/g, '_'));
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, a.name);
  d.log('info', `อัปเดตแอป: ดาวน์โหลด ${a.name} (${r.tag_name})`);
  await d.download(a.browser_download_url, file, (got, total) => progress(total ? Math.round((got / total) * 100) : 0, `กำลังดาวน์โหลด ${r.tag_name}…`));
  const size = fs.statSync(file).size;
  if (a.size && size !== a.size) throw new Error(`ไฟล์ไม่ครบ (${size} จาก ${a.size} ไบต์)`);
  if (a.digest && /^sha256:/i.test(a.digest)) {
    const want = a.digest.slice(7).toLowerCase(), got = await sha256(file);
    if (got !== want) throw new Error('ไฟล์ที่ดาวน์โหลดไม่ตรงกับที่ GitHub ประกาศ (sha256) — ไม่ติดตั้ง');
  }
  progress(100, 'กำลังติดตั้ง…');
  if (c.platform === 'darwin' && bundle) {
    const out = path.join(dir, 'app');
    const code = await d.run('ditto', ['-x', '-k', file, out]);
    const found = fs.existsSync(out) ? fs.readdirSync(out).find((n) => n.endsWith('.app')) : undefined;
    if (code !== 0 || !found || !fs.existsSync(path.join(out, found, 'Contents', 'Info.plist'))) throw new Error('แตกไฟล์แอปใหม่ไม่ได้');
    const script = path.join(dir, 'swap.sh');
    fs.writeFileSync(script, macSwapScript({ pid: c.pid, oldApp: bundle, newApp: path.join(out, found) }), { mode: 0o755 });
    d.spawnDetached('/bin/sh', [script]);
    d.log('info', `อัปเดตแอป: ติดตั้ง ${r.tag_name} หลังปิดแอป แล้วเปิดใหม่ให้`);
    return { ok: true, quit: true, msg: `กำลังเปิดเวอร์ชัน ${r.tag_name}…` };
  }
  // Windows installer (electron-builder NSIS): silent, same install folder, starts the app when done
  d.spawnDetached(file, ['/S', '--updated', '--force-run']);
  d.log('info', `อัปเดตแอป: เปิดตัวติดตั้ง ${r.tag_name}`);
  return { ok: true, quit: true, msg: `กำลังติดตั้ง ${r.tag_name}…` };
}
