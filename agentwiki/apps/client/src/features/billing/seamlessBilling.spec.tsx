import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import api, { writeAuthSession } from '../../api/client';
import { AuthProvider } from '../../context/AuthContext';
import { LanguageProvider } from '../../context/LanguageContext';
import { SeamlessUniHubAuthPanel } from '../auth/SeamlessUniHubAuthPanel';
import { unauthorizedRedirect } from '../auth/unauthorizedRedirect';
import { BillingProvider, useBilling } from './BillingContext';
import { BillingModal } from './BillingModal';
import { encodeQrMatrix, QrCodeSvg } from './qrCodeSvg';

describe('Seamless UniHub frontend auth & in-app billing', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exempts /auth/unihub/seamless/* endpoints from global 401 redirect', () => {
    expect(unauthorizedRedirect('/auth/unihub/seamless/login', '/dashboard', '')).toBeNull();
    expect(unauthorizedRedirect('/auth/unihub/seamless/bind-legacy', '/', '')).toBeNull();
    expect(unauthorizedRedirect('/spaces/1', '/spaces/1', '')).toBe('/');
  });

  it('encodes valid ISO 18004 QR matrices with intact 7x7 finder corners and renders inline SVG', () => {
    const matrix = encodeQrMatrix('weixin://wxpay/bizpayurl?pr=NWY5MzE0Mg');
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect((matrix.length - 17) % 4).toBe(0);
    // Top-left 7x7 finder outer border & center module must be dark
    for (let i = 0; i < 7; i += 1) {
      expect(matrix[0][i]).toBe(true);
      expect(matrix[6][i]).toBe(true);
      expect(matrix[i][0]).toBe(true);
      expect(matrix[i][6]).toBe(true);
    }
    expect(matrix[3][3]).toBe(true);
    expect(matrix[1][1]).toBe(false);

    render(<QrCodeSvg value="https://qr.alipay.com/bax09281test" label="Test QR" />);
    expect(screen.getByRole('img', { name: 'Test QR' }).tagName.toLowerCase()).toBe('svg');
  });

  it('completes legacy AgentWiki inline email verification and multi-account selection without external redirect', async () => {
    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url: string, body: any) => {
      if (url === '/auth/unihub/seamless/login') {
        return {
          data: {
            status: 'legacy_migration_verification_required',
            verificationId: 'ver_legacy_1',
            maskedEmail: 'f***@agentwiki.org',
            requirePassword: true,
            resendAfter: 60,
          },
        } as any;
      }
      if (url === '/auth/unihub/seamless/code/verify') {
        expect(body).toMatchObject({ verificationId: 'ver_legacy_1', code: '667788' });
        return {
          data: {
            status: 'account_required',
            authorizationId: 'authz_multi_1',
            accounts: [
              { id: 'acc_personal', name: '个人空间账户', kind: 'personal' },
              { id: 'acc_ent', name: '天枢研发企业版', kind: 'enterprise' },
            ],
          },
        } as any;
      }
      if (url === '/auth/unihub/seamless/authorize') {
        expect(body).toEqual({ authorizationId: 'authz_multi_1', accountId: 'acc_ent' });
        return {
          data: {
            status: 'issued',
            access_token: 'jwt_agentwiki_123',
            user: { id: 'u_legacy', email: 'founder@agentwiki.org', name: 'Founder', authSource: 'unihub' },
          },
        } as any;
      }
      throw new Error('Unexpected POST ' + url);
    });

    const onAuthenticated = vi.fn();
    render(
      <LanguageProvider>
        <SeamlessUniHubAuthPanel onAuthenticated={onAuthenticated} />
      </LanguageProvider>,
    );

    fireEvent.change(screen.getByLabelText(/^(邮箱地址|Email)$/), { target: { value: 'founder@agentwiki.org' } });
    fireEvent.change(screen.getByLabelText(/^(密码|Password)$/), { target: { value: 'OldPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /^(登录工作台|Sign In)$/ }));

    // Transitions inline to legacy migration email code verification
    const codeInput = await screen.findByPlaceholderText(/6 位邮箱验证码|6-digit email code/i);
    fireEvent.change(codeInput, { target: { value: '667788' } });
    fireEvent.click(screen.getByRole('button', { name: /完成验证|Complete/i }));

    // Transitions inline to multi-account selector
    const entBtn = await screen.findByText('天枢研发企业版');
    fireEvent.click(entBtn);

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith(
        'jwt_agentwiki_123',
        expect.objectContaining({ id: 'u_legacy', authSource: 'unihub' }),
      );
    });
    expect(postSpy).toHaveBeenCalledTimes(3);
  });

  it('immediately generates payment QR without an error banner when wallet balance is below package price', async () => {
    const initialStore = {
      account: { id: 'acc_1', name: '个人账户', kind: 'personal' as const },
      currency: 'CNY',
      versionId: 'ver_1',
      availableCredits: 120,
      heldCredits: 0,
      availableUnits: '120000000',
      walletMinor: 900, // ¥9.00
      walletYuan: '9.00',
      walletFrozen: false,
      creditPacks: [
        {
          tierId: 'pack_5000',
          productType: 'credit_pack',
          rule: { priceMinor: 3900, packCredits: 5000 }, // ¥39.00 -> shortfall ¥30
          display: { name: '知识加速包 · 5,000 积分', description: '90 天有效', benefits: ['5,000 积分'] },
        },
      ],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat', 'alipay'],
      orders: [],
    };

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/billing/store') return { data: initialStore } as any;
      if (url === '/billing/topups/top_1') return { data: { id: 'top_1', status: 'pending', amountMinor: 3000 } } as any;
      throw new Error('Unexpected GET ' + url);
    });

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url: string, body: any) => {
      if (url === '/billing/topups') {
        expect(body).toEqual({ provider: 'wechat', amountYuan: 30 });
        return {
          data: {
            id: 'top_1',
            status: 'pending',
            amountMinor: '3000',
            provider: 'wechat',
            checkoutSession: {
              kind: 'qrcode',
              provider: 'wechat',
              codeUrl: 'weixin://wxpay/bizpayurl?pr=TEST30YUAN',
              expiresAt: '2026-12-11T09:00:00.000Z',
            },
          },
        } as any;
      }
      throw new Error('Unexpected POST ' + url);
    });

    render(
      <LanguageProvider>
        <BillingModal
          initialStore={initialStore}
          onClose={() => {}}
          onStoreUpdated={() => {}}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText('知识加速包 · 5,000 积分')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /购买积分包|Buy Pack/i }));

    // Immediately auto-generates QR without showing an insufficient-wallet error banner or extra button step
    const qrImg = await screen.findByRole('img', { name: /扫码充值二维码|Top-up QR Code/i });
    expect(qrImg.tagName.toLowerCase()).toBe('svg');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(postSpy).toHaveBeenCalledWith('/billing/topups', { provider: 'wechat', amountYuan: 30 });
  });

  it('reuses the same checkout idempotencyKey when retrying after a transient 502 error', async () => {
    const fundedStore = {
      account: { id: 'acc_1', name: '个人账户', kind: 'personal' as const },
      currency: 'CNY',
      versionId: 'ver_1',
      availableCredits: 100,
      heldCredits: 0,
      availableUnits: '100000000',
      walletMinor: 10000,
      walletYuan: '100.00',
      walletFrozen: false,
      creditPacks: [
        {
          tierId: 'pack_1000',
          productType: 'credit_pack',
          rule: { priceMinor: 990, packCredits: 1000 },
          display: { name: '轻量体验包 · 1,000 积分', description: '90 天有效', benefits: ['1,000 积分'] },
        },
      ],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat'],
      orders: [],
    };

    vi.spyOn(api, 'get').mockResolvedValue({ data: fundedStore } as any);
    const seenKeys: string[] = [];
    let attempt = 0;
    vi.spyOn(api, 'post').mockImplementation(async (url: string, body: any) => {
      if (url === '/billing/checkout') {
        attempt += 1;
        seenKeys.push(body.idempotencyKey);
        if (attempt === 1) {
          const err: any = new Error('Gateway timeout');
          err.response = { status: 502, data: { message: 'Temporary upstream timeout' } };
          throw err;
        }
        return { data: { order: { id: 'ord_1' }, store: fundedStore } } as any;
      }
      throw new Error('Unexpected POST ' + url);
    });

    render(
      <LanguageProvider>
        <BillingModal
          initialStore={fundedStore}
          onClose={() => {}}
          onStoreUpdated={() => {}}
        />
      </LanguageProvider>,
    );

    const buyBtn = screen.getByRole('button', { name: /购买积分包|Buy Pack/i });
    fireEvent.click(buyBtn);

    // Must require explicit confirmation before debiting funded wallet
    const confirmBtn = screen.getByRole('button', { name: /确认支付|Confirm Payment/i });
    fireEvent.click(confirmBtn);
    await screen.findByText('Temporary upstream timeout');

    // Second click on confirm retries with the exact same idempotencyKey
    fireEvent.click(screen.getByRole('button', { name: /确认支付|Confirm Payment/i }));
    await waitFor(() => {
      expect(seenKeys).toHaveLength(2);
    });
    expect(seenKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(seenKeys[1]).toBe(seenKeys[0]);

    // After success, the credit pack enters post-purchase cooldown and cannot be double-clicked
    const cooldownBtn = await screen.findByRole('button', { name: /已购买（\d+s 后可再购）|Purchased \(\d+s\)/i });
    expect(cooldownBtn).toBeDisabled();
  });

  it('opens BillingModal for a pre-upgrade logged-in user (no authSource) and upgrades session in-place after inline verification', async () => {
    // Simulate a pre-upgrade localStorage session where user.authSource is undefined
    writeAuthSession('legacy-native-jwt', {
      id: 'u_existing',
      email: 'existing@agentwiki.org',
      name: 'Existing User',
    });

    let authenticated = false;
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/unihub/status') {
        return { data: { enabled: true, seamless: true, defaultLogin: true } } as any;
      }
      if (url === '/auth/unihub/seamless/methods') {
        return {
          data: {
            signIn: { methods: [{ identifier: 'email', password: true, verificationCode: true }] },
            signUp: { enabled: true, identifiers: ['phone', 'email'], password: true, verify: true },
            forgotPassword: { email: true, phone: true },
          },
        } as any;
      }
      if (url === '/billing/store') {
        if (!authenticated) {
          return {
            data: {
              authRequired: true,
              account: null,
              currency: 'CNY',
              versionId: null,
              availableCredits: 0,
              heldCredits: 0,
              availableUnits: '0',
              walletMinor: 0,
              walletYuan: '0.00',
              walletFrozen: false,
              creditPacks: [],
              memberships: [],
              activeSubscriptions: [],
              providers: ['wechat', 'alipay'],
              orders: [],
            },
          } as any;
        }
        return {
          data: {
            authRequired: false,
            account: { id: 'acc_upgraded', name: '个人账户', kind: 'personal' },
            currency: 'CNY',
            versionId: 'ver_live_1',
            availableCredits: 8000,
            heldCredits: 0,
            availableUnits: '8000000000',
            walletMinor: 5000,
            walletYuan: '50.00',
            walletFrozen: false,
            creditPacks: [
              {
                tierId: 'pack_5000',
                productType: 'credit_pack',
                rule: { priceMinor: 3900, packCredits: 5000 },
                display: { name: '知识加速包 · 5,000 积分', description: '90 天有效', benefits: ['5,000 积分'] },
              },
            ],
            memberships: [],
            activeSubscriptions: [],
            providers: ['wechat', 'alipay'],
            orders: [],
          },
        } as any;
      }
      throw new Error('Unexpected GET ' + url);
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    vi.spyOn(api, 'post').mockImplementation(async (url: string, body: any) => {
      if (url === '/auth/unihub/seamless/login') {
        if (body.password === 'OtherUserPass123') {
          return {
            data: {
              status: 'issued',
              access_token: 'other-user-jwt',
              user: { id: 'u_different', email: 'other@agentwiki.org', name: 'Other', authSource: 'unihub' },
            },
          } as any;
        }
        expect(body.identifier).toBe('existing@agentwiki.org');
        authenticated = true;
        return {
          data: {
            status: 'issued',
            access_token: 'upgraded-seamless-jwt',
            user: {
              id: 'u_existing',
              email: 'existing@agentwiki.org',
              name: 'Existing User',
              authSource: 'unihub',
            },
          },
        } as any;
      }
      throw new Error('Unexpected POST ' + url);
    });

    const TriggerButton = () => {
      const { openBillingModal } = useBilling();
      return (
        <button type="button" onClick={() => openBillingModal({ tab: 'plans' })}>
          开通套餐 / 购买积分
        </button>
      );
    };

    render(
      <LanguageProvider>
        <AuthProvider>
          <BillingProvider>
            <TriggerButton />
          </BillingProvider>
        </AuthProvider>
      </LanguageProvider>,
    );

    // Click button immediately opens BillingModal with pre-filled email inline verification
    fireEvent.click(screen.getByRole('button', { name: '开通套餐 / 购买积分' }));
    const emailInput = await screen.findByLabelText(/^(邮箱地址|Email)$/);
    expect((emailInput as HTMLInputElement).value).toBe('existing@agentwiki.org');

    // Rejects mismatched user identity without switching the active workspace account, and revokes the rejected token via fetch
    fireEvent.change(screen.getByLabelText(/^(密码|Password)$/), { target: { value: 'OtherUserPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /^(登录工作台|Sign In)$/ }));
    expect(await screen.findByText(/does not match|不一致/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/auth/unihub/logout',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer other-user-jwt' },
      }),
    );

    // Matching user identity upgrades in-place to live plans & credits without closing modal
    fireEvent.change(screen.getByLabelText(/^(密码|Password)$/), { target: { value: 'SecretPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /^(登录工作台|Sign In)$/ }));

    expect(await screen.findByText('知识加速包 · 5,000 积分')).toBeInTheDocument();
    expect(screen.getByText('8,000')).toBeInTheDocument();
    writeAuthSession(null, null);
  });

  it('localizes order and credit activity statuses in Chinese without leaking raw English enums', async () => {
    localStorage.setItem('agentwiki.language.v1', 'zh-CN');
    const initialStore = {
      account: { id: 'acc_1', name: '个人账户', kind: 'personal' as const },
      currency: 'CNY',
      versionId: 'ver_1',
      availableCredits: 500,
      heldCredits: 0,
      availableUnits: '500000000',
      walletMinor: 0,
      walletYuan: '0.00',
      walletFrozen: false,
      creditPacks: [],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat', 'alipay'],
      orders: [
        { id: 'ord_1', name: '天枢 Plus 月卡', paidMinor: 3900, status: 'fulfilled', createdAt: '2026-12-11T10:39:25.000Z' },
        { id: 'ord_2', name: '天枢 Pro 月卡', paidMinor: 8900, status: 'confirmed', grantStatus: 'pending', createdAt: '2026-12-11T10:40:00.000Z' },
      ],
    };

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/billing/store') return { data: initialStore } as any;
      if (url === '/billing/activity') {
        return {
          data: {
            entries: [
              { id: 'act_1', requestId: 'req_1', status: 'settled', model: 'deepseek-chat', operation: 'chat', authorizedCredits: 10, settledCredits: 6, createdAt: '2026-12-11T10:41:00.000Z' },
              { id: 'act_2', requestId: 'req_2', status: 'released', model: 'deepseek-chat', operation: 'chat', authorizedCredits: 10, settledCredits: 0, createdAt: '2026-12-11T10:42:00.000Z' },
            ],
          },
        } as any;
      }
      throw new Error('Unexpected GET ' + url);
    });

    render(
      <LanguageProvider>
        <AuthProvider>
          <BillingModal
            initialTab="activity"
            initialStore={initialStore}
            onClose={() => {}}
            onStoreUpdated={() => {}}
          />
        </AuthProvider>
      </LanguageProvider>,
    );

    expect(await screen.findByText('已生效')).toBeInTheDocument();
    expect(screen.getByText('权益发放中')).toBeInTheDocument();
    expect(await screen.findByText('已扣费')).toBeInTheDocument();
    expect(screen.getByText('已退回')).toBeInTheDocument();
    expect(screen.queryByText('fulfilled')).not.toBeInTheDocument();
    expect(screen.queryByText('settled')).not.toBeInTheDocument();
    expect(screen.queryByText('released')).not.toBeInTheDocument();
  });

  it('auto-generates QR for upgrades with low balance and automatically completes the upgrade after payment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      localStorage.setItem('agentwiki.language.v1', 'zh-CN');
      const initialStore = {
        account: { id: 'acc_1', name: '个人账户', kind: 'personal' as const },
        currency: 'CNY',
        versionId: 'ver_1',
        availableCredits: 500,
        heldCredits: 0,
        availableUnits: '500000000',
        walletMinor: 1000, // ¥10
        walletYuan: '10.00',
        walletFrozen: false,
        creditPacks: [],
        memberships: [
          {
            tierId: 'pro_monthly',
            tierRank: 20,
            productType: 'membership',
            rule: { priceMinor: 8900, baseCredits: 10000, bonusCredits: 2000, billingCycle: 'monthly' },
            display: { name: '天枢 Pro 月卡', description: '高阶版', benefits: ['12,000 积分'] },
          },
        ],
        activeSubscriptions: [
          { id: 'sub_1', tierId: 'plus_monthly', tierRank: 10, name: '天枢 Plus 月卡', status: 'active' },
        ],
        providers: ['wechat', 'alipay'],
        orders: [],
      };
      const upgradedStore = {
        ...initialStore,
        walletMinor: 3900,
        walletYuan: '39.00',
        activeSubscriptions: [
          { id: 'sub_2', tierId: 'pro_monthly', tierRank: 20, name: '天枢 Pro 月卡', status: 'active' },
        ],
      };

      let storeCalls = 0;
      vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
        if (url === '/billing/store') {
          storeCalls += 1;
          return { data: storeCalls >= 2 ? { ...initialStore, walletMinor: 8900, walletYuan: '89.00' } : initialStore } as any;
        }
        if (url === '/billing/topups/top_upgrade_1') {
          return { data: { id: 'top_upgrade_1', status: 'succeeded', amountMinor: 7900 } } as any;
        }
        throw new Error('Unexpected GET ' + url);
      });

      const checkoutCalls: any[] = [];
      vi.spyOn(api, 'post').mockImplementation(async (url: string, body: any) => {
        if (url === '/billing/topups') {
          expect(body).toEqual({ provider: 'wechat', amountYuan: 79 });
          return {
            data: {
              id: 'top_upgrade_1',
              status: 'pending',
              amountMinor: '7900',
              provider: 'wechat',
              checkoutSession: { kind: 'qrcode', provider: 'wechat', codeUrl: 'weixin://wxpay/bizpayurl?pr=UPGRADE79' },
            },
          } as any;
        }
        if (url === '/billing/checkout') {
          checkoutCalls.push(body);
          return { data: { order: { id: 'ord_up_1' }, store: upgradedStore, fulfillmentPending: false } } as any;
        }
        throw new Error('Unexpected POST ' + url);
      });

      render(
        <LanguageProvider>
          <BillingModal
            initialStore={initialStore}
            onClose={() => {}}
            onStoreUpdated={() => {}}
          />
        </LanguageProvider>,
      );

      fireEvent.click(screen.getByRole('button', { name: /立即升级/ }));

      // No red error banner; QR immediately rendered
      expect(await screen.findByRole('img', { name: '扫码充值二维码' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      // Polling detects payment confirmation and automatically triggers upgrade checkout
      await vi.advanceTimersByTimeAsync(3_100);

      await waitFor(() => {
        expect(checkoutCalls).toHaveLength(1);
      });
      expect(checkoutCalls[0]).toMatchObject({
        versionId: 'ver_1',
        tierId: 'pro_monthly',
        upgrade: true,
      });
      expect(await screen.findByText(/已成功升级至「天枢 Pro 月卡」/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows proactive enterprise permission hint and disables checkout buttons when canPurchase is false', () => {
    const restrictedEnterpriseStore = {
      account: {
        id: 'acc_ent_1',
        name: 'quukk',
        kind: 'enterprise' as const,
        role: 'member' as const,
        accessTier: 'paid' as const,
        canPurchase: false,
        canRecharge: false,
      },
      currency: 'CNY',
      versionId: 'ver_ent_1',
      availableCredits: 0,
      heldCredits: 0,
      availableUnits: '0',
      walletMinor: 175200,
      walletYuan: '1752.00',
      walletFrozen: false,
      creditPacks: [
        {
          tierId: 'pack_5000',
          productType: 'credit_pack',
          rule: { priceMinor: 3900, packCredits: 5000 },
          display: { name: '企业加量包', description: '90 天有效', benefits: ['5,000 积分'] },
        },
      ],
      memberships: [
        {
          tierId: 'ent_seat_monthly',
          tierRank: 10,
          productType: 'membership',
          rule: { priceMinor: 12900, billingCycle: 'monthly', baseCredits: 2500, bonusCredits: 700 },
          display: { name: '企业协作席位（月付）', description: '不限空间', benefits: ['含共享池'] },
        },
      ],
      activeSubscriptions: [],
      providers: ['wechat', 'alipay'],
      orders: [],
    };

    vi.spyOn(api, 'get').mockResolvedValue({ data: restrictedEnterpriseStore } as any);

    render(
      <LanguageProvider>
        <BillingModal
          initialStore={restrictedEnterpriseStore}
          onClose={() => {}}
          onStoreUpdated={() => {}}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/当前企业成员暂未开启采购权限/)).toBeInTheDocument();
    const disabledButtons = screen.getAllByRole('button', { name: /需企业采购权限/ });
    expect(disabledButtons).toHaveLength(2);
    disabledButtons.forEach((btn) => expect(btn).toBeDisabled());
  });

  it('requires confirmation before charging funded credit pack, blocks same-tick double-clicks, and honors cooldown', async () => {
    const fundedEnterpriseStore = {
      account: { id: 'acc_ent_1', name: 'quukk', kind: 'enterprise' as const, canPurchase: true, canRecharge: true },
      currency: 'CNY',
      versionId: 'ver_ent_1',
      availableCredits: 3200,
      heldCredits: 0,
      availableUnits: '3200000000',
      walletMinor: 162300,
      walletYuan: '1623.00',
      walletFrozen: false,
      creditPacks: [
        {
          tierId: 'ent_pack_30000',
          productType: 'credit_pack',
          rule: { priceMinor: 54800, packCredits: 30000 },
          display: { name: '企业共享池加量包 · 30,000 积分', description: '180 天有效', benefits: ['30,000 积分'] },
        },
      ],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat'],
      orders: [],
    };

    vi.spyOn(api, 'get').mockResolvedValue({ data: fundedEnterpriseStore } as any);
    let resolveCheckout: ((val: any) => void) | null = null;
    const postSpy = vi.spyOn(api, 'post').mockImplementation((url: string) => {
      if (url === '/billing/checkout') {
        return new Promise((resolve) => {
          resolveCheckout = resolve;
        }) as any;
      }
      throw new Error('Unexpected POST ' + url);
    });

    render(
      <LanguageProvider>
        <BillingModal
          initialStore={fundedEnterpriseStore}
          onClose={() => {}}
          onStoreUpdated={() => {}}
        />
      </LanguageProvider>,
    );

    // First click opens inline confirmation without sending a request
    fireEvent.click(screen.getByRole('button', { name: /购买积分包|Buy Pack/i }));
    expect(postSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/确认从「quukk」钱包扣除/)).toBeInTheDocument();

    // Cancel closes confirmation without charging
    fireEvent.click(screen.getByRole('button', { name: /取消|Cancel/i }));
    expect(postSpy).not.toHaveBeenCalled();

    // Open confirmation again and fire two rapid clicks on Confirm in the same tick
    fireEvent.click(screen.getByRole('button', { name: /购买积分包|Buy Pack/i }));
    const confirmBtn = screen.getByRole('button', { name: /确认支付|Confirm Payment/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(postSpy).toHaveBeenCalledTimes(1);

    // Finish checkout -> button switches to cooldown state
    resolveCheckout!({
      data: {
        order: { id: 'ord_pack_1' },
        store: { ...fundedEnterpriseStore, walletMinor: 107500, walletYuan: '1075.00' },
      },
    });
    const cooldownBtn = await screen.findByRole('button', { name: /已购买（\d+s 后可再购）|Purchased \(\d+s\)/i });
    expect(cooldownBtn).toBeDisabled();
    fireEvent.click(cooldownBtn);
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it('handles 409 DUPLICATE_CHECKOUT_COOLDOWN by displaying the error and locking the pack button', async () => {
    const fundedStore = {
      account: { id: 'acc_1', name: '个人账户', kind: 'personal' as const },
      currency: 'CNY',
      versionId: 'ver_1',
      availableCredits: 100,
      heldCredits: 0,
      availableUnits: '100000000',
      walletMinor: 50000,
      walletYuan: '500.00',
      walletFrozen: false,
      creditPacks: [
        {
          tierId: 'pack_1000',
          productType: 'credit_pack',
          rule: { priceMinor: 990, packCredits: 1000 },
          display: { name: '轻量体验包 · 1,000 积分', description: '90 天有效', benefits: ['1,000 积分'] },
        },
      ],
      memberships: [],
      activeSubscriptions: [],
      providers: ['wechat'],
      orders: [],
    };

    vi.spyOn(api, 'get').mockResolvedValue({ data: fundedStore } as any);
    vi.spyOn(api, 'post').mockRejectedValue({
      response: {
        status: 409,
        data: {
          errorCode: 'DUPLICATE_CHECKOUT_COOLDOWN',
          message: '刚刚已成功提交同款积分包订单，请勿重复点击；如需再次购买请稍后重试',
          details: { retryAfterSeconds: 12 },
        },
      },
    });

    render(
      <LanguageProvider>
        <BillingModal
          initialStore={fundedStore}
          onClose={() => {}}
          onStoreUpdated={() => {}}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /购买积分包|Buy Pack/i }));
    fireEvent.click(screen.getByRole('button', { name: /确认支付|Confirm Payment/i }));

    await screen.findByText(/刚刚已成功提交同款积分包订单/);
    const cooldownBtn = await screen.findByRole('button', { name: /已购买（\d+s 后可再购）|Purchased \(\d+s\)/i });
    expect(cooldownBtn).toBeDisabled();
  });
});
