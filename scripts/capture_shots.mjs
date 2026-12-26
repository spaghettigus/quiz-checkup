/**
 * Captures visual review screenshots of the built site against `astro preview`
 * across desktop (1280x800) and mobile (375x812) viewports.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const outDir = process.argv[2] ?? 'tmp/shots';
mkdirSync(outDir, { recursive: true });

const server = spawn('npm', ['run', 'preview'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'pipe',
});

async function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview server did not start in time');
}

try {
  await waitForServer('http://127.0.0.1:4321/');
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  async function snap(name) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(80);
    await page.screenshot({ path: `${outDir}/${name}`, fullPage: true });
  }

  // Desktop 1280x800
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:4321/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await snap('desktop-before-algebra.png');

  await page.getByRole('button', { name: 'Reading Passage + Quiz' }).click();
  await page.getByTestId('passage-highlighter').waitFor({ state: 'visible' });
  await snap('desktop-before-reading.png');

  await page.getByRole('tab', { name: 'After Class' }).click();
  await page.getByTestId('item-scatter-plot').waitFor({ state: 'visible' });
  await snap('desktop-after-biology.png');

  await page.getByTestId('test-key-3').click();
  await page.waitForTimeout(150);
  await snap('desktop-after-whatif.png');

  await page.getByTestId('load-lsat-btn').click();
  await page.getByTestId('lsat-verification-panel').waitFor({ state: 'visible' });
  await snap('desktop-after-lsat.png');

  // Mobile 375x812
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('http://127.0.0.1:4321/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await snap('mobile-before-algebra.png');

  await page.getByRole('tab', { name: 'After Class' }).click();
  await page.getByTestId('item-scatter-plot').waitFor({ state: 'visible' });
  await snap('mobile-after-biology.png');

  await browser.close();
  console.log(`Captured 6 frames to ${outDir} (console errors: ${consoleErrors.length})`);
  if (consoleErrors.length > 0) {
    console.error(consoleErrors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  server.kill('SIGTERM');
}
