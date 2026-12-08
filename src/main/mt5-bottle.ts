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
/** Windows Python + the MetaTrader5 package, installed into the bottle for the Python bridge (mt5/pt_bridge.py), which
 *  stands in for the EA: no EA on a chart, no WebRequest / algo trading setting. python.org publishes only an MD5 for
 *  the embeddable zip; the wheels are checked by their PyPI sha256. */
export interface PyFile { url: string; md5?: string; sha256?: string }
export const PY_EMBED: PyFile = { url: 'https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip', md5: '6d9aa08531d48fcc261ba667e2df17c4' };
export const PY_WHEELS: PyFile[] = [
  { url: 'https://files.pythonhosted.org/packages/c5/46/2d85a3ea15a93123e6b4c49ff600e59c0bb9d0c3fc84462091595b76d8ff/metatrader5-5.0.6231-cp311-cp311-win_amd64.whl',
    sha256: '1e0fb5e43437f426be3e5aef614f6798a918377db4cdb380593a66d1908f918d' },
  { url: 'https://files.pythonhosted.org/packages/c5/31/7fc6239c12bce7e931463251cca4426c465e1876ba3cc785402ef4dd8f4e/numpy-2.4.6-cp311-cp311-win_amd64.whl',
    sha256: '1e254a00cdf42b1e4d5b3d68d33af63268d41340d8885df2ab6470f2e1500147' },
];
/** mt5/pt_bridge.py PY_VERSION: a running bridge that reports less (or nothing) is restarted with the bundled one. */
export const PY_BRIDGE_VERSION = 5;
/** MetaQuotes' own installer (the one metatrader5.com links to). */
export const MT5_SETUP_URL = 'https://download.terminal.free/cdn/web/metaquotes.ltd/mt5/mt5setup.exe';

