# INV-004 — Comptage des espèces (`cd_ref_sp`) vs attribution de statut (`cd_ref`)

<!-- @invariant:INV-004 — ancre du dispositif (réouverture 22-2, F1) : ce fichier est un HOME.
     Sans cette ancre, check-doc-drift ne se déclenche jamais quand il change — le fichier
     serait hors dispositif, silencieusement. Ne pas la retirer. -->


> ⚠️ **Ce fichier ne DÉFINIT pas l'invariant — il le DÉTAILLE.** L'énoncé qui fait foi est la
> cellule « énoncé canonique » de la ligne **INV-004** du [registre](README.md). La même règle
> vaut ici que pour un commentaire de code : *une flèche, pas une source*. Deux copies d'un
> énoncé divergent.

**Pourquoi un fichier détaillé** : l'invariant est *transverse*. Il n'a pas un site unique de
morsure — il vit dans les VMs SQL, les builders serveur **et** les sélecteurs client. La
convention 22-1 autorise alors un fichier `docs/invariants/*.md` **en plus** du home commentaire
(qui reste le point-of-bite : [`src/lib/fiches/selectors.ts`](../../src/lib/fiches/selectors.ts)).

---

## La règle en une phrase

**Compter des espèces** replie sous-espèce → espèce parente (`cd_ref_sp`) et **ne compte que
ce qui est une espèce**. **Attribuer un statut** ne replie jamais (`cd_ref` réel).

Référence archi : ADR-20-04, stories 20-1/20-2/20-2b/20-2c, puis
**backlog-comptage-especes-rangs-supra** (amendement ci-dessous).

---

## Amendement — `cd_ref_sp` a TROIS états (story backlog-comptage-especes-rangs-supra)

Jusqu'à cette story, `cd_ref_sp` était calculé `COALESCE(taxref_species_map.cd_ref_sp, cd_ref)` :
un taxon de rang ≥ genre, **absent de la map**, se repliait sur lui-même. L'intention était de ne
perdre aucune observation. L'effet réel était de **baptiser espèce tout ce qui n'en est pas une** :
`COUNT(DISTINCT cd_ref_sp)` affichait **9 381 espèces là où il y en a 7 921** sur une base réelle
de faune en service (**+18,4 %**, mesuré le 2026-08-03) et le même mensonge se rejouait, par un autre chemin, dans la
`value` des feuilles de l'arbre du vivant — où « Chiroptera » figurait comme *espèce*.

Le `COALESCE` a été retiré. `cd_ref_sp` est désormais **NULLABLE** et ses trois états ne se
laissent pas confondre :

| valeur | ce que ça veut dire | clé de comptage |
|---|---|---|
| `undefined` | le feed / la VM **ne porte pas** la colonne (tenant antérieur à 20-2) | `cd_ref` — repli gracieux |
| **`null`** | **le taxon n'atteint aucun rang espèce** (genre, famille, ordre…) | **`null` — non comptable** |
| valeur | espèce repliée (sous-espèce → parente) | la valeur |

**Côté SQL, rien à câbler** : `COUNT(DISTINCT expr)` ignore nativement les `NULL`, donc les 7 types
de territoire, `home_global_stats`, `home_commune_stats`, `territoire_stats_summary`,
`observatoire_taxon_rangs` et `observatoire_taxon_especes` se corrigent au refresh **sans être
modifiés**. ⛔ Ne jamais « réparer » ces comptages par un `COALESCE` ou un `FILTER` : ce serait
rétablir le sur-comptage, silencieusement.

**Côté JS, tout est câblé par un seul module** : [`src/lib/especeComptable.ts`](../../src/lib/especeComptable.ts).
`especeKey` / `especeKeyFeed` / `especeKeyNum` / `addEspece*` / `compteEspeces*`. Primitive
`cleEspece(cdRef, cdRefSp)`. Une **garde statique** interdit à tout `src/**` de réécrire
`cd_ref_sp ?? cd_ref` (valve `espece-key-exempt: <raison>`, bornée à la ligne suivante).

