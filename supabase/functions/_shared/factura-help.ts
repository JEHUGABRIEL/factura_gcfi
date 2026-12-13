// Contenu commun au guide hors ligne et aux réponses de la fonction de recette.
// Les intitulés sont génériques, indépendants des données de l'utilisateur.
export const helpGuide = {
  'create-invoice': {
    title: 'Créer une facture ou une proforma',
    steps: [
      'Cliquez sur « Nouvelle facture » puis choisissez le type Facture ou Proforma.',
      'Sélectionnez un client ou renseignez un client de circonstance.',
      'Renseignez la désignation, la quantité et le prix unitaire de chaque ligne. Cliquez sur « Enregistrer ».',
    ],
  },
  'edit-invoice': {
    title: 'Corriger une facture',
    steps: [
      'Dans « Factures », ouvrez la fiche et cliquez sur « Modifier ».',
      'Une secrétaire peut modifier un brouillon. Pour une facture rejetée, demandez à un administrateur de la repasser en brouillon.',
      'Corrigez les informations puis cliquez sur « Enregistrer ».',
    ],
  },
  'submit-invoice': {
    title: 'Soumettre un brouillon',
    steps: [
      'Ouvrez le brouillon dans « Factures » et vérifiez ses lignes.',
      'Cliquez sur « Soumettre à l’approbation » puis confirmez avec « Soumettre ».',
      'Synchronisez la facture pour qu’un administrateur puisse la consulter et prendre sa décision.',
    ],
  },
  'approve-invoice': {
    title: 'Approuver ou rejeter une facture',
    steps: [
      'La décision est réservée aux administrateurs. Une secrétaire peut soumettre le brouillon depuis sa fiche.',
      'Avec un compte administrateur, ouvrez « Demandes d’approbation » et vérifiez la facture en attente.',
      'Choisissez « Approuver » ou « Rejeter ». En cas de rejet, indiquez le motif.',
    ],
  },
  'invoice-pdf': {
    title: 'Télécharger ou imprimer un PDF',
    steps: [
      'Ouvrez la facture et choisissez « Télécharger PDF » ou « Aperçu PDF / Imprimer ».',
      'Les brouillons, les factures en attente et les factures rejetées portent la mention BROUILLON.',
      'Pour un PDF signé, un administrateur doit se connecter, valider son second facteur et synchroniser la facture.',
    ],
  },
  'send-invoice': {
    title: 'Envoyer une facture au client',
    steps: [
      'Un administrateur peut ouvrir une facture approuvée et choisir « Envoyer au client ». Pour une facture déjà envoyée, choisissez « Renvoyer ».',
      '« Envoyer par email » permet de vérifier l’adresse et de confirmer l’envoi du PDF signé.',
      '« Envoyer par WhatsApp » ouvre un message à confirmer dans WhatsApp. Le bouton nécessite un numéro valide sur la facture. Joignez le PDF manuellement si nécessaire.',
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
  sync: {
    title: 'Synchroniser les modifications',
    steps: [
      'Vérifiez que le menu indique « En ligne ».',
      'Cliquez sur « Synchroniser maintenant ». Factura envoie vos modifications puis récupère les mises à jour.',
      'En cas d’échec, conservez les données du navigateur et réessayez quand la connexion est stable.',
    ],
  },
  clients: {
    title: 'Ajouter un client',
    steps: [
      'Dans « Clients », recherchez le nom ou le téléphone pour vérifier si le client existe déjà.',
      'Si la fiche existe, sélectionnez-la lors de la facturation. Sinon, cliquez sur « Nouveau client », remplissez la fiche et enregistrez.',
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
  password: {
    title: 'Remplacer un mot de passe temporaire',
    steps: [
      'En cas de perte, une secrétaire peut contacter un administrateur. Un administrateur doit contacter un superadmin.',
      'La personne habilitée ouvre « Utilisateurs », clique sur la clé du compte et confirme. Elle copie le mot de passe temporaire affiché une seule fois.',
      'Connectez-vous avec ce mot de passe, validez le second facteur si demandé, puis saisissez et confirmez un nouveau mot de passe d’au moins huit caractères.',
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

export function isHelpTopic(value: unknown): value is HelpTopic {
  return typeof value === 'string' && Object.hasOwn(helpGuide, value)
}
