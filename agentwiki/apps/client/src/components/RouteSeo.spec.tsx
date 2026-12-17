import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { RouteSeo } from './RouteSeo';

const clientRoot = resolve(__dirname, '../..');
const publicDir = resolve(clientRoot, 'public');

describe('RouteSeo & static SEO/GEO contracts', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.customTitle;
    document.head.querySelectorAll('meta[name="description"], meta[name="robots"], link[rel="canonical"], meta[property^="og:"], meta[name^="twitter:"]').forEach((el) => el.remove());
  });

  it('ships valid JSON-LD, Open Graph, Twitter Card, canonical, and noscript fallback in index.html', () => {
    const html = readFileSync(resolve(clientRoot, 'index.html'), 'utf8');
    expect(html).toContain('<html lang="zh-CN">');
    expect(html).toContain('rel="canonical" href="https://agentwiki.quukk.com/"');
    expect(html).toContain('property="og:image" content="https://agentwiki.quukk.com/brand/agentwiki-og.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('href="https://agentwiki.quukk.com/llms.txt"');
    expect(html).toContain('<noscript>');

    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u);
    expect(ldMatch).not.toBeNull();
    const parsed = JSON.parse(ldMatch![1]) as { '@graph': Array<{ '@type': string }> };
    const types = parsed['@graph'].map((node) => node['@type']);
    expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']));
  });

  it('ships robots.txt, sitemap.xml, llms.txt, and llms-full.txt with canonical lowercase URLs', () => {
    for (const file of ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt']) {
      expect(existsSync(resolve(publicDir, file)), `Missing public/${file}`).toBe(true);
    }

    const robots = readFileSync(resolve(publicDir, 'robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://agentwiki.quukk.com/sitemap.xml');
    expect(robots).toContain('Disallow: /dashboard');
    expect(robots).toContain('Disallow: /api/');

    const sitemap = readFileSync(resolve(publicDir, 'sitemap.xml'), 'utf8');
    expect(sitemap).not.toContain('AgentWiki.quukk.com');
    for (const loc of [
      'https://agentwiki.quukk.com/',
      'https://agentwiki.quukk.com/guide',
      'https://agentwiki.quukk.com/guide/agent-onboard',
      'https://agentwiki.quukk.com/guide/obsidian',
      'https://agentwiki.quukk.com/guide/docs/architecture',
      'https://agentwiki.quukk.com/guide/docs/security',
      'https://agentwiki.quukk.com/brand/',
      'https://agentwiki.quukk.com/en/brand/',
    ]) {
      expect(sitemap).toContain(`<loc>${loc}</loc>`);
    }
  });

  it('sets indexable bilingual metadata and clean canonical URL on public routes', async () => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/?intent=workspace#login']}>
          <RouteSeo />
        </MemoryRouter>
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(document.title).toContain('天枢 AgentWiki');
    });
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://agentwiki.quukk.com/');
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', expect.stringContaining('index, follow'));
    expect(document.head.querySelector('meta[property="og:url"]')).toHaveAttribute('content', 'https://agentwiki.quukk.com/');
  });

  it('sets noindex, nofollow on private workspace routes', async () => {
    localStorage.setItem('agentwiki.language.v1', 'en');
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/spaces/private-team']}>
          <RouteSeo />
        </MemoryRouter>
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    });
    expect(document.title).toBe('Workspace | AgentWiki');
  });
});
