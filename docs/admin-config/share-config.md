# Composition du partage (`share_config`) — story 14-5

> Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Le texte ci-dessous garde ses répétitions, les élaguer est un reclassement.

Quels onglets/options chaque **surface** expose dans la modale Partager. Clé `admin_config['share_config'] = { territoire, fiche }`, réglée depuis Général › Partage (`/admin/partage`, onglets Territoires et Espèces). **Défaut tout-ON par surface, aucune ligne DB requise** — rien à régler au bootstrap d'un tenant.

```jsonc
{
  "territoire": { "tabs": ["partager","pdf","fiche_synthese","donnees"],
                  "options": { "partager": ["qrcode","social","fiche_officielle","integrer","presenter","composition"] } },
  "fiche":      { "tabs": ["partager","pdf","fiche_synthese","donnees"], // `donnees` depuis 14-8 (export fiche livré)
                  "options": { "partager": ["qrcode","social"] } }      // territoire-only absents : pas de faux choix
                  // `boutons` absent du défaut : absent = les trois boutons de l'en-tête (voir plus bas)
}
```

- **Résolveur unique** : [`src/lib/shareConfig.ts`](../../src/lib/shareConfig.ts) (`getShareConfig(surface, raw)`) — **fonction pure**, noyau **sans `pool`** (consommée par des Client Components ; même discipline que `betaFlags.ts` vs `betaFeatures.ts`). Aucun autre call-site ne lit `share_config` ni `share_menu` pour décider d'un rendu.
- **Cascade** (ordre strict) : `share_config[surface]` → sinon, **et pour `territoire` seulement**, shim de `share_menu` → sinon défauts. Le cas « `share_config` sans clé `fiche` » tombe sur les **défauts fiche**, jamais sur le shim : `share_menu` est territoire-only, le traduire donnerait à la fiche des options qu'elle n'a jamais eues.
- ⚠️ **`share_menu` est LEGACY, read-only et n'est JAMAIS DROP** — ni en DB, ni dans le type, ni dans les défauts. C'est la seule clé que portent les instances antérieures à 14-5 : le shim est ce qui les empêche de régresser. Il meurt de lui-même à la première écriture du writer (l'étape 1 prend la main). Pas de migration : le deep-merge en lecture **est** la migration.
- ⚠️ **Le shim n'est couvert par AUCUN E2E** (le serveur E2E tourne sans DB ⇒ toujours la branche « défauts »). Sa seule preuve est unitaire : `src/lib/__tests__/shareConfig.test.ts`. Ne pas croire un E2E vert sur ce point.
- **PRÉSENCE = autorisé, ABSENCE = interdit.** Donc des **tableaux**, pas des booléens — et `tabs` est **ORDONNÉ** : il est la source de l'ordre d'affichage (un tenant qui écrit `["donnees","partager"]` voit Données en premier). ⚠️ Corollaire du deep-merge : un tableau écrit **remplace** le défaut (c'est voulu — sinon on ne pourrait jamais retirer un onglet), donc `tabs: []` rend **zéro** onglet et n'est jamais « réparé ».
- **Deux gates purs en aval** (`shareExportHelpers.ts`) : `gateTabs` **filtre** (conserve l'ordre) ; `gateOptions` **gate ET résout** en `Record<ShareOptionId, boolean>` — il énumère `SHARE_OPTION_IDS`, **pas** le tableau reçu, sinon un id absent vaudrait `undefined` (falsy par accident) au lieu de `false` (par contrat).
- ⚠️ **Deux whitelists désynchronisables** pour toute clé admin : `ALLOWED_API_KEYS` (écriture, échec **bruyant** : 400) **et** `PUBLIC_CONFIG_KEYS` (lecture, échec **MUET** : le POST réussit, `updated_at` avance et `getAdminConfig()` rend le défaut pour toujours). Ne PAS tester leur égalité — elles divergent légitimement dans les deux sens (`app_mode` est server-only ; `site_access`/`region_ref` ne sont pas écrits par cette route). **La preuve est GÉNÉRIQUE, ne pas en réécrire une par story** : [`src/app/api/__tests__/admin-config-portees.test.ts`](../../src/app/api/__tests__/admin-config-portees.test.ts) itère sur TOUTES les clés et vérifie le comportement réel des deux portes (POST 422 vs 400 ; marqueur qui ressort ou non de `getAdminConfig()`). Sa table `PORTEES` déclare la divergence clé par clé (`lecture: false` y est une **assertion de non-fuite**, pas une exemption) et un `satisfies Record<AdminConfigKey, …>` + un test de complétude rendent **impossible** l'ajout d'une clé sans se prononcer sur ses deux portées. ⛔ Ne jamais « prouver » une whitelist par un grep du littéral dans le fichier source : un tel test reste vert quand la clé est déplacée vers une autre liste du même fichier (mesuré le 2026-09-02).
- `share_config` est une **clé de table admin**, PAS une VM ⇒ jamais dans `HEALTH_EXPECTED_VMS`.

## `fiche.boutons` : les boutons de l'en-tête des fiches

Story `backlog-fiche-actions-tete-reglables`. Réglé dans Général › Partage, onglet Espèces, carte « Boutons de l’en-tête des fiches ». Le champ n'existe que sur la surface `fiche` : les boutons du territoire se règlent dans Territoires › Boutons et filtres (`features`).

- **Ids** : `telecharger`, `partager`, `lien` (`FICHE_BOUTON_IDS`, `src/lib/shareConfig.ts`). Présence = affiché, absence = masqué. Ordre d'affichage fixe (Télécharger · Partager · Lien) : le tableau n'en porte aucun.
- **Champ absent = les trois.** C'est le statu quo de toute instance qui a écrit `share_config` avant ce champ ; une surface fiche sans `boutons` reste complète pour `getShareConfig`. `[]` = aucun bouton, jamais « réparé ». Le défaut « les trois » vit dans le résolveur, pas dans `DEFAULT_SHARE_CONFIG` : l'y écrire alourdirait chaque lien `?preview=` pour un rendu identique (cliquet BAS-12).
- **Résolveur unique** : `getBoutonsTeteFiche(shareConfig, betaFeatures)` (`src/lib/fiches/ficheShareWorld.ts`). Aucun autre code ne lit `share_config.fiche.boutons` (garde `src/lib/__tests__/ficheActionsTeteCablage.test.ts`). Les flags beta ne touchent ni « Partager » ni « Lien ».
- **« Télécharger » a une double condition** : `telecharger` dans `boutons` **et** `donnees` dans `fiche.tabs` (`ficheDonneesTabEnabled`). Parité du territoire (`features.download && tabs.includes('donnees')`) : le bouton n'ouvre jamais la fenêtre de partage sur un onglet absent. L'écran avertit quand « Télécharger » est actif et « Données » inactif.
- **Un bouton n'est pas un onglet.** Masquer « Partager » ne retire aucun onglet de la fenêtre de partage, que « Télécharger » peut encore ouvrir. Un gestionnaire qui ne veut aucun partage retire aussi les onglets.
- **Les trois masqués : aucune case d'actions.** Les call-sites (`FicheEspeceContent`, `FicheTaxonSupraContent`) ne passent alors aucune barre à `FicheTete`, qui ne rend ni la case ni son filet, en classique comme en colonne (bandeau latéral). La décision se prend au call-site : une barre qui rendrait `null` laisserait la case vide.
- **Visites guidées** : l'étape `1.9` de la visite `pnr-livradois-forez` est ancrée sur « Lien » (`data-tour="fiche.lien"`). Sur une instance qui masque « Lien », cette étape tombe dans le cas `introuvable` déjà géré par le moteur des visites : rien n'est codé pour elle.
