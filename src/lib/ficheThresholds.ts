// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Seuils partagés des fiches taxon (espèce + supra).
 *
 * Source unique côté client (hooks `useFicheEspeceData` / `useFicheTaxonData`,
 * `'use client'`) ET côté serveur (routes API). Extrait du hook pour que les
 * routes API puissent appliquer la même garde sans importer un module client.
 */

/** Seuil "Données limitées" (UX §6.3). */
export const DONNEES_LIMITEES_THRESHOLD = 5

/* ------------------------------------------------------------------ */
/* Seuil "Données trop volumineuses" — contrat grain-ligne fiche       */
/* (Epic 17, story 17-2 — A3 / AC-2.3)                                 */
/* ------------------------------------------------------------------ */

/**
 * Seuil de bascule en **mode dégradé** du contrat grain-ligne fiche
 * (`/observations-filtrables`). Exprimé en **`nb_obs`** (somme des observations du
 * taxon sur `observatoire_commune`, grain fin) — **PAS** un alias de
 * `TERRITOIRES_TOO_LARGE_THRESHOLD` (qui est lieu-orienté, en **nombre de lignes
 * agrégées**). Sémantiques distinctes (A3) : le critère est connu **avant** le gros
 * fetch via le KPI déjà calculé par `/stats` → le client (17-5) dégrade AVANT de
 * fetch, et la route garde la même borne en défense profonde (`SUM(nb_obs)` cheap
 * d'abord → `donneesPartielles`, sans matérialiser le dataset).
 *
 * **Calage initial (mesure sur une base réelle, 2026-06-16, story 17-2 T0)** — contrat
 * 17-2 servi (UNION cross-VM, grain mois, `cd_ref` conservé + colonnes taxo +
 * statuts par `cd_ref`) :
 *
 *   | Taxon témoin           | garde nb_obs(commune) | lignes UNION | gzip      | verdict   |
 *   |------------------------|-----------------------|--------------|-----------|-----------|
 *   | Phylloscopidae (spike) | 51 208                | 75 113       | 480,5 Ko  | servi ✓   |
 *   | Paridae                | 121 429               | —            | (>SLO)    | dégradé   |
 *   | Passeriformes          | 1 131 571             | —            | (>>SLO)   | dégradé   |
 *   | Aves                   | 2 152 220             | —            | (>>SLO)   | dégradé   |
 *
 * Le supra témoin Phylloscopidae (`nb_obs = 51 208`) sert un payload **480,5 Ko
 * gzip** — sous le plafond SLO **500 Ko** (baseline `/territoires` 15-5, `cd_ref`
 * sommé : 317,7 Ko ; +51 % pour conserver `cd_ref` + taxo). La valeur **60 000**
 * laisse le témoin servi avec ~17 % de marge contre la croissance de la VM au
 * REFRESH, et dégrade dès Paridao (121 k) — l'écart 51 k→121 k jusqu'au taxon réel
 * suivant rend le choix robuste. **Tunable** : un re-calage par instance (mdv/AuRA,
 * volumétrie différente) ne touche que cette constante. Le `nb_obs` étant un proxy
 * imparfait du poids gzip (qui suit le **nombre de lignes**, taxon-dépendant), le
 * rôle premier du seuil est d'écarter les payloads multi-Mo / les timeouts, pas de
 * tracer la ligne des 500 Ko au kilo-octet près.
 */
export const DONNEES_TROP_VOLUMINEUSES_THRESHOLD = 60_000

/**
 * Plancher d'**abaissement** du seuil « données trop volumineuses » par tenant
 * (story opt-in #2 — `admin_config.fiche_config.donnees_volumineuses_threshold`).
 *
 * Le seuil réglable est toujours clampé `[PLANCHER, DONNEES_TROP_VOLUMINEUSES_THRESHOLD]` :
 * seul un **abaissement** est permis. Un seuil **> 60 000** rouvrirait le Chemin 1
 * (grain-ligne client, **NO-GO** du spike Phase 1) → refusé/clampé au défaut. Le
 * plancher évite qu'une instance ne bascule en lecture seule sur des taxons triviaux
 * (un seuil ridiculement bas masquerait l'exploration fine partout).
 */
export const DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER = 5_000

/**
 * Clamp **pur** du seuil tenant dans `[PLANCHER, DONNEES_TROP_VOLUMINEUSES_THRESHOLD]`
 * (story opt-in #2 — AC2/AC3). Règles :
 *   - valeur absente / `null` / non-numérique / non-finie ⇒ **défaut** (= plafond 60 000) ;
 *   - sous le plancher ⇒ plancher ; au-dessus de 60 000 ⇒ 60 000 ;
 *   - arrondie à l'entier (un seuil `nb_obs` est un entier).
 *
 * Pur (zéro dépendance DB) → testable isolément ET partageable client/serveur. La
 * résolution runtime (lecture `admin_config`) vit dans `getDonneesVolumineusesThreshold`
 * (`adminConfig.ts`, server-only) ; ce module reste client-safe.
 */
