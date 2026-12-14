# Anatomie d'une clé `admin_config`

Chaque réglage d'une instance que l'admin (ou l'opérateur) pose vit dans une ligne de `${DB_SCHEMA}.admin_config`, sous une clé. Les docs de ce répertoire en décrivent une chacune et gardent leurs répétitions. Cette page écrit **une fois** les méta-patrons qu'elles partagent. Elle factorise, elle ne remplace pas : en cas d'écart, la doc de la clé fait foi.

Les libellés de l'écran qui règle une clé (bouton, titre, aide, message) suivent le [guide de rédaction de l'admin](../conventions/guide-de-redaction-admin.md), contrôlé par une garde.

## Les clés

| Clé | Doc |
|---|---|
| `theme` (couleurs de l'instance) | [theme.md](theme.md) |
| `beta_features` | [beta-features.md](beta-features.md) |
| `share_config` (et le legacy `share_menu`) | [share-config.md](share-config.md) |
| `perimetre_regnes` | [perimetre-regnes.md](perimetre-regnes.md) |
| `default_world` | [default-world.md](default-world.md) |
| `layers_config` | [layers-config.md](layers-config.md) |
| `choropleth_style` (ex-table `choropleth_config`) | [choropleth-style.md](choropleth-style.md) |
| `statuts_config` | [statuts-config.md](statuts-config.md) |
| `kpi_placement` | [kpi-placement.md](kpi-placement.md) |
| `sections_config` (**retirée** le 2026-10-19, `backlog-sommaire-11a`. Historique) | [sections-config.md](sections-config.md) |
| `layout_config` (ordre des graphiques et sections, par monde) | [layout-config.md](layout-config.md) |
| `provenance` | [provenance.md](provenance.md) |
| `representations_config` | [representations-config.md](representations-config.md) |
| `filters_config_arbre` (filtres de l'accueil Espèce) | [filters-config-arbre.md](filters-config-arbre.md) |
| `basemaps` (fonds de plan et leurs crédits) | [basemaps.md](basemaps.md) |
| `region_ref` (Liste rouge régionale de l'observatoire) | [region-ref.md](region-ref.md) |
| `diffusion_affichage` (les quatre signaux des observations diffusées à une échelle plus large) | [diffusion-affichage.md](diffusion-affichage.md) |
| `territories_config` (types de territoire proposés, liste résolue depuis la base) | [territories-config.md](territories-config.md) |
| `embed_config` (sites autorisés à afficher les graphiques, `frame-ancestors` de `/embed/*`) | [embed-config.md](embed-config.md) |
| `seuil_emprise` (zones montrées par l'accueil autour du territoire : seuil de surface et exceptions) | [seuil-emprise.md](seuil-emprise.md) |
| `zones_affichees` (l'accueil montre aussi les zones sans observation) | [zones-affichees.md](zones-affichees.md) |
| bac à sable admin et `?preview=` (transport, pas une clé) | [bac-a-sable-et-preview.md](bac-a-sable-et-preview.md) |

## Les méta-patrons

1. **Un résolveur unique.** Une seule fonction lit la clé pour décider d'un rendu ; aucun autre call-site ne lit la ligne brute. Quand l'écran admin doit distinguer « jamais réglé » de « réglé à la valeur par défaut », il a son propre lecteur de la valeur **stockée** (`get…Stored`), distinct du résolveur.

2. **Un noyau pur, sans `pool`.** Ce qu'un Client Component doit importer (types, défauts, résolution, prédicats) vit dans un module sans accès base ; la lecture serveur vit à côté (patron `betaFlags.ts` / `betaFeatures.ts`). Importer le module serveur depuis un Client Component tire `pool` dans le bundle.

3. **Défaut sans ligne DB, zéro migration.** Une instance vierge se comporte comme avant l'arrivée de la clé ; le deep-merge sur les défauts, à la lecture, tient lieu de migration. Rien à seeder au bootstrap d'un tenant. L'exception délibérée de `sections_config` est partie avec la clé (story `backlog-sommaire-11a`).
   Le merge vaut aussi pour une ligne **partielle** : posée en `psql` à l'installation (une ligne `seo` qui ne porte que `geo_attribution`, par exemple), ou écrite avant l'ajout d'un champ. Sans lui, l'écran qui relit la valeur la renvoie incomplète et le schéma d'écriture la refuse (constaté sur une instance le 2026-10-11). Garde : `src/lib/__tests__/adminConfigLecturePartielle.test.ts`. Toute clé à défaut objet s'y relit valide depuis `{}`, ou figure dans ses exemptions avec sa raison. Une exemption devenue inutile fait rougir le test.

4. **Un sens de repli nommé.** « Fail-open » veut toujours dire « ne throw jamais », mais la valeur de repli change d'une clé à l'autre : statu quo, OFF, permissif, défaut de la clé, rien. Copier le repli d'une clé voisine est l'erreur la plus facile de la série : le repli d'une clé se lit dans sa propre doc, jamais chez une voisine.

5. **Normaliser à la lecture, ne jamais réparer à l'écriture.** La valeur stockée est une intention, la valeur résolue un effet. Un état incohérent entre deux clés est légal en base et n'est jamais corrigé : un gate d'écriture ne protège ni de l'ordre des changements, ni des écritures hors interface (psql, seed).

6. **Re-poster l'assainisseur, jamais le résolveur.** Un écran admin qui renvoie une valeur passe par `sanitizeStored…` : il préserve l'absence et écarte ce que le schéma d'écriture refuserait. Poster la sortie du résolveur fige les défauts en base (un membre futur devient invisible à vie pour ce tenant) ; poster la valeur brute fait échouer en 400 tout enregistrement dès qu'une clé inconnue traîne.

7. **Deux whitelists, deux portes.** `ALLOWED_API_KEYS` (`src/lib/adminConfigEcriture.ts`, lue par les deux routes d'écriture, échec bruyant en 400) et `PUBLIC_CONFIG_KEYS` (`src/lib/adminConfig.ts`, lecture, échec muet : le POST réussit et la lecture rend le défaut pour toujours). Elles divergent légitimement ; la preuve est générique et comportementale, dans `src/app/api/__tests__/admin-config-portees.test.ts`, qui oblige toute nouvelle clé à se prononcer sur ses portées (écriture, lecture, preview).

8. **Une clé de table admin, jamais une VM.** Aucune clé n'entre dans `HEALTH_EXPECTED_VMS` : elle n'a pas de VM à scorer et l'y inscrire ferait boucler Coolify en restart.

9. **La branche configurée n'est pas couvrable en E2E.** Le serveur Playwright tourne sans base, donc toujours sur la branche par défaut. La preuve d'une branche configurée est unitaire, de rendu ou de câblage statique ; un E2E vert ne prouve rien sur elle.

10. **Un enregistrement, une transaction.** Un écran qui écrit plusieurs clés d'un même geste passe par `useAdminConfig.saveMany` : une requête vers `POST /api/admin/config/batch`, validée en entier avant `BEGIN` (400 clé, 422 valeur qui nomme la clé et le champ), écrite dans une seule transaction, invalidée après `COMMIT`. `save` est un lot d'une clé. Le noyau (`src/lib/adminConfigEcriture.ts`) est partagé avec la route unitaire `POST /api/admin/config` : il n'existe qu'une logique d'écriture, une seule chaîne d'invalidations. Une clé de table présente deux fois dans un lot est refusée, sauf deux écritures de chemin (`features_fiche` et `features_especes`), aux feuilles disjointes.

11. **Le jeton de version et le 409.** `GET /api/admin/config` sert `versions` : par clé de table, le texte PostgreSQL d'`updated_at` (microseconde), jamais un `Date` JS, qui tronque à la milliseconde ; par portée d'une clé logique à portées, un jeton propre à la portée (`versions['layout_config_monde.<monde>']`, le md5 du monde calculé en base). Une entrée de lot qui porte sa `version` est comparée en SQL, sur la ligne verrouillée ; si la base a bougé, le lot rend `409 { error: 'conflit_version', cles }` et n'écrit rien. Une clé logique se contrôle sur sa clé de table, sauf une clé à portées, qui se contrôle sur sa portée : l'entrée du lot y porte le jeton de la portée et nomme par `cleVersion` (jamais envoyé) la clé de `versions` sous laquelle le 200 rend le jeton neuf. Écrire une portée ne périme pas l'autre : [layout-config.md § « Une version par monde »](layout-config.md#une-version-par-monde). Sans `version`, aucun contrôle. Depuis la story backlog-admin-13c, plus aucun écran de l'admin n'écrit sans version : tous passent par le brouillon, qui la porte (garde `lotAvecVersion.garde.test.ts`). Le client expose les clés en conflit (`dernierConflit()`) et le code du dernier refus (`dernierCodeEchec()`). Vu de l'écran (story backlog-admin-14b) : la barre d'enregistrement reste, avec « Ces réglages ont été modifiés ailleurs depuis l'ouverture de la page : <réglages>. Rechargez la page pour voir la version actuelle. », les réglages nommés par `LIBELLE_SECTION` (la table du bandeau du bac à sable) ; le message reste jusqu'au geste suivant (Enregistrer, Annuler), comme celui du 409 `layout_illisible`, qui demande lui aussi de recharger la page ; le brouillon n'est ni écrasé ni renvoyé sans geste et aucune fusion n'est proposée. Cas type : `layers_config`, écrite par Cartes et par Carte d'accueil, ouvertes dans deux onglets. En bac à sable, le middleware refuse l'écriture avant toute comparaison de version : aucun 409 n'y est possible. Les messages d'échec vivent dans `src/lib/adminMessagesEcriture.ts`, une constante par cause ; une cause que le serveur ne sait pas isoler prend le filet.

12. **Une clé qui atteint une réponse à cache partagé et qui est prévisualisable** passe par `requetePorteUnPreview()` et `entetesSelonPreview()`. Détail et liste des clés prévisualisables : [bac-a-sable-et-preview.md](bac-a-sable-et-preview.md).

13. **Le brouillon et la barre d'enregistrement.** Un écran migré ne poste rien au clic : il charge ses clés dans le brouillon de la page (`useAdminDraft().charger(cle, valeur, version)`), les affiche par `valeur` et les modifie par `modifier`. La barre `SaveBar` compte les feuilles modifiées, annule, enregistre en un lot (`saveMany`, avec les versions lues) et, en bac à sable seulement, prévisualise. Le brouillon vit dans `AdminDraftProvider`, monté dans le layout admin et indexé par chemin de page : il survit au changement d'onglet `?monde=` et quitter la page avec des modifications demande confirmation. La clé du brouillon est la clé postée ; une clé logique (fragment path-scopé) déclare son adaptateur `versLot`, avec `valeurComplete` pour la charge du bac à sable. Une capture du bac à sable fait avancer la référence comme un succès ; un échec ou un 409 ne change rien. Seule exception : Sécurité (Server Actions). Toutes les pages de réglages sont migrées (stories backlog-admin-10, 13a, 13b, 13c). Une table hors `admin_config` (`stat_info_overrides`) s'écrit hors lot, après lui (`horsLot`, détail dans [docs/admin/kit-ui.md](../admin/kit-ui.md)).
