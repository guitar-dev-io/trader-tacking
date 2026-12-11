# 03 Compatibility, licensing, ToS
Scratch: `/Users/anuwat.t/_private/mt5-direct-feasibility-scratch` (probe copy `mtapi-probe/cmd/hs`, copied from the TLS-fixed `mtapi-patched`). The app and its worktrees were not modified. No credentials were used or written. No login, trade or credential message was sent. Authenticated tests: NOT TESTED in this step.

## A. Compatibility
| Item | Result | Evidence |
|---|---|---|
| VCG Markets offers MT5 | Established | https://vcgmarkets.com/platforms ("desktop, laptop, mobile", "Desktop and Web" heading) |
| VCG publishes a web terminal URL / server name | NOT TESTED (not found). The public pages say "Web" but I fetched no URL or server list. | same page |
| VCG MT5 server names resolve | PASS. `VCGMarkets-Server` returned 5 access points, `VCGMarketsSC-Server` returned 4, through the engine's directory lookup | probe run |
| Web terminal endpoint | PASS (reachable). Access points are IP:443 hosts serving WSS path `/terminal`. The VCG public host `vcgmarkets.com` is not itself the endpoint | probe run |
| Discovery method | Established from code (see 02-engine.md): server name goes to MetaQuotes directory `updates.metaquotes.net`, then `mt5.mtapi.io`, then plain-HTTP `search.mtapi.io`. A pinned host skips discovery. Not a `/terminal` page scrape | search.go, client.go |
| Other brokers (discovery only, no connection) | `Exness-MT5Trial17` 6 IPs; `ICMarketsSC-Demo` 26 IPs; `Pepperstone-Demo` 15 IPs. Resolving a name does not prove the web terminal accepts logins. | probe run |
| `BrexCapital-Demo` (name from parent notification) | FAIL discovery: "server not found ... search returned HTTP 404". Needs a pinned `Config.Host` or another directory source before the auth test. | probe run |
| Brokers with empty symbol list | RoboForex-ECN, TradeMaxGlobal-Demo, XMGlobal-MT5 (per author's notes, not tested by me) | mtapi/DESIGN.md:172-176 |
| MetaQuotes web terminal docs pages | NOT TESTED. `metatrader5.com/en/terminal/help/startworking/web_terminal` and `/en/terms` returned 404. | fetch |

Open issue found: the TLS-fixed build dials by IP. The strict default then fails (`x509: cannot validate certificate for <ip> because it doesn't contain any IP SANs`). Callers must set `Config.TLSConfig.ServerName` to the cert name (`vcgmarkets.com` works). For brokers whose cert name is unknown, the name must come from the broker or from the directory. This needs a design decision before production.

## B. Unauthenticated live checks (VCGMarkets-Server, first access point 18.132.145.190:443)
| Check | Result |
|---|---|
| DNS (vcgmarkets.com) | PASS, resolves (CloudFront / AWS addresses) |
| TLS | PASS. TLS 1.3 (`openssl`: TLS_AES_128_GCM_SHA256), chain length 3, leaf `*.vcgmarkets.com`, issuer Go Daddy Secure Certificate Authority - G2, `Verification: OK`, valid 2026-01-02 to 2027-02-03. Verified with `ServerName=vcgmarkets.com` |
| TLS with IP as name | FAIL (no IP SANs), see above |
| WebSocket upgrade `/terminal` | PASS |
| Protocol handshake, command 0 (zero payload, static key) | PASS: 120-byte response, 103 bytes decrypted. Session key not printed. Login (command 28) not sent. |
| Reachability of all points | 3 of 5 VCG points completed TLS; 2 closed the connection with EOF (earlier probe) |

## C. Licensing
| Item | Finding |
|---|---|
| voorz/mtapi | MIT, "Copyright (c) 2026 voorz" (LICENSE). Requires keeping the copyright and permission notice in copies |
| Upstream | DESIGN.md:14-23 says the reference Python client "carries no license" and that mtapi is an original port from documented behaviour. Not verifiable; identical static key and constants (02-engine.md). Inference: a copyright or provenance risk remains. Needs legal review |
| Dependencies | `go list -m all` lists only `github.com/voorz/mtapi`. No third-party Go modules, no go.sum. Stdlib is BSD-3 (Go) |
| App license | `LICENSE`: proprietary, "All rights reserved", Price Tracker 3.2.1 (`package.json` "SEE LICENSE IN LICENSE"). It states the app is a read-only display tool and "does not place orders". A `NOTICE` file exists for third-party components |
| Compatibility | MIT code can be included in a proprietary app. Required: add mtapi's MIT text to NOTICE. Inference, not legal advice. Any trade feature conflicts with the app's own "does not place orders" statement and in-app terms |

## D. ToS / protocol restrictions
Established from sources I read:
1. MetaTrader EULA summary (secondary source, not the EULA text): user may not "reverse engineer, decrypt, decompile or disassemble the product, gain unauthorized access to its databases and network protocols". https://wiki.licenseware.io/wiki/metaquotes-metatrader-end-user-license-agreements/
2. MetaQuotes notice to brokers, quoted by press: "No Modifications: You will not ... create other software based on the MetaQuotes' software." (MT4/MT5 client terminal licence para 2.3, 2013). https://www.financemagnates.com/forex/brokers/metaquotes-warns-brokers-about-illegal-plugins/
3. MQL5.com Terms of Use 3.7: no access to mql5.com "through any automated means, including use of scripts". This covers the website, not the trading protocol. https://www.mql5.com/en/about/terms
4. VCG Seychelles Client Service Agreement (Nov 2025, read via local text extraction), section 4.12 lists "latency arbitrage, quote manipulation, or abuse of platform infrastructure" among prohibited behaviour. I found no clause naming third-party clients, APIs or automation. Section on credentials: client must keep login credentials confidential. https://cdn.vcgmarkets.com/doc_syc/VCG_Sez_Client_Service_Agreement_Nov_2025.pdf
5. Not fetched, so NOT TESTED: the primary MT5 EULA text, the MT5 Web Terminal terms, VCG Markets Ltd (Mauritius) terms, and the VCG website terms of use. The MT5 EULA is shown in the installer (https://www.metatrader5.com/en/terminal/help/start_advanced/installation).

Inferences (not stated by any source I read):
- mtapi is a client that was built from reverse-engineered protocol behaviour. EULA clauses on reverse engineering and "other software based on the MetaQuotes' software" may be argued to apply to its authors, and possibly to users. I have not read the primary EULA, so confidence is low.
- The command-0 handshake and directory lookup imitate a MetaQuotes terminal (spoofed user agent, fingerprint cookie, per 02-engine.md). Servers may block or change protocol without notice. Build 5830 is hard-coded.
- No source I read grants third-party clients access to the web terminal protocol, and none expressly forbids it for end users. Confidence: low to medium.

Needs legal review before any shipping: EULA applicability to a third-party client, the spoofed directory requests, and the broker-level terms for each VCG entity.

## Status by item
| Item | Label |
|---|---|
| VCG endpoint reachable, TLS valid, WS upgrade, cmd0 | PASS |
| VCG web terminal URL published by broker | NOT TESTED |
| BrexCapital-Demo discovery | FAIL |
| Authenticated login / reads | NOT TESTED (this step) |
| MIT licence, no dependencies | PASS |
| Upstream provenance | Unresolved, legal review |
| Primary MetaQuotes EULA / VCG Mauritius terms | NOT TESTED |
