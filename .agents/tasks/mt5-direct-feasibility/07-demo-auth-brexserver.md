# 07 Demo authentication on BrexCapital-Server (NOT TESTED: no MT5 websocket endpoint)
Logs: `scratch/logs/brex-demo.log` (program run), `scratch/logs/brex-cert-recheck.log` (openssl re-check). Program: `scratch/brextest` (TLS-patched engine plus two scratch hooks: an account gate that runs before the symbol list, and a transport-drop helper for the reconnect test). No credentials appear in either log or here. Login shown as `***13` only.

## What ran
1. Env file read at runtime. Server is `BrexCapital-Server`; login and password set.
2. SearchMQ (MetaQuotes directory only) returned company `Brex Capital (Pty) Ltd`, name `BrexCapital-Server`, directory IsDemo=false, 12 access points. Chosen: `207.148.127.165:443` (first :443 entry).
3. Before dialing, the program fetched the certificate that access point presents and compared its SHA-256 to the approved pin (41:F3:A2:41:...:D4:95:B2). The plan was to pin by adding that leaf as the only trust anchor with hostname `mt5.qrsfx.com`, plus a connect-time fingerprint re-check, with no InsecureSkipVerify.
4. The fingerprint differed: observed `04:13:CF:C2:...:5B:B1:DB:D9`. Per condition 1 the program stopped. **0 sessions, 0 login commands, no credentials sent.**

## Why it differs (openssl, unauthenticated, `brex-cert-recheck.log`)
The access points choose the certificate by SNI. Both are Cloudflare Origin CA certificates (same subject/issuer, SAN `*.qrsfx.com, mt5.qrsfx.com`):
| Connection | SHA-256 |
|---|---|
| No SNI (connect by IP, as earlier probes did) | 41:F3:A2:41:...:D4:95:B2 (the approved pin) |
| SNI `mt5.qrsfx.com`, tried 3 times on 207.148.127.165 and once each on 139.180.223.33 and 51.79.163.128 | 04:13:CF:C2:...:5B:B1:DB:D9 (stable, not approved) |
Go verifies the hostname against the same `ServerName` it sends as SNI. Without SNI the server returns the approved cert, but the cert has no IP SAN, so a verifying client cannot accept it. With a matching name the server returns the other cert. Under "pin the approved fingerprint, never InsecureSkipVerify", there is no connection that satisfies both. I did not work around this (for example by adding InsecureSkipVerify with a pin-only callback, or by trusting the 04:13 cert) because both are outside the stated conditions.

## Results
| Item | Result | Evidence |
|---|---|---|
| Directory lookup of BrexCapital-Server via SearchMQ | PASS | brex-demo.log |
| TLS pin check at connect time | FAIL (fingerprint mismatch, by SNI) | brex-demo.log, brex-cert-recheck.log |
| Login | NOT TESTED | no session opened |
| Demo vs real detection | NOT TESTED | never reached. The gate was built to treat an account as demo only when the server's account group contains "demo", and to stop otherwise. The directory says IsDemo=false for this server name, so the answer is unknown |
| Account info, symbols, quotes, D1/H1 candles, positions, pending orders, history, reconnect, round-trip timing, protocol errors | NOT TESTED | blocked by login |
| Second concurrent session | NOT TESTED | not opened |
| Real/live account detected | No, but also not determined. No session was opened | |

## To unblock (needs your decision)
- A. Approve the SNI cert 04:13:CF:C2:...:5B:B1:DB:D9 as the pin (connect with SNI `mt5.qrsfx.com`, fully verifying). Same trust basis as before: a Cloudflare Origin cert is not tied to Brex beyond the MetaQuotes access-point listing.
- B. Or approve pin-only verification of the no-SNI cert 41:F3:...:D4:95:B2 (requires InsecureSkipVerify=true plus a strict VerifyPeerCertificate fingerprint check, since the cert has no IP SAN).
- Also decide the demo/real gate: the directory marks this server IsDemo=false, so a demo account sharing the live server is only identifiable by the account group in the login response. I would stop if the group lacks "demo".

## Run 2 (after the decision: pin 04:13 cert, option A)
Pin used (full): `04:13:CF:C2:47:2C:CB:0D:16:2B:14:31:07:58:90:1F:90:78:41:83:5B:C8:B5:44:9A:E5:BE:B8:5B:B1:DB:D9`. Logs: `scratch/logs/brex-demo-run2.log`, `brex-demo-run3.log`, `brex-ws-probe.log`. The 41:F3 cert was not accepted.
- Access point from SearchMQ: 207.148.127.165:443. SNI `mt5.qrsfx.com`. Verification: pinned leaf as sole trust anchor (chain and hostname checked) plus a VerifyPeerCertificate fingerprint check. No InsecureSkipVerify. Result: TLS handshake **PASS**, "connect-time fingerprint re-check: match".
- The websocket upgrade `GET /terminal` was rejected with **HTTP 404** (run 2 with Host = IP, run 3 with Host and Origin = `mt5.qrsfx.com`). This happens before the auth handshake and before the login command, so **no credentials were sent and 0 login attempts were made**.
- Unauthenticated probe over the pinned-name TLS (`brex-ws-probe.log`), 5 hosts on :443 plus 207.148.127.165:1950:
  - `GET /terminal` with websocket Upgrade headers: 404 on all 6.
  - `GET /` : 301 to `https://mt5.qrsfx.com/terminal`, yet a plain `GET /terminal` returns 404. Plain `/terminal/`, `/terminal/ws`: 404. `/ws`: 403.
  - These hosts are Cloudflare-fronted and do not expose the websocket path that the engine uses (`/terminal`). The directory lists them for the native MT5 client protocol, not necessarily for the web terminal protocol. This is an inference from the 404/301 responses, not confirmed with Brex.
- I did not guess other paths, hosts or protocols, because that is scanning outside the sanctioned test.

## Updated results
| Item | Result | Evidence |
|---|---|---|
| Directory lookup via SearchMQ | PASS | brex-demo-run2.log |
| TLS pin (04:13) at connect time | PASS | brex-demo-run2.log |
| Websocket upgrade to the MT5 web-terminal path | FAIL (HTTP 404 on all 5 hosts tested on :443, and on :1950) | brex-demo-run3.log, brex-ws-probe.log |
| Login, demo/real detection, account, symbols, quotes, candles, positions, orders, history, reconnect, timing | NOT TESTED | never reached |
| Second concurrent session | NOT TESTED | not opened |
| Real/live account detected | No session opened, so unknown (none detected) | |

## Implication
Brex's published access points do not serve the websocket web-terminal endpoint that voorz/mtapi speaks. The engine can only reach Brex if Brex exposes MT5 Web Terminal on some other host or path, which I could not confirm. This is a per-broker compatibility risk. The same engine did resolve and verify TLS for VCGMarkets-Server earlier (see report.md section 2), so a VCG demo account would be the faster way to exercise the authenticated read-only suite.
