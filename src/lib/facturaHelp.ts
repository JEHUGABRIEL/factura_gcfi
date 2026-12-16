import type { HelpDataQuery, HelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import type { UserRole } from './roles.ts'
import {
  canAccessUsers,
  canExportData,
  canMergeClients,
  canViewApprovals,
  canViewActivityLog,
} from './permissions.ts'

function normalizedQuestion(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Reconnaît un sujet du guide local, sans appel réseau. La question reste sur
 * l'appareil : seul l'identifiant du sujet est envoyé au serveur.
 */
export function recognizeHelpTopic(input: string, pathname: string): HelpTopic | null {
  const question = normalizedQuestion(input)
  if (!question) return null

  if (/\b(mfa|totp|2fa|double authentification|authentification a deux facteurs|application d authentification|second facteur|qr code|code a (6|six) chiffres)\b/.test(question)) return 'mfa'
  if (/\b(mots? de passe|mdp|mot de passe temporaire|mot de passe oublie|identifiants?|connexion impossible|compte (?:est )?bloque|reinitialiser (mon |le |un )?compte)\b/.test(question)) return 'password'
  if (/\b(ajouter|creer|supprimer|desactiver|reactiver|modifier|changer|gerer)\b.*\b(comptes?|utilisateurs?|roles?)\b/.test(question)) return 'user-accounts'

  const invoiceWord = /\b(factures?|proformas?|documents?|brouillons?)\b/.test(question)
  if (/\bclients?\b/.test(question) && /\b(supprim\w*|effac\w*|retir\w*|enlever)\b/.test(question) && !invoiceWord) return 'delete-client'
  if (/\b(produits?|articles?)\b/.test(question) && /\b(supprim\w*|effac\w*|retir\w*|enlever)\b/.test(question)) return 'delete-product'
  if (invoiceWord && /\b(recuper\w*|restaur\w*|retrouv\w*|reactive\w*|revenir)\b/.test(question) && /\b(supprim\w*|effac\w*|retir\w*|perdu\w*|disparu\w*)\b/.test(question)) return 'restore-invoice'
  if (invoiceWord && /\b(supprim\w*|effac\w*|retir\w*|enlever)\b/.test(question)) return 'delete-invoice'
  if (/\b(convertir|converti\w*|transformer|transformation)\b/.test(question) && /\b(proformas?|factures?)\b/.test(question)) return 'convert-proforma'
  if (/\b(dupliqu\w*|copie\w*)\b/.test(question) && invoiceWord) return 'duplicate-invoice'
  if (/\b(statut|statuts)\b/.test(question) || (/\b(payee?|payees|partielle?|annulee?|annuler|annulation)\b/.test(question) && /\b(marquer|mettre|passer|changer|modifier|facture|comment)\b/.test(question))) return 'change-invoice-status'

  if (/\b(sauvegarde\w*|restaur\w*|importer|import\w*|export\w*|purger|purge|base de demonstration|reinitialiser la base|reinitialisation)\b/.test(question)) return 'backup-restore'
  if (/\b(notifications?|web ?push|push|vapid)\b/.test(question) || (/\b(rappels?)\b/.test(question) && /\b(recevoir|activer|desactiver|telephone|navigateur|abonner)\b/.test(question))) return 'push-notifications'
  if (/\b(rappels?|echeances?|retard|relance\w*)\b/.test(question)) return 'reminders'
  if (/\b(synchro\w*|hors ligne|connexion internet|reseau)\b/.test(question)) return 'sync'

  if (/\b(soumett\w*|soumission|faire approuver|faire valider|demander (une |l )?(approbation|validation)|pour (approbation|validation)|envoyer pour approbation|mettre en attente d approbation)\b/.test(question)) return 'submit-invoice'
  if (/\b(approuver|approuvons|approuvez|approuve|rejeter|rejetons|rejetez|refuser|refusons|refusez|valider|validons|validez|circuit d approbation|demandes? d approbation)\b/.test(question)) return 'approve-invoice'
  if (/\b(whats ?app|envoyer|envoyez|envoyons|envoi|renvoyer|renvoyez|renvoi|expedier|expediez|transmettre|transmettez)\b/.test(question)) return 'send-invoice'

  if (/\b(imprim\w*|impression)\b/.test(question)) return 'print-invoice'
  if (/\b(pdf|telecharg\w*|apercu|signature|cachet|filigrane)\b/.test(question)) return 'invoice-pdf'

  if (/\b(doublons?|fusion\w*|fusionner|meme client|clients? en double|deux fiches|fiches clients)\b/.test(question)) return 'client-duplicates'
  if (/\b(numerot\w*|numero|numeros|compteur)\b/.test(question) && /\b(factures?|proformas?|documents?|gcfi)\b/.test(question)) return 'invoice-numbering'
  if (/\breferences?\b/.test(question)) return 'invoice-numbering'
  if (/\b(tva|taxe|remise|sous total|total general|totaux|calcul\w*)\b/.test(question)) return 'totals'

  const creating = /\b(creer|cree|creation|nouve\w+|ajout\w*|enregistr\w*|etablir|saisir|faire (une?|la|le))\b/.test(question)
  const editing = /\b(modifi\w*|corrig\w*|editer|rectifier)\b/.test(question)
  if (/\b(produits?|articles?)\b/.test(question) && (creating || editing)) return 'products'
  if (/\b(clients?)\b/.test(question) && !/\b(factures?|pro ?formas?)\b/.test(question) && (creating || editing)) return 'clients'
  if (/\b(factures?|pro ?formas?|brouillons?)\b/.test(question) || pathname.startsWith('/invoices')) {
    if (editing) return 'edit-invoice'
    if (creating) return 'create-invoice'
  }
  if ((creating || editing) && pathname === '/clients') return 'clients'
  if ((creating || editing) && pathname === '/products') return 'products'
  if (/\b(roles?|permissions?|droits?|qui peut|qui a le droit|que peut faire|habilitations?)\b/.test(question)) return 'roles'
  return null
}

function extractedInvoiceQuery(input: string): string | null {
  const reference = /N\s*°\s*\d+\s*\/\s*D-GCFI\s*\/\s*\d{2}/i.exec(input)
  if (reference) return reference[0].replace(/\s+/g, '').toUpperCase()

  const number = /N\s*°\s*(\d+)(?:\s*\/\s*(\d{4})\s*\/\s*(\d{2}))?/i.exec(input)
  if (number) {
    const base = `N°${number[1]}`
    return number[2] && number[3] ? `${base}/${number[2]}/${number[3]}-GCFI` : base
  }

  const plain = /\b(?:facture|proforma|document)\s*(?:num[eé]ro\s*)?(?:n\s*°\s*)?(\d+)(?:\s*\/\s*(\d{4})\s*\/\s*(\d{2}))?/i.exec(input)
  if (plain) {
    return plain[2] && plain[3] ? `N°${plain[1]}/${plain[2]}/${plain[3]}-GCFI` : plain[1]
  }
  return null
}

/**
 * Reconnaît une question sur les données réelles (impayés, chiffre d'affaires,
 * statut d'une facture, approbations en attente). Le texte n'est pas envoyé :
 * seule la requête structurée part vers l'Edge Function, qui vérifie le rôle.
 */
export function recognizeDataQuery(input: string): HelpDataQuery | null {
  const question = normalizedQuestion(input)
  if (!question) return null

  if (
    /\b(demandes? d approbation|factures? a approuver|en attente d approbation|file d approbation|a valider|combien.*approuver|quelles? factures?.*approuver|liste.*approbation)\b/.test(question) &&
    !/\bcomment (approuver|soumettre|faire)\b/.test(question)
  ) {
    return { kind: 'pending-approvals' }
  }

  const query = extractedInvoiceQuery(input)
  if (
    query &&
    /\b(statut|etat|ou en est|ou en sont|suivi|avancement|infos?|details?|retrouv\w*|voir|consulter|montant|echeance|payee?|envoyee?|approuvee?|rejetee?)\b/.test(question)
  ) {
    return { kind: 'invoice', query }
  }

  if (/\b(impay\w*|non payee?s?|non regle\w*|reste a payer|reste du|sommes? dues?|creances?|factures? .*en retard|retards? de paiement|qui me doit|doit encore)\b/.test(question)) {
    return { kind: 'unpaid' }
  }

  if (/\b(combien de (factures?|clients?|produits?|proformas?|documents?)|nombre de (factures?|clients?|produits?)|chiffre d affaires?|ca (du|de) mois|mon chiffre|total des factures|montant total|bilan|synthese|resume|statistiques?|tableau de bord|activite du mois|combien (j ai|avons nous) facture)\b/.test(question)) {
    return { kind: 'summary' }
  }

  return null
}

export function helpDestination(topic: HelpTopic, role: UserRole | null) {
  switch (topic) {
    case 'create-invoice':
    case 'duplicate-invoice':
    case 'invoice-numbering':
    case 'totals':
      return { to: '/invoices/new', label: 'Nouvelle facture' }
    case 'approve-invoice':
      return canViewApprovals(role)
        ? { to: '/approvals', label: 'Demandes d’approbation' }
        : { to: '/invoices', label: 'Factures' }
    case 'clients':
    case 'delete-client':
      return { to: '/clients', label: 'Clients' }
    case 'delete-product':
      return { to: '/products', label: 'Produits' }
    case 'client-duplicates':
      return canMergeClients(role)
        ? { to: '/clients/merge', label: 'Fusionner des doublons' }
        : { to: '/clients', label: 'Clients' }
    case 'products':
      return { to: '/products', label: 'Produits' }
    case 'reminders':
    case 'push-notifications':
      return { to: '/reminders', label: 'Rappels' }
    case 'backup-restore':
      return canExportData(role) ? { to: '/security/backups', label: 'Sauvegardes' } : null
    case 'restore-invoice':
      return canExportData(role) ? { to: '/security/backups', label: 'Sauvegardes' } : null
    case 'password':
    case 'user-accounts':
      return canAccessUsers(role) ? { to: '/users', label: 'Utilisateurs' } : null
    case 'mfa':
      return canViewActivityLog(role) ? { to: '/security', label: 'Sécurité' } : null
    case 'sync':
    case 'roles':
      return null
    default:
      return { to: '/invoices', label: 'Factures' }
  }
}
