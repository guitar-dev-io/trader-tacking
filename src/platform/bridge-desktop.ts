// Desktop build (Electron, Mac + Windows): the preload (src/main/preload.ts) defines window.vcg, so the Android / web
// bridge is not needed — and it must not be bundled: it drives the VCG WebTrader page, which the desktop app no longer
// has (legal review). vite.config.mjs points `./platform/bridge` here in desktop mode.
export {};
