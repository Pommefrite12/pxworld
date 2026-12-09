# Suivi du Puzzle du Monde

*Mis à jour à chaque étape. Détails techniques : [`CONCEPTION.md`](CONCEPTION.md).*

## Phases

| Phase | État |
|---|---|
| **1. Conception** | ✅ faite : architecture, modèle de données, anti-triche, mesures, scénarios 1 → 100 M (voir CONCEPTION.md). Les décisions du propriétaire sont listées au §9. |
| **2. Prototype jouable (~10 000 pièces)** | ✅ livré sur la branche de test : planisphère de 10 240 pièces (128 × 80), vraies pièces à contour lisse, échanges atomiques, verrouillage, coup gratuit du jour, classement, 4 langues, tests. |
| 3. Validation (charge, performance, anti-triche, mobile) | ⏳ à faire. Premières mesures locales dans CONCEPTION.md §7 ; il reste les tests sur la vraie base (Supabase), à 100 k / 1 M de pièces, et sur de vrais téléphones. |
| 4. Production | ⏳ à faire (liste ci-dessous). |

## Ce qui est fait

- [x] Permutation à clé (TypeScript + SQL, parité testée jusqu'à 2³² pièces)
- [x] Tables, fonctions, sécurité (RLS, droits fermés), migration 31
- [x] Échange atomique, état périmé sans perte de coup, verrouillage, concurrence testée
- [x] Coup gratuit quotidien non cumulable (00:00 UTC), coups bonus (côté base)
- [x] Fresque : le planisphère du site (vraies côtes, relief, climats, 16 symboles aux vraies coordonnées, mer travaillée, outil d'analyse des pièces faibles : 0 unie, 0 jumelle) ; migration 32 (remise à zéro du plateau pour la nouvelle taille)
- [x] Aperçu du puzzle terminé, réservé aux administrateurs (bouton dans l'écran de jeu ; ne modifie rien)
- [x] Navigation fluide : les pièces sont peintes par blocs de 16×16 (une image par bloc, quelques millisecondes par image, le centre d'abord), au lieu d'une image par pièce. Mesuré sur un navigateur de test sans carte graphique : glisser de 360 px passe de 3,7 s à 1,0 s, la première image du zoom de 1,2 s à 0,05 s. À refaire sur de vrais téléphones (phase 3)
- [x] Formes de pièces lisses, clé secrète (une forme ne dit pas la place)
- [x] Routes d'API, planches d'images, image d'ensemble, limites de débit
- [x] Écran de jeu (ordinateur et téléphone), règles, classement, « Aller à… »
- [x] Français, anglais, espagnol, chinois
- [x] Tests : unitaires, base de données, navigateur

## À faire (phase 4 et au-delà)

- [ ] **Achat de coups** : paliers configurables en administration, paiement Stripe (mode test d'abord), webhooks idempotents, remboursements
- [ ] Administration : ouvrir / mettre en pause / terminer, réglages, repérage des comptes anormaux
- [ ] Classements par jour / semaine / mois ; statistiques géographiques réelles (jamais de fausses données)
- [ ] Images de partage (progression, pièce placée)
- [ ] Pages juridiques propres au puzzle (conditions de vente de coups, règles du jeu) — **à faire relire par un juriste**
- [ ] Fresque finale : choix de la taille, production artistique, pyramide de tuiles (voir CONCEPTION.md §8)
- [ ] Fresque : relecture artistique du planisphère par le propriétaire (couleurs, symboles, lieux à ajouter ; liste par pays à valider)
- [ ] Phase 3 : charge sur la vraie base, mesure de la diffusion d'images, test sur téléphones réels
- [ ] Mise en ligne du puzzle sur le nom de domaine (le site de test fonctionne déjà sur la branche de déploiement)

## Décisions du propriétaire en attente

Voir CONCEPTION.md §9 (taille de pièce, aide des formes, liste des monuments et droits, nom/domaine, date de fin, politique d'achat de coups, marque « Pix »).

## Hors puzzle, toujours ouvert

Étapes du pas-à-pas de déploiement non confirmées : configuration d'URL de Supabase (étape E) et webhook Stripe (étape F) pour `hieropix.com` ; SMTP personnalisé (SPF/DKIM) avant un vrai lancement.
