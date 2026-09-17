import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  await page.goto(`${base}/#/solver-lab`, { waitUntil: 'networkidle' });
  await page.getByTestId('lab-run').click();
  await page.getByTestId('lab-status').waitFor({ state: 'visible' });

  assert.equal(await page.getByTestId('lab-status').innerText(), 'SUCCESS');
  assert.match(await page.getByTestId('lab-result').innerText(), /"goodNight":true/);
} finally {
  await browser.close();
}
