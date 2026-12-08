// Compile-time build flags (vite.config.mjs `define`).
declare const __VCG__: boolean;
declare const __REMOTE__: boolean;
/** The VCG WebTrader price source is compiled in: Android (Capacitor) and web/PWA builds only. In the desktop build
 *  this is the literal `false`, so the bundler drops every VCG branch (source option, setup steps, settings card). */
export const HAS_VCG: boolean = __VCG__;
/** The 'host' data source ("เครื่องหลัก": the paired desktop's MT5 over the encrypted phone link): web and Android builds only.
 *  False on the desktop, where the same app is the host (Settings → มือถือ). */
export const HAS_REMOTE: boolean = __REMOTE__;
