// Contenu commun au guide hors ligne et aux réponses de l’assistant.
// Les intitulés sont génériques, indépendants des données de l'utilisateur.
export const helpGuide = {
  'create-invoice': {
    title: 'Créer une facture ou une proforma',
    steps: [
      'Cliquez sur « Nouvelle facture » puis choisissez le type Facture ou Proforma.',
      'Sélectionnez un client ou renseignez un client de circonstance.',
      'Renseignez la désignation, la quantité et le prix unitaire de chaque ligne. Choisissez « Terminer » si le document est prêt ou « Enregistrer comme brouillon » pour le reprendre plus tard.',
    ],
  },
  'edit-invoice': {
    title: 'Corriger une facture',
    steps: [
      'Dans « Factures », ouvrez la fiche et cliquez sur « Modifier ».',
      'Une secrétaire peut modifier un brouillon. Un document en cours d’approbation est verrouillé. Pour une facture rejetée, demandez à un administrateur de la corriger.',
      'Corrigez les informations puis cliquez sur « Enregistrer ».',
    ],
  },
  'recover-invoice': {
    title: 'Récupérer une facture supprimée',
    steps: [
      'La récupération doit être examinée par un administrateur. Donnez-lui le numéro de la facture et la date approximative de suppression.',
      'S’il dispose d’une sauvegarde JSON antérieure contenant la facture, il peut vérifier les données avant d’utiliser « Sécurité » → « Sauvegardes » → « Importer ». L’import peut remplacer les fiches locales qui portent le même identifiant.',
      'En l’absence de sauvegarde, demandez à l’administrateur de vérifier si la facture est encore récupérable. Une copie PDF peut servir de justificatif, mais elle ne rétablit pas la fiche dans Factura.',
    ],
  },
  'recover-without-backup': {
    title: 'Vérifier ce qui est récupérable sans sauvegarde',
    steps: [
      'Demandez à un administrateur de vérifier si la fiche supprimée existe encore dans les données de Factura. Transmettez-lui le numéro, la date et l’appareil utilisé.',
      'Si la fiche ne peut pas être récupérée, recherchez une copie PDF déjà téléchargée ou envoyée. Elle permet de retrouver les informations du document.',
    ],
  },
  'find-invoice': {
    title: 'Retrouver une facture ou une proforma',
    steps: [
      'Dans « Factures », recherchez le numéro du document ou le nom du client et retirez les filtres de statut ou de type.',
      'Si le document a été créé sur un autre appareil, vérifiez que la synchronisation a abouti sur cet appareil, puis synchronisez celui que vous utilisez.',
      'Si la facture a été supprimée, demandez à un administrateur de vérifier si elle est récupérable.',
    ],
  },
  'resume-rejected-invoice': {
    title: 'Corriger et soumettre de nouveau une facture rejetée',
    steps: [
      'Consultez le motif du rejet sur la fiche de la facture.',
      'Un administrateur peut ouvrir « Modifier », corriger le document et cliquer sur « Terminer ».',
      'Depuis la fiche, cliquez sur « Soumettre pour envoi » et confirmez la nouvelle demande d’approbation.',
    ],
  },
  'invoice-in-review': {
    title: 'Facture en cours d’approbation',
    steps: [
      'Le contenu du document est verrouillé pendant l’examen. Un administrateur l’ouvre depuis « Demandes d’approbation ».',
      'Si une correction est nécessaire, l’administrateur peut rejeter la demande en indiquant son motif, puis corriger le document avant une nouvelle soumission.',
    ],
  },
  'finish-invoice': {
    title: 'Terminer et imprimer un document',
    steps: [
      'Dans le formulaire, cliquez sur « Terminer ». Le document passe à « Prêt à imprimer ».',
      'Depuis sa fiche, utilisez « Aperçu PDF / Imprimer » pour imprimer sans signature.',
      'Pour un envoi par WhatsApp ou email, utilisez « Soumettre pour envoi » et attendez l’approbation.',
    ],
  },
  'convert-proforma': {
    title: 'Convertir une proforma en facture',
    steps: [
      'Avec un compte administrateur, ouvrez la proforma dans « Factures ».',
      'Choisissez « Convertir en facture définitive » et confirmez. Factura ouvre la nouvelle facture et marque la proforma « Convertie ».',
    ],
  },
  backups: {
    title: 'Exporter ou importer une sauvegarde',
    steps: [
      'Avec un compte administrateur, ouvrez « Sécurité », puis « Sauvegardes ».',
      'Cliquez sur « Exporter les données » pour télécharger la sauvegarde JSON. Pour restaurer une sauvegarde, vérifiez le fichier, puis choisissez « Importer ».',
      'Avant tout import, exportez une copie des données actuelles. Le fichier importé peut remplacer des fiches qui portent le même identifiant.',
    ],
  },
  'submit-invoice': {
    title: 'Soumettre une facture pour envoi',
    steps: [
      'Vérifiez les lignes du document et cliquez sur « Terminer » dans le formulaire s’il est encore en brouillon.',
      'Dans la fiche du document prêt à imprimer, cliquez sur « Soumettre pour envoi », puis confirmez avec « Soumettre ».',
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
  'invoice-pdf': {
    title: 'Télécharger ou imprimer un PDF',
    steps: [
      'Ouvrez la facture et choisissez « Télécharger PDF » ou « Aperçu PDF / Imprimer ».',
      'Le statut « Prêt à imprimer » permet de produire un document sans signature ni filigrane BROUILLON. Le filigrane BROUILLON correspond au statut « Brouillon ».',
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
