/**
 * Encomendas: o que foi vendido e precisa ser produzido e entregue.
 *
 * Cada encomenda guarda cliente, projeto, quantidade, prazo, prioridade, etapa
 * da produção e quanto do valor já foi pago. Funções puras, sem estado.
 */

import { asCents, shareOf } from './money.js';
import { toDateKey, todayKey } from './cashflow.js';

export const ORDER_PRIORITY = {
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent',
};

/** Da mais urgente para a menos urgente: é a ordem da fila de produção. */
export const PRIORITY_OPTIONS = [
  { value: ORDER_PRIORITY.URGENT, label: 'Urgente', tone: 'negative', rank: 4 },
  { value: ORDER_PRIORITY.HIGH, label: 'Alta', tone: 'warning', rank: 3 },
  { value: ORDER_PRIORITY.NORMAL, label: 'Normal', tone: 'blue', rank: 2 },
  { value: ORDER_PRIORITY.LOW, label: 'Baixa', tone: 'neutral', rank: 1 },
];

export const ORDER_STATUS = {
  QUEUED: 'queued',
  PRINTING: 'printing',
  READY: 'ready',
  DELIVERED: 'delivered',
};

export const STATUS_OPTIONS = [
  { value: ORDER_STATUS.QUEUED, label: 'Na fila', tone: 'neutral' },
  { value: ORDER_STATUS.PRINTING, label: 'Imprimindo', tone: 'blue' },
  { value: ORDER_STATUS.READY, label: 'Pronta', tone: 'purple' },
  { value: ORDER_STATUS.DELIVERED, label: 'Entregue', tone: 'positive' },
];

export const PAYMENT_STATUS = {
  NONE: 'none',
  HALF: 'half',
  PARTIAL: 'partial',
  PAID: 'paid',
};

const PRIORITY_BY_VALUE = new Map(PRIORITY_OPTIONS.map((option) => [option.value, option]));
const STATUS_BY_VALUE = new Map(STATUS_OPTIONS.map((option) => [option.value, option]));

export function normalizePriority(value) {
  return PRIORITY_BY_VALUE.has(value) ? value : ORDER_PRIORITY.NORMAL;
}

export function normalizeStatus(value) {
  return STATUS_BY_VALUE.has(value) ? value : ORDER_STATUS.QUEUED;
}

export const priorityInfo = (value) => PRIORITY_BY_VALUE.get(normalizePriority(value));
export const statusInfo = (value) => STATUS_BY_VALUE.get(normalizeStatus(value));

export const isOpenOrder = (order) => normalizeStatus(order?.status) !== ORDER_STATUS.DELIVERED;

/** Situação do pagamento: nada pago, metade, parte ou tudo. */
export function paymentInfo(order) {
  const totalCents = asCents(order?.totalCents);
  const paidCents = asCents(order?.paidCents);
  const remainingCents = Math.max(0, totalCents - paidCents);

  let status = PAYMENT_STATUS.PARTIAL;
  if (paidCents <= 0) status = PAYMENT_STATUS.NONE;
  else if (paidCents >= totalCents) status = PAYMENT_STATUS.PAID;
  else if (paidCents * 2 === totalCents) status = PAYMENT_STATUS.HALF;

  const labels = {
    [PAYMENT_STATUS.NONE]: { label: 'A receber', tone: 'negative' },
    [PAYMENT_STATUS.HALF]: { label: 'Metade paga', tone: 'warning' },
    [PAYMENT_STATUS.PARTIAL]: { label: 'Pago em parte', tone: 'warning' },
    [PAYMENT_STATUS.PAID]: { label: 'Pago', tone: 'positive' },
  };

  return {
    status,
    ...labels[status],
    totalCents,
    paidCents,
    remainingCents,
    share: shareOf(paidCents, totalCents),
  };
}

/** Valor pago correspondente a "nada", "metade" ou "tudo". */
export function paidForPreset(totalCents, preset) {
  const total = asCents(totalCents);
  if (preset === PAYMENT_STATUS.PAID) return total;
  if (preset === PAYMENT_STATUS.HALF) return Math.round(total / 2);
  return 0;
}

function dayNumber(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}

/** Dias até a entrega (negativo = atrasada). `null` quando não há data. */
export function daysUntilDue(order, today = todayKey()) {
  const due = toDateKey(order?.dueDate);
  if (!order?.dueDate || !due) return null;
  return dayNumber(due) - dayNumber(today);
}

export function isOverdue(order, today = todayKey()) {
  const days = daysUntilDue(order, today);
  return isOpenOrder(order) && days !== null && days < 0;
}

/** Texto curto do prazo: "Atrasada 2 dias", "Hoje", "Amanhã", "Em 5 dias". */
export function describeDue(order, today = todayKey()) {
  const days = daysUntilDue(order, today);
  if (days === null) return { label: 'Sem prazo', tone: 'neutral' };
  if (!isOpenOrder(order)) return { label: 'Entregue', tone: 'positive' };
  if (days < 0) {
    const late = -days;
    return { label: `Atrasada ${late} ${late === 1 ? 'dia' : 'dias'}`, tone: 'negative' };
  }
  if (days === 0) return { label: 'Entrega hoje', tone: 'warning' };
  if (days === 1) return { label: 'Entrega amanhã', tone: 'warning' };
  return { label: `Em ${days} dias`, tone: days <= 3 ? 'warning' : 'neutral' };
}

/**
 * Fila de trabalho: abertas antes das entregues; entre as abertas, a maior
 * prioridade primeiro e, empatando, o prazo mais próximo (sem prazo por último).
 * Entregues ficam da mais recente para a mais antiga.
 */
export function sortOrders(orders = []) {
  const dueKey = (order) => (order?.dueDate ? toDateKey(order.dueDate) || '9999-12-31' : '9999-12-31');

  return [...(Array.isArray(orders) ? orders : [])].sort((a, b) => {
    const openA = isOpenOrder(a);
    const openB = isOpenOrder(b);
    if (openA !== openB) return openA ? -1 : 1;

    if (!openA) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    }

    const rank = priorityInfo(b.priority).rank - priorityInfo(a.priority).rank;
    if (rank !== 0) return rank;

    const due = dueKey(a).localeCompare(dueKey(b));
    if (due !== 0) return due;

    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function summarizeOrders(orders = [], today = todayKey()) {
  const list = Array.isArray(orders) ? orders : [];
  let open = 0;
  let overdue = 0;
  let receivedCents = 0;
  let receivableCents = 0;

  list.forEach((order) => {
    const payment = paymentInfo(order);
    receivedCents += payment.paidCents;
    receivableCents += payment.remainingCents;
    if (isOpenOrder(order)) open += 1;
    if (isOverdue(order, today)) overdue += 1;
  });

  return { total: list.length, open, overdue, receivedCents, receivableCents };
}

export function validateOrder(order) {
  const errors = {};
  if (!order?.clientName?.trim()) errors.clientName = 'Informe o nome do cliente.';
  if (!order?.projectName?.trim()) errors.projectName = 'Informe o projeto.';
  if (!(Number(order?.quantity) >= 1)) errors.quantity = 'A quantidade mínima é 1.';
  if (order?.dueDate && !toDateKey(order.dueDate)) errors.dueDate = 'Data inválida.';
  if (asCents(order?.totalCents) < 0) errors.total = 'O valor não pode ser negativo.';
  if (asCents(order?.paidCents) < 0) errors.paid = 'O valor não pode ser negativo.';
  else if (asCents(order?.paidCents) > asCents(order?.totalCents)) {
    errors.paid = 'O valor pago é maior que o total da encomenda.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