### Frontière « espèce » : `ES` + `AGES`, décidée UNE fois

La récursion de [`create_web_taxref_species_map.sql`](../../scripts/create_web_taxref_species_map.sql)
s'arrête sur `id_rang IN ('ES','AGES')`. Un **agrégat d'espèces** porte un nom binomial et
correspond à une détermination de niveau spécifique (complexe cryptique) : le compter 0 est plus
faux que le compter 1. La base de la mesure sous-estime l'enjeu (base **faune**, 2 lignes `AGES`) ;
sur une instance **flore**, les agrégats botaniques (*Taraxacum*, *Rubus fruticosus* agg.) sont
massifs. La règle est écrite pour eux, pas pour le tenant qui a servi à la mesurer.

⚠️ **Ne pas déduire cette frontière d'un jeu de données.** C'est une décision produit. Elle vit
dans ce script et nulle part ailleurs.

## Pourquoi la violation est SILENCIEUSE

Les clés sont des chaînes du même domaine et la jointure `taxref_species_map` est 1:1. Confondre
ne produit **ni erreur de type, ni crash, ni SQL invalide**. Ça produit un **nombre faux** :

| Sens de la confusion | Symptôme | Visible ? |
|---|---|---|
| comptage keyé `cd_ref` | double-comptage : une sous-espèce et son espèce comptent pour 2 | Non — un KPI plus grand *a l'air* normal |
| statut keyé `cd_ref_sp` | statuts fondus : la SSES `EN` disparaît sous l'espèce `LC` | Non — le tri patrimonial reste plausible |
| **`null` traité comme `undefined`** (`?? cd_ref`) | **les genres et familles recomptés comme espèces : +18,4 %** | Non — et le KPI serveur (corrigé) diverge du KPI client sur la MÊME page |
| **`undefined` traité comme `null`** | **0 espèce** sur un tenant dont la VM ne porte pas la colonne | Non — page normale, tous les compteurs à zéro |

Sur les jeux de données sans sous-espèce observée, les deux premières clés sont **égales** : la
violation est parfaitement invisible jusqu'au premier territoire qui en contient une. Les deux
dernières, elles, sont invisibles *toujours* — c'est du code JS qui ne lève rien.

## Les sites (inventaire au 2026-07-21)

**Comptage — replie sur `cd_ref_sp`**

- Serveur : `buildTaxonKpiSql` ([`src/lib/taxonStatsQueries.ts`](../../src/lib/taxonStatsQueries.ts), `COUNT(DISTINCT cd_ref_sp)`), `buildTaxonAnnuelSql`, `buildTaxonDecouvertesSql`.
- VMs : colonne `cd_ref_sp` posée sur les `observatoire_*` (20-2), `observatoire_taxon_rangs`, `observatoire_taxon_especes`, `home_global_stats`, `territoire_stats_summary`, `home_commune_stats`.
- Client : `taxonKpiFromRows` ([`src/lib/fiches/selectors.ts`](../../src/lib/fiches/selectors.ts)), scatter/radar de richesse, richesse annuelle, découvertes, fraîcheur, sankey/bump/chord (via représentant).
- Affichage des listes d'espèces descendantes : repli via **taxon représentatif** (`buildFicheSpeciesRepr` / `foldEspecesByRepr` client, `array_agg(...)[1]` serveur — byte-identiques, 20-2c).

**Statut — reste sur `cd_ref` réel**

- `statutsFromRows` ([`src/lib/fiches/selectors.ts`](../../src/lib/fiches/selectors.ts)) — `Set(cd_ref)`, lookup `statutsParEspece` keyé `cd_ref`.
- Territoire : `nbMenacees` / `nbProtegees`, tri UICN (20-4/20-5).

**Non replié — dette connue** : `ListePatrimoniale` (backlog **20-9**).

## Symétrie serveur ↔ client

