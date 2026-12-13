import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isHelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import { helpDestination, recognizeHelpTopic } from './facturaHelp.ts'

test('aide : déduit uniquement un sujet générique de la question', () => {
  for (const question of [
    'Comment créer une facture ?',
    'Créer une facture pour Alice, 72 00 00 00, alice@example.test',
    'Comment enregistrer la proforma de 85 000 FCFA ?',
  ]) {
    assert.equal(recognizeHelpTopic(question, '/clients/id-prive'), 'create-invoice')
  }
  assert.equal(recognizeHelpTopic('Comment la modifier ?', '/invoices/id-prive'), 'edit-invoice')
  assert.equal(recognizeHelpTopic('Comment faire approuver ma facture ?', '/'), 'submit-invoice')
  assert.equal(recognizeHelpTopic('Soumettre un brouillon à l’approbation', '/'), 'submit-invoice')
  assert.equal(recognizeHelpTopic('Comment approuver une facture ?', '/'), 'approve-invoice')
  assert.equal(recognizeHelpTopic('Télécharger le PDF signé', '/'), 'invoice-pdf')
  assert.equal(recognizeHelpTopic('Envoyer la facture approuvée par WhatsApp', '/'), 'send-invoice')
  assert.equal(recognizeHelpTopic('Configurer un rappel avant échéance', '/'), 'reminders')
  assert.equal(recognizeHelpTopic('Comment synchroniser mes modifications ?', '/'), 'sync')
  assert.equal(recognizeHelpTopic('Ajouter un produit', '/'), 'products')
  assert.equal(recognizeHelpTopic('Nouveau client', '/'), 'clients')
  assert.equal(recognizeHelpTopic('Mot de passe oublié', '/'), 'password')
  assert.equal(recognizeHelpTopic('Activer le MFA', '/'), 'mfa')
  assert.equal(recognizeHelpTopic('Quel temps fera-t-il demain ?', '/'), null)
  assert.equal(recognizeHelpTopic('', '/invoices'), null)
  assert.equal(isHelpTopic('constructor'), false)
  assert.equal(isHelpTopic(['password']), false)
})

test('aide : les liens de navigation respectent les rôles', () => {
  assert.equal(helpDestination('password', 'secretary'), null)
  assert.equal(helpDestination('mfa', 'secretary'), null)
  assert.equal(helpDestination('approve-invoice', 'secretary')?.to, '/invoices')
  assert.equal(helpDestination('approve-invoice', 'admin')?.to, '/approvals')
  assert.equal(helpDestination('password', 'admin')?.to, '/users')
  assert.equal(helpDestination('password', 'superadmin')?.to, '/users')
})
