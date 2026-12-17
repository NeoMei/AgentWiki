// Real-app screenshot harness for ProductPage.
// Renders genuine AgentWiki routes/components (Layout, Navbar, SpaceWorkspace,
// PagePreview, KnowledgeGraph, SearchResults, ReviewPage, SpaceMembers) against
// deterministic read-only sample data so official site screenshots always match
// the actual shipped software UI.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import api from '../../src/api/client';
import { AuthProvider } from '../../src/context/AuthContext';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { BillingProvider } from '../../src/features/billing/BillingContext';
import { NavigationGuardProvider } from '../../src/features/space-workspace/workspaceNavigation';
import { SpaceWorkspaceProvider } from '../../src/features/space-workspace/SpaceWorkspaceContext';
import { AgentSessionRegistryProvider } from '../../src/features/agent-session/AgentSessionRegistry';
import { Layout } from '../../src/components/Layout';
import { SpaceWorkspace } from '../../src/features/space-workspace/SpaceWorkspace';
import { PagePreview } from '../../src/features/page/PagePreview';
import { KnowledgeGraph } from '../../src/features/knowledge/KnowledgeGraph';
import { SearchResults } from '../../src/features/search/SearchResults';
import { ReviewPage } from '../../src/features/review/ReviewPage';
import { SpaceMembers } from '../../src/features/space/SpaceMembers';
import type { ContentTreeFolderNode, ContentTreePageNode } from '../../src/features/content-tree/contentTreeTypes';
import '../../src/index.css';

const params = new URLSearchParams(window.location.search);
const lang: 'zh-CN' | 'en' = params.get('lang') === 'en' ? 'en' : 'zh-CN';
const view = params.get('view') || 'workspace';
const zh = lang === 'zh-CN';

const user = {
  id: 'showcase-owner',
  name: zh ? '林屿' : 'Claire Lin',
  email: 'claire@agentwiki.dev',
};

const spaceId = 'core-engineering';
const space = {
  id: spaceId,
  name: zh ? '核心工程文档' : 'Core Engineering',
  description: zh
    ? '架构决策、本地 MCP 同步规范与团队知识空间'
    : 'Architecture decisions, MCP sync specs, and shared team knowledge',
  reviewPolicy: 'always_review',
  members: [{ userId: user.id, role: 'owner' }],
};

const securitySpace = {
  id: 'security-governance',
  name: zh ? '安全与权限治理' : 'Security & Governance',
  description: zh ? '空间角色矩阵与变更集审计规范' : 'Space role matrix and ChangeSet audit policy',
  reviewPolicy: 'always_review',
  members: [{ userId: user.id, role: 'owner' }],
};

const claudeAgent = {
  id: 'agent-claude-code',
  name: 'Claude Code',
  status: 'active',
  owner: user,
  description: zh ? '负责代码架构文档同步与技术方案草拟' : 'Syncs architecture docs and drafts technical specs',
  grants: [{ id: 'grant-1', spaceId, space, role: 'editor' }],
  credentials: [],
  _count: { credentials: 1, auditEvents: 18 },
};

const codexAgent = {
  id: 'agent-codex-local',
  name: 'Codex Local',
  status: 'active',
  owner: user,
  description: zh ? '只读检索空间规范与 API 契约' : 'Read-only search over Space specs and API contracts',
  grants: [{ id: 'grant-2', spaceId, space, role: 'reader' }],
  credentials: [],
  _count: { credentials: 1, auditEvents: 9 },
};

const now = '2026-12-16T14:20:00.000Z';
const earlier = '2026-12-15T09:10:00.000Z';

const folders: ContentTreeFolderNode[] = [
  {
    kind: 'folder',
    id: 'folder-arch',
    name: zh ? '01 架构与网关' : '01 Architecture & Gateway',
    path: zh ? '/01 架构与网关' : '/01 Architecture & Gateway',
    sortOrder: 0,
    hasChildren: true,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'folder',
    id: 'folder-sync',
    name: zh ? '02 本地同步与安全' : '02 Local Sync & Security',
    path: zh ? '/02 本地同步与安全' : '/02 Local Sync & Security',
    sortOrder: 1,
    hasChildren: true,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'folder',
    id: 'folder-ops',
    name: zh ? '03 协作与发布规范' : '03 Release & Governance',
    path: zh ? '/03 协作与发布规范' : '/03 Release & Governance',
    sortOrder: 2,
    hasChildren: true,
    createdAt: earlier,
    updatedAt: now,
  },
];

