import React, { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  PageHeader,
  SearchInput,
  Select,
  StatCard,
} from '../components/ui/primitives';
import Icon from '../components/ui/Icon';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import OrderFormModal from '../features/orders/OrderFormModal';
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  describeDue,
  isOpenOrder,
  paymentInfo,
  priorityInfo,
  sortOrders,
  summarizeOrders,
} from '../core/orders';
import { formatCents } from '../core/money';
import { formatDate } from '../lib/form';
import { useStore } from '../store/StoreProvider';

const VIEW = { OPEN: 'open', ALL: 'all' };

const VIEW_OPTIONS = [
  { value: VIEW.OPEN, label: 'Em aberto' },
  ...STATUS_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
  { value: VIEW.ALL, label: 'Todas' },
];

/** Faixa colorida à esquerda de cada encomenda, pela prioridade. */
const PRIORITY_STRIPE = {
  urgent: 'bg-negative',
  high: 'bg-warning',
  normal: 'bg-brand-blue',
  low: 'bg-ink-600',
};

const DUE_TEXT = {
  negative: 'text-negative',
  warning: 'text-warning',
  positive: 'text-positive',
  neutral: 'text-gray-500',
};

export default function OrdersPage() {
  const { orders, actions } = useStore();

  const [view, setView] = useState(VIEW.OPEN);
  const [priority, setPriority] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);

  const summary = useMemo(() => summarizeOrders(orders), [orders]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = orders.filter((order) => {
      if (view === VIEW.OPEN && !isOpenOrder(order)) return false;
      if (view !== VIEW.OPEN && view !== VIEW.ALL && order.status !== view) return false;
      if (priority && order.priority !== priority) return false;
      if (!term) return true;
      return [order.clientName, order.projectName, order.notes]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(term));
    });
    return sortOrders(filtered);
  }, [orders, view, priority, search]);

  const handleSave = async (order) => {
    const saved = await actions.saveOrder(order);
    if (saved) setEditing(null);
  };

  const handleDelete = async () => {
    await actions.deleteOrder(pendingDelete.id);
    setPendingDelete(null);
  };

  const changeStatus = (order, status) =>
    actions.updateOrder(order.id, { status }, `"${order.projectName}" agora está como ${labelOf(status)}.`);

  const markPaid = (order) =>
    actions.updateOrder(order.id, { paidCents: order.totalCents }, 'Pagamento completo registrado.');

  return (
    <>
      <PageHeader
        title="Encomendas"
        description="Fila de produção: quem pediu, o que é, quando entrega, quanto já pagou e o que vem primeiro."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setEditing({})}>
            Nova encomenda
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Em aberto"
          value={summary.open}
          hint="Ainda não entregues"
          icon="box"
          tone="blue"
        />
        <StatCard
          label="Atrasadas"
          value={summary.overdue}
          hint="Prazo de entrega já passou"
          icon="clock"
          tone={summary.overdue > 0 ? 'negative' : 'neutral'}
        />
        <StatCard
          label="Já recebido"
          value={formatCents(summary.receivedCents)}
          hint="Soma dos valores pagos"
          icon="wallet"
          tone="positive"
        />
        <StatCard
          label="A receber"
          value={formatCents(summary.receivableCents)}
          hint="O que falta os clientes pagarem"
          icon="money"
          tone={summary.receivableCents > 0 ? 'warning' : 'neutral'}
        />
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Buscar por cliente, projeto..."
          className="flex-1"
        />
        <Select
          value={view}
          onChange={(event) => setView(event.target.value)}
          options={VIEW_OPTIONS}
          className="sm:w-44"
        />
        <Select
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
          placeholder="Todas as prioridades"
          options={PRIORITY_OPTIONS.map(({ value, label }) => ({ value, label }))}
          className="sm:w-48"
        />
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon="box"
            title={orders.length === 0 ? 'Nenhuma encomenda ainda' : 'Nenhuma encomenda encontrada'}
            description={
              orders.length === 0
                ? 'Cadastre o primeiro pedido para acompanhar prazo, pagamento e prioridade.'
                : 'Ajuste a busca ou os filtros.'
            }
            action={
              orders.length === 0 ? (
                <Button variant="primary" icon="plus" onClick={() => setEditing({})}>
                  Nova encomenda
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_4rem_minmax(0,1.6fr)_6.5rem_8.5rem_5.5rem] gap-4 border-b border-ink-700 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-gray-500 lg:grid">
            <span>Cliente / projeto</span>
            <span>Entrega</span>
            <span className="text-right">Qtd.</span>
            <span>Pagamento</span>
            <span>Prioridade</span>
            <span>Etapa</span>
            <span className="sr-only">Ações</span>
          </div>

          <ul className="divide-y divide-ink-800">
            {visible.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                onEdit={() => setEditing({ order })}
                onDelete={() => setPendingDelete(order)}
                onStatus={(status) => changeStatus(order, status)}
                onMarkPaid={() => markPaid(order)}
              />
            ))}
          </ul>
        </Card>
      )}

      <p className="mt-5 flex items-start gap-2 text-xs text-gray-600">
        <Icon name="info" size={14} className="mt-0.5" />
        A lista mostra primeiro as encomendas mais urgentes e, empatando, as de prazo mais próximo. Os valores pagos
        aqui não entram no fluxo de caixa automaticamente.
      </p>

      <OrderFormModal
        open={Boolean(editing)}
        order={editing?.order || null}
        onClose={() => setEditing(null)}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Excluir encomenda"
        message={
          pendingDelete
            ? `A encomenda "${pendingDelete.projectName}" de ${pendingDelete.clientName} será removida.`
            : ''
        }
        confirmLabel="Excluir"
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}