Le chemin **froid** (serveur, non filtré) et le chemin **filtré** (client, re-dérivé au grain
ligne) doivent replier **ensemble**. C'est cette symétrie qui se désaligne sans bruit : un KPI
serveur replié + un KPI client non replié donnent deux nombres différents pour la même page,
selon qu'un filtre est posé ou non (incohérence §7 lien #7, fermée par 20-2b).

## Ancres-tests

[`src/lib/fiches/__tests__/selectors.test.ts`](../../src/lib/fiches/__tests__/selectors.test.ts) — les deux moitiés historiques, chacune prouvée par mutation (22-3) :

| Moitié | Test | Mutation qui le fait rougir |
|---|---|---|
| comptage | `repli cd_ref_sp : SSES + espèce parente ⇒ nb_especes=1` | `especes.add(r.cd_ref)` |
| statut | `INV-004 — statut keyé sur cd_ref RÉEL : … ⇒ 2 entrées` | `new Set(filtered.map((r) => r.cd_ref_sp ?? r.cd_ref))` |

[`src/lib/__tests__/especeComptable.test.ts`](../../src/lib/__tests__/especeComptable.test.ts) — la **troisième** moitié (amendement) :

| Ce qui est gardé | Comment |
|---|---|
| le contrat à trois états | tests directs sur `especeKey`/`especeKeyFeed`/`especeKeyNum`/`cleEspece`, dont l'assertion explicite que `undefined` et `null` **ne sont pas interchangeables** |
| **aucun site neuf ne réintroduit `?? cd_ref`** | garde **statique** sur tout `src/**` (hors `__tests__`), commentaires exclus du scan, valve `espece-key-exempt: <raison>` bornée à la ligne suivante |
| la garde n'est pas tautologique | deux tests qui la font rougir sur une faute fabriquée et vérifient qu'elle ignore un commentaire citant le motif |
| **aucun `GROUP BY cd_ref_sp` ne sert le groupe `NULL` comme une espèce** (`backlog-noms-fr-0`) | garde **statique** sur les chaînes SQL de `src/**` : un `GROUP BY` dont `cd_ref_sp` est la clé (premier terme, ou ensemble `(cd_ref_sp)` d'un `GROUPING SETS`) porte `SQL_EST_ESPECE` ou `cd_ref_sp IS NOT NULL` entre le `FROM` qui précède et lui. Valve `cd-ref-sp-null-assume: <raison>` dans les 15 lignes au-dessus. Le grain `cd_ref` (`GROUP BY …, cd_ref, cd_ref_sp`) est hors motif. Défauts qu'elle aurait vus : la fausse espèce « Amphibia » des suggestions du choroplèthe (id 0, carte grise), une découverte de trop sur 572 fiches taxon d'une base réelle |

[`src/lib/especes/__tests__/arbreSansNoeudAutoReferent.test.ts`](../../src/lib/especes/__tests__/arbreSansNoeudAutoReferent.test.ts) — le versant **arbre du vivant** (AC6/AC7) : zéro nœud dont le nom est celui d'un de ses propres ancêtres. Bon marché et il attrape aussi une **VM non rafraîchie** sur un tenant — si `cd_ref_sp` redevenait non-null pour les taxons supra, les feuilles auto-référentes reviendraient et c'est ce test qui le dirait plutôt qu'une capture d'écran d'un client.

## Traçabilité de la correction (AC3)

Deux contrôles, non destructifs, à jouer sur **chaque** tenant :

- le contrôle préalable, **avant** le refresh : unicité de `cd_ref` (condition de l'`INDEX UNIQUE` — un doublon ferait échouer le `CREATE` *après* le `DROP`, donc VM absente en production), `AGES` repliés sur eux-mêmes, aucune espèce re-routée, cardinalité et `SUM(nb_obs)` invariants, écart par surface.
- le contrôle de référence, **avant ET après** : il recalcule la map de référence depuis TaxRef plutôt que de lire la VM, donc il peut *accuser* la VM. Écart ≠ 0 après refresh ⇒ VM non rafraîchie sur ce tenant, pas un bug de code.
