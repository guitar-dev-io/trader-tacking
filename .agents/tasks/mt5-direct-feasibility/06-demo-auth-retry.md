# 06 Demo authentication retry (unauthenticated probes only)
Date of run: this session. No credentials were read, sent or written in this step. Logs: `scratch/logs/dirprobe.log` (directory), `scratch/logs/certs.log` (openssl). Program: `scratch/dirprobe` (TLS-patched engine, exported SearchMQ / SearchMT5IO / Search).

## 1. Disk
`df -h /`: data volume 460Gi, 423Gi used, 443Mi free, 100%. Removed only my own artifact: `scratch/tools/zig.tar.xz` (43 MB, failed download). Kept `scratch/gocache` (119 MB) and `scratch/tools/go` (271 MB), which the probes need. No user files deleted.

## 2. Directory lookup (PASS = request ran; result below)
| Endpoint | "BrexCapital-Demo" | "BrexCapital-Server" | "Brex" |
|---|---|---|---|
| SearchMQ (MetaQuotes directory) | 1 company, `BrexCapital-Server` only | same | same |
| SearchMT5IO (mt5.mtapi.io) | HTTP 201, 0 results | HTTP 201, 0 results | HTTP 201, 0 results |
| Search (search.mtapi.io, plain HTTP) | HTTP 404 | HTTP 404 | HTTP 404 |

Entry returned by SearchMQ: company `Brex Capital (Pty) Ltd`, name `BrexCapital-Server`, site `www.brexcapital.com`, IsDemo=false, 12 access points:
207.148.127.165, 139.180.223.33, 51.79.163.128, 18.140.101.106, 89.21.67.78 (each on :443 and :1950); 31.14.254.223:443; 15.235.229.27:443.
**No `BrexCapital-Demo` entry exists in any directory.** (Query by exact name still returned the live server, so the directory does not know the demo name.)

## 3. TLS identity per access point (openssl s_client, port 443, 7 hosts)
All 7 hosts present the same certificate:
- Subject: O=CloudFlare, Inc., OU=CloudFlare Origin CA, CN=CloudFlare Origin Certificate
- Issuer: Cloudflare Origin SSL Certificate Authority (US, San Francisco)
- SAN: `*.qrsfx.com`, `mt5.qrsfx.com`. Valid 2025-09-17 to 2040-09-13.
- SHA-256 fingerprint: 41:F3:A2:41:DC:A9:E9:09:C0:AE:1F:62:2B:83:85:27:25:9E:67:45:3E:63:AC:0F:D1:F4:F3:85:0A:D4:95:B2
- Verification with system roots: FAIL on all 7 ("unable to get local issuer certificate", code 21).
Port 1950 was not probed.

## 4. Local MT5 sources (read-only; accounts.dat and credential files not opened)
Searched `/Applications/MetaTrader 5.app`, `~/Library/Application Support/net.metaquotes.wine.metatrader5` (config/servers.dat, dnsperf.dat, terminal.ini, logs, MQL5/logs, Bases), `mt5-sample`, `mt5-native-lab`.
- Only server name found: `BrexCapital-Server` (terminal.ini, terminal journals, `Bases/BrexCapital-Server` data dir).
- `BrexCapital-Demo`: no occurrence anywhere.
- No Brex host:port found. servers.dat, dnsperf.dat and logs contain no Brex address (journals only show local 127.0.0.1 bridge ports).

## 5. Authenticated login decision: NOT TESTED
Conditions for sending the demo password were not met:
1. The cert does not chain to a trusted root. Pinning is possible (fingerprint above), but a Cloudflare Origin CA cert can be issued by any Cloudflare account, so a pin proves only "same cert as observed", not that the host belongs to Brex.
2. The only link to Brex is the directory's access-point list for `BrexCapital-Server`. The SAN names `qrsfx.com`, a domain with no evidence in the directory or local files tying it to Brex or a named platform provider. I did not research it further.
3. Those access points are listed for a live server (IsDemo=false), not for `BrexCapital-Demo`. The demo login could be sent to a real-account server, and the demo server's address is unknown.
No login command, no read-only calls, no sessions were used (0 sessions). All authenticated items stay NOT TESTED.

## Needed to proceed
The demo server's access point (host:port) from the broker (or the Demo entry shown in MT5's server list/login screen), plus confirmation that `qrsfx.com` is Brex's platform host. Then pin that exact cert/SPKI and run the read-only suite.