function labelOf(status) {
  return (STATUS_OPTIONS.find((option) => option.value === status)?.label || '').toLowerCase();
}

function OrderRow({ order, onEdit, onDelete, onStatus, onMarkPaid }) {
  const prio = priorityInfo(order.priority);
  const payment = paymentInfo(order);
  const due = describeDue(order);
  const delivered = order.status === ORDER_STATUS.DELIVERED;

  return (
    <li
      className={`relative grid grid-cols-1 gap-3 py-3 pl-5 pr-3 sm:pr-4 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_4rem_minmax(0,1.6fr)_6.5rem_8.5rem_5.5rem] lg:items-center lg:gap-4 ${
        delivered ? 'opacity-60' : ''
      }`}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${PRIORITY_STRIPE[prio.value]}`} aria-hidden="true" />

      {/* Cliente e projeto */}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-gray-100">{order.clientName}</p>
        <p className="truncate text-sm text-gray-400">{order.projectName}</p>
        {order.notes ? <p className="mt-0.5 truncate text-xs text-gray-600">{order.notes}</p> : null}
      </div>

      {/* Entrega */}
      <div className="flex items-baseline gap-2 lg:block">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-600 lg:hidden">Entrega</span>
        <p className="text-sm tabular-nums text-gray-200">
          {order.dueDate ? formatDate(`${order.dueDate}T12:00:00`) : '—'}
        </p>
        <p className={`text-xs font-medium ${DUE_TEXT[due.tone]}`}>{due.label}</p>
      </div>

      {/* Quantidade */}
      <div className="flex items-baseline gap-2 lg:block lg:text-right">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-600 lg:hidden">Quantidade</span>
        <span className="text-sm font-semibold tabular-nums text-gray-200">{order.quantity}</span>
        <span className="text-xs text-gray-500 lg:hidden">un.</span>
      </div>

      {/* Pagamento */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={payment.tone}>{payment.label}</Badge>
          {payment.status !== PAYMENT_STATUS.PAID && payment.totalCents > 0 ? (
            <button
              type="button"
              onClick={onMarkPaid}
              className="text-xs font-semibold text-brand-blue hover:underline"
              title="Registrar que o cliente pagou o restante"
            >
              Quitar
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-xs tabular-nums text-gray-500">
          {formatCents(payment.paidCents)} de {formatCents(payment.totalCents)}
        </p>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-800">
          <div
            className={`h-full rounded-full ${payment.status === PAYMENT_STATUS.PAID ? 'bg-positive' : 'bg-warning'}`}
            style={{ width: `${Math.min(100, payment.share * 100)}%` }}
          />
        </div>
      </div>

      {/* Prioridade */}
      <div>
        <Badge tone={prio.tone}>{prio.label}</Badge>
      </div>

      {/* Etapa */}
      <div className="relative">
        <select
          aria-label="Etapa da encomenda"
          value={order.status}
          onChange={(event) => onStatus(event.target.value)}
          className="field-input appearance-none py-1.5 pr-8 text-xs"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon
          name="chevronDown"
          size={14}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-500"
        />
      </div>

      {/* Ações */}
      <div className="flex items-center justify-end">
        <IconButton icon="edit" label="Editar" onClick={onEdit} />
        <IconButton icon="trash" label="Excluir" variant="danger" onClick={onDelete} />
      </div>
    </li>
  );
}
