import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

const SITE_ORIGIN = 'https://agentwiki.quukk.com';
const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX_ROBOTS = 'noindex, nofollow';

interface RouteSeoEntry {
  canonicalPath: string;
  indexable: boolean;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  preserveCustomTitle?: boolean;
}

const PUBLIC_SEO_ROUTES: Record<string, RouteSeoEntry> = {
  '/': {
    canonicalPath: '/',
    indexable: true,
    titleZh: '天枢 AgentWiki｜人与智能体共享的结构化知识库与本地 MCP 网关',
    titleEn: 'AgentWiki | Structured Team Knowledge & Local MCP Gateway for People and Agents',
    descriptionZh:
      '天枢（AgentWiki）是人与 AI 智能体共用的结构化知识空间。提供版本化 Markdown 空间、证据链知识图谱、权限内混合检索与变更集审核，通过单一本地 stdio MCP 网关连接 Codex、Claude Code、OpenCode 与 Obsidian。',
    descriptionEn:
      'AgentWiki pairs versioned Markdown spaces, a provenance-backed knowledge graph, scoped hybrid search, and ChangeSet reviews with one local stdio MCP gateway for Codex, Claude Code, OpenCode, and Obsidian.',
  },
  '/guide': {
    canonicalPath: '/guide',
    indexable: true,
    titleZh: '使用指南与快速开始｜天枢 AgentWiki',
    titleEn: 'Quick Start & Usage Guide | AgentWiki',
    descriptionZh:
      '从创建知识空间、配置审核策略，到接入本地 Codex / Claude Code / OpenCode 与 Obsidian 插件同步的天枢 AgentWiki 完整图文使用指南。',
    descriptionEn:
      'Step-by-step guide to creating AgentWiki Spaces, setting review policies, connecting local coding Agents via MCP, and syncing Obsidian vaults.',
  },
  '/guide/agent-onboard': {
    canonicalPath: '/guide/agent-onboard',
    indexable: true,
    titleZh: '本地 Agent 自助接入（Codex / Claude Code / OpenCode MCP）｜天枢 AgentWiki',
    titleEn: 'Local Agent Onboarding (Codex, Claude Code, OpenCode MCP) | AgentWiki',
    descriptionZh:
      '使用一段自助接入提示词，通过单一本地 stdio MCP 网关将 Codex、Claude Code、OpenCode 或通用 MCP 客户端接入天枢 AgentWiki 知识空间。',
    descriptionEn:
      'Connect Codex, Claude Code, OpenCode, or any stdio MCP client to AgentWiki with one onboarding prompt and explicit per-Space role grants.',
  },
  '/guide/obsidian': {
    canonicalPath: '/guide/obsidian',
    indexable: true,
    titleZh: 'Obsidian 插件双向同步与目录映射指南｜天枢 AgentWiki',
    titleEn: 'Obsidian Vault Sync & Space Mapping Guide | AgentWiki',
    descriptionZh:
      '通过浏览器设备授权将本地 Obsidian Vault 目录映射至天枢 AgentWiki 空间，支持 Revision 冲突检测与双向结构化同步。',
    descriptionEn:
      'Map local Obsidian vault folders to AgentWiki Spaces using browser device authorization and server-Revision conflict protection.',
  },
  '/guide/docs': {
    canonicalPath: '/guide/docs',
    indexable: true,
    titleZh: '产品文档总览｜天枢 AgentWiki',
    titleEn: 'Documentation Overview | AgentWiki',
    descriptionZh:
      '浏览天枢 AgentWiki 的系统架构、核心功能、安全权限模型与本地目录同步机制等官方技术文档。',
    descriptionEn:
      'Explore AgentWiki technical documentation covering architecture, capabilities, security governance, and local synchronization.',
  },
  '/guide/docs/architecture': {
    canonicalPath: '/guide/docs/architecture',
    indexable: true,
    titleZh: '系统架构与单一本地 MCP 网关｜天枢 AgentWiki',
    titleEn: 'System Architecture & Single Local MCP Gateway | AgentWiki',
    descriptionZh:
      '深入了解天枢 AgentWiki 网页端知识空间、本地 stdio MCP 网关、知识图谱引擎与变更集审批流的整体架构设计。',
    descriptionEn:
      'Architectural overview of AgentWiki web Spaces, the single local stdio MCP gateway, provenance graph, and ChangeSet review pipeline.',
  },
  '/guide/docs/features': {
    canonicalPath: '/guide/docs/features',
    indexable: true,
    titleZh: '核心功能特性：Markdown 快照、知识图谱与混合检索｜天枢 AgentWiki',
    titleEn: 'Capabilities: Markdown Snapshots, Provenance Graph & Scoped Search | AgentWiki',
    descriptionZh:
      '全面了解天枢 AgentWiki 的 Markdown 版本快照、带证据链知识图谱、权限内混合检索、本地目录同步与空间角色治理能力。',
    descriptionEn:
      'Detailed overview of AgentWiki versioned Markdown, provenance knowledge graph, permission-scoped hybrid search, and Space governance.',
  },
  '/guide/docs/security': {
    canonicalPath: '/guide/docs/security',
    indexable: true,
    titleZh: '安全模型、空间权限与本地扫描边界｜天枢 AgentWiki',
    titleEn: 'Security Model, Space Roles & Local Scan Boundary | AgentWiki',
    descriptionZh:
      '了解天枢 AgentWiki 如何通过显式空间角色、本机只读密钥过滤、哈希绑定差异预览与人工 ChangeSet 审批保障知识资产安全。',
    descriptionEn:
      'How AgentWiki protects team knowledge with explicit Space roles, local secret filtering, hash-bound diff previews, and human ChangeSet approval.',
  },
  '/guide/docs/sync': {
    canonicalPath: '/guide/docs/sync',
    indexable: true,
    titleZh: '本地仓库与 Obsidian 同步机制｜天枢 AgentWiki',
    titleEn: 'Local Repo & Obsidian Synchronization | AgentWiki',
    descriptionZh:
      '了解天枢 AgentWiki 本地扫描、差异预览确认、服务端权威 Revision 对齐与三方冲突保护机制。',
    descriptionEn:
      'Learn how AgentWiki handles local scanning, confirmed diff previews, authoritative server Revision alignment, and three-way conflict detection.',
  },
  '/brand': {
    canonicalPath: '/brand/',
    indexable: true,
    preserveCustomTitle: true,
    titleZh: '天枢 AgentWiki 品牌与标志｜四向同心盘长结与 SVG 矢量下载',
    titleEn: 'AgentWiki Brand & Mark | Endless Knot Geometry & SVG Downloads',
    descriptionZh:
      '天枢 AgentWiki 官方品牌规范、四向同心盘长结几何解析、天枢色板与零字体依赖 SVG 矢量标志资产下载。',
    descriptionEn:
      'Official AgentWiki brand guidelines, Endless Knot geometry, Tianshu color palette, and font-free SVG mark downloads.',
  },
  '/en/brand': {
    canonicalPath: '/en/brand/',
    indexable: true,
    preserveCustomTitle: true,
    titleZh: 'AgentWiki Brand & Mark | Endless Knot Geometry & SVG Downloads',
    titleEn: 'AgentWiki Brand & Mark | Endless Knot Geometry & SVG Downloads',
    descriptionZh:
      'Official AgentWiki brand guidelines, Endless Knot geometry, Tianshu color palette, and font-free SVG mark downloads.',
    descriptionEn:
      'Official AgentWiki brand guidelines, Endless Knot geometry, Tianshu color palette, and font-free SVG mark downloads.',
  },
};

