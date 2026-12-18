/**
 * Capture genuine 2x Retina screenshots of the real AgentWiki application UI
 * for the official ProductPage showcase (both zh-CN and en).
 *
 * Usage:
 *   Start Vite dev server in apps/client (e.g. port 5195), then run:
 *   node scripts/capture-product-screenshots.mjs http://127.0.0.1:5195
 */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:5195');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'Capture only on localhost');
const outputDir = fileURLToPath(new URL('../apps/client/public/screenshots/product/', import.meta.url));
await mkdir(outputDir, { recursive: true });

const captures = [
  { view: 'workspace', lang: 'zh-CN', file: 'workspace-zh.png', ready: 'MCP 网关路由与空间授权校验' },
  { view: 'workspace', lang: 'en', file: 'workspace-en.png', ready: 'MCP Gateway Routing & Space Authorization' },
  { view: 'graph', lang: 'zh-CN', file: 'graph-zh.png', ready: '01 架构与网关' },
  { view: 'graph', lang: 'en', file: 'graph-en.png', ready: '01 Architecture & Gateway' },
  { view: 'search', lang: 'zh-CN', file: 'search-zh.png', ready: '搜索' },
  { view: 'search', lang: 'en', file: 'search-en.png', ready: 'Search' },
  { view: 'review', lang: 'zh-CN', file: 'review-zh.png', ready: '本地目录扫描与密钥过滤边界' },
  { view: 'review', lang: 'en', file: 'review-en.png', ready: 'Local Directory Scan & Secret Boundary' },
  { view: 'members', lang: 'zh-CN', file: 'members-zh.png', ready: 'Claude Code' },
  { view: 'members', lang: 'en', file: 'members-en.png', ready: 'Claude Code' },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const item of captures) {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 820 },
      deviceScaleFactor: 2,
      locale: item.lang === 'zh-CN' ? 'zh-CN' : 'en-US',
      timezoneId: 'Asia/Shanghai',
      reducedMotion: 'reduce',
    });

    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin.origin || url.pathname.startsWith('/api/')) {
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const targetUrl = new URL(`/e2e/fixtures/product-screenshots.html?view=${item.view}&lang=${item.lang}`, origin).href;
    await page.goto(targetUrl, { waitUntil: 'networkidle' });
    await page.getByText(item.ready, { exact: false }).first().waitFor({ timeout: 15000 });

    if (item.view === 'workspace') {
      // Open the real right-hand Page Information / Provenance side panel
      const infoTab = page.getByRole('tab', { name: item.lang === 'zh-CN' ? '页面信息' : 'Page information', exact: true });
      if (await infoTab.count()) {
        await infoTab.click();
        await page.waitForTimeout(350);
      }
    }

    if (item.view === 'graph') {
      // Give canvas layout a beat to settle cleanly
      await page.waitForTimeout(500);
    }

    if (item.view === 'search') {
      const input = page.locator('input[type="text"]').first();
      await input.fill(
        item.lang === 'zh-CN' ? 'MCP 网关如何校验空间权限与本地同步边界？' : 'How does MCP gateway enforce Space roles and local sync?',
      );
      await page.getByRole('button', { name: item.lang === 'zh-CN' ? '搜索' : 'Search' }).click();
      await page.getByText('gateway-routing.md', { exact: false }).first().waitFor({ timeout: 10000 });
      await page.waitForTimeout(250);
    }

    if (item.view === 'review') {
      // Expand the pending ChangeSet so the real MarkdownDiff + EvidencePanel + Approve buttons show
      await page.getByText(item.ready, { exact: false }).first().click();
      await page.getByText('packages/local-sync/src/prepare.ts', { exact: false }).first().waitFor({ timeout: 10000 });
      await page.waitForTimeout(350);
    }

    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(errors, [], `${item.file} page errors: ${errors.join('; ')}`);

    await page.screenshot({
      path: path.join(outputDir, item.file),
      animations: 'disabled',
    });
    console.log(`Captured ${item.file}`);
    await context.close();
  }
} finally {
  await browser.close();
}
