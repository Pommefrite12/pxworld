# Le Puzzle du Monde — conception (phase 1) et état du prototype (phase 2)

*Document vivant. Dernière mise à jour : décembre 2026. Le suivi du travail (fait / à faire / décisions en attente) est dans [`SUIVI.md`](SUIVI.md).*

## 1. Ce que c'est

Une seule image du monde, découpée en pièces de puzzle et **mélangée**. Tout le monde joue sur le même plateau : on échange deux pièces à la fois, jusqu'à ce que chacune retrouve sa place. Une pièce qui arrive à sa bonne place **se verrouille pour toujours** et passe en couleur ; une pièce mal placée reste en **noir et blanc**. Chaque joueur a **un coup gratuit par jour** (à 00:00 UTC) ; des coups supplémentaires s'achèteront plus tard (phase 4).

Le puzzle est ajouté **à côté** de Hieropix, dans la même application (mêmes comptes, même base, mêmes pages d'en-tête et de pied de page, même identité visuelle violet/or/cyan). Rien de Hieropix n'a été modifié, à part un lien « Puzzle » dans l'en-tête et le pied de page.

## 2. Ce qui est livré dans le prototype (phase 2)

| Livré | Détail |
|---|---|
| Une fresque de **10 240 pièces** (128 × 80, pièces de 16 × 16 pixels d'art) | Le **planisphère** de la carte du site (même projection, mêmes **vraies côtes**) : mer et banquise, relief (Rocheuses, Andes, Himalaya, Alpes…), climats (déserts, steppes, forêts, taïga, toundra, jungle, calottes glaciaires), fleuves, lacs, champs, forêts, villes, bateaux, baleines, icebergs, deux roses des vents, et **seize symboles posés à leurs vraies coordonnées** : tour Eiffel, Big Ben, Colisée, Sagrada Família, porte de Brandebourg, Parthénon, Basile-le-Bienheureux, pyramides, statue de la Liberté, Golden Gate, Christ Rédempteur, Machu Picchu, Taj Mahal, Grande Muraille, mont Fuji, Opéra de Sydney. Dessinée par code (`scripts/puzzle/make-fresco.mjs`), reproductible à l'identique. Un pixel d'art couvre environ 20 km : les symboles sont volontairement **exagérés** (comme sur une carte illustrée), et dans la zone la plus chargée (Europe) quelques-uns sont décalés de quelques pièces pour ne pas se recouvrir. |
| De **vraies pièces de puzzle**, à contour **lisse** | Chaque pièce a des tenons et des creux (courbes de Bézier). Le contour est découpé en vectoriel dans le navigateur : il reste net à tout niveau de zoom, jamais en escalier. Deux pièces voisines partagent exactement la même courbe : elles s'emboîtent. |
| Le jeu | Zoom/déplacement (souris, molette, pincement, clavier), sélection d'une pièce puis d'une seconde, échange animé, pièce verrouillée en couleur avec un éclat doré, messages clairs, règles au premier passage, menu « Aller à… » (les seize monuments), **aperçu du puzzle terminé réservé aux administrateurs** (la fresque en couleur, calculée par le serveur sans toucher au jeu, jamais mise en cache publique), classement des joueurs et des pays (lignes réelles uniquement). |
| Un serveur qui décide de tout | L'échange est **une seule opération atomique** en base (`px_puzzle_swap`) : le coup n'est dépensé que si l'échange est fait ; deux joueurs qui visent la même pièce ne peuvent pas se la prendre à moitié ; un joueur qui voyait un état périmé est refusé **sans perdre son coup**. |
| Quatre langues | Français, anglais, espagnol, chinois (comme le reste du site). |
| Tests | Unitaires (permutation, formes), base de données (parité TypeScript/SQL, échanges, concurrence, coups du jour), navigateur (ouverture, échange par clic, verrouillage, secret). |

**Pas encore livré** (voir `SUIVI.md`) : achat de coups (Stripe), classements par période, statistiques géographiques, administration du puzzle, images de partage, pages juridiques propres au puzzle, validation à grande échelle (phase 3), la fresque finale à 100 millions de pièces.

## 3. Les règles, telles qu'implémentées (et les décisions prises)

* **Échange uniquement.** On ne peut pas poser une pièce « dans le vide » : on échange toujours deux pièces. Le plateau est donc toujours complet.
* **Une pièce à sa place est verrouillée.** Elle ne peut plus ni bouger ni être échangée. Les progrès ne reculent jamais.
* **Un coup gratuit par jour, non cumulable.** Il revient à 00:00 UTC, utilisé ou non (un mois d'absence ne donne pas 30 coups). Il est dépensé en premier ; ensuite les coups bonus (`paid_moves`).
* **Un coup n'est dépensé que si l'échange a lieu.** Refus pour état périmé, pièce verrouillée ou puzzle fermé : rien n'est dépensé.
* **Adresse e-mail confirmée obligatoire** pour jouer (comme pour les empreintes gratuites de Hieropix) : c'est le premier frein aux scripts.
* **Aucune pièce n'est placée au lancement.** Le mélange de départ est un « dérangement » : aucune pièce n'est à sa place au début (une seule grande boucle de permutation).
* **Le score** d'un joueur = le nombre de pièces qu'il a mises à leur place (un échange peut en placer 0, 1 ou 2).
* **Fin du puzzle** : quand la dernière pièce est placée, le puzzle passe à l'état `complete`.

## 4. Architecture

```
Navigateur (canvas)  ──►  /api/puzzle/*  ──►  PostgreSQL (fonctions px_puzzle_*)
  engine.ts                routes Next.js        tables puzzle_*  (RLS activée, aucun accès direct)
  React (HUD)              fresque (assets/, serveur seulement)
```

* **État par morceaux (« chunks »).** Le plateau est découpé en blocs de 16 × 16 emplacements. Chaque bloc est une ligne de base : `pieces` (l'identifiant de la pièce posée dans chaque emplacement, 4 octets), `locked` (1 octet par emplacement), `version` (augmentée à chaque changement). Les blocs sont **créés à la demande** : seuls ceux que quelqu'un a regardés existent.
* **La réponse n'est jamais stockée.** « Quelle pièce va à l'emplacement s ? » est calculé par une **permutation à clé** (réseau de Feistel à 6 tours, fonction ronde MD5, marche de cycles), en O(1), sans table : `P(s)`. Un second mélange `S` sert au départ. La clé (`seed`) reste en base et sur le serveur. Le même calcul existe en SQL (`px_puzzle_perm`) et en TypeScript (`src/lib/puzzle/feistel.ts`) ; un test vérifie qu'ils donnent **exactement les mêmes nombres**, jusqu'à 2³² pièces.
* **Les routes** (toutes sous `/api/puzzle/`) : `state` (tailles, compteurs réels, jamais la clé), `chunks` (pièces, verrous et formes de quelques blocs ; `have=` évite de renvoyer ce qui n'a pas changé), `atlas/[id]` (les images d'un bloc), `overview` (le monde entier en une petite image), `swap` (l'échange), `me` (mes coups), `leaderboard`.
* **Les images.** Pour un bloc, le serveur fabrique une planche WebP sans perte : pour chaque pièce, la « fenêtre » de la fresque autour de **sa vraie place** (son carré + la marge où dépassent ses tenons), **en gris** — sauf si la base dit que la pièce est à sa place, alors en couleur. L'image de la planche d'une version donnée ne change jamais : elle est mise en cache « pour toujours » à son adresse (`?v=`). Le navigateur découpe chaque fenêtre selon le contour de la pièce, une seule fois, à la résolution de l'écran, puis redessine des milliers de pièces à coût très faible. De loin, une image d'ensemble (4 pixels par pièce) remplace les pièces.
* **Mise à jour en direct.** Le navigateur interroge les blocs visibles toutes les 4 secondes (seuls les blocs modifiés reviennent) ; après un échange, la réponse met à jour son plateau à l'instant.
* **Limites de débit** (en base, partagées entre instances) : 60 échanges/minute, 600 lectures/minute, 240 planches/minute, par adresse et par compte.

### Modèle de données (migration 31)

| Table | Rôle |
|---|---|
| `puzzle_settings` (1 ligne) | clé secrète, dimensions (128 × 80), taille d'une pièce (16), taille d'un bloc (16), état (`draft/open/paused/complete`). **La clé et les dimensions sont gelées dès qu'un bloc existe** (garde-fou en base). |
| `puzzle_chunks` | un bloc : `pieces`, `locked`, `version` (≈ 1,3 Ko). |
| `puzzle_players` | un joueur : jour du dernier coup gratuit, coups bonus, échanges, pièces placées. |
| `puzzle_counters` | compteurs du monde, **répartis sur 16 lignes** pour éviter que des milliers d'échanges par seconde fassent la queue sur une seule ligne. |
| `puzzle_moves` | journal de chaque échange (qui, quels emplacements, quelles pièces, verrouillage, payé ou gratuit). |

Toutes les tables ont la sécurité par ligne activée et sont **fermées** au navigateur (`anon`/`authenticated`) ; toutes les fonctions `px_puzzle_*` sont réservées au serveur ; les clés étrangères ont leurs index (les tests existants du dépôt le vérifient).

## 5. Secret et anti-triche — ce qui est protégé, et ce qui ne peut pas l'être

**Ce que le navigateur ne reçoit jamais** : la clé, la place d'une pièce, l'adresse de la bonne case, la couleur d'une pièce mal placée. Il reçoit des identifiants de pièces (d'apparence aléatoire), un verrou « à sa place : oui/non », des formes, et des images **en gris**. Un test de navigateur vérifie qu'aucun champ des réponses ne s'appelle « home/belong/target/answer/correct » et que la clé n'apparaît nulle part.

**Les formes ne trahissent pas la place** : les petits décalages de chaque bord viennent d'un condensé MD5 de la clé secrète et de la position du bord. Sans la clé, on ne peut pas retrouver la place d'une pièce à partir de sa forme.

**Ce qui reste vrai, honnêtement :**

1. **Les formes aident, comme dans un vrai puzzle** : un tenon doit rencontrer un creux de même courbe. Un programme peut donc retrouver quelles pièces vont côte à côte. C'est une propriété du jeu, pas une faille ; elle ne donne pas la position absolue.
2. **Un programme de vision peut résoudre un puzzle d'images en gris** (c'est un problème classique). On ne peut pas l'empêcher. Ce qui limite l'avantage : **le budget de coups**. Même avec la solution complète, un tricheur ne peut jouer que ses coups du jour (un échange place au plus deux pièces), plus ce qu'il aura acheté. La vraie défense est donc économique et statistique (limites de débit, e-mail confirmé, journal de tous les coups pour repérer les comptes anormaux), pas cryptographique.
3. **La clé n'est pas un chiffrement qui résiste à qui l'aurait** : elle sert à ne pas mettre la réponse dans les données envoyées. Elle ne doit jamais sortir du serveur ni de la base.

## 6. Les pièces et la fresque

* **Taille** : 16 × 16 pixels d'art par pièce (réglable ; 12 est possible, voir « décisions »). Une pièce est affichée avec ses tenons, qui dépassent d'environ 35 % de son côté.
* **Fresque du prototype** : 2 048 × 1 280 pixels = 10 240 pièces (8 × 5 blocs). Le fichier (`assets/puzzle/fresco.png`, 618 Ko) est **la réponse** : il est volontairement hors de `public/`, lu seulement par le serveur.
* **Outil d'analyse des pièces faibles** (inclus dans `make-fresco.mjs`) : compte les pièces **uniformes** (une seule couleur), **plates** (très peu de contraste, aucun contour) et **jumelles** (identiques à une autre). Résultat actuel : **0 uniforme, 3 plates (0,03 %), 0 jumelle** sur 10 240 ; contraste médian 30, 5ᵉ centile 17. Un planisphère est surtout de l'océan (70 % de la surface) : pour qu'aucune pièce de mer ne soit unie, la mer porte des courbes de profondeur, une houle dont la direction tourne lentement, un quadrillage fin tous les 10 degrés (comme une carte marine), des bateaux, des baleines, des icebergs, un serpent de mer, des atolls et des roses des vents ; les terres portent des dunes, des champs rayés, des forêts d'arbres dessinés un à un. Les pièces de mer restent cependant **les plus difficiles à placer** (c'est la nature d'un puzzle d'océan) : les contours des pièces et la continuité de la houle et du quadrillage servent d'indices.

## 7. Mesures du prototype (machine de développement, base locale)

*À prendre comme des ordres de grandeur : la base locale tourne avec `fsync=off` (pas d'écriture durable), sans latence réseau. Elles servent à repérer ce qui est cher, pas à promettre des performances.*

| Mesure | Valeur |
|---|---|
| Création d'un bloc (256 emplacements, 3 permutations par emplacement) | ≈ 11 ms |
| Un échange complet, un seul joueur à la fois | **0,64 ms** |
| Échanges simultanés (32 connexions, blocs partagés aux bords) | **≈ 5 700 échanges/s**, 0 erreur, 0 perte |
| Lecture/verrou seul, 32 connexions | ≈ 9 500 appels/s |
| Une ligne de bloc / une ligne de journal | 1 328 octets / 88 octets |
| Fresque (PNG à palette) | 0,242 octet par pixel d'art, soit ≈ 62 octets par pièce |
| Planche d'un bloc (WebP sans perte, 256 pièces en gris) | ≈ 53 Ko, ≈ 125 ms de fabrication (première demande) |
| Image d'ensemble (10 240 pièces, 512 × 320 px, WebP avec perte) | ≈ 52 Ko |

## 8. Passage à l'échelle — scénarios

Hypothèses (à vérifier en phase 3) : pièces de 16 px (256 px d'art par pièce) ; fresque 0,242 octet/pixel (la vraie fresque, plus détaillée, pèsera plus : prévoir ×2 à ×4) ; état 5,2 octets par emplacement ; un journal de 88 octets + index ≈ 130 octets par échange ; il faut **au moins la moitié du nombre de pièces en échanges** pour finir (chaque échange en place au plus 2).

| Pièces | Grille | Fresque (px d'art) | Fresque PNG (×1 à ×4) | État (si tout est ouvert) | Échanges minimum pour finir | Journal correspondant |
|---:|---|---:|---:|---:|---:|---:|
| 10 240 *(prototype)* | 128 × 80 | 2,6 M | 0,6 Mo | 53 Ko | ≈ 5 100 | 0,7 Mo |
| 1 M | ≈ 1 265 × 790 | 256 M | 55–220 Mo | 5 Mo | 500 k | 65 Mo |
| 5 M | ≈ 2 830 × 1 770 | 1,3 G | 0,3–1,1 Go | 26 Mo | 2,5 M | 325 Mo |
| 10 M | ≈ 4 000 × 2 500 | 2,6 G | 0,5–2,2 Go | 52 Mo | 5 M | 650 Mo |
| 20 M | ≈ 5 660 × 3 530 | 5,1 G | 1,1–4,4 Go | 104 Mo | 10 M | 1,3 Go |
| **100 M** | **12 649 × 7 906** | **25,6 G** | **5,5–22 Go** | **520 Mo** | **50 M** | **6,5 Go** |

Ce qui compte vraiment :

* **La base n'est pas le problème** : même à 100 M, l'état tient dans la mémoire d'un petit serveur, et l'échange est une opération de moins d'une milliseconde. Le débit d'une communauté qui jouerait des millions de coups par jour reste très inférieur à ce que la base mesure déjà.
* **Le coût qui monte, c'est la diffusion d'images** : un écran de jeu charge ≈ 12 planches (≈ 0,6 Mo). Avec 100 000 joueurs actifs par jour et 20 écrans chacun, cela fait de l'ordre de **1 To par jour** de transfert (réduit par le cache du navigateur et du CDN, car chaque planche versionnée est immuable). À étudier en phase 3 : planches plus légères (palette), résolution adaptée au zoom, mise en cache longue des zones calmes.
* **La fabrication de la fresque à 100 M n'est plus un fichier unique** : 25,6 milliards de pixels ne tiennent pas en mémoire. Il faudra une pyramide de tuiles préparées à l'avance (24 000 à 98 000 tuiles au niveau le plus fin) et un stockage objet. C'est le gros chantier de la phase 4, avec la production artistique de l'image elle-même.
* **L'événement ne se terminera probablement jamais à 100 M** : il faut au minimum 50 millions d'échanges *réussis*. Il faut le dire clairement aux joueurs et prévoir une date de fin / des étapes (régions complétées) plutôt qu'une promesse de complétion.

## 9. Points ouverts — décisions qui appartiennent au propriétaire

1. **Taille d'une pièce** : 16 px (actuel, plus lisible) ou 12 px (fresque plus petite, pièces plus nombreuses pour la même image).
2. **Aide des formes** : l'accepter (comme un vrai puzzle) ou la neutraliser (formes identiques pour toutes les pièces, le jeu devient beaucoup plus dur).
3. **Liste des monuments par pays** (palier 1 : ≈ 60 incontournables ; palier 2 : ≈ 300 ; palier 3 : des milliers) — à valider pays par pays. Attention aux **droits d'auteur** de certaines œuvres récentes et à la « liberté de panorama », variable selon les pays : relecture par un avocat avant publication.
4. **Nom et nom de domaine** du puzzle (aujourd'hui : « Le Puzzle du Monde » sur le site Hieropix).
5. **Date de fin de l'événement**, et ce qu'on promet.
6. **Politique d'achat de coups** (paliers 5/10/25/60/175/400 coups pour 2,99/4,99/9,99/19,99/49,99/99,99 €, configurables en administration) : cadre juridique des jeux et achats virtuels, TVA, remboursements, mineurs. **À faire relire par un juriste.**
7. **Marque « Pix »** et identité de l'exploitant (voir `docs/LAUNCH_CHECKLIST.md`).
