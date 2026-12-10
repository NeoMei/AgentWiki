import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useState } from 'react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useUniHubStatus } from '../auth/useUniHubStatus';

const LazyBillingModal = lazy(() =>
  import('./BillingModal').then((module) => ({ default: module.BillingModal })),
);

export type BillingModalTab = 'plans' | 'topup' | 'activity';

export interface BillingStoreSummary {
  account: { id: string; name: string; kind: 'personal' | 'enterprise'; canPurchase?: boolean } | null;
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

export const BillingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, user } = useAuth();
  const eligibleSession = Boolean(token && user && !user.mustChangePassword && user.authSource === 'unihub');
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
    if (!seamlessEnabled) {
      setStore(null);
      setModalOpen(false);
      return;
    }
    void refreshStore();
  }, [seamlessEnabled, refreshStore, user?.id]);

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
      if (!seamlessEnabled) return;
      const custom = event as CustomEvent<{ tab?: BillingModalTab; hint?: string }>;
      openBillingModal(custom.detail);
    };
    window.addEventListener(OPEN_BILLING_MODAL_EVENT, onOpenEvent);
    return () => window.removeEventListener(OPEN_BILLING_MODAL_EVENT, onOpenEvent);
  }, [openBillingModal, seamlessEnabled]);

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
      {modalOpen && seamlessEnabled ? (
        <Suspense fallback={null}>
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
