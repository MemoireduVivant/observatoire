# INV-005 — VMs aggregates : fallback gracieux `42P01` **et** jamais dans `HEALTH_EXPECTED_VMS`

<!-- @invariant:INV-005 — ancre du dispositif (réouverture 22-2, F1) : ce fichier est un HOME.
     Sans cette ancre, check-doc-drift ne se déclenche jamais quand il change — le fichier
     serait hors dispositif, silencieusement. Ne pas la retirer. -->


> ⚠️ **Ce fichier ne DÉFINIT pas l'invariant — il le DÉTAILLE.** L'énoncé qui fait foi est la
> cellule « énoncé canonique » de la ligne **INV-005** du [registre](README.md).

**Pourquoi un fichier détaillé** : l'invariant est *transverse* — il porte sur une **classe
d'objets** (les VMs aggregates) répartie sur N routes, plus une variable d'environnement. Le home
commentaire reste le point-of-bite ([`coldVmFirst.ts`](../../src/lib/fiches/coldVmFirst.ts) +
[`api/health/route.ts`](../../src/app/api/health/route.ts)). Ce fichier tient la **liste**.

---

## Les deux moitiés sont INDISSOCIABLES

1. **Fallback gracieux.** Une route qui lit une VM aggregate retombe sur la requête live quand la
   VM est absente (`PG_UNDEFINED` = `42P01` relation absente / `42703` colonne absente) ou vide
   (0 ligne). Jamais un 500.
2. **Jamais santé-checkée.** Ces VMs ne figurent **jamais** dans `HEALTH_EXPECTED_VMS`.

La moitié 2 découle de la moitié 1 : une VM dont l'absence est *prévue et gérée* ne peut pas être
un critère de santé. Les traiter séparément est ce qui produit le sinistre.

> ⚠️ **`PG_UNDEFINED`, pas `42P01` seul** (réouverture 22-3). L'énoncé disait `42P01`. Le code
> (`src/lib/pgErrors.ts`) teste l'ensemble `PG_UNDEFINED = {42P01, 42703}` — une instance `mdv`
> minimale peut avoir la VM mais pas une colonne récente (`cd_ref_sp` → `42703`). Écrire `42P01`
> seul dans l'énoncé était un mensonge d'une unité de couverture.

## Pourquoi la violation de la moitié 2 est silencieuse — et coûteuse

Une VM aggregate est **absente par construction** sur une instance `mdv` : elle
est créée par `mdv-pipeline`, pas par `scripts/create_web_mv_*.sql` et le fallback live suffit sur
ces petites bases.

Si elle entre au health-check :

- côté **instance `web`**, où `scripts/create_web_mv_*.sql` l'a créée, la VM existe → `'ok'` → **aucun signal**, la CI est verte, la revue passe ;
- côté **instance `mdv`**, elle est absente → `'error'` permanent → `status: 'degraded'` → **HTTP 503** →
  Coolify considère le container mort et le **redémarre toutes les 90 s**, indéfiniment, sur un
  tenant payant.

C'est le cas d'école de la barre d'admission : silence total du côté où l'on regarde, casse
continue du côté où l'on ne regarde pas.

## Les VMs aggregates concernées — 8 VMs à fallback gracieux

> ⚠️ **Réouverture 22-3 (consensus Q4, unanime).** L'énoncé listait **8** VMs et exigeait de
> chacune un fallback live sans 500. **Faux sur 2 d'entre elles** : `home_global_stats` et
> `territoire_stats_summary` sont servies par des routes qui **500** (`data/global-stats`,
> `territoires/stats`) : ce sont des **prérequis de déploiement**. Un 500 est
> **bruyant par construction** — donc **hors périmètre** de l'invariant (dont le sujet est la casse
> *silencieuse*) et non une violation de lui. La correction est celle de l'**énoncé**, pas du code :
> ajouter un fallback à ces 2 routes rendrait un prérequis de déploiement **silencieux**, l'exact
> inverse de l'intention.

**8 VMs à fallback gracieux (moitié 1 pleine + moitié 2)** :

