# Guide utilisateur de Factura

Factura permet à l’équipe GCFI Telecom de préparer les factures et proformas, de suivre les paiements et de gérer les échéances. [Ouvrir Factura](https://factura.gcfi-rca.com)

## Première connexion

1. Connectez-vous avec l’adresse e-mail de votre compte et le mot de passe temporaire remis par votre administrateur.
2. Saisissez et confirmez votre nouveau mot de passe lorsque Factura le demande. Suivez les critères affichés dans le formulaire.
3. Si un code à six chiffres vous est demandé, ouvrez votre application d’authentification et saisissez le code en cours de validité.

Les administrateurs configurent la double authentification dans **Sécurité**. Scannez le QR code avec votre application d’authentification ou saisissez la clé affichée dans Factura. Revenez dans Factura et cliquez sur **Vérifier et activer** après avoir saisi le code. En cas de difficultés à vous connecter, utilisez **Mot de passe oublié ?** ou contactez l’administrateur qui gère votre compte.

## Clients et produits

- Dans **Clients**, cliquez sur **Nouveau client**. Renseignez les coordonnées disponibles. Le numéro WhatsApp est facultatif et distinct du téléphone.
- Dans **Produits**, cliquez sur **Nouveau produit**. La sélection d’un produit dans une facture préremplit sa désignation. Vérifiez la quantité et le prix pour le document en cours.
- Pour ajouter plusieurs fiches, cliquez sur **Importer** dans **Clients** ou **Produits**. Utilisez le **Modèle CSV**, un classeur Excel `.xlsx` ou un document Word `.docx` contenant un tableau avec en-têtes. Relisez l’aperçu, corrigez les lignes signalées, puis confirmez l’import.
- Si Factura détecte un client similaire, ouvrez la fiche existante pour vérifier ses coordonnées. La secrétaire peut utiliser **Signaler un doublon** depuis la liste des clients.

## Créer et imprimer une facture ou une proforma

1. Dans **Factures**, cliquez sur **Nouvelle facture**. Choisissez **Facture** ou **Proforma**.
2. Renseignez la date, l’objet et le client. Ajoutez les désignations, quantités et prix, puis contrôlez le total. Pour une facture définitive, renseignez au besoin les conditions de paiement.
3. Pour reprendre la saisie plus tard, cliquez sur **Enregistrer comme brouillon**. Pour préparer un document terminé, cliquez sur **Enregistrer et préparer pour envoi**. Une fois prêt, le document peut être imprimé sans signature.
4. Dans la fiche, choisissez **Aperçu PDF / Imprimer** ou **Télécharger PDF**. La secrétaire peut aussi utiliser ces commandes sur un document approuvé. Pour générer un PDF signé, il faut une connexion au serveur et une version synchronisée du document.

## Faire approuver et envoyer un document

1. Une fois le document prêt, cliquez sur **Soumettre pour approbation** dans sa fiche.
2. Un administrateur ou un superadmin ouvre **Approbations** ou la fiche du document. Sa session doit avoir validé la double authentification. Il peut approuver ou rejeter avec un motif.
3. En cas de rejet, ouvrez **Modifier**, corrigez le document, préparez-le à nouveau et soumettez-le.
4. Une fois le document approuvé, un administrateur peut utiliser **Envoyer au client**. Pour un e-mail, vérifiez l’adresse du destinataire. Pour WhatsApp, vérifiez le numéro du client, joignez le PDF si votre appareil ne le joint pas automatiquement, puis confirmez l’envoi dans Factura après l’avoir effectué.

## Corriger, annuler ou dupliquer

| Action | Règle |
| --- | --- |
| Modifier | Disponible sur un brouillon ou un document rejeté. |
| Annuler | Ouvrez **Annuler le document** et saisissez un motif d’au moins 10 caractères. L’annulation est définitive. Un document partiellement payé, entièrement payé ou déjà annulé ne peut pas être annulé. |
| Dupliquer | Depuis la liste, utilisez **Dupliquer**. Dans la fiche, l’action peut s’appeler **Créer une copie**. Tous les documents non supprimés sont duplicables, quel que soit leur statut. La copie reçoit un nouveau numéro et repart en brouillon, avec ses propres paiements et son propre circuit d’approbation. |
| Convertir une proforma | Un administrateur peut créer une facture définitive à partir d’une proforma lorsque l’action de conversion est disponible. Ouvrez ensuite la fiche de la nouvelle facture pour la traiter. |
| Supprimer | Réservé aux administrateurs pour les brouillons et documents rejetés. Factura ne propose pas de bouton de restauration individuelle. |

## Enregistrer un paiement

Dans la fiche d’une facture définitive approuvée, envoyée ou partiellement payée, cliquez sur **Enregistrer un paiement** si le solde est positif. Vérifiez le montant, la date et le moyen de paiement. Ajoutez si besoin le numéro de transaction et une note. Si le paiement dépasse le solde, confirmez le trop-perçu uniquement après avoir vérifié le montant.

La section **Paiements** affiche les versements, le total payé et le solde restant. Le statut évolue selon le montant encaissé. Si un paiement a été saisi par erreur, un administrateur ayant validé sa double authentification peut le supprimer après confirmation. Factura conserve le détail des paiements dans la fiche.

## Rechercher et exporter des documents

Dans **Factures**, recherchez par numéro ou nom du client. Affinez avec le type de document, le statut ou les dates. Le statut **Impayées** aide à retrouver les factures dont le règlement reste incomplet.

- **Imprimer la liste → Imprimer la liste filtrée** ouvre le PDF des résultats dans un autre onglet. Utilisez la commande d’impression du lecteur PDF.
- **Télécharger PDF** enregistre la liste filtrée avec ses totaux. **Exporter CSV** exporte les mêmes résultats pour consultation dans un tableur.
- **Imprimer toute la liste** est disponible pour les administrateurs et superadmins.
- Pour exporter les documents eux-mêmes, cochez les lignes voulues puis utilisez les actions de la sélection en bas de l’écran.

## Échéances et rappels

Indiquez une **Date d’échéance** dans le formulaire. Activez les rappels et choisissez les jours souhaités parmi **J−2**, **J−1**, **J+1** et **J+2**. Consultez les rappels depuis la cloche ou la page **Rappels**, puis marquez-les comme lus après traitement.

Pour recevoir aussi les notifications du navigateur, activez-les depuis Factura et accordez la permission demandée. Les rappels Web Push sont planifiés à **9 h et 18 h, heure de Bangui**, les jours configurés, pour les navigateurs abonnés.

## Synchroniser et résoudre un blocage

Factura conserve les opérations en attente sur l’appareil. Une fois connecté à Internet, utilisez **Synchroniser** dans la barre latérale et vérifiez que le compteur d’éléments en attente diminue. Synchronisez avant de changer d’appareil ou de compte.

| Message ou situation | Que faire |
| --- | --- |
| Le statut a changé sur le serveur | Ouvrez la fiche pour comparer les deux statuts. Le bouton **Utiliser la version serveur** remplace la copie locale du document après confirmation. Vérifiez les changements en attente avant de confirmer. |
| Le PDF signé ne s’ouvre pas | Vérifiez la connexion, la session et le statut du document. Synchronisez, puis relancez l’aperçu depuis la fiche. |
| Le second facteur est demandé | Vérifiez le code en cours dans votre application d’authentification. Si le problème persiste, transmettez le message affiché à l’administrateur. |
| Un enregistrement reste en attente | Notez le message exact et le numéro de la facture concernée. Transmettez-les à l’administrateur pour diagnostiquer le blocage. |

## Pour les administrateurs

Le **Journal d’activité** permet de consulter les actions sur les documents. Dans **Sécurité**, accédez à **Sauvegardes** pour exporter ou restaurer les données selon vos droits. Dans **Utilisateurs**, gérez les comptes autorisés par votre rôle. Lors d’une réinitialisation, remettez le mot de passe temporaire à la personne concernée. Factura lui demandera de le remplacer à sa prochaine connexion.
