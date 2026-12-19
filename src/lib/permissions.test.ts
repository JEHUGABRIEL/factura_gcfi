import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canChangeStatus,
  canDecideApproval,
  canConvertProforma,
  canCreateInvoice,
  canDeleteInvoice,
  canEditInvoice,
  canExportData,
  canManageUsers,
  canResetDatabase,
  canSendInvoice,
  canSubmitForApproval,
  canViewActivityLog,
  canViewApprovals,
  canDownloadSignedPdf,
} from './permissions.ts'
import type { Invoice } from '../db/db'
import type { UserRole } from './roles.ts'

function invoice(status: Invoice['status']): Pick<Invoice, 'status'> {
  return { status }
}

test('canCreateInvoice : ouvert à tous', () => {
  assert.equal(canCreateInvoice(), true)
})

test('canEditInvoice : contenu verrouillé pendant l’approbation, quel que soit le rôle', () => {
  assert.equal(canEditInvoice(invoice('draft'), 'secretary'), true)
  assert.equal(canEditInvoice(invoice('sent'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('paid'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('converted'), 'secretary'), false)
  assert.equal(canEditInvoice(invoice('sent'), 'admin'), false)
  assert.equal(canEditInvoice(invoice('paid'), 'superadmin'), false)
  for (const role of ['secretary', 'admin', 'superadmin'] as const) {
    assert.equal(canEditInvoice(invoice('pending_approval'), role), false)
  }
  assert.equal(canEditInvoice(invoice('rejected'), 'admin'), true)
  assert.equal(canEditInvoice(invoice('draft'), null), false)
  assert.equal(canEditInvoice(invoice('draft'), undefined), false)
})

test('canDeleteInvoice : administrateurs uniquement', () => {
  assert.equal(canDeleteInvoice('secretary'), false)
  assert.equal(canDeleteInvoice('admin'), true)
  assert.equal(canDeleteInvoice('superadmin'), true)
  assert.equal(canDeleteInvoice(null), false)
})

test('canChangeStatus : brouillon uniquement pour la secrétaire', () => {
  assert.equal(canChangeStatus(invoice('draft'), 'secretary'), true)
  assert.equal(canChangeStatus(invoice('sent'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('paid'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('partial'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('cancelled'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('converted'), 'secretary'), false)
  assert.equal(canChangeStatus(invoice('sent'), 'admin'), false)
  assert.equal(canChangeStatus(invoice('paid'), 'admin'), false)
  assert.equal(canChangeStatus(invoice('converted'), 'superadmin'), false)
  assert.equal(canChangeStatus(invoice('draft'), undefined), false)
})

test('canSubmitForApproval : document prêt à imprimer uniquement, jamais sans rôle', () => {
  assert.equal(canSubmitForApproval(invoice('ready'), 'secretary'), true)
  assert.equal(canSubmitForApproval(invoice('ready'), 'admin'), true)
  assert.equal(canSubmitForApproval(invoice('ready'), 'superadmin'), true)
  assert.equal(canSubmitForApproval(invoice('draft'), 'secretary'), false)
  assert.equal(canSubmitForApproval(invoice('pending_approval'), 'secretary'), false)
  assert.equal(canSubmitForApproval(invoice('approved'), 'admin'), false)
  assert.equal(canSubmitForApproval(invoice('sent'), 'admin'), false)
  assert.equal(canSubmitForApproval(invoice('ready'), null), false)
  assert.equal(canSubmitForApproval(invoice('ready'), undefined), false)
})

test('canViewApprovals : administrateurs uniquement', () => {
  assert.equal(canViewApprovals('secretary'), false)
  assert.equal(canViewApprovals('admin'), true)
  assert.equal(canViewApprovals('superadmin'), true)
  assert.equal(canViewApprovals(null), false)
})

test('canDecideApproval : décision d’administrateur sur une facture en attente', () => {
  assert.equal(canDecideApproval(invoice('pending_approval'), 'admin'), true)
  assert.equal(canDecideApproval(invoice('pending_approval'), 'superadmin'), true)
  assert.equal(canDecideApproval(invoice('pending_approval'), 'secretary'), false)
  assert.equal(canDecideApproval(invoice('pending_approval'), null), false)
  assert.equal(canDecideApproval(invoice('draft'), 'admin'), false)
  assert.equal(canDecideApproval(invoice('approved'), 'admin'), false)
  assert.equal(canDecideApproval(invoice('rejected'), 'admin'), false)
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

test('canDownloadSignedPdf : administrateurs actifs', () => {
  assert.equal(canDownloadSignedPdf('secretary'), false)
  assert.equal(canDownloadSignedPdf('admin'), true)
  assert.equal(canDownloadSignedPdf('superadmin'), true)
  assert.equal(canDownloadSignedPdf(null), false)
  assert.equal(canDownloadSignedPdf(undefined), false)
})

test('canSendInvoice : facture approuvée ou déjà envoyée, administrateur actif', () => {
  assert.equal(canSendInvoice(invoice('approved'), 'secretary'), false)
  for (const role of ['admin', 'superadmin'] as const) {
    assert.equal(canSendInvoice(invoice('approved'), role), true)
    assert.equal(canSendInvoice(invoice('sent'), role), true)
    assert.equal(canSendInvoice(invoice('draft'), role), false)
    assert.equal(canSendInvoice(invoice('pending_approval'), role), false)
    assert.equal(canSendInvoice(invoice('paid'), role), false)
  }
  assert.equal(canSendInvoice(invoice('approved'), null), false)
  assert.equal(canSendInvoice(invoice('approved'), undefined), false)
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
    assert.equal(canSubmitForApproval(invoice('draft'), role), false)
    assert.equal(canDecideApproval(invoice('pending_approval'), role), false)
    assert.equal(canSendInvoice(invoice('approved'), role), false)
    assert.equal(canViewActivityLog(role), false)
    assert.equal(canExportData(role), false)
    assert.equal(canDownloadSignedPdf(role), false)
    assert.equal(canManageUsers(role), false)
    assert.equal(canResetDatabase(role), false)
  }
})
