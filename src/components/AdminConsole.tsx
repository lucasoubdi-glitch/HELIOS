import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Gift,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BRAND_IMAGES,
  OFFICIAL_SOLAR_UNITS,
  computeContractMetrics,
  formatFCFA,
  formatShortDate,
  getTransactionTypeLabel,
  getUnitDailyIncome,
} from '../constants';
import type {
  GiftCode,
  PlatformNotification,
  PlatformSettings,
  ReferralRecord,
  SasPayConfigStatus,
  SasPayDepositVerifyResult,
  SolarUnit,
  TransactionRecord,
  UnitContract,
  UserProfile,
} from '../types';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { ResilientImage } from './ResilientImage';

type AdminTab =
  | 'units'
  | 'transactions'
  | 'contracts'
  | 'referrals'
  | 'users'
  | 'gifts'
  | 'notifications'
  | 'settings';

interface AdminConsoleProps {
  units: SolarUnit[];
  users: UserProfile[];
  transactions: TransactionRecord[];
  contracts: UnitContract[];
  referrals: ReferralRecord[];
  giftCodes: GiftCode[];
  notifications: PlatformNotification[];
  notificationsSchemaMissing?: boolean;
  settings: PlatformSettings;
  onSaveUnit: (unit: SolarUnit, isNew: boolean) => Promise<void>;
  onToggleUnitAvailability: (unit: SolarUnit, isAvailable: boolean) => Promise<void>;
  onDeleteUnit: (unitId: string) => Promise<void>;
  onResetCatalog: () => Promise<void>;
  onProcessTransaction: (
    tx: TransactionRecord,
    decision: 'approved' | 'rejected'
  ) => Promise<void>;
  onVerifyDepositViaSasPay?: (txId: string) => Promise<SasPayDepositVerifyResult>;
  onFetchSasPayConfigCheck?: () => Promise<SasPayConfigStatus>;
  onAdjustUserBalance: (
    user: UserProfile,
    delta: number,
    reason: string
  ) => Promise<void>;
  onGiftUnit: (
    user: UserProfile,
    unit: SolarUnit,
    quantity: number,
    note: string
  ) => Promise<void>;
  onSaveGiftCode: (gift: GiftCode) => Promise<void>;
  onSaveNotification: (
    notification: PlatformNotification,
    isNew: boolean
  ) => Promise<PlatformNotification>;
  onDeleteNotification: (id: string) => Promise<void>;
  onSaveSettings: (settings: PlatformSettings) => Promise<void>;
  onRefresh?: () => Promise<void>;
}

