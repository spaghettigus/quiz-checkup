import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 375, height: 812 },
] as const;

test('full Before-Class and After-Class journey with strict CSP and zero outbound requests', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const outboundAfterLoad: string[] = [];
  let loaded = false;

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('request', (req) => {
    const url = req.url();
    if (loaded) outboundAfterLoad.push(url);
    else if (!url.startsWith('http://127.0.0.1:4321/') && !url.startsWith('data:')) {
      outboundAfterLoad.push(`external-on-load:${url}`);
    }
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/', { waitUntil: 'networkidle' });
  loaded = true;

  // Verify strict SHA-256 CSP meta tag with connect-src 'none' and zero unsafe-inline
  const cspContent = await page
    .locator('meta[http-equiv="content-security-policy"]')
    .getAttribute('content');
  expect(cspContent).toBeTruthy();
  expect(cspContent).toContain('sha256-');
  expect(cspContent).toContain("connect-src 'none'");
  expect(cspContent).toContain("default-src 'self'");
  expect(cspContent).not.toContain('unsafe-inline');

  // Actively verify connect-src 'none' blocks outbound fetch from inside the page
  const fetchBlocked = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/');
      return false;
    } catch {
      return true;
    }
  });
  expect(fetchBlocked).toBe(true);
  // Clear expected CSP violation console error triggered by our intentional fetch probe above
  consoleErrors.length = 0;

  // --- Before Class: default AI Algebra sample ---
  await expect(page.getByTestId('metric-parsed')).toHaveText('6');
  await expect(page.getByTestId('metric-blocking')).toHaveText('2');
  await expect(page.getByTestId('metric-verified')).toHaveText('3');
  await expect(page.getByTestId('metric-verified-label')).toContainText('1 skipped');

  // Preview Fix Prompt includes Q1 and Q2 blocking findings
  await page.getByRole('button', { name: 'Preview prompt' }).click();
  await expect(page.getByTestId('fix-prompt-preview')).toContainText('Q1');
  await expect(page.getByTestId('fix-prompt-preview')).toContainText('Q2');
  await page.getByRole('button', { name: 'Hide prompt' }).click();

  // Editing Q1 stem text keeps card expanded without unmounting
  const q1Button = page.getByTestId('question-card-Q1').locator('button.qc-q-summary');
  await expect(q1Button).toHaveAttribute('aria-expanded', 'true');
  const quizTextarea = page.locator('#before-quiz-input');
  const originalQuiz = await quizTextarea.inputValue();
  await quizTextarea.fill(originalQuiz.replace('Evaluate 3/4 + 1/8.', 'Compute 3/4 + 1/8.'));
  await expect(q1Button).toHaveAttribute('aria-expanded', 'true');
  await quizTextarea.fill(originalQuiz);

  // Switch to Reading Passage + Quiz sample
  const tabBarBefore = await page.locator('[data-qc-tabs]').boundingBox();
  await page.getByRole('button', { name: 'Reading Passage + Quiz' }).click();
  await expect(page.getByTestId('passage-highlighter')).toBeVisible();
  // Switching samples resets Q1 expanded state (no bleed from Algebra Q1)
  await expect(page.getByTestId('question-card-Q1').locator('button.qc-q-summary')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(page.getByTestId('passage-highlighter')).toContainText('1 exact');
  await expect(page.getByTestId('passage-highlighter')).toContainText('1 folded');
  await expect(page.getByTestId('passage-highlighter')).toContainText('1 not found');
  await expect(page.getByTestId('length-bias-alert')).toBeVisible();

  // Header & tab bar hold still when sample swaps
  const tabBarAfter = await page.locator('[data-qc-tabs]').boundingBox();
  expect(tabBarBefore).not.toBeNull();
  expect(tabBarAfter).not.toBeNull();
  expect(Math.abs(tabBarAfter!.y - tabBarBefore!.y)).toBeLessThanOrEqual(1);

  // --- After Class: Biology CSV sample + PII stripping + What-if key fix ---
  await page.getByRole('tab', { name: 'After Class' }).click();
  await expect(page.getByTestId('after-class-autopsy')).toBeVisible();
  await expect(page.getByTestId('pii-strip-banner')).toContainText(
    'Timestamp, Student Name, Email Address',
  );
  await expect(page.getByTestId('metric-suspects')).toHaveText('1');
  await expect(page.getByTestId('metric-shape')).toHaveText('30 × 10');

  const alphaBeforeText = await page.getByTestId('metric-alpha').innerText();
  const alphaBefore = Number.parseFloat(alphaBeforeText);
  expect(alphaBefore).toBeCloseTo(0.74, 2);

  // Suspect card Q4 starts expanded and can be collapsed and re-opened cleanly
  const q4Toggle = page.getByTestId('autopsy-card-3').locator('button.qc-q-summary');
  await expect(q4Toggle).toHaveAttribute('aria-expanded', 'true');
  await q4Toggle.click();
  await expect(q4Toggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('scatter-pt-3').click();
  await expect(q4Toggle).toHaveAttribute('aria-expanded', 'true');

  // Click What-If key fix on Q4 (index 3)
  await page.getByTestId('test-key-3').click();
  await expect(page.getByTestId('metric-suspects')).toHaveText('0');
  const alphaAfterText = await page.getByTestId('metric-alpha').innerText();
  const alphaAfter = Number.parseFloat(alphaAfterText);
  expect(alphaAfter).toBeCloseTo(0.88, 2);
  expect(alphaAfter).toBeGreaterThan(alphaBefore + 0.1);

  // Restore original key
  await page.getByTestId('restore-key-3').click();
  await expect(page.getByTestId('metric-suspects')).toHaveText('1');

  // Verify Rizopoulos (2006) LSAT-1000 live in browser with published comparison table
  await page.getByTestId('load-lsat-btn').click();
  await expect(page.getByTestId('metric-shape')).toHaveText('1000 × 5');
  await expect(page.getByTestId('metric-suspects')).toHaveText('0');
  await expect(page.getByTestId('lsat-verification-panel')).toBeVisible();
  await expect(page.getByTestId('lsat-verification-panel')).toContainText('0.924');
  await expect(page.getByTestId('lsat-verification-panel')).toContainText('0.295');
  await expect(page.getByTestId('autopsy-card-0')).toContainText('92%');
  await expect(page.getByTestId('autopsy-card-2')).toContainText('55%');

  // Verify keyless CSV pauses suspect-key check until teacher confirms
  await page.getByRole('button', { name: 'Paste CSV' }).click();
  await page.locator('#after-csv-input').fill('Name,Q1,Q2\nAda,A,B\nBen,A,B\nCal,C,D\nDee,A,D');
  await expect(page.getByTestId('metric-suspects')).toHaveText('Paused');
  await page.getByTestId('confirm-key-btn').click();
  await expect(page.getByTestId('metric-suspects')).toHaveText('0');

  // Privacy & CSP assertions
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(outboundAfterLoad).toEqual([]);
});

