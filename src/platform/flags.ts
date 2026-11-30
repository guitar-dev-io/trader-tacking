// Compile-time build flags (vite.config.mjs `define`).
declare const __VCG__: boolean;
/** The VCG WebTrader price source is compiled in: Android (Capacitor) and web/PWA builds only. In the desktop build
 *  this is the literal `false`, so the bundler drops every VCG branch (source option, setup steps, settings card). */
export const HAS_VCG: boolean = __VCG__;
