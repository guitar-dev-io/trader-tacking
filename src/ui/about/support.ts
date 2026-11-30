// Developer credit + "support the developer" channels. Entries without a url/qr are not shown.
export interface SupportLink { label: string; sub?: string; url?: string; qr?: string; example?: boolean }
export const SUPPORT: { developer: string; repo: string; links: SupportLink[] } = {
  developer: 'guitar-dev',
  repo: 'https://github.com/guitar-dev-io/trader-tacking',
  links: [
    { label: 'Ko-fi', sub: 'ko-fi.com/guitardev', url: 'https://ko-fi.com/guitardev' },
    { label: 'GitHub Sponsors', sub: 'github.com/sponsors/guitar-dev-io', url: 'https://github.com/sponsors/guitar-dev-io' },
    // QR code: put the image at assets/support-qr.png (still needed), then uncomment:
    // { label: 'สแกน QR', sub: 'สแกนด้วยแอปธนาคาร', qr: 'assets/support-qr.png' },
  ],
};
