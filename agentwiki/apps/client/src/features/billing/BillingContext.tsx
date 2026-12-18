import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useState } from 'react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useUniHubStatus } from '../auth/useUniHubStatus';

const LazyBillingModal = lazy(() =>
  import('./BillingModal').then((module) => ({ default: module.BillingModal })),
);

export type BillingModalTab = 'plans' | 'topup' | 'activity';

export interface BillingQuotaSummary {
  enforced: boolean;
  tier: 'free' | 'plus' | 'pro' | 'enterprise';
  tierName: string;
  seatCount: number;
  limits: {
    maxSpaces: number | null;
    maxPagesPerSpace: number | null;
    maxTotalPages: number | null;
    maxStorageMb: number | null;
    maxFileMb: number | null;
    maxBandwidthGb: number | null;
    maxAgents: number | null;
    historyDays: number | null;
  };
  usage: {
    spacesCount: number;
    totalPagesCount: number;
    storageBytes: number;
    storageMb: number;
    agentsCount: number;
    bandwidthUsedBytes?: number;
    bandwidthUsedGb?: number;
  };
}

export interface BillingStoreSummary {
  authRequired?: boolean;
  account: {
    id: string;
    name: string;
    kind: 'personal' | 'enterprise';
    role?: 'owner' | 'admin' | 'member';
    accessTier?: 'paid' | 'free';
    canPurchase?: boolean;
    canRecharge?: boolean;
  } | null;
  currency: string;
  versionId: string | null;
  availableCredits: number;
  heldCredits: number;
  availableUnits: string;
  walletMinor: number;
  walletYuan: string;
  walletFrozen: boolean;
  creditPacks: any[];
  memberships: any[];
  activeSubscriptions: any[];
  quota?: BillingQuotaSummary | null;
  providers: string[];
  orders: any[];
}

export const OPEN_BILLING_MODAL_EVENT = 'agentwiki:open-billing-modal';

export function dispatchOpenBillingModal(detail: { tab?: BillingModalTab; hint?: string } = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_BILLING_MODAL_EVENT, { detail }));
  }
}

interface BillingContextValue {
  seamlessEnabled: boolean;
  store: BillingStoreSummary | null;
  loadingStore: boolean;
  refreshStore: () => Promise<BillingStoreSummary | null>;
  openBillingModal: (options?: { tab?: BillingModalTab; hint?: string }) => void;
  closeBillingModal: () => void;
}

const BillingContext = createContext<BillingContextValue>({
  seamlessEnabled: false,
  store: null,
  loadingStore: false,
  refreshStore: async () => null,
  openBillingModal: () => {},
  closeBillingModal: () => {},
});

const BillingModalLoadingShell: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-busy="true"
    onClick={onClose}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-6 py-5 text-sm font-medium text-gray-700 shadow-2xl"
    >
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      <span>正在打开套餐与积分中心…</span>
    </div>
  </div>
);

export const BillingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, user } = useAuth();
  const eligibleSession = Boolean(token && user && !user.mustChangePassword);
  const uniHubStatus = useUniHubStatus(token, eligibleSession);
  const seamlessEnabled = Boolean(eligibleSession && uniHubStatus?.seamless);

  const [store, setStore] = useState<BillingStoreSummary | null>(null);
  const [loadingStore, setLoadingStore] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<BillingModalTab>('plans');
  const [hint, setHint] = useState('');

  const refreshStore = useCallback(async () => {
    if (!seamlessEnabled) return null;
    setLoadingStore(true);
    try {
      const res = await api.get<BillingStoreSummary>('/billing/store');
      setStore(res.data);
      return res.data;
    } catch {
      return null;
    } finally {
      setLoadingStore(false);
    }
  }, [seamlessEnabled]);

  useEffect(() => {
    if (!eligibleSession || uniHubStatus?.seamless === false) {
      setStore(null);
      setModalOpen(false);
      return;
    }
    if (!seamlessEnabled) {
      return;
    }
    void refreshStore();
  }, [eligibleSession, uniHubStatus?.seamless, seamlessEnabled, refreshStore, token, user?.id]);

  const openBillingModal = useCallback((options?: { tab?: BillingModalTab; hint?: string }) => {
    setInitialTab(options?.tab || 'plans');
    setHint(options?.hint || '');
    setModalOpen(true);
  }, []);

  const closeBillingModal = useCallback(() => {
    setModalOpen(false);
    setHint('');
  }, []);

  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      if (!eligibleSession) return;
      const custom = event as CustomEvent<{ tab?: BillingModalTab; hint?: string }>;
      openBillingModal(custom.detail);
    };
    window.addEventListener(OPEN_BILLING_MODAL_EVENT, onOpenEvent);
    return () => window.removeEventListener(OPEN_BILLING_MODAL_EVENT, onOpenEvent);
  }, [openBillingModal, eligibleSession]);

  return (
    <BillingContext.Provider
      value={{
        seamlessEnabled,
        store,
        loadingStore,
        refreshStore,
        openBillingModal,
        closeBillingModal,
      }}
    >
      {children}
      {modalOpen && eligibleSession ? (
        <Suspense fallback={<BillingModalLoadingShell onClose={closeBillingModal} />}>
          <LazyBillingModal
            initialTab={initialTab}
            hint={hint}
            initialStore={store}
            onClose={closeBillingModal}
            onStoreUpdated={(next) => setStore(next)}
          />
        </Suspense>
      ) : null}
    </BillingContext.Provider>
  );
};

export const useBilling = () => useContext(BillingContext);
