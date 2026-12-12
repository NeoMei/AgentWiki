import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { BrandMark } from '../../components/BrandMark';
import { GlobalNavigation } from '../../components/GlobalNavigation';
import { messages } from '../../i18n/messages';

export interface BrandPageProps {
  routeLocale?: 'en';
}

const RIGHT_LOBE_PATH =
  'M 133.8 128.85 L 171.49 166.54 A 36.5 36.5 0 0 0 223.11 166.54 L 235.83 153.81 A 36.5 36.5 0 0 0 235.83 102.19 L 223.11 89.46 A 36.5 36.5 0 0 0 171.49 89.46 L 158.55 102.4 A 1.2 1.2 0 0 0 158.55 104.1 L 176.65 122.2 A 1.2 1.2 0 0 0 178.35 122.2 L 191.29 109.26 A 8.5 8.5 0 0 1 203.31 109.26 L 216.03 121.99 A 8.5 8.5 0 0 1 216.03 134.01 L 203.31 146.74 A 8.5 8.5 0 0 1 191.29 146.74 L 153.6 109.05 A 1.2 1.2 0 0 0 151.9 109.05 L 133.8 127.15 A 1.2 1.2 0 0 0 133.8 128.85 Z';

const BOTTOM_LOBE_PATH =
  'M 127.15 133.8 L 89.46 171.49 A 36.5 36.5 0 0 0 89.46 223.11 L 102.19 235.83 A 36.5 36.5 0 0 0 153.81 235.83 L 166.54 223.11 A 36.5 36.5 0 0 0 166.54 171.49 L 153.6 158.55 A 1.2 1.2 0 0 0 151.9 158.55 L 133.8 176.65 A 1.2 1.2 0 0 0 133.8 178.35 L 146.74 191.29 A 8.5 8.5 0 0 1 146.74 203.31 L 134.01 216.03 A 8.5 8.5 0 0 1 121.99 216.03 L 109.26 203.31 A 8.5 8.5 0 0 1 109.26 191.29 L 146.95 153.6 A 1.2 1.2 0 0 0 146.95 151.9 L 128.85 133.8 A 1.2 1.2 0 0 0 127.15 133.8 Z';

const LEFT_LOBE_PATH =
  'M 122.2 127.15 L 84.51 89.46 A 36.5 36.5 0 0 0 32.89 89.46 L 20.17 102.19 A 36.5 36.5 0 0 0 20.17 153.81 L 32.89 166.54 A 36.5 36.5 0 0 0 84.51 166.54 L 97.45 153.6 A 1.2 1.2 0 0 0 97.45 151.9 L 79.35 133.8 A 1.2 1.2 0 0 0 77.65 133.8 L 64.71 146.74 A 8.5 8.5 0 0 1 52.69 146.74 L 39.97 134.01 A 8.5 8.5 0 0 1 39.97 121.99 L 52.69 109.26 A 8.5 8.5 0 0 1 64.71 109.26 L 102.4 146.95 A 1.2 1.2 0 0 0 104.1 146.95 L 122.2 128.85 A 1.2 1.2 0 0 0 122.2 127.15 Z';

const TOP_LOBE_PATH =
  'M 128.85 122.2 L 166.54 84.51 A 36.5 36.5 0 0 0 166.54 32.89 L 153.81 20.17 A 36.5 36.5 0 0 0 102.19 20.17 L 89.46 32.89 A 36.5 36.5 0 0 0 89.46 84.51 L 102.4 97.45 A 1.2 1.2 0 0 0 104.1 97.45 L 122.2 79.35 A 1.2 1.2 0 0 0 122.2 77.65 L 109.26 64.71 A 8.5 8.5 0 0 1 109.26 52.69 L 121.99 39.97 A 8.5 8.5 0 0 1 134.01 39.97 L 146.74 52.69 A 8.5 8.5 0 0 1 146.74 64.71 L 109.05 102.4 A 1.2 1.2 0 0 0 109.05 104.1 L 127.15 122.2 A 1.2 1.2 0 0 0 128.85 122.2 Z';

const ALL_LOBES = [TOP_LOBE_PATH, RIGHT_LOBE_PATH, BOTTOM_LOBE_PATH, LEFT_LOBE_PATH] as const;

const SCALE_SIZES = [16, 24, 32, 48, 64, 128] as const;

