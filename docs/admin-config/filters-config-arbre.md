# Les filtres de l'accueil Espèce (`filters_config_arbre`)

Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page dit ce que cette clé a de propre.

**QUELS filtres l'accueil Espèce (`/especes`) propose et dans quel ordre.** Clé `admin_config['filters_config_arbre']`, réglée depuis Espèces › Page Espèces (`/admin/especes`), carte « Filtres arbre du vivant ». Aucune ligne DB requise.

```jsonc
[
  { "key": "regne", "label": "Règne taxonomique", "enabled": true, "order": 0 },
  { "key": "lieu",  "label": "Lieu d'observation", "enabled": false, "order": 14 }
]
```

Le nom de la clé date de la story 12-2b, quand elle ne portait que les six rangs taxonomiques de l'arbre du vivant. La décision F10 (`backlog-filtres-accueil-especes-cadrage.md`) l'a **enrichie** plutôt que d'en créer une seconde : elle porte tous les filtres de l'accueil, le tri de la liste et les raccourcis.

## Le résolveur et la forme

- **Résolveur unique** : `resolveArbreFilterKeys` ([`src/lib/filterConfig.ts`](../../src/lib/filterConfig.ts)), noyau pur sans `pool`. Il rend la liste **ordonnée des clés activées**, toutes catégories confondues. Lu une fois, en SSR, par `src/app/especes/page.tsx`, qui passe le résultat aux composants clients.
- **Forme** : un tableau d'items `{ key, label, enabled, order, n? }`, le schéma `filtersConfigSchema` partagé avec `filters_config` et `filters_config_fiche`. Ajouter une entrée ne change pas le schéma Zod : c'est une ligne du registre `ARBRE_FILTER_REGISTRY`, jamais un champ.
- **`n`, le paramètre d'un raccourci** (story `backlog-filtres-especes-12`, AC6) : entier de 1 à 100, porté par l'entrée `raccourci_non_revues` (défaut 10) ou `raccourci_nouvelles` (défaut 2). Résolveur unique : `resolveParametresRaccourcis` ([`src/lib/especes/raccourcisParametres.ts`](../../src/lib/especes/raccourcisParametres.ts)), lu en SSR par `/especes`. Hors bornes : refusé en 400 à l'écriture, ignoré à la lecture (défaut), jamais ramené à la borne ; l'écran admin bloque « Enregistrer » sur une saisie invalide. Un N non touché n'est pas écrit. ⚠️ Le champ est déclaré dans le schéma partagé : sans lui, Zod (objet non strict) le retirerait en silence. Inerte sur les deux autres clés.
- **Chaque surface ne garde que ses clés.** Le panneau Filtres (`FiltresPanel`, `FiltresTaxoDropdowns`) garde les rangs (`estCleTaxoArbre`) et `taxon_unifie` ; une entrée activée dont l'interface n'existe pas encore ne rend rien, sans erreur.
- **Un rang activé n'est pas forcément rendu** (backlog-filtres-especes-4, décision F11) : un champ dont le domaine a au plus une valeur sur le catalogue **entier** (donc après le périmètre de règnes du tenant) n'est pas rendu. Sa valeur n'est dite nulle part : la mention à côté du titre de la liste (« Animaux ») a été retirée par la story `backlog-filtres-especes-13` (décision du 2026-10-06). Calculé une fois par catalogue chargé (`verdictTaxoPartage`), jamais au fil des filtres posés : poser « Classe = Oiseaux » ne fait disparaître aucun champ. Règle générale, aucun rang n'y est nommé. ⚠️ Un admin qui active un rang et ne le voit pas sur l'accueil n'a pas un bug : son catalogue n'a qu'une valeur à ce rang.
- **`label` est resynchronisé depuis le registre** à chaque lecture par `mergeFilterItemsWithRegistry` : le libellé stocké n'est jamais affiché. Les filtres que le territoire nomme déjà (`taxon_unifie`, `statuts_regl`, `annees`, `mois`, les six rangs) reprennent son libellé, une seule source de wording.

## Le repli

