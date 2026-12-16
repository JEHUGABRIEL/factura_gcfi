// Contenu commun au guide hors ligne et aux réponses de l’assistant.
// Les intitulés sont génériques, indépendants des données de l'utilisateur.
export const helpGuide = {
  'create-invoice': {
    title: 'Créer une facture ou une proforma',
    steps: [
      'Cliquez sur « Nouvelle facture » puis choisissez le type Facture ou Proforma.',
      'Sélectionnez un client ou renseignez un client de circonstance.',
      'Renseignez les lignes, puis choisissez « Terminer » pour rendre le document prêt à imprimer ou « Enregistrer comme brouillon » pour le reprendre plus tard.',
    ],
  },
  'edit-invoice': {
    title: 'Corriger une facture',
    steps: [
      'Dans « Factures », ouvrez la fiche et cliquez sur « Modifier ».',
      'Une secrétaire peut modifier un brouillon. Un administrateur peut corriger un document rejeté puis le terminer pour le soumettre de nouveau.',
      'Corrigez les informations puis cliquez sur « Enregistrer ».',
    ],
  },
  'duplicate-invoice': {
    title: 'Dupliquer une facture',
    steps: [
      'Ouvrez la facture ou la proforma puis cliquez sur « Dupliquer ».',
      'Choisissez le type de document, la date à utiliser et si les notes doivent être conservées.',
      'Validez : un nouveau brouillon est créé avec son propre numéro et sa référence, puis vous pouvez le modifier.',
    ],
  },
  'submit-invoice': {
    title: 'Soumettre un document pour envoi',
    steps: [
      'Vérifiez les lignes puis choisissez « Terminer » dans le formulaire si le document est encore en brouillon.',
      'Sur la fiche du document prêt à imprimer, cliquez sur « Soumettre pour envoi » puis confirmez avec « Soumettre ».',
      'Synchronisez la facture pour qu’un administrateur puisse la consulter et prendre sa décision.',
    ],
  },
  'approve-invoice': {
    title: 'Approuver ou rejeter une facture',
    steps: [
      'La décision est réservée aux administrateurs. Une secrétaire peut soumettre un document prêt à imprimer depuis sa fiche.',
      'Avec un compte administrateur, ouvrez « Demandes d’approbation » et vérifiez la facture en attente.',
      'Choisissez « Approuver » ou « Rejeter ». En cas de rejet, indiquez le motif.',
    ],
  },
  'change-invoice-status': {
    title: 'Changer le statut d’une facture',
    steps: [
      'Ouvrez la fiche de la facture et utilisez le menu « Statut ».',
      'Un administrateur peut la marquer « Payée », « Partielle » ou « Annulée » selon son état ; « Envoyée » est posée uniquement par l’envoi au client.',
      'Une secrétaire ne peut pas changer le statut d’une facture émise : demandez à un administrateur.',
    ],
  },
  'convert-proforma': {
    title: 'Convertir une proforma en facture',
    steps: [
      'Ouvrez la proforma puis cliquez sur « Convertir en facture définitive » (compte administrateur).',
      'Factura crée une facture avec un nouveau numéro et une nouvelle référence, puis marque la proforma « Convertie ».',
      'La conversion n’est possible qu’une seule fois ; synchronisez ensuite la facture.',
    ],
  },
  'delete-invoice': {
    title: 'Supprimer une facture',
    steps: [
      'Seul un administrateur peut supprimer une facture, depuis sa fiche ou l’icône corbeille de la liste « Factures ».',
      'Confirmez « Supprimer » : la facture disparaît de la liste et l’action est inscrite dans le journal.',
      'La suppression part à la prochaine synchronisation. Pour conserver une trace, préférez le statut « Annulée » ou exportez une sauvegarde avant de supprimer.',
    ],
  },
  'restore-invoice': {
    title: 'Récupérer une facture supprimée',
    steps: [
      'Aucun bouton « Restaurer » n’existe dans Factura : une facture supprimée est masquée et sa suppression se propage à la synchronisation.',
      'Un administrateur peut réimporter une sauvegarde JSON antérieure à la suppression via « Sécurité » puis « Sauvegardes » et « Importer ».',
      'Une fois les éléments supprimés purgés, ou sans sauvegarde antérieure, la facture ne peut plus être restaurée dans l’application.',
    ],
  },
  'invoice-pdf': {
    title: 'Télécharger ou imprimer un PDF',
    steps: [
      'Ouvrez la facture et choisissez « Télécharger PDF » ou « Aperçu PDF / Imprimer ».',
      'Le statut « Brouillon » ajoute le filigrane BROUILLON. Le statut « Prêt à imprimer » permet de produire un PDF sans signature ni filigrane.',
      'Pour un PDF signé, un administrateur doit se connecter, valider son second facteur et synchroniser la facture.',
    ],
  },
  'print-invoice': {
    title: 'Imprimer une facture sans approbation',
    steps: [
      'Dans le formulaire de la facture ou de la proforma, cliquez sur « Terminer » pour obtenir le statut « Prêt à imprimer ».',
      'Utilisez « Aperçu PDF / Imprimer » depuis la fiche. Une secrétaire ou un administrateur peut imprimer ce document sans signature ni second facteur.',
      'Après approbation, le PDF signé est réservé aux administrateurs ayant validé leur second facteur ; pour imprimer plusieurs factures, sélectionnez-les dans la liste puis utilisez l’export groupé.',
    ],
  },
  'delete-client': {
    title: 'Supprimer un client',
    steps: [
      'Dans « Clients », cliquez sur l’icône corbeille de la fiche puis confirmez « Supprimer ».',
      'La fiche est masquée et sa suppression part à la prochaine synchronisation.',
      'Les factures déjà émises gardent le client figé au moment de l’émission, et la fiche supprimée ne compte plus dans la détection des doublons.',
    ],
  },
  'delete-product': {
    title: 'Supprimer un produit',
    steps: [
      'Dans « Produits », cliquez sur l’icône corbeille du produit puis confirmez « Supprimer ».',
      'Le produit est masqué et sa suppression part à la prochaine synchronisation.',
      'Les factures déjà émises conservent la désignation et le prix enregistrés sur leurs lignes.',
    ],
  },
  'send-invoice': {
    title: 'Envoyer une facture au client',
    steps: [
      'Dans la colonne « Actions » de la liste, cliquez sur « Partager au client ». Un administrateur peut partager un document approuvé ou déjà envoyé.',
      'Pour un envoi par email, confirmez l’adresse du client. Ajoutez-la dans le panneau si elle manque.',
      'Pour WhatsApp, ajoutez le numéro s’il manque. « Préparer et ouvrir WhatsApp » télécharge le PDF signé et ouvre la conversation du client. Joignez le PDF puis confirmez l’envoi dans Factura.',
    ],
  },
  reminders: {
    title: 'Configurer et consulter les rappels',
    steps: [
      'Sur la fiche d’une facture modifiable, ouvrez « Rappels » puis « Configurer ».',
      'Indiquez la date d’échéance, activez le rappel, cochez les jours souhaités et enregistrez.',
      'Ouvrez « Rappels » pour consulter les onglets Bientôt, Aujourd’hui et En retard.',
    ],
  },
  'push-notifications': {
    title: 'Activer les notifications de rappel',
    steps: [
      'Dans la barre latérale, sous votre nom, cliquez sur « Activer les notifications » et autorisez les notifications du navigateur.',
      'Les rappels Web Push partent à 9h00 et 18h00 (heure de Bangui) les jours d’échéance configurés.',
      'Sur un autre appareil, activez aussi les notifications ; « Désactiver les notifications » retire l’abonnement de ce navigateur.',
    ],
  },
  clients: {
    title: 'Ajouter un client',
    steps: [
      'Dans « Clients », recherchez le nom ou le téléphone pour vérifier si le client existe déjà.',
      'Si la fiche existe, sélectionnez-la lors de la facturation. Sinon, cliquez sur « Nouveau client », remplissez la fiche et enregistrez.',
    ],
  },
  'client-duplicates': {
    title: 'Gérer les doublons de clients',
    steps: [
      'Factura refuse un téléphone ou un nom normalisé déjà utilisé par un autre client actif.',
      'Face à un doublon, choisissez « Utiliser ce client » ; un administrateur peut aussi forcer la création avec « Créer quand même ».',
      'Une secrétaire peut cliquer sur « Signaler un doublon » dans « Clients ». Un administrateur ouvre « Fusionner des doublons », choisit le client maître puis confirme la fusion.',
    ],
  },
  products: {
    title: 'Ajouter un produit',
    steps: [
      'Dans « Produits », cliquez sur « Nouveau produit ».',
      'Renseignez le nom, le prix unitaire et les autres champs utiles, puis cliquez sur « Enregistrer ».',
      'Dans une facture, recherchez ce produit dans le champ Désignation.',
    ],
  },
  totals: {
    title: 'Calculer la TVA, la remise et les totaux',
    steps: [
      'Dans le formulaire, saisissez la quantité et le prix unitaire HT de chaque ligne.',
      'La remise s’applique sur le sous-total, puis la TVA (en pourcentage, par exemple 19) s’applique après la remise.',
      'Le total général se calcule automatiquement ; laissez le champ TVA vide si elle ne s’applique pas.',
    ],
  },
  'invoice-numbering': {
    title: 'Numérotation et référence des factures',
    steps: [
      'À l’ouverture d’une nouvelle facture ou proforma, Factura propose le numéro suivant au format N°<compteur>/<JJMM>/<AA>-GCFI ; le compteur est global (factures et proformas).',
      'La référence est générée automatiquement à partir du même compteur au format N°<compteur>/D-GCFI/<AA> et reste verrouillée par défaut.',
      'Sur une facture existante, le bouton crayon à côté de « Réf. » permet de la déverrouiller pour saisir une autre valeur.',
    ],
  },
  sync: {
    title: 'Synchroniser les modifications',
    steps: [
      'Vérifiez que le menu indique « En ligne ».',
      'Cliquez sur « Synchroniser maintenant ». Factura envoie vos modifications puis récupère les mises à jour.',
      'En cas d’échec, conservez les données du navigateur et réessayez quand la connexion est stable.',
    ],
  },
  'backup-restore': {
    title: 'Sauvegarder, restaurer ou réinitialiser les données',
    steps: [
      'Un administrateur ouvre « Sécurité » puis « Sauvegardes » pour exporter une copie JSON des clients, produits et factures de cet appareil.',
      '« Importer » fusionne une sauvegarde par identifiant et renvoie les enregistrements à la synchronisation ; « Purger les éléments supprimés » exige que les suppressions soient déjà synchronisées.',
      'Seul un superadmin peut « Réinitialiser la base de démonstration », ce qui vide les données locales et Supabase ; cette action est irréversible.',
    ],
  },
  roles: {
    title: 'Rôles et permissions',
    steps: [
      'Secrétaire : crée et modifie les clients, produits, factures et proformas brouillons, et soumet les brouillons à l’approbation. Elle ne modifie pas une facture émise et ne supprime pas de facture.',
      'Administrateur : approuve ou rejette, change les statuts, modifie et supprime les factures, envoie les factures au client, consulte le journal et les approbations, gère les sauvegardes et réinitialise les mots de passe des secrétaires.',
      'Superadmin : gère les comptes, les rôles et les désactivations, et peut réinitialiser la base de démonstration. Les actions sensibles des administrateurs exigent un second facteur validé.',
    ],
  },
  'user-accounts': {
    title: 'Gérer les comptes utilisateurs',
    steps: [
      'Ouvrez « Utilisateurs » : un administrateur voit les secrétaires et peut réinitialiser leur mot de passe ; un superadmin voit tous les comptes.',
      'Seul un superadmin peut ajouter un utilisateur, changer un rôle ou désactiver un compte ; le dernier superadmin actif ne peut pas être désactivé.',
      'Un compte désactivé ne peut plus se connecter ; réactivez-le depuis la même page si nécessaire.',
    ],
  },
  password: {
    title: 'Remplacer ou réinitialiser un mot de passe',
    steps: [
      'En cas de perte, une secrétaire peut contacter un administrateur. Un administrateur doit contacter un superadmin.',
      'La personne habilitée ouvre « Utilisateurs », clique sur la clé du compte et confirme. Elle copie le mot de passe temporaire affiché une seule fois.',
      'Connectez-vous avec ce mot de passe, validez le second facteur si demandé, puis saisissez et confirmez un nouveau mot de passe d’au moins huit caractères. Depuis la connexion, « Mot de passe oublié ? » envoie aussi un lien par email.',
    ],
  },
  mfa: {
    title: 'Configurer la double authentification',
    steps: [
      'Avec un compte administrateur, ouvrez « Sécurité » et cliquez sur « Activer la double authentification ».',
      'Scannez le QR code avec votre application d’authentification ou saisissez la clé dans cette application.',
      'Recopiez le code à six chiffres dans Factura et cliquez sur « Vérifier et activer ».',
    ],
  },
} as const

