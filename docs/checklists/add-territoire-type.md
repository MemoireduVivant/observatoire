# Checklist — Ajouter un nouveau type de territoire

> ⛔ **D'abord : faut-il vraiment du code ?** Un type que la base porte déjà (départements, SCOT,
> mailles de 5 km, ou toute zone de `ref_geo` / du zonage) se sert **sans code** depuis la story
> `backlog-territoires-4-vm-generique` : inscription au registre (`zonage.type`), au profil de
> rattachement, passe de `calculer_liens.sql`, couche, refresh. La VM générique
> `observatoire_zonage` le construit et les routes le servent par `resolveTerritoireConfig`.
> Procédure : [guide d'installation, « Servir un type de zone de plus »](../installation.md#servir-un-type-de-zone-de-plus).
> Ses contours par palier de zoom (`contours_paliers`, story `backlog-contours-1-fabrication-paliers`)
> se fabriquent seuls à la bascule suivante, toutes ses zones comprises, la méthode (couverture ou
> zone par zone) décidée par la donnée et tracée au journal de la bascule (contrôle `contours_paliers`).
> Les grilles (`m1`, `m2`, `m5`, `m20`, `m50`, famille `grille`) sont même déjà au registre, par le
> bloc `types-grilles` de `zonage.sql` (story `backlog-territoires-7-grilles`) : il ne reste qu'à
> les mettre au profil. De même les départements, régions, SCoT et sites des Conservatoires
> d'espaces naturels (`dep`, `reg`, `scot`, `scen`), par le bloc `types-catalogue` (story
> `backlog-territoires-8-types-administratifs`), dès que la source en porte au moins deux zones.
> **La checklist ci-dessous ne vaut que pour un type HISTORIQUE de plus**, servi par sa propre VM
> et inscrit dans `TERRITOIRE_ORDER` (décision rare : ajouter le type au bloc `zonage-historiques`
> des trois porteurs, garde `scriptsVmDiffusion.test.ts`).

Procédure complète pour ajouter un nouveau type de territoire historique (ex. `parc-marin`) à l'observatoire. Cible **une instance `web`** (base GeoNature). Pour les instances multi-tenant (`mdv`), adapter au schéma `mdv` les scripts, qui écrivent `web.` en dur.

> Voir aussi : [docs/sql-geonature.md](../sql-geonature.md) (règles SQL + TaxRef + double jointure), [docs/territoire-config.md](../territoire-config.md) (`TERRITOIRE_CONFIG`).

> Les deux avertissements qui suivent ne se violent qu'en ajoutant un type, geste qui ouvre cette checklist.
>
> ⚠️ Ajouter un nouveau type de territoire touche **3 VMs** (`observatoire_{type}` + `geom_simplified` + `home_global_stats`/`territoire_stats_summary`) et **plusieurs fichiers source** (`TERRITOIRE_CONFIG`, refresh script, registry). Sauter une étape entraîne des `0 / []` silencieux côté API.
>
> ⚠️ **En prod** : `geom_simplified` et les VMs home aggregates ne doivent **jamais** être DROP+RECREATE directement : les construire sous un autre nom, puis les substituer par renommage dans une seule transaction (bascule atomique).

---

## Étapes

