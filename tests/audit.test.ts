import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104, exactBill, missingSource, underbill } from '../fixtures/invoices.ts'

test('DP-104 supplies separate invoice, service, authorization and tariff evidence', () => {
  const { invoice, serviceRecord, liftgateAuthorization, tariff } = dp104.evidence
  assert.deepEqual(invoice, {
    id: 'DP-104',
    freightLine: { reference: 'DP-104/1', billedCents: 48_000 },
  })
  assert.deepEqual(serviceRecord, { reference: 'SERVICE-104', service: 'expedited' })
  assert.deepEqual(liftgateAuthorization, { reference: 'LIFT-104', quantity: 1 })
  assert.equal(tariff?.expedited.baseCents, 40_000)
  assert.equal(tariff?.expedited.liftgateCents, 3_000)
})

test('invoice variants preserve the shipment note and represent missing evidence explicitly', () => {
  assert.equal(exactBill.evidence.invoice.freightLine.billedCents, 43_000)
  assert.equal(underbill.evidence.invoice.freightLine.billedCents, 41_000)
  assert.equal(missingSource.note, dp104.note)
  assert.equal(missingSource.evidence.serviceRecord, null)
})