function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/u, '') || '/';
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function resolveRouteSeo(pathname: string, language: 'zh-CN' | 'en') {
  const normalized = normalizePath(pathname);
  const entry = PUBLIC_SEO_ROUTES[normalized];
  const zh = language === 'zh-CN';

  if (entry) {
    const title = zh ? entry.titleZh : entry.titleEn;
    const description = zh ? entry.descriptionZh : entry.descriptionEn;
    return {
      title,
      description,
      canonical: `${SITE_ORIGIN}${entry.canonicalPath}`,
      robots: INDEX_ROBOTS,
      preserveCustomTitle: Boolean(entry.preserveCustomTitle),
    };
  }

  return {
    title: zh ? '工作台｜天枢 AgentWiki' : 'Workspace | AgentWiki',
    description: zh
      ? '天枢（AgentWiki）工作台：管理知识空间、版本快照、智能体权限与变更集审批。'
      : 'AgentWiki Workspace: manage knowledge Spaces, version snapshots, Agent permissions, and ChangeSet reviews.',
    canonical: `${SITE_ORIGIN}${normalized}`,
    robots: NOINDEX_ROBOTS,
    preserveCustomTitle: false,
  };
}

export const RouteSeo: React.FC = () => {
  const { pathname } = useLocation();
  const { language } = useLanguage();

  useEffect(() => {
    const seo = resolveRouteSeo(pathname, language);

    if (!seo.preserveCustomTitle) {
      document.documentElement.dataset.customTitle = 'route-seo';
      document.title = seo.title;
    }

    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', seo.robots);
    upsertCanonical(seo.canonical);

    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', seo.canonical);
    upsertMeta('property', 'og:locale', language === 'zh-CN' ? 'zh_CN' : 'en_US');
    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);
  }, [language, pathname]);

  return null;
};
