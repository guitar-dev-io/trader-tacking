// The app's own MT5 on macOS ("managed bottle"): Price Tracker downloads Wine and MetaTrader 5 itself and keeps them in
// <userData>/mt5, so MetaQuotes' "MetaTrader 5.app" does not have to be installed. Nothing here touches an order:
// it only downloads, unpacks and starts programs.
//   <userData>/mt5/wine/<build id>/…/bin/wine      the Wine build (pinned URL + sha256, see WINE_BUILDS)
//   <userData>/mt5/bottle                          WINEPREFIX — drive_c/Program Files/MetaTrader 5/terminal64.exe
//   <userData>/mt5/downloads                       archives and mt5setup.exe while setting up
// The pure part (paths, which steps are left, build choice) is unit-tested; runSetup() does the work through deps.
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { findWine } from './mt5';

export interface WineBuild { id: string; url: string; sha256: string; arch: 'x64' | 'arm64'; note?: string }
/** Wine builds the app can download, best first. x64 builds run through Rosetta 2 (fine up to macOS 27); add an arm64
 *  build here (Wine ≥ 11.23 + FEX, macOS 27+) before macOS 28 drops Rosetta. A build is only used if its sha256 matches. */
export const WINE_BUILDS: WineBuild[] = [
  { id: 'wine-devel-11.23-x64', arch: 'x64', note: 'Gcenx macOS_Wine_builds 11.23',
    url: 'https://github.com/Gcenx/macOS_Wine_builds/releases/download/11.23/wine-devel-11.23-macos-x64.tar.xz',
    sha256: '65b8b5c9a3efce2c9048e3f1210d2e16800266fd641b4ed608a74332fad23a40' },
];
/** MetaQuotes' own installer (the one metatrader5.com links to). */
export const MT5_SETUP_URL = 'https://download.terminal.free/cdn/web/metaquotes.ltd/mt5/mt5setup.exe';

export interface BottlePaths {
  root: string; prefix: string; driveC: string; wineRoot: string; downloads: string;
  /** MT5 install folder inside the bottle (portable: the data lives here too) */
  installDir: string; terminal: string;
}
export function bottlePaths(userData: string): BottlePaths {
  const root = path.join(userData, 'mt5'), prefix = path.join(root, 'bottle'), driveC = path.join(prefix, 'drive_c');
  const installDir = path.join(driveC, 'Program Files', 'MetaTrader 5');
  return { root, prefix, driveC, wineRoot: path.join(root, 'wine'), downloads: path.join(root, 'downloads'), installDir, terminal: path.join(installDir, 'terminal64.exe') };
}
/** Windows path of a file inside the bottle (C:\…). null when it is not inside drive_c. */
export function winPath(p: BottlePaths, file: string): string | null {
  const rel = path.relative(p.driveC, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return 'C:\\' + rel.split(path.sep).join('\\');
}

export type SetupStep = 'wine' | 'prefix' | 'mt5';
/** What is still to do. `wine`: a usable wine binary is known; `prefix`: the bottle was initialised; `mt5`: terminal64.exe is there. */
export function remaining(s: { wine: boolean; prefix: boolean; mt5: boolean }): SetupStep[] {
  const out: SetupStep[] = [];
  if (!s.wine) out.push('wine');
  if (!s.prefix) out.push('prefix');
  if (!s.mt5) out.push('mt5');
  return out;
}
/** The build to download for this Mac. arm64 builds only on Apple silicon; x64 builds anywhere (Rosetta on Apple silicon). */
export function pickBuild(arch: string, builds: WineBuild[] = WINE_BUILDS): WineBuild | null {
  return builds.find((b) => b.arch === 'arm64' && arch === 'arm64') || builds.find((b) => b.arch === 'x64') || null;
}
/** wine inside an unpacked build folder (the archives hold "Wine Devel.app" / "Wine Staging.app" or a plain tree). */
export function wineIn(dir: string): string | null {
  let apps: string[] = [];
  try { apps = fs.readdirSync(dir).filter((n) => n.endsWith('.app')).map((n) => path.join(dir, n)); } catch (_) { return null; }
  // findWine searches the bundles first; extra: [] → never fall back to a system wine here
  return findWine({ appBundles: apps.length ? apps : [], extra: [] }) || (() => {
    for (const rel of [['bin', 'wine'], ['bin', 'wine64'], ['usr', 'bin', 'wine']]) { const f = path.join(dir, ...rel); try { if (fs.statSync(f).isFile()) return f; } catch (_) { /* next */ } }
    return null;
  })();
}
export const isFile = (f: string | null | undefined): f is string => { if (!f) return false; try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
/** The bottle has been initialised by wineboot. */
export const prefixReady = (p: BottlePaths): boolean => isFile(path.join(p.prefix, 'system.reg')) && fs.existsSync(p.driveC);

// ------------------------------------------------------------------------------------------------ the work (impure)
export interface RunResult { code: number | null; timedOut?: boolean }
export interface SetupDeps {
  /** download url → file, calling progress(bytes, total) now and then; reject on HTTP errors */
  download(url: string, file: string, progress: (got: number, total: number) => void): Promise<void>;
  /** run a program and wait for it (timeout ms; 0 = none) */
  run(cmd: string, args: string[], env: Record<string, string>, timeoutMs: number): Promise<RunResult>;
  /** start a program and don't wait */
  start(cmd: string, args: string[], env: Record<string, string>): void;
  progress(text: string): void;
  sleep(ms: number): Promise<void>;
}
export interface SetupResult { ok: boolean; steps: { ok: boolean; t: string }[]; wine?: string; prefix?: string; installDir?: string }

export async function sha256File(file: string): Promise<string> {
  return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });
}
const mb = (n: number): string => (n / 1048576).toFixed(0);
export const wineEnv = (p: BottlePaths): Record<string, string> => ({ WINEPREFIX: p.prefix, WINEDEBUG: '-all', WINEARCH: 'win64' });