export type HelpTopic = keyof typeof helpGuide

export const helpTopicIds = Object.keys(helpGuide) as HelpTopic[]

export function isHelpTopic(value: unknown): value is HelpTopic {
  return typeof value === 'string' && Object.hasOwn(helpGuide, value)
}

/**
 * Question sur les données de l'application. Le client envoie uniquement cette
 * requête structurée (jamais le texte libre) ; le serveur lit les données avec
 * le JWT de l'utilisateur et ne transmet jamais ces résultats à Gemini.
 */
export type HelpDataQuery =
  | { kind: 'summary' }
  | { kind: 'unpaid' }
  | { kind: 'pending-approvals' }
  | { kind: 'invoice'; query: string }

export function isHelpDataQuery(value: unknown): value is HelpDataQuery {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (record.kind === 'summary' || record.kind === 'unpaid' || record.kind === 'pending-approvals') {
    return keys.length === 1
  }
  if (record.kind === 'invoice' && keys.length === 2 && typeof record.query === 'string') {
    const query = record.query.trim()
    return query.length >= 1 && query.length <= 60 && /^[A-Za-z0-9°#/ .-]+$/.test(query)
  }
  return false
}

const SAFE_NAME_WORDS = new Set([
  'Factura', 'GCFI', 'Telecom', 'WhatsApp', 'Gemini', 'PDF', 'Excel', 'MFA',
  'TOTP', 'QR', 'La', 'Le', 'Les', 'Un', 'Une', 'Des', 'Facture', 'Factures',
  'Proforma', 'Proformas', 'Client', 'Clients', 'Produit', 'Produits',
  'Demandes', 'Nouvelle', 'Brouillon', 'Mon', 'Ma', 'Mes', 'Sauvegardes',
  'Utilisateurs', 'Securite', 'Sécurité', 'Rappels', 'Factures',
])

/**
 * Retire les données personnelles d'une question avant son envoi à Gemini :
 * emails, liens, numéros de facture, téléphones, montants et noms saisis après
 * un mot déclencheur (« client », « pour »…). Le texte reste limité à 300 caractères.
 */
export function sanitizeHelpQuestion(input: string): string {
  let text = input
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  text = text.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
  text = text.replace(/https?:\/\/\S+|www\.\S+/gi, '[lien]')
  text = text.replace(/\bN\s*°\s*[A-Za-z0-9][A-Za-z0-9/_-]*/gi, '[numéro]')
  text = text.replace(/\+?\d(?:[\s().-]*\d){5,}/g, '[numéro ou téléphone]')
  text = text.replace(/\d+(?:[.,]\d+)?/g, '[nombre]')

  text = text.replace(
    /\b(pour|de|du|chez|[Cc]lient(?:e)?|[Mm]onsieur|[Mm]adame|[Mm]me|M\.?)(\s*:\s*|\s+)([A-ZÀ-ÖØ-Þ][\p{L}'-]+(?:\s+[A-ZÀ-ÖØ-Þ][\p{L}'-]+)?)/gu,
    (match, trigger: string, separator: string, name: string) => {
      const firstWord = name.split(/\s+/)[0]
      return SAFE_NAME_WORDS.has(firstWord) ? match : `${trigger}${separator}[nom]`
    },
  )

  return text.replace(/\s+/g, ' ').trim().slice(0, 300).trim()
}