const pages: ContentTreePageNode[] = [
  {
    kind: 'page',
    id: 'page-gateway',
    title: zh ? 'MCP 网关路由与空间授权校验' : 'MCP Gateway Routing & Space Authorization',
    folderId: 'folder-arch',
    path: zh ? '/01 架构与网关/gateway-routing.md' : '/01 Architecture & Gateway/gateway-routing.md',
    sortOrder: 0,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'page',
    id: 'page-local-sync',
    title: zh ? '本地目录扫描与密钥过滤边界' : 'Local Directory Scan & Secret Boundary',
    folderId: 'folder-sync',
    path: zh ? '/02 本地同步与安全/local-sync-boundary.md' : '/02 Local Sync & Security/local-sync-boundary.md',
    sortOrder: 0,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'page',
    id: 'page-obsidian',
    title: zh ? 'Obsidian 双向映射与 Revision 对齐' : 'Obsidian Vault Sync & Revision Alignment',
    folderId: 'folder-sync',
    path: zh ? '/02 本地同步与安全/obsidian-vault-map.md' : '/02 Local Sync & Security/obsidian-vault-map.md',
    sortOrder: 1,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'page',
    id: 'page-roles',
    title: zh ? '空间角色矩阵与变更集审核流' : 'Space Role Matrix & ChangeSet Review Policy',
    folderId: 'folder-ops',
    path: zh ? '/03 协作与发布规范/space-roles-policy.md' : '/03 Release & Governance/space-roles-policy.md',
    sortOrder: 0,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'page',
    id: 'page-release',
    title: zh ? '版本快照与回滚操作手册' : 'Version Snapshots & Rollback Runbook',
    folderId: 'folder-ops',
    path: zh ? '/03 协作与发布规范/version-rollback.md' : '/03 Release & Governance/version-rollback.md',
    sortOrder: 1,
    createdAt: earlier,
    updatedAt: now,
  },
  {
    kind: 'page',
    id: 'page-search',
    title: zh ? '权限内混合检索（向量 + 关键词）' : 'Permission-Scoped Hybrid Search Architecture',
    folderId: 'folder-arch',
    path: zh ? '/01 架构与网关/scoped-hybrid-search.md' : '/01 Architecture & Gateway/scoped-hybrid-search.md',
    sortOrder: 1,
    createdAt: earlier,
    updatedAt: now,
  },
];

const gatewayMarkdown = zh
  ? `> 所有本地 Coding Agent 统一通过单一 \`stdio MCP · agentwiki\` 网关接入，连接凭据仅标识 Agent 身份，每次远程读写按 \`spaceId\` 实时校验空间角色。

## 权限边界与校验顺序

| 阶段 | 执行位置 | 安全保证 |
| --- | --- | --- |
| \`local_scan_sources\` | 本机只读进程 | 零网络调用，自动跳过 \`.env\` 与私钥特征文件 |
| \`knowledge_prepare\` | 本机差异引擎 | 生成绑定 SHA-256 哈希的新增 / 更新 / 删除预览 |
| \`knowledge_confirm_and_sync\` | 服务端网关 | 校验用户确认哈希、空间角色与审核策略 |
| \`wiki_search\` | 服务端检索层 | 向量与关键词结果严格限定在已授权空间内 |

## 同步确认清单

- [x] 本地扫描已完成，未检测到凭据或密钥泄漏风险
- [x] 与服务端权威 \`Revision\` 完成对齐，无三方冲突
- [x] 本次变更集 \`ChangeSet #42\` 已由空间管理员审批通过并生成不可变快照

关联规范：[[空间角色矩阵与变更集审核流]] · [[本地目录扫描与密钥过滤边界]]
`
  : `> Every local coding Agent connects through a single \`stdio MCP · agentwiki\` gateway. Credentials identify only the Agent; each remote call validates explicit per-Space roles by \`spaceId\`.

## Security Boundary & Execution Order

| Stage | Execution Surface | Guarantee |
| --- | --- | --- |
| \`local_scan_sources\` | Local read-only process | Zero network calls; skips \`.env\` and credential patterns |
| \`knowledge_prepare\` | Local diff engine | Produces SHA-256 hash-bound add / update / delete preview |
| \`knowledge_confirm_and_sync\` | Server MCP gateway | Verifies confirmation hash, Space role, and review policy |
| \`wiki_search\` | Server retrieval layer | Hybrid vector + keyword recall strictly within granted Spaces |

## Pre-Sync Verification Checklist

- [x] Local scan completed with zero credential or secret leakage findings
- [x] Aligned with authoritative server \`Revision\` with no three-way conflicts
- [x] \`ChangeSet #42\` reviewed and published as an immutable version snapshot

Related policies: [[Space Role Matrix & ChangeSet Review Policy]] · [[Local Directory Scan & Secret Boundary]]
`;