export function AdminConsole({
  units,
  users,
  transactions,
  contracts,
  referrals,
  giftCodes,
  notifications,
  notificationsSchemaMissing = false,
  settings,
  onSaveUnit,
  onToggleUnitAvailability,
  onDeleteUnit,
  onResetCatalog,
  onProcessTransaction,
  onVerifyDepositViaSasPay,
  onFetchSasPayConfigCheck,
  onAdjustUserBalance,
  onGiftUnit,
  onSaveGiftCode,
  onSaveNotification,
  onDeleteNotification,
  onSaveSettings,
  onRefresh,
}: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [txFilter, setTxFilter] = useState<'pending' | 'all' | 'deposit' | 'withdrawal'>(
    'pending'
  );
  const [userSearch, setUserSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saspayStatus, setSaspayStatus] = useState<SasPayConfigStatus | null>(null);
  const [checkingSasPay, setCheckingSasPay] = useState(false);

  // Unit editor & deletion
  const [editingUnit, setEditingUnit] = useState<SolarUnit | null>(null);
  const [isNewUnit, setIsNewUnit] = useState(false);
  const [deletingUnit, setDeletingUnit] = useState<SolarUnit | null>(null);
  const [togglingUnitId, setTogglingUnitId] = useState<string | null>(null);
  const [unitActionError, setUnitActionError] = useState<string | null>(null);

  // Balance adjustment modal
  const [balanceTarget, setBalanceTarget] = useState<UserProfile | null>(null);
  const [balanceMode, setBalanceMode] = useState<'credit' | 'debit'>('credit');
  const [balanceAmount, setBalanceAmount] = useState('5000');
  const [balanceReason, setBalanceReason] = useState('Crédit ajouté par administration');

  // Gift unit modal
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [giftUserUid, setGiftUserUid] = useState('');
  const [giftUnitId, setGiftUnitId] = useState('');
  const [giftQty, setGiftQty] = useState(1);
  const [giftNote, setGiftNote] = useState('Unité offerte par administration');

  // Gift code creator
  const [newCode, setNewCode] = useState('');
  const [newCodeMaxUses, setNewCodeMaxUses] = useState('1000');

  // Settings form
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings>(settings);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (activeTab === 'settings' && onFetchSasPayConfigCheck && !saspayStatus) {
      setCheckingSasPay(true);
      void onFetchSasPayConfigCheck()
        .then(setSaspayStatus)
        .catch(() => undefined)
        .finally(() => setCheckingSasPay(false));
    }
  }, [activeTab, onFetchSasPayConfigCheck, saspayStatus]);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const mergedCatalog = useMemo(() => {
    const source = units.length > 0 ? units : OFFICIAL_SOLAR_UNITS;
    return [...source].sort((a, b) => a.minInvestment - b.minInvestment);
  }, [units]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.displayName, u.phone, u.referralCode, u.withdrawalCountry, u.withdrawalHolder]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [users, userSearch]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (txFilter === 'pending') return tx.status === 'pending';
      if (txFilter === 'deposit') return tx.type === 'deposit';
      if (txFilter === 'withdrawal') return tx.type === 'withdrawal';
      return true;
    });
  }, [transactions, txFilter]);

  const pendingCount = useMemo(
    () => transactions.filter((t) => t.status === 'pending').length,
    [transactions]
  );

  const activeContractsCount = useMemo(
    () => contracts.filter((c) => !computeContractMetrics(c).isExpired).length,
    [contracts]
  );

  const handleSaveUnit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    setBusy(true);
    setUnitActionError(null);
    try {
      await onSaveUnit(editingUnit, isNewUnit);
      setEditingUnit(null);
      showFeedback(isNewUnit ? 'Nouvelle unité enregistrée.' : 'Unité mise à jour.');
    } catch (err) {
      setUnitActionError(
        err instanceof Error ? err.message : "Impossible d'enregistrer ce produit."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!deletingUnit) return;
    const targetTitle = deletingUnit.title;
    setBusy(true);
    setUnitActionError(null);
    try {
      await onDeleteUnit(deletingUnit.id);
      setDeletingUnit(null);
      showFeedback(`Produit « ${targetTitle} » supprimé.`);
    } catch (err) {
      setUnitActionError(
        err instanceof Error ? err.message : 'Impossible de supprimer ce produit.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAvailability = async (unit: SolarUnit, isAvailable: boolean) => {
    const currentlyAvailable = unit.status === 'active';
    if (currentlyAvailable === isAvailable || togglingUnitId) return;
    setTogglingUnitId(unit.id);
    setUnitActionError(null);
    try {
      await onToggleUnitAvailability(unit, isAvailable);
      showFeedback(
        `« ${unit.title} » définie comme ${isAvailable ? 'Disponible' : 'Indisponible'}.`
      );
    } catch (err) {
      showFeedback(
        err instanceof Error
          ? err.message
          : 'Impossible de mettre à jour la disponibilité.'
      );
    } finally {
      setTogglingUnitId(null);
    }
  };

  const handleResetCatalog = async () => {
    setBusy(true);
    try {
      await onResetCatalog();
      showFeedback('Catalogue officiel HELIOS VOLTA synchronisé.');
    } finally {
      setBusy(false);
    }
  };

  const handleProcessTx = async (
    tx: TransactionRecord,
    decision: 'approved' | 'rejected'
  ) => {
    setBusy(true);
    try {
      await onProcessTransaction(tx, decision);
      showFeedback(
        decision === 'approved' ? 'Transaction approuvée.' : 'Transaction rejetée.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySasPayTx = async (tx: TransactionRecord) => {
    setBusy(true);
    try {
      if (tx.type === 'deposit' && onVerifyDepositViaSasPay) {
        const res = await onVerifyDepositViaSasPay(tx.id);
        showFeedback(`Statut paiement SasPay : ${res.status}`);
      }
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Vérification SasPay impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (!balanceTarget) return;
    const val = Math.round(Number(balanceAmount) || 0);
    if (val <= 0) return;
    setBusy(true);
    try {
      await onAdjustUserBalance(
        balanceTarget,
        balanceMode === 'debit' ? -val : val,
        balanceReason
      );
      showFeedback(
        `${balanceMode === 'debit' ? '-' : '+'}${formatFCFA(val)} appliqué à ${
          balanceTarget.phone
        }.`
      );
      setBalanceTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenGiftModal = (user?: UserProfile) => {
    if (users.length === 0) return;
    setGiftUserUid(user?.uid || users[0].uid);
    setGiftUnitId(mergedCatalog[0]?.id || 'vip_1');
    setGiftQty(1);
    setGiftNote('Unité offerte par administration');
    setGiftModalOpen(true);
  };

  const handleGiftSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetUser = users.find((u) => u.uid === giftUserUid);
    const targetUnit = mergedCatalog.find((u) => u.id === giftUnitId);
    if (!targetUser || !targetUnit) return;
    setBusy(true);
    try {
      await onGiftUnit(targetUser, targetUnit, giftQty, giftNote);
      showFeedback(`${giftQty}× ${targetUnit.title} offert à ${targetUser.phone}.`);
      setGiftModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGiftCode = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (clean.length < 3) {
      showFeedback('Le code cadeau doit contenir au moins 3 caractères.');
      return;
    }
    setBusy(true);
    try {
      await onSaveGiftCode({
        code: clean,
        minAmount: 10,
        maxAmount: 100,
        maxUses: Math.max(1, Math.round(Number(newCodeMaxUses) || 1000)),
        usesCount: 0,
        isActive: true,
      });
      setNewCode('');
      showFeedback(`Code cadeau ${clean} créé.`);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSaveSettings(settingsDraft);
      showFeedback('Paramètres enregistrés.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-white">
      <section className="rounded-3xl bg-gradient-to-br from-[#14251C] to-[#101C16] border border-[#263A30] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#101C16] border border-[#263A30] flex items-center justify-center text-[#F59E0B]">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-semibold font-display text-white">
                Administration HELIOS VOLTA
              </h2>
              <p className="text-xs text-[#B5C5BC]">
                Gestion des unités solaires, transactions, utilisateurs et paramètres
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('units')}
              className="bg-[#101C16] border border-[#263A30] hover:border-[#10B981] px-3.5 py-2 rounded-xl text-left cursor-pointer transition-colors"
            >
              <span className="block text-[#B5C5BC]">Unités</span>
              <strong className="text-base font-mono-num text-[#10B981]">
                {units.length}
              </strong>
            </button>
            <div className="bg-[#101C16] border border-[#263A30] px-3.5 py-2 rounded-xl">
              <span className="block text-[#B5C5BC]">Contrats actifs</span>
              <strong className="text-base font-mono-num text-[#10B981]">
                {activeContractsCount}
              </strong>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className="bg-[#101C16] border border-[#263A30] hover:border-[#10B981] px-3.5 py-2 rounded-xl text-left cursor-pointer transition-colors"
            >
              <span className="block text-[#B5C5BC]">Inscrits</span>
              <strong className="text-base font-mono-num text-[#FCD34D]">
                {users.length}
              </strong>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className="bg-[#101C16] border border-[#263A30] hover:border-[#10B981] px-3.5 py-2 rounded-xl text-left cursor-pointer transition-colors"
            >
              <span className="block text-[#B5C5BC]">En attente</span>
              <strong className="text-base font-mono-num text-[#FCD34D]">
                {pendingCount}
              </strong>
            </button>
          </div>
        </div>
        {onRefresh && (
          <div className="mt-4 pt-3 border-t border-[#263A30] flex justify-end">
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefresh();
                  showFeedback('Données Supabase actualisées.');
                } finally {
                  setRefreshing(false);
                }
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#10B981] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Actualisation...' : 'Actualiser les inscrits'}</span>
            </button>
          </div>
        )}
      </section>

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-[#079B70]/20 border border-[#10B981]/40 text-[#34D399] text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="flex items-center gap-1.5 p-1 bg-[#101C16] border border-[#263A30] rounded-2xl overflow-x-auto">
        {[
          { id: 'transactions' as const, label: `Transactions (${transactions.length})` },
          { id: 'units' as const, label: `Unités (${units.length})` },
          { id: 'users' as const, label: `Utilisateurs (${users.length})` },
          { id: 'contracts' as const, label: `Contrats (${contracts.length})` },
          { id: 'referrals' as const, label: `Équipes (${referrals.length})` },
          { id: 'gifts' as const, label: `Codes (${giftCodes.length})` },
          { id: 'notifications' as const, label: `Notifications (${notifications.length})` },
          { id: 'settings' as const, label: 'Paramètres' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === tab.id
                ? 'bg-[#079B70] text-white'
                : 'text-[#B5C5BC] hover:text-white hover:bg-[#14251C]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'transactions' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm sm:text-base font-semibold font-display text-white">
              File des transactions
            </h3>
            <div className="flex items-center gap-1.5 p-1 bg-[#101C16] border border-[#263A30] rounded-xl">
              {[
                { id: 'pending' as const, label: `En attente (${pendingCount})` },
                { id: 'all' as const, label: 'Toutes' },
                { id: 'deposit' as const, label: 'Dépôts' },
                { id: 'withdrawal' as const, label: 'Retraits' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTxFilter(f.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    txFilter === f.id
                      ? 'bg-[#079B70] text-white'
                      : 'text-[#B5C5BC] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#B5C5BC]">
              Aucune transaction dans cette vue.
            </p>
          ) : (
            <div className="divide-y divide-[#263A30]">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-sm font-medium text-white">
                      {getTransactionTypeLabel(tx.type)} · {tx.userName} ·{' '}
                      <span className="font-mono-num font-semibold text-[#10B981]">
                        {formatFCFA(tx.amount)}
                      </span>
                      {tx.provider === 'saspay' && (
                        <span className="ml-2 text-[11px] font-mono-num text-[#34D399]">
                          [SasPay{tx.providerStatus ? ` · ${tx.providerStatus}` : ''}]
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#B5C5BC]">
                      {tx.method} · {tx.phoneOrAccount} · {formatShortDate(tx.createdAt)}
                      {tx.netAmount !== null && tx.netAmount !== undefined
                        ? ` · Net : ${formatFCFA(Math.round(tx.netAmount))}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {tx.status === 'pending' ? (
                      <>
                        {tx.type === 'deposit' && tx.provider === 'saspay' && tx.providerTxId && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerifySasPayTx(tx)}
                            className="min-h-[36px] px-3.5 rounded-lg border border-[#10B981] text-[#10B981] hover:bg-[#079B70]/20 text-xs font-medium cursor-pointer"
                          >
                            Vérifier SasPay
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleProcessTx(tx, 'approved')}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#079B70] hover:bg-[#10B981] text-white text-xs font-medium cursor-pointer"
                        >
                          Approuver
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleProcessTx(tx, 'rejected')}
                          className="min-h-[36px] px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
                        >
                          Rejeter
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-[#B5C5BC]">
                        {tx.status === 'approved' || tx.status === 'completed'
                          ? 'Validé'
                          : 'Rejeté'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'units' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h3 className="text-sm sm:text-base font-semibold font-display text-white">
              Catalogue des unités solaires
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetCatalog}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#101C16] border border-[#263A30] text-xs font-medium text-[#B5C5BC] hover:text-white hover:border-[#10B981] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Réinitialiser</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNewUnit(true);
                  setEditingUnit({
                    id: `vip_${Date.now().toString().slice(-4)}`,
                    title: `Unité ${units.length + 1} · Helios Edition`,
                    category: 'Station LFP Premium',
                    description:
                      'Module solaire autonome sur 90 jours avec versement quotidien automatique.',
                    location: "Afrique de l'Ouest",
                    imageUrl: BRAND_IMAGES.nomad,
                    returnRate: 900,
                    durationDays: 90,
                    minInvestment: 10000,
                    dailyIncome: 1200,
                    targetAmount: 30000000,
                    raisedAmount: 0,
                    investorsCount: 0,
                    status: 'active',
                    visibility: 'public',
                  });
                }}
                className="min-h-[38px] px-3.5 hv-primary-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle unité</span>
              </button>
            </div>
          </div>

          {units.length === 0 ? (
            <div className="py-10 text-center space-y-2 rounded-xl border border-dashed border-[#263A30] bg-[#101C16]">
              <p className="text-xs text-[#B5C5BC]">
                Aucun produit dans le catalogue pour le moment.
              </p>
              <p className="text-[11px] text-[#B5C5BC]/75">
                Cliquez sur « Nouvelle unité » pour en créer un ou « Réinitialiser » pour restaurer le catalogue officiel.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {units.map((unit) => {
                const isAvailable = unit.status === 'active';
                const isToggling = togglingUnitId === unit.id;
                return (
                  <div
                    key={unit.id}
                    className={`p-4 rounded-xl border bg-[#101C16] space-y-3 ${
                      isAvailable ? 'border-[#263A30]' : 'border-red-500/30'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-[#14251C] shrink-0">
                        <ResilientImage
                          src={unit.imageUrl}
                          alt={unit.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-semibold text-white leading-snug">
                          {unit.title}
                        </h4>
                        <p className="text-xs text-[#B5C5BC] font-mono-num mt-0.5">
                          {formatFCFA(unit.minInvestment)} · +{formatFCFA(getUnitDailyIncome(unit))}
                          /j · {unit.durationDays}j
                        </p>
                        <div className="mt-1.5">
                          {isAvailable ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#079B70]/20 border border-[#10B981]/40 text-[#34D399] text-[10px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                              Disponible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-400/40 text-red-300 text-[10px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                              Indisponible
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setUnitActionError(null);
                            setIsNewUnit(false);
                            setEditingUnit(unit);
                          }}
                          className="min-w-[38px] min-h-[38px] rounded-xl bg-[#14251C] border border-[#263A30] flex items-center justify-center text-[#10B981] hover:border-[#10B981] cursor-pointer"
                          aria-label={`Modifier ${unit.title}`}
                          title="Modifier"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUnitActionError(null);
                            setDeletingUnit(unit);
                          }}
                          className="min-w-[38px] min-h-[38px] rounded-xl bg-[#14251C] border border-[#263A30] flex items-center justify-center text-red-400 hover:border-red-400/70 hover:bg-red-500/10 cursor-pointer"
                          aria-label={`Supprimer ${unit.title}`}
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#263A30] space-y-1.5">
                      <span className="block text-[11px] font-medium text-[#B5C5BC]">
                        Statut dans le catalogue :
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#14251C] border border-[#263A30]">
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => void handleToggleAvailability(unit, true)}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            isAvailable
                              ? 'bg-[#079B70] text-white shadow-xs'
                              : 'text-[#B5C5BC] hover:text-white'
                          }`}
                        >
                          Disponible
                        </button>
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => void handleToggleAvailability(unit, false)}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            !isAvailable
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'text-[#B5C5BC] hover:text-white'
                          }`}
                        >
                          Indisponible
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'users' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#10B981] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Rechercher par téléphone, code ou pays..."
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#263A30] bg-[#101C16] text-white placeholder:text-[#B5C5BC]/50 text-xs sm:text-sm focus:outline-none focus:border-[#10B981]"
              />
            </div>
            <button
              type="button"
              onClick={() => handleOpenGiftModal()}
              className="min-h-[44px] px-4 hv-amber-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Gift className="w-4 h-4" />
              <span>Offrir une unité</span>
            </button>
          </div>

          <div className="divide-y divide-[#263A30]">
            {filteredUsers.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#B5C5BC]">
                Aucun membre inscrit trouvé.
              </p>
            ) : (
              filteredUsers.map((u) => (
                <div
                  key={u.uid}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-mono-num font-semibold text-white">
                      {u.phone}{' '}
                      <span className="text-xs font-sans font-normal text-[#B5C5BC]">
                        · {u.withdrawalCountry} · {u.referralCode}
                        {u.referredBy ? ` · Parrain : ${u.referredBy}` : ''}
                        {u.role === 'admin' ? ' · Admin' : ''}
                      </span>
                    </p>
                    <p className="text-xs text-[#B5C5BC] font-mono-num">
                      Solde : {formatFCFA(u.balance)} · Investi :{' '}
                      {formatFCFA(u.totalInvested)} · Gains : {formatFCFA(u.totalEarned)} ·
                      Inscrit : {formatShortDate(u.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setBalanceTarget(u);
                        setBalanceMode('credit');
                        setBalanceAmount('5000');
                        setBalanceReason('Crédit ajouté par administration');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5 text-[#10B981]" />
                      <span>Solde</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenGiftModal(u)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#079B70] hover:bg-[#10B981] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5 text-[#FCD34D]" />
                      <span>Offrir</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {activeTab === 'contracts' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-3 shadow-sm">
          <h3 className="text-sm sm:text-base font-semibold font-display text-white">
            Contrats d’unités solaires ({contracts.length})
          </h3>
          {contracts.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B5C5BC]">Aucun contrat actif.</p>
          ) : (
            <div className="divide-y divide-[#263A30]">
              {contracts.map((c) => {
                const metrics = computeContractMetrics(c);
                return (
                  <div
                    key={c.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {c.projectTitle} ·{' '}
                        <span className="font-mono-num font-normal text-[#B5C5BC]">
                          {c.userName}
                        </span>
                      </p>
                      <p className="text-xs text-[#B5C5BC] font-mono-num">
                        {formatFCFA(c.amount)} · +{formatFCFA(metrics.dailyIncome)}/j ·{' '}
                        {metrics.daysRemaining}/{metrics.durationDays}j restants
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        metrics.isExpired ? 'text-[#B5C5BC]' : 'text-[#10B981]'
                      }`}
                    >
                      {metrics.displayStatus}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'referrals' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-3 shadow-sm">
          <h3 className="text-sm sm:text-base font-semibold font-display text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#10B981]" />
            Réseau de parrainage ({referrals.length})
          </h3>
          {referrals.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#B5C5BC]">
              Aucun parrainage enregistré.
            </p>
          ) : (
            <div className="divide-y divide-[#263A30]">
              {referrals.map((r) => (
                <div
                  key={r.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  <div>
                    <p className="font-medium text-white">
                      LV{r.level} · Filleul {r.referredName}
                    </p>
                    <p className="text-xs text-[#B5C5BC]">
                      Parrain : {r.referrerUid} · {formatShortDate(r.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono-num font-semibold text-[#10B981]">
                    +{formatFCFA(r.commissionEarned)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'gifts' && (
        <section className="rounded-2xl bg-[#14251C] border border-[#263A30] p-4 sm:p-5 space-y-4 shadow-sm">
          <form onSubmit={handleCreateGiftCode} className="flex flex-wrap gap-2.5">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              placeholder="Nouveau code (ex: SOLAR50)"
              className="flex-1 min-w-[180px] h-11 px-3.5 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white placeholder:text-[#B5C5BC]/50 text-xs font-mono-num"
              required
            />
            <input
              type="number"
              min={1}
              value={newCodeMaxUses}
              onChange={(e) => setNewCodeMaxUses(e.target.value)}
              placeholder="Max usages"
              className="w-32 h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white placeholder:text-[#B5C5BC]/50 text-xs font-mono-num"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 hv-primary-btn text-xs font-semibold cursor-pointer"
            >
              Créer le code
            </button>
          </form>

          <div className="divide-y divide-[#263A30]">
            {giftCodes.map((g) => (
              <div
                key={g.code}
                className="py-3 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div>
                  <p className="font-mono-num font-semibold text-white">{g.code}</p>
                  <p className="text-xs text-[#B5C5BC] font-mono-num">
                    {g.usesCount} / {g.maxUses} utilisations · {formatFCFA(g.minAmount)} – {formatFCFA(g.maxAmount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSaveGiftCode({ ...g, isActive: !g.isActive })}
                  className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium cursor-pointer border ${
                    g.isActive
                      ? 'bg-[#079B70]/20 border-[#10B981]/35 text-[#34D399]'
                      : 'bg-[#101C16] border-[#263A30] text-[#B5C5BC]'
                  }`}
                >
                  {g.isActive ? 'Actif' : 'Désactivé'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'notifications' && (
        <AdminNotificationsPanel
          notifications={notifications}
          users={users}
          schemaMissing={notificationsSchemaMissing}
          onSaveNotification={onSaveNotification}
          onDeleteNotification={onDeleteNotification}
          onFeedback={showFeedback}
        />
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettingsSubmit}
          className="rounded-2xl bg-[#14251C] border border-[#263A30] p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <h3 className="text-sm sm:text-base font-semibold font-display text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#10B981]" />
            Paramètres généraux
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Dépôt minimum (FCFA)
              </label>
              <input
                type="number"
                value={settingsDraft.minDeposit}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    minDeposit: Number(e.target.value) || 4000,
                  })
                }
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Retrait minimum (FCFA)
              </label>
              <input
                type="number"
                value={settingsDraft.minWithdrawal}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    minWithdrawal: Number(e.target.value) || 1000,
                  })
                }
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Commission Niveau 1 (%)
              </label>
              <input
                type="number"
                value={settingsDraft.referralRate}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    referralRate: Number(e.target.value) || 30,
                  })
                }
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Téléphone support
              </label>
              <input
                type="text"
                value={settingsDraft.supportPhone}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, supportPhone: e.target.value })
                }
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Email support
              </label>
              <input
                type="email"
                value={settingsDraft.supportEmail}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, supportEmail: e.target.value })
                }
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
              Annonce d’accueil
            </label>
            <textarea
              rows={2}
              value={settingsDraft.announcement}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, announcement: e.target.value })
              }
              className="w-full p-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
            />
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowMultipleSameVip}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    allowMultipleSameVip: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-[#10B981]"
              />
              <span>Autoriser plusieurs activations simultanées du même modèle</span>
            </label>
          </div>

          {onFetchSasPayConfigCheck && (
            <div className="p-4 rounded-2xl bg-[#101C16] border border-[#263A30] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-white">
                  Passerelle automatique SasPay
                </h4>
                <button
                  type="button"
                  disabled={checkingSasPay}
                  onClick={async () => {
                    setCheckingSasPay(true);
                    try {
                      setSaspayStatus(await onFetchSasPayConfigCheck());
                    } finally {
                      setCheckingSasPay(false);
                    }
                  }}
                  className="text-xs font-medium text-[#10B981] underline cursor-pointer"
                >
                  {checkingSasPay ? 'Vérification...' : 'Tester la configuration'}
                </button>
              </div>
              {saspayStatus?.diagnostics ? (
                <div className="space-y-1 text-xs text-[#B5C5BC]">
                  <p>
                    Mode :{' '}
                    <strong className="text-white">
                      {saspayStatus.environment === 'sandbox'
                        ? 'Sandbox (sk_test_)'
                        : saspayStatus.environment === 'live'
                        ? 'Production (sk_live_)'
                        : 'Non configuré'}
                    </strong>
                  </p>
                  <p>
                    Clé API serveur (<code>SASPAY_API_KEY</code>) :{' '}
                    {saspayStatus.diagnostics.hasApiKey ? 'Configurée ✓' : 'Manquante'}
                  </p>
                  <p>
                    Secret Webhook (<code>SASPAY_WEBHOOK_SECRET</code>) :{' '}
                    {saspayStatus.diagnostics.hasWebhookSecret ? 'Configuré ✓' : 'Manquant'}
                  </p>
                  <p>
                    Clé Service Supabase (<code>SUPABASE_SERVICE_ROLE_KEY</code>) :{' '}
                    {saspayStatus.diagnostics.hasServiceRoleKey ? 'Configurée ✓' : 'Manquante'}
                  </p>
                  <p>
                    API SasPay (<code>/countries/</code> &amp; <code>/pricing/my-rates/</code>) :{' '}
                    {saspayStatus.diagnostics.countriesReachable ? 'Joignable ✓' : 'Hors ligne'} ·{' '}
                    {saspayStatus.diagnostics.ratesReachable
                      ? `${saspayStatus.diagnostics.ratesCount} réseau(x) actif(s)`
                      : 'Tarifs non chargés'}
                  </p>
                  <p className="break-all">
                    URL Webhook à enregistrer sur <code>app.saspay.me</code> :{' '}
                    <code className="text-white">{saspayStatus.diagnostics.webhookUrl}</code>
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#B5C5BC]">
                  Cliquez sur « Tester la configuration » pour vérifier les secrets serveur et le webhook SasPay.
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-6 hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
          >
            Enregistrer les paramètres
          </button>
        </form>
      )}

      {/* Unit Editor Modal */}
      {editingUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setEditingUnit(null)}
        >
          <form
            onSubmit={handleSaveUnit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#14251C] text-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#263A30]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display text-white">
                {isNewUnit ? 'Nouvelle unité solaire' : 'Modifier l’unité'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="w-9 h-9 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Titre
                </label>
                <input
                  type="text"
                  value={editingUnit.title}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, title: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Catégorie
                </label>
                <input
                  type="text"
                  value={editingUnit.category}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, category: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Prix (FCFA)
                </label>
                <input
                  type="number"
                  value={editingUnit.minInvestment}
                  onChange={(e) =>
                    setEditingUnit({
                      ...editingUnit,
                      minInvestment: Number(e.target.value) || 4000,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Revenu quotidien (FCFA)
                </label>
                <input
                  type="number"
                  value={editingUnit.dailyIncome}
                  onChange={(e) =>
                    setEditingUnit({
                      ...editingUnit,
                      dailyIncome: Number(e.target.value) || 400,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs font-mono-num"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1.5">
                Statut de disponibilité
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditingUnit({ ...editingUnit, status: 'active' })
                  }
                  className={`min-h-[40px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    editingUnit.status === 'active'
                      ? 'bg-[#079B70]/25 border-[#10B981] text-[#34D399]'
                      : 'bg-[#101C16] border-[#263A30] text-[#B5C5BC] hover:text-white'
                  }`}
                >
                  Disponible
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingUnit({ ...editingUnit, status: 'coming_soon' })
                  }
                  className={`min-h-[40px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    editingUnit.status !== 'active'
                      ? 'bg-red-500/20 border-red-400 text-red-300'
                      : 'bg-[#101C16] border-[#263A30] text-[#B5C5BC] hover:text-white'
                  }`}
                >
                  Indisponible
                </button>
              </div>
            </div>

            {unitActionError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs">
                {unitActionError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              {!isNewUnit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const target = editingUnit;
                    setEditingUnit(null);
                    setUnitActionError(null);
                    setDeletingUnit(target);
                  }}
                  className="mr-auto min-h-[40px] px-3.5 rounded-xl bg-red-500/15 border border-red-400/40 hover:bg-red-500/25 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="min-h-[40px] px-4 rounded-xl bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-white text-xs font-medium cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-5 hv-primary-btn text-xs font-semibold cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Unit Confirmation Modal */}
      {deletingUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => !busy && setDeletingUnit(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#14251C] text-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#263A30]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-400/35 flex items-center justify-center text-red-300 shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold font-display text-white">
                  Supprimer ce produit ?
                </h3>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeletingUnit(null)}
                className="w-9 h-9 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#101C16] border border-[#263A30] flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#14251C] shrink-0">
                <ResilientImage
                  src={deletingUnit.imageUrl}
                  alt={deletingUnit.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {deletingUnit.title}
                </p>
                <p className="text-xs text-[#B5C5BC] font-mono-num">
                  {formatFCFA(deletingUnit.minInvestment)} · +
                  {formatFCFA(getUnitDailyIncome(deletingUnit))}/j
                </p>
              </div>
            </div>

            <p className="text-xs text-[#B5C5BC] leading-relaxed">
              Ce produit sera retiré du catalogue pour les nouveaux achats.{' '}
              {contracts.filter((c) => c.projectId === deletingUnit.id).length > 0
                ? 'Les contrats déjà activés par les membres restent conservés sans interruption.'
                : 'Cette action est immédiate.'}
            </p>

            {unitActionError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/40 text-red-200 text-xs">
                {unitActionError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeletingUnit(null)}
                className="min-h-[40px] px-4 rounded-xl bg-[#101C16] border border-[#263A30] hover:border-[#10B981] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteUnit()}
                className="min-h-[40px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Suppression...' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Adjust Balance Modal */}
      {balanceTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setBalanceTarget(null)}
        >
          <form
            onSubmit={handleApplyBalance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#14251C] text-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#263A30]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display text-white">
                Ajuster le solde ({balanceTarget.phone})
              </h3>
              <button
                type="button"
                onClick={() => setBalanceTarget(null)}
                className="w-9 h-9 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setBalanceMode('credit');
                  setBalanceReason('Crédit ajouté par administration');
                }}
                className={`min-h-[40px] rounded-xl text-xs font-medium cursor-pointer border ${
                  balanceMode === 'credit'
                    ? 'bg-[#079B70]/25 border-[#10B981] text-[#34D399]'
                    : 'bg-[#101C16] border-[#263A30] text-[#B5C5BC]'
                }`}
              >
                Créditer (+)
              </button>
              <button
                type="button"
                onClick={() => {
                  setBalanceMode('debit');
                  setBalanceReason('Ajustement par administration');
                }}
                className={`min-h-[40px] rounded-xl text-xs font-medium cursor-pointer border ${
                  balanceMode === 'debit'
                    ? 'bg-red-500/20 border-red-400 text-red-300'
                    : 'bg-[#101C16] border-[#263A30] text-[#B5C5BC]'
                }`}
              >
                Débiter (-)
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Montant (FCFA)
              </label>
              <input
                type="number"
                min={1}
                value={balanceAmount}
                onChange={(e) => setBalanceAmount(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Motif
              </label>
              <input
                type="text"
                value={balanceReason}
                onChange={(e) => setBalanceReason(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] focus:border-[#10B981] focus:outline-none text-white text-xs"
                required
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Appliquer
            </button>
          </form>
        </div>
      )}

      {/* Gift Unit Modal */}
      {giftModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setGiftModalOpen(false)}
        >
          <form
            onSubmit={handleGiftSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#14251C] text-white rounded-3xl p-6 space-y-4 shadow-2xl border border-[#263A30]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold font-display text-white">
                Offrir une unité solaire
              </h3>
              <button
                type="button"
                onClick={() => setGiftModalOpen(false)}
                className="w-9 h-9 rounded-full hover:bg-[#101C16] text-[#B5C5BC] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Utilisateur bénéficiaire
              </label>
              <select
                value={giftUserUid}
                onChange={(e) => setGiftUserUid(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] text-white text-xs focus:outline-none focus:border-[#10B981]"
              >
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.phone} ({u.withdrawalCountry})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                Modèle d’unité
              </label>
              <select
                value={giftUnitId}
                onChange={(e) => setGiftUnitId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] text-white text-xs focus:outline-none focus:border-[#10B981]"
              >
                {mergedCatalog.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.title} ({formatFCFA(u.minInvestment)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Quantité
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={giftQty}
                  onChange={(e) => setGiftQty(Number(e.target.value) || 1)}
                  className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] text-white text-xs font-mono-num focus:outline-none focus:border-[#10B981]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B5C5BC] mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#263A30] bg-[#101C16] text-white text-xs focus:outline-none focus:border-[#10B981]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] hv-primary-btn text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Attribuer l’unité
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
