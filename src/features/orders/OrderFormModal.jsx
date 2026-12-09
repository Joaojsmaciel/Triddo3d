import React, { useEffect, useState } from 'react';
import {
  Button,
  Field,
  MoneyInput,
  Modal,
  NumberInput,
  Select,
  TextInput,
  Textarea,
  ToggleGroup,
} from '../../components/ui/primitives';
import {
  ORDER_PRIORITY,
  ORDER_STATUS,
  PAYMENT_STATUS,
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  paidForPreset,
  paymentInfo,
  validateOrder,
} from '../../core/orders';
import { formatCents, toCents } from '../../core/money';
import { centsToInput, inputToNumber } from '../../lib/form';

const PAYMENT_PRESETS = [
  { value: PAYMENT_STATUS.NONE, label: 'Nada' },
  { value: PAYMENT_STATUS.HALF, label: 'Metade' },
  { value: PAYMENT_STATUS.PAID, label: 'Tudo' },
];

function toFormState(order) {
  return {
    clientName: order?.clientName || '',
    projectName: order?.projectName || '',
    quantity: String(order?.quantity || 1),
    dueDate: order?.dueDate || '',
    total: centsToInput(order?.totalCents),
    paid: centsToInput(order?.paidCents),
    priority: order?.priority || ORDER_PRIORITY.NORMAL,
    status: order?.status || ORDER_STATUS.QUEUED,
    notes: order?.notes || '',
  };
}

function toOrder(form, id) {
  return {
    id,
    clientName: form.clientName.trim(),
    projectName: form.projectName.trim(),
    quantity: Math.trunc(inputToNumber(form.quantity, 0)),
    dueDate: form.dueDate,
    totalCents: toCents(form.total),
    paidCents: toCents(form.paid),
    priority: form.priority,
    status: form.status,
    notes: form.notes.trim(),
  };
}

export default function OrderFormModal({ open, order, onClose, onSave }) {
  const [form, setForm] = useState(() => toFormState(order));
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (open) {
      setForm(toFormState(order));
      setErrors({});
    }
  }, [open, order]);

  const set = (field) => (value) => setForm((current) => ({ ...current, [field]: value }));

  const totalCents = toCents(form.total);
  const payment = paymentInfo({ totalCents, paidCents: toCents(form.paid) });
  // O botão "Metade" só fica marcado quando o valor bate exatamente.
  const activePreset = PAYMENT_PRESETS.some((preset) => preset.value === payment.status) ? payment.status : '';

  const applyPreset = (preset) =>
    setForm((current) => ({ ...current, paid: centsToInput(paidForPreset(toCents(current.total), preset)) }));

  const handleSubmit = (event) => {
    event.preventDefault();
    const draft = toOrder(form, order?.id);
    const { valid, errors: validationErrors } = validateOrder(draft);
    if (!valid) {
      setErrors(validationErrors);
      return;
    }
    onSave(draft);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={order ? 'Editar encomenda' : 'Nova encomenda'}
      subtitle="Quem pediu, o que é, quando entrega e quanto já foi pago."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" icon="save" onClick={handleSubmit}>
            Salvar encomenda
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Nome do cliente"
            placeholder="Ex.: Maria Souza"
            value={form.clientName}
            onChange={(event) => set('clientName')(event.target.value)}
            error={errors.clientName}
            autoFocus
          />
          <TextInput
            label="Projeto"
            placeholder="Ex.: Chaveiros personalizados"
            value={form.projectName}
            onChange={(event) => set('projectName')(event.target.value)}
            error={errors.projectName}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Data de entrega"
            type="date"
            hint="Deixe em branco se não houver prazo."
            value={form.dueDate}
            onChange={(event) => set('dueDate')(event.target.value)}
            error={errors.dueDate}
          />
          <NumberInput
            label="Quantidade"
            suffix="un."
            inputMode="numeric"
            value={form.quantity}
            onChange={set('quantity')}
            error={errors.quantity}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput label="Valor total" value={form.total} onChange={set('total')} error={errors.total} />
          <MoneyInput
            label="Valor já pago"
            value={form.paid}
            onChange={set('paid')}
            error={errors.paid}
            hint={
              totalCents > 0 && !errors.paid
                ? `${payment.label} · falta ${formatCents(payment.remainingCents)}`
                : undefined
            }
          />
        </div>

        <ToggleGroup
          label="Pagamento"
          hint="Atalho: preenche o valor pago com nada, metade ou o total."
          value={activePreset}
          onChange={applyPreset}
          options={PAYMENT_PRESETS}
        />

        <Field label="Prioridade">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-ink-700 bg-ink-850 p-1 sm:grid-cols-4">
            {PRIORITY_OPTIONS.map((option) => {
              const active = option.value === form.priority;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => set('priority')(option.value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-all ${
                    active ? PRIORITY_ACTIVE[option.value] : 'text-gray-400 hover:bg-ink-800 hover:text-gray-200'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </Field>

        <Select
          label="Etapa"
          value={form.status}
          onChange={(event) => set('status')(event.target.value)}
          options={STATUS_OPTIONS}
        />

        <Textarea
          label="Observações"
          rows={2}
          placeholder="Cor, acabamento, endereço de entrega..."
          value={form.notes}
          onChange={(event) => set('notes')(event.target.value)}
        />
      </form>
    </Modal>
  );
}

const PRIORITY_ACTIVE = {
  [ORDER_PRIORITY.URGENT]: 'bg-negative/20 text-negative ring-1 ring-inset ring-negative/40',
  [ORDER_PRIORITY.HIGH]: 'bg-warning/20 text-warning ring-1 ring-inset ring-warning/40',
  [ORDER_PRIORITY.NORMAL]: 'bg-brand-blue/20 text-brand-blue-400 ring-1 ring-inset ring-brand-blue/40',
  [ORDER_PRIORITY.LOW]: 'bg-ink-700 text-gray-200 ring-1 ring-inset ring-ink-600',
};