const localSyncBefore = zh
  ? `## 本地目录同步边界

默认同步工作目录下的 Markdown 文档至目标空间。

- 自动忽略 \`node_modules\` 与 \`.git\` 目录
- 支持增量更新已发布的空间页面
`
  : `## Local Directory Sync Boundary

Sync Markdown documents from the working repository into the target Space.

- Automatically ignore \`node_modules\` and \`.git\` directories
- Support incremental updates to published Space pages
`;

const localSyncAfter = zh
  ? `## 本地目录同步边界

每次本地同步均须先在用户本机完成只读扫描与哈希绑定差异预览，确认后再向服务端提交。

- 自动忽略 \`node_modules\`、\`.git\`、\`.env*\` 与高熵密钥特征文件
- 生成绑定 SHA-256 哈希的预览清单（新增 / 更新 / 删除 / 字节数）
- 服务端按空间审核策略落库，留存不可变快照与完整 MCP 活动日志
`
  : `## Local Directory Sync Boundary

Every local sync must run a read-only local scan and generate a hash-bound diff preview on your machine before confirmed upload.

- Automatically ignore \`node_modules\`, \`.git\`, \`.env*\`, and credential-like files
- Build a SHA-256 hash-bound preview summary (added / updated / deleted / bytes)
- Persist under the target Space review policy with immutable snapshots and MCP audit logs
`;

const pageDetails: Record<string, any> = {
  'page-gateway': {
    ...pages[0],
    spaceId,
    format: 'markdown',
    author: user,
    capabilities: { canEdit: true },
    content: gatewayMarkdown,
    provenance: {
      id: 'cs-42',
      title: zh ? '更新 MCP 网关空间校验与本地扫描边界' : 'Update MCP gateway Space verification and local scan boundary',
      status: 'published',
      createdByAgent: claudeAgent,
      publishedAt: now,
      approvals: [{ decision: 'approved', createdAt: now, reviewer: user }],
      run: {
        id: 'run-sync-42',
        status: 'completed',
        source: {
          name: zh ? 'agentwiki-core 仓库' : 'agentwiki-core repo',
          type: 'local_sync',
          uri: 'packages/local-sync/gateway-routing.md',
        },
      },
    },
    lastChange: { id: 'cs-42', title: zh ? '更新 MCP 网关空间校验' : 'Update MCP gateway policy', status: 'published' },
    lastModifiedByAgent: claudeAgent,
    lastModifiedAt: now,
  },
  'page-local-sync': {
    ...pages[1],
    spaceId,
    format: 'markdown',
    author: user,
    capabilities: { canEdit: true },
    content: localSyncBefore,
    updatedAt: earlier,
  },
};

const graphFolders = folders.map((f) => ({ id: f.id, name: f.name, path: f.path, parentId: null }));
const graphNodes = pages.map((p, idx) => ({
  id: p.id,
  title: p.title,
  folderId: p.folderId,
  path: p.path,
  x: 140 + (idx % 3) * 180,
  y: 120 + Math.floor(idx / 3) * 160,
  radius: 14,
}));