1. **Créer le script de VM** : `scripts/create_web_mv_{type}.sql`, grain `(code_zone, an_obs, mois_obs, cd_ref)`, index unique + index simples préfixés `idx_{type}_*`, `SET jit = off` en tête. ⛔ La VM lit la **couche de diffusion** (`FROM diffusion.obs_zone_publique z`), jamais `gn_synthese` (story `backlog-sensibilite-4`, garde `scriptsVmDiffusion.test.ts`). Gabarit : `scripts/create_web_mv_znieff.sql`. Inclure obligatoirement dans le WHERE ([détail](../sql-geonature.md#ce-que-lit-une-vm-et-ses-filtres-obligatoires)) :
   - le type : `z.zone_type_code = '{TYPE_CODE}'` et `AND z.sensi_grain <> 'departement'` ;
   - filtre mono-mois : `date_trunc('month', z.date_min) = date_trunc('month', z.date_max)` ;
   - statuts lus par leur code, NULL conservé : `(z.statut_observation IS NULL OR z.statut_observation <> 'No')` et `(z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))` ;
   - `nb_obs = COUNT(DISTINCT z.id_synthese)` et `nb_obs_diluees = COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee')` ;
   - **double jointure taxref** (cf. [sql-geonature.md](../sql-geonature.md#double-jointure-taxref-obligatoire) : couvrir les synonymes), sur le `cd_nom` saisi que la couche garde :
     ```sql
     JOIN taxonomie.taxref t    ON t.cd_nom    = z.cd_nom   -- résout le cd_nom saisi (peut être un synonyme)
     JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref   -- remonte au taxon de référence
     ```
     Puis `GROUP BY tref.cd_nom` et `SELECT tref.lb_nom, tref.group2_inpn…` directement.
   - Ne pas utiliser `taxonomie.find_cdref()` dans les VMs : surcoût ×1,5 sur le REFRESH.
   - ⚠️ Le type doit figurer dans `sensi.type_zone_publie` (`scripts/sensibilite/couche_diffusion.sql`) : sinon la couche ne publie aucun rattachement exact vers lui et la VM sort vide.
   - **Cette surface lit-elle `diffusion` ou la source ?** Toujours `diffusion` : une VM qui relit `gn_synthese` publie une observation sensible au grain de sa zone, sans un test rouge ailleurs que dans la garde. Invariants INV-012 (le compte de l'application ne lit jamais la source) et INV-013 (les totaux multi-zones se comptent sur la couche), au [registre](../invariants/README.md) ; garde `src/lib/__tests__/scriptsVmDiffusion.test.ts`.

2. **Exécuter le script** sur la base GeoNature de l'instance.

3. **Mettre à jour `geom_simplified`** — `scripts/create_web_mv_geom_simplified.sql` : ajouter le nouveau `areaTypeCode` dans le filtre `WHERE bat.type_code IN (...)`.
   - **En dev / première installation** : ré-exécuter le script tel quel (DROP + RECREATE).
   - **En prod** : NE PAS ré-exécuter le script directement (coupe les routes de mailles et `gpkg` qui la lisent) : construire la nouvelle vue à côté (`geom_simplified_new`, requête copiée du script du jour, peuplée : jamais `WITH NO DATA`), lui créer son index unique `(area_type_code, area_code)`, vérifier qu'elle porte chaque `type_code`, puis la substituer à l'ancienne par renommage, dans une seule transaction (bascule atomique : la vue servie ne disparaît jamais ; le renommage verrouille la vue le temps de la transaction). Après le renommage, reposer les droits du compte de l'application, qui ne suivent pas le nom (`npx tsx scripts/roles/appliquer_roles.ts --fabrique --appliquer`), puis supprimer l'ancienne vue.
   - Vérifier ensuite : `SELECT COUNT(*) FROM web.geom_simplified WHERE area_type_code = '<NOUVEAU_TYPE>'` doit retourner le nombre de zones attendu. **Sans cette étape, les routes de mailles (`/api/territoires/mailles/`, mailles des fiches) et les `gpkg` n'ont aucune géométrie pour le nouveau type, en silence.** Les contours affichés ne lisent plus cette VM depuis la story `backlog-contours-7-retrait` : c'est la ligne suivante qui les porte.
   - **Et `contours_paliers`** : ajouter le type, avec sa VM zonale, à la liste `servis` de `scripts/create_web_mv_contours_paliers.sql` et à la relecture de son assertion (garde `scripts/vms/__tests__/contoursPaliers.test.ts`, qui l'exige pour chaque type de `TERRITOIRE_ORDER`). Sans lui, la route de tuiles n'aurait aucun contour pour ce type et il n'y a plus de repli GeoJSON : carte d'accueil, page territoire et image d'export de ce type sans zones.

4. **Ajouter `TERRITOIRE_CONFIG`** — `src/lib/territoireConfig.ts` : `vm`, `codeCol`, `nomCol`, `areaTypeCode`, `maxZonesForSearch`, `listIconName`.

5. **Ajouter labels et ordre** — Le libellé dans `TERRITOIRE_LABELS`, `TERRITOIRE_LABELS_SINGULAR` et l'ordre dans `TERRITOIRE_ORDER`.

6. **Ajouter à la bascule** : le script dans `ENSEMBLE_BASCULE` (`scripts/vms/bascule.ts`), avant les VMs qui l'agrègent, puis `npx tsx scripts/vms/bascule.ts --ecrire` (bloc généré de `scripts/refresh_all_web_mv.sql`). Ajouter aussi le type aux listes de la sonde du même fichier (`structure_zonales`, `reconciliation_par_type`, `premiere_bascule`) : la garde `basculeVmsCablage.test.ts` l'exige pour chaque type de `TERRITOIRE_ORDER`.

7. **`TerritoireSelector`** — Active automatiquement les types dont la config est non-null — aucun autre fichier UI à modifier.

8. **VM partagée (cas particulier)** — Si la VM est partagée avec un autre type (ex : PNR/RNN → `observatoire_protection`), ajouter `typeCol` et `typeVal` dans la config pour le filtrage discriminant.

9. **Build production** — `npm run build:prod` — aucune erreur TypeScript.

10. **Mettre à jour les VMs home aggregates** — `scripts/create_web_mv_home_aggregates.sql` pour ajouter le nouveau type dans les `UNION ALL` des deux VMs (`home_global_stats` et `territoire_stats_summary`, **toujours les deux**, même pour un type sans liste latérale : la carte choroplèthe sans filtre lit `territoire_stats_summary` pour tout type. Les mailles en avaient été exclues et leur carte restait vide, story `backlog-choropleth-mailles-sans-filtre`), puis ré-exécuter le script (DROP + RECREATE) en dev. **En prod** : suivre la stratégie de bascule atomique (même bascule atomique que pour `geom_simplified`, appliquée aux deux VMs d'agrégats de l'accueil). Sans cette étape, `/api/data/global-stats?type=<NOUVEAU>` et `/api/territoires/stats?type=<NOUVEAU>` retournent silencieusement 0 / `[]`.
