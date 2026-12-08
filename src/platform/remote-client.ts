// Web / Android wiring of the remote channel client (the logic is in src/core/remote-client-core.ts).
// Imported only by bridge.ts, which the desktop build replaces with bridge-desktop.ts: no remote-client code ships on desktop.
//  • storage: localStorage (the Capacitor Preferences plugin is not a dependency). The device secret key is in it, so the Android
//    manifest turns off backup (allowBackup=false) and the key never goes into settings, logs or URLs.
//    Known limit: on web the key is readable by any script on this origin; on Android it relies on allowBackup=false (no Keystore yet).
//  • transport: Android = CapacitorHttp (native HTTP, no WebView mixed-content / CORS rules), browser = fetch.
import { CapacitorHttp } from '@capacitor/core';
import { RemoteClient } from '../core/remote-client-core';
import type { HttpReply, RemoteStorage, RemoteTransport } from '../core/remote-client-core';

const KEY = 'remote.device.v1';
const storage: RemoteStorage = {
  read: () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } },
  write: (v) => { try { localStorage.setItem(KEY, v); } catch (_) { /* storage full / private mode */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch (_) { /* ignore */ } },
};
const HEADERS = { 'Content-Type': 'text/plain' };   // a "simple" content type: no CORS preflight in the browser; the host accepts it

function fetchTransport(): RemoteTransport {
  return {
    async post(url, body, timeoutMs): Promise<HttpReply> {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
      try { const r = await fetch(url, { method: 'POST', headers: HEADERS, body, cache: 'no-store', signal: ac.signal }); return { status: r.status, body: await r.text() }; }
      finally { clearTimeout(t); }
    },
  };
}
function nativeTransport(): RemoteTransport {
  return {
    async post(url, body, timeoutMs): Promise<HttpReply> {
      const r = await CapacitorHttp.request({ url, method: 'POST', headers: HEADERS, data: body, readTimeout: timeoutMs, connectTimeout: 6000, responseType: 'text' });
      return { status: r.status, body: typeof r.data === 'string' ? r.data : JSON.stringify(r.data) };
    },
  };
}
/** a page opened from the host itself (http://<host>:8788/app/) pairs and polls same-origin */
function pageOrigin(native: boolean): string | undefined {
  if (native || location.protocol !== 'http:' || !location.pathname.startsWith('/app')) return undefined;
  return location.origin;
}
export function createRemoteClient(native: boolean, log: (level: 'info' | 'warn' | 'error', msg: string) => void): RemoteClient {
  return new RemoteClient({ storage, transport: native ? nativeTransport() : fetchTransport(), deviceName: native ? 'Android' : 'Web', sameOrigin: pageOrigin(native), log });
}
/** true when this page is https and so cannot call a plain-http LAN host (mixed content) */
export function blockedByHttps(native: boolean): boolean { return !native && location.protocol === 'https:'; }