export interface BottlePaths {
  root: string; prefix: string; driveC: string; wineRoot: string; downloads: string;
  /** MT5 install folder inside the bottle (portable: the data lives here too) */
  installDir: string; terminal: string;
  /** Windows Python for the bridge (C:\\PriceTracker\\python) */
  pyDir: string; python: string; bridge: string;
}
export function bottlePaths(userData: string): BottlePaths {
  const root = path.join(userData, 'mt5'), prefix = path.join(root, 'bottle'), driveC = path.join(prefix, 'drive_c');
  const installDir = path.join(driveC, 'Program Files', 'MetaTrader 5');
  const pyDir = path.join(driveC, 'PriceTracker', 'python');
  return { root, prefix, driveC, wineRoot: path.join(root, 'wine'), downloads: path.join(root, 'downloads'), installDir, terminal: path.join(installDir, 'terminal64.exe'),
    pyDir, python: path.join(pyDir, 'python.exe'), bridge: path.join(pyDir, 'pt_bridge.py') };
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
/** Python + the MetaTrader5 package are in the bottle. */
export const pyReady = (p: BottlePaths): boolean => isFile(p.python) && isFile(path.join(p.pyDir, 'Lib', 'site-packages', 'MetaTrader5', '__init__.py'));
/** The embeddable Python ignores site-packages until its ._pth file lists it and enables `import site`. */
export function pthWithSite(txt: string): string {
  const lines = txt.split(/\r?\n/).filter((l) => l !== '');
  const out = lines.map((l) => (/^#\s*import site\s*$/.test(l) ? 'import site' : l));
  if (!out.some((l) => /^Lib[\\/]site-packages$/i.test(l.trim()))) out.splice(Math.max(0, out.findIndex((l) => l === 'import site')), 0, 'Lib\\site-packages');
  if (!out.includes('import site')) out.push('import site');
  return out.join('\r\n') + '\r\n';
}
/** The Python bridge command (Windows paths inside the bottle). */
/** MT5's Config/common.ini with the "Algo Trading" button on ([Experts] Enabled=1): orders from Python need it, like an EA.
 *  Only that one key changes; a missing file or section is created. */
export function withAlgoTrading(ini: string): string {
  const nl = '\r\n';
  const lines = ini ? ini.replace(/\r\n/g, '\n').split('\n') : [];
  let sec = -1;
  for (let i = 0; i < lines.length; i++) if (/^\s*\[experts\]\s*$/i.test(lines[i] as string)) { sec = i; break; }
  if (sec < 0) { while (lines.length && !(lines[lines.length - 1] as string).trim()) lines.pop(); return [...lines, ...(lines.length ? [''] : []), '[Experts]', 'Enabled=1', ''].join(nl); }
  let end = lines.length;
  for (let i = sec + 1; i < lines.length; i++) if (/^\s*\[/.test(lines[i] as string)) { end = i; break; }
  for (let i = sec + 1; i < end; i++) if (/^\s*enabled\s*=/i.test(lines[i] as string)) { lines[i] = 'Enabled=1'; return lines.join(nl); }
  lines.splice(sec + 1, 0, 'Enabled=1');
  return lines.join(nl);
}
/** read / write common.ini in MT5's own encoding (UTF-16LE with BOM; plain UTF-8 is read too) */
export function setAlgoTrading(installDir: string): boolean {
  const f = path.join(installDir, 'Config', 'common.ini');
  let txt = '';
  try { const b = fs.readFileSync(f); txt = b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('utf8'); } catch (_) { /* first start */ }
  const out = withAlgoTrading(txt);
  if (out === txt) return false;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(out, 'utf16le')]));
  return true;
}
export function bridgeArgs(p: BottlePaths, o: { port: number; hide: boolean; dir?: string }): string[] {
  const dir = o.dir || p.installDir;
  return [winPath(p, p.python) as string, winPath(p, p.bridge) as string, '--port', String(o.port), '--terminal', winPath(p, path.join(dir, 'terminal64.exe')) as string, '--portable',
    ...(o.hide ? ['--hide'] : []), '--log', winPath(p, path.join(dir, 'logs', 'pt_bridge.log')) as string];
}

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

export async function sha256File(file: string, algo = 'sha256'): Promise<string> {
  return new Promise((res, rej) => { const h = crypto.createHash(algo); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });
}
/** Download one pinned file and check it; returns the local path or throws with a reason. */
async function fetchChecked(d: SetupDeps, f: PyFile, dir: string): Promise<string> {
  const file = path.join(dir, decodeURIComponent(path.basename(new URL(f.url).pathname)));
  const want = f.sha256 ? ['sha256', f.sha256] : f.md5 ? ['md5', f.md5] : null;
  if (!want) throw new Error('no checksum for ' + f.url);
  if (isFile(file) && (await sha256File(file, want[0] as string)) === want[1]) return file;
  await d.download(f.url, file + '.part', () => {});
  fs.renameSync(file + '.part', file);
  if ((await sha256File(file, want[0] as string)) !== want[1]) { try { fs.unlinkSync(file); } catch (_) { /* gone */ } throw new Error(path.basename(file) + ': checksum ไม่ตรง'); }
  return file;
}
/** Python + MetaTrader5 package into the bottle (unzip only: the embeddable Python has no pip). */
export async function setupPython(p: BottlePaths, d: SetupDeps, o: { embed?: PyFile; wheels?: PyFile[] } = {}): Promise<{ ok: boolean; t: string }> {
  if (pyReady(p)) return { ok: true, t: 'มี Python ในแอปอยู่แล้ว' };
  fs.mkdirSync(p.downloads, { recursive: true }); fs.mkdirSync(p.pyDir, { recursive: true });
  try {
    d.progress('กำลังโหลด Python สำหรับตัวเชื่อม MT5…');
    const zip = await fetchChecked(d, o.embed || PY_EMBED, p.downloads);
    if ((await d.run('/usr/bin/unzip', ['-o', '-q', zip, '-d', p.pyDir], {}, 5 * 60e3)).code !== 0) return { ok: false, t: 'แตกไฟล์ Python ไม่สำเร็จ' };
    const pth = fs.readdirSync(p.pyDir).find((n) => /^python\d+\._pth$/i.test(n));
    if (pth) fs.writeFileSync(path.join(p.pyDir, pth), pthWithSite(fs.readFileSync(path.join(p.pyDir, pth), 'utf8')));
    const site = path.join(p.pyDir, 'Lib', 'site-packages'); fs.mkdirSync(site, { recursive: true });
    for (const w of o.wheels || PY_WHEELS) {
      d.progress('กำลังโหลด ' + path.basename(new URL(w.url).pathname).split('-').slice(0, 2).join(' ') + '…');
      const f = await fetchChecked(d, w, p.downloads);
      if ((await d.run('/usr/bin/unzip', ['-o', '-q', f, '-d', site], {}, 5 * 60e3)).code !== 0) return { ok: false, t: 'แตกไฟล์ ' + path.basename(f) + ' ไม่สำเร็จ' };
    }
  } catch (e: any) { return { ok: false, t: 'ติดตั้ง Python ไม่สำเร็จ: ' + (e && e.message) }; }
  return pyReady(p) ? { ok: true, t: 'ติดตั้ง Python + MetaTrader5 package ในแอปแล้ว' } : { ok: false, t: 'ติดตั้ง Python แล้วแต่หา MetaTrader5 package ไม่เจอ' };
}
const mb = (n: number): string => (n / 1048576).toFixed(0);
export const wineEnv = (p: BottlePaths): Record<string, string> => ({ WINEPREFIX: p.prefix, WINEDEBUG: '-all', WINEARCH: 'win64' });

/** Set up (or finish setting up) the app's own Wine + MT5. Safe to run again: done steps are skipped.
 *  `wine`: a wine binary already chosen (settings) — used as is when it exists. */
export async function runSetup(o: { userData: string; arch: string; wine?: string | null; deps: SetupDeps; builds?: WineBuild[]; py?: { embed?: PyFile; wheels?: PyFile[] } }): Promise<SetupResult> {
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

  // 4) Python bridge (no EA needed)
  const py = await setupPython(p, d, o.py);
  if (!py.ok) return bad(py.t);
  ok(py.t);
  return { ok: true, steps, wine, prefix: p.prefix, installDir: p.installDir };
}
