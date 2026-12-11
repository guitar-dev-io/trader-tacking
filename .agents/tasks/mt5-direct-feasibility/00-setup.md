# 00 Setup

Host: macOS arm64. Scratch: /Users/anuwat.t/_private/mt5-direct-feasibility-scratch
Clone: /Users/anuwat.t/_private/mt5-direct-feasibility-scratch/mtapi
Commit sha: 5fa9cb411aadaeac2e5d049c11291dd76518e762

## Toolchains
| Tool | Status | Detail |
|---|---|---|
| go | MISSING | not on PATH; need Go toolchain (version per mtapi go.mod) |
| Android SDK | FOUND | ANDROID_HOME=/Users/anuwat.t/Library/Android/sdk (platforms 31-37, build-tools, cmake, cmdline-tools) |
| Android NDK | FOUND (env unset) | ANDROID_NDK_HOME unset; installed in $ANDROID_HOME/ndk: 27.2.12479018, 28.2.13676358, 29.0.13113456, 29.0.14206865 |
| mingw-w64 (x86_64-w64-mingw32-gcc) | MISSING | not on PATH; needed for Windows x64 cgo |
| zig | MISSING | not on PATH; alternative cross C compiler |
| Xcode CLT / clang | FOUND | Apple clang 21.0.0, /usr/bin/clang, xcode-select -> /Applications/Xcode.app/Contents/Developer |
| node | FOUND | v22.23.2, /opt/homebrew/bin/node |
| gomobile | MISSING | requires Go first (golang.org/x/mobile/cmd/gomobile) |
| java | FOUND | OpenJDK 21.0.12.1, /opt/homebrew/opt/openjdk@21/... |

## Local installs for missing items (not performed)
All under the scratch dir; delete the folder to revert.
- Go: https://go.dev/dl/go<ver>.darwin-arm64.tar.gz (~65 MB); extract to scratch/tools/go, set GOROOT/PATH per shell, GOPATH=scratch/tools/gopath. Check version needed in mtapi/go.mod.
- gomobile: `GOBIN=scratch/tools/bin go install golang.org/x/mobile/cmd/gomobile@latest` after Go (small, built from source; needs network).
- zig: https://ziglang.org/download/ zig-macos-aarch64 tarball (~50-90 MB) to scratch/tools/zig. Use `zig cc -target x86_64-windows-gnu` for Windows x64 cgo; replaces mingw-w64.
- mingw-w64: no official local tarball; options are zig (above) or a prebuilt llvm-mingw release (https://github.com/mstorsjo/llvm-mingw/releases, macOS universal ~100 MB). System-wide alternative: `brew install mingw-w64`.
- Env (no install): export ANDROID_NDK_HOME=$ANDROID_HOME/ndk/27.2.12479018 per shell.

## System-wide installs that would otherwise be needed
brew install go, mingw-w64, zig; go install gomobile. None performed.
- Demo credentials file exists at /Users/anuwat.t/.mt5-demo.env (chmod 600; vars MT5_SERVER, MT5_LOGIN, MT5_PASSWORD). Read only at runtime, never print or copy. Record demo auth results as PASS/FAIL from a real run. Read-only tests only.
