// Host key pair + paired devices of the remote channel: <userData>/remote.json (never settings.json, never in the settings backup).
// The host SECRET key is stored only encrypted by the OS (Electron safeStorage: Keychain / DPAPI / libsecret). When that is not
// available the remote channel refuses to turn on: the secret key is never written in plain text.
// The crypto adapter is injected so tests use a fake.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { newKeyPair, deviceId, b64enc, b64dec, cleanName, type KeyPair } from '../core/remote-proto';
export interface SecretCrypto { available(): boolean; encrypt(s: string): Buffer; decrypt(b: Buffer): string }
export interface StoredDevice { id: string; name: string; pk: string; createdAt: number; lastSeen: number }
/** what the settings window sees (no keys) */
export interface DeviceView { id: string; name: string; createdAt: number; lastSeen: number }
interface FileShape { v: 1; hostPk: string; hostSk: string; devices: StoredDevice[] }
export type StoreReady = { ok: true } | { ok: false; reason: string };
export interface RemoteStore {
  /** loads (or creates) the host keys; { ok:false, reason } when the secret key cannot be protected / read */
  ready(): StoreReady;
  hostKeys(): KeyPair;
  devices(): DeviceView[];
  /** public key of a paired device, null = unknown / revoked */
  devicePk(id: string): Uint8Array | null;
  deviceName(id: string): string;
  add(id: string, name: string, pk: Uint8Array): void;
  revoke(id: string): boolean;
  /** remember when a device was last seen (written to disk at most once a minute) */
  touch(id: string): void;
  flush(): void;
}
export const NO_SECURE_STORAGE = 'ระบบนี้ไม่มีที่เก็บกุญแจที่เข้ารหัส (Keychain / DPAPI / libsecret) — จึงไม่เปิดการเชื่อมต่อจากมือถือ/เว็บ เพื่อไม่ให้เก็บกุญแจลับเป็นข้อความธรรมดา';
export function createRemoteStore(o: { file: string; crypto: SecretCrypto; now?: () => number }): RemoteStore {
  const now = o.now || Date.now;
  let keys: KeyPair | null = null; let devices: StoredDevice[] = []; let dirty = false, lastWrite = 0;
  const write = (): void => {
    if (!keys) return;
    const f: FileShape = { v: 1, hostPk: b64enc(keys.publicKey), hostSk: o.crypto.encrypt(b64enc(keys.secretKey)).toString('base64'), devices };
    fs.mkdirSync(path.dirname(o.file), { recursive: true });
    const tmp = o.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(f, null, 2), { mode: 0o600 }); fs.renameSync(tmp, o.file);
    dirty = false; lastWrite = now();
  };
  const ready = (): StoreReady => {
    if (keys) return { ok: true };
    if (!o.crypto.available()) return { ok: false, reason: NO_SECURE_STORAGE };
    let f: Partial<FileShape> | null = null;
    try { f = JSON.parse(fs.readFileSync(o.file, 'utf8')) as Partial<FileShape>; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return { ok: false, reason: 'อ่าน remote.json ไม่ได้ — ลบไฟล์นี้เพื่อเริ่มจับคู่ใหม่' }; }
    if (f) {
      try {
        const pk = b64dec(f.hostPk), sk = b64dec(o.crypto.decrypt(Buffer.from(String(f.hostSk), 'base64')));
        if (!pk || pk.length !== 32 || !sk || sk.length !== 32) throw new Error('bad key');
        keys = { publicKey: pk, secretKey: sk };
      } catch (_) { return { ok: false, reason: 'ถอดรหัสกุญแจของแอปไม่ได้ (เปลี่ยนผู้ใช้เครื่องหรือ Keychain?) — ลบ remote.json แล้วจับคู่อุปกรณ์ใหม่' }; }
      devices = (Array.isArray(f.devices) ? f.devices : []).filter((d) => d && typeof d.id === 'string' && typeof d.pk === 'string' && b64dec(d.pk)?.length === 32)
        .map((d) => ({ id: d.id, name: cleanName(d.name), pk: d.pk, createdAt: +d.createdAt || 0, lastSeen: +d.lastSeen || 0 }));
      return { ok: true };
    }
    keys = newKeyPair(); devices = [];
    try { write(); } catch (e) { keys = null; return { ok: false, reason: 'เขียน remote.json ไม่ได้: ' + (e as Error).message }; }
    return { ok: true };
  };
  const view = (d: StoredDevice): DeviceView => ({ id: d.id, name: d.name, createdAt: d.createdAt, lastSeen: d.lastSeen });
  return {
    ready,
    hostKeys: () => { if (!keys) throw new Error('remote store not ready'); return keys; },
    devices: () => devices.map(view),
    devicePk: (id) => { const d = devices.find((x) => x.id === id); return d ? b64dec(d.pk) : null; },
    deviceName: (id) => devices.find((x) => x.id === id)?.name || '',
    add(id, name, pk) {
      const d: StoredDevice = { id, name: cleanName(name), pk: b64enc(pk), createdAt: now(), lastSeen: now() };
      if (deviceId(pk) !== id) throw new Error('device id does not match key');
      devices = [...devices.filter((x) => x.id !== id), d]; write();
    },
    revoke(id) { const n = devices.length; devices = devices.filter((x) => x.id !== id); if (devices.length === n) return false; write(); return true; },
    touch(id) { const d = devices.find((x) => x.id === id); if (!d) return; d.lastSeen = now(); dirty = true; if (now() - lastWrite > 60_000) { try { write(); } catch (_) { /* retried on the next touch */ } } },
    flush() { if (dirty) { try { write(); } catch (_) { /* disk gone */ } } },
  };
}
