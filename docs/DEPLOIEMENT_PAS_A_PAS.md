# Mettre le site en ligne en mode TEST, pas à pas

À suivre dans l'ordre, environ **1 h 30 à 2 h**. Tout se fait en **mode test** : aucune vraie carte bancaire, aucun vrai paiement.
Les étapes 1 à 3 créent trois comptes gratuits (l'étape 2, Stripe, peut attendre) (Supabase pour la base de données et les comptes des visiteurs, Stripe pour le
paiement, Vercel pour héberger le site). L'étape 4 les relie, l'étape 5 vérifie que tout marche.

> **Règle d'or :** les clés et mots de passe vont dans un fichier de notes privé (ou un gestionnaire de mots de passe), et dans les
> pages de réglages de Supabase / Stripe / Vercel. **Jamais** dans le chat avec moi, ni dans GitHub, ni dans un fichier du dépôt.
> Les écrans de ces services changent parfois d'apparence : si un libellé est un peu différent, cherchez le mot-clé indiqué en gras.

**À savoir avant de commencer**
- Le compte gratuit de **Vercel (Hobby)** est réservé à un usage personnel et non commercial : parfait pour ce test, mais il faudra passer au
  forfait payant (Pro) pour le vrai lancement.
- Le projet gratuit de **Supabase** se met en pause après une semaine sans activité (on le relance d'un clic) et n'a pas de sauvegarde
  point-dans-le-temps : parfait pour le test, forfait payant conseillé au lancement.
- Rien de ce que vous allez créer ne coûte quoi que ce soit pour l'instant.

---

## Étape 0 : préparer (5 min)

1. Ouvrez un fichier de notes privé. Vous y collerez au fur et à mesure : le mot de passe de la base, trois clés Supabase, la clé Stripe,
   le secret du webhook, et les deux secrets que nous générerons.
2. Ouvrez votre Codespace (comme d'habitude) et mettez-le à jour :
   ```bash
   git pull origin claude/funny-bell-k7v5xf
   ```
3. Générez deux secrets au hasard (deux commandes, deux résultats à noter, l'un pour `RATE_LIMIT_SALT`, l'autre pour `CRON_SECRET`) :
   ```bash
   openssl rand -hex 32
   ```
   ```bash
   openssl rand -hex 32
   ```

---

## Étape 1 : Supabase, la base de données et les comptes (30 min)

Supabase fait trois choses pour nous : il garde **les données** (parcelles, commandes), il gère **les comptes** des visiteurs (inscription, connexion) et il
range **les images**. À la fin de cette étape, vous aurez noté **7 informations** dans votre fichier de notes (la liste est en bas).

### 1A. Créer le compte et le projet

*(Si vous avez déjà un projet Supabase, passez à 1B. Votre projet actuel s'appelle peut-être déjà `pixelworld-test` : gardez-le.)*

1. Ouvrez **https://supabase.com**.
2. En haut à droite, cliquez sur **Sign in** puis sur **Continue with GitHub**. GitHub vous demande d'autoriser Supabase : cliquez sur **Authorize supabase**.
3. Si Supabase vous demande de créer une **organisation** : **Name** = `Hieropix`, **Type** = `Personal`, **Plan** = `Free`, puis **Create organization**.
4. Cliquez sur le bouton vert **New project**.
5. Remplissez le formulaire :
   - **Organization** : celle que vous venez de créer (déjà sélectionnée).
   - **Project name** : `pixelworld-test`
   - **Database Password** : cliquez sur **Generate a password**. Un mot de passe apparaît.
     **Avant de continuer, copiez-le dans votre fichier de notes** (ligne « Mot de passe de la base »). Supabase ne le remontrera plus jamais.
     Vérifiez qu'il ne contient **que des lettres et des chiffres**. S'il contient des symboles comme `@ / : # ? %`, cliquez de nouveau sur **Generate a password** jusqu'à en obtenir un sans symbole.
   - **Region** : ouvrez la liste et choisissez **Europe (Frankfurt)**, ou la ville d'Europe la plus proche de chez vous.
   - Laissez **toutes les autres options** comme elles sont (ne cochez et ne décochez rien).
6. Cliquez sur **Create new project**.
7. Attendez 1 à 2 minutes : une page de chargement s'affiche, puis le tableau de bord du projet. Quand vous voyez le menu à gauche avec « Table Editor », « SQL Editor »,
   etc., c'est prêt.

### 1B. Noter l'adresse du projet et la clé publique

1. En haut de la page, cliquez sur le bouton **Connect**. Une fenêtre « Connect to your project » s'ouvre (celle de votre capture), avec cinq onglets : *Framework, Server, Direct, ORM, MCP*.
2. Restez sur l'onglet **Framework**. **Ne changez rien** à « Framework », « Variant » ni « Shadcn », et n'exécutez aucune commande de cet écran (il est fait pour des développeurs qui partent de zéro).
3. En bas à droite, la zone avec les onglets `.env.local`, `page.tsx`… : restez sur **`.env.local`**. Elle contient deux lignes :
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx
   ```
   Les lignes sont coupées à droite : faites défiler la zone vers la droite, ou passez la souris dessus pour faire apparaître un bouton **Copy**.
4. Dans votre fichier de notes, écrivez :
   - ligne **« Project URL »** : ce qui vient **après** `NEXT_PUBLIC_SUPABASE_URL=` (c'est une adresse qui commence par `https://` et se termine par `.supabase.co`)
   - ligne **« Clé publique »** : ce qui vient **après** `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` (elle commence par `sb_publishable_`)
5. **Attention aux noms** : Supabase l'appelle « PUBLISHABLE_KEY », notre site l'appelle **`NEXT_PUBLIC_SUPABASE_ANON_KEY`**. C'est la même chose. Sur Vercel (étape 3), la valeur de cette « clé publique » ira dans la variable nommée `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
6. Notez aussi **l'identifiant du projet** : ce sont les lettres entre `https://` et `.supabase.co` dans le Project URL (votre capture montre `wrpemamvpcsgrapwukzj`). Ligne **« Identifiant du projet »**.

Ces deux valeurs ne sont **pas secrètes** (le navigateur des visiteurs les utilise).

### 1C. Noter la clé secrète

1. Fermez la fenêtre « Connect » (croix en haut à droite ou touche Échap).
2. En bas du menu de gauche, cliquez sur la **roue dentée « Project Settings »**.
3. Dans le menu qui s'ouvre, cliquez sur **API Keys**.
4. Vous voyez des onglets : gardez celui des clés récentes (**« Publishable and secret API keys »**). Descendez jusqu'à la section **Secret keys**. Une clé nommée **`default`** y est listée, masquée.
5. Cliquez sur l'icône **œil** (ou **Reveal**), puis sur **Copy**. Elle commence par **`sb_secret_`**.
6. Dans votre fichier de notes, ligne **« Clé secrète (SECRET !) »** : collez-la. Elle ira dans la variable `SUPABASE_SERVICE_ROLE_KEY` de Vercel.
   **Cette clé donne tous les droits sur vos données : ne la collez jamais dans le chat, dans GitHub, ni dans une capture d'écran.**
7. *Si vous ne voyez pas cette page* ou qu'elle n'a pas de « Secret keys » : cherchez un onglet **« Legacy API keys »** ; il contient une clé **`service_role`** (longue, commence par `eyJ`) qu'on utilise de la même façon.

### 1D. Noter les deux adresses de connexion à la base

1. Cliquez de nouveau sur **Connect** (en haut de la page).
2. Cliquez sur le **troisième onglet** : **Direct — Connection string**.
3. Vous voyez des adresses de connexion, ou une liste de choix (« Method »). Il y en a trois sortes. Il nous en faut **deux** :
   - **Session pooler** → se termine par `:5432/postgres`
   - **Transaction pooler** → se termine par `:6543/postgres`
   (La troisième, « Direct connection », ne marche pas depuis votre Codespace : ignorez-la.)
4. Pour chacune des deux : copiez l'adresse. Elle ressemble à :
   ```
   postgresql://postgres.xxxxxxxx:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
   ```
5. **Dans votre fichier de notes** (pas dans Supabase), remplacez `[YOUR-PASSWORD]` par le mot de passe de la base noté en 1A. **Supprimez aussi les crochets** `[` et `]`.
   Exemple : si le mot de passe est `Ab12Cd34`, l'adresse devient `postgresql://postgres.xxxxxxxx:Ab12Cd34@aws-0-…`.
6. Écrivez-les sur deux lignes : **« Adresse Session pooler »** et **« Adresse Transaction pooler »**.
7. **Ne rajoutez rien à la fin** de ces adresses (pas de `?sslmode=…`).
8. Si vous avez perdu le mot de passe : **Project Settings** (roue dentée) → **Database** → **Reset database password** → choisissez-en un (lettres et chiffres uniquement), notez-le.

### 1E. Créer le dossier privé des images

1. Dans votre **Codespace**, ouvrez un terminal et affichez le fichier :
   ```bash
   cat supabase/storage.sql
   ```
2. Sélectionnez tout le texte affiché et copiez-le.
3. Dans Supabase, menu de gauche : **SQL Editor** (icône `>_`).
4. Cliquez sur **New query** (ou sur le **+**). Une page blanche s'ouvre. Collez le texte.
5. Cliquez sur **Run** (en bas à droite de l'éditeur ; ou touches Ctrl + Entrée).
6. En bas, le résultat doit dire **« Success. No rows returned »**. (Si Supabase affiche une fenêtre d'avertissement, lisez-la : ce script ne supprime rien.)
7. Vérification : menu de gauche **Storage** → vous devez voir un dossier (bucket) nommé **`pixel-world-creations`**, marqué **Private**.

### 1F. Installer les tables depuis le Codespace

1. Dans le Codespace, ouvrez un **nouveau terminal** (le **+** en haut à droite du panneau du terminal) pour ne pas arrêter votre site de développement.
2. Mettez le code à jour :
   ```bash
   git pull origin claude/funny-bell-k7v5xf
   ```
3. Préparez la commande **dans votre fichier de notes**, jamais directement dans le terminal : copiez la ligne ci-dessous et remplacez `ADRESSE_SESSION_POOLER` par votre **« Adresse Session pooler »** (celle qui se termine par `:5432/postgres`, avec le mot de passe déjà dedans). **Gardez les apostrophes** autour.
   ```bash
   DATABASE_URL='ADRESSE_SESSION_POOLER' node scripts/migrate.mjs
   ```
4. Collez la ligne complète dans le terminal et appuyez sur Entrée. Ça prend 10 à 30 secondes.
   **Autre façon**, si vous avez un fichier `.env.production.local` avec la ligne `DATABASE_URL=…` : `node scripts/migrate.mjs --env .env.production.local`. La première ligne affichée donne la base visée : elle doit être `aws-…pooler.supabase.com (managed, over TLS)`, **pas** `127.0.0.1 (on this machine)` (la base locale du Codespace). N'utilisez pas `node --env-file=…` : il ne remplace pas la variable `DATABASE_URL` que le Codespace possède déjà, et les migrations partent alors dans la mauvaise base.
5. Résultat attendu : **15 lignes** qui commencent par `applying 2026…` et finissent par `… ok`. La première est `20261029000001_core_schema.sql … ok`, la dernière
   `20261029000015_water_parcels.sql … ok`.
6. Vérification : dans Supabase, menu **Table Editor** → vous devez voir des tables (`parcels`, `orders`, `profiles`, `app_settings`…).
7. Si vous relancez la commande, elle n'applique plus rien : c'est normal et sans danger.

**Si la commande affiche une erreur :**

| Message | Ce que ça veut dire | Quoi faire |
|---|---|---|
| `password authentication failed` | mot de passe faux ou mal recopié | refaites 1D point 5 (ou réinitialisez le mot de passe, 1D point 8) |
| `ENOTFOUND` ou `getaddrinfo` | adresse mal recopiée | recopiez-la depuis « Connect » → « Direct » |
| `timeout`, `ECONNREFUSED`, `ENETUNREACH` | vous avez pris « Direct connection » | prenez bien l'adresse **Session pooler** (`:5432`) |
| `Tenant or user not found` | l'identifiant devant `:` est faux | l'adresse doit commencer par `postgresql://postgres.` suivi de l'identifiant du projet |
| autre erreur (par exemple `permission denied` ou `extension`) | c'est le **premier vrai essai** sur un Supabase | copiez **tout le message** (il ne contient aucun mot de passe) et envoyez-le-moi |

### 1G. Régler les comptes des visiteurs

1. Menu de gauche : **Authentication**.
2. Dans la colonne de gauche de cette page, rubrique **Configuration** : cliquez sur **Sign In / Providers**.
3. Cliquez sur la ligne **Email**. Vérifiez que **Enable Email provider** est activé, et que **Confirm email** est **activé**. Si un réglage **Minimum password length** est proposé, mettez **10**. Cliquez sur **Save**.
4. Les autres lignes (Google, etc.) : laissez-les telles quelles, vous n'en avez pas besoin pour le test.
5. **Ne touchez pas encore à « URL Configuration »** : on s'en occupe à l'étape 4, quand le site aura son adresse.

### Ce que vous devez avoir dans vos notes à la fin de l'étape 1

| # | Ligne de vos notes | Où elle servira |
|---|---|---|
| 1 | Mot de passe de la base | (déjà dans les adresses 6 et 7) |
| 2 | Project URL (`https://….supabase.co`) | Vercel : `NEXT_PUBLIC_SUPABASE_URL` |
| 3 | Clé publique (`sb_publishable_…`) | Vercel : `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| 4 | Clé secrète (`sb_secret_…`) | Vercel : `SUPABASE_SERVICE_ROLE_KEY` |
| 5 | Identifiant du projet | (pour vérifier vos adresses) |
| 6 | Adresse Session pooler (`:5432`) | déjà utilisée pour installer les tables |
| 7 | Adresse Transaction pooler (`:6543`) | Vercel : `DATABASE_URL` |

> Les nouvelles clés (`sb_publishable_…`, `sb_secret_…`) devraient fonctionner avec ce site, mais je n'ai pas pu l'essayer sur un vrai projet. Si la connexion ou l'envoi d'images échoue plus tard,
> prenez les anciennes clés (onglet « Legacy API keys » : `anon` et `service_role`) et dites-moi l'erreur exacte.

---

## Étape 2 : Stripe, le paiement en mode test (15 min)

> **Cette étape peut se faire après les étapes 3 et 4.** Le site fonctionne sans Stripe (les achats sont alors désactivés, avec un message clair). Dans ce cas, passez directement à l'étape 3 et revenez ici ensuite, puis suivez « Ajouter Stripe après coup » en bas.

Stripe encaisse les paiements. **En mode test, personne ne paie rien** : on utilise de fausses cartes. À la fin de cette étape, vous aurez noté **1 information**
(la clé secrète de test). Le webhook (le message que Stripe envoie au site pour dire « c'est payé ») sera créé à l'étape 4, quand le site aura son adresse.

### 2A. Créer le compte

1. Ouvrez **https://stripe.com** et cliquez sur **Sign in** puis sur **Sign up** (ou **Start now**).
2. Remplissez : votre e-mail, votre nom complet, un mot de passe (notez-le), le **pays** (France). Cliquez sur **Create account**.
3. Stripe envoie un e-mail de confirmation : ouvrez-le et cliquez sur le lien de confirmation.
4. Stripe vous pose des questions sur votre activité, ou vous propose **Activate your account** / **Activer mon compte** : **ignorez-les toutes**, fermez la fenêtre ou cliquez sur
   **Skip** / **Plus tard** / la croix. Ne donnez ni pièce d'identité, ni compte bancaire : ce n'est utile que pour de vrais paiements, que nous ne faisons pas.

### 2B. S'assurer d'être en mode test

1. Regardez **en haut de la page du tableau de bord**. Vous devez voir un repère « **Test mode** » / « **Mode test** » (souvent un bandeau ou un interrupteur orange), ou le mot **Sandbox**.
2. S'il y a un **interrupteur** « Test mode » : mettez-le sur **activé**.
3. S'il y a, en haut à gauche, un **menu déroulant avec le nom de votre compte** : ouvrez-le et choisissez l'environnement **Sandbox** (ou « Test »), s'il y en a un. Si aucun n'existe, créez-en un en cliquant sur **Create sandbox** (nom : `pixelworld-test`).
4. Dans tous les cas, le critère décisif sera la clé à l'étape 2D : elle doit commencer par **`sk_test_`**.

### 2C. Donner un nom au compte (évite une erreur au premier paiement)

1. Cliquez sur la **roue dentée « Settings »** en haut à droite (ou utilisez la barre de recherche en haut et tapez `Business details`).
2. Cherchez **Business details** (ou **Public details** / **Public business name**) et, si le nom est vide, écrivez **`Hieropix`**. Cliquez sur **Save**.

### 2D. Noter la clé secrète de test

1. Dans la barre de recherche en haut de la page, tapez **`API keys`** et cliquez sur le résultat. (Sinon : **Developers** en bas du menu de gauche, puis l'onglet **API keys**.)
2. Vous voyez deux clés :
   - **Publishable key** (`pk_test_…`) : **vous n'en avez pas besoin**.
   - **Secret key** (`sk_test_…`), masquée : cliquez sur **Reveal test key** (ou l'icône œil), puis sur **Copy**.
3. **Vérifiez le début de la clé** :
   - `sk_test_…` ou `rk_test_…` : parfait.
   - `sk_live_…` : **arrêtez-vous**, vous n'êtes pas en mode test. Revenez à 2B, et dites-le-moi si vous n'y arrivez pas.
4. Dans votre fichier de notes, ligne **« Clé secrète Stripe (SECRET !) »** : collez-la. Elle ira dans `STRIPE_SECRET_KEY` sur Vercel. **Ne la collez jamais dans le chat ni dans GitHub.**

### 2E. Moyens de paiement

1. Barre de recherche : tapez **`Payment methods`** et ouvrez **Settings → Payment methods** (« Moyens de paiement »).
2. Vérifiez que **Cards** (cartes bancaires) est **activé**. C'est le seul dont nous avons besoin. Ne changez rien d'autre.

### Ce que vous devez avoir dans vos notes à la fin de l'étape 2

| # | Ligne | Servira pour (Vercel) |
|---|---|---|
| 8 | Clé secrète Stripe (`sk_test_…`) | `STRIPE_SECRET_KEY` |

---

## Étape 3 : Vercel, l'hébergement (30 min)

Vercel met le site en ligne : il récupère le code sur GitHub, le construit et lui donne une adresse. **Stripe n'est pas nécessaire pour cette étape** : sans lui, le site
fonctionne mais les achats sont désactivés (les visiteurs voient « Les paiements ne sont pas encore disponibles. »). Vous ajouterez Stripe après coup.

### 3A. Dire à GitHub quelle branche contient le site

Le dépôt a une branche `main` (presque vide) et la branche `claude/funny-bell-k7v5xf` (tout le site). Vercel déploie la **branche par défaut** : on la change.

1. Ouvrez **https://github.com/Pommefrite12/pxworld**.
2. Cliquez sur l'onglet **Settings** (en haut du dépôt, tout à droite).
3. Dans le menu de gauche, tout en haut, cliquez sur **General**. *(Ce réglage n'est plus dans « Branches » : cette page ne parle que des règles de protection.)*
4. **Descendez** dans la page jusqu'à la section **Default branch**. Elle affiche `main` avec, à droite, une icône à deux flèches **⇄** (« Switch to another branch »).
5. Cliquez sur **⇄**, choisissez **`claude/funny-bell-k7v5xf`** dans la liste, puis cliquez sur **Update**.
6. GitHub demande confirmation : cliquez sur **I understand, update the default branch**.
7. Vérification : la section affiche maintenant **`claude/funny-bell-k7v5xf`**.

*Si vous ne trouvez vraiment pas cette section :* ne perdez pas de temps, passez à 3B. À l'étape 3C, après l'import, vous réglerez la branche directement dans Vercel
(**Settings → Environments → Production → Branch Tracking**), et dites-moi où vous en êtes.

### 3B. Créer le compte Vercel

1. Ouvrez **https://vercel.com** et cliquez sur **Sign Up**.
2. Choisissez le plan **Hobby** (personnel, gratuit) si on vous le demande, et un nom (le vôtre).
3. Cliquez sur **Continue with GitHub**, puis **Authorize Vercel**. Si Vercel demande de vérifier votre téléphone, faites-le.

### 3C. Importer le dépôt

1. Sur le tableau de bord, en haut à droite : **Add New…** puis **Project**.
2. Dans « **Import Git Repository** », trouvez **pxworld**.
   - Il n'apparaît pas ? Cliquez sur **Adjust GitHub App Permissions**, sur GitHub choisissez **Only select repositories**, ajoutez `pxworld`, **Save**, puis revenez sur Vercel.
3. Cliquez sur **Import** à droite de `pxworld`.
4. Page « **Configure Project** » :
   - **Project Name** : `pixelworld-test`
   - **Framework Preset** : doit afficher **Next.js** (automatique).
   - **Root Directory** : laissez `./`.
   - Ne touchez pas à « Build and Output Settings ».
5. **Ne cliquez pas encore sur Deploy.** Cliquez d'abord sur **Environment Variables** pour déplier la section (étape suivante).

### 3D. Remplir les variables d'environnement

Pour **chacune** des 7 lignes du tableau : cliquez dans **Key**, tapez le nom ; cliquez dans **Value**, collez la valeur depuis vos notes ; cliquez sur **Add**.
Sans guillemets, sans espace avant ou après. *(Pas encore faits à l'étape 0 : les deux secrets se génèrent dans le terminal du Codespace avec `openssl rand -hex 32`, deux fois, une valeur chacun.)*

| Key (nom exact) | Value (depuis vos notes) | **Type** |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://pixelworld-test.vercel.app` (https, **sans `/` à la fin**) | **Config** |
| `DATABASE_URL` | votre **Adresse Transaction pooler** (celle en `:6543`, avec le mot de passe) | **Secret** |
| `NEXT_PUBLIC_SUPABASE_URL` | votre **Project URL** | **Config** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | votre **clé publique** (`sb_publishable_…`) | **Config** |
| `SUPABASE_SERVICE_ROLE_KEY` | votre **clé secrète** (`sb_secret_…`) | **Secret** |
| `RATE_LIMIT_SALT` | le premier secret généré par `openssl rand -hex 32` | **Secret** |
| `CRON_SECRET` | le second secret généré | **Secret** |

**Le « Type » de chaque variable compte.** Sur Vercel, chaque variable a un **Type**, à choisir en la créant :
- **Secret** : valeur secrète, illisible une fois enregistrée. À utiliser pour les mots de passe, clés et jetons.
- **Config** : valeur ordinaire, qu'on peut relire.

Les trois variables dont le nom commence par **`NEXT_PUBLIC_`** sont envoyées à tous les navigateurs **par conception** : elles doivent être de type **Config**. Vercel refuse d'enregistrer
une variable `NEXT_PUBLIC_…` de type Secret (message rouge « Remove the public framework prefix… », bouton **Save** bloqué). Si cela vous arrive : **un Secret enregistré ne peut plus devenir Config**,
donc supprimez la variable (⋯ → **Remove**) et recréez-la en choisissant **Config**.

**Les fautes de collage les plus fréquentes** (le build échoue alors avec « Invalid environment configuration ») :
- coller **la ligne entière** `NEXT_PUBLIC_SUPABASE_URL=https://…` : dans **Value**, il ne faut que ce qui vient **après** le `=` (ici `https://xxxx.supabase.co`) ;
- mettre des **guillemets** autour de la valeur, ou laisser une **espace** ou un retour à la ligne avant ou après ;
- laisser `[YOUR-PASSWORD]` (**crochets compris**) dans l'adresse de la base au lieu du vrai mot de passe ;
- **intervertir** la clé publique et la clé secrète de Supabase.

**Vérificateur facultatif, avant de cliquer sur Deploy** (vos valeurs ne quittent pas votre Codespace) : créez un fichier `.env.production.local` (il est ignoré par git) avec vos 7 lignes
`NOM=valeur`, puis lancez la commande suivante. Elle nomme chaque variable douteuse sans jamais afficher sa valeur. **Supprimez ensuite le fichier** (`rm .env.production.local`).
```bash
npx tsx scripts/check-env.mts .env.production.local
```
Deux avertissements sont normaux tant que Stripe n'est pas configuré : `STRIPE_SECRET_KEY` et `NEXT_PUBLIC_OPERATOR_*`.

**Le même vérificateur peut aussi interroger Supabase et la base de données** (rien n'est écrit : il demande seulement « acceptez-vous cette clé ? ») : ajoutez `--online`.
Il dit si Supabase **accepte** la clé publique et la clé secrète, si le dossier des images existe, si les inscriptions sont ouvertes, et si la base répond avec toutes ses migrations (21 à ce jour).
```bash
npx tsx scripts/check-env.mts .env.production.local --online
```
C'est le moyen d'éviter un aller-retour de 5 minutes avec Vercel à chaque faute de copie.

**À ne pas ajouter :** `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` (plus tard, quand Stripe sera prêt), ni `DEV_AUTH`, `STRIPE_MOCK`, `NEXT_PUBLIC_WORLD_END_AT`.

### 3E. Déployer

1. Cliquez sur **Deploy**. Vercel construit le site : 3 à 5 minutes, avec un journal qui défile.
2. Quand l'écran « **Congratulations!** » apparaît, cliquez sur **Continue to Dashboard**.
3. Si le déploiement échoue (écran rouge, « Build Failed ») : ouvrez **Build Logs**, copiez les **20 dernières lignes** et envoyez-les-moi (elles ne contiennent pas de clé).
4. **L'adresse réelle du site. Ne la devinez jamais** : `pixelworld-test.vercel.app` n'est que l'adresse *souhaitée*. Si le nom est déjà pris par quelqu'un d'autre, Vercel ajoute des lettres à la vôtre
   (et `pixelworld-test.vercel.app` est alors le site d'un inconnu : 404 partout). Cliquez sur **Visit** et **copiez l'adresse affichée dans la barre du navigateur** : c'est elle qu'il faut mettre
   dans `NEXT_PUBLIC_SITE_URL`, à l'étape 4 (Supabase), dans la commande de contrôle de l'étape 5 et dans le webhook Stripe de l'étape 6. Test rapide : `<votre adresse>/api/stats` doit afficher des chiffres (`{"totalPixels":308046591,…}`).
   Repérez l'adresse : dans le tableau de bord du projet, section **Domains**, repérez l'adresse **courte** qui se termine par `.vercel.app` (par exemple `pixelworld-test.vercel.app`). Ce n'est **pas** celle avec des lettres aléatoires au milieu.
5. Si cette adresse **n'est pas exactement** celle de `NEXT_PUBLIC_SITE_URL` : **Settings → Environment Variables**, cliquez sur les trois points de `NEXT_PUBLIC_SITE_URL` → **Edit**, corrigez, **Save** ; puis **Deployments**, les trois points du dernier déploiement → **Redeploy** → **Redeploy**. Attendez 3 minutes.
6. Cliquez sur **Visit** : la carte du monde doit s'afficher (10 secondes la première fois).

### Région des fonctions Vercel (déjà réglée)

Chaque affichage de la carte fait des allers-retours entre les fonctions Vercel et votre base Supabase. Si les deux sont sur des continents différents, chacun coûte ~100 ms de plus. Votre base est à **Francfort** (`aws-1-eu-central-1` dans l'adresse), donc `vercel.json` demande les fonctions à Francfort : `"regions": ["fra1"]`. Si un jour votre projet Supabase est ailleurs, remplacez `fra1` par la région Vercel voisine (par exemple `iad1` pour `us-east-1`, `lhr1` pour `eu-west-2`, `cdg1` pour `eu-west-3`). Le site écrit un avertissement `VERCEL_REGION` dans les journaux au démarrage si les deux sont éloignés.

### 3F. Version de Node.js

1. **Settings → General**, descendez jusqu'à **Node.js Version**.
2. Si ce n'est pas **22.x**, choisissez-le et cliquez sur **Save** (puis **Redeploy** comme en 3E point 5).

---

## Étape 4 : dire à Supabase l'adresse du site (5 min)

Sans cela, le lien de confirmation reçu par e-mail ne ramènerait pas vers votre site.

1. Dans **Supabase**, menu de gauche : **Authentication**.
2. Rubrique « Configuration » : cliquez sur **URL Configuration**.
3. **Site URL** : effacez ce qui est écrit, tapez l'adresse du site : `https://pixelworld-test.vercel.app` (celle de l'étape 3E point 4). Cliquez sur **Save changes**.
4. **Redirect URLs** : cliquez sur **Add URL**, tapez `https://pixelworld-test.vercel.app/auth/callback`, validez. Cliquez de nouveau sur **Add URL**,
   tapez `https://pixelworld-test.vercel.app/**` (avec les deux étoiles), validez. Cliquez sur **Save** si le bouton apparaît.

---

## Étape 5 : vérifier le site, sans Stripe (20 min)

1. **Le contrôle automatique.** Dans un terminal du Codespace :
   ```bash
   node scripts/smoke.mjs https://pixelworld-test.vercel.app
   ```
   Résultat attendu : `50/50 checks passed`. S'il y a des `FAIL`, copiez les lignes et envoyez-les-moi.
2. **Ouvrez le site** : la carte s'affiche. Essayez le changement de langue (anglais / français).
3. **Créez votre compte** : bouton **Sign in** → **Sign up**, avec votre vrai e-mail, un nom, un mot de passe d'au moins 10 caractères. Ouvrez l'e-mail reçu et cliquez sur le lien de
   confirmation : vous revenez sur le site, connecté. *(Le service d'e-mails gratuit de Supabase limite à quelques messages par heure : si rien n'arrive, patientez ; regardez les spams.)*
4. **Devenez administrateur.** Supabase → **SQL Editor** → **New query**, collez ceci en remplaçant l'adresse par **celle de votre compte**, puis **Run** :
   ```sql
   insert into public.admin_roles (user_id, role) select id, 'admin' from auth.users where email = 'vous@exemple.fr';
   ```
   Résultat attendu : « Success. 1 row affected » (ou similaire). Rechargez le site : le menu de votre compte doit proposer **l'administration**.
5. **Les journaux.** Vercel → votre projet → **Logs**. Cherchez `[config]` : il doit y avoir deux avertissements (`STRIPE_SECRET_KEY` absent, identité du vendeur incomplète) et **aucun `error`**.

---

## Étape 6 : ajouter Stripe, quand vous pouvez (15 min + 10 min)

1. Faites l'**étape 2** (compte Stripe, mode test, clé secrète `sk_test_…`).
2. **Vercel** → votre projet → **Settings** → **Environment Variables** : ajoutez `STRIPE_SECRET_KEY` = votre clé `sk_test_…` (**Add**).
3. **Créer le webhook** (le message que Stripe envoie au site pour dire « c'est payé »). Dans Stripe : barre de recherche → **Webhooks** (ou **Developers → Webhooks**) → **Add endpoint**
   (ou **Create an event destination**) :
   - **Endpoint URL** : `https://pixelworld-test.vercel.app/api/stripe/webhook`
   - **Events** : cochez exactement ces 8 : `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`, `charge.refunded`,
     `charge.dispute.created`, `charge.dispute.closed`
   - Validez. Sur la page du webhook : **Signing secret** → **Reveal** → copiez la valeur qui commence par **`whsec_`**.
4. Dans **Vercel** → **Environment Variables** : ajoutez `STRIPE_WEBHOOK_SECRET` = cette valeur (**Add**).
5. **Redeploy** (Deployments → les trois points du dernier déploiement → **Redeploy**) et attendez 3 minutes.

---

## Étape 7 : l'achat de test (20 min)

1. Sur le site, cliquez sur **Laisser ma trace** / **Leave my trace**, choisissez une petite parcelle **sur la terre**, ajoutez une image, acceptez les conditions, **Payer**.
2. Sur la page de Stripe, carte **`4242 4242 4242 4242`**, une date future quelconque, un code CVC quelconque, un code postal quelconque.
3. Vous revenez sur le site : la commande doit passer à **Payée**. Dans **Administration → Modération**, approuvez la création ; la parcelle apparaît sur la carte.
   Dans Stripe → **Payments** : le paiement de test apparaît, en **EUR** (vous êtes en France).
4. **Une parcelle en mer** doit être refusée (« pas sur la terre »).
5. **Le prix en dollars**, sans VPN : dans Vercel, ajoutez `TEST_COUNTRY` = `US`, **Redeploy** ; le prix s'affiche en **$**. Refaites un achat de test : Stripe doit montrer **USD**.
   Puis **supprimez la variable `TEST_COUNTRY`** et **Redeploy** (elle ne fonctionne qu'avec une clé `sk_test_`).
6. Dans les **Logs** de Vercel, cherchez `[config]` (plus aucun `error` ni avertissement Stripe), puis `[alert]` et `[csp]` : à relire de temps en temps pendant la semaine de test.

---

## Étape 8 : retirer les anciennes variables du compte à rebours (si vous les aviez ajoutées)

Le compte à rebours « 365 jours pour sauver le monde » (le Protocole ZÉRO) a été **retiré du site**. Les variables `NEXT_PUBLIC_STORY_PREVIEW` et `NEXT_PUBLIC_WORLD_END_AT` ne servent plus à rien. Si vous les aviez ajoutées dans Vercel :

1. Vercel → projet → **Settings → Environment Variables**.
2. Pour chacune des deux : **⋯ → Remove**.
3. **Deployments → ⋯ → Redeploy** (ce n'est pas obligatoire : tant qu'elles existent, elles ne font rien ; le contrôle de configuration au démarrage les signale seulement par un avertissement « n'est plus utilisée »).

L'ouverture et la fermeture des ventes ne passent plus que par l'**édition** (étape 9b, dans `/admin/edition`).

## Étape 9 : habiller le site de test avec des comptes et des parcelles de démonstration (10 min)

Un site de test vide est triste à regarder. Un outil fabrique **50 comptes fictifs** (`demo_…`, adresses `demo-001@demo.invalid`…) et **une parcelle chacun**, grande, placée autour des grandes villes (sur la terre) ou, pour **une sur cinq, en pleine mer** (une parcelle d'eau, affichée en bleu),
avec **une image générée** (invaders en pixel art, plasmas, logos, rayures, mosaïques, paysages, icônes, mots). Il tourne dans le Codespace, jamais depuis le site.

**Ce que l'outil ne fait pas :** aucune commande, aucun paiement, aucune action de modération (donc ni faux chiffre d'affaires, ni faux historique). Les comptes n'ont pas de mot de passe connu : personne ne peut s'y connecter.
**Ce qu'il fait voir :** les compteurs publics du site (pixels acquis, parcelles, propriétaires, créations) **afficheront ces chiffres de démonstration** tant qu'ils existent.

**Il refuse de tourner (et ne touche à rien)** si : vous n'avez pas écrit `--i-know-this-is-a-test-site` ; l'environnement contient une clé Stripe **réelle** (`sk_live_…`, `rk_live_…`) ou `PAYMENTS_LIVE_ENABLED` ;
la base contient déjà un paiement réel ; ou l'identifiant du projet Supabase donné ne correspond pas à l'adresse du fichier d'environnement (protection contre le mauvais projet).

1. Dans le Codespace, ouvrez un **nouveau terminal**, puis mettez le code à jour : `git pull origin claude/funny-bell-k7v5xf`.
2. Créez le fichier `.env.production.local` comme à l'étape 3D (les mêmes lignes `NOM=valeur`, sans guillemets), s'il n'existe plus. Il faut au minimum ces trois lignes : `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` et `DATABASE_URL` (l'adresse Session pooler `:5432` convient).
3. Regardez d'abord où vous en êtes (rien n'est écrit) en remplaçant `VOTRE_ID_PROJET` par la ligne 5 de vos notes :
   ```bash
   npm run demo:status -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET
   ```
   Résultat attendu : `0 demonstration accounts, 0 demonstration parcels`.
4. Fabriquez les 50 comptes et parcelles (1 à 3 minutes ; chaque ligne affichée est une parcelle créée) :
   ```bash
   npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET
   ```
   Résultat attendu à la fin : `Done: 50 accounts created … 50 parcels created`. Relancer la commande ne double rien (elle ne complète que ce qui manque).
   **Pour ajouter des parcelles d'eau EN PLUS** (sans toucher à celles qui existent : la commande ne fait que compléter), par exemple 20 comptes de plus, chacun avec une parcelle en pleine mer, dans les océans et les mers du monde :
   ```bash
   npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --water 20
   ```
   Résultat attendu : `Done: 20 accounts created (50 already there), 20 parcels created (50 already there).`
   **Pour remplacer les 50 parcelles de démonstration par 100 parcelles d'illustration « patrimoine du monde »** (monuments, cultures, cuisines, musiques, découvertes, actualité : dessinées en **vrai pixel art** (gros pixels nets, fonds en paliers tramés, aucun lissage) enregistrées au **dixième de pixel (0,1 px)**, chacune à sa vraie place, **50 × 50 pixels au plus**, avec un titre et une phrase). Ce sont des **images d'illustration** : elles appartiennent à **un seul compte technique**, s'affichent **« Image d'illustration »** à la place d'un auteur, **sont recouvertes par tout achat qui les touche** (comme les empreintes gratuites), ne sont **comptées nulle part** (ni pixels vendus, ni propriétaires, ni créations) et **restent quand le site ouvre** : `demo:clear` ne les efface pas. **Il faut les migrations 24 et 25** (`node scripts/migrate.mjs --env .env.production.local` applique ce qui manque). Le titre et la phrase de chaque illustration s'affichent **dans la langue du visiteur** (français, anglais, espagnol, chinois ; la migration 25 stocke les traductions) : si les illustrations sont déjà en place, appliquez la migration puis relancez la commande `--set heritage` ci-dessous, qui ne double rien et ajoute seulement les traductions. Faites d'abord l'étape 6 ci-dessous (effacer l'ancien jeu de démonstration), puis :
   ```bash
   npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --set heritage
   ```
   Résultat attendu : `Done: 1 accounts created … 100 parcels created` (un seul compte, technique). Relancer ne double rien (et ne redessine pas : **pour remplacer des illustrations déjà en place par les versions plus fines**, faites d'abord `npm run demo:clear -- … --yes --illustrations`, puis la commande ci-dessus). À ces tailles, les parcelles ne sont que des points sur la vue du monde entier : zoomez sur Gizeh, Rome, Kyoto, Paris… pour voir les dessins. **Pour les retirer un jour** (inutile au lancement : elles restent) : `npm run demo:clear -- … --yes --illustrations`.
5. Rechargez le site avec **Ctrl+Maj+R** : sous une minute, la carte montre les parcelles habillées, et les compteurs affichent les chiffres de démonstration. Zoomez sur Paris, Londres, New York, Tokyo… : c'est là qu'elles se concentrent.
6. **Pour tout retirer** (comptes, parcelles, images, y compris dans le dossier privé de Supabase) :
   ```bash
   npm run demo:clear -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --yes
   ```
   Cela ne touche **jamais** aux vrais comptes ni aux vraies parcelles (seules les adresses `demo-…@demo.invalid` sont visées).
7. Supprimez le fichier d'environnement quand vous avez fini : `rm .env.production.local`.

> **À faire absolument avant le vrai lancement :** `npm run demo:clear` (étape 6), puis vérifier que `npm run demo:status` indique 0, pour que les compteurs publics ne montrent que de vrais chiffres.
> Je n'ai pu essayer la création de comptes par l'API d'administration de Supabase que sur une base locale, pas sur un vrai projet : si Supabase refuse un compte, le message est affiché tel quel (collez-le moi).
> Si c'est l'adresse `…@demo.invalid` qui est refusée, ajoutez `--email-domain exemple.test` (même option pour `demo:clear`).

## Étape 9a : tester le site avec ÉNORMÉMENT de parcelles (le mode « volume »)

L'outil de l'étape 9 crée un compte Supabase par parcelle (500 au plus, et lentement). Pour voir comment le site se comporte quand le monde est **plein**, utilisez le **mode volume** : il crée **quelques dizaines de comptes seulement** (`demo-vol-001@demo.invalid`…), **un petit stock d'images** partagé par toutes les parcelles (48 fichiers au plus, et non un par parcelle) et insère les parcelles **par lots de 1 000, directement dans la base**, déjà validées et publiées. Mesuré sur une base locale : **20 000 parcelles en 15 secondes**, environ **40 Mo** de base de données (≈ 1,5 Ko par parcelle ; la formule gratuite de Supabase offre 500 Mo). Sur Supabase, comptez plus : quelques minutes pour 20 000.

1. Prérequis : le `git pull` fait, `.env.production.local` recréé (étape 9, point 1), **migrations appliquées**.
2. **Commencez petit**, puis montez :
   ```bash
   npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --volume 2000
   ```
   Résultat attendu : `Done in … s: 2000 parcels created (0 already there), 40 accounts created, … pictures stored.`
3. **Relancez avec un nombre plus grand** pour compléter : `--volume 10000`, puis `--volume 30000` (jusqu'à **50 000**). Ça n'ajoute que la différence, jamais de doublon. Option : `--owners 100` (nombre de comptes propriétaires, de 1 à 300, 40 par défaut).
4. Rechargez le site (**Ctrl+Maj+R**) et regardez : la vue du monde entier à l'arrivée, un zoom sur Paris, Londres, New York ou Tokyo (c'est là que les parcelles se concentrent), la recherche, **Découvrir**, le **classement**, la page d'une parcelle, le panneau d'achat, les compteurs. Pour voir les temps de chargement de la carte, ajoutez `?perf` à l'adresse de la carte.
5. **Pour tout retirer** : `npm run demo:clear -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --yes` (par morceaux de 2 000 : compter quelques secondes à quelques minutes). **Les compteurs publics afficheront ces chiffres tant que les parcelles existent** (pixels acquis, parcelles, propriétaires : 40 comptes seulement) ; ces parcelles n'ont ni commande ni paiement.

**Lenteur à l'affichage.** Avec 30 000 parcelles, la carte demandait **une image par parcelle** visible (plus de 800 requêtes sur un zoom de Paris) : c'est corrigé. Une vue n'en demande plus que **150 au plus** (les plus grandes parcelles) ; les petites sont de la couleur, avec l'image de la zone préparée par le serveur. Mesuré sur une copie locale de 30 000 parcelles : zoom ×1 sur Paris **35 s → 2,8 s**, vue du monde entier ~1 s. **La première fois** qu'on regarde un endroit, le serveur prépare l'image de la zone (une fois par version de la carte, puis le CDN de Vercel la garde un an) : un deuxième passage au même endroit est quasi instantané. Si c'est encore lent chez vous, ouvrez la carte avec `?perf` et envoyez-moi le temps affiché.

**À savoir :** leurs textes sont marqués pour que la **traduction automatique ne coûte rien** dessus. Leurs images sont partagées (peu variées : c'est voulu, ce qui compte ici est le nombre, pas l'image). Ce sont des parcelles **payées** : **aucun achat ne peut passer dessus** (contrairement aux illustrations et aux empreintes gratuites, qui sont recouvertes) ; pour acheter ou poser une empreinte, il faut viser un endroit libre.

### Les illustrations des grandes capitales (15 scènes « réalistes pixélisées »)

Quinze **illustrations carrées de 50 × 50 à 200 × 200 pixels**, posées **sur les grandes capitales** (Paris, Londres, Tokyo, Pékin, New Delhi, Le Caire, Moscou, Mexico, Buenos Aires, Séoul, Bangkok, Jakarta, Washington, Berlin), plus **un clin d'œil à Miami** : un coucher de soleil néon sur Ocean Drive, avec un grand « VI » lumineux (pour ceux qui attendent *Vice City*). Ce sont des scènes **dessinées par code**, avec de la lumière, de la profondeur, des nuages et des textures, mais faites de petits pixels nets (un quart de pixel de la grille), comme le reste du site. Ce ne sont **pas des photographies**. Il n'y a ni logo, ni personnage, ni visuel officiel dans celle de Miami (une ambiance et deux lettres).

1. Récupérez le code :
```bash
git pull
```
2. **Mettez la base à jour** (migration 27 : une illustration pouvait faire 50 × 50 au plus, elle peut maintenant faire 200 × 200) :
```bash
node scripts/migrate.mjs --env .env.production.local
```
Attendu : `applying …_larger_illustrations.sql … ok` (et, si ce n'est pas déjà fait, les migrations 25 et 26 avant). Sans cette étape, l'étape suivante **refuse** de commencer et le dit (rien n'est touché).
3. **Posez les illustrations** (remplacez l'identifiant si besoin) :
```bash
npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project wrpemamvpcsgrapwukzj --set capitals
```
Attendu : une ligne par capitale, puis `Done: 1 accounts created …, 15 parcels created`. Relancer la commande ne double rien. Rechargez le site avec **Ctrl+Maj+R**, cherchez « Paris » dans la barre de recherche, zoomez.

**Vos propres images à la place de mes dessins.** Les fichiers du dossier **`assets/capitals/`** (`paris.webp`, `delhi.webp`, `moscou.webp`… : le nom est l'identifiant de la capitale, en `.webp`, `.png` ou `.jpg`) **remplacent automatiquement** le dessin correspondant quand vous lancez l'étape 3 ; une capitale sans fichier garde son dessin. L'outil coupe l'image en carré (au centre) et la garde aussi fine que possible (jusqu'à 10 points par pixel de la grille) tout en restant sous la limite de 3 Mo. La liste des fichiers et leur provenance est dans `assets/capitals/SOURCES.md` : **notez-y d'où vient chaque image** (à montrer à l'avocat). `--images mon-dossier` choisit un autre dossier, `--images none` ne pose que les dessins.

**Pixélisation (×1,5 par défaut).** Les 15 images fournies sont **pixélisées par l'outil au moment de la pose** : chaque « gros pixel » de l'image est rendu **1,5 fois plus gros** (sans jamais descendre sous des blocs de 1 point ni dépasser 140 blocs de large, pour que même les images très fines prennent un vrai look pixel art). Les couleurs sont ramenées à **64 au plus** et chaque bloc prend **la couleur dominante** (jamais un mélange). Vos fichiers dans `assets/capitals/` ne sont **pas modifiés**. Pour régler : `--pixelate 1` (plus fin), `--pixelate 2` (plus gros), `--pixelate 0` (images telles quelles, comme avant). Cela ne change **que les 15 capitales** : les créations des visiteurs ne sont pas touchées.

**Si vous avez déjà posé les dessins** (étape 3), il faut d'abord les retirer, puis reposer avec vos images (l'outil ne remplace pas une illustration déjà là) :
```bash
npm run demo:clear -- --env .env.production.local --i-know-this-is-a-test-site --project wrpemamvpcsgrapwukzj --yes --illustrations
```
```bash
npm run demo:seed -- --env .env.production.local --i-know-this-is-a-test-site --project wrpemamvpcsgrapwukzj --set capitals
```
(`--illustrations` retire **toutes** les illustrations, ce qui est ici seulement les 15 capitales.) La ligne `Capitals: N supplied picture(s) of 15 (… pixelated ×1.5)` dit combien d'images ont été trouvées et à quel niveau elles ont été pixélisées.

**À savoir.**
- Comme toutes les illustrations, ces images **ne comptent dans aucun compteur** (ni pixels vendus, ni propriétaires, ni créations) et elles sont **recouvertes en entier par n'importe quel achat qui les touche** : un achat de 5 × 5 pixels au milieu de Paris fait disparaître **toute** l'image de 160 × 160. C'est la règle des illustrations (elles habillent la carte avant les vraies empreintes) ; si vous préférez que les grandes restent, dites-le-moi.
- Elles sont posées **sur la capitale elle-même**, un peu décalées vers l'intérieur des terres quand la ville est sur la côte (Miami, Tokyo, Buenos Aires, Bangkok, Jakarta) : une illustration ne peut pas être surtout en mer.
- Le texte est en français, anglais, espagnol et chinois (à faire relire par une personne qui parle ces langues).
- `demo:clear … --illustrations` les retire (avec les 100 illustrations « patrimoine » si elles sont là) ; `--everything` retire tout.
- **Les 15 images fournies sont générées par une IA** : avant le lancement réel, vérifiez que les **conditions d'utilisation de l'outil** autorisent un usage **commercial** et savoir si une **mention** est exigée, et notez-le dans `assets/capitals/SOURCES.md` (le statut juridique d'une image générée par IA est incertain : question pour l'avocat). Une mention visible « image générée par IA » sur la fiche de la parcelle peut s'ajouter si vous le souhaitez.
- **Avant le lancement réel**, faites relire l'ensemble des illustrations sans auteur par votre avocat, **celle de Miami en particulier** (référence à un jeu vidéo : je n'ai utilisé que le nom « Vice City » dans le texte, aucun logo ni image officielle).
- Pour **voir les images avant** de les poser : `NODE_OPTIONS=--conditions=react-server npx tsx scripts/preview-capitals.mts mon-dossier` écrit les images et des planches (aucune base touchée).

### Tout supprimer : TOUTES les parcelles du site de test (y compris les vôtres)

`demo:clear` seul ne retire que les comptes de démonstration (et, avec `--illustrations`, les images d'illustration). Pour **vider entièrement** le site de test, ajoutez **`--everything`** (avec `--yes`) :

```bash
npm run demo:clear -- --env .env.production.local --i-know-this-is-a-test-site --project VOTRE_ID_PROJET --yes --everything
```

L'outil **annonce d'abord ce qu'il va retirer**, puis le fait, par morceaux de 2 000 parcelles (compter environ 2 minutes pour 30 000 parcelles ; une ligne s'affiche à chaque morceau).

**Ce qui est supprimé** : toutes les parcelles, quel que soit leur propriétaire (démonstration, illustrations, **vos propres empreintes**, achats de test), avec leurs créations, leurs fichiers d'image, leurs commentaires, leurs « j'aime », les achats et paiements de test qui les ont payées, les projets de financement à plusieurs **en cours ou financés** (ils sont leur parcelle) avec leurs participations, et les comptes de démonstration.

**Ce qui reste** : les comptes des vraies personnes (le vôtre compris), les réglages, l'édition (toujours ouverte), les projets déjà terminés, et l'**historique** (journal d'audit et actions de modération : la base de données refuse de les modifier). **Les compteurs publics repassent à zéro.**

**Garde-fous** (les mêmes que pour la démo) : refus si vous n'avez pas écrit `--i-know-this-is-a-test-site`, `--project` et `--yes`, si une clé Stripe **réelle** est configurée, ou si la base contient **un seul** paiement fait avec de l'argent réel. **C'est définitif** : on peut re-remplir la démonstration (`--volume`, `--set heritage`), pas récupérer vos propres empreintes.

## Étape 9b : « l'édition » — les 365 jours s'ouvrent à la main (10 min)

**Nouveauté (migration 19).** La date de fin n'est plus une variable de configuration : l'état du site (**pré-lancement**, **ouvert**, **clos**) est décidé par la base de données, avec sa propre horloge. Et **les 365 jours ne démarrent jamais tout seuls** : après la migration, le site est en **pré-lancement** (la carte se visite, **rien ne s'achète**) tant qu'un administrateur n'a pas cliqué sur « Ouvrir l'édition ».

1. Mettez la base à jour (comme à l'étape 1F) :
```bash
git pull origin claude/funny-bell-k7v5xf
node scripts/migrate.mjs --env .env.production.local
```
Attendu : `applying …_editions.sql … ok` puis `applying …_archive_fields.sql … ok` (la migration 20 ajoute la catégorie et le lieu de chaque trace ; rien n'est perdu, les créations existantes n'ont simplement ni catégorie ni lieu).
2. **Sur le site de test, rien ne s'achète plus** tant que l'édition n'est pas ouverte : c'est voulu. Connectez-vous avec votre compte **administrateur**, ouvrez `/admin/edition` (menu « Édition (les 365 jours) »).
3. Vous voyez l'état « Pré-lancement » et la phrase « Les 365 jours n'ont pas démarré ». Tapez le nom de l'édition (**Édition fondatrice**, majuscules sans importance) puis cliquez **« Ouvrir l'édition maintenant »** : l'état passe à « Ouverte » et la date de clôture s'affiche (365 jours plus tard, à la minute près).
4. Pour **répéter** (essayer l'ouverture plusieurs fois sur le site de test) : « Revenir au pré-lancement » existe, mais il est **refusé dès qu'une parcelle est réservée ou achetée, ou qu'un paiement a eu lieu** ; effacez d'abord les données de démonstration (`demo:clear`). Sur le vrai site, ce bouton ne servira jamais.
5. Le mot de passe de l'étape suivante n'est pas concerné : rien d'autre à configurer. **Vous pouvez supprimer** la variable `NEXT_PUBLIC_WORLD_END_AT` si vous l'aviez mise : elle ne fait plus rien (le compte à rebours a été retiré du site).

**Pour essayer la clôture sans attendre 365 jours (site de test seulement)** : dans `/admin/edition`, « Clore les ventes maintenant » (tapez le nom). Les achats s'arrêtent à la seconde ; les paiements déjà lancés ont encore le délai de réservation (35 min) pour aboutir ; ensuite les créations sont gelées et le **cliché** (la liste figée de ce que le public voyait, avec son empreinte) est pris par la tâche planifiée — ou dès que vous rechargez la page « Édition ». « Reporter la clôture » ne fait que repousser (jamais avancer).

## Étape 9c : répéter l'export de l'archive, et le vérifier (15 min)

**Nouveauté (migration 21).** L'archive peut être exportée en un dossier lisible **sans notre logiciel** (une page `index.html`, les images, la liste en
JSON et en CSV, des empreintes pour vérifier que rien n'a changé), et vérifiée. Sur le site de test, vous pouvez **répéter** l'export avant la clôture :
il porte la mention **APERÇU** partout et n'est jamais une archive. Rien n'est modifié : l'export ne fait que **lire**.

1. Mettez la base à jour (comme à l'étape 1F), puis récupérez le code :
```bash
git pull origin claude/funny-bell-k7v5xf
npm install
node scripts/migrate.mjs --env .env.production.local
```
Attendu : `applying …_snapshot_archive_fields.sql … ok`.
2. Faites l'export de répétition (dans le terminal du Codespace) :
```bash
npm run archive:export -- --env .env.production.local --preview --zip
```
La première ligne affichée donne ce qui est lu : la base doit être `aws-…pooler.supabase.com`, et les images « in the Supabase bucket ». Attendu à la fin : `Done: N parcels, N creations, … files.` et deux chemins (le dossier et le ZIP). Si une image manque ou ne correspond pas à son empreinte, l'export **refuse** et nomme la trace : c'est le but.
3. Vérifiez-le (copiez le chemin du dossier affiché) :
```bash
npm run archive:verify -- --dir exports/fondatrice-preview-AAAA-MM-JJ
```
Attendu : `OK — everything is as recorded.`
4. Regardez-le : dans l'explorateur de fichiers du Codespace (à gauche), ouvrez le dossier `exports/`, clic droit sur le dossier de l'export → **Download…**, décompressez-le sur votre ordinateur et double-cliquez `index.html`. Vous voyez toute l'archive sur une page, sans connexion internet. (Le dossier `exports/` n'est **jamais** envoyé sur GitHub.)
5. Vérifiez aussi **le vrai site** (les images stockées contre les empreintes du cliché de clôture). Cela demande qu'un cliché existe, donc **après la clôture** : sur le site de test, utilisez « Clore les ventes maintenant » (étape 9b), attendez 35 minutes, puis :
```bash
npm run archive:export -- --env .env.production.local --zip
npm run archive:verify -- --env .env.production.local
```
6. **Avant le vrai lancement** (pas maintenant) : après la vraie clôture, refaites l'export réel, vérifiez-le, et **copiez-le dans un second endroit** qui n'est pas chez le même fournisseur (voir `BACKUP_RESTORE.md`).

## Étape 10 : essayer les projets collectifs sur le site de test (15 min)

Un **projet collectif** est une grande parcelle payée par plusieurs personnes (voir `PLAN_FINANCEMENT_COLLECTIF.md`). L'essai se fait en deux temps : la partie **sans paiement** marche tout de suite ; la **participation** demande Stripe en mode test (étape 6).

**Avant tout : mettre la base de données à jour.** Les projets collectifs ont deux migrations (17 et 18). Dans le Codespace, avec le fichier `.env.production.local` (comme à l'étape 1F) :
```bash
git pull origin claude/funny-bell-k7v5xf
node scripts/migrate.mjs --env .env.production.local
```
Résultat attendu : des lignes `applying …_campaigns.sql … ok` et `applying …_contributions.sql … ok` (et peut-être d'autres migrations en retard, comme le prix à 0,25 €), ou `Nothing to apply: this database is up to date.` si tout était déjà fait. **Sans cela, le bouton « Financer à plusieurs » s'affiche mais l'envoi échoue, et les pages `/projects` sont vides.**

**Partie 1 — sans paiement (deux comptes : le vôtre, administrateur, et un compte de test) :**
1. Avec le compte de test, ouvrez la carte, choisissez un grand emplacement sur la terre (au moins **100 × 100**), dessinez ou importez une image, puis cliquez sur **« Financer à plusieurs »**. Donnez un titre, choisissez la durée (7, 14 ou 30 jours), acceptez les conditions et envoyez. Résultat attendu : « Votre projet est envoyé ». **Rien n'est payé.**
2. Avec votre compte administrateur : menu **Administration → Projets collectifs**. Le projet attend. Cliquez sur **« Approuver et réserver la zone »**.
3. Ouvrez la page **Projets collectifs** (pied de page). Le projet apparaît avec sa barre de progression à 0 %. Cliquez dessus : la fiche montre l'objectif, le temps restant, le bouton pour participer.
4. Avec le compte de test, **Mon compte** affiche la carte « Nouveautés » (« votre projet a été approuvé ») ; **Mes projets collectifs** permet de le retirer (la zone est alors libérée).

**Partie 2 — la participation (Stripe en mode test, étape 6 faite) :**
5. Avec un **troisième compte** (ou le vôtre), ouvrez la fiche du projet et participez de 5 € avec la carte de test `4242 4242 4242 4242`. Résultat attendu : « Merci ! », et le total du projet passe à 5 €, **sans aucun nom affiché** (les participations sont anonymes).
6. Pour voir un **remboursement** : retirez le projet depuis le compte du créateur. La participation est remboursée automatiquement (visible dans le tableau de bord Stripe, et sur la ligne du projet dans l'administration).
7. Pour voir un **projet financé**, il faut réunir tout l'objectif : prenez une petite parcelle de 100 × 100 si vous voulez limiter le montant de test (2 500 € à 0,25 € le pixel, en monnaie de test).

> Tant que Stripe n'est pas configuré, la participation répond « Les paiements ne sont pas encore disponibles » : c'est normal.
> L'**échéance** d'un projet est traitée chaque nuit par la tâche planifiée (`CRON_SECRET` doit être réglé, voir l'étape 3D) : un projet dont le temps est écoulé est fermé, sa zone libérée, et tous les participants remboursés.

## Étape 11 : la traduction automatique de ce que écrivent les visiteurs (facultatif, 10 min)

Le titre et la description de **chaque parcelle** (pas seulement celles d'illustration) peuvent s'afficher **dans la langue du visiteur**, sans que personne ne traduise : à la **première fois** qu'une parcelle est regardée, le site demande une traduction à **Claude** (l'IA d'Anthropic) dans les 4 langues d'un coup, la garde dans la base, et ne la redemande **plus jamais** pour cette parcelle (une nouvelle version de la création est retraduite). La fiche indique « Traduction automatique (langue d'origine : …) » avec un bouton **« Voir l'original »**. **Dans les listes** (accueil, Découvrir, dernières créations de la carte, classements, profils), le titre s'affiche traduit s'il l'est déjà ; sinon il apparaît d'abord dans sa langue d'origine, et sa traduction est demandée **juste après**, pour la visite suivante (une liste n'attend jamais l'IA). **Tant que vous n'ajoutez pas de clé, rien n'est traduit** (le texte reste tel qu'il a été écrit) : le site marche exactement comme avant.

1. **Appliquez la migration 25** si ce n'est pas fait (`node scripts/migrate.mjs --env .env.production.local`) : elle ajoute la colonne des traductions.
2. **Créez une clé.** Allez sur **console.anthropic.com**, créez un compte, puis **Settings → API keys → Create key**. **Avant tout, mettez une limite de dépense mensuelle** (Settings → Limits) : c'est votre vrai garde-fou (le site en a un autre, voir ci-dessous). Copiez la clé (elle commence par `sk-ant-`) dans votre fichier de notes. **Ne la collez jamais dans le chat ni dans GitHub.**
3. **Vercel** → votre projet → **Settings → Environment Variables** → ajoutez `ANTHROPIC_API_KEY` = la clé (Production, et Preview si vous voulez), puis **Redeploy** le dernier déploiement.
4. **Essayez** : sur une parcelle dont le titre n'est pas en français, passez le site en français (menu de langue) : la première fois, la fiche met quelques secondes (la traduction se fait), puis le titre apparaît traduit avec la mention et le bouton « Voir l'original ». Les fois suivantes, c'est instantané, dans toutes les langues.

**Ce que ça coûte.** Environ **un à deux centimes par parcelle, une seule fois** avec le modèle par défaut (`claude-opus-5-5`, le plus capable). Pour des textes aussi courts, vous pouvez prendre **~40 fois moins cher et plus rapide** avec `TRANSLATE_MODEL` = `claude-haiku-5-5` (variable Vercel, à ajouter comme la clé). **Plafond du site :** `TRANSLATE_DAILY_LIMIT` (2000 parcelles par jour par défaut) : au-delà, le texte reste dans sa langue d'origine jusqu'au lendemain. **Pour couper** sans toucher à la clé : `TRANSLATE_USER_CONTENT` = `false`.

**Si la traduction échoue** (clé fausse, service indisponible, limite atteinte) : le visiteur voit le texte d'origine, sans message d'erreur, et le site réessaie une première fois au bout de deux minutes. Les journaux Vercel montrent `[autotranslate]` suivi du code (jamais le texte ni la clé).

**À faire valider par un juriste avant le lancement :** ce que les visiteurs écrivent est **envoyé à Anthropic** pour être traduit. La **politique de confidentialité** doit le dire (qui reçoit les données, pourquoi, où, combien de temps), et il faut vérifier les conditions d'Anthropic sur la conservation des données. Tant que vous n'avez pas de clé, rien n'est envoyé.

## Étape 12 : publier autant d'empreintes gratuites que vous voulez, avec votre compte admin

Un compte **admin** n'est arrêté par **aucune** des limites des empreintes gratuites : ni « une seule à la fois », ni « 3 en tout », ni l'interrupteur, ni la fenêtre de 60 jours, ni le plafond de 5 000 (vos empreintes ne comptent pas dans ce plafond : il est pour les visiteurs). Vous n'êtes pas non plus arrêté par la limite de 12 par heure. **Vos créations passent par la modération comme celles des autres** (pratique pour la tester) : elles attendent dans la file, et vous les approuvez vous-même dans **/admin/moderation**. **Il faut la migration 26** : `node scripts/migrate.mjs --env .env.production.local`.

Pour en poser une : connectez-vous avec votre compte admin, ouvrez la carte, choisissez **« Laisser mon empreinte »** et sélectionnez une zone de **1 à 24 pixels** (par exemple 4 × 6) **sur la terre ou sur l'eau** et **libre** (ni sur une parcelle payée, ni sur une autre empreinte), puis dessinez et publiez comme d'habitude. La création attend alors la modération : ouvrez **/admin/moderation** et **approuvez-la** (c'est aussi l'occasion d'essayer le refus). Le panneau affiche « **Compte administrateur : autant d'empreintes gratuites que vous voulez…** ». Ce qui reste vrai pour tout le monde : 24 pixels au plus, sur la terre ou sur l'eau, jamais par-dessus une autre parcelle, et **l'édition doit être ouverte** (pas avant l'ouverture, pas après la clôture). Un modérateur (rôle « moderator ») n'a pas ce privilège.

**Attention :** une parcelle payée qui touche l'une de vos empreintes la **recouvre**, comme pour n'importe quelle empreinte gratuite.

## Étape 13 : le nom du site, **Hieropix**, et ce qui reste à faire de votre côté

Le site s'appelle **Hieropix** (« hiéro » comme hiéroglyphes, « pix » comme pixel). Le nom n'est écrit qu'**à un seul endroit** du code : le fichier `src/lib/brand.ts`. Les textes en quatre langues, le logo, les images de partage, les titres des pages, les descriptions Stripe, l'archive exportée et les tests le lisent tous depuis ce fichier. Si un jour vous voulez en changer, c'est donc **un seul réglage**, que je fais pour vous : dites-moi simplement le nouveau nom et comment couper le logo en deux couleurs.

**Déjà changé pour vous :** tout ce qui est dans le code et les documents. **Pas encore changé :** les noms que vous avez créés chez Supabase, Vercel et GitHub quand vous avez suivi ce guide (le nom de l'organisation Supabase, le nom du projet Vercel, l'adresse `….vercel.app`). Ils ne se voient pas des visiteurs ; vous pouvez les laisser tels quels pour l'instant.

Ce que le code ne peut pas faire à votre place, et qui reste à vous :

1. le **nom de domaine** (acheter l'adresse, puis l'étape 16 ci-dessous : Vercel, DNS, `NEXT_PUBLIC_SITE_URL`, Supabase, Stripe) ;
2. le **nom public du compte Stripe** (Réglages de l'entreprise) ;
3. les **modèles d'e-mails de Supabase**, si vous les avez personnalisés avec l'ancien nom ;
4. les **vérifications de marque et de disponibilité** du nom (avocat) : je ne peux pas les faire.

Ce qui ne change **pas**, volontairement : le nom technique de la base (`pixelworld`), du dossier d'images (`pixel-world-creations`) et du format d'archive. Ils ne se voient pas et les renommer casserait un site en marche.

## Étape 14 : mettre la base à jour après la revue du code (migrations 28 et 29, 2 min)

La revue de novembre 2026 (voir `docs/REVUE_DU_CODE.md`) a ajouté **deux petites migrations**, sans aucun changement de données et sans interruption du site :

- **28 : des index** sur neuf liens de la base qui n'en avaient pas. Effacer 20 000 parcelles passe de **53 s à 2 s**, et les paiements gagnent aussi un peu ;
- **29 : un droit retiré** à une fonction interne que la base laissait ouverte par oubli (elle ne pouvait rien faire de dangereux, mais la règle est « fermé sauf exception »).

1. Dans l'onglet **bash** :
```bash
git pull
```
2. Puis :
```bash
node scripts/migrate.mjs --env .env.production.local
```
Attendu : `applying …_foreign_key_indexes.sql … ok` puis `applying …_close_forgotten_grant.sql … ok`. On peut relancer la commande sans risque : ce qui est déjà appliqué est sauté.

## Étape 15 : empreintes gratuites aussi sur l'eau (migration 30, 1 min)

Les **empreintes gratuites** (1 à 24 pixels) peuvent maintenant être posées **sur la terre ou sur la mer**. Il n'y a qu'**une migration**, sans effet sur les données existantes (les empreintes déjà posées sont sur la terre et le restent).

1. Dans l'onglet **bash** :
```bash
git pull
```
2. Puis :
```bash
node scripts/migrate.mjs --env .env.production.local
```
Attendu : `applying …_free_parcels_on_water.sql … ok`. On peut relancer la commande sans risque.

Les règles sont celles d'une parcelle d'eau payée : au moins **la moitié** des pixels doit être de l'eau (réglage `min_water_percent`), le quota est **commun** à la terre et à l'eau (une seule empreinte à la fois, trois au total), et c'est **un achat d'eau** qui recouvre une empreinte d'eau (un achat de terre ne recouvre que les empreintes de terre, car terre et eau n'ont jamais un pixel en commun). Sur la carte : choisissez **Eau**, puis une taille de 1 à 24 pixels : le panneau affiche **Gratuit**.

## Étape 17 : le puzzle planétaire (migrations 31 et 32, 2 min)

Le puzzle (page `/puzzle`, lien « Puzzle » dans l'en-tête) a **deux migrations** : la 31 crée ses tables et ses fonctions, la 32 met le plateau à la taille du planisphère (128 × 80 pièces) et **le remet à zéro** (les échanges déjà joués sur l'ancien plateau de test sont effacés ; les coups achetés et le jour du coup gratuit sont gardés). Aucune ne touche à Hieropix. **Sans elle, la page `/puzzle` affiche une erreur.**

**Cette commande se tape dans le terminal du Codespace, jamais dans le « SQL Editor » de Supabase** (l'éditeur SQL ne comprend que du SQL : `node …` y donne `syntax error at or near "node"`).

1. Dans le Codespace, ouvrez un **terminal** (onglet **bash**) et mettez le code à jour :
```bash
git pull
```
2. Puis appliquez la migration :
```bash
node scripts/migrate.mjs --env .env.production.local
```
Attendu : la première ligne dit `aws-…pooler.supabase.com (managed, over TLS)` (pas `127.0.0.1`), puis `applying …_puzzle.sql … ok` et `applying …_puzzle_planisphere.sql … ok` (ou seulement la seconde, si la première est déjà faite). On peut relancer la commande sans risque. Si le fichier `.env.production.local` n'existe plus, recréez-le comme à l'étape 9, point 1, ou utilisez la variante `DATABASE_URL='…' node scripts/migrate.mjs` de l'étape 1F.
3. Ouvrez `https://hieropix.com/fr/puzzle` : connectez-vous avec un compte **dont l'e-mail est vérifié**. Vous avez un coup gratuit par jour (à 00:00 UTC).

**Voir le puzzle terminé (administrateurs seulement).** Sur la page du puzzle, si votre compte est administrateur (étape 5, point 4), un bouton **« Aperçu : puzzle terminé »** apparaît dans la barre du bas. Il affiche toute la fresque en couleur, avec les pièces à leur place et leurs fines lignes de découpe. **Rien n'est modifié** : la partie des joueurs continue telle quelle, et le bouton **« Revenir au jeu »** ramène au vrai plateau. Les joueurs, eux, ne voient jamais l'image terminée (ce serait la réponse du puzzle).

La fresque et les règles sont décrites dans `docs/PUZZLE/CONCEPTION.md`.

## Étape 16 : brancher le nom de domaine (30 min, puis l'attente des DNS)

À faire **dans cet ordre** : si on change l'adresse du site avant que Supabase et Stripe la connaissent, la connexion et les paiements de test échouent le temps de la bascule. L'ancienne adresse `….vercel.app` **continue de marcher** pendant toute la bascule : on ne la retire qu'à la fin.

**A. L'achat (vous)**
1. Achetez le nom chez un bureau d'enregistrement (registrar) de votre choix. N'achetez **aucune option** : la confidentialité des coordonnées (WHOIS) est généralement incluse, le reste ne sert à rien ici. Activez le **renouvellement automatique** (un nom oublié se perd) et la **double authentification** du compte (celui qui prend le compte prend le site).
2. Ne m'envoyez **jamais** le mot de passe de ce compte. Je n'ai besoin que du nom (par exemple `exemple.com`).

**B. Vercel (vous)**
1. Projet → **Settings → Domains → Add** → tapez le nom (sans `https://`).
2. Vercel propose d'ajouter aussi la version `www` : acceptez, et choisissez **une seule adresse officielle** (je conseille celle **sans** `www`) vers laquelle l'autre redirige.
3. Vercel affiche alors **exactement les enregistrements DNS à créer** (type, nom, valeur). Recopiez ce qu'il affiche, sans vous fier à une valeur lue ailleurs : elle peut changer.

**C. Le bureau d'enregistrement (vous)**
1. Ouvrez la **zone DNS** du nom et créez les enregistrements que Vercel vient d'afficher. Supprimez ceux qui entrent en conflit (une ancienne page de « parking » du registrar).
2. Attendez : de quelques minutes à quelques heures. Vercel passe de « Invalid Configuration » à **« Valid Configuration »** et prépare le **certificat HTTPS** tout seul.

**D. Vercel : la variable (vous)**
1. Settings → **Environment Variables** → `NEXT_PUBLIC_SITE_URL` → `https://exemple.com` (**sans** `/` final, sans guillemets) → enregistrez → **Redeploy**.

**E. Supabase (vous)**
1. **Authentication → URL Configuration** : **Site URL** = `https://exemple.com`. Dans **Redirect URLs**, **ajoutez** `https://exemple.com/**` (gardez l'ancienne adresse jusqu'à la fin de l'étape G).

**F. Stripe (vous, mode test)**
1. **Developers → Webhooks → Add endpoint** : `https://exemple.com/api/stripe/webhook`, mêmes événements que l'ancien. Copiez son **Signing secret** (`whsec_…`) dans Vercel (`STRIPE_WEBHOOK_SECRET`), puis **Redeploy**. Ne le collez jamais dans le chat.
2. Quand un paiement de test passe, **supprimez l'ancien endpoint**.

**G. Vérifier (vous, puis moi)**
```bash
node scripts/smoke.mjs https://exemple.com
```
Puis : créer un compte (ou se connecter), puis un achat de test jusqu'au bout, et l'ouverture d'une page de partage. Dites-moi ce que vous voyez ; je lis avec vous les erreurs éventuelles.

**À savoir.**
- Les personnes déjà connectées devront **se reconnecter** : le navigateur ne partage pas la session entre deux adresses.
- Le site vérifie que les requêtes viennent bien de **sa propre adresse** (`NEXT_PUBLIC_SITE_URL`) : si elle est fausse, tout bouton qui enregistre quelque chose répond « 403 bad_origin ». C'est le premier endroit à regarder si rien ne s'enregistre après la bascule.
- `robots.txt` et le plan du site se calent tout seuls sur la nouvelle adresse.
- **E-mails.** Le service d'e-mails intégré de Supabase est fait pour les essais (envois très limités par heure) : pour un vrai lancement, il faudra configurer un **service d'envoi à part** avec les enregistrements SPF et DKIM de votre domaine, pour que les e-mails de confirmation (nécessaires aux empreintes gratuites) arrivent et ne finissent pas en courrier indésirable. C'est une étape à part, qu'on fera **après** celle-ci.
- **Google (connexion)** : rien à changer si vous utilisez le bouton Google, car l'adresse de retour reste celle de Supabase.

## Quand c'est fait

- **Ne partagez pas encore l'adresse publiquement** : c'est un site de test (paiements fictifs).
- Dites-moi simplement **« le déploiement est fait »** ou envoyez-moi **le texte exact de ce qui bloque** (jamais de clé ni de mot de passe).
- Ensuite, de mon côté : relire avec vous le résultat des vérifications, puis les réglages à faire une fois le site en ligne (double authentification
  des administrateurs, règles du pare-feu Vercel, lecture des rapports `[csp]` pendant une semaine, essai de restauration d'une sauvegarde).
- **Pas encore** (chacun demande votre accord explicite) : les vraies clés Stripe, les vrais paiements, la date de fin de l'histoire,
  le nom de domaine, les textes légaux.

## Si ça coince

| Symptôme | Cause probable |
|---|---|
| Le build Vercel échoue | copiez les dernières lignes du journal et envoyez-les-moi |
| Le build Vercel échoue avec « Invalid environment configuration … Invalid URL → at NEXT_PUBLIC_SUPABASE_URL » (ou `NEXT_PUBLIC_SITE_URL`) | la valeur n'est pas une adresse valide : il faut **seulement** `https://xxxx.supabase.co` (sans `NEXT_PUBLIC_SUPABASE_URL=` devant, sans guillemets, sans espace). Corrigez-la (Settings → Environment Variables → ⋯ → Edit), puis **Redeploy** |
| La page affiche une erreur « Invalid environment configuration » | une variable est mal écrite (guillemets, espace, `/` final) |
| Le contrôle `smoke.mjs` affiche `STOP: … does not answer like the Hieropix site`, ou des 404 partout | ce n'est pas votre site : mauvaise adresse (voir 3E point 4), ou déploiement pas en production |
| L'inscription échoue, et dans les outils du navigateur (F12 → Réseau → `signup` → Réponse) on lit **`Invalid API key`** | la clé publique `NEXT_PUBLIC_SUPABASE_ANON_KEY` est fausse ou **tronquée** (la zone de la fenêtre « Connect » est coupée à droite : utilisez le bouton **Copy** de **Project Settings → API Keys**). Recréez la variable en type **Config**, puis **Redeploy** |
| Impossible de se connecter / le lien de l'e-mail mène à une erreur | étape 4 : l'adresse de redirection manque ou ne correspond pas |
| Le paiement réussit mais la commande reste « en attente » | étape 6 : webhook absent, mauvais événements, ou `STRIPE_WEBHOOK_SECRET` faux (puis **Redeploy**) |
| `migrate.mjs` : « password authentication failed » | le mot de passe de la base est faux (ou contient des symboles non protégés) |
| `migrate.mjs` : « ENOTFOUND » / « timeout » | prenez bien l'adresse **Session pooler** (pas « Direct connection ») |
| `demo:seed` affiche `Refused (nothing was touched)` | lisez les raisons listées : drapeau de confirmation oublié, identifiant de projet faux, clé Stripe réelle présente… (c'est voulu) |
| Rien ne s'affiche sur la carte | attendez 10 secondes (le premier chargement est plus long) ; sinon regardez **Logs** |