/** Set up (or finish setting up) the app's own Wine + MT5. Safe to run again: done steps are skipped.
 *  `wine`: a wine binary already chosen (settings) — used as is when it exists. */
export async function runSetup(o: { userData: string; arch: string; wine?: string | null; deps: SetupDeps; builds?: WineBuild[] }): Promise<SetupResult> {
  const p = bottlePaths(o.userData), d = o.deps, steps: SetupResult['steps'] = [];
  const ok = (t: string): void => { steps.push({ ok: true, t }); d.progress(t); }, bad = (t: string): SetupResult => { steps.push({ ok: false, t }); d.progress(t); return { ok: false, steps }; };
  for (const dir of [p.root, p.wineRoot, p.downloads]) fs.mkdirSync(dir, { recursive: true });

  // 1) Wine
  let wine: string | null = isFile(o.wine) ? o.wine : null;
  const build = pickBuild(o.arch, o.builds);
  if (!wine && build) wine = wineIn(path.join(p.wineRoot, build.id));
  if (!wine) {
    if (!build) return bad('ไม่มี Wine ที่แอปโหลดให้ได้สำหรับ Mac เครื่องนี้');
    const arc = path.join(p.downloads, path.basename(new URL(build.url).pathname)), dest = path.join(p.wineRoot, build.id);
    if (!(isFile(arc) && (await sha256File(arc)) === build.sha256)) {
      d.progress(`กำลังโหลด Wine (${build.id})…`);
      let last = 0;
      try { await d.download(build.url, arc + '.part', (got, total) => { if (got - last > 10 * 1048576) { last = got; d.progress(`โหลด Wine ${mb(got)}${total ? '/' + mb(total) : ''} MB`); } }); }
      catch (e: any) { return bad('โหลด Wine ไม่สำเร็จ: ' + (e && e.message)); }
      fs.renameSync(arc + '.part', arc);
      const sum = await sha256File(arc);
      if (sum !== build.sha256) { try { fs.unlinkSync(arc); } catch (_) { /* gone */ } return bad('ไฟล์ Wine ที่โหลดมาไม่ตรงกับที่ควรเป็น (sha256) — ไม่ใช้ไฟล์นี้'); }
    }
    ok('โหลด Wine แล้ว');
    fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    const x = await d.run('/usr/bin/tar', ['-xJf', arc, '-C', dest], {}, 10 * 60e3);
    if (x.code !== 0) return bad('แตกไฟล์ Wine ไม่สำเร็จ (tar ' + x.code + ')');
    await d.run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', dest], {}, 60e3);     // best effort: archives downloaded by the app normally carry none
    wine = wineIn(dest);
    if (!wine) return bad('แตกไฟล์ Wine แล้วแต่หาโปรแกรม wine ข้างในไม่เจอ');
    try { fs.unlinkSync(arc); } catch (_) { /* keep */ }
  }
  ok('Wine: ' + wine);
  const env = wineEnv(p);
  const server = path.join(path.dirname(wine), 'wineserver');

  // 2) the bottle
  if (!prefixReady(p)) {
    d.progress('กำลังสร้าง Wine bottle (ครั้งแรกใช้เวลา 1–3 นาที)…');
    const r = await d.run(wine, ['wineboot', '-u'], env, 6 * 60e3);
    if (isFile(server)) await d.run(server, ['-w'], env, 3 * 60e3);
    if (!prefixReady(p)) return bad('สร้าง Wine bottle ไม่สำเร็จ (wineboot ' + (r.timedOut ? 'หมดเวลา' : r.code) + ')');
    await d.run(wine, ['winecfg', '-v=win11'], env, 2 * 60e3);           // what MetaQuotes' own Linux script sets
    ok('สร้าง Wine bottle แล้ว');
  } else ok('มี Wine bottle อยู่แล้ว');

  // 3) MetaTrader 5
  if (!isFile(p.terminal)) {
    const setup = path.join(p.driveC, 'mt5setup.exe');
    d.progress('กำลังโหลดตัวติดตั้ง MT5 จาก MetaQuotes…');
    try { await d.download(MT5_SETUP_URL, setup, () => {}); } catch (e: any) { return bad('โหลดตัวติดตั้ง MT5 ไม่สำเร็จ: ' + (e && e.message)); }
    ok('โหลดตัวติดตั้ง MT5 แล้ว');
    d.progress('กำลังติดตั้ง MT5 — ถ้ามีหน้าต่างติดตั้งขึ้นมา กด Next / Finish ได้เลย');
    d.start(wine, [winPath(p, setup) as string, '/auto'], env);
    const until = Date.now() + 20 * 60e3;
    while (!isFile(p.terminal) && Date.now() < until) await d.sleep(3000);
    if (!isFile(p.terminal)) return bad('ติดตั้ง MT5 ไม่เสร็จใน 20 นาที — ลองกดติดตั้งใหม่อีกครั้ง');
    // the installer downloads the rest and then opens MT5 (not portable): give it time to finish, then close
    // everything in OUR bottle so the app can start MT5 its own way (portable + EA)
    await d.sleep(20000);
    if (isFile(server)) { await d.run(server, ['-k'], env, 60e3); await d.run(server, ['-w'], env, 60e3); }
    try { fs.unlinkSync(setup); } catch (_) { /* keep */ }
    ok('ติดตั้ง MT5 ในแอปแล้ว');
  } else ok('มี MT5 ในแอปอยู่แล้ว');
  return { ok: true, steps, wine, prefix: p.prefix, installDir: p.installDir };
}