const graphEdges = [
  {
    id: 'edge-1',
    source: 'page-gateway',
    target: 'page-local-sync',
    relation: 'derived_from',
    strength: 0.94,
    confidence: 0.94,
    origin: 'compiled',
    createdByAgent: claudeAgent,
    evidence: {
      quote: zh
        ? 'local_scan_sources 在本机只读扫描目录并自动排除含密钥特征的文件，零网络外传原始源码。'
        : 'local_scan_sources inspects directories read-only on your machine and excludes credential-like files with zero raw upload.',
      confidence: 0.94,
    },
    sourceInfo: { id: 'src-1', name: 'packages/local-sync', type: 'local_sync', uri: 'packages/local-sync/scanner.ts' },
    sourceVersion: 14,
    approvalStatus: 'approved',
    publishedAt: now,
  },
  {
    id: 'edge-2',
    source: 'page-gateway',
    target: 'page-roles',
    relation: 'governed_by',
    strength: 0.96,
    confidence: 0.96,
    origin: 'auto_wikilink',
    evidence: {
      quote: zh
        ? '每次远程调用按 spaceId 实时校验 Reader / Editor / Publisher 授权，未授权空间不可见。'
        : 'Every remote call validates explicit per-Space Reader / Editor / Publisher grants by spaceId.',
      confidence: 0.96,
    },
    approvalStatus: 'approved',
    publishedAt: now,
  },
  {
    id: 'edge-3',
    source: 'page-gateway',
    target: 'page-search',
    relation: 'references',
    strength: 0.91,
    confidence: 0.91,
    origin: 'auto_similar',
    evidence: {
      quote: zh
        ? '混合检索融合向量语义与关键词匹配，检索范围严格限定在当前授权空间内。'
        : 'Hybrid search combines vector embeddings and keyword recall strictly inside granted Spaces.',
      confidence: 0.91,
    },
    approvalStatus: 'approved',
    publishedAt: now,
  },
  {
    id: 'edge-4',
    source: 'page-local-sync',
    target: 'page-obsidian',
    relation: 'syncs_with',
    strength: 0.89,
    confidence: 0.89,
    origin: 'obsidian_sync',
    evidence: {
      quote: zh
        ? 'Obsidian 插件通过浏览器授权按空间映射本地目录，同步前先对齐服务端权威 Revision。'
        : 'The Obsidian plugin maps Vault folders via browser device auth and aligns server Revisions before syncing.',
      confidence: 0.89,
    },
    approvalStatus: 'approved',
    publishedAt: now,
  },
  {
    id: 'edge-5',
    source: 'page-roles',
    target: 'page-release',
    relation: 'verifies',
    strength: 0.95,
    confidence: 0.95,
    origin: 'change_set',
    evidence: {
      quote: zh
        ? '每次审批通过的 ChangeSet 均自动生成不可变版本快照，支持按版本对比与随时回滚。'
        : 'Every approved ChangeSet writes an immutable version snapshot for diffing and one-click rollback.',
      confidence: 0.95,
    },
    approvalStatus: 'approved',
    publishedAt: now,
  },
];

const pendingChangeSet = {
  id: 'cs-47-local-sync-boundary',
  spaceId,
  space,
  title: zh ? '补充本地目录扫描密钥过滤与哈希确认规范' : 'Add local secret scanning and hash-bound preview requirements',
  status: 'pending_review',
  reviewKind: 'source_import',
  createdAt: now,
  submitter: { id: claudeAgent.id, name: 'Claude Code (Editor)' },
  reviewAccess: { canDecide: true },
  targets: [
    {
      itemId: 'item-update-1',
      pageId: 'page-local-sync',
      title: zh ? '本地目录扫描与密钥过滤边界' : 'Local Directory Scan & Secret Boundary',
      path: zh ? '/02 本地同步与安全/local-sync-boundary.md' : '/02 Local Sync & Security/local-sync-boundary.md',
    },
  ],
  run: {
    id: 'run-47',
    source: {
      name: 'agentwiki-core',
      type: 'local_sync',
      uri: 'packages/local-sync/README.md',
    },
    evidences: [
      {
        id: 'ev-47',
        confidence: 0.95,
        evidenceState: 'verified',
        quote: zh
          ? 'knowledge_prepare 在提交前生成绑定 SHA-256 哈希的差异预览，必须经用户显式确认后才允许上传。'
          : 'knowledge_prepare builds a SHA-256 hash-bound diff preview that requires explicit user confirmation prior to upload.',
        sourceVersion: { version: 14, metadata: { commit: 'd8140bf8' } },
        location: { sourcePath: 'packages/local-sync/src/prepare.ts', lines: '42-68' },
      },
    ],
  },
  items: [
    {
      id: 'item-update-1',
      type: 'update_page',
      status: 'pending',
      payload: {
        pageId: 'page-local-sync',
        expectedUpdatedAt: earlier,
        sourcePath: 'packages/local-sync/src/prepare.ts',
        evidenceId: 'ev-47',
        changes: {
          content: localSyncAfter,
        },
      },
    },
  ],
};

