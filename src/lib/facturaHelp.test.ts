import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  helpGuide,
  helpTopicIds,
  isHelpDataQuery,
  isHelpTopic,
  sanitizeHelpQuestion,
} from '../../supabase/functions/_shared/factura-help.ts'
import type { HelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import {
  helpDestination,
  recognizeDataQuery,
  recognizeHelpTopic,
} from './facturaHelp.ts'

test('aide : 50 questions réelles trouvent le bon sujet ou outil', () => {
  const cases: [question: string, expected: HelpTopic | null][] = [
    ['Comment créer une facture ?', 'create-invoice'],
    ['Créer une facture pour Alice, 72 00 00 00, alice@example.test', 'create-invoice'],
    ['Comment enregistrer la proforma de 85 000 FCFA ?', 'create-invoice'],
    ['Comment faire une facture ?', 'create-invoice'],
    ['Comment modifier un brouillon ?', 'edit-invoice'],
    ['Puis-je modifier une facture envoyée ?', 'edit-invoice'],
    ['Comment corriger une facture rejetée ?', 'edit-invoice'],
    ['Comment dupliquer une facture ?', 'duplicate-invoice'],
    ['Comment faire approuver ma facture ?', 'submit-invoice'],
    ['Soumettre un brouillon à l’approbation', 'submit-invoice'],
    ['Comment soumettre une facture à l’approbation ?', 'submit-invoice'],
    ['Comment approuver une facture ?', 'approve-invoice'],
    ['Comment rejeter une demande ?', 'approve-invoice'],
    ['Qui peut approuver une facture ?', 'approve-invoice'],
    ['Comment changer le statut d’une facture ?', 'change-invoice-status'],
    ['Comment marquer une facture payée ?', 'change-invoice-status'],
    ['Comment annuler une facture envoyée ?', 'change-invoice-status'],
    ['Comment convertir une proforma ?', 'convert-proforma'],
    ['Comment supprimer une facture ?', 'delete-invoice'],
    ['supprimer une facture ???', 'delete-invoice'],
    ['Puis-je effacer un brouillon ?', 'delete-invoice'],
    ['Qui peut supprimer une facture ?', 'delete-invoice'],
    ['Comment récupérer une facture supprimée ?', 'restore-invoice'],
    ['Comment restaurer une facture supprimée ?', 'restore-invoice'],
    ['Comment restaurer une facture supprimée depuis une sauvegarde ?', 'restore-invoice'],
    ['Comment imprimer sans approbation ?', 'print-invoice'],
    ['Comment imprimer une facture ?', 'print-invoice'],
    ['Télécharger le PDF signé', 'invoice-pdf'],
    ['Comment télécharger un PDF sans approbation ?', 'invoice-pdf'],
    ['Comment obtenir un PDF signé ?', 'invoice-pdf'],
    ['Envoyer la facture approuvée par WhatsApp', 'send-invoice'],
    ['Comment envoyer une facture par email ?', 'send-invoice'],
    ['Comment renvoyer une facture ?', 'send-invoice'],
    ['Configurer un rappel avant échéance', 'reminders'],
    ['Comment configurer un rappel ?', 'reminders'],
    ['Comment activer les notifications de rappel ?', 'push-notifications'],
    ['Comment activer les notifications ?', 'push-notifications'],
    ['Comment recevoir un rappel sur mon téléphone ?', 'push-notifications'],
    ['Comment synchroniser mes modifications ?', 'sync'],
    ['Comment fonctionne le hors-ligne ?', 'sync'],
    ['Ajouter un produit', 'products'],
    ['Comment modifier un produit ?', 'products'],
    ['Comment supprimer un produit ?', 'delete-product'],
    ['Nouveau client', 'clients'],
    ['Comment créer un client ?', 'clients'],
    ['Comment modifier un client ?', 'clients'],
    ['Comment supprimer un client ?', 'delete-client'],
    ['Comment gérer les doublons de clients ?', 'client-duplicates'],
    ['Comment fusionner deux clients ?', 'client-duplicates'],
    ['Comment numéroter les factures ?', 'invoice-numbering'],
    ['Comment fonctionne la référence ?', 'invoice-numbering'],
    ['Comment calculer la TVA ?', 'totals'],
    ['Comment appliquer une remise ?', 'totals'],
    ['Comment sauvegarder mes données ?', 'backup-restore'],
    ['Comment restaurer une sauvegarde JSON ?', 'backup-restore'],
    ['Comment purger les éléments supprimés ?', 'backup-restore'],
    ['Comment réinitialiser la base de démonstration ?', 'backup-restore'],
    ['Quels sont les rôles dans Factura ?', 'roles'],
    ['Que peut faire une secrétaire ?', 'roles'],
    ['Qui a le droit de voir le journal ?', 'roles'],
    ['Comment ajouter un utilisateur ?', 'user-accounts'],
    ['Comment désactiver un compte ?', 'user-accounts'],
    ['Comment changer le rôle d’un utilisateur ?', 'user-accounts'],
    ['Mot de passe oublié', 'password'],
    ['Comment changer mon mot de passe ?', 'password'],
    ['Mon compte est bloqué', 'password'],
    ['Comment réinitialiser un compte ?', 'password'],
    ['Activer le MFA', 'mfa'],
    ['Comment fonctionne la double authentification ?', 'mfa'],
    ['Comment la modifier ?', 'edit-invoice'],
    ['Quel temps fera-t-il demain ?', null],
    ['Comment changer la couleur de l’application ?', null],
    ['', null],
  ]

  let count = 0
  for (const [question, expected] of cases) {
    const pathname = question === 'Comment la modifier ?' ? '/invoices/id-prive' : '/'
    assert.equal(recognizeHelpTopic(question, pathname), expected, question)
    count += 1
  }
  assert.ok(count >= 50)
})

test('aide : données structurées reconnues avant le guide', () => {
  assert.deepEqual(recognizeDataQuery('Combien y a-t-il de factures impayées ?'), { kind: 'unpaid' })
  assert.deepEqual(recognizeDataQuery('Quelles factures sont en retard ?'), { kind: 'unpaid' })
  assert.deepEqual(recognizeDataQuery('Quel est le chiffre d’affaires du mois ?'), { kind: 'summary' })
  assert.deepEqual(recognizeDataQuery('Combien de clients avons-nous ?'), { kind: 'summary' })
  assert.deepEqual(recognizeDataQuery('Où en est la facture N°12 ?'), { kind: 'invoice', query: 'N°12' })
  assert.deepEqual(recognizeDataQuery('Quel est le statut de la facture 12 ?'), { kind: 'invoice', query: '12' })
  assert.deepEqual(recognizeDataQuery('La facture N°12/1512/26-GCFI est-elle payée ?'), {
    kind: 'invoice',
    query: 'N°12/1512/26-GCFI',
  })
  assert.deepEqual(recognizeDataQuery('Où en est la facture N°0001/D-GCFI/26 ?'), {
    kind: 'invoice',
    query: 'N°0001/D-GCFI/26',
  })
  assert.deepEqual(recognizeDataQuery('Montant de la facture 12 ?'), { kind: 'invoice', query: '12' })
  assert.deepEqual(recognizeDataQuery('Quelles factures sont en attente d’approbation ?'), { kind: 'pending-approvals' })
  assert.deepEqual(recognizeDataQuery('Combien de factures à approuver ?'), { kind: 'pending-approvals' })

  // Les questions de procédure ne deviennent pas des requêtes de données.
  assert.equal(recognizeDataQuery('Comment approuver une facture ?'), null)
  assert.equal(recognizeDataQuery('Comment créer la facture N°12 ?'), null)
  assert.equal(recognizeDataQuery('Comment imprimer sans approbation ?'), null)
  assert.equal(recognizeDataQuery('Quel temps fera-t-il demain ?'), null)
})

test('aide : validation stricte des requêtes de données', () => {
  assert.equal(isHelpDataQuery({ kind: 'summary' }), true)
  assert.equal(isHelpDataQuery({ kind: 'unpaid' }), true)
  assert.equal(isHelpDataQuery({ kind: 'pending-approvals' }), true)
  assert.equal(isHelpDataQuery({ kind: 'invoice', query: 'N°12/1512/26-GCFI' }), true)
  for (const invalid of [
    null,
    [],
    { kind: 'summary', extra: true },
    { kind: 'delete' },
    { kind: 'invoice' },
    { kind: 'invoice', query: '' },
    { kind: 'invoice', query: "N°12' OR 1=1" },
    { kind: 'invoice', query: 'x'.repeat(61) },
    { kind: 'invoice', query: 'N°12', extra: true },
    { kind: 'constructor' },
  ]) {
    assert.equal(isHelpDataQuery(invalid), false, JSON.stringify(invalid))
  }
})

test('aide : la question envoyée à Gemini est nettoyée des données personnelles', () => {
  const cleaned = sanitizeHelpQuestion(
    'Créer une facture pour Alice, 72 00 00 00, alice@example.test, 85 000 FCFA, N°12/1512/26-GCFI',
  )
  assert.doesNotMatch(cleaned, /Alice|72|alice@|85|N°12|000 FCFA/i)
  assert.match(cleaned, /\[nom\]/)
  assert.match(cleaned, /\[email\]/)
  assert.match(cleaned, /\[numéro\]/)
  assert.match(cleaned, /\[nombre\]/)
  assert.match(cleaned, /Créer une facture/)
  assert.ok(cleaned.length <= 300)

  assert.equal(sanitizeHelpQuestion('Comment approuver une facture ?'), 'Comment approuver une facture ?')
  assert.equal(sanitizeHelpQuestion('   '), '')
  assert.equal(sanitizeHelpQuestion('a'.repeat(400)).length, 300)
  // Un nom d'application ou un mot courant après un déclencheur reste lisible.
  assert.match(sanitizeHelpQuestion('Comment créer une facture pour Factura ?'), /Factura/)
  // Les caractères de contrôle et sauts de ligne sont neutralisés.
  assert.equal(sanitizeHelpQuestion('Bonjour\n\tfacture\u0000'), 'Bonjour facture')
})

test('aide : validation des sujets et contenu du guide', () => {
  assert.equal(isHelpTopic('constructor'), false)
  assert.equal(isHelpTopic(['password']), false)
  assert.equal(isHelpTopic('delete-invoice'), true)
  assert.ok(helpTopicIds.length >= 20)
  for (const topic of helpTopicIds) {
    assert.ok(helpGuide[topic].title.length > 0, topic)
    assert.ok(helpGuide[topic].steps.length >= 2, topic)
    for (const step of helpGuide[topic].steps) assert.ok(step.length > 0, topic)
  }
})

test('aide : les liens de navigation respectent les rôles', () => {
  assert.equal(helpDestination('password', 'secretary'), null)
  assert.equal(helpDestination('mfa', 'secretary'), null)
  assert.equal(helpDestination('approve-invoice', 'secretary')?.to, '/invoices')
  assert.equal(helpDestination('approve-invoice', 'admin')?.to, '/approvals')
  assert.equal(helpDestination('password', 'admin')?.to, '/users')
  assert.equal(helpDestination('password', 'superadmin')?.to, '/users')
  assert.equal(helpDestination('user-accounts', 'admin')?.to, '/users')
  assert.equal(helpDestination('user-accounts', 'secretary'), null)
  assert.equal(helpDestination('restore-invoice', 'secretary'), null)
  assert.equal(helpDestination('restore-invoice', 'admin')?.to, '/security/backups')
  assert.equal(helpDestination('backup-restore', 'secretary'), null)
  assert.equal(helpDestination('backup-restore', 'admin')?.to, '/security/backups')
  assert.equal(helpDestination('client-duplicates', 'secretary')?.to, '/clients')
  assert.equal(helpDestination('client-duplicates', 'admin')?.to, '/clients/merge')
  assert.equal(helpDestination('roles', 'admin'), null)
  assert.equal(helpDestination('delete-invoice', 'secretary')?.to, '/invoices')
})
