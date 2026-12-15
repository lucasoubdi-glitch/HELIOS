import { APP_TIMEZONE } from '../constants';
import type { TransactionRecord } from '../types';

export type HistorySectionTab = 'revenues' | 'withdrawals' | 'deposits';

export type RevenueCategory = 'checkin' | 'daily_yield' | 'mission';

export type RevenuePeriodFilter = 'all' | 'day' | 'week' | 'month' | 'custom';

export type WithdrawalStatusFilter =
  | 'all'
  | 'pending'
  | 'approved'
  | 'paid'
  | 'rejected';

export interface ClassifiedRevenueItem {
  tx: TransactionRecord;
  category: RevenueCategory;
  categoryLabel: string;
  detailLabel: string;
  statusLabel: 'Validé' | 'En attente' | 'Refusé';
  statusTone: 'success' | 'pending' | 'error';
}

export interface WithdrawalStatusDisplay {
  key: 'pending' | 'approved' | 'paid' | 'rejected';
  label: 'En attente' | 'Approuvé' | 'Payé' | 'Refusé';
}

export interface DepositStatusDisplay {
  key: 'pending' | 'confirmed' | 'failed';
  label: 'En attente' | 'Confirmé' | 'Échoué';
}

export function classifyRevenueTransaction(
  tx: TransactionRecord
): RevenueCategory | null {
  if (tx.type === 'checkin') {
    return 'checkin';
  }

  const idLower = (tx.id || '').toLowerCase();
  const methodLower = (tx.method || '').toLowerCase();

  if (
    tx.type === 'credit' &&
    (idLower.startsWith('tx_yield_') || methodLower.includes('rendement'))
  ) {
    return 'daily_yield';
  }

  if (
    tx.type === 'referral' &&
    (idLower.startsWith('tx_mission_') || methodLower.includes('mission'))
  ) {
    return 'mission';
  }

  return null;
}

export function getRevenueCategoryLabel(category: RevenueCategory): string {
  switch (category) {
    case 'checkin':
      return 'Pointages du jour';
    case 'daily_yield':
      return 'Revenus journaliers';
    case 'mission':
      return 'Revenus des centres de mission';
  }
}

export function getRevenueStatusInfo(tx: TransactionRecord): {
  label: 'Validé' | 'En attente' | 'Refusé';
  tone: 'success' | 'pending' | 'error';
} {
  if (tx.status === 'rejected') {
    return { label: 'Refusé', tone: 'error' };
  }
  if (tx.status === 'pending') {
    return { label: 'En attente', tone: 'pending' };
  }
  return { label: 'Validé', tone: 'success' };
}

export function buildClassifiedRevenueItems(
  transactions: TransactionRecord[],
  userUid?: string
): ClassifiedRevenueItem[] {
  const result: ClassifiedRevenueItem[] = [];
  for (const tx of transactions) {
    if (userUid && tx.userId !== userUid) continue;
    const category = classifyRevenueTransaction(tx);
    if (!category) continue;
    const statusInfo = getRevenueStatusInfo(tx);
    const detailLabel =
      category === 'checkin'
        ? tx.reference || 'Pointage quotidien validé'
        : category === 'daily_yield'
        ? tx.phoneOrAccount || tx.reference || 'Unité solaire active'
        : tx.reference || 'Mission partenaire validée';

    result.push({
      tx,
      category,
      categoryLabel: getRevenueCategoryLabel(category),
      detailLabel,
      statusLabel: statusInfo.label,
      statusTone: statusInfo.tone,
    });
  }
  return result.sort(
    (a, b) => new Date(b.tx.createdAt).getTime() - new Date(a.tx.createdAt).getTime()
  );
}

export function getWithdrawalStatusDisplay(
  tx: TransactionRecord
): WithdrawalStatusDisplay {
  const providerUpper = (tx.providerStatus || '').toUpperCase();
  if (
    tx.status === 'rejected' ||
    providerUpper === 'FAILED' ||
    providerUpper === 'CANCELLED'
  ) {
    return { key: 'rejected', label: 'Refusé' };
  }
  if (
    tx.status === 'completed' ||
    providerUpper === 'SUCCESS' ||
    providerUpper === 'PAID'
  ) {
    return { key: 'paid', label: 'Payé' };
  }
  if (tx.status === 'approved') {
    return { key: 'approved', label: 'Approuvé' };
  }
  return { key: 'pending', label: 'En attente' };
}

export function getDepositStatusDisplay(
  tx: TransactionRecord
): DepositStatusDisplay {
  const providerUpper = (tx.providerStatus || '').toUpperCase();
  if (
    tx.status === 'completed' ||
    tx.status === 'approved' ||
    providerUpper === 'SUCCESS'
  ) {
    return { key: 'confirmed', label: 'Confirmé' };
  }
  if (
    tx.status === 'rejected' ||
    providerUpper === 'FAILED' ||
    providerUpper === 'CANCELLED'
  ) {
    return { key: 'failed', label: 'Échoué' };
  }
  return { key: 'pending', label: 'En attente' };
}

export function isSameLocalDay(iso: string, refDate = new Date()): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function isWithinRevenuePeriod(
  iso: string,
  period: RevenuePeriodFilter,
  customStart = '',
  customEnd = '',
  now = new Date()
): boolean {
  if (period === 'all') return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const ts = d.getTime();

  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  ).getTime();

  if (period === 'day') {
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0
    ).getTime();
    return ts >= startOfToday && ts <= endOfToday;
  }

  if (period === 'week') {
    const startOfWeek = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6,
      0,
      0,
      0,
      0
    ).getTime();
    return ts >= startOfWeek && ts <= endOfToday;
  }

  if (period === 'month') {
    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
      0,
      0,
      0,
      0
    ).getTime();
    return ts >= startOfMonth && ts <= endOfToday;
  }

  // Custom date range (YYYY-MM-DD inclusive)
  if (customStart) {
    const [y, m, day] = customStart.split('-').map(Number);
    if (y && m && day) {
      const startTs = new Date(y, m - 1, day, 0, 0, 0, 0).getTime();
      if (ts < startTs) return false;
    }
  }
  if (customEnd) {
    const [y, m, day] = customEnd.split('-').map(Number);
    if (y && m && day) {
      const endTs = new Date(y, m - 1, day, 23, 59, 59, 999).getTime();
      if (ts > endTs) return false;
    }
  }
  return true;
}

export function formatOperationDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatOperationTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toLocalDateInputValue(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