export const BrandPage: React.FC<BrandPageProps> = ({ routeLocale }) => {
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const syncedEnRouteRef = useRef(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (routeLocale !== 'en') {
      syncedEnRouteRef.current = false;
      return;
    }
    if (!syncedEnRouteRef.current) {
      syncedEnRouteRef.current = true;
      if (language !== 'en') {
        setLanguage('en');
      }
      return;
    }
    if (language === 'zh-CN') {
      navigate('/brand', { replace: true });
    }
  }, [language, navigate, routeLocale, setLanguage]);

  const effectiveLanguage = routeLocale === 'en' && !syncedEnRouteRef.current ? 'en' : language;
  const zh = effectiveLanguage === 'zh-CN';

  useEffect(() => {
    document.documentElement.dataset.customTitle = 'brand';
    document.title = zh
      ? '天枢 AgentWiki 品牌与标志｜四向同心盘长结与 SVG 矢量下载'
      : 'AgentWiki Brand & Mark | Endless Knot Geometry & SVG Downloads';
    return () => {
      delete document.documentElement.dataset.customTitle;
      document.title = messages[effectiveLanguage]['brand.fullName'];
    };
  }, [effectiveLanguage, zh]);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
  }, []);

  const handleCopyHex = (hex: string) => {
    setCopiedHex(hex);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedHex(null), 1500);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(hex).catch(() => undefined);
    }
  };

  const swatches = [
    {
      name: zh ? '天枢主蓝 Tianshu Blue' : 'Tianshu Blue',
      role: zh ? '独立图形主色 · 主站标准色' : 'Primary symbol mark',
      hex: '#155DFC',
      chipStyle: { backgroundColor: '#155DFC' },
    },
    {
      name: zh ? '交互钴蓝 Cobalt Action' : 'Cobalt Action',
      role: zh ? '主操作按钮 · 焦点激活态' : 'Interactive controls & focus',
      hex: '#1B56E8',
      chipStyle: { backgroundColor: '#1B56E8' },
    },
    {
      name: zh ? '星辉亮蓝 Polaris Sky' : 'Polaris Sky',
      role: zh ? '深色界面图形 · 反白连接点' : 'Dark-surface mark accent',
      hex: '#4F8BFF',
      chipStyle: { backgroundColor: '#4F8BFF' },
    },
    {
      name: zh ? '深空墨蓝 Deep Slate' : 'Deep Slate Ink',
      role: zh ? '字标主色 · 单色版 · 深底' : 'Wordmark, mono & dark plate',
      hex: '#182635',
      chipStyle: { backgroundColor: '#182635' },
    },
    {
      name: zh ? '天青浅底 Frost Tint' : 'Frost Tint',
      role: zh ? '徽章底板 · 选中态浅底' : 'Active pill & badge tint',
      hex: '#EAF1FF',
      chipStyle: { backgroundColor: '#EAF1FF' },
    },
    {
      name: zh ? '界面浅底 Surface' : 'Light Surface',
      role: zh ? '产品画布底色 · 分割秩序' : 'Page canvas background',
      hex: '#F7F9FC',
      chipStyle: { backgroundColor: '#F7F9FC' },
    },
  ] as const;

  const symbolDownloads = [
    {
      href: '/brand/agentwiki-symbol-color.svg',
      label: zh ? '独立图形 · 天枢主蓝 SVG' : 'Symbol · Tianshu Blue SVG',
    },
    {
      href: '/brand/agentwiki-symbol-mono.svg',
      label: zh ? '独立图形 · 深墨单色 SVG' : 'Symbol · Deep Slate Mono SVG',
    },
    {
      href: '/brand/agentwiki-symbol-white.svg',
      label: zh ? '独立图形 · 纯白反白 SVG' : 'Symbol · Pure White SVG',
    },
    {
      href: '/brand/agentwiki-favicon.svg',
      label: zh ? '自适应标签页图标 Favicon SVG' : 'Adaptive Tab Favicon SVG',
    },
    {
      href: '/brand/agentwiki-knot-v2.png',
      label: zh ? '独立图形 · 256px 透明 PNG' : 'Symbol · 256px Transparent PNG',
    },
    {
      href: '/brand/agentwiki-touch-v2.png',
      label: zh ? '触屏图标 · 180px PNG' : 'Touch Icon · 180px PNG',
    },
  ] as const;

  const lockupDownloads = [
    {
      href: '/brand/agentwiki-logo-cn-color.svg',
      label: zh ? '中英文组合 · 标准主色 SVG' : 'Bilingual Lockup · Primary SVG',
    },
    {
      href: '/brand/agentwiki-logo-cn-white.svg',
      label: zh ? '中英文组合 · 深底反白 SVG' : 'Bilingual Lockup · Dark UI SVG',
    },
    {
      href: '/brand/agentwiki-logo-cn-mono.svg',
      label: zh ? '中英文组合 · 深墨单色 SVG' : 'Bilingual Lockup · Mono SVG',
    },
    {
      href: '/brand/agentwiki-logo-color.svg',
      label: zh ? '英文组合 · 标准主色 SVG' : 'English Lockup · Primary SVG',
    },
    {
      href: '/brand/agentwiki-logo-white.svg',
      label: zh ? '英文组合 · 深底反白 SVG' : 'English Lockup · Dark UI SVG',
    },
    {
      href: '/brand/agentwiki-logo-mono.svg',
      label: zh ? '英文组合 · 深墨单色 SVG' : 'English Lockup · Mono SVG',
    },
    {
      href: '/brand/agentwiki-logo-pure-white.svg',
      label: zh ? '英文组合 · 纯白反白 SVG' : 'English Lockup · Pure White SVG',
    },
  ] as const;

  const sisterBrands = [
    {
      href: zh ? 'https://www.quukk.com/brand.html' : 'https://www.quukk.com/en/brand.html',
      label: zh ? 'quukk 品牌与标志' : 'quukk Brand & Mark',
    },
    {
      href: zh ? 'https://www.superwagie.com/brand/' : 'https://www.superwagie.com/en/brand/',
      label: zh ? '犇马 SuperWagie 品牌与标志' : 'SuperWagie Brand & Mark',
    },
    {
      href: zh ? 'https://www.xuangene.com/brand/' : 'https://www.xuangene.com/en/brand/',
      label: zh ? '璇玑 XuanGene 品牌与标志' : 'XuanGene Brand & Mark',
    },
    {
      href: zh ? 'https://www.quukk.com/brands/knowisp/' : 'https://www.quukk.com/en/brands/knowisp/',
      label: zh ? '灵犀 Knowisp 品牌与标志' : 'Knowisp Brand & Mark',
    },
    {
      href: zh ? 'https://agentsbb.quukk.com/brand/' : 'https://agentsbb.quukk.com/en/brand/',
      label: zh ? '虾说 AgentsBB 品牌与标志' : 'AgentsBB Brand & Mark',
    },
    {
      href: zh ? 'https://tender.quukk.com/brand/' : 'https://tender.quukk.com/en/brand/',
      label: zh ? '估界 Tender Radar 品牌与标志' : 'Tender Radar Brand & Mark',
    },
    {
      href: zh ? 'https://biddinginfo.quukk.com/brand/' : 'https://biddinginfo.quukk.com/en/brand/',
      label: zh ? '标讯雷达 BiddingInfo 品牌与标志' : 'BiddingInfo Brand & Mark',
    },
    {
      href: zh ? 'https://unihub.quukk.com/brand' : 'https://unihub.quukk.com/en/brand/',
      label: zh ? '归一 UniHub 品牌规范' : 'UniHub Brand Guide',
    },
    {
      href: zh ? 'https://llmrouter.quukk.com/brand/' : 'https://llmrouter.quukk.com/en/brand/',
      label: zh ? '万流 LLMRouter 品牌与标志' : 'LLMRouter Brand & Mark',
    },
    {
      href: zh ? 'https://apirouter.quukk.com/brand/' : 'https://apirouter.quukk.com/en/brand/',
      label: zh ? '百源 APIRouter 品牌与标志' : 'APIRouter Brand & Mark',
    },
  ] as const;

  return (
    <div className="min-h-screen bg-[#f7f9fc] text-[#182635]">
      {/* Sticky Top Navbar */}
      <nav className="sticky top-0 z-50 border-b border-[#dbe3ed] bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link to="/about" aria-label={t('brand.fullName')} className="flex shrink-0 items-center gap-2">
              <BrandMark size={28} />
              <span className="text-base font-semibold tracking-tight text-[#182635]">
                {t('brand.fullName')}
              </span>
            </Link>
            <span className="hidden text-[#c6d2e1] md:inline">/</span>
            <span className="hidden shrink-0 whitespace-nowrap text-sm text-[#5a6978] md:inline">
              {zh ? '品牌与标志' : 'Brand & Mark'}
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <GlobalNavigation density="public" />
            <LanguageSwitcher compact />
          </div>
        </div>
      </nav>

      <main>
        {/* Band 00: Hero & Standard Geometric Mark */}
        <section className="border-b border-[#dbe3ed] bg-white">
          <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? 'BRAND & VISUAL IDENTITY · 品牌与视觉规范' : 'BRAND & VISUAL IDENTITY'}
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#182635] sm:text-4xl">
              {zh ? (
                <>
                  天枢的标志：<span className="text-[#155DFC]">四向同心盘长结，人与智能体共读一处。</span>
                </>
              ) : (
                <>
                  The AgentWiki Mark:{' '}
                  <span className="text-[#155DFC]">
                    A four-fold endless knot for shared human and Agent context.
                  </span>
                </>
              )}
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-[#5a6978]">
              {zh
                ? '天枢（AgentWiki）是人与智能体共用的可追溯知识协作空间：项目背景、技术决策与本地文档经确认后沉淀在同一套结构化页面与知识图谱中，由空间角色、变更集审核与证据链守住协作边界。'
                : 'AgentWiki (Chinese name: 天枢, Tianshu) is a traceable knowledge workspace shared by people and AI Agents: project context, engineering decisions, and confirmed local syncs converge into one structured wiki and provenance graph.'}
            </p>

            <div className="mt-8 flex flex-col items-center gap-6 rounded-2xl border border-[#dbe3ed] bg-[#f7f9fc] p-6 sm:flex-row sm:gap-8 sm:p-8">
              <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-2xl border border-[#dbe3ed] bg-white p-4">
                <img
                  src="/brand/agentwiki-symbol-color.svg"
                  alt={zh ? '天枢 AgentWiki 独立图形标志' : 'AgentWiki geometric knot symbol'}
                  width={112}
                  height={112}
                  className="h-28 w-28 object-contain"
                />
              </div>
              <div className="space-y-3 text-center sm:text-left">
                <h2 className="text-lg font-semibold text-[#182635]">
                  {zh ? '天枢 · AgentWiki 标准几何图形' : 'Tianshu · AgentWiki Standard Geometric Symbol'}
                </h2>
                <p className="text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '产品中文名为「天枢」，英文名为「AgentWiki」（严格区分大小写），双语并列记作「天枢 AgentWiki」。独立图形采用单一天枢蓝闭合几何矢量绘制，无渐变、无投影、不依赖任何外部字体。'
                    : 'The Chinese product name is 天枢 and the English name is AgentWiki (strict PascalCase), paired bilingually as 天枢 AgentWiki. The standalone symbol uses flat Tianshu Blue closed geometric paths with zero gradients, strokes, or font dependencies.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
                  <code className="rounded-lg border border-[#cfe0ff] bg-[#eaf1ff] px-2.5 py-1 font-mono text-xs font-medium text-[#174cd6]">
                    {zh ? '天枢主蓝 #155DFC' : 'Tianshu Blue #155DFC'}
                  </code>
                  <code className="rounded-lg border border-[#dbe3ed] bg-white px-2.5 py-1 font-mono text-xs text-[#182635]">
                    {zh ? '画布网格 256 × 256' : 'Grid 256 × 256'}
                  </code>
                  <code className="rounded-lg border border-[#dbe3ed] bg-white px-2.5 py-1 font-mono text-xs text-[#182635]">
                    {zh ? '四重旋转对称 C4' : 'C4 Rotational Symmetry'}
                  </code>
                  <code className="rounded-lg border border-[#dbe3ed] bg-white px-2.5 py-1 font-mono text-xs text-[#182635]">
                    {zh ? '零字体依赖 SVG' : 'Zero-Font Vector SVG'}
                  </code>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 01: Geometric Anatomy */}
        <section className="border-b border-[#dbe3ed] bg-[#f7f9fc]">
          <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-14">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '01 / 标志结构拆解' : '01 / GEOMETRIC ANATOMY'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh ? '盘长结里的知识图谱与权限边界' : 'Provenance topology and clear boundaries in one knot'}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5a6978]">
              {zh
                ? '「天枢」取北斗第一星枢轴之意，图形脱胎于中国传统同心盘长结。在 256 × 256 坐标系中，标志围绕中心 (128, 128) 沿 45° 对角轴呈严格四重旋转对称，由三层几何约束构成：'
                : 'Named after Tianshu (Dubhe, the pivot star of the Big Dipper), the mark distills a traditional endless knot onto a 256 × 256 coordinate grid with strict 90° rotational symmetry around (128, 128):'}
            </p>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {/* Anatomy 1: Four Cardinal Loops */}
              <div className="flex flex-col gap-3 rounded-2xl border border-[#dbe3ed] bg-white p-5">
                <div className="flex h-28 items-center justify-center rounded-xl border border-[#edf1f7] bg-[#f7f9fc]">
                  <svg viewBox="0 0 256 256" className="h-20 w-20" role="img" aria-label={zh ? '四极同构结环' : 'Four cardinal loops'}>
                    <path d={TOP_LOBE_PATH} fill="#155DFC" />
                    <path d={RIGHT_LOBE_PATH} fill="#155DFC" opacity="0.28" />
                    <path d={BOTTOM_LOBE_PATH} fill="#155DFC" opacity="0.28" />
                    <path d={LEFT_LOBE_PATH} fill="#155DFC" opacity="0.28" />
                    <circle cx="128" cy="128" r="5" fill="#182635" />
                  </svg>
                </div>
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '1. 四极同构枢轴' : '1. Four Cardinal Loops'}
                </h3>
                <p className="text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '四枚全等圆角方环朝上、右、下、左四向展开并汇聚于中心枢轴，对应人类成员、本地代码库、Obsidian 笔记与受控智能体围绕同一空间协同。'
                    : 'Four congruent loops radiate North, East, South, and West around the central pivot—representing team members, local repos, Obsidian vaults, and authorized Agents.'}
                </p>
              </div>

              {/* Anatomy 2: Concentric Constant-Width Ribbon */}
              <div className="flex flex-col gap-3 rounded-2xl border border-[#dbe3ed] bg-white p-5">
                <div className="flex h-28 items-center justify-center rounded-xl border border-[#edf1f7] bg-[#f7f9fc]">
                  <svg viewBox="0 0 256 256" className="h-20 w-20" role="img" aria-label={zh ? '等宽同心绶带' : 'Concentric constant-width ribbon'}>
                    {ALL_LOBES.map((d, idx) => (
                      <path key={idx} d={d} fill="#155DFC" opacity={idx === 1 ? 1 : 0.16} />
                    ))}
                    <circle cx="210.02" cy="128" r="8.5" fill="none" stroke="#182635" strokeWidth="3" strokeDasharray="4 3" />
                    <circle cx="210.02" cy="128" r="36.5" fill="none" stroke="#4F8BFF" strokeWidth="3" strokeDasharray="5 4" />
                  </svg>
                </div>
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '2. 等宽同心绶带' : '2. Concentric Ribbon'}
                </h3>
                <p className="text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '绶带线宽恒为 T = 28，内腔圆角 r = 8.5 与外廓转角 R = r + T = 36.5 圆心严格重合，使笔画在弯折与直段保持均匀视觉重量。'
                    : 'A constant ribbon stroke T = 28 pairs inner counter arcs (r = 8.5) with concentric outer bends (R = r + T = 36.5), keeping stroke weight uniform at every turn.'}
                </p>
              </div>

              {/* Anatomy 3: 7-Unit Over-Under Weave */}
              <div className="flex flex-col gap-3 rounded-2xl border border-[#dbe3ed] bg-white p-5">
                <div className="flex h-28 items-center justify-center rounded-xl border border-[#edf1f7] bg-[#f7f9fc]">
                  <svg viewBox="0 0 256 256" className="h-20 w-20" role="img" aria-label={zh ? '7 单位穿插负空间' : '7-unit weave clearance'}>
                    {ALL_LOBES.map((d, idx) => (
                      <path key={idx} d={d} fill="#155DFC" opacity="0.22" />
                    ))}
                    <g transform="translate(128 128) rotate(45)" fill="#155DFC">
                      <rect x="-3.5" y="-94.5" width="7" height="189" rx="2" />
                      <rect x="-94.5" y="-3.5" width="189" height="7" rx="2" />
                      <rect x="3.5" y="-38.5" width="28" height="7" rx="1.5" fill="#182635" />
                      <rect x="31.5" y="3.5" width="7" height="28" rx="1.5" fill="#182635" />
                      <rect x="-31.5" y="31.5" width="28" height="7" rx="1.5" fill="#182635" />
                      <rect x="-38.5" y="-31.5" width="7" height="28" rx="1.5" fill="#182635" />
                    </g>
                  </svg>
                </div>
                <h3 className="text-base font-semibold text-[#182635]">
                  {zh ? '3. 7 单位穿插负空间' : '3. 7-Unit Over-Under Weave'}
                </h3>
                <p className="text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '中心十字与四处顺时针上下穿插断口共享 7 单位等宽负空间：既形成环环相扣的知识图谱通路，又在小尺寸图标下保持高对比分界。'
                    : 'The central cross and four clockwise over-under weave cuts share an exact 7-unit clearance—interlocking like a knowledge graph while staying crisp at 16px.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Band 02: Lockups & Standard Variants */}
        <section className="border-b border-[#dbe3ed] bg-white">
          <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-14">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '02 / 组合标志与标准版本' : '02 / LOCKUPS & STANDARD VARIANTS'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh ? '转曲矢量组合标志' : 'Outlined Horizontal Lockups'}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5a6978]">
              {zh
                ? '横版组合标志均采用闭合转曲矢量路径绘制，在任意操作系统与浏览器渲染环境中字形完全一致。组合标志建议显示宽度不小于 140px；紧凑顶栏、标签页或应用徽标请单独使用方形图形标志。'
                : 'All horizontal lockups are rendered as closed outlined vector paths for identical typography across operating systems without font installation. Display lockups at 140px width or wider; use the standalone knot symbol at compact sizes.'}
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <figure className="flex flex-col justify-between gap-5 rounded-2xl border border-[#dbe3ed] bg-white p-6">
                <div className="flex min-h-[72px] items-center">
                  <img
                    src="/brand/agentwiki-logo-cn-color.svg"
                    alt={zh ? '天枢 AgentWiki 中英文横版主标志' : 'Tianshu AgentWiki bilingual primary lockup'}
                    width={296}
                    height={70}
                    className="max-h-14 w-auto object-contain"
                  />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1f7] pt-3 text-xs text-[#5a6978]">
                  <span className="font-medium text-[#182635]">
                    {zh ? '中英文横版主标志' : 'Bilingual Primary Lockup'}
                  </span>
                  <span>{zh ? '中文站点 · 产品文档 · 联合宣发' : 'Chinese portal · Docs · Co-branding'}</span>
                </figcaption>
              </figure>

              <figure className="flex flex-col justify-between gap-5 rounded-2xl border border-[#dbe3ed] bg-white p-6">
                <div className="flex min-h-[72px] items-center">
                  <img
                    src="/brand/agentwiki-logo-color.svg"
                    alt={zh ? 'AgentWiki 英文横版标志' : 'AgentWiki English primary lockup'}
                    width={240}
                    height={72}
                    className="max-h-14 w-auto object-contain"
                  />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1f7] pt-3 text-xs text-[#5a6978]">
                  <span className="font-medium text-[#182635]">
                    {zh ? '英文横版主标志' : 'English Primary Lockup'}
                  </span>
                  <span>{zh ? '英文界面 · MCP 网关与开发者文档' : 'English UI · MCP gateway & SDK docs'}</span>
                </figcaption>
              </figure>

              <figure className="flex flex-col justify-between gap-5 rounded-2xl border border-[#182635] bg-[#182635] p-6">
                <div className="flex min-h-[72px] items-center">
                  <img
                    src={zh ? '/brand/agentwiki-logo-cn-white.svg' : '/brand/agentwiki-logo-white.svg'}
                    alt={zh ? '天枢 AgentWiki 深色界面反白组合标志' : 'AgentWiki dark-surface reversed lockup'}
                    width={296}
                    height={70}
                    className="max-h-14 w-auto object-contain"
                  />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-xs text-[#b8c7d9]">
                  <span className="font-medium text-white">
                    {zh ? '深色界面反白标志' : 'Dark-Surface Reversed Lockup'}
                  </span>
                  <span>{zh ? '深空墨蓝底板 · 演示封面' : 'Deep Slate surface · Decks'}</span>
                </figcaption>
              </figure>

              <figure className="flex flex-col justify-between gap-5 rounded-2xl border border-[#cfe0ff] bg-[#eaf1ff] p-6">
                <div className="flex min-h-[72px] items-center">
                  <img
                    src={zh ? '/brand/agentwiki-logo-cn-mono.svg' : '/brand/agentwiki-logo-mono.svg'}
                    alt={zh ? '天枢 AgentWiki 深墨单色组合标志' : 'AgentWiki monochrome ink lockup'}
                    width={296}
                    height={70}
                    className="max-h-14 w-auto object-contain"
                  />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cfe0ff] pt-3 text-xs text-[#4a5b6d]">
                  <span className="font-medium text-[#182635]">
                    {zh ? '深空墨蓝单色标志' : 'Deep Slate Monochrome Lockup'}
                  </span>
                  <span>{zh ? '单色印刷 · 浅蓝底板与水印' : 'Single-ink print · Tint plates'}</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Band 03: Scale Specimens, Surface Contrast & Color Palette */}
        <section className="border-b border-[#dbe3ed] bg-[#f7f9fc]">
          <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-14">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '03 / 尺寸阶梯与官方色板' : '03 / SCALE & COLOR PALETTE'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh ? '多尺寸识别度与统一天枢色系' : 'Multi-scale legibility & unified Tianshu palette'}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5a6978]">
              {zh
                ? '16px 至 24px 依靠四叶轮廓与中心十字高对比负空间清晰辨识；48px 以上完整呈现四向顺时针上下穿插细节。浅色与纯白底板使用天枢主蓝图形，深色底板使用纯白反白版或星辉亮蓝提亮版。'
                : 'At 16–24px, the four-lobe silhouette and central cross remain unmistakable; at 48px and above, the clockwise over-under weave resolves crisply. Click any swatch below to copy its hex value.'}
            </p>

            {/* Scale Strip */}
            <div
              aria-label={zh ? '标志小尺寸与高清尺寸预览' : 'Symbol scale preview'}
              className="mt-6 flex flex-wrap items-end gap-7 rounded-2xl border border-[#dbe3ed] bg-white p-6"
            >
              {SCALE_SIZES.map((px) => (
                <figure key={px} className="flex flex-col items-center gap-2.5">
                  <img
                    src="/brand/agentwiki-symbol-color.svg"
                    alt={zh ? `${px}px 天枢标志` : `${px}px AgentWiki mark`}
                    width={px}
                    height={px}
                    style={{ width: `${px}px`, height: `${px}px` }}
                    className="object-contain"
                  />
                  <figcaption className="font-mono text-xs text-[#5a6978]">{px}px</figcaption>
                </figure>
              ))}
            </div>

            {/* Surface Plates */}
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <figure className="flex flex-col items-center justify-center rounded-2xl border border-[#dbe3ed] bg-[#f7f9fc] p-7">
                <img
                  src="/brand/agentwiki-symbol-color.svg"
                  alt={zh ? '浅色界面下的天枢标志' : 'AgentWiki mark on light UI surface'}
                  width={88}
                  height={88}
                  className="h-22 w-22 object-contain"
                />
                <figcaption className="mt-3.5 font-mono text-xs text-[#5a6978]">
                  {zh ? '浅色界面 · #F7F9FC' : 'Light Surface · #F7F9FC'}
                </figcaption>
              </figure>
              <figure className="flex flex-col items-center justify-center rounded-2xl border border-[#182635] bg-[#182635] p-7">
                <img
                  src="/brand/agentwiki-symbol-white.svg"
                  alt={zh ? '深色界面下的天枢反白标志' : 'AgentWiki white mark on dark surface'}
                  width={88}
                  height={88}
                  className="h-22 w-22 object-contain"
                />
                <figcaption className="mt-3.5 font-mono text-xs text-[#b8c7d9]">
                  {zh ? '深色底板 · #182635' : 'Dark Plate · #182635'}
                </figcaption>
              </figure>
              <figure className="flex flex-col items-center justify-center rounded-2xl border border-[#dbe3ed] bg-white p-7">
                <img
                  src="/brand/agentwiki-symbol-color.svg"
                  alt={zh ? '纯白底板下的天枢标志' : 'AgentWiki mark on pure white'}
                  width={88}
                  height={88}
                  className="h-22 w-22 object-contain"
                />
                <figcaption className="mt-3.5 font-mono text-xs text-[#5a6978]">
                  {zh ? '纯白底板 · #FFFFFF' : 'Pure White · #FFFFFF'}
                </figcaption>
              </figure>
            </div>

            {/* Clickable Color Swatches */}
            <div
              aria-label={zh ? '官方品牌色板' : 'Official brand color palette'}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
            >
              {swatches.map((swatch) => {
                const isCopied = copiedHex === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => handleCopyHex(swatch.hex)}
                    className="group rounded-xl border border-[#dbe3ed] bg-white p-3 text-left transition-colors hover:border-[#1b56e8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b56e8]/30"
                  >
                    <div
                      className="mb-2.5 h-12 rounded-lg border border-[#182635]/10"
                      style={swatch.chipStyle}
                    />
                    <div className="text-xs font-semibold text-[#182635]">{swatch.name}</div>
                    <div className="mt-0.5 text-xs text-[#6c7c8e]">{swatch.role}</div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-xs text-[#5a6978]">
                      <span>{isCopied ? (zh ? `已复制 ${swatch.hex}` : `Copied ${swatch.hex}`) : swatch.hex}</span>
                      {isCopied ? (
                        <Check size={13} className="shrink-0 text-[#174cd6]" aria-hidden="true" />
                      ) : (
                        <Copy
                          size={13}
                          className="shrink-0 text-[#8796a8] opacity-0 transition-opacity group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Band 04: Downloads, Usage Guidelines & Sister Brand Guides */}
        <section className="border-b border-[#dbe3ed] bg-white">
          <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-14">
            <p className="font-mono text-xs font-semibold text-[#1b56e8]">
              {zh ? '04 / 资源下载与使用规范' : '04 / DOWNLOADS & USAGE GUIDELINES'}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#182635]">
              {zh ? '官方矢量与图标资产下载' : 'Official Vector & Icon Downloads'}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5a6978]">
              {zh
                ? '全部 SVG 文件均为透明背景纯几何路径，可直接用于网页、桌面应用宿主（如犇马 SuperWagie 知识面板）、技术演示文稿与印刷物料。'
                : 'All SVG files are transparent-background geometric vectors ready for web apps, desktop hosts, slide decks, and print materials.'}
            </p>

            <div className="mt-6 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '独立图形与图标（256 × 256 SVG / PNG）' : 'Standalone Symbols & Icons (SVG / PNG)'}
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {symbolDownloads.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe3ed] bg-[#f7f9fc] px-3.5 py-2 text-sm font-medium text-[#182635] transition-colors hover:border-[#1b56e8] hover:bg-[#eaf1ff] hover:text-[#174cd6]"
                    >
                      <Download size={14} aria-hidden="true" />
                      <span>{item.label}</span>
                    </a>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '中英文与英文横版组合标志（零字体依赖 SVG）' : 'Bilingual & English Horizontal Lockups (SVG)'}
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {lockupDownloads.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe3ed] bg-[#f7f9fc] px-3.5 py-2 text-sm font-medium text-[#182635] transition-colors hover:border-[#1b56e8] hover:bg-[#eaf1ff] hover:text-[#174cd6]"
                    >
                      <Download size={14} aria-hidden="true" />
                      <span>{item.label}</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>

            {/* Do's and Don'ts */}
            <div className="mt-8 grid gap-4 rounded-2xl border border-[#dbe3ed] bg-[#f7f9fc] p-5 sm:grid-cols-2 sm:p-6">
              <div>
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '✓ 规范用法' : '✓ Standard Usage'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '保持标志原始纵横比与四周不少于图形高度 1/5 的安全留白；中文界面称「天枢」，英文界面称「AgentWiki」，对外联合展示首次出现使用「天枢 AgentWiki」。'
                    : 'Preserve original aspect ratio and clear space of at least 1/5 mark height on all sides. Use 天枢 in Chinese copy, AgentWiki (exact PascalCase) in English, and 天枢 AgentWiki when introducing both.'}
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#182635]">
                  {zh ? '✗ 使用禁区' : '✗ Misuse to Avoid'}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#5a6978]">
                  {zh
                    ? '请勿拉伸变形、偏离 45° 对称轴旋转图形、封闭 7 单位穿插断口、自行添加发光渐变投影，或将英文误写为「Agentwiki / agent-wiki / Agent Wiki」。'
                    : 'Do not stretch, rotate off the 45° cardinal axis, close the 7-unit weave channels, apply gradients/drop shadows, or spell the name as Agentwiki, agent-wiki, or Agent Wiki.'}
                </p>
              </div>
            </div>

            {/* Sister Platform Brand Guides */}
            <div className="mt-8 border-t border-[#dbe3ed] pt-6">
              <h3 className="text-sm font-semibold text-[#182635]">
                {zh ? 'quukk 旗下平台与产品品牌规范' : 'quukk Family Brand & Visual Guides'}
              </h3>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {sisterBrands.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe3ed] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6978] transition-colors hover:border-[#1b56e8] hover:text-[#174cd6]"
                  >
                    <span>{item.label}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Footer matching ProductPage */}
      <footer className="bg-[#f7f9fc]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-[#5a6978] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark size={22} />
            <span className="font-semibold text-[#182635]">{t('brand.fullName')}</span>
            <span className="text-[#c6d2e1]">·</span>
            <span className="text-xs text-[#5a6978]">
              {zh ? '人与智能体共用的结构化知识空间' : 'Shared structured knowledge workspace for people and Agents'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5a6978]">
            <Link to="/about" className="hover:text-[#174cd6]">
              {zh ? '产品首页' : 'Home'}
            </Link>
            <Link to="/guide" className="hover:text-[#174cd6]">
              {zh ? '快速开始' : 'Quick Start'}
            </Link>
            <Link to="/guide/agent-onboard" className="hover:text-[#174cd6]">
              {zh ? 'Agent 自助接入' : 'Agent Onboard'}
            </Link>
            <Link to="/guide/obsidian" className="hover:text-[#174cd6]">
              {zh ? '连接 Obsidian' : 'Connect Obsidian'}
            </Link>
            <Link to="/brand" aria-current="page" className="font-medium text-[#174cd6]">
              {zh ? '品牌与标志' : 'Brand & Mark'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