export function clampDonneesVolumineusesThreshold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DONNEES_TROP_VOLUMINEUSES_THRESHOLD
  }
  return Math.min(
    DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
    Math.max(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER, Math.round(value)),
  )
}

/* ------------------------------------------------------------------ */
/* Préréglage admin « comportement gros taxons » — 3 paliers          */
/* (story opt-in #6 — un seul contrôle humain, jamais deux nombres)   */
/* ------------------------------------------------------------------ */

/**
 * Seuil abaissé du palier **« Priorité à la fluidité »** (story opt-in #6).
 * Bascule en lecture seule **plus tôt** que le défaut (60 000) pour soulager
 * une petite infrastructure. Valeur intermédiaire dans `[PLANCHER, 60000]` —
 * dégrade dès un gros taxon (~20 k obs) tout en laissant les taxons moyens
 * pleinement explorables. **Tunable** par instance via le mode Avancé (qui
 * écrit le `donnees_volumineuses_threshold` brut, clampé).
 */
export const FICHE_PROFIL_FLUIDITE_THRESHOLD = 20_000

/**
 * Préréglage « comportement » exposé à l'admin (story opt-in #6, AC1). **Trois
 * paliers** en langage humain encapsulant le couple technique (`donnees_volumineuses_threshold`
 * de #2 + `optin_interactivite_masque` de #3) — l'admin règle un COMPORTEMENT,
 * jamais deux nombres nus. Le mot `tooLarge` reste banni de l'UI (hardcodé/dérivé).
 *
 * - `interactif` — « Tout garder interactif » : bascule au plus tard (seuil au
 *   plafond 60 000) + bouton opt-in offert.
 * - `equilibre`  — « Équilibré » (recommandé, **défaut**) : seuil par défaut
 *   (60 000) + bouton opt-in offert.
 * - `fluidite`   — « Priorité à la fluidité » : bascule plus tôt (seuil abaissé
 *   {@link FICHE_PROFIL_FLUIDITE_THRESHOLD}) + bouton opt-in **masqué**.
 *
 * ⚠️ Sous le **plafond dur 60 000** (abaissement-only, `tooLarge` non relevé après
 * #5), `interactif` et `equilibre` produisent la **même** config (60 000 / bouton
 * offert) : la dérivation {@link profilFromReglage} tranche vers `equilibre`
 * (recommandé). `interactif` reste un choix offert (copy distincte « profondeur
 * d'abord »), au même effet serveur.
 */
export type FicheVolumeProfil = 'interactif' | 'equilibre' | 'fluidite'

/** Palier par défaut (config absente ⇒ Équilibré — story opt-in #6, AC6). */
export const FICHE_VOLUME_PROFIL_DEFAULT: FicheVolumeProfil = 'equilibre'

/** Le couple technique écrit dans `admin_config.fiche_config` (sous-ensemble réglé par #6). */
export interface FicheVolumeReglage {
  donnees_volumineuses_threshold: number
  optin_interactivite_masque: boolean
}

/**
 * Préréglage → couple technique (story opt-in #6, AC3). Dérivation **interne**
 * cohérente : chaque palier écrit un `donnees_volumineuses_threshold` clampé (le
 * plafond dur 60 000 reste l'invariant `donneesVolumineuses ≤ tooLarge` par
 * construction) + le flag `optin_interactivite_masque`. `tooLarge` n'est jamais écrit.
 */
export function reglageFromProfil(profil: FicheVolumeProfil): FicheVolumeReglage {
  switch (profil) {
    case 'interactif':
    case 'equilibre':
      return {
        donnees_volumineuses_threshold: DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
        optin_interactivite_masque: false,
      }
    case 'fluidite':
      return {
        donnees_volumineuses_threshold: FICHE_PROFIL_FLUIDITE_THRESHOLD,
        optin_interactivite_masque: true,
      }
  }
}

/**
 * Couple technique → préréglage (story opt-in #6, AC4) — dérivation inverse pour
 * synchroniser le radio depuis l'état Avancé / la config chargée. Retourne `null`
 * quand la combinaison ne correspond à **aucun** palier (réglage **personnalisé**
 * édité en mode Avancé) : l'UI n'illumine alors aucun radio.
 *
 * Tiebreak : `(60000, bouton offert)` ⇒ `equilibre` (recommandé), jamais
 * `interactif` (config identique sous le plafond dur — voir {@link FicheVolumeProfil}).
 */
