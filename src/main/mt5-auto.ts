// MT5 auto-launch: the app starts MT5 itself (minimized) when MT5 is the price source and the EA isn't
// connected, restarts it if it dies, and closes it on quit — but only the copy the app started.
// Decision logic is pure (tested); spawning is done by the caller.
import type { LaunchPlan } from './mt5';

export interface AutoState {
  source: string; enabled: boolean; connected: boolean; running: boolean; launching: boolean;
  /** timestamps (ms) of previous launch attempts */
  tries: number[]; now: number; sinceStart: number; eaSeen: boolean; launchedByApp?: boolean;
}
export type AutoDecision =
  | { act: 'none'; why: 'off' | 'connected' | 'launching' | 'running' | 'wait' | 'gave-up' | 'cooldown' }
  | { act: 'launch'; withEA: boolean };
export interface Cmd { cmd: string; args: string[]; env: Record<string, string>; verbatim?: boolean }

/** What to do on each check. */
/** Quitting the app leaves MT5 running unless the user opts in (a saved value, true or false, always wins). */
export const DEFAULT_CLOSE_ON_QUIT = false;
export function decide(s: AutoState): AutoDecision {
  if (s.source !== 'mt5' || !s.enabled) return { act: 'none', why: 'off' };
  if (s.connected || s.launching) return { act: 'none', why: s.connected ? 'connected' : 'launching' };
  if (s.running) return { act: 'none', why: 'running' };                    // the user's own MT5, or still starting
  if (s.sinceStart < 4000) return { act: 'none', why: 'wait' };              // let an already-running EA reconnect first
  const recent = (s.tries || []).filter((t) => s.now - t < 3600e3);
  if (recent.length >= 3) return { act: 'none', why: 'gave-up' };            // crashed 3× in an hour: stop trying
  const last = recent[recent.length - 1];
  if (last !== undefined && s.now - last < 45e3) return { act: 'none', why: 'cooldown' };
  // first time ever (EA never seen) → open with the startup config that puts the EA on a chart;
  // afterwards MT5 restores its own charts (EA included), so a plain start avoids a second EA.
  return { act: 'launch', withEA: !s.eaSeen };
}

type Launchable = Pick<LaunchPlan, 'env'> & { launch: { cmd: string; args: string[] } };

/** macOS: the Wine virtual desktop every terminal the app starts goes into (name,size). wine's mac driver otherwise gives
 *  each Windows process with a window its own Dock icon, so one MT5 shows up as two or three apps; inside one virtual
 *  desktop all of them (every account, MetaEditor, LiveUpdate dialogs) share a single window and a single Dock icon.
 *  Programs started with the same desktop name join the desktop that is already open. */
export const MAC_DESKTOP = 'PriceTrackerMT5,1280x800';
export interface StartOpts { withEA: boolean; min: boolean; /** macOS: run inside MAC_DESKTOP (default true) */ desktop?: boolean }
/** Turn planLaunch()'s command into a minimized start.
 *  win: cmd /c start "" /min terminal64.exe …   ·   macOS (wine): wine explorer /desktop=… C:\…\terminal64.exe …
 *  (or wine start /min … with desktop: false) */
export function minimized(plan: Launchable, platform: string, withEA: boolean, desktop = true): Cmd { return startCmd(plan, platform, { withEA, min: true, desktop }); }
/** Start MT5 through `start` (detached, no console window): minimized for auto-launch, normal when the user has to log in
 *  (a new account). Windows: ONE verbatim command line — cmd's `start` needs the empty title "" and quoted paths with spaces. */
export function startCmd(plan: Launchable, platform: string, { withEA, min, desktop = true }: StartOpts): Cmd {
  const args = plan.launch.args.filter((a) => withEA || !/^\/config:/i.test(a));
  const mn = min ? ['/min'] : [];
  if (platform === 'win32') {
    const q = (x: string): string => (/\s/.test(x) ? (x.includes(':') && x.startsWith('/') ? x.replace(/^(\/\w+:)(.*)$/, '$1"$2"') : `"${x}"`) : x);
    return { cmd: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"start ""${mn.length ? ' /min' : ''} ${[plan.launch.cmd, ...args].map(q).join(' ')}"`], env: plan.env || {}, verbatim: true };
  }
  // the virtual desktop window replaces /min (wine's /min only minimizes the terminal's own window, the extra Dock icons stay)
  if (desktop) return { cmd: plan.launch.cmd, args: ['explorer', '/desktop=' + MAC_DESKTOP, ...args], env: plan.env || {} };
  return { cmd: plan.launch.cmd, args: ['start', ...mn, ...args], env: plan.env || {} };
}
/** Graceful close of the terminal the app started (WM_CLOSE, no force). */
export function closeCmd(plan: Launchable, platform: string): Cmd {
  if (platform === 'win32') return { cmd: 'taskkill', args: ['/IM', 'terminal64.exe'], env: {} };
  return { cmd: plan.launch.cmd, args: ['taskkill', '/IM', 'terminal64.exe'], env: plan.env || {} };
}
/** Close ONE account's terminal (multi-account).
 *  Windows: taskkill /PID <pid> (WM_CLOSE, no /F) — only that terminal.
 *  macOS: all accounts share the bottle's wine, whose taskkill only knows image names: when every terminal in the
 *  bottle was started by the app (`all`), close them together with wine's taskkill (graceful); otherwise send SIGTERM
 *  to that terminal's process only, so the user's own MT5 stays open. */
export function closeOne(plan: Launchable, platform: string, { pid, all }: { pid: number | null; all: boolean }): Cmd | null {
  if (platform === 'win32') return pid ? { cmd: 'taskkill', args: ['/PID', String(pid)], env: {} } : null;
  if (all) return closeCmd(plan, platform);
  return pid ? { cmd: 'kill', args: ['-TERM', String(pid)], env: {} } : null;
}
