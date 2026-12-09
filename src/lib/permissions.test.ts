import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canChangeStatus,
  canConvertProforma,
  canCreateInvoice,
  canDeleteInvoice,
  canEditInvoice,
  canExportData,
  canManageUsers,
  canResetDatabase,
  canViewActivityLog,
} from './permissions.ts'
import type { Invoice } from '../db/db'
import type { UserRole } from './roles.ts'

function invoice(status: Invoice['status']): Pick<Invoice, 'status'> {
  return { status }
}

test('canCreateInvoice : ouvert à tous', () => {
  assert.equal(canCreateInvoice(), true)
})

test('canEditInvoice : admin/superadmin partout, secrétaire en brouillon', () => {
  assert.equal(canEditInvoice(invoice('draft'), 'secretary'), true)
  assert.equal(canEditInvoice(invoice('sent'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('paid'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('converted'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('sent'), 'admin'), true)
  assert.equal(canEditInvoice(invoice('paid'), 'superadmin'), true)
  assert.equal(canEditInvoice(invoice('draft'), null), false)
  assert.equal(canEditInvoice(invoice('draft'), undefined), false)
})

test('canDeleteInvoice : administrateurs uniquement', () => {
  assert.equal(canDeleteInvoice('secretary'), false)
  assert.equal(canDeleteInvoice('admin'), true)
  assert.equal(canDeleteInvoice('superadmin'), true)
  assert.equal(canDeleteInvoice(null), false)
})

test('canChangeStatus : brouillon et envoyée pour la secrétaire', () => {
  assert.equal(canChangeStatus(invoice('draft'), 'secretary'), true)
  assert.equal(canChangeStatus(invoice('sent'), 'secretary'), true)
  assert.equal(canChangeStatus(invoice('paid'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('partial'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('cancelled'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('converted'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('paid'), 'admin'), true)
  assert.equal(canChangeStatus(invoice('converted'), 'superadmin'), true)
  assert.equal(canChangeStatus(invoice('draft'), undefined), false)
})

test('canConvertProforma : administrateurs uniquement', () => {
  assert.equal(canConvertProforma('secretary'), false)
  assert.equal(canConvertProforma('admin'), true)
  assert.equal(canConvertProforma('superadmin'), true)
  assert.equal(canConvertProforma(null), false)
})

test('canViewActivityLog : administrateurs uniquement', () => {
  assert.equal(canViewActivityLog('secretary'), false)
  assert.equal(canViewActivityLog('admin'), true)
  assert.equal(canViewActivityLog('superadmin'), true)
  assert.equal(canViewActivityLog(null), false)
})

test('canExportData : administrateurs uniquement', () => {
  assert.equal(canExportData('secretary'), false)
  assert.equal(canExportData('admin'), true)
  assert.equal(canExportData('superadmin'), true)
  assert.equal(canExportData(null), false)
})

test('canManageUsers : superadmin uniquement', () => {
  assert.equal(canManageUsers('secretary'), false)
  assert.equal(canManageUsers('admin'), false)
  assert.equal(canManageUsers('superadmin'), true)
  assert.equal(canManageUsers(null), false)
})

test('canResetDatabase : superadmin uniquement', () => {
  assert.equal(canResetDatabase('secretary'), false)
  assert.equal(canResetDatabase('admin'), false)
  assert.equal(canResetDatabase('superadmin'), true)
  assert.equal(canResetDatabase(undefined), false)
})

test('les rôles non renseignés sont refusés par défaut', () => {
  const roles: (UserRole | null | undefined)[] = [null, undefined]
  for (const role of roles) {
    assert.equal(canDeleteInvoice(role), false)
    assert.equal(canEditInvoice(invoice('draft'), role), false)
    assert.equal(canChangeStatus(invoice('draft'), role), false)
    assert.equal(canViewActivityLog(role), false)
    assert.equal(canExportData(role), false)
    assert.equal(canManageUsers(role), false)
    assert.equal(canResetDatabase(role), false)
  }
})
