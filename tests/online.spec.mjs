import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';

const RELAY_PORT = 18788 + Number(process.env.TEST_PARALLEL_INDEX || 0);
const RELAY = `ws://127.0.0.1:${RELAY_PORT}`;
let relay;

async function waitRelay() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${RELAY_PORT}/health`); if (r.ok) return; } catch (e) { /* */ }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('relay did not start');
}

test.beforeAll(async () => {
  relay = spawn(process.execPath, ['relay/server.mjs'], { env: { ...process.env, PORT: String(RELAY_PORT) }, stdio: 'ignore' });
  await waitRelay();
});
test.afterAll(() => { if (relay) relay.kill(); });

async function openGame(page) {
  await page.goto(`./?relay=${encodeURIComponent(RELAY)}`);
  await page.waitForFunction(() => window.__game && window.__game.game && window.__game.game.ticks > 5, null, { timeout: 30000 });
}

test('missing relay fails clearly and local play still works', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__game && window.__game.game);
  await page.locator('[data-cmd=host]').click();
  await expect(page.locator('#dlg')).toContainText('relay address is missing');
  await page.locator('#dlg .btns button').click();
  await page.evaluate(() => __game.start(2));
  await page.waitForFunction(() => __game.state().playing && __game.state().stats.length === 2);
  expect((await page.evaluate(() => __game.state())).online).toBe(null);
});

test('host and joiner share a room, inputs, snapshots, and disconnect', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop only');
  const hostPage = await browser.newPage();
  const guestPage = await browser.newPage();
  await openGame(hostPage);
  await openGame(guestPage);

  await hostPage.evaluate(() => __game.host());
  await hostPage.waitForFunction(() => __game.state().online === 'host' && __game.state().code.length === 4, null, { timeout: 10000 });
  const code = await hostPage.evaluate(() => __game.state().code);
  await expect(hostPage.locator('#lobby .code')).toHaveText(code);

  await guestPage.evaluate(c => __game.join(c), code);
  await guestPage.waitForFunction(() => __game.state().online === 'guest' && __game.state().slot === 1);
  await hostPage.waitForFunction(() => document.querySelector('#lobby') && document.querySelector('#lobby').textContent.includes('Player 2'));

  await hostPage.evaluate(() => __game.startOnline());
  await hostPage.waitForFunction(() => __game.state().started && __game.state().playing && __game.state().stats.length === 2);
  await guestPage.waitForFunction(() => __game.state().started && __game.state().stats.length === 2, null, { timeout: 8000 });

  await guestPage.waitForFunction(() => __game.state().stats[1] && __game.state().stats[1].ship, null, { timeout: 8000 });
  await guestPage.waitForTimeout(1400);
  const rot0 = await guestPage.evaluate(() => __game.state().stats[1].rot);
  await guestPage.keyboard.down('ArrowLeft');
  await guestPage.waitForTimeout(500);
  await guestPage.keyboard.up('ArrowLeft');
  await guestPage.waitForFunction(r => __game.state().stats[1].rot !== r, rot0, { timeout: 4000 });

  const hostRot = await hostPage.evaluate(() => __game.state().stats[1].rot);
  expect(hostRot).not.toBe(rot0);

  await guestPage.close();
  await hostPage.waitForTimeout(400);
  const held = await hostPage.evaluate(() => __game.game.input.remoteHeld[1]);
  expect(held.left || held.right || held.thrust || held.fire).toBeFalsy();

  await hostPage.evaluate(() => __game.leave());
  await hostPage.close();
});

test('guest background does not pause the host game', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop only');
  const hostPage = await browser.newPage();
  const guestPage = await browser.newPage();
  await openGame(hostPage);
  await openGame(guestPage);
  await hostPage.evaluate(() => __game.host());
  await hostPage.waitForFunction(() => __game.state().code.length === 4, null, { timeout: 10000 });
  const code = await hostPage.evaluate(() => __game.state().code);
  await guestPage.evaluate(c => __game.join(c), code);
  await guestPage.waitForFunction(() => __game.state().online === 'guest');
  await hostPage.evaluate(() => __game.startOnline());
  await hostPage.waitForFunction(() => __game.state().playing);
  await guestPage.waitForFunction(() => __game.state().started);

  await guestPage.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await hostPage.waitForTimeout(300);
  expect(await hostPage.evaluate(() => __game.state().paused)).toBe(false);
  expect(await hostPage.evaluate(() => __game.state().playing)).toBe(true);

  await guestPage.close();
  await hostPage.evaluate(() => __game.leave());
  await hostPage.close();
});
