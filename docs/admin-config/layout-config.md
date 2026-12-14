# L'ordre et les sections des graphiques (`layout_config`)

Le pourquoi de cette clé est dans [ADR-SOMMAIRE-01](../adr/sommaire-layout-config-sections.md). Deux décisions s'y lisent en une ligne chacune :

- **sans réglage, aucune section** : une instance qui n'a rien rangé garde l'ordre historique de ses graphiques, à plat, sans sommaire ;
- **l'ordre du visiteur n'existe que côté territoire** : sur les fiches, un graphique allumé reprend toujours la place prévue par l'admin.

Les méta-patrons communs à toutes les clés sont dans [l'anatomie d'une clé `admin_config`](README.md). Cette page dit ce qui est propre à `layout_config`.

## Ce que la clé porte, et ce qu'elle ne porte pas

Elle porte, **par monde** (territoire, espèces) : l'ordre des graphiques, leur appartenance à une section, les sections elles-mêmes (titre, description, couleur) et la présentation (disposition, affichage des titres, sommaire, section ouverte au chargement et règle des sections ouvertes du bandeau latéral).

Elle ne porte pas les attributs d'un graphique : `enabled`, `hidden`, `visible_by_default`, libellé, icône, titre alternatif restent dans `stats_config` (territoire) et `visu_config` (fiches). Le champ `order` de ces deux clés n'est lu que par la dérivation historique (plus bas).

## La forme

Noyau : [`src/lib/layoutConfig.ts`](../../src/lib/layoutConfig.ts), qui réexporte le module feuille [`src/lib/layoutMonde.ts`](../../src/lib/layoutMonde.ts) (constantes et types, aucun import à l'exécution). Schéma d'écriture : `layoutConfigSchema` dans [`src/lib/adminSchemas.ts`](../../src/lib/adminSchemas.ts), un schéma par monde (`layoutTerritoireSchema`, `layoutEspeceSchema`).

```jsonc
// {} ou { version, mondes } ; version est requise dès que mondes est présent
{
  "version": 1,                         // seule version connue (politique de version, plus bas)
  "mondes": {
    "territoire": {
      "blocs": [                        // racine positionnelle, 200 blocs au plus (MAX_BLOCS_PAR_MONDE)
        { "type": "stat", "cle": "kpiCards" },              // TYPES_BLOC ; cle du catalogue du monde, unique dans le monde
        { "type": "section",
          "id": "sec-k3x9q2m7a1",                          // FORME_ID_SECTION, opaque, unique ; genererIdSection
          "titre": "Espèces",                              // texte brut, 1 à 120 caractères après trim, unique sans casse
          "description": "…",                              // texte brut, 300 caractères au plus, optionnel
          "style": { "couleur": "accent" },                // clés de JETONS_COULEUR_SECTION ; absente = hérite
          "blocs": [ { "type": "stat", "cle": "groupes" } ] // profondeur 1 : jamais une section ici
        }
      ],                                // 30 sections au plus (MAX_SECTIONS_PAR_MONDE)
      "presentation": {
        "disposition": "classique",     // DISPOSITIONS : 'classique' | 'lateral'
        "titres": "sommaire",           // TITRES : 'page' | 'sommaire'
        "ordre": "visiteur",            // ORDRES : 'admin' | 'visiteur' ; territoire seulement
        "sommaire": { "description": true, "pilules": false, "position_bouton": "centre" }, // POSITIONS_BOUTON
        "section_initiale": "sec-k3x9q2m7a1", // l'id d'une section de ce monde ; bandeau latéral
        "sections_ouvertes": "visiteur" // SECTIONS_OUVERTES : 'visiteur' | 'une' | 'toutes' ; bandeau latéral
      }
    },
    "espece": {
      "blocs": [
        { "type": "section", "id": "sec-…", "titre": "…", "blocs": [],
          "disponibilite": "taxon",     // validateurs de visu_config ; monde espece seulement
          "min_rang": "famille",
          "min_rang_sens": "haut" }
      ],
      "presentation": { "titres": "page" } // pas de champ `ordre` : refusé à l'écriture, ignoré à la lecture
    }
  }
}
```

Les énumérations et les bornes du schéma sont **dérivées** des constantes du noyau, jamais recopiées : un membre ajouté au noyau et oublié dans le schéma ferait refuser en 422 tout re-post de l'écran.

La couleur d'une section passe par `JETONS_COULEUR_SECTION` : chaque jeton nomme sa couleur et son **encre du site** (`--color-accent` et `--color-accent-ink-site`, `--color-primary` et `--color-primary-ink-site`). Un jeton n'entre dans la table qu'avec son encre. Le titre et le trait de section lisent l'encre, la couleur brute ne sert qu'aux surfaces qui la mesurent. Le rendu se fait par `var(...)`, donc fonctionne en preview sans résoudre le thème. Les couleurs de graphique (`--color-chart-*`) n'ont pas d'encre et n'entrent pas.

## Les défauts de la présentation

Une seule constante gelée, `PRESENTATION_PAR_DEFAUT`, que les tests réutilisent. Chaque champ absent ou illisible prend son défaut, sans toucher aux autres.

| Champ | Défaut | Monde | Lu par `classique` | Lu par `lateral` |
|---|---|---|---|---|
| `disposition` | `classique` | les deux | (c'est elle qui choisit) | (c'est elle qui choisit) |
| `titres` | `sommaire` | les deux | oui | non : le titre de chaque section est toujours dans la page (la section ouverte reçoit le focus sur son `h2`) |
| `ordre` | `visiteur` | territoire seulement | oui | oui : la composition ne dépend pas de la disposition |
| `sommaire.description` | `true` | les deux | oui | non : la description est dans l'en-tête de la section ouverte, l'arbre du bandeau latéral reste compact |
| `sommaire.pilules` | `false` | les deux | oui | non : les pilules sont toujours dans l'arbre, où sommaire et chipset fusionnent (aucune sous `?lock=1`) |
| `sommaire.position_bouton` | `centre` | les deux | oui | non : pas de bouton flottant avec le bandeau latéral, l'arbre est dans la colonne de gauche |
| `section_initiale` | aucun | les deux | non (inerte) | oui |
| `sections_ouvertes` | `visiteur` | les deux | non (inerte) | oui |

Un champ que la disposition courante ne lit pas reste stocké et réglable : changer de disposition le retrouve. Deux fonctions du module feuille disent ce que la page applique et les lecteurs passent par elles, jamais par la valeur stockée : `titresEffectifs` (`page` en `lateral`, `titres` sinon. Lue par les hooks de composition seulement, garde `titresEffectifsCablage.test.ts`) et `reglagesSommaireLus` (en `lateral`, pilules toujours et description jamais. Lue par `deriverDispositif`). Une troisième dit où la page rend la rangée de pilules d'une section : `pilulesDansLaPage` (`sousLeSeuil` en `lateral`, où l'arbre du bandeau latéral les porte à partir de 1024 px. `partout` sinon. Lue par les hooks de composition, appliquée par `GroupePage`). `section_initiale` et `sections_ouvertes` sont lus par l'accordéon ([La disposition](#la-disposition), story `backlog-bandeau-4`), dans le bandeau latéral (story `backlog-bandeau-5`). Côté espèces, `ordre` est absent du type résolu : la fiche passe `'admin'` en littéral.

### La section ouverte au chargement et la règle des sections ouvertes

- `sections_ouvertes` : `visiteur` (« Au choix du visiteur » : interrupteur « Une à la fois / Toutes », la page s'ouvre en « Une à la fois »), `une` (« Toujours une à la fois », pas d'interrupteur), `toutes` (« Toujours toutes », ni accordéon ni interrupteur). Hors énumération : écartée champ par champ, le défaut s'applique.
- `section_initiale` : un pointeur unique, jamais un booléen par section. Le résolveur ne le garde que s'il désigne une section lisible des blocs stockés du monde ; sinon (hors forme, section absente, aplatie par la règle 4, monde sans blocs lisibles) il est écarté, sans rendre le monde illisible et ce par la lecture commune au résolveur, à l'assainisseur et à `retirerInconnus`. Absent, aucun défaut : le rendu ouvre la première section servie qui a des données. Une section indisponible sur une fiche est un fait de rendu : le pointeur la garde, le repli se fait au rendu.

## Le résolveur

`resolveLayoutConfig(monde, stored, historique)` rend `{ blocs, presentation, origine, ajoutees, inconnus }`. Il **ne lève jamais**, sur tout JSONB.

Ses trois arguments sont **requis** (`stored: unknown`, `historique: { stats_config, visu_config }`) : un câblage oublié ne doit pas compiler en rendant le statu quo. Passer `undefined` explicitement reste légal.