- ⚠️ **`fail-open` = repli sur le statu quo** : les six rangs taxonomiques, dans l'ordre du registre et rien d'autre.
- **Instance vierge** (clé absente ou `[]`) : `getDefaultFilterItemsFor` construit la liste et lit `defaultEnabled`. Les six rangs n'ont pas le champ et restent allumés ; les quinze autres entrées portent `defaultEnabled: false`. ⛔ Ce constructeur est **le seul** du dépôt (garde G2, `filtresDefautCablage.test.ts`) : un second qui ne lirait pas le champ allumerait les quinze entrées sur tout le parc non réglé, sans un bruit et le serveur E2E sans base ne le verrait jamais.
- **Tenant déjà réglé** : une entrée du registre absente de sa ligne est ajoutée **décochée** par `mergeFilterItemsWithRegistry`, quel que soit son `defaultEnabled`. L'admin l'active explicitement.
- **Clé stockée hors registre** : conservée, jamais rendue côté visiteur ; l'écran admin la montre dans un groupe « Autres » et la ré-enregistre telle quelle.

## Écarts à l'anatomie

- **L'écran admin poste la liste fusionnée, pas un assainisseur** (patron hérité de 12-2b, partagé par les trois clés de filtres). Le premier enregistrement fige donc la liste complète en base : c'est ce qui fait arriver décochées, chez ce tenant, les entrées que le registre gagnera ensuite. Le patron est voulu (l'admin découvre le filtre neuf dans son écran), mais il diffère du méta-patron 6.
- **L'écran range les entrées en six groupes** (Quoi, Statut, Quand, Où, Liste, Raccourcis), une liste ordonnable par groupe. Le groupe est un champ du registre (`groupe`), propre à l'écran admin. ⛔ Ce n'est pas `FilterCategory` : le tri et les raccourcis ne sont pas des natures de filtre et `FILTER_GROUP_LABELS` porte des libellés arbitrés pour la barre du visiteur. À l'enregistrement, `order` est réindexé groupe après groupe.
- **`section`** (`'default'`/`'avance'`) est accepté par le schéma partagé mais **inerte** ici : seul le territoire le lit.

## Les entrées

L'ordre du tableau est celui du registre, donc l'ordre par défaut. La garde `filterConfig.arbreEnrichi.test.ts` vérifie que cette table et le registre listent les mêmes clés, dans le même ordre.

| Clé | Groupe | Défaut | Rendue par |
|---|---|---|---|
| `regne` | Quoi | allumée | champ à suggestions |
| `phylum` | Quoi | allumée | puces (aucun menu) |
| `classe` | Quoi | allumée | champ à suggestions |
| `ordre` | Quoi | allumée | champ à suggestions |
| `famille` | Quoi | allumée | champ à suggestions |
| `group2_inpn` | Quoi | allumée | champ à suggestions |
| `taxon_unifie` | Quoi | éteinte | champ unifié (`RechercheTaxonUnifiee`) |
| `lr_regionale` | Statut | éteinte | contrôle Liste rouge (`FiltresStatutsEspeces`) |
| `lr_nationale` | Statut | éteinte | contrôle Liste rouge (`FiltresStatutsEspeces`) |
| `lr_europeenne` | Statut | éteinte | contrôle Liste rouge (`FiltresStatutsEspeces`) |
| `lr_mondiale` | Statut | éteinte | contrôle Liste rouge (`FiltresStatutsEspeces`) |
| `statuts_regl` | Statut | éteinte | pastilles, champ à suggestions au-delà de 12 valeurs (`FiltresStatutsEspeces`) |
| `annees` | Quand | éteinte | deux bornes bornées par le catalogue (story 9). Retient l'axe à l'arrivée par l'adresse et déclenche la surcouche (story 7) |
| `mois` | Quand | éteinte | 12 pastilles (story 9). Retient l'axe à l'arrivée par l'adresse et déclenche la surcouche (story 7) |
| `lieu` | Où | éteinte | type de lieu parmi ceux de `territories_config`, puis zones à suggestions (story 9). Retient l'axe à l'arrivée et déclenche la surcouche (story 7) |
| `tri` | Liste | éteinte | contrôle « Trier par » au-dessus de la liste (`Zone5Especes`) |
| `raccourci_patrimoniales` | Raccourcis | éteinte | pastille en tête du panneau Filtres (`RaccourcisEspeces`), filtre nommé |
| `raccourci_eee` | Raccourcis | éteinte | idem. Non proposé à l'admin quand la base n'en porte pas |
| `raccourci_non_revues` | Raccourcis | éteinte | idem, paramètre `n` (défaut 10) |
| `raccourci_nouvelles` | Raccourcis | éteinte | idem, paramètre `n` (défaut 2) |
| `raccourci_en_ce_moment` | Raccourcis | éteinte | pastille qui pose le mois courant dans le filtre de mois |

- **Champ unifié ou rangs séparés** (décision F5) : l'admin coche `taxon_unifie` et décoche les rangs, ou garde les deux. Aucun mode exclusif, aucun gate, même doctrine que le territoire (`backlog-filtre-taxo-unifie-territoire`, D4). Le champ unifié est le composant du territoire, alimenté par le catalogue ; comme les champs de rang, chaque suggestion porte son nombre d'espèces, compté sur le catalogue filtré par les **autres** filtres et il écrit dans les clés existantes des rangs par `applyFilterEvent`.
- **Les quatre portées de Liste rouge** (décision F4) sont quatre entrées, rendues en **un seul contrôle** (story `backlog-filtres-especes-5`) : un sélecteur segmenté des portées activées **et présentes dans les données** (une portée sans espèce évaluée n'est pas proposée ; plus de sélecteur s'il n'en reste qu'une), dans l'ordre du réglage, puis les catégories en pastilles. Une portée active à la fois. La régionale lit les régions courantes du tenant (`region_ref`, jamais « autre région ») ; un sous-sélecteur de région n'apparaît que si le tenant en porte plusieurs. Le contrôle est placé à la position de la première entrée `lr_*` par rapport à `statuts_regl`.
- **Le réglementaire** (`statuts_regl`, décision F7) reprend le domaine du filtre territoire : libellés présents chez le tenant, plus « Non réglementé », en OU. Non rendu quand son domaine a au plus une valeur sur le catalogue entier (règle de valeur unique de la story 4).
- **Le tri de la liste** (`tri`, décision F9, story `backlog-filtres-especes-6`) : observations (décroissant, le défaut), communes (croissant, les plus localisées d'abord ; zéro commune rattachée en dernier), dernière observation (la plus ancienne d'abord), gravité Liste rouge (ordre de `lrSeverityRank` : disparues, puis CR, sur la portée du filtre Liste rouge actif, sinon la pilule de la card), alphabétique (nom vernaculaire, repli sur le nom valide, collation française). Départage par `cd_ref` partout, valeur absente en dernier. Éteinte, la liste garde le tri par défaut et un `?tri=` d'arrivée est écarté. Sans la colonne des années au catalogue, le tri par dernière observation n'est pas proposé.
- **Années, mois, lieux** (`annees`, `mois`, `lieu`, stories `backlog-filtres-especes-7` et `-9`) : contrôles du panneau Filtres (`FiltresObservationEspeces`), dans l'ordre du réglage et une pilule par valeur posée (au-delà de trois lieux, une pilule condensée dépliable). L'entrée décide aussi de l'arrivée par l'adresse. Un `?mois=` (ou `annee_min`, `annee_max`, `type_lieu` + `lieu`) n'est retenu que si son entrée est allumée, écarté en silence sinon (`resoudreObservationArrivee`). Retenu, il déclenche la surcouche serveur : cards, KPI et comptes des champs lisent alors les comptes de la période et des lieux choisis (`docs/data-loading.md` § « Surcouche de l'accueil Espèce »).
- **Le lieu dépend d'une seconde clé** : `lieu` allumé ne propose que les types de territoire que l'instance active (`territories_config`, `typesLieuProposes`, résolu serveur), moins les mailles (`TYPES_LIEU_SANS_ANNUAIRE`). `territoire_stats_summary` les porte depuis la story `backlog-choropleth-mailles-sans-filtre` : l'annuaire existerait, mais les mailles n'ont pas de nom propre et une instance peut en compter des milliers. Les proposer reste une décision de produit à prendre. Aucun type proposé : pas de contrôle de lieu. Un `?type_lieu=` d'un type non proposé est écarté à l'arrivée, comme une entrée éteinte. Plafond : `MAX_CODES_LIEU` lieux, dit à l'interface.
- **Les raccourcis** (décision F9, story `backlog-filtres-especes-12`) : une rangée de pastilles en tête des champs du panneau Filtres (story `backlog-filtres-especes-13` : elle était au-dessus de la liste, qu'elle encombrait), une par raccourci activé **et** dont la définition trouve au moins une espèce dans le catalogue entier (après le périmètre de règnes) ; aucune, pas de rangée. Un clic pose, un second retire ; les filtres posés à la main restent. Deux natures (décision du 2026-10-02) :
  - **« En ce moment »** pose le mois courant dans le filtre de mois (pilule de mois, surcouche, `mois=` dans l'adresse, hérité par la fiche). Pastille active tant que ce mois est posé. Proposé dès que le catalogue a une espèce : le catalogue n'a pas de mois, savoir si le mois courant a des observations demanderait la surcouche avant le clic. L'entrée `mois` éteinte, un `?mois=` d'arrivée n'est retenu que pour le mois courant et seulement si ce raccourci est activé (`moisAdmisParRaccourci`) : le rechargement garde ce que la pastille a posé, sans ouvrir l'axe.
  - **Les quatre autres sont un filtre nommé** (`selectedRaccourcisEspeces`, adresse `raccourci=`), parce qu'aucun filtre existant ne les exprime : « Patrimoniales » est un OU entre Liste rouge et protection alors que les axes se combinent en ET ; « Non revues » et « Nouvelles » lisent la dernière et la première année du catalogue. Leur pilule, dans le panneau Filtres, énonce la définition. Ils ne passent jamais à la fiche. Plusieurs posés se combinent en ET.
  - **Définitions** (`src/lib/especes/raccourcisAccueil.ts`), non réglables : « Patrimoniales » = `estPatrimoniale` ([`src/lib/patrimoniale.ts`](../../src/lib/patrimoniale.ts)), avec la définition de l'instance que lit aussi le territoire : Liste rouge retenue (la pilule de la card, `classifyStatuts`) dans les catégories retenues, ou protégée (PN, PR) si l'instance compte la protection. La définition se règle ailleurs, moitié `patrimoniale` de `statuts_config` : voir [sa doc](statuts-config.md#la-moitié-patrimoniale). « Exotiques envahissantes » = `REGLLUTTE`, ou `REGLII` dont le libellé dit « exotique(s) envahissante(s) » (le même type porte une mesure de commerce, « Suspension de l'introduction dans l'Union européenne… », écartée). « Non revues » : dernière année avant l'année courante moins N. « Nouvelles » : première année à partir de l'année courante moins N. Les seuils sont calculés au geste et à l'arrivée : un lien partagé dit « non revues depuis N ans », pas une année.
  - **L'écran admin** retire « Exotiques envahissantes » de la liste quand aucune espèce de la base n'en porte (`getRaccourciEeeDisponible`, même définition, périmètre du catalogue) ; l'entrée reste enregistrée telle quelle. Non déterminable (VM absente ou vide) : proposé.
- **Colonnes absentes** (VM du catalogue pas encore rebâtie, story 3) : les deux contrôles sont masqués. Un lien qui porte `lr` ou `regl` pour une entrée éteinte, une portée non proposée ou une valeur absente est écarté en silence à l'arrivée (`resoudreStatutsArrivee`).

## Portées et transport

- Dans `ALLOWED_API_KEYS` **et** `PUBLIC_CONFIG_KEYS` ; portées écriture, lecture et preview déclarées dans `admin-config-portees.test.ts`.
- Aucune route de `src/app/api/**` ne lit la clé : elle descend par le rendu de `/especes`, qui lit `getAdminConfigForRequest()` et hérite donc du preview.
- Clé de table admin, jamais une VM : jamais dans `HEALTH_EXPECTED_VMS`.
- La branche configurée n'est pas couvrable en E2E (serveur sans base) : la preuve est unitaire (`filterConfig.arbreEnrichi.test.ts`, `filterConfig.test.ts`) et de rendu (`FonctionnalitesPanel.test.tsx`, `FiltresPanel.adminConfig.test.tsx`).