| VM | Rôle | Créée par |
|---|---|---|
| `observatoire_taxon_rangs` | KPI fiche taxon supra (Plan C) | `scripts/create_web_mv_taxon_rangs.sql` |
| `observatoire_taxon_especes` | feeds per-espèce fiche taxon supra | `scripts/create_web_mv_taxon_especes.sql` |
| `observatoire_espece_temporel` | comptage distinct fiche espèce, source de `nb_obs_distinct` du catalogue et de `observatoire_taxon_*` | `scripts/create_web_mv_espece_temporel.sql` |
| `observatoire_taxon_temporel_distinct` | comptage distinct fiche taxon supra | `scripts/create_web_mv_taxon_temporel_distinct.sql` |
| `home_commune_stats` | choroplèthe accueil (stats par commune) | `scripts/create_web_mv_home_commune_stats.sql` |
| `observatoire_calendrier_densite` | densité jour du calendrier fiche | `scripts/create_web_mv_calendrier_densite.sql` |
| `taxref_species_map` | repli infra-spécifique → espèce (cf. [INV-004](INV-004-comptage-especes.md)) | `scripts/create_web_taxref_species_map.sql` |
| `home_emprise` | compteurs de l'accueil sur l'emprise de l'instance (story `backlog-territoires-3`) : absente, vide ou nulle, `data/global-stats` sert le chiffre par type d'avant la story, sans 500 | `scripts/create_web_mv_home_aggregates.sql` (VM 3) |

⚠️ `taxref_species_map` est un cas particulier de **moitié 1** : elle n'est lue par aucune route
HTTP, elle est consommée au REFRESH, dans la définition des `observatoire_*` (`COALESCE(cd_ref_sp, …)`).
Son absence casse le build des VMs, pas une requête utilisateur — il n'y a donc rien à « faire
retomber en live ». La **moitié 2** s'applique en revanche pleinement : jamais santé-checkée.

**Les 2 exceptions NOMMÉES — prérequis de déploiement, hors périmètre de la moitié 1** :

| VM | Route | Comportement si absente | Pourquoi hors périmètre |
|---|---|---|---|
| `home_global_stats` | `src/app/api/data/global-stats/route.ts` | `catch` → **HTTP 500** | 500 = **bruyant**. Prérequis de déploiement, pas une aggregate à absence *prévue et gérée*. |
| `territoire_stats_summary` | `src/app/api/territoires/stats/route.ts` | `catch` → **HTTP 500** | idem |

La **moitié 2** (jamais dans `HEALTH_EXPECTED_VMS`) leur reste vraie et s'applique — elles n'y
figurent pas. ⚠️ `home_emprise`, lue par la MÊME route que `home_global_stats`, n'hérite pas de
l'exception : son absence est l'état normal d'une instance qui n'a déclaré aucune emprise et la
route retombe alors sur `home_global_stats`, inchangée (`globalStatsEmprise.test.ts`). Seule la **moitié 1** (fallback gracieux) ne les concerne pas : leur absence est un
échec **fort**, pas un silence.

**Objets voisins, même réflexe** — les tables *enrichies* (`taxon_descriptions`,
`taxon_repartition`, `taxon_media`) ne sont pas des VMs aggregates mais partagent leurs deux
propriétés : absence légitime sur une instance non seedée, fallback gracieux `42P01` documenté
en tête de leurs routes (`src/app/api/especes/[cd_ref]/media/route.ts` et voisines), jamais dans
`HEALTH_EXPECTED_VMS`. Le même raisonnement leur est dû.

**Ce qui est santé-checké et seulement ça** : les VMs *territoire* (`observatoire_commune`,
`_znieff`, `_ens`, `_protection`, `_epci`, `_mailles`), dérivées de `TERRITOIRE_ORDER`. Elles sont
un prérequis de déploiement dur — leur absence **est** une panne.

## Ajouter une VM aggregate — la question à se poser

> *Cette VM peut-elle être légitimement absente sur une instance en production ?*

Oui → elle est une aggregate : fallback gracieux obligatoire (sauf objet consommé au seul REFRESH,
cf. `taxref_species_map`), `HEALTH_EXPECTED_VMS` interdit.
Non → c'est un prérequis de déploiement dur. La plupart relèvent de `TERRITOIRE_ORDER` — mais pas
toutes : `geom_simplified` est un prérequis qui n'y figure pas (son absence se gère par
`USE_GEOM_SIMPLIFIED=false` → 501 explicite, pas par un fallback silencieux).

## Ancres-tests

| Moitié | Test | Mutation qui le fait rougir |
|---|---|---|
| fallback `PG_UNDEFINED` | [`src/lib/fiches/__tests__/coldVmFirst.test.ts`](../../src/lib/fiches/__tests__/coldVmFirst.test.ts) — `it.each(['42P01','42703'])` | relancer l'erreur au lieu de retomber sur le live |
| `HEALTH_EXPECTED_VMS` | [`src/app/api/__tests__/health.test.ts`](../../src/app/api/__tests__/health.test.ts) — 2 `it` `INV-005` | faire scorer une VM aggregate par la route (vérifié 22-3) |
