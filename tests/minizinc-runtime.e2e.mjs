import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  await page.goto(`${base}/#/solver-lab`, { waitUntil: 'networkidle' });
  await page.getByTestId('lab-run').click();
  await page.waitForFunction(() => {
    const status = document.querySelector('[data-testid="lab-status"]')?.textContent?.trim();
    const result = document.querySelector('[data-testid="lab-result"]')?.textContent ?? '';
    return status === 'SUCCESS' && result.includes('"goodNight":true');
  });

  assert.equal(await page.getByTestId('lab-status').innerText(), 'SUCCESS');
  assert.match(await page.getByTestId('lab-result').innerText(), /"goodNight":true/);
} finally {
  await browser.close();
}
