// Launches Chromium for the tools and tests. Set CHROME to use a browser Playwright did not install itself.
import { chromium } from 'playwright';
export const launch = (extra = []) =>
  chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--autoplay-policy=no-user-gesture-required',
      ...extra,
    ],
  });