const publishedChangeSet = {
  id: 'cs-42-gateway-routing',
  spaceId,
  space,
  title: zh ? '更新 MCP 网关路由与空间角色校验说明' : 'Update MCP gateway routing and Space role verification',
  status: 'published',
  reviewKind: 'proposal',
  createdAt: earlier,
  submitter: { id: claudeAgent.id, name: 'Claude Code (Editor)' },
  reviewAccess: { canDecide: true },
  targets: [
    {
      itemId: 'item-pub-1',
      pageId: 'page-gateway',
      title: zh ? 'MCP 网关路由与空间授权校验' : 'MCP Gateway Routing & Space Authorization',
      path: zh ? '/01 架构与网关/gateway-routing.md' : '/01 Architecture & Gateway/gateway-routing.md',
    },
  ],
  items: [{ id: 'item-pub-1', type: 'update_page', status: 'accepted', payload: {} }],
};

const members = [
  { id: 'mem-owner', type: 'human', role: 'owner', userId: user.id, user, createdAt: earlier },
  {
    id: 'mem-agent-editor',
    type: 'agent',
    role: 'editor',
    agentId: claudeAgent.id,
    agent: claudeAgent,
    canManageRole: true,
    createdAt: earlier,
  },
  {
    id: 'mem-agent-reader',
    type: 'agent',
    role: 'reader',
    agentId: codexAgent.id,
    agent: codexAgent,
    canManageRole: true,
    createdAt: earlier,
  },
];

const searchResultsPayload = {
  limit: 10,
  maxLimit: 100,
  hasMore: false,
  results: [
    {
      page: {
        id: 'page-gateway',
        title: zh ? 'MCP 网关路由与空间授权校验' : 'MCP Gateway Routing & Space Authorization',
        slug: 'gateway-routing',
        spaceId,
        space: { id: spaceId, name: space.name },
        path: pages[0].path,
        content: zh
          ? '所有本地 Coding Agent 统一通过单一 stdio MCP 网关接入，每次远程读写按 spaceId 实时校验空间角色，未授权空间完全不可见。'
          : 'Every local coding Agent connects through one stdio MCP gateway; each remote call validates explicit per-Space roles by spaceId.',
      },
      similarity: 0.96,
      matchType: 'semantic',
    },
    {
      page: {
        id: 'page-local-sync',
        title: zh ? '本地目录扫描与密钥过滤边界' : 'Local Directory Scan & Secret Boundary',
        slug: 'local-sync-boundary',
        spaceId,
        space: { id: spaceId, name: space.name },
        path: pages[1].path,
        content: zh
          ? 'local_scan_sources 在本机只读扫描并自动排除 .env、私钥等敏感特征文件；knowledge_prepare 生成绑定哈希的差异预览等待用户确认。'
          : 'local_scan_sources scans locally read-only and skips .env and credential files before knowledge_prepare generates a hash-bound diff preview.',
      },
      similarity: 0.93,
      matchType: 'text',
    },
    {
      page: {
        id: 'page-roles',
        title: zh ? '空间角色矩阵与变更集审核流' : 'Space Role Matrix & ChangeSet Review Policy',
        slug: 'space-roles-policy',
        spaceId: securitySpace.id,
        space: { id: securitySpace.id, name: securitySpace.name },
        path: pages[3].path,
        content: zh
          ? '智能体不自动继承用户权限，按空间显式授予 Reader、Editor 或 Publisher，支持“无需审核”与“始终审核”双策略。'
          : 'Agents never inherit user permissions automatically; each Space grants explicit Reader, Editor, or Publisher access.',
      },
      similarity: 0.91,
      matchType: 'semantic',
    },
  ],
};

localStorage.clear();
localStorage.setItem('agentwiki.language.v1', lang);
localStorage.setItem('user', JSON.stringify(user));
localStorage.setItem('token', 'product-showcase-fixture');
localStorage.setItem(
  `agentwiki.workspace.v1:${user.id}:${spaceId}`,
  JSON.stringify({ schemaVersion: 1, expandedFolderIds: folders.map((f) => f.id) }),
);

