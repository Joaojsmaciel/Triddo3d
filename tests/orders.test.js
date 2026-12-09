import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_PRIORITY,
  ORDER_STATUS,
  PAYMENT_STATUS,
  describeDue,
  isOverdue,
  paidForPreset,
  paymentInfo,
  sortOrders,
  summarizeOrders,
  validateOrder,
} from '../src/core/orders.js';
import { COLLECTIONS, createOrder, migrateState } from '../src/data/schema.js';
import { toCloudDoc } from '../src/data/cloudSync.js';
import { buildBackup } from '../src/data/backup.js';

const TODAY = '2026-12-08';

const order = (patch = {}) =>
  createOrder({
    clientName: 'Maria',
    projectName: 'Chaveiros',
    quantity: 10,
    totalCents: 10000,
    ...patch,
  });

describe('encomendas', () => {
  it('identifica nada pago, metade, parte e tudo', () => {
    assert.equal(paymentInfo(order({ paidCents: 0 })).status, PAYMENT_STATUS.NONE);
    assert.equal(paymentInfo(order({ paidCents: 5000 })).status, PAYMENT_STATUS.HALF);
    assert.equal(paymentInfo(order({ paidCents: 3000 })).status, PAYMENT_STATUS.PARTIAL);
    assert.equal(paymentInfo(order({ paidCents: 10000 })).status, PAYMENT_STATUS.PAID);
    assert.equal(paymentInfo(order({ paidCents: 3000 })).remainingCents, 7000);
  });

  it('atalhos de pagamento preenchem nada, metade ou total', () => {
    assert.equal(paidForPreset(10000, PAYMENT_STATUS.NONE), 0);
    assert.equal(paidForPreset(10000, PAYMENT_STATUS.HALF), 5000);
    assert.equal(paidForPreset(10001, PAYMENT_STATUS.HALF), 5001);
    assert.equal(paidForPreset(10000, PAYMENT_STATUS.PAID), 10000);
  });

  it('descreve o prazo e marca atrasadas só se não entregues', () => {
    assert.equal(describeDue(order({ dueDate: '2026-12-06' }), TODAY).label, 'Atrasada 2 dias');
    assert.equal(describeDue(order({ dueDate: '2026-12-08' }), TODAY).label, 'Entrega hoje');
    assert.equal(describeDue(order({ dueDate: '2026-12-09' }), TODAY).label, 'Entrega amanhã');
    assert.equal(describeDue(order({ dueDate: '2026-12-20' }), TODAY).label, 'Em 12 dias');
    assert.equal(describeDue(order({ dueDate: '' }), TODAY).label, 'Sem prazo');
    assert.equal(isOverdue(order({ dueDate: '2026-12-01' }), TODAY), true);
    assert.equal(isOverdue(order({ dueDate: '2026-12-01', status: ORDER_STATUS.DELIVERED }), TODAY), false);
  });

  it('ordena por aberta, prioridade e prazo', () => {
    const list = [
      order({ id: 'entregue', priority: ORDER_PRIORITY.URGENT, status: ORDER_STATUS.DELIVERED }),
      order({ id: 'normal-cedo', priority: ORDER_PRIORITY.NORMAL, dueDate: '2026-12-09' }),
      order({ id: 'urgente', priority: ORDER_PRIORITY.URGENT, dueDate: '2026-12-30' }),
      order({ id: 'normal-sem-prazo', priority: ORDER_PRIORITY.NORMAL }),
      order({ id: 'normal-tarde', priority: ORDER_PRIORITY.NORMAL, dueDate: '2026-12-15' }),
      order({ id: 'baixa', priority: ORDER_PRIORITY.LOW, dueDate: '2026-12-08' }),
    ];
    assert.deepEqual(
      sortOrders(list).map((item) => item.id),
      ['urgente', 'normal-cedo', 'normal-tarde', 'normal-sem-prazo', 'baixa', 'entregue'],
    );
  });

  it('resume abertas, atrasadas, recebido e a receber', () => {
    const summary = summarizeOrders(
      [
        order({ paidCents: 5000, dueDate: '2026-12-01' }),
        order({ paidCents: 10000, status: ORDER_STATUS.DELIVERED }),
        order({ paidCents: 0, status: ORDER_STATUS.DELIVERED }),
      ],
      TODAY,
    );
    assert.deepEqual(summary, { total: 3, open: 1, overdue: 1, receivedCents: 15000, receivableCents: 15000 });
  });

  it('valida campos obrigatórios e pagamento acima do total', () => {
    const { valid, errors } = validateOrder({ clientName: ' ', projectName: '', quantity: 0 });
    assert.equal(valid, false);
    assert.deepEqual(Object.keys(errors).sort(), ['clientName', 'projectName', 'quantity']);
    assert.ok(validateOrder({ ...order(), paidCents: 20000 }).errors.paid);
    assert.equal(validateOrder(order({ paidCents: 5000 })).valid, true);
  });

  it('normaliza valores inválidos ao criar', () => {
    const item = createOrder({ priority: 'xyz', status: 'xyz', quantity: '0', totalCents: 1000, paidCents: 5000 });
    assert.equal(item.priority, ORDER_PRIORITY.NORMAL);
    assert.equal(item.status, ORDER_STATUS.QUEUED);
    assert.equal(item.quantity, 1);
    assert.equal(item.paidCents, 1000);
    assert.equal(item.dueDate, '');
    assert.match(item.id, /^enc_/);
  });

  it('entra na migração, na sincronização e no backup', () => {
    assert.deepEqual(migrateState({ quotes: [] })[COLLECTIONS.ORDERS], []);
    const doc = toCloudDoc(COLLECTIONS.ORDERS, { id: 'enc_1', clientName: 'Ana', projectName: 'Vaso' });
    assert.equal(doc.id, 'enc_1');
    assert.ok(doc.createdAt && doc.updatedAt);
    const backup = buildBackup({ settings: {}, [COLLECTIONS.ORDERS]: [doc] });
    assert.equal(backup[COLLECTIONS.ORDERS].length, 1);
  });
});