export function profilFromReglage(seuil: unknown, masque: unknown): FicheVolumeProfil | null {
  const s = clampDonneesVolumineusesThreshold(seuil)
  const m = masque === true
  if (s === DONNEES_TROP_VOLUMINEUSES_THRESHOLD && !m) return 'equilibre'
  if (s === FICHE_PROFIL_FLUIDITE_THRESHOLD && m) return 'fluidite'
  return null
}

/* ------------------------------------------------------------------ */
/* Gates des charts lourds (Epic 16, story 16-6 — A.10)               */
/* ------------------------------------------------------------------ */

/**
 * Gate de dégénérescence/rang (sunburst, treemap) — A.10.
 *
 * Un taxon ne mérite une forme hiérarchique « wahou » (sunburst/treemap) que s'il
 * a une vraie profondeur : au moins {@link HIERARCHY_GATE_MIN_DIRECT_CHILDREN}
 * enfants directs ET {@link HIERARCHY_GATE_MIN_POPULATED_LEVELS} niveaux descendants
 * peuplés. En pratique vrai pour règne/phylum/classe/ordre, faux à famille et en
 * dessous. Constantes **ajustables** sans toucher la logique du prédicat
 * (`passesHierarchyGate`, `src/lib/fiches/heavyChartGates.ts`).
 *
 * « Le vrai livrable n'est pas le sunburst, c'est le garde-fou de dégénérescence. »
 */
export const HIERARCHY_GATE_MIN_DIRECT_CHILDREN = 5
export const HIERARCHY_GATE_MIN_POPULATED_LEVELS = 2

/**
 * Budget de FEUILLES des formes hiérarchiques de la fiche taxon (sunburst, treemap) —
 * story S1 du lot `backlog-fiche-taxon-supra-gel-navigateur`.
 *
 * `capTaxoHierarchy` (`src/lib/fiches/heavyChartTransforms.ts`) replie l'arbre au rang le
 * **plus fin** dont le nombre de nœuds reste ≤ ce budget. Un seul algorithme, deux
 * comportements qui tombent juste (D1) : la classe Insecta (7 450 espèces) s'arrête à
 * l'**ordre** (~30 nœuds) ; une famille de 12 espèces garde le grain espèce **sans branche
 * de code séparée**. Aucune condition `if (grosTaxon)` nulle part.
 *
 * **Motif — mesuré, pas supposé** (audit du 2026-07-26, build de production) :
 * `treemapTaxo` (8 384 marks) et `sunburstTaxo` (7 916) posaient à eux deux **80,6 %** des
 * marks de la fiche Insecta. Le coût est la **machinerie Nivo par mark** (un `animated.*`
 * par nœud, que l'animation soit active ou non) — d'où un budget exprimé en NŒUDS et non en
 * kilo-octets : le payload est innocenté (`JSON.parse` de 7,12 Mo = **17 ms** sur 23 000 ms
 * de gel), et couper en SQL créerait deux vérités entre ce que la fiche affiche et ce que
 * l'export contient (D2).
 *
 * ⚠️ **Un seul nombre, TROIS grandeurs distinctes** — le nom dit « feuilles », c'est un
 * raccourci. À connaître avant de le régler (revue adverse 2026-08-02) :
 *   1. **Critère de coupe** — nombre de nœuds AU NIVEAU RETENU (les nœuds de ce niveau
 *      deviennent les feuilles du rendu, d'où le nom, mais le compte se fait sur le rang).
 *   2. **Cardinalité max d'une fratrie** — le filet « Autres » réutilise la même valeur.
 *   3. **Ce que l'assertion de test mesure : les MARKS (≤ 400)**, qui incluent en plus les
 *      nœuds internes du tronc (`root > Animalia > Arthropoda > Insecta`).
 *
 * Ces trois grandeurs ne sont **pas** égales et la borne réelle du rendu est
 * `budget × profondeur` dans le pire cas, pas `budget`. Sur une taxonomie réelle les niveaux
 * internes sont un ordre de grandeur plus petits, donc la marge tient largement (Insecta :
 * 30 nœuds d'ordre + 4 de tronc ≈ 34 marks). Sur un arbre pathologique — familles
 * monotypiques jusqu'en haut — 150 nœuds retenus peuvent dépasser 400 marks : c'est une
 * limite **assumée** de la spec (§Spécification de l'algorithme de la story), et le levier
 * prévu est le filet « Autres », jamais l'assouplissement de l'assertion.
 *
 * **Ajustable** par instance sans toucher la logique du repli — mais baisser cette valeur
 * pour limiter les marks resserre **aussi** les fratries (grandeur 2). Si les deux besoins
 * divergent un jour, il faut deux constantes, pas un compromis sur celle-ci.
 */