- `origine` : `reglee` (des blocs stockés lisibles), `derivee` (aucun bloc lisible, racine plate de l'ordre historique), `illisible` (le monde porte ce que le code ne connaît pas, voir plus bas).
- `ajoutees` : les clés que la réconciliation a ajoutées en fin de racine, dans l'ordre d'ajout ; l'éditeur les signale comme nouveaux graphiques à ranger.
- `inconnus` : les chemins de ce que le code ne connaît pas (`version`, `mondes.territoire.blocs[2]`, `mondes.espece.presentation.disposition`…), pour que l'éditeur les nomme.

Ce qui descend vers les pages est `LayoutMondePublic` (`blocs`, `presentation`, `origine`). `aplatirMonde(monde)` donne les clés dans l'ordre du layout, première occurrence gardée. Les deux sont exportés par le module feuille, que `ficheVisibility.ts` peut importer sans cycle.

L'état « aucune section » se lit sur l'**absence de bloc `section`** dans les blocs résolus, jamais sur `origine` : un monde réglé peut n'avoir aucune section.

## Le repli

« Ne lève jamais », repli sur **le statu quo de l'ordre** : la racine plate dérivée de `stats_config` ou `visu_config`, aucune section. Ni le défaut d'une autre clé, ni « rien ».

## La dérivation historique

Sans blocs lisibles pour le monde, aucune migration : le résolveur dérive.

- **Territoire** : les entrées de `stats_config` dont la `key` est au registre, triées par `order` numérique (stable sur l'indice ; un `order` non numérique va en fin, à son indice), dédoublonnées (première occurrence de l'ordre trié), puis les clés de `STATS_REGISTRY` absentes, dans l'ordre du registre. C'est l'ordre de la page publique, qui trie par `order` ; l'écran admin, qui écrit `order: i`, rend le même ordre pour toute valeur qu'il a écrite.
- **Espèces** : `ficheAdminEditorOrder(fiche)`, `fiche` gardé seulement s'il est un tableau de chaînes, `[]` sinon (« aucun ordre stocké »).
- La dérivation ne lit que `order`. `visu_config.order.territoire` est un champ mort (ADR-SOMMAIRE-01, §2.5) : elle ne le lit pas.

Écarts connus entre la dérivation et les lecteurs historiques, exclus du test d'équivalence :

- territoire, `order` non numérique : le store trie avec `NaN` (ordre indéfini), la dérivation range l'entrée en fin ;
- territoire, clé dupliquée dans `stats_config` : le store la rend deux fois, la dérivation une fois ;
- espèces, doublon dans `order.fiche` : `orderFicheCatalog` garde la **dernière** occurrence et la dérivation en hérite ; un layout réglé garde la **première** (règle 3). Avant la story `backlog-sommaire-10`, une native listée deux fois sortait aussi **deux fois** du catalogue de la fiche (seed, chipset) : la bascule l'a fait disparaître, écart volontaire n° 2 ;
- espèces, `order.fiche` qui n'est pas un tableau de chaînes : les fiches levaient (`custom.map`), la dérivation le lit comme « aucun ordre » (écarts volontaires n° 1 et 1 bis de la story `backlog-sommaire-10`) ;
- espèces, ex aequo de l'ordre de lecture (`FICHE_PLACEMENT` porte `order` 32, 35 et 38 en double et les natives non listées tombent à 999) : leur ordre relatif dépend de l'ordre d'entrée du tri stable.

## La réconciliation d'un monde réglé

Quand `blocs` est lisible, le résolveur ne perd jamais une stat du catalogue (`catalogueDuMonde(monde)` : l'ordre de `STATS_REGISTRY` pour le territoire, 35 clés. `ficheAdminEditorOrder()` pour les fiches, 37 clés). Règles, numérotées comme dans les tests :

1. un bloc de type inconnu est ignoré et le monde devient `illisible` ;
2. une clé hors catalogue du monde est écartée (graphique retiré) ;
3. une clé dupliquée garde sa **première** occurrence, racine et sections confondues ;
4. une section illisible (`id` hors forme ou déjà vu, titre vide, trop long ou déjà vu), une section imbriquée et toute section au-delà de la 30ᵉ sont **aplaties à leur position** : leurs stats restent dans l'ordre ;
5. un attribut optionnel illisible est écarté champ par champ (`description`, `style.couleur`, `disponibilite`, `min_rang`, `min_rang_sens`) et les trois derniers toujours sur le monde territoire ; dans `presentation`, de même pour une `disposition` qui n'est pas une chaîne, pour `titres`, `ordre`, `sommaire.*`, `sections_ouvertes` hors de leur type ou de leur énumération et pour un `section_initiale` qui ne désigne aucune section lisible. Une `disposition` chaîne hors `DISPOSITIONS` n'est pas écartée : elle rend le monde `illisible` ;
6. les clés du catalogue absentes du layout sont ajoutées **en fin de racine**, dans l'ordre du catalogue et listées dans `ajoutees` ;
7. une section vide est gardée (invisible côté visiteur, l'admin la voit).

Le titre lu est rogné (`trim`).

## Le monde illisible

Un monde est `illisible` quand la ligne porte une **version** inconnue (alors les deux mondes le sont), ou quand il contient un **type de bloc** inconnu, une **clé** inconnue à n'importe quel niveau, ou une **`disposition`** chaîne hors `DISPOSITIONS`. Une valeur illisible sur un champ connu ne compte pas : elle est écartée par la règle 5.

- Version inconnue : rien n'est lu ; chaque monde rend la dérivation et la présentation par défaut.
- Sinon : le monde est lu au mieux (ses blocs stockés, sa présentation champ par champ, `disposition` résolue à `classique`).

Le rendu reste celui d'aujourd'hui et l'information remonte aux écrivains : l'assainisseur rend ce monde tel quel, l'écriture refuse de l'écraser, l'éditeur refuse d'enregistrer avec un message. Scénario couvert : un code plus récent écrit un type de bloc ou une version de plus. Un retour arrière de déploiement remet un code plus ancien. L'admin déplace un graphique et enregistre. Sans `illisible`, le contenu du code plus récent serait effacé en silence.

Règle, en une phrase : **ce que le code ne connaît pas, il le lit au mieux et ne l'écrit jamais.**

## L'assainisseur, la sortie d'un monde illisible, la proposition

- `sanitizeStoredLayoutConfig(stored)` (argument requis) prépare le re-post de l'écran : `{}` ou `{ version: 1, mondes }`. Il préserve l'absence (un monde absent reste absent, un champ de présentation absent aussi), écarte l'illégal sans le clamper (règles 2 à 5, dont `ordre` sous `espece`) et ne matérialise ni défaut, ni dérivation, ni règle 6. Il rend **tel quel, même référence**, un monde `illisible` et une ligne de version inconnue. Un monde que le code ne nomme pas et une clé inconnue à la racine de la ligne sont écartés : l'écriture se fait par monde et ne réécrit pas la racine. Propriété testée : pour toute entrée sans contenu illisible, la sortie passe `layoutConfigSchema`.
- `retirerInconnus(monde, stored)` est la seule sortie d'un monde `illisible` (geste « Retirer les réglages inconnus ») : un monde stocké dont `blocs` est le rangement lu au mieux (présent seulement si le monde stockait des blocs lisibles, jamais une dérivation figée) et `presentation` la présentation stockée sans ses inconnus ni une disposition hors `DISPOSITIONS` (`{}` si rien ne reste, jamais un défaut). Propriétés testées : la sortie passe le schéma du monde et le monde remplacé par elle n'est plus `illisible`.
- `proposerLayout(monde, ordre, genererId)` (« Partir des sections proposées ») range `ordre` dans les sept sections de lecture de `src/lib/charts/sections.ts`, devenues une proposition : `kpiCards` et `fiche.kpi` (`CLES_HORS_SOMMAIRE`) restent à la racine, en tête ; une clé que `sectionOf` ne connaît pas reste à la racine, après elles ; les autres vont dans une section par `SectionId`, dans l'ordre `SECTION_ORDER`, titrée par `SECTION_LABELS`, l'ordre reçu conservé. Une section que rien ne peuple n'est pas créée (pas de « Présentation » sur le territoire). La sortie passe le schéma.
- `genererIdSection(existants, aleatoire)` est le **seul** générateur d'`id` : l'éditeur et `proposerLayout` le reçoivent. Il retire sur collision et lève après cent tirages en collision (seul un aléatoire défaillant y arrive). Aucune clé de stat ne commence par `sec-` (test), ce qui garde les `id` de section disjoints des clés dans l'éditeur.

⛔ Ne jamais poster la sortie du résolveur : elle figerait en base la dérivation et les défauts de présentation et rangerait une stat ajoutée par la règle 6 sans que l'admin l'ait vue.

## Portées et écriture

Ouverte en écriture, en lecture et en preview par la story `backlog-sommaire-5-ecriture-layout-par-monde` (ligne de `PORTEES`, `admin-config-portees.test.ts`). Aucun lecteur ne la consomme encore. `layout_config` figure dans les deux whitelists : `ALLOWED_API_KEYS` (écriture) et `PUBLIC_CONFIG_KEYS` (lecture). ⚠️ Oublier la seconde est un échec muet : le POST réussit et le visiteur garde la dérivation pour toujours. L'oubli retire aussi du GET admin les jetons par monde. Pas de cache de module : le résolveur est pur, `revalidateTag('admin-config')` suffit.

### Deux portes d'écriture

| Porte | Qui | Ce qu'elle fait |
|---|---|---|
| `layout_config` (clé entière) | opérateur, seed | remplace la ligne. Geste explicite, aucun refus d'écrasement. Aucun écran ne l'emploie (garde de dépôt, valve `layout-config-write-exempt:`) |
| `layout_config_monde` (clé logique, `LAYOUT_CONFIG_MONDE_API_KEY`) | les écrans Graphiques des deux mondes | écrit un ou deux mondes, feuille par feuille, par `jsonb_set` |

⛔ Les deux mondes se règlent depuis deux pages distinctes. Un écran qui posterait la clé entière effacerait l'autre monde, toast vert : c'est le piège n°1 de `kpi_placement`.

### Le fragment

`{ mondes: { territoire?: { blocs?, presentation? }, espece?: { blocs?, presentation? } } }`, validé par `layoutConfigFragmentSchema`. Ce schéma est construit sur les mêmes objets `layoutTerritoireSchema` et `layoutEspeceSchema` que le schéma complet : mêmes blocs, mêmes refus, même raffinement de catalogue et de doublons, au même chemin. `.strict()` à chaque niveau : une `version` dans le fragment est refusée.

Les feuilles sont `mondes.<monde>.blocs` et `mondes.<monde>.presentation` (`FEUILLES_MONDE_LAYOUT`), chacune écrite entière. Un enregistrement de la présentation seule ne renvoie pas les blocs.

Le fragment est **refusé, jamais assaini** (422 qui nomme la clé et le champ, `mondes.espece.presentation.ordre` pour D-S12). C'est l'écran qui passe sa valeur par `sanitizeStoredLayoutConfig` avant de poster. Sont aussi refusés en 422, sans requête : un payload mixte (un monde valide, l'autre non), aucun monde, un monde sans feuille, une `disposition` hors `DISPOSITIONS`.

### Le pointeur de section : 422 nommé

`presentation.section_initiale` doit désigner une section du monde **tel qu'il sera après l'écriture**. Le refus nomme `mondes.<monde>.presentation.section_initiale` (« la section « … » n'existe pas dans ce monde »). Trois cas, parce que les deux feuilles s'écrivent séparément :

| Ce que le fragment porte | Où le pointeur est contrôlé |
|---|---|
| `blocs` et `presentation` (ou la ligne entière) | dans le schéma, contre les `blocs` du même monde. La ligne entière refuse aussi un pointeur sans `blocs` (le monde se dérive, sans section) |
| `presentation` seule | dans `verifier`, sous le verrou, contre les blocs stockés lus comme le résolveur les lit (`refusPointeurSection`), après le refus d'écrasement, qui garde la priorité (409 avant 422) |
| `blocs` seuls | nulle part : un pointeur stocké qui ne désigne plus rien est écarté à la lecture et le refuser bloquerait l'admin sur un réglage posé en `psql` |

### L'UPSERT

`preparerLayoutConfigMonde` (pure, `adminConfig.ts`) émet un UPSERT dont la branche `UPDATE` :

1. repart de la valeur si c'est un objet, sinon de `{"version":1}` (une valeur scalaire posée en `psql` ne bloque pas le tenant) ;
2. pose `version: 1` seulement sur un objet qui ne porte ni `version` ni `mondes`. ⛔ Jamais un `COALESCE` : il tamponnerait en v1 une ligne qui porte `mondes` sans `version` ;
3. garantit `mondes`, puis chaque monde écrit (repris s'il est un objet, `{}` sinon) ;
4. pose chaque feuille présente.

La branche `INSERT` (ligne absente) insère `{ version: 1, mondes }`. Noms de monde et de feuille : constantes du noyau. Valeurs en `$N::jsonb`. Le `RETURNING` rend le jeton de chaque monde écrit et de lui seul.

### Refus d'écraser un réglage illisible : 409 `layout_illisible`

`verifier` relit la ligne par le client du lot, après le `FOR UPDATE` et applique `refusEcrasement(stocke, fragment)` (noyau pur). Refus quand :

- la ligne porte une `version` inconnue ;
- la ligne porte `mondes` sans `version` ;
- un monde que le fragment **écrit** est `illisible` (clé inconnue comprise). Un monde illisible que le fragment n'écrit pas ne bloque rien.

Le corps nomme ce qui serait perdu : `{ error: 'layout_illisible', cle, raison, champ: 'mondes.<monde>', inconnus }`, sans `champ` pour un refus de la ligne. Le code est distinct de `conflit_version` : recharger la page ne répare pas un monde illisible. L'écran le traduit par `messageLayoutIllisible` (`src/lib/adminMessagesEcriture.ts`, story 14a), qui nomme les sections du monde refusé.

Seule une entrée de lot portant `ecraser_illisible: true` lève le refus d'un monde : c'est le geste « Retirer les réglages inconnus » (story 14a). Le monde écrit repart alors de `{}`, pour qu'une clé inconnue à la racine du monde ne survive pas aux deux feuilles posées. Le drapeau ne lève jamais un refus de la ligne. Les autres sorties sont l'écriture entière et « Réinitialiser ».

### Une version par monde

Mécanisme générique de **portée** (`chemins` dans `ECRITURES_LOGIQUES`). Le jeton d'un monde est `md5((value #> '{mondes,<monde>}')::text)`, calculé dans la base, jamais en JS (`JSON.stringify` n'a pas la forme du texte jsonb). Écrire l'autre monde ne le périme pas : un admin seul qui garde un brouillon Espèces, enregistre Territoires puis Espèces, ne reçoit pas de faux « modifié ailleurs ».

- GET : `versions['layout_config_monde.<monde>']`, si la ligne existe (monde absent : `null`).
- Lot : jeton de forme `^[0-9a-f]{32}$` (un horodatage : 400 « Version illisible ») ; une entrée versionnée ne porte qu'un monde (400 sinon) ; comparaison sous le `FOR UPDATE`, avant `verifier` ; écart : 409 `conflit_version`. Le 200 rend `versions['layout_config_monde.<monde>']` des mondes écrits.
- La route unitaire refuse toute clé logique à portées (400 « Écriture par lot seulement ») : elle n'ouvre pas de transaction.

### Réinitialiser

« Réinitialiser » (`src/app/api/admin/reset/route.ts`) efface la ligne (`DELETE`), les deux mondes : l'absence vaut la dérivation. Le refus d'écrasement ne s'y applique pas.

### Preview

`layout_config` est dans `previewAdminConfigSchema` par **le même objet** que l'écriture entière (`layoutConfigSchema`) : ce qu'un écran poste est ce qu'un `?preview=` peut porter. L'exception de `backlog-bandeau-1` (un schéma d'aperçu qui acceptait `lateral` avant l'écriture) est retirée par `backlog-bandeau-5`, qui rend `lateral` écrivable. Les écrans postent la clé logique. Le point de capture du bac à sable la recompose en clé entière (`TRADUCTION_CLE_LOGIQUE`), fusion à **deux niveaux** : `{ ...base, version: base.version ?? 1, mondes: { ...base.mondes, [m]: { ...base.mondes[m], ...fragment.mondes[m] } } }`. Un spread de surface effacerait l'autre monde, un spread à un niveau l'autre feuille. Une base de version inconnue n'est jamais rabattue en v1 : refusée par le schéma, retirée et nommée dans l'aveu. Rien n'est écrit dans le bac à sable : la garde contre l'écrasement d'un monde illisible y est celle de l'écran.

Budget du lien (mesuré le 2026-10-18, `previewChargeLayoutConfig.sommaire5.test.ts`) : la charge typique (sections proposées sur les deux mondes, 13 descriptions de 120 caractères) tient sur le fixture réel, 5 764 caractères sur 6 000. Avec des descriptions incompressibles, c'est le logo qui cède sa place, nommé dans l'aveu. La charge maximale (30 sections de 300 caractères par monde) ne tient pas : retirée `trop-lourde`, nommée.

Aucune route de `src/app/api/**` ne lit la clé : rien à câbler côté cache partagé. La première qui la lira passera par `requetePorteUnPreview()` et `entetesSelonPreview()` (méta-patron 12).

## Sémantique de la racine

La racine est **positionnelle**. Chaque suite de graphiques hors section forme, à sa place entre les sections, un **groupe sans titre**, avec ses pilules et son « Tout effacer ». Les nouveaux graphiques vont en fin de racine : un groupe sans titre après la dernière section. Le sommaire peut regrouper les graphiques de la racine dans une rangée de tête : c'est un panneau de commande, pas le flux.

## Disponibilité d'une section sur fiche

Un même layout sert les deux fiches du monde Espèces, alors que leur catalogue dépend du contexte et du rang : sur la configuration par défaut, la fiche espèce rend 13 clés, les fiches règne et embranchement 36, classe et ordre 31, famille 27. Une section ne s'affiche donc que sur les fiches où elle a quelque chose à montrer. Le noyau est [`src/lib/visu/sectionDisponibilite.ts`](../../src/lib/visu/sectionDisponibilite.ts), pur.

- **Dérivé ET déclaré.** Une section s'affiche sur une fiche si au moins un de ses graphiques y est *rendable* (`ficheGetAdminOrder` : non masqué, autorisé par sa disponibilité et sa fenêtre de rang, éditoriaux compris, KPI épinglé retiré), **et** si sa `disponibilite`, son `min_rang` et son `min_rang_sens` autorisent la fiche. Ce sont les évaluateurs des stats (`disponibiliteAuthorizes`, `passesSeuilRang`), sans seconde inégalité de rang : un seuil est sans effet sur la fiche espèce, un seuil illisible est ignoré, un sens illisible vaut `haut` et la restriction tient. « Rendable » n'est pas « visible par défaut » : une section dont tous les graphiques sont éteints reste affichée.
- **Jamais d'élargissement.** Une section ne fait apparaître aucun graphique que la fiche ne rendrait pas : `disponibilite: 'espece'` sur des graphiques absents de la fiche espèce laisse la section invisible.
- **Une section absente emporte ses graphiques, dans les deux modes.** Sur une fiche où la section est indisponible, ses graphiques disparaissent avec elle, chipset et pilules compris, que les titres soient dans la page ou dans le sommaire (`clesDesSectionsIndisponibles`). Sortir un graphique de la section lui rend sa propre disponibilité.
- **Un filtre de rendu.** Le résolveur rend toutes les sections ; l'hôte filtre la sortie de `ordonnerPourAffichage` (`filtrerGroupesDisponibles`, les groupes de racine restent toujours). Ni `ficheVisibility.ts` ni `layoutConfig.ts` n'importent le module.
- **Hors champ.** Les gates qui dépendent des données (cardinalité, cubes paresseux) se traitent au rendu : une section vide faute de données n'est pas une section indisponible. Le monde territoire n'a ni disponibilité ni rang.
- **Des données, pas de phrase.** Pour l'écran, `contextesOuSectionInvisible` rend les fiches où la section ne s'affichera pas, chacune avec sa cause (`derive` : aucun graphique rendable ; `declare` : la restriction de la section l'exclut). Les phrases d'information et d'avertissement sont écrites par l'écran admin, sous sa garde de rédaction.

## Politique de version

- Un **ajout** (type de bloc, champ optionnel) ne monte pas `version`.
- `version` ne monte que pour un changement non additif, avec une montée pure v1 vers v2 dans le noyau, appliquée à la lecture.
- Le code n'écrit que la dernière version qu'il connaît ; le déploiement précède la première écriture.
- Une ligne de version inconnue est `illisible`, jamais réécrite. Une `version` absente avec `mondes` présent est refusée à l'écriture et ignorée à la lecture.

## Ajouter un type de bloc

Mécanisme, sur un type fictif `exemple_fictif` :

1. ajouter `'exemple_fictif'` à `TYPES_BLOC` et un membre à `BlocContenu` (ou à `Bloc` s'il ne vit qu'à la racine) ;
2. ajouter sa branche `.strict()` au schéma, là où il peut vivre : racine, section, ou les deux (la profondeur 1 relève de l'ADR) ;
3. décider s'il porte une `cle` de stat (il entre alors dans la règle de doublon et le contrôle de catalogue) ou son propre `id` opaque (hors règle de doublon) ;
4. mettre à jour ses consommateurs : l'ordonnancement d'affichage, la disponibilité des sections, la garde de câblage de l'ordre, le rendu du sommaire, le rendu dans la page, l'éditeur, `proposerLayout` et la lecture du noyau (`reconcilier`, `aplatirMonde`) ;
5. s'il a une disponibilité, reprendre les trois noms `disponibilite`, `min_rang`, `min_rang_sens` ;
6. ne pas monter `version` (ajout) ; un code plus ancien verra le monde `illisible`, le lira au mieux et ne l'effacera pas. C'est voulu : ne pas « réparer » l'assainisseur pour qu'il écarte le type inconnu.

## Frontière

- Profondeur 1 : une section contient des graphiques, jamais une section.
- Le texte n'est jamais interprété. `description` : texte brut. Un lien, du gras ou un retour à la ligne relèvent d'un type de bloc, pas d'une option de la description.

Rupture assumée du statu quo : sans réglage, aucune section ni sommaire, là où le groupement s'affichait jusqu'ici par défaut sur smartphone et tablette (voir l'ADR). Cette page ne change aucun rendu. La bascule se fait quand les lecteurs passent à la clé.

## La disposition

Une seule liste (story `backlog-bandeau-5`) : `DISPOSITIONS = ['classique', 'lateral']`, lue par le noyau et par les schémas d'écriture et d'aperçu. `classique` a pour libellé admin « Tableau de bord », `lateral` « Bandeau latéral ». De `backlog-bandeau-1` à `backlog-bandeau-4`, `lateral` était lue et aperçue mais refusée à l'écriture (`DISPOSITIONS_ECRIVABLES`, supprimée). Elle s'écrit depuis que le bandeau latéral existe. L'admin la choisit à l'écran Graphiques, carte « Affichage des sections » (story `backlog-bandeau-6`, [Libellés et champs](#libellés-et-champs)). Elle s'écrit aussi par la ligne entière de l'opérateur, ou `psql`.

Une valeur **chaîne** stockée hors `DISPOSITIONS` rend le monde `illisible`, pour qu'un code plus ancien ne ramène jamais en silence un tenant réglé sur une disposition future au tableau de bord. Une valeur qui n'est pas une chaîne est écartée champ par champ. « Retirer les réglages inconnus » garde `lateral`.

### L'accordéon des sections (story `backlog-bandeau-4`)

En `lateral`, la page rend par sections quel que soit `titres` (`titresEffectifs`) et ses sections fonctionnent en accordéon. En `classique`, rien ne change.

- **Quand.** Le noyau pur `src/lib/charts/accordeonSections.ts` (`regleAccordeon`) : actif en `lateral`, sous `sections_ouvertes` `une`, ou `visiteur` avec l'interrupteur sur « Une à la fois » (l'état d'arrivée) ; jamais avec moins de deux entrées au sommaire, sous `donneesLimitees` (fiche) ni en mode présentation. L'interrupteur « Une à la fois » (`role="switch"`, en tête de la liste du sommaire) n'existe que sous `visiteur`.
- **Où vit l'état.** Le store dédié `src/store/accordeonStore.ts` : la section ouverte, les sections déjà ouvertes, l'interrupteur, l'export en cours. Il ne porte ni filtre, ni `visibleStats`, ni `statsOrder` : replier n'est pas masquer, `?stats=` ne change pas. Chaque page l'alimente une fois par `useAccordeonSections` et passe le résultat à sa grille, à `SectionTOC` et à `MenuPage`.
- **L'arrivée.** La section ouverte au chargement suit, dans l'ordre : le fragment `#<id>` ; la section de la première statistique de `?stats=` qui en a une ; la section déjà ouverte avant une navigation client (si elle n'affiche rien sur la nouvelle page, la première qui affiche quelque chose et une ligne le dit) ; `section_initiale` ; la première entrée qui affiche quelque chose ; la première entrée. Chaque candidat doit être une entrée du sommaire : une section indisponible sur cette fiche passe au suivant, sans erreur.
- **Le rendu.** Une section jamais ouverte n'est pas montée ; une section ouverte puis fermée reste montée sous `hidden` (MapLibre ne se réinitialise pas) ; un groupe sans titre de la racine est toujours visible, à son rang. La section ouverte est une région (`id="accordeon-<id>"`) que vise l'`aria-controls` de son entrée (`aria-expanded`), finie par « ‹ Précédente » et « Suivante : <titre> (n) » : « Suivante » pleine à la couleur d'accentuation (texte `--color-on-accent`), « Précédente » en contour de 2 px à l'encre d'accent du site, texte à l'encre de la page ; 44 px de haut à toutes les largeurs, anneau de focus à l'encre d'accent du site (story `backlog-sommaire-17`, D-S35). Une section qui sort des entrées (catalogue changé) laisse la place à la première qui affiche quelque chose. Les sections rendues en « Toutes » ou pendant un export restent montées au retour en « Une à la fois » ; ce retour ouvre la section que le visiteur lisait. Elle n'est jamais masquée par la règle du cas vide : toute éteinte, elle le dit et renvoie au sommaire ; vidée par un filtre, « Aucune donnée à afficher dans cette section » et « Retirer les filtres ».
- **Le geste.** Choisir une entrée, une pilule d'une section fermée, Précédente ou Suivante ouvre la section, remonte en haut de la section (ou sur la carte de la statistique, pour la pilule) et met le focus sur son titre. Le geste écrit le fragment `#<id>` par `history.replaceState` (aucune entrée d'historique, requête intacte) ; l'arrivée n'écrit rien ; « Toutes » le retire. Les liens de partage portent le fragment en accordéon actif et seulement s'ils visent la page affichée ; jamais l'interrupteur.
- **Impression et export.** Ctrl+P imprime la section ouverte, précédée d'une ligne qui nomme les autres (visible à l'impression seulement). L'export (PDF, ZIP) monte et montre toutes les sections le temps de la capture : il vaut toujours « toute la page ». Le choix « Cette section » n'existe pas encore.
- **Le contenant.** L'arbre est la liste du sommaire : dans le bandeau latéral à partir de 1024 px, dans le menu de la page en dessous ([Le bandeau latéral](#le-bandeau-latéral-story-backlog-bandeau-5)).
- **Les cibles.** Une ancre interne qui vise une carte d'une section fermée ouvre d'abord sa section (`CLE_DE_L_ANCRE` : `#statuts-espece` à l'arrivée, le lien « voir les N espèces »). Pendant une visite guidée, toutes les sections sont montées et visibles.

### Le bandeau latéral (story `backlog-bandeau-5`)

En `lateral`, hors mode présentation (`bandeauLateralActif`, la seule lecture de `disposition` par les pages), la page territoire et les deux fiches se rangent dans `MiseEnPageLaterale` (`src/components/navigation/`) :

- **À partir de 1024 px**, une colonne de 320 px à gauche, collée en haut au défilement de la page et bornée à la hauteur de la fenêtre, qui défile seule. De haut en bas : la tête de la page (retour, type, nom, actions, chiffres de tête ; montée une seule fois, en colonne : `FicheTete colonne`), les chiffres clés s'ils sont épinglés (`kpi_placement = 'entete'`, lu comme en `classique`), le bandeau « Taxon trop large » de la fiche taxon s'il est là, la diffusion (territoire), le résumé des filtres (la même `FilterBar` / `FicheFiltres` que le menu, en `rendu="menu"`) et le sommaire (`SommaireDuBandeau`). « Modifier les filtres » ouvre l'écran « Filtres » dans le bandeau latéral, qui n'est pas modal. À droite, les graphiques : **une seule colonne sous le seuil, les demi-largeurs côte à côte au-dessus** (D-S31, story `backlog-bandeau-9`, qui amende D-S28). La colonne des graphiques est le conteneur nommé `colonne` (`lg:@container/colonne`) ; la règle `@container colonne (width < 976px)` de `globals.css` met chaque grille de groupe et le duo « En quelques mots » des fiches (`data-paire-demi`) sur une piste tant que la colonne est plus étroite que la grille du classique à 1024 px (976 px de colonne, environ 1368 px d'écran sans barre de défilement, un peu plus avec une barre classique). Au-dessus, les paires sont celles du classique (même noyau, même `?stats=`) : aucune demi-carte n'est plus étroite qu'en classique à 1024 px. Plus de barre de filtres en page, plus de bouton Sommaire flottant (`SectionTOC boutonFlottant={false}`, qui garde l'unique observateur de la page). Plus de pilules dans la page non plus (correctif D-S37) : la rangée de chaque section et son « Tout effacer » sont cachés (`pilulesDansLaPage`, lu par les hooks de composition et appliqué par `GroupePage`), les pilules sont dans l'arbre et chaque nœud de section dont une pilule est active porte son « Tout effacer », voisin de l'entrée (le bandeau latéral seul : ni le menu, ni le panneau).
- **Sous 1024 px**, la page de `classique` : la tête, les chiffres épinglés et la diffusion à leur place, le menu de la page pour les filtres et le sommaire, la rangée de pilules et le « Tout effacer » de chaque section dans la page. Le résumé et le sommaire du bandeau latéral sont en `display: none`.
- **Les chiffres clés épinglés sont compacts dans le bandeau latéral** (story `backlog-bandeau-8`, D-S36) : à partir de 1024 px, les quatre chiffres de chaque surface tiennent en une grille de deux sur deux, valeur au format court (`chiffreCourt`, `dateCourte`, `periodeCourte`) et libellé court dessous (territoire : Espèces, Menacées, Obs., Dernière obs. ; fiche espèce : Obs., Communes, Période, Dernière obs. ; fiche taxon : Obs., Espèces, Période, Zones). Les précisions de la carte d'aujourd'hui (« 23% des espèces », « 58 protégées », « sur N », le qualificatif de provenance) passent dans l'infobulle de chaque chiffre et dans son nom accessible. Aucun chiffre neuf : chaque surface montre les quatre qu'elle calcule déjà. La forme est choisie par la requête du conteneur nommé `bandeau` (le défileur du bandeau latéral) ; sous 1024 px, la carte de `classique`. La diffusion y est empilée, un bouton par ligne et le défileur garde 12 px entre l'ascenseur et les cartes.
- `kpi_placement = 'flux'` : le bandeau des chiffres clés reste un bloc de la page, à son rang du layout, sous sa forme de `classique` (seuls les chiffres épinglés deviennent compacts).
- À 1024 px, la colonne des graphiques fait 632 px : les graphiques dont la largeur minimale est de 700 px défilent dans leur carte et Top espèces (600 px) aussi (mesure de `backlog-bandeau-5`).
- **Au-dessus du seuil, des demi-cartes défilent dans leur carte et c'est voulu** (D-S31) : au seuil, la page a le profil du classique à 1024 px, jamais pire. Mesuré sans base (`demi-largeurs-lateral-bandeau-9.spec.ts`), largeur de la zone des demi-cartes : 428 px à 1368 px d'écran (comme le classique à 1024 px), 464 à 1440, 500 à 1512, 704 à 1920. Défilent, parmi les demi-largeurs qui déclarent un minimum, quand elles sont affichées et appariées (une demi-largeur orpheline prend toute la ligne) : à 1368 px, les cinq (Top espèces 600, Rythme de découverte 550, Répartition groupes (Pie) 500, Statuts listes rouges 450, Profil biodiversité 450) ; à 1440 px, Top espèces, Rythme de découverte et Répartition groupes (Pie) ; à 1512 px, Top espèces et Rythme de découverte ; à 1920 px, aucune. Entre 1024 et 1367 px, une colonne : seule Top espèces défile, à 1024 px. Aucun `mobileMinWidth` ne bouge pour l'éviter : l'affordance de l'Epic 28 (dégradés, barre de position) dit qu'il y a plus à voir.

« Tableau de bord » (disposition `classique`) n'est pas l'ancien « mode dashboard » des titres : les deux réglages de `titres` (`page`, `sommaire`) vivent dans la disposition `classique`. Les réglages propres au bandeau latéral (`section_initiale`, `sections_ouvertes`) sont à plat dans `presentation`, inertes sous `classique`. En prose, toujours « bandeau latéral », jamais « bandeau » seul : le mot nomme déjà le bandeau des chiffres clés de `kpi_placement` et les bandeaux d'avertissement de l'admin. Le pourquoi : ADR-SOMMAIRE-01, §2.8.

## Le sommaire

Le sommaire est le bouton flottant « Sommaire » et le panneau plein écran qu'il ouvre, sur la page territoire et sur les deux fiches (`SectionTOC`, `src/components/navigation/`), à partir de 1024 px de large. Sous 1024 px, la même liste est dans le menu de la page (`MenuPage`, story `backlog-bandeau-3`), avec les filtres : le bouton flottant n'y existe pas. En disposition `lateral`, à partir de 1024 px, elle est dans le bandeau latéral et le bouton flottant n'existe à aucune largeur (story `backlog-bandeau-5`). Il donne le plan que l'admin a rangé.

1. **Source.** Les sections du monde de la page, dans l'ordre de l'admin, jamais dans l'ordre où le visiteur a coché ses graphiques : le sommaire reste une carte stable. Le composant ne lit aucun store de composition : chaque page lui passe ses entrées toutes faites.
2. **Montage.** Le sommaire se monte dès qu'**une** section est présente sur la page. Une section n'a pas d'entrée si aucun de ses graphiques n'est au catalogue de la page (registre filtré par l'admin sur territoire, `ficheGetAdminOrder` sur fiche), ou si elle est indisponible sur cette fiche ([Disponibilité d'une section sur fiche](#disponibilité-dune-section-sur-fiche)). Une section dont le visiteur a tout masqué garde son entrée, grisée, à 0. Sans section, aucun sommaire, sur aucun appareil (la rupture est décrite par [l'ADR](../adr/sommaire-layout-config-sections.md)) ; en mode présentation (`?view=present`), aucun sommaire non plus. Le réglage `titres` ne le retire jamais : le sommaire existe dans les deux modes.
3. **Contenu.**

   | Champ | Effet | Défaut | Quand il est lu |
   |---|---|---|---|
   | (aucun) | le titre de la section et le nombre de statistiques affichées (pastille), toujours | | toujours |
   | `presentation.sommaire.description` | la description de la section sous son titre, en texte brut, à la ligne | `true` | si la section a une description |
   | `presentation.sommaire.pilules` | sous chaque entrée, une pilule par graphique pilotable de la section, pour l'afficher ou le masquer | `false` | jamais sous `?lock=1` (aucune pilule) |

   La pastille compte ce que la page **affiche** de la section : les graphiques allumés et rendus (un graphique allumé que ses données écartent ne compte pas), les blocs éditoriaux des fiches compris ; rien d'analytique pendant le chargement ni sous « données limitées ». Une pilule est enfoncée exactement quand son graphique est compté. Les graphiques hors section n'ont pas d'entrée : ils restent atteignables par la rangée de tête de l'encart « Statistiques ». Le bouton prend le titre de la section en cours de lecture ; pendant la lecture d'un graphique hors section, il garde le titre de la section précédente.
4. **Ce que le sommaire écrit.** Deux étages. La navigation (ouvrir, sauter vers une section, suivre la section courante) n'écrit jamais rien : ni store, ni `?stats=`, ni historique. La pilule, elle, écrit et exactement comme la case de l'encart : même bascule (`toggleStatVisibility` sur territoire, `toggleStat` sur fiche), même état, même lien de partage, une seule mesure d'audience.
5. **Position.** `presentation.sommaire.position_bouton` (`gauche`, `centre`, `droite`, défaut `centre`, une valeur inconnue vaut `centre`) place le bouton en bas de l'écran, à partir de 1024 px de large, la seule largeur où il existe (`backlog-bandeau-3`, D-S22 ; c'était 640 px avant). En dessous, le **menu de la page** le remplace : une barre collante et son bouton « Menu » ouvrent un menu plein écran qui porte les filtres, la diffusion (territoire) et la même liste du sommaire, avec ses descriptions et ses pilules selon les deux réglages ci-dessus. Choisir une section y ferme le menu et saute à la section. La variation est écrite en CSS (`lg:`, `max-lg:hidden`), jamais par le gabarit lu en JavaScript et elle est inscrite à la liste fermée de [`variation-par-gabarit.md`](../conventions/variation-par-gabarit.md). Le panneau, lui, reste plein écran quelle que soit la position.
6. **Collisions.** Tant que le sommaire est monté, la pile de toasts remonte au-dessus du bouton, à partir de 1024 px (règle hors couche `body:has(> [data-sommaire-flottant]) [data-toaster]` de `globals.css`, sur la variable `--sommaire-flottant-reserve`, que la réserve de hauteur de fin de page lit aussi). La fiche d'un point de la carte, ses crédits et la légende des mailles ne bougent pas. L'indicateur de développement de Next est réglé en haut à gauche (`next.config.js`), sans effet en production.
7. **Ancres.** Chaque graphique rangé dans une section porte `data-section` avec l'`id` opaque de sa section ; un graphique hors section n'en porte aucun. Les émetteurs sont figés par une garde (`sectionAncresEmetteurs.test.ts`).
8. **L'encart « Statistiques ».** Il est groupé par les mêmes sections : la page calcule une seule fois les segments du layout qu'elle peut peupler (`segmentsDeLaSurface`) et les donne au sommaire et à l'encart. Avec une seule section, le sommaire a une entrée, l'encart reste à plat (il ne groupe qu'à partir de deux groupes).
9. **Couleurs.** Texte et accent du sommaire, réglables par l'admin : [`theme.md` § « Le sommaire »](theme.md#le-sommaire-stories-backlog-sommaire-3a-et-3b).
10. **Preuves.** `src/lib/charts/__tests__/sortieSommaire.test.ts` (sortie unique, pilules, pastille), `src/components/navigation/__tests__/SectionTOC.sommaireSeul.test.tsx` (titre, pastille, description, pilules, position, collisions, `titres` jamais lu), `PilulesSection.test.tsx`, `pilulesEquivalenceCase.test.tsx` (pilule et case font le même geste, sur les vrais stores), le rang du dégradé calculé une fois (`degradeDesStatistiques.sommaire-17.test.ts`, `rangsDegrade.hotes.sommaire-17.test.tsx` : même fond pour la case et la pilule sur les trois pages, `rangsDegradeCablage.sommaire-17.test.ts`), les contrastes (`contrastePilules.sommaire-17.test.tsx`) et les classes compilées (`pilulesCompilation.sommaire-17.test.ts`), `src/lib/charts/__tests__/sectionTocCablage.test.ts` (câblage des trois pages), `src/components/navigation/__tests__/MenuPage.test.tsx` (le menu de la page sous 1024 px : même liste, choix d'une section) et les E2E `e2e/preview/sommaire-seul-12.spec.ts`, `e2e/preview/sommaire-position-12.spec.ts` et `e2e/preview/menu-page-bandeau-3.spec.ts`. L'accordéon : `src/lib/charts/__tests__/accordeonSections.test.ts`, `src/hooks/__tests__/useAccordeonSections.test.tsx`, `src/components/navigation/__tests__/accordeon.bandeau-4.test.tsx`, `ZoneDashboards.accordeon.bandeau-4.test.tsx`, `GroupesFichePage.accordeon.bandeau-4.test.tsx`, `src/utils/__tests__/accordeonPartageExport.bandeau-4.test.ts` et `e2e/preview/accordeon-sections-bandeau-4.spec.ts`.

## Les titres dans la page

Réglage `presentation.titres: 'page'` : les titres des sections entrent dans le flux de la page, chaque section porte ses propres boutons et l'encart « Statistiques » disparaît. Le rendu est partagé par les trois pages : l'en-tête d'un groupe est un seul composant (`GroupePage`, `src/components/navigation/EnTeteSection.tsx`), la grille du territoire est rendue groupe par groupe par `ZoneDashboards`, celle des fiches par un seul composant de groupes pour les deux fiches (`GroupesFichePage`, `src/components/fiche-taxon/`). Sur les fiches, le binding du filtrage croisé reste monté une fois par fiche : il ne rend plus la grille, il fournit le rendu des cartes par un contexte (`RenduStatFiche`, `src/contexts/RenduStatFicheContext.tsx`) et sa position dans l'arbre ne dépend pas de l'état de la fiche (un filtre qui vide le résultat ne remonte ni les blocs éditoriaux ni les en-têtes).

1. **Quand le mode s'applique.** Si et seulement si `presentation.titres` vaut `'page'` **et** le monde compte au moins un bloc `section`, même vide : ajouter une section suffit à passer au mode page. Le booléen est calculé une seule fois, dans le noyau de composition (`modePageDe`, `src/lib/charts/composerAffichage.ts`) et décide à la fois du découpage du flux et du rendu par sections ; aucun composant ne relit `presentation.titres`. Sur une fiche, une section indisponible ne change pas ce booléen : si toutes le sont, la page rend ses seuls groupes sans titre. Le mode est servi tel quel, en public comme en aperçu : plus aucun verrou. Sinon (layout absent, aucune section, `titres: 'sommaire'`), chaque page rend exactement le flux d'avant.
2. **Ce qui disparaît, ce qui reste.** L'encart « Statistiques » n'est pas monté, ni en carte ni en feuille sur smartphone et tablette, sur le territoire comme sur les deux fiches. Sur les fiches, la région analytique (« Section Stats relations », « Section Statistiques ») et son titre masqué « Statistiques » partent avec lui : les sections de l'admin ne sont jamais des régions imbriquées dans une région anonyme. Restent le cadre « Filtres », le bandeau des chiffres clés épinglé, le bloc « Observations » de la fiche espèce et le sommaire. La page de comparaison du territoire garde son encart : elle ne rend pas de sections. Hors mode page (layout absent, aucune section, `titres: 'sommaire'`), chaque page rend exactement le flux d'avant, encart compris.
3. **Anatomie de l'en-tête.** Une section est un `<section aria-labelledby>`. Dans l'ordre :
   - le titre, un `h2` en texte brut, `text-2xl` gras, sans cadre ni fond, à l'encre du site de la couleur de la section (point 11) ; son `id` est préfixé par `useId()` (une page peut monter un monde deux fois) et n'est jamais celui d'une ancre ;
   - un trait de 32 × 3 px à la même encre, décoratif (`aria-hidden`) ;
   - la description, s'il y en a une, en gris lisible (4,5:1 sur le fond), limitée à environ 65 caractères par ligne ; sans description, aucun nœud ;
   - la rangée de pilules, une par statistique pilotable du groupe (la même pilule que celle du sommaire). Depuis la story `backlog-sommaire-17` (D-S32), elle reprend l'ancien dessin des cases de l'encart « Statistiques » : un petit rectangle aux coins arrondis, sans croix ni numéro. Affichée : un aplat **opaque** du dégradé primaire vers accent, à son rang dans la liste des statistiques affichées (le même que la case cochée de l'encart : une même statistique, une même couleur), texte `--color-on-degrade`, mesuré. Masquée : le gris des statistiques non affichées (`--color-stat-inactive`), texte blanc et un « + » avant le nom. L'état ne se lit jamais par la couleur seule : le « + » est là si et seulement si la statistique est masquée. La pilule ne lit plus `.sommaire-pilule` : la page ne lui pose qu'une propriété locale, `--pilule-accent` à l'encre d'accent du site, pour son anneau de focus (jamais l'accent du sommaire, mesuré sur un autre fond). D-S32 lève la règle R13-8 de la story 13a (« jamais un aplat sous un texte blanc ») : l'aplat est opaque et son texte mesuré ;
   - le bouton « Tout effacer », en texte, visible seulement si une statistique du groupe est affichée.

   L'en-tête porte `data-section-entete` (l'`id` du groupe), qui se lit par `getAttribute`, jamais par un sélecteur construit : l'`id` d'un groupe de racine peut contenir un point (`racine:fiche.kpi`). Il porte `scroll-margin-top`, la marge des ancres (1,5 rem). Rythme : 48 px entre le bas du bloc précédent et le haut du titre (l'écart de la pile est complété, jamais ajouté), 16 px entre l'en-tête et la grille. Cibles : 36 px de haut pour les pilules sous 1024 px, 28 px au-dessus (D-S33 : WCAG 2.5.8 tenu, 44 px non tenu pour les pilules, écart décidé), 44 px pour le bouton.
4. **Groupes sans titre.** Une suite de statistiques à la racine forme, à sa place, un groupe sans titre. Ce n'est pas un `<section>` : seulement sa rangée de pilules et son « Tout effacer ». Quand il suit une section, il reçoit un `h2` masqué « Autres statistiques », pour que ses blocs ne paraissent pas appartenir à la section précédente. Son `id` vient du noyau : `racine:<première clé>`, ou `racine:fin` en fin de page, où tombent aussi les statistiques que le layout ne range pas. Ses noms disent où il est (« avant la section … » ou « en fin de page ») ; deux groupes sans titre au même nom prennent un rang (« …, en fin de page, 2 »).
5. **L'ordre.** Les groupes suivent l'ordre de l'admin. Dans un groupe, l'ordre est celui que rend le noyau de composition (`composerAffichage`, `src/lib/charts/composerAffichage.ts`) : sur le territoire, `presentation.ordre` (`admin`, ou `visiteur`, l'ordre de clic dans chaque section, par défaut) ; sur les fiches, toujours l'ordre de l'admin. Aucun composant ne trie. Le store garde l'ordre brut et `?stats=` le porte : une même suite de gestes donne le même lien dans tous les modes.
6. **Les demi-largeurs, groupe par groupe.** Chaque groupe rend une seule grille, avec les classes de la grille d'avant. Les blocs hors grille (blocs éditoriaux des fiches, table `fiche.especes` de la fiche taxon) y prennent la pleine largeur, à leur rang du layout, avec leurs conditions d'affichage d'avant : jamais une sous-grille entre deux blocs. Les colonnes se calculent par groupe : deux demi-largeurs se font face, la dernière demi-largeur impaire d'un groupe s'élargit ; une demi-largeur ne traverse jamais un titre et ne s'apparie jamais avec une carte d'un autre groupe. Un layout « demi, éditorial, demi » rend « demi, demi, éditorial ». Afficher ou masquer une statistique, ou « Tout effacer », ne remonte rien dans les autres groupes (clés React : l'`id` du groupe, puis la clé de la statistique).
7. **Les cas vides.** Une seule fonction pure décide, pour chaque groupe, ce que JS sait (`etatVideDuGroupe`, `src/lib/charts/etatVideGroupe.ts`), sur le territoire comme sur les fiches. Le vide rendu de l'intérieur (une carte de fiche qui rend `null`, un bloc éditorial qui sort vide, un gate de données) n'est connu qu'au rendu : une règle CSS de `globals.css` le traite, sur les seuls groupes que la fonction a déclarés éligibles.

   | Cas | Condition | Ce qui reste | Ce qui disparaît | Sous `?lock=1` |
   |---|---|---|---|---|
   | 1, rien à rendre | aucun membre au catalogue de la page (registre filtré par l'admin ; sur fiche, section indisponible pour ce contexte ou ce rang) | rien | le groupe entier : titre, pilules, ancres ; ses graphiques ne passent jamais dans un groupe sans titre | idem |
   | 2, aucune donnée | aucun bloc du groupe ne rend **et** aucun membre pilotable n'est éteint | rien | le groupe entier, par la règle CSS | idem, la seconde condition étant toujours vraie (aucune pilule) |
   | 3, tout éteint | section, au moins une pilule, aucun membre pilotable allumé, aucun bloc éditorial dans le groupe | titre, description, pilules et la ligne « Aucune statistique affichée », sans consigne | rien | la section n'est pas rendue : sans geste possible, elle n'aurait rien à montrer |

   - **Pourquoi deux conditions au cas 2.** Masquer un groupe dès qu'aucun bloc ne rend cacherait aussi la pilule d'un membre éteint (un graphique A allumé sans données, un graphique B éteint avec des données : B ne serait plus jamais rallumable). Un groupe dont un membre est éteint ne porte donc jamais l'attribut `data-groupe-masquable`. Ce cas ressemble au cas 3 sans sa ligne (la pilule de A n'est pas enfoncée, puisqu'elle dit ce que la page montre) : c'est voulu, la ligne mentirait, A étant allumé.
   - ⛔ **Le cas 3 se lit sur ce que le visiteur a allumé** (`visibleStats` sur le territoire, `statsOrder` sur la fiche), **jamais sur `cles.length === 0`** : un graphique allumé mais écarté par ses données vide aussi `cles`.
   - **Première visite.** Une section dont l'admin a éteint tous les graphiques par défaut se montre au cas 3, titre, pilules et ligne, plutôt que de rester cachée jusqu'à un geste.
   - **Groupe sans titre.** Tout éteint (après « Tout effacer », par exemple), il reste rendu avec ses pilules, sans la ligne : il n'a ni titre ni description à expliquer. Une suite de racine sans aucun membre n'est pas un groupe.
   - **Le piège `:has()`.** La règle est un seul sélecteur pour tous les groupes : `[data-groupe-masquable]:not(:has([data-groupe-affiche] > :not(:empty)))`. Elle repose sur les items vides de la grille : chaque item de fiche porte déjà `empty:hidden` et un bloc qui rend `null` ne dépose aucun item. `:has()` sur des conteneurs répétés est un mécanisme dont le coût se rejoue à la mesure de perf ; s'il régresse, le repli prévu est un attribut posé en JS quand le vide est connu, sans `:has()`.
8. **Les blocs particuliers.**
   - **Carte des observations et tables du territoire** (`cartePointages`, `listeEspeces`, `listePatrimoniale`) : rendues dans le groupe qui les contient, à leur rang, en pleine largeur dans sa grille ; hors mode page, à leur place d'avant (la carte après la grille, les tables après le tableau de bord). Les deux cartes de table sont un seul composant chacune (`src/components/territoire/CartesTablesTerritoire.tsx`), dont la page construit un nœud placé à l'une des deux positions : aucun markup en double. Le conteneur `data-stat-key` et l'ancre de section restent dans la page. La carte garde son identité d'un rendu à l'autre : un geste dans un autre groupe ne la recharge pas.
   - **Blocs éditoriaux des fiches et `fiche.especes`.** Un bloc qui rend `null` ou sort vide de l'intérieur ne compte pas comme un bloc qui rend (cas 2) ; un groupe fait de blocs éditoriaux seuls n'a pas de pilule, il n'est jamais le cas 3 et ne disparaît que si aucun de ses blocs ne rend ; un bloc éditorial dans le groupe suffit à écarter la ligne du cas 3.
   - **Le bandeau des chiffres clés, selon `kpi_placement`** ([`kpi-placement.md`](kpi-placement.md)). En `'flux'`, `kpiCards` (territoire) et `fiche.kpi` (fiches) sont des blocs comme les autres : à leur place du layout, en pleine largeur, avec leur pilule dans la rangée de leur groupe. En `'entete'`, le bandeau reste épinglé au-dessus des filtres, hors des groupes et n'a de pilule nulle part : seul l'admin le masque. Sur le territoire, c'est une différence avec le mode sommaire, où le chipset garde sa case : en mode page, le visiteur du territoire perd ce geste, comme celui de la fiche. Le bandeau épinglé n'est membre d'aucune section ; une section qui ne contiendrait que lui n'est pas rendue (cas 1).
   - **Fiche à données limitées** (stats en chargement, filtre sans observation, espèce ou taxon à faible volume) : rien n'est pilotable, aucune pilule n'est rendue. Le repli de la fiche (« Aucune observation pour ce filtre », ou « Données limitées » avec les représentations lisibles à faible volume, comme la carte) passe une fois, à la place de la première section qui contient une clé analytique (avant le premier groupe s'il n'y en a aucune) ; une section dont tous les blocs sont analytiques n'est pas rendue ; une section qui contient un bloc éditorial garde son titre et ce bloc.
9. **Accessibilité.**
   - **Plan des titres.** Le `h1` de la page, un `h2` par section (ou le `h2` masqué d'un groupe sans titre qui suit une section), puis les blocs. Les blocs titrés des fiches passent par `TitreBloc` (`src/contexts/NiveauTitreContext.tsx`) : niveau 3 dans une section, 2 ailleurs, sous-titres relatifs. Hors mode page, le contexte est absent et le plan est celui d'avant. Les titres de carte restent en `h3`. Sur le territoire, le titre du panneau d'infos des deux tables passe de `h4` à `h3`. Un groupe sans titre en tête de page n'a pas de `h2` : ses cartes suivent directement le `h1`.
   - **Régions.** Une section est une région nommée par son titre ; un groupe sans titre n'en est pas une.
   - **Noms distincts** sur toute la page, calculés sur les groupes affichés (une section indisponible sur une fiche ne nomme rien). Le nom accessible commence par le texte visible ; aucun mot « graphique » côté visiteur.

     | Élément | Texte visible | Nom accessible |
     |---|---|---|
     | Rangée de pilules d'une section | aucun | « Statistiques de la section {titre}, {n} statistiques affichées » |
     | Rangée d'un groupe sans titre | aucun | « Autres statistiques, avant la section {titre suivant}, … » ou « Autres statistiques, en fin de page, … » |
     | Pilule | {libellé} | {libellé} ; libellé vide : « Statistique sans titre » |
     | « Tout effacer » d'une section | « Tout effacer » | « Tout effacer les statistiques de la section {titre} » |
     | « Tout effacer » d'un groupe sans titre | « Tout effacer » | « Tout effacer les autres statistiques, avant la section {titre suivant} » ou « …, en fin de page » |

     Le compte des statistiques affichées, qu'annonçait le déclencheur de la feuille « Statistiques » sur smartphone, passe dans le nom de chaque rangée (même formulation, `annonceStatsAffichees`).
   - **Focus.** Après « Tout effacer », le focus va sur la première pilule du groupe (le bouton disparaît), sinon sur le titre ; jamais sur `<body>`. Aucun défilement automatique, aucune annonce `aria-live` ajoutée.
   - **Saut et présentation.** Le sommaire saute vers l'en-tête de la section quand il existe, sinon vers sa première ancre. L'en-tête n'est ni une ancre comptée ni surlignée, ni une étape du mode présentation (`?view=present` parcourt les graphiques).
   - **Vue verrouillée (`?lock=1`, territoire seulement).** Rien n'est pilotable : ni pilules ni « Tout effacer », dans la page comme dans le sommaire ; le titre et la description restent. Une section dont aucun membre n'est allumé n'est pas rendue (le cas 3 est invisible : aucun titre au-dessus de rien, aucun geste possible). La couverture des pilules ne s'applique pas. Les fiches n'ont pas de vue verrouillée.
10. **« Tout effacer » et le store.** Le bouton appelle une fois `masquerStats` du store du monde, avec les clés des pilules du groupe dans leur ordre : un seul changement d'état, donc un seul lien de partage cohérent, aucune mesure d'audience, aucune écriture d'historique. Les autres groupes ne bougent pas. Contrat : [`store-reference.md`](../store-reference.md#masquerstatscles-readonly-string-void).
11. **La couleur.** Le titre et son trait prennent l'encre du site de la couleur de la section (`accent` ou `primaire`, par `JETONS_COULEUR_SECTION`) ; sans couleur, l'encre d'accent du site, jamais écrite dans la donnée. Ces encres visent 3:1 sur le fond : assez pour un grand titre gras et un accent de composant, pas pour du texte courant, d'où le gris de la description (les pilules ont leurs propres couleurs, point 3). Détail : [`theme.md` § « Encres du site public »](theme.md#encres-du-site-public-story-24).
12. **Ce que jsdom ne prouve pas.** jsdom ne fait ni mise en page ni `:has()`. Les écarts de 48 et 16 px, le passage à la ligne d'un titre de 120 caractères à 390 px, l'absence de défilement horizontal et `scroll-margin-top` se mesurent au navigateur (`e2e/preview/titres-dans-la-page-13a.spec.ts`, territoire, `getBoundingClientRect`). Pour les cas vides, les tests unitaires prouvent seulement l'**éligibilité** (`data-groupe-masquable` posé ou non) ; le masquage réel du cas 2, groupe `display: none` titre compris et son refus quand un membre est éteint, se prouvent au navigateur sur la vraie feuille de style (`e2e/preview/titres-dans-la-page-13b.spec.ts`, avec le cas 3 à la première visite, la carte et la liste dans leur section, le bandeau dans son groupe et `?lock=1`). Sur le territoire, chaque graphique rend sa carte : la spec simule le vide rendu de l'intérieur en vidant les items de la grille ; sur les fiches, il se juge à l'écran. Les paires de demi-largeurs à l'écran (`lg:grid-flow-dense`) et le rotor des titres se jugent à l'œil. Preuves unitaires : `composerAffichage.modePage13a.test.ts`, `etatVideGroupe.test.ts`, `EnTeteSection.test.tsx`, `ZoneDashboards.modePage13a.test.tsx`, `ZoneDashboards.modePage13b.test.tsx`, `TerritoirePageClient.modePage13a.test.tsx`, `TerritoirePageClient.modePage13b.test.tsx`, `GroupesFichePage.test.tsx`, `GroupesFichePage.cas13b.test.tsx`, `FicheExplorable.modePage13a.test.tsx`, `FicheCrossFilterBindingBase.fournisseur13a.test.tsx`, `NiveauTitreContext.test.tsx` et l'instantané des chemins d'avant (`modePage.instantaneHistorique.test.tsx`), qui garde le flux sans section et en mode sommaire nœud pour nœud.

## L'écran

Stories `backlog-sommaire-14a-ecriture-layout-admin-plomberie` (la plomberie) et `backlog-sommaire-14b-editeur-sections-admin` (l'éditeur à sections).

**Où.** Les deux écrans Graphiques, un monde chacun : Territoires › Graphiques (`territoire`) et Espèces › Graphiques (`espece`), un même panneau (`src/app/admin/_graphiques/StatistiquesPanel.tsx`). La carte s'intitule « Graphiques des pages territoire » ou « Graphiques des fiches espèce et taxon » et monte l'éditeur [`EditeurLayout.tsx`](../../src/components/admin/EditeurLayout.tsx), qui remplace la liste plate de la 14a.

**Ce que l'écran lit** (noyau pur `src/lib/admin/layoutEcran.ts`) :

- **le brouillon** : une clé `LAYOUT_CONFIG_MONDE_API_KEY` dont la valeur est le monde de l'écran tel que la base le porte, passé par l'assainisseur (`mondeStocke`), absent quand il est absent, jamais un `{}`. Sa version est le jeton du **monde** (`versions['layout_config_monde.<monde>']`), jamais la version de la clé de table, qu'un lot refuse en 400 ;
- **l'affichage** : la résolution de la ligne dont le monde est remplacé par le brouillon (`afficherMonde`), recalculée à chaque geste, avec ses marqueurs `origine`, `ajoutees` et `inconnus` ;
- **les blocs de l'éditeur** (`blocsEditeur`) : ceux du brouillon tels quels, complétés en fin de racine des clés du catalogue qu'ils ne rangent pas (règle 6 seule), la résolution quand le brouillon ne porte pas de `blocs`. ⛔ Jamais la résolution d'un brouillon qui en porte : la règle 4 aplatirait une section au titre vide ou en double et la section disparaîtrait de l'écran pendant que l'admin retape son titre ;
- **la dérivation historique** : `stats_config` et `visu_config` tels que chargés, jamais leur brouillon (l'ordre dérivé ne dépend pas d'un interrupteur).

**Les gestes.** Chaque geste de l'éditeur est une fonction pure des blocs vers les blocs suivants (noyau [`src/lib/admin/layoutEditeur.ts`](../../src/lib/admin/layoutEditeur.ts), sans React ni phrase), appliquée au brouillon par `modifierBlocs`. Le premier geste matérialise les blocs de l'éditeur, modifiés. `presentation` absente reste absente. Un aller-retour ramène le brouillon à la référence, monde absent compris et la barre disparaît. La barre compte la **forme de l'arbre** une fois (ordre et appartenance), puis chaque champ réglé d'une section (`vuePourCompter`) : un déplacement vaut une modification, « Partir des sections proposées » une par section plus une.

**L'éditeur** (story 14b) :

- **les sections et l'intercalaire.** Une ligne de section (poignée, barre de 4 px à sa couleur, titre en `<h3>`, compte des graphiques, « Modifier », « Supprimer ») forme un groupe avec ses graphiques, décalés de 24 px. Au début de chaque suite de graphiques hors section, un intercalaire « Hors section » nomme leur groupe. Sans section au brouillon, la liste s'ouvre sur « Aucune section : … », « Ajouter une section » et « Partir des sections proposées » (`proposerLayout`, sur l'ordre courant).
- **créer, modifier.** Une section neuve prend un `id` de `genererIdSection` (tiré hors du geste, qui reste pur) et le titre « Nouvelle section », puis le premier numéro libre ; son panneau s'ouvre, focus dans le Titre. Le panneau règle le titre, la description (texte brut) et la couleur du titre ; côté Espèces, la disponibilité et le seuil de rang de la section. Un titre vide ou en double est signalé sur son champ et bloque la barre.
- **la couleur.** « Par défaut » n'écrit rien : la section **hérite**, `style` absent, jamais `'accent'` matérialisé. Les pastilles et la barre lisent `JETONS_COULEUR_SECTION`, la même table que le rendu.
- **la suppression** (R14-6) remplace la section, à sa place, par ses graphiques dans leur ordre, hors section : l'aplatissement ne change pas. Elle passe par une confirmation en ligne (`role="alertdialog"`, focus sur « Garder », Échap garde).
- **les phrases.** Une section sans graphique, sans graphique activé, ou dont les graphiques activés sont tous éteints par défaut le dit ; côté Espèces, l'écran dit où elle s'affiche par `contextesOuSectionInvisible` (story 7), calculé sur le brouillon des attributs. Une phrase par ligne, celles de vacuité d'abord.
- **le clavier** suit le patron B de [`docs/accessibility.md`](../accessibility.md) §5.5 : poignée souris seule, « Monter », « Descendre », « Déplacer vers » puis « Déplacer », focus qui suit la ligne. Les annonces (nouvelle position, avertissement qui apparaît) partent dans la région `aria-live` de la barre d'enregistrement ; l'éditeur n'en monte aucune.
- **le glisser** : une section reste à la racine avec ses graphiques ; un graphique déposé sur le titre d'une section va hors section juste avant elle (moitié haute) ou en tête de la section (moitié basse) ; un dépôt « introuvable » va en fin du conteneur visé, jamais en tête ; un dépôt hors de la liste ne change rien. Une ligne d'insertion seule montre la cible, sans décalage des lignes.

**Ce que l'écran n'écrit pas.**

- Il n'écrit **plus jamais `order`** : ni `stats_config[].order` (l'item est posté champ par champ, jamais par un spread de l'item de la liste), ni `visu_config.order` (`ficheItemsToVisuConfig` ne le recopie plus, `order.territoire` compris).
- ⛔ **Le transfert de propriété de l'ordre.** `stats_config` et `visu_config` s'écrivent en entier : sans `order`, un interrupteur basculé sur un monde encore dérivé ferait retomber la page publique sur l'ordre du registre, en silence. D'où, à la **première écriture du monde**, quelle que soit la clé modifiée (critère : `blocs` absent de la référence), une entrée `layout_config_monde` dont les `blocs` sont la dérivation historique, dans le même lot, avec le jeton du monde (`null` s'il est absent). C'est l'exception unique et nommée au méta-patron 6 : la feuille `blocs` seulement, jamais `presentation`. Le transfert n'est pas un réglage de l'admin : il ne compte pas dans la barre. Après le 200, le monde écrit devient la référence et son jeton avance : pas de second transfert, pas de faux 409.
- Un lot porte **au plus une** entrée `layout_config_monde` (le serveur refuse deux entrées de même clé), ce monde seul, ses seules feuilles modifiées, avec `options.valeurComplete` pour la charge du bac à sable.
- **La section pointée qu'on supprime.** Un geste de l'éditeur qui fait disparaître la section que désigne `presentation.section_initiale` vide le pointeur dans le même geste (`modifierBlocs`). La présentation vidée reste `{}` si la référence en portait une, pour que le lot efface le pointeur stocké ; elle disparaît sinon. Le lot porte alors les deux feuilles. Vider le titre de la section ne touche pas le pointeur.
- **Un monde illisible** ne s'écrit que par « Retirer les réglages inconnus » : l'écran l'affiche lu au mieux, sans poignée, sous un bandeau qui nomme en clair les réglages inconnus (`src/components/admin/layoutInconnus.ts`), les chemins bruts sous « Détail technique ». Le geste, confirmé (`role="alertdialog"`, focus sur « Garder », Échap garde), poste `ecraser_illisible: true` et les **deux feuilles** de `retirerInconnus` (`presentation: {}` comprise ; sans blocs lisibles, la dérivation, le serveur exigeant les deux feuilles). Les attributs des graphiques restent modifiables et n'écrivent pas le monde.
- **Une ligne de version inconnue** (ou `mondes` sans `version`) n'offre pas le geste : le serveur refuse toute écriture par monde sur elle, drapeau compris. Le bandeau le dit ; l'écriture entière de l'opérateur et « Réinitialiser » restent les sorties.
- **L'aperçu** (« Prévisualiser », bac à sable) est indisponible, avec sa raison dans la barre, quand le lot porte ce monde et que le retrait est au brouillon (l'aperçu ne l'emporterait pas), ou que l'autre monde est illisible (la ligne recomposée échouerait au schéma et sortirait entière du lien).

**Les libellés** vivent dans `src/components/admin/**` et `src/app/admin/**`, lus par la garde de rédaction. Seul le message du 409 `layout_illisible` vit dans `src/lib/adminMessagesEcriture.ts`, testé mot pour mot.

## Libellés et champs

**1. Où.** Territoires › Graphiques et Espèces › Graphiques, carte « Affichage des sections », au-dessus de la carte de la liste ([`AffichageSectionsCard.tsx`](../../src/app/admin/_graphiques/AffichageSectionsCard.tsx)). Elle règle le seul monde de son écran. Elle s'ouvre sur la disposition de la page (story `backlog-bandeau-6`), puis montre les réglages que la disposition choisie lit. Elle ne porte pas de « Modifié le » : l'horodatage de `layout_config` est celui de la ligne, commun aux deux mondes (enregistrer Espèces daterait Territoires) et le jeton d'un monde n'est pas une date.

**2. Les champs.** Valeurs par les constantes du noyau, jamais recopiées. Défauts de `PRESENTATION_PAR_DEFAUT` (§ « Les défauts de la présentation »).

| Libellé | Champ | Valeurs | Défaut (champ absent) | Monde | Visible | Aide |
|---|---|---|---|---|---|---|
| « Disposition de la page » : « Tableau de bord », « Bandeau latéral » | `presentation.disposition` | `DISPOSITIONS` : `classique`, `lateral` | « Tableau de bord » | les deux | toujours, avec ou sans section | « Sur les écrans de moins de 1024 px de large, les deux dispositions se présentent de la même façon : le menu de la page porte les filtres et le sommaire. » (porteuse, point 8). Une aide par option |
| « Titres des sections » : « Dans la page, au-dessus de leurs graphiques », « Dans le sommaire uniquement » | `presentation.titres` | `TITRES` : `page`, `sommaire` | « Dans le sommaire uniquement » | les deux | en `classique` | ce que devient l'encart « Statistiques » dans chaque mode |
| « Ordre des graphiques dans une section » : « Toujours l’ordre de la liste ci-dessous », « L’ordre dans lequel le visiteur les affiche » | `presentation.ordre` | `ORDRES` : `admin`, `visiteur` | « L’ordre dans lequel le visiteur les affiche » | Territoires | titres effectifs `page` : mode `page` en `classique`, toujours en `lateral` | les demi-largeurs restent côte à côte. Une aide par option |
| « Sur les fiches, les graphiques suivent toujours l’ordre de la liste ci-dessous. » | aucun | | | Espèces | toujours, à la place du précédent, dans les deux dispositions | |
| « Contenu du sommaire » : « Montrer la description de chaque section » | `presentation.sommaire.description` | booléen | coché | les deux | en `classique` | « Aucune de vos sections n’a de description pour l’instant. » quand aucune section du brouillon n'en a |
| « Contenu du sommaire » : « Permettre d’afficher ou de masquer les graphiques depuis le sommaire » | `presentation.sommaire.pilules` | booléen | décoché | les deux | en `classique` | |
| « Position du bouton Sommaire » : « À gauche », « Au centre », « À droite » | `presentation.sommaire.position_bouton` | `POSITIONS_BOUTON` : `gauche`, `centre`, `droite` | « Au centre » | les deux | en `classique` | « Sur les écrans de moins de 1024 px de large, le menu de la page remplace le bouton. » (porteuse, point 8) |
| « Ouverture des sections » : « Au choix du visiteur », « Toujours une à la fois », « Toujours toutes » | `presentation.sections_ouvertes` | `SECTIONS_OUVERTES` : `visiteur`, `une`, `toutes` | « Au choix du visiteur » | les deux | en `lateral` | une aide par option (l'interrupteur « Une à la fois » du sommaire) |
| « Section ouverte à l’arrivée » : « Première section qui a des données », puis les sections du brouillon | `presentation.section_initiale` | un `id` de section du brouillon, ou l'absence | « Première section qui a des données » (aucun pointeur) | les deux | en `lateral`, sauf sous « Toujours toutes » | le repli quand la section n'a rien à afficher, le lien partagé qui l'emporte |

**3. La règle d'écriture** (noyau pur [`presentationEcran.ts`](../../src/lib/admin/presentationEcran.ts), `reglerPresentation`). L'écran **affiche** la présentation résolue du brouillon et **n'écrit** que ce que l'admin a changé : un choix qui revient à la valeur enregistrée rend l'enregistré, absence comprise, jamais le défaut écrit à sa place. Les objets vides sont élagués à chaque niveau (`sommaire`, puis `presentation`), sauf s'ils étaient enregistrés vides. Pourquoi : un changement futur de défaut doit atteindre le tenant qui n'a rien réglé et `{ sommaire: {} }` compterait une modification que personne n'a faite. Le geste reste dans la clé du brouillon du monde, celle de la liste. Un lot porte donc au plus une entrée `layout_config_monde`, avec les seules feuilles modifiées (§ « L'écran »). Côté Espèces, `ordre` n'est jamais posé : le schéma de l'espèce le refuserait en 422. « Première section qui a des données » écrit l'**absence** de `section_initiale` (l'écran passe `null`, le noyau supprime la clé, jamais une clé à `undefined`). Une présentation qui ne portait que le pointeur reste `{}`, pour que le lot efface le pointeur stocké. La section affichée dans le choix se lit sur le **brouillon brut** (`sectionInitialeAffichee`), contre les sections des blocs de l'éditeur : la résolution écarte un pointeur vers une section au titre vidé et le choix sauterait pendant la frappe.

**4. Le sous-choix d'ordre.** Absent du DOM côté Espèces, où la ligne fixe le remplace quel que soit le mode. Côté Territoires, il n'est rendu que si les titres effectifs sont dans la page (`titresEffectifs`) : en `classique` sous « Dans la page », en `lateral` toujours. Masqué (jamais grisé), sa valeur reste au brouillon et en base et revenir à « Dans la page » la retrouve. Il ne disparaît que par un choix dans « Titres des sections » ou « Disposition de la page » : le focus reste sur l'option choisie.

**4 bis. Masqué, jamais effacé** (story `backlog-bandeau-6`). Changer de disposition ne réécrit aucun autre champ : en `lateral`, « Titres des sections », « Contenu du sommaire » et « Position du bouton Sommaire » sont absents du DOM, leurs valeurs restent au brouillon et en base. En `classique`, « Ouverture des sections » et « Section ouverte à l’arrivée » de même. « Section ouverte à l’arrivée » est aussi masquée sous « Toujours toutes » (l'accordéon est inactif). Une ligne sous le choix de disposition le dit : en `lateral` (avec au moins une section), en `classique` seulement si un réglage du bandeau latéral est posé. Avec une seule section, les réglages du bandeau latéral restent rendus et une ligne dit qu'ils comptent dès la deuxième (l'accordéon demande deux sections).

**5. L'état vide.** Tant que le brouillon du monde ne compte aucune section, la carte rend le choix de disposition (il a un effet sans section : le bandeau latéral porte alors la tête et les filtres et l'encart « Statistiques » reste dans la page), une ligne, « Les réglages des sections apparaissent dès que la liste ci-dessous compte une section. » et ses liens d'aperçu. Aucune action de création de section (amendement de la story `backlog-bandeau-6`. Avant, la ligne seule). Les sections se comptent sur les blocs de l'éditeur, pas sur la résolution, pour qu'une section au titre effacé ne replie pas la carte pendant la frappe. L'état vide unique (phrase, « Ajouter une section », « Partir des sections proposées ») est celui de la liste (§ « L'écran »). Les réglages apparaissent dès la première section, sans enregistrement. S'il n'y en a plus, ils disparaissent et leur valeur reste au brouillon.

**6. Le monde illisible.** La carte passe en lecture seule (`fieldset disabled`), valeurs lues au mieux. Elle ne pose jamais `ecraser_illisible`. La seule sortie est « Retirer les réglages inconnus » (§ « L'écran »). Ses liens d'aperçu restent actifs et n'enregistrent rien.

**7. Le lien d'aperçu.** « Voir l’effet sur une page territoire » côté Territoires. « Voir l’effet sur une fiche espèce » et « Voir l’effet sur une fiche taxon » côté Espèces. La page visée ([`pageApercu.ts`](../../src/lib/admin/pageApercu.ts)) :

- Territoires : la commune qui compte le plus d'observations (`/api/communes/stats`), `/territoire/com/{insee}`, si le type commune est proposé aux visiteurs (`territories_config`) ;
- fiche espèce : l'espèce qui compte le plus d'observations (`/api/especes/catalogue`, lu au clic seulement, une lecture pour les deux liens) ;
- fiche taxon : la fiche de la famille de cette espèce, en descendant le classement tant que `cd_ref_famille` est nul ;
- toute lecture échouée ou vide : l'accueil du monde (`/territoires`, `/especes`), d'où le lien se propage aux fiches.

L'onglet s'ouvre **dans le clic**, avant toute attente (Safari bloque un `window.open` fait après), sans `'noopener'` (avec lui, `window.open` rend `null` même quand la fenêtre s'ouvre), `opener` coupé à la main. Seul un vrai blocage est dit dans la région `aria-live` de la carte. En bac à sable, le lien enregistre (donc capture) le brouillon, puis pose sur l'onglet la page porteuse de la charge. Sans modification, la charge déjà accumulée part quand même. Hors bac à sable, `?preview=` est inerte : le lien n'enregistre rien et ouvre la page nue, avec les réglages enregistrés, ce que dit l'aide (« La page s’ouvre avec les réglages enregistrés. », puis « … : enregistrez pour y voir vos modifications. » tant que la barre compte des modifications). Sur une instance à accès protégé (`site_access`), la page ouverte demande le mot de passe du site si le navigateur de l'admin n'a pas le cookie et `/acces` perd la requête : le lien de prévisualisation n'y survit pas. Fabrication du lien : [`bac-a-sable-et-preview.md`](bac-a-sable-et-preview.md), § « Le lien d'aperçu vers une page du monde ».

**8. La variation par gabarit.** Sur les écrans de moins de 1024 px, le bouton Sommaire n'existe pas : le menu de la page le remplace, quel que soit `position_bouton` (story `backlog-bandeau-3`). L'aide de la position est la condition qui l'autorise (condition 1 amendée de D6-bis : l'aide de l'écran qui règle la clé nomme la variation) : [`docs/conventions/variation-par-gabarit.md`](../conventions/variation-par-gabarit.md), ligne « Bouton Sommaire ». Une reformulation qui ne nommerait plus la largeur ferait sortir le bouton de la liste fermée. De même, l'aide du choix de disposition (« Sur les écrans de moins de 1024 px de large, les deux dispositions se présentent de la même façon : le menu de la page porte les filtres et le sommaire. ») porte la ligne « Bandeau latéral » de la même liste, qui la cite. Un test la vérifie mot pour mot (story `backlog-bandeau-6`).

**9. La source des libellés.** La table [`affichageSectionsLibelles.ts`](../../src/app/admin/_graphiques/affichageSectionsLibelles.ts), sous la garde de rédaction (`redactionLibellesAdmin.test.ts`), options indexées par les constantes du noyau : une valeur ajoutée au noyau sans libellé ne compile pas.

**10. Les preuves.** [`presentationEcran.test.ts`](../../src/lib/admin/__tests__/presentationEcran.test.ts) : absence préservée, élagage (le cas « `description` basculée deux fois » rougit quand on retire l'élagage, mutation vérifiée), une écriture par monde, `ordre` jamais posé côté Espèces. [`pageApercu.test.ts`](../../src/lib/admin/__tests__/pageApercu.test.ts) : page visée et replis. [`AffichageSectionsCard.test.tsx`](../../src/app/admin/_graphiques/__tests__/AffichageSectionsCard.test.tsx) : rendu, accessibilité, aide de la position **mot pour mot**, ouverture de l'onglet dans le clic, blocage avoué. [`StatistiquesPanel.presentation.test.tsx`](../../src/app/admin/_graphiques/__tests__/StatistiquesPanel.presentation.test.tsx) : barre, payload du lot (une entrée, jamais `presentation` pour des blocs seuls, jamais `ordre` côté Espèces, l'autre monde intact), liens en bac à sable, hors bac à sable et sur un monde illisible. [`previewChargeChemin.sommaire15.test.ts`](../../src/lib/__tests__/previewChargeChemin.sommaire15.test.ts) : le chemin cible et ses refus. Story `backlog-bandeau-6` : les blocs « backlog-bandeau-6 » de `presentationEcran.test.ts` (disposition et ouverture jamais écrites par défaut, absence du pointeur, `sectionInitialeAffichee`), de `AffichageSectionsCard.test.tsx` (groupes par disposition, masquage et focus, choix de la section, une seule section, aide porteuse mot pour mot) et de `StatistiquesPanel.presentation.test.tsx` (lot, transfert sur monde dérivé, titre vidé, section pointée supprimée).

## Garde

[`src/lib/__tests__/layoutCablage.test.ts`](../../src/lib/__tests__/layoutCablage.test.ts) répond à une seule question : par où passe l'ordre ? Un lecteur neuf de `visu_config.order.fiche` ou de `stats_config[].order` ne casse rien de visible : la page s'affiche et l'ordre ignore ce que l'admin a rangé dans `layout_config` dès qu'une ligne existe. Seul un scan le voit.

La protection principale est le compilateur : `StatsConfigItem` et `AdminVisuConfig` sont déclarés **sans** champ `order`, prouvés par un `Assert` à côté de chaque type (`TS2344` sous `npm run typecheck` si `order` revient). Aucun type de production ne porte plus `order` : la dérivation historique le lit sur une valeur `unknown`. Les tests qui fabriquent une ligne d'avant la story 14a nomment `@/test/ordreHistorique` (`StatsConfigItemHistorique`, `AdminVisuConfigHistorique`), hors du bundle et du scan. `@deprecated` sur les champs `order` des schémas n'est qu'une information pour l'éditeur.

Trois règles, en un parcours de `src/**/*.{ts,tsx}` (hors tests, `*.d.ts` et `src/test/**`), sur la source découpée de ses commentaires :

| Règle | Ce qu'elle refuse | Exception |
|---|---|---|
| R2 | un accès imbriqué à `order` (`x.order.fiche`, `x.order?.[ctx]`, `x['order'].y`), même coupé sur deux lignes | la seule dérivation historique de `src/lib/layoutConfig.ts`, valvée |
| R3 | un accès à `layout_config` par `.`, `?.` ou `[` | une liste figée de fichiers, sans valve : les pages qui résolvent un monde (trois pour `territoire`, deux pour `espece`) et l'écran Graphiques, qui charge la ligne stockée |
| R4 | une mention d'`ordonnerPourAffichage` dans `src/store/**` | aucune : l'ordre affiché se dérive dans un hook ou un composant |

**La valve** `layout-exempt: <raison>` se pose sur la ligne ou dans le commentaire immédiatement au-dessus. Une ligne de code entre les deux la coupe. Elle n'est admise que sur `SITES_VALVE_PERMIS`, réduite à la dérivation historique de `src/lib/layoutConfig.ts`. Jamais de valve de fichier. Le site permis doit être vu valvé.

**Angles morts, acceptés :**

- une valeur `any` venue d'un `res.json()` lue sans accès imbriqué et `(s as any).order` non imbriqué : R2 ne vise que l'accès imbriqué, parce que `.order` nu attrape les homonymes (`territories_config[].order`, `SortableItem.order`) ;
- l'alias d'import d'un type.

Faux positif : une chaîne de code contenant `order.fiche` ou `.layout_config` (le découpage garde les chaînes). On reformule la chaîne. On ne pose pas de valve hors des sites permis.

**Cycle de vie, en trois états :**

1. **Transition** (révolue). Une liste nominative de lecteurs transitoires, comptée par fichier, que la règle R1 (le nom d'un type `…Stocke`) et R2 alimentaient. `src/store/slices/adminSlice.ts` en est sorti à la story `backlog-sommaire-9`, `src/lib/visu/toggleableVisu.ts` et `src/lib/visu/ficheVisibility.ts` à la story `backlog-sommaire-10`, `src/lib/visu/adminVisuEditor.ts` et `src/app/admin/_graphiques/StatistiquesPanel.tsx` à la story `backlog-sommaire-14a`.
2. **Interdiction pure** (aujourd'hui, depuis la story `backlog-sommaire-14a`). La liste, les types `…Stocke`, R1 et leurs valves sont supprimés dans le diff qui a retiré le dernier lecteur. R2 n'admet plus que le site valvé de `layoutConfig.ts` ; R3 et R4 n'ont pas changé.
3. **Arrêt.** Quand toute instance en service a une ligne `layout_config` : R2 et les champs `order` de `statsConfigSchema` et `visuConfigSchema` partent dans le même diff, qui tranche le sort de la dérivation historique. ⚠️ Le transfert de propriété de l'ordre (section « L'écran ») crée cette ligne au premier enregistrement d'un écran Graphiques : une instance dont l'admin n'a jamais enregistré ses Graphiques n'en a pas.

Pas d'invariant : aucun tenant payant au 2026-10-06 et un invariant n'entre au registre que si sa violation casse un tenant payant en silence ([le registre des invariants](../invariants/README.md)). La garde d'écriture, [`layoutConfigEcriture.test.ts`](../../src/lib/__tests__/layoutConfigEcriture.test.ts), répond à une autre question : qui écrit `layout_config` ?

L'équivalence de la dérivation avec les lecteurs historiques est prouvée par [`layoutEquivalenceDerivation.test.ts`](../../src/lib/__tests__/layoutEquivalenceDerivation.test.ts), contre une copie figée des algorithmes (SHA dans l'en-tête de chaque copie), jamais contre le code vivant.

## Preuve

[`src/lib/__tests__/layoutConfig.test.ts`](../../src/lib/__tests__/layoutConfig.test.ts) et [`layoutConfig.proposer.test.ts`](../../src/lib/__tests__/layoutConfig.proposer.test.ts) : unitaires seulement. Le contrat du bandeau latéral (stories `backlog-bandeau-1` et `-5`) : [`layoutConfig.bandeau1.test.ts`](../../src/lib/__tests__/layoutConfig.bandeau1.test.ts) (lecture des deux champs, `lateral` lue et écrite, aperçu identique à l'écriture, `refusPointeurSection`), le bloc « backlog-bandeau-1 » de `admin-config-layout-monde.test.ts` (422 sous le verrou), de `layoutEcran.test.ts` (l'éditeur vide le pointeur), de `presentationEcran.test.ts` (la carte conserve les deux champs) et de `page.layoutTerritoire.test.ts` (`lateral` descend par l'aperçu). La branche configurée n'est pas couvrable en E2E (serveur sans base). Chaque règle de réconciliation et chaque refus du schéma y sont vérifiés par mutation.

Les demi-largeurs en bandeau latéral (story `backlog-bandeau-9`, D-S31) : [`seuilColonneLateral.bandeau-9.test.ts`](../../src/styles/__tests__/seuilColonneLateral.bandeau-9.test.ts) recalcule le seuil depuis la géométrie du classique (`LARGE_MIN`, la marge `px-6` des deux `<main>`), l'exige dans la seule règle `@container colonne`, hors couche, compile `lg:@container/colonne` avec Tailwind et vérifie que l'E2E mesure à l'écran du seuil (1368 px, depuis `lg:w-80` et `lg:gap-espace-cadre`) et au pixel d'avant. [`conteneursNommesCablage.test.ts`](../../src/lib/__tests__/conteneursNommesCablage.test.ts) garde le conteneur `colonne` unique et refuse toute variante de conteneur anonyme sans son propre `@container` (elle se mesurerait en silence sur la colonne). [`demi-largeurs-lateral-bandeau-9.spec.ts`](../../e2e/preview/demi-largeurs-lateral-bandeau-9.spec.ts) porte le gardien au navigateur à 1024, 1367, 1368, 1440, 1512 et 1920 px (aucune zone plus étroite que la demi-carte du classique à 1024 px, mesurée dans la même exécution), le classique, le défilement voulu et la sonde de confinement (la colonne ne devient le bloc conteneur d'aucun `fixed`). Mutations rejouées : la règle sans sa requête, la règle retirée, le seuil à 1100 px, `contain: layout` sur la colonne.

Lecteurs des fiches (story `backlog-sommaire-10`) : l'instantané [`layoutEquivalenceFiches.test.ts`](../../src/lib/visu/__tests__/layoutEquivalenceFiches.test.ts), écrit sur le code d'avant la bascule et inchangé après (sorties des neuf fonctions de production, `visu_config` réelle d'une instance de démonstration comprise). [`ficheOrdreLayout.test.ts`](../../src/lib/visu/__tests__/ficheOrdreLayout.test.ts) (ordre requis, écarts nommés, ligne `layout_config` à sections). [`ficheOrdreLayout.store.test.ts`](../../src/store/__tests__/ficheOrdreLayout.store.test.ts) (store, `?stats=` et sommaire contre un relevé du code d'avant). [`ficheOrdreIdentite.test.tsx`](../../src/components/fiche-taxon/__tests__/ficheOrdreIdentite.test.tsx) (une dérivation par fiche, rien de plus sur un rechargement RSC). Le bloc « monde espece » de la garde.

Disponibilité d'une section sur fiche : [`sectionDisponibilite.test.ts`](../../src/lib/visu/__tests__/sectionDisponibilite.test.ts), oracle calculé depuis `ficheGetAdminOrder`, batterie de 2 880 sections sur les 6 fiches routables.

Écriture : [`layoutConfigEcriture.test.ts`](../../src/lib/__tests__/layoutConfigEcriture.test.ts) (fragment, `refusEcrasement`, garde de dépôt), [`admin-config-layout-monde.test.ts`](../../src/app/api/__tests__/admin-config-layout-monde.test.ts) (lot, route unitaire, GET, sur un client simulé : ordre des requêtes et SQL émis), [`previewChargeLayoutConfig.sommaire5.test.ts`](../../src/lib/__tests__/previewChargeLayoutConfig.sommaire5.test.ts) (fusion du preview, budget). La sémantique de PostgreSQL (`jsonb_set`, `#>` sur un scalaire, md5 stable, contrôle de version, `DELETE`) est prouvée sur une base réelle (mesures du 2026-10-18).

## Écarts à l'anatomie

- Le défaut est **dérivé de deux autres clés** (`stats_config`, `visu_config`), pas une constante.
- `origine` tient lieu du lecteur `get…Stored` : l'écran distingue « jamais réglé » de « réglé » par elle.
- Tolérance asymétrique : l'inconnu est lu au mieux, refusé à l'écriture, jamais effacé (`illisible`).
- Source unique de l'ordre une fois les lecteurs basculés ; les champs `order` de `stats_config` et `visu_config` deviennent dépréciés.
- Écriture par monde (path-scopée).
- `ordre` n'existe que côté territoire.
- Une `disposition` chaîne inconnue rend le monde `illisible`, au lieu d'être écartée.
- Un réglage (`section_initiale`) se valide contre une autre feuille du même monde : contrôle dans le schéma quand les deux feuilles sont postées, sous le verrou quand la présentation l'est seule.

`layout_config` est une clé de table admin, pas une VM : jamais dans `HEALTH_EXPECTED_VMS`.
