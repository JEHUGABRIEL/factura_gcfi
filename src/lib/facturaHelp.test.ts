import assert from 'node:assert/strict'
import { test } from 'node:test'
import { helpGuide, isHelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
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
  assert.equal(helpDestination('recover-invoice', 'admin')?.to, '/security/backups')
  assert.equal(helpDestination('recover-invoice', 'secretary'), null)
  assert.equal(helpDestination('backups', 'superadmin')?.to, '/security/backups')
})

test('aide : reconnaît la récupération et garde le sujet pour une question de suivi', () => {
  for (const question of [
    'comment recuperer une facture supprimée ?',
    'J’ai effacé une proforma par erreur, comment la restaurer ?',
    'Où est la corbeille des factures ?',
    'Je veux récupérer ma facture supprimée avant la synchronisation.',
  ]) {
    assert.equal(recognizeHelpTopic(question, '/'), 'recover-invoice')
  }
  assert.equal(recognizeHelpTopic('Et si je n’ai pas de sauvegarde ?', '/', 'recover-invoice'), 'recover-without-backup')
  assert.equal(recognizeHelpTopic('Même si je l’ai déjà synchronisée ?', '/', 'recover-invoice'), 'recover-invoice')
  assert.equal(recognizeHelpTopic('Comment régler les rappels ?', '/', 'recover-invoice'), 'reminders')
  assert.match(helpGuide['recover-invoice'].steps.join(' '), /sauvegarde JSON antérieure/)
  assert.match(helpGuide['recover-without-backup'].steps.join(' '), /administrateur/)
})

test('aide : traite les questions courantes sur la recherche et le workflow', () => {
  const examples = [
    ['Ma facture a disparu après la synchronisation', 'find-invoice'],
    ['Comment retrouver ma facture ?', 'find-invoice'],
    ['Comment récupérer le PDF de ma facture ?', 'invoice-pdf'],
    ['Je cherche comment envoyer une facture', 'send-invoice'],
    ['Comment convertir ma pro forma en facture définitive ?', 'convert-proforma'],
    ['Pourquoi je ne peux pas modifier une facture en cours d’approbation ?', 'invoice-in-review'],
    ['Comment approuver une facture en attente d’approbation ?', 'approve-invoice'],
    ['Puis-je soumettre à nouveau ma facture rejetée ?', 'resume-rejected-invoice'],
    ['Comment imprimer sans approbation ?', 'finish-invoice'],
    ['Pourquoi ma facture reste en brouillon ?', 'finish-invoice'],
    ['Comment importer une sauvegarde ?', 'backups'],
  ] as const
  for (const [question, topic] of examples) assert.equal(recognizeHelpTopic(question, '/'), topic, question)
  assert.equal(recognizeHelpTopic('Comment récupérer un client supprimé ?', '/invoices'), null)
})