for (const vp of VIEWPORTS) {
  test(`responsive layout, 48px touch floor, and zero horizontal overflow on ${vp.name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/', { waitUntil: 'networkidle' });

    const checkOverflowAndTargets = async () => {
      const overflowInfo = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const sw = document.documentElement.scrollWidth;
        const offenders: string[] = [];
        if (sw > vw) {
          for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
            const rect = el.getBoundingClientRect();
            if (rect.right > vw + 1) {
              offenders.push(
                `${el.tagName.toLowerCase()}.${el.className.toString().trim().slice(0, 40)} right=${Math.round(rect.right)}/${vw}`,
              );
            }
          }
        }
        return { overflow: sw - vw, offenders: offenders.slice(0, 8) };
      });
      expect(overflowInfo.offenders, `Horizontal overflow: ${overflowInfo.overflow}px`).toEqual([]);
      expect(overflowInfo.overflow).toBeLessThanOrEqual(0);

      const smallTargets = await page.evaluate(() => {
        const controls = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button, a.qc-btn, [role="tab"], select.qc-key-select, label.qc-file-label',
          ),
        );
        const failures: string[] = [];
        for (const el of controls) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.height < 47.5 || rect.width < 47.5) {
            failures.push(
              `"${el.textContent?.trim().slice(0, 30)}" (${Math.round(rect.width)}x${Math.round(rect.height)})`,
            );
          }
        }
        return failures;
      });
      expect(smallTargets).toEqual([]);
    };

    await checkOverflowAndTargets();

    await page.getByRole('button', { name: 'Reading Passage + Quiz' }).click();
    await checkOverflowAndTargets();

    await page.getByRole('tab', { name: 'After Class' }).click();
    await expect(page.getByTestId('item-scatter-plot')).toBeVisible();
    await checkOverflowAndTargets();
  });
}
