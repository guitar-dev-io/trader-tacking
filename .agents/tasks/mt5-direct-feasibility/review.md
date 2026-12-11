# Independent review of report.md (pass 2)
Verdict: CHANGES_REQUESTED (1 blocker). The two blockers from pass 1 are fixed.

## Blocker
1. **Section 4 follow-up probes have no recorded evidence.**
   - report.md section 4, "Follow-up probes (scratch/dirtest, openssl)", states: directory search for "Brex" returned one entry `BrexCapital-Server`, `www.brexcapital.com`, 12 access points, `IsDemo:false`. It also lists four IPs and says they present a Cloudflare Origin CA certificate with SAN `*.qrsfx.com, mt5.qrsfx.com` that `openssl` cannot verify.
   - A grep for `qrsfx` over the scratch dir (excluding gocache and tools) and the notes finds nothing except report.md. `dirtest/` has only `main.go` and `go.mod`, with no output file. No `.log` holds the openssl result. 00-05 contain only the 404 line and no `qrsfx`, 12-access-point or `IsDemo` content.
   - Consequence: these results appear only in the report. They are not traceable to a note, a saved command output or a source read. They drive blocker 1, blocker 7 and the "pin the Origin CA" decision request.
   - Correction: re-run the dirtest and `openssl s_client` (unauthenticated, no credentials) and save redacted output to scratch logs and a note, or mark these statements as "observed, output not saved, NOT VERIFIED" and drop the cert claims from blockers 1 and 7.

## Verified
- Pass 1 blockers: section 4 now reports a real run. `authtest/run.log` shows "login FAIL ... server not found ... HTTP 404", with only set/not-set flags printed. The zig tarball (44,892,040 B) remains, matching 04-native.md and the report. Disk: 239Mi free on the data volume.
- Credentials: the password and login values from `~/.mt5-demo.env` were grepped (fixed-string) across the task dir and scratch, excluding tools and .git. There were no hits. The report does name the server name `BrexCapital-Demo`, which is not a secret. `git status` shows only untracked `.agents/` paths and no app changes.
- Labels: every authenticated item is NOT TESTED. Login is correctly NOT TESTED because the lookup failed first. Fake-server engine tests are labeled as such.
- Builds (5 rows): sizes and artifacts match `native/out` exactly. The arm64 loader log matches. x64 partial load is disclosed. The Windows log shows mingw not found and "no space left on device".
- TLS: pristine `ws.go:77` has `InsecureSkipVerify: true`, and `search.go:24` is plain HTTP. The patched copy has no non-test hits. The report states the authtest still used the patched engine's HTTP directory fallback, which was not removed, and discloses it.
- Licensing and ToS: MIT and "Copyright (c) 2026 voorz" match. The DESIGN.md "carries no license" quote matches. The VCG section 4.12 quote is in `legal/vcg.txt` line 179, and a grep finds no clause on APIs or automation. Source and inference are separated, and secondary and press sources are labeled. The report says the content is not legal advice, requires legal review, and lists the primary EULA, Mauritius terms and app-store policy as unread.
- Verdicts: per-platform CONDITIONAL GO and the web/PWA NO-GO follow from the evidence. The conditions are explicit.