export const HIERARCHY_LEAF_BUDGET = 150

/**
 * Seuil de garde « masse critique d'espèces à statut » (sankey, bump — réutilisable
 * par waffle 16-5 au rendu 16-7) — A.10. Esprit {@link DONNEES_LIMITEES_THRESHOLD},
 * mais appliqué au **nombre d'espèces à statut** (LR menacée / protégée / ZNIEFF
 * déterminante), PAS au `nb_obs` brut. Sous le seuil, la forme spectaculaire ne s'affiche pas.
 *
 * ⚠️ **Sous le seuil : ABSENCE PURE — pas de fallback, pas de mention de remplacement.**
 * Ce docstring a prescrit l'inverse jusqu'à `backlog-statuts-c3` (« l'application = mention
 * sobre / fallback est 16-7»), et c'est le point de morsure canonique du seuil : l'endroit
 * exact où un futur développeur vient lire quoi rendre à la place. La mention sobre a été SUPPRIMÉE —
 * dans sa forme `0` elle affichait « Aucune espèce menacée », c'est-à-dire « tout va bien » sur
 * une donnée qui dit « je ne sais pas » (sur une base réelle, deux tiers des taxons observés n'ont
 * aucune ligne de Liste Rouge). Doctrine projet : zéro contenu rendable ⇒ aucun encart. Ne pas
 * « combler le vide » ici — garde : `src/lib/visu/__tests__/absenceDeMenaceInterdite.test.ts`.
 */
export const STATUS_MASS_GATE_MIN_SPECIES = 5

/**
 * Seuil de garde « cardinalité de la dimension de regroupement » (heatmap par groupe
 * `group2_inpn × mois`) — story 18-7. Généralise le garde-fou de dégénérescence 16-6
 * (`passesHierarchyGate`) à la **cardinalité de série** : une heatmap dont toute la
 * descendance tombe dans **un seul `group2_inpn`** dégénère à une ligne unique
 * (visuellement pauvre, faussement alarmante). Sous le seuil → la heatmap par groupe
 * ne s'affiche pas (la phénologie native couvre déjà le signal mono-groupe). Le
 * comptage se fait sur le **même ensemble** que `saisonGroupeToHeatmap` (normalisation
 * `group2_inpn || 'Inconnu'`, filtre `mois_obs ∈ [1,12]`). **Ajustable** par instance
 * sans toucher la logique du prédicat (`passesGroupCardinalityGate`,
 * `src/lib/fiches/heavyChartGates.ts`).
 */
export const GROUP_CARDINALITY_GATE_MIN_GROUPS = 2

/**
 * Cardinalité MINIMALE de la dimension FAMILLE pour afficher le nuage « richesse vs abondance »
 * (`scatterRichesse × famille`) — story 18-49. Jumeau de {@link GROUP_CARDINALITY_GATE_MIN_GROUPS}
 * keyé sur `famille` (au lieu de `group2_inpn`) : un taxon mono-famille dégénère à **un seul point**
 * (nuage sans objet — pas de comparaison sur/sous-prospection inter-familles). Le `minRang:'ordre'`
 * statique ne suffit pas (à l'ordre ~40 % des taxons sont mono-famille) → ce gate runtime masque les
 * cas dégénérés. **Ajustable** par instance sans toucher la logique du prédicat
 * (`passesFamilleCardinalityGate`, `src/lib/fiches/heavyChartGates.ts`).
 */
export const FAMILLE_CARDINALITY_GATE_MIN_FAMILIES = 2

/**
 * Cardinalité MINIMALE de la dimension ESPÈCE pour afficher le « Top espèces » (`topEspeces ×
 * cd_ref`) — story 18-56. Frère de {@link GROUP_CARDINALITY_GATE_MIN_GROUPS}/{@link
 * FAMILLE_CARDINALITY_GATE_MIN_FAMILIES} keyé sur `cd_ref` : un taxon **mono-spécifique**
 * (famille/ordre monotypique — rare mais réel) dégénère en **barre unique** (le classement perd son
 * objet). Comme les espèces existent à TOUT rang supra, il n'y a PAS de `minRang` statique (≠
 * scatterRichesse/bumpFamilles) → seul ce gate runtime masque les cas dégénérés. Source = `cd_ref`
 * distincts du cube `/structure` (`TaxonStructureEspece`). **Ajustable** par instance sans toucher la
 * logique du prédicat (`passesEspeceCardinalityGate`, `src/lib/fiches/heavyChartGates.ts`).
 */
export const ESPECE_CARDINALITY_GATE_MIN_ESPECES = 2
