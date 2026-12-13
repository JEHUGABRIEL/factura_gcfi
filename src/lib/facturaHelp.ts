import type { HelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import type { UserRole } from './roles.ts'
import { canAccessUsers, canViewApprovals, canViewActivityLog } from './permissions.ts'

// Le texte et le chemin courant ne quittent jamais le navigateur. En cas
// d'incertitude, demander une reformulation sans faire d'appel réseau.
export function recognizeHelpTopic(input: string, pathname: string): HelpTopic | null {
  const question = input.toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

  if (!question) return null
  if (/\b(mfa|totp|authenticator|authentification|qr code|second facteur|code a 6 chiffres)\b/.test(question)) return 'mfa'
  if (/\b(mots? de passe|mdp|identifiants?|reinitialiser un compte)\b/.test(question)) return 'password'
  if (/\b(synchro\w*|hors ligne|connexion internet)\b/.test(question)) return 'sync'
  if (/\b(rappels?|echeances?|retard)\b/.test(question)) return 'reminders'
  if (/\b(soumett\w*|soumets?|soumission|faire (approuver|valider)|demander (une|l) (approbation|validation)|pour (approbation|validation))\b/.test(question)) return 'submit-invoice'
  if (/\b(approuv(er|ons|ez)|approbations?|rejeter|refuser|valider)\b/.test(question)) return 'approve-invoice'
  if (/\b(whats ?app|envoy(er|ez)|renvoy(er|ez)|envoi|expedier|transmettre)\b/.test(question)) return 'send-invoice'
  if (/\b(pdf|telecharg\w*|imprim\w*|signature|cachet|filigrane|apercu)\b/.test(question)) return 'invoice-pdf'

  const creating = /\b(creer|cree|creation|nouve\w+|ajout\w*|enregistr\w*|etablir|saisir|faire (une?|la|le))\b/.test(question)
  const editing = /\b(modifi\w*|corrig\w*|editer|rectifier)\b/.test(question)
  if (/\b(produits?|articles?)\b/.test(question) && creating) return 'products'
  if (/\b(clients?)\b/.test(question) && !/\b(factures?|pro ?formas?)\b/.test(question) && creating) return 'clients'
  if (/\b(factures?|pro ?formas?|brouillons?)\b/.test(question) || pathname.startsWith('/invoices')) {
    if (editing) return 'edit-invoice'
    if (creating) return 'create-invoice'
  }
  if (creating && pathname === '/clients') return 'clients'
  if (creating && pathname === '/products') return 'products'
  return null
}

export function helpDestination(topic: HelpTopic, role: UserRole | null) {
  switch (topic) {
    case 'create-invoice':
      return { to: '/invoices/new', label: 'Nouvelle facture' }
    case 'approve-invoice':
      return canViewApprovals(role)
        ? { to: '/approvals', label: 'Demandes d’approbation' }
        : { to: '/invoices', label: 'Factures' }
    case 'clients':
      return { to: '/clients', label: 'Clients' }
    case 'products':
      return { to: '/products', label: 'Produits' }
    case 'reminders':
      return { to: '/reminders', label: 'Rappels' }
    case 'password':
      return canAccessUsers(role) ? { to: '/users', label: 'Utilisateurs' } : null
    case 'mfa':
      return canViewActivityLog(role) ? { to: '/security', label: 'Sécurité' } : null
    case 'sync':
      return null
    default:
      return { to: '/invoices', label: 'Factures' }
  }
}