api.defaults.adapter = async (config) => {
  const url = (config.url ?? '').split('?')[0];
  let data: unknown;

  if (url === '/auth/me') data = user;
  else if (url === '/auth/unihub/status') data = { enabled: false, seamless: false, defaultLogin: false };
  else if (url === '/billing/store') data = { enabled: false };
  else if (url === '/review/count') data = { pending: 1 };
  else if (url === '/notifications' || url === '/notifications/unread-count') data = { unreadCount: 0, items: [], total: 0 };
  else if (url === '/spaces') data = { data: [space, securitySpace], hasMore: false };
  else if (url === `/spaces/${spaceId}`) data = space;
  else if (url === `/spaces/${securitySpace.id}`) data = securitySpace;
  else if (url === `/spaces/${spaceId}/content-tree`) {
    const parentFolderId = config.params?.parentFolderId ?? null;
    data = {
      spaceId,
      treeRevision: '14',
      parentFolderId,
      nextCursor: null,
      data: parentFolderId ? pages.filter((p) => p.folderId === parentFolderId) : folders,
    };
  } else if (url === `/spaces/${spaceId}/folders`) {
    data = { spaceId, treeRevision: '14', data: folders.map((f) => ({ ...f, parentId: null })), nextCursor: null };
  } else if (url === `/spaces/${spaceId}/page-templates/composite`) {
    data = { templates: [], total: 0, skip: 0, take: 1, capabilities: { canCreate: false } };
  } else if (url === `/spaces/${spaceId}/members`) {
    data = members;
  } else if (url === '/agents') {
    data = [claudeAgent, codexAgent];
  } else if (url.startsWith('/pages/')) {
    const id = url.slice('/pages/'.length);
    data = pageDetails[id] ?? pageDetails['page-gateway'];
  } else if (url.includes('/notes')) {
    data = { notes: [], canCreate: true };
  } else if (url.startsWith('/knowledge/related/')) {
    data = {
      pages: [
        { id: 'page-local-sync', title: pages[1].title, spaceId },
        { id: 'page-roles', title: pages[3].title, spaceId },
      ],
      relations: graphEdges.slice(0, 2),
    };
  } else if (url === `/knowledge/graph/${spaceId}`) {
    data = { nodes: graphNodes, edges: graphEdges, folders: graphFolders };
  } else if (url === '/search') {
    data = searchResultsPayload;
  } else if (url === '/review') {
    data = {
      items: [pendingChangeSet, publishedChangeSet],
      total: 2,
      spaces: [space, securitySpace],
    };
  } else if (url === `/change-sets/${pendingChangeSet.id}`) {
    data = pendingChangeSet;
  } else if (url === `/change-sets/${publishedChangeSet.id}`) {
    data = publishedChangeSet;
  } else {
    data = {};
  }

  return { data, status: 200, statusText: 'OK', headers: {}, config };
};

const initialRoute =
  view === 'graph'
    ? `/spaces/${spaceId}/graph`
    : view === 'search'
      ? '/search'
      : view === 'review'
        ? '/review'
        : view === 'members'
          ? `/spaces/${spaceId}/members`
          : `/pages/page-gateway`;

const FixtureApp: React.FC = () => (
  <LanguageProvider>
    <AuthProvider>
      <BillingProvider>
        <NavigationGuardProvider>
          <AgentSessionRegistryProvider userId={user.id}>
            <SpaceWorkspaceProvider userId={user.id}>
              <Routes>
                <Route element={<Layout />}>
                  <Route
                    path="/pages/:id"
                    element={
                      <SpaceWorkspace mode="read" spaceId={spaceId} pageId="page-gateway" showDirectory>
                        <PagePreview />
                      </SpaceWorkspace>
                    }
                  />
                  <Route
                    path="/spaces/:spaceId/graph"
                    element={
                      <SpaceWorkspace mode="section" spaceId={spaceId} showDirectory={false}>
                        <KnowledgeGraph />
                      </SpaceWorkspace>
                    }
                  />
                  <Route path="/search" element={<SearchResults />} />
                  <Route path="/review" element={<ReviewPage />} />
                  <Route
                    path="/spaces/:id/members"
                    element={
                      <SpaceWorkspace mode="section" spaceId={spaceId} showDirectory={false}>
                        <SpaceMembers />
                      </SpaceWorkspace>
                    }
                  />
                </Route>
              </Routes>
            </SpaceWorkspaceProvider>
          </AgentSessionRegistryProvider>
        </NavigationGuardProvider>
      </BillingProvider>
    </AuthProvider>
  </LanguageProvider>
);

const router = createMemoryRouter(
  [{ path: '*', element: <FixtureApp /> }],
  { initialEntries: [{ pathname: initialRoute, state: { workspaceSpaceId: spaceId } }] },
);

const root = createRoot(document.getElementById('root')!);
root.render(<RouterProvider router={router} />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
