// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Registre axe-aware des visualisations de fiche (Epic 15, A.6 / AD3).
 *
 * Pur, sans I/O. Déclaratif : on annote (`axis` × `contexts`) et on dérive la
 * filtrabilité d'une règle UNIQUE — on ne câble AUCUNE UI ici (15-7/15-10).
 *
 * Les visus territoire ne sont PAS dupliquées : elles sont RÉFÉRENCÉES depuis
 * `STATS_REGISTRY` (source des `key`/`kind`), l'axe étant dérivé de la
 * `category` du registre existant. Le registre territoire reste INTACT.
 */
import { STATS_REGISTRY, type DescripteurTable, type MobilePalier, type StatDefinition, type StatInfo } from '@/lib/statsRegistry'
import { CONTEXT_PROFILES } from './contextProfiles'
import type { Axis, ContextProfile, FicheContext, FicheVisuEntry, VisuDescriptor } from './types'
import type { TaxonRangSupra } from '@/lib/taxonRang'
// Story backlog-admin-parite-personnaliser-icone-titre (T5) : porteur des overrides de
// décoration admin. Module feuille (aucun import applicatif au-delà d'un type) ⇒ aucun cycle.
import { ficheVisuLabelOverride } from './visuDecoration'
// Import TYPE-ONLY (érasé au runtime) : aucun cycle runtime visu/ ↔ fiches/registry.
// Le runtime va dans un seul sens : visu/ consomme les projections d'ici (C7).
import type { ToggleableVisu } from '@/lib/visu/toggleableVisu'

/**
 * Visus de fiche (`Espece*`/`Taxon*`) annotées axe-aware ET modèle de contrôle à
 * 2 NIVEAUX (prep-postEpic15-3). Une visu réutilisée dans plusieurs contextes =
 * UN descripteur, `contexts` listant où elle apparaît (réutilisation par
 * déclaration — pas de duplication par contexte). DEUX familles de rendu :
 *
 * Famille ANALYTIQUE (`userToggleable:true`) — chipset utilisateur (`FicheStatsToggle`),
 * pilotée par `statsOrder`/`visibleStats` du `ficheStore` :
 *  - `fiche.kpi`      → KPI agrégé (espèce + taxon) — axe `none`
 *  - `fiche.map`      → carte points/mailles (espèce + taxon) — axe `geographic`
 *  - `fiche.statutsDetail` → statuts de conservation de l'espèce, LIGNE À LIGNE (toutes les
 *                             lignes de `v_bdc_status`, groupées par famille). Espèce SEULE
 *                             (pas de statuts sur un rang supra) — axe `none`.
 *                             ⛔ Le badge consolidé `fiche.statutLr` (16-9, A.5/A.13) qui le
 *                             précédait a été RETIRÉ le 2026-08-06 : il répétait ce tableau
 *                             en perdant portée, population, millésime et source
 *                             (pierre tombale dans `sections/EspeceIdentite.tsx`)
 *  - `fiche.especes`  → table « Espèces de ce taxon » (taxon seul) — navigation DESCENDANTE
 *                             (kind:'table', axe `taxonomic`). Story 18-26 : `userToggleable:true`
 *                             (chip dans le chipset, défaut par contexte 18-22) MAIS rendue HORS
 *                             de la grille de graphes (`FICHE_NON_GRID_KEYS`), par le slot pleine
 *                             largeur séparé `{kind:'especes'}` du flux unifié — c'est une table,
 *                             pas un chart cross-filtré
 *
 * Famille ADMIN-ONLY (`userToggleable:false`) — jamais dans le chipset, montée tant
 * que l'admin ne masque pas (`isVisibleByAdmin`) :
 *  - `fiche.positionTaxo`   → fil d'Ariane taxonomique (éditorial)
 *  - `fiche.apropos`        → bloc « À propos » (éditorial)
 *  - `fiche.repartitionMonde` → carte de répartition mondiale GBIF, demi-écran
 *                             (éditorial, `width:'half'` — réf. Epic 16 A.8)
 *  - `fiche.galeriePhotos`  → galerie photos iNaturalist, demi-écran
 *                             (éditorial, `width:'half'` — réf. Epic 16 A.8)
 *
 * Modèle 2 niveaux (décision PO figée 2026-06-10) : `userToggleable` (chipset) ⊕
 * `adminControllable` (tenant Epic 12) ⊕ `defaultVisible` (seed des 2 niveaux).
 * Invariants INV-1/INV-2 garantis ici, posés en paramétrique par 15-prep-4.
 */
export const FICHE_VISU_REGISTRY: FicheVisuEntry[] = [
  // — Famille ANALYTIQUE (chipset utilisateur) —
  { key: 'fiche.kpi', kind: 'kpi', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: true, adminControllable: true, defaultVisible: true, width: 'full', label: 'Chiffres clés', table: { mode: 'exemptee', raison: 'la carte de chiffres clés est déjà une table de chiffres' }, info: { method: "Synthèse chiffrée du taxon sur l'ensemble des données disponibles : volume total d'observations, période couverte (première et dernière année), nombre de communes ou mailles concernées, et — selon le rang — nombre d'espèces distinctes rattachées.", insight: "Mesure d'un coup d'œil l'effort d'observation et l'emprise géographique du taxon. Une période récente et un grand nombre de mailles traduisent un taxon bien suivi et largement réparti." } },
  // `lowVolumeReadable` (story 18-1) : la carte reste rendue sous le seuil « données limitées »
  // (les quelques points d'une espèce rare = l'info la plus précieuse). Crochet déclaratif consulté
  // par le fallback via `ficheLowVolumeReadableKeys` — généralisable en Phase 4 (cadrage Epic 18), cf. FicheVisuEntry.
  { key: 'fiche.map', kind: 'map', axis: 'geographic', contexts: ['espece', 'taxon'], userToggleable: true, adminControllable: true, defaultVisible: true, width: 'full', label: "Carte d'occurrence", lowVolumeReadable: true, table: { mode: 'exemptee', raison: 'diffusion : une table de pointages porterait des coordonnées que la couche floute ; jamais de coordonnées dans une table' }, info: { method: "Localisation des observations, agrégées par maille ou affichées en points selon le niveau de zoom. L'intensité de couleur est proportionnelle au nombre d'observations de la zone.", insight: "Révèle la répartition spatiale du taxon : noyaux de population, fronts de colonisation, ou simples zones de forte prospection. Des secteurs vides peuvent traduire une absence réelle comme un manque de données." } },
  // ⛔ L'entrée `fiche.statutLr` (16-9, A.13) a été RETIRÉE le 2026-08-06 — elle vivait ICI,
  // juste avant sa voisine. Badge consolidé LR + réglementaire + ZNIEFF, `defaultVisible:true`,
  // ordre 50 (immédiatement avant le 51 ci-dessous) : le visiteur voyait donc les deux organes
  // empilés, le résumé perdant précisément ce qui rend le tableau citable. Pierre tombale
  // complète (ce qui est mort, pourquoi, comment le retrait est verrouillé) dans
  // `src/components/fiche-taxon/sections/EspeceIdentite.tsx`.
  //
  // ⚠️ Une clé `fiche.*` retirée du registre reste INERTE, jamais fatale, sur les tenants qui la
  // portent encore en base : `hidden`/`order.fiche` acceptent une clé inconnue (`visuKey` est un
  // `z.string()` libre), `ficheUnifiedSlots` l'ignore, `ficheReadingOrder` la range à 999, et le
  // writer admin l'ÉLAGUE au premier enregistrement (`keepTerritoire`, `adminVisuEditor.ts`) —
  // même mécanique qu'à la suppression de `fiche.enQuelquesMots` en 16-10.
  //
  // SEUL organe de statuts de la fiche espèce (story `backlog-statuts-s3`) : toutes les lignes
  // de `v_bdc_status`, avec portée, population, millésime et source. `axis:'none'` : le bloc
  // n'est pas filtrable (décision de produit — le cross-filter, jamais une seconde liste), donc
  // `chip:'na'` au contrat de parité.
  { key: 'fiche.statutsDetail', kind: 'chart', axis: 'none', contexts: ['espece'], userToggleable: true, adminControllable: true, defaultVisible: true, width: 'full', label: 'Détail des statuts', icon: 'Scale', table: { mode: 'exemptee', raison: 'le détail des statuts est déjà une liste, une ligne par statut avec sa portée et sa source' }, info: { method: "Liste exhaustive des statuts portés par l'espèce dans BDC-Statuts, regroupés par famille : Listes rouges (mondiale, européenne, nationale, régionales), protection, réglementation, conventions internationales, directives européennes, ZNIEFF et plans nationaux. Chaque ligne indique sa portée géographique, la population évaluée le cas échéant, le millésime de l'évaluation quand il est lisible sans ambiguïté, et un lien vers le document source.", insight: "Permet de citer la bonne source sans se tromper. Une même espèce peut être vulnérable au niveau national et préoccupation mineure au niveau mondial, ou évaluée séparément pour ses populations nicheuses et hivernantes : ces vérités coexistent et ne se résument pas à un seul chiffre." } },
  // Pendant TAXON du couple statuts (story `backlog-statuts-s4`) : quelle PART des espèces de ce
  // taxon porte quel statut, avec le dénominateur écrit dans l'objet (« 128 évaluées sur 341
  // présentes ») et les pourcentages calculés SUR L'ÉVALUÉ. REMPLACE l'encart Liste rouge du
  // bandeau d'identité (`TaxonStatutsAgregesBar`) — lequel n'avait PAS de clé de registre, d'où
  // une ADDITION ici et zéro lien `?stats=` cassé (AC12 sans objet, cf. §Cadrage terrain F4).
  //
  // ⚠️ Coexiste avec `listesRouges` EXPRÈS, et c'est la règle 18-3 qui tranche : on n'écarte une
  // stat que si elle est « même donnée + MÊME forme ». Ici la donnée est la même et la forme ne
  // l'est pas — barres Nivo sans dénominateur d'un côté, tableau chiffré à pourcentages et
  // affordances de l'autre. Même arbitrage qu'entre `fiche.statutLr` et `fiche.statutsDetail`.
  //
  // ⚠️ `axis:'none'` comme TOUTES les visus statuts (dérivé de `category:'conservation'` côté
  // territoire) : ce champ décrit l'axe d'EXPLORATION du moteur fiche (spatial/temporel/taxo),
  // pas la cliquabilité. Le bloc EST cliquable, et il POSSÈDE l'axe `listeRouge` — cela se
  // déclare dans `FICHE_STAT_AXIS_NATURE` (`S`), jamais ici.
  { key: 'fiche.repartitionLr', kind: 'chart', axis: 'none', contexts: ['taxon'], userToggleable: true, adminControllable: true, defaultVisible: true, width: 'full', label: 'Répartition Liste rouge', icon: 'Gauge', table: { mode: 'absente' }, info: { method: "Part des espèces du taxon portant chaque catégorie de Liste rouge, rapportée au nombre d'espèces ÉVALUÉES (et non au nombre d'espèces présentes, affiché à côté). Les espèces sont comptées une seule fois : une sous-espèce et son espèce parente n'en font qu'une, et le statut le plus grave de la grappe est retenu.", insight: "Distingue « ce groupe va bien » de « personne n'a évalué ce groupe » — deux situations que le seul décompte des espèces menacées confond. Un taux d'évaluation faible est en soi un résultat : il dit où porte l'effort de connaissance qui reste à fournir." } },
  // Courbe d'accumulation des OBSERVATIONS (cumul nb_obs / an, story prep-postepic16-9, Option B).
  // Visu FICHE-NATIVE (identité/label/axe propres) — la métrique « espèces » du territoire
  // (`accumulationCurve`) reste taxon-only et INTACTE. axis temporal → filtrable (clic année).
  // Opt-in (defaultVisible:false) : pas dans FICHE_DEFAULT_VISIBLE, activable depuis le chipset.
  { key: 'fiche.accumulationObs', kind: 'chart', axis: 'temporal', contexts: ['espece', 'taxon'], userToggleable: true, adminControllable: true, defaultVisible: false, width: 'full', label: "Accumulation d'observations", icon: 'TrendingUp', table: { mode: 'projetee', mesure: 'nb_obs' }, info: { axes: { x: 'Année', y: "Nombre cumulé d'observations" }, method: "Cumul du nombre d'observations année après année : chaque point ajoute les observations de l'année aux précédentes, la courbe est donc toujours croissante.", insight: "La pente traduit l'intensité de l'effort d'observation dans le temps. Une accélération récente révèle un regain d'intérêt ou de prospection ; un plateau, un essoufflement du suivi." } },
  // — Famille ADMIN-ONLY (montée par défaut, jamais togglée par l'utilisateur) —
  // Ordre de DÉCLARATION = ordre visuel par DÉFAUT du flux unifié (12-6) : éditoriaux,
  // puis table descendante. La table « Espèces de ce taxon » est déclarée EN DERNIER
  // pour qu'en config admin absente (INV-E) le flux unifié rende analytique → éditorial
  // → table (iso-comportement de l'ancien rendu 2-zones). L'admin peut la repositonner.
  // — Capsule « Le saviez-vous ? » (story backlog-capsule-savoir-v3-s1) : DÉPLACÉE d'un bloc
  // câblé en dur (ex-`FicheBandeLecture` de `FicheEspece/TaxonSupraContent`) vers une entrée
  // `kind:'editorial'` du registre. Rendue par `renderEditorial` du flux unifié, réordonnable
  // (`order.fiche`) + masquable par surface (`disponibilite`/`visible_by_default` par contexte,
  // via `adminControllable`). Éditorial ⇒ `userToggleable:false` (INV-2) ⇒ hors chipset et hors
  // `?stats=` (comme les 4 autres éditoriaux). DÉCLARÉE EN TÊTE des éditoriaux + `FICHE_NATIVE_ORDER`
  // bas (5) pour mener le contenu par défaut (proximité du placement « en tête » d'origine). Le
  // contenu accordéon (faits `taxon_facts` validés + « Chez les {vern} ») est INCHANGÉ (S2 apporte
  // catégories + surtitres + ordre dramaturgique). L'en-tête/icône Sparkles vit dans le composant
  // `CapsuleSavoir` (les éditoriaux rendent leur propre en-tête), pas dans le champ `icon` du registre.
  { key: 'fiche.capsule', kind: 'editorial', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: false, adminControllable: true, defaultVisible: true, width: 'full', label: 'Le saviez-vous ?', table: { mode: 'exemptee', raison: 'bloc éditorial : texte, image ou carte de présence, aucune série de données à tabuler' }, info: { method: "Anecdotes et faits remarquables sur le taxon, issus de sources de référence (Wikipédia, nomenclature), validés à la main. Une fiche sans capsule est la signature de rigueur de l'observatoire : mieux vaut un silence qu'un fait bancal.", insight: "Un fait mémorable qui donne envie de la biodiversité — l'observatoire enseigne et séduit, pas seulement il compte." } },
  { key: 'fiche.positionTaxo', kind: 'editorial', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: false, adminControllable: true, defaultVisible: true, width: 'full', label: 'Position taxonomique', table: { mode: 'exemptee', raison: 'bloc éditorial : texte, image ou carte de présence, aucune série de données à tabuler' }, info: { method: "Rattachement du taxon dans la classification de référence TaxRef (INPN), du règne jusqu'au rang courant, en remontant la hiérarchie des taxons valides (cd_ref).", insight: "Replace le taxon dans l'arbre du vivant et permet de naviguer vers les niveaux supérieurs pour le comparer à ses voisins taxonomiques." } },
  { key: 'fiche.apropos', kind: 'editorial', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: false, adminControllable: true, defaultVisible: true, width: 'full', label: 'À propos', table: { mode: 'exemptee', raison: 'bloc éditorial : texte, image ou carte de présence, aucune série de données à tabuler' }, info: { method: "Texte de présentation issu de sources encyclopédiques ouvertes (Wikipédia), associé au taxon par son nom scientifique.", insight: "Apporte le contexte biologique et écologique — description, habitat, répartition générale — qui éclaire la lecture des données d'observation." } },
  { key: 'fiche.repartitionMonde', kind: 'editorial', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: false, adminControllable: true, defaultVisible: true, width: 'half', label: 'Répartition mondiale', table: { mode: 'exemptee', raison: 'bloc éditorial : texte, image ou carte de présence, aucune série de données à tabuler' }, info: { method: "Pays de présence du taxon d'après les occurrences mondiales agrégées par le GBIF, projetés sur une carte du monde.", insight: "Situe l'aire de répartition globale du taxon : distingue une espèce à large distribution d'un endémique, et relativise sa présence locale au regard de son aire mondiale." } },
  { key: 'fiche.galeriePhotos', kind: 'editorial', axis: 'none', contexts: ['espece', 'taxon'], userToggleable: false, adminControllable: true, defaultVisible: true, width: 'half', label: 'En images', table: { mode: 'exemptee', raison: 'bloc éditorial : texte, image ou carte de présence, aucune série de données à tabuler' }, info: { method: "Photographies du taxon issues d'iNaturalist, sélectionnées sur le nom scientifique et filtrées selon leur licence d'utilisation.", insight: "Facilite l'identification visuelle et donne à voir la diversité d'aspect du taxon (sexes, stades de développement, variations individuelles)." } },
  // Story 18-26 : `fiche.especes` devient `userToggleable:true` → ENTRE dans le chipset
  // (`FicheStatsToggle`) et hérite du défaut par contexte 18-22. Reste `kind:'table'` (PAS
  // analytique : exclue de la grille de graphes via `FICHE_NON_GRID_KEYS`, rendue par le slot
  // pleine largeur séparé `{kind:'especes'}`). taxon-only (`contexts:['taxon']`).
  { key: 'fiche.especes', kind: 'table', axis: 'taxonomic', contexts: ['taxon'], userToggleable: true, adminControllable: true, defaultVisible: true, width: 'full', label: 'Espèces de ce taxon', table: { mode: 'liste' }, info: { method: "Liste des espèces rattachées à ce taxon, classées par nombre d'observations décroissant. Chaque ligne renvoie vers la fiche détaillée de l'espèce.", insight: "Révèle quelles espèces composent le taxon et lesquelles dominent les observations. Point d'entrée pour explorer en profondeur, du groupe vers l'espèce." } },
]

/**
 * Ordre éditorial DÉRIVÉ du registre (AC1) — JAMAIS codé en dur (sinon il dérive).
 * = les entrées `kind:'editorial'`, dans l'ordre du registre. La navigation
 * descendante `fiche.especes` (kind:'table') en est volontairement EXCLUE :
 * `EDITORIAL_ORDER` = exactement les 4 blocs éditoriaux (Position taxo, À propos,
 * Répartition mondiale, En images — le duo demi-écran issu de la scission Epic 16
 * A.8 de l'ancien « En quelques mots »), verrouillé par test.
 */
export const EDITORIAL_ORDER: string[] = FICHE_VISU_REGISTRY.filter(
  (e) => e.kind === 'editorial',
).map((e) => e.key)

/**
 * Dérivation `StatDefinition.category` → `Axis` pour les visus territoire.
 *
 * - `taxonomie` / `liste` → `taxonomic` (regroupement / liste d'espèces)
 * - `phenologie` / `temporel` → `temporal` (mois ou année)
 * - `cartographie` → `geographic` (spatial)
 * - `conservation` → `none` : le statut de conservation n'est PAS un des 3 axes
 *   d'exploration (spatial/temporel/taxo) du moteur fiche ; il se filtre par un
 *   autre mécanisme côté territoire. Reste `none` ici (extensible par addition).
 */
const CATEGORY_AXIS: Record<StatDefinition['category'], Axis> = {
  taxonomie: 'taxonomic',
  liste: 'taxonomic',
  phenologie: 'temporal',
  temporel: 'temporal',
  cartographie: 'geographic',
  conservation: 'none',
}

/**
 * Visus territoire RÉFÉRENCÉES depuis `STATS_REGISTRY` (pas dupliquées) :
 * `key`/`kind` proviennent du registre existant, `axis` est dérivé de la
 * `category`, `contexts` est `['territoire']`.
 */
export const TERRITOIRE_VISU_REGISTRY: VisuDescriptor[] = STATS_REGISTRY.map(
  (stat): VisuDescriptor => ({
    key: stat.key,
    kind: stat.kind,
    axis: CATEGORY_AXIS[stat.category],
    contexts: ['territoire'],
  }),
)

/** Registre axe-aware unifié (territoire référencé + fiche). */
export const VISU_REGISTRY: VisuDescriptor[] = [
  ...TERRITOIRE_VISU_REGISTRY,
  ...FICHE_VISU_REGISTRY,
]

/**
 * Projection du registre TERRITOIRE dans le contrat partagé `ToggleableVisu`
 * (prep-postEpic15-4 / C1) — par ADAPTATEUR, JAMAIS par mutation : `StatDefinition`
 * et `STATS_REGISTRY` restent intacts. Le territoire « se projette » dans le
 * contrat, il ne l'« implémente » pas (D2/AC4 : registre territoire intact).
 *
 * Dérivation des flags (C5 — helper, pas 75 annotations manuelles) : toutes les
 * stats territoire apparaissent dans le menu « Statistiques » → `userToggleable:true`
 * ET `adminControllable:true` ; `defaultVisible` vient de `StatDefinition`. Le
 * territoire ne produit JAMAIS `kind:'editorial'` (INV-2 vide, C2).
 *
 * Aligné par INDEX sur `TERRITOIRE_VISU_REGISTRY` ET `STATS_REGISTRY` (tous deux
 * sont `STATS_REGISTRY.map` dans l'ordre `ORIGINAL_ORDER`) : pas de re-dérivation
 * de `axis`, on réutilise la projection axe-aware existante (C7, anti 3ᵉ lieu de
 * vérité). L'ordre de `ORIGINAL_ORDER` est donc préservé tel quel (AC4).
 */
export const TERRITOIRE_TOGGLEABLE: ToggleableVisu[] = TERRITOIRE_VISU_REGISTRY.map(
  (v, i): ToggleableVisu => ({
    key: v.key,
    kind: v.kind,
    axis: v.axis,
    userToggleable: true,
    adminControllable: true,
    defaultVisible: STATS_REGISTRY[i].defaultVisible,
  }),
)

/**
 * Projection du registre FICHE dans le contrat partagé `ToggleableVisu`
 * (prep-postEpic15-4) : les flags 2 niveaux sont déjà posés sur `FicheVisuEntry`
 * (prep-postEpic15-3a) → projection triviale (on laisse tomber `width`/`label`/
 * `contexts`, non exposés par le contrat).
 */
export const FICHE_TOGGLEABLE: ToggleableVisu[] = FICHE_VISU_REGISTRY.map(
  (e): ToggleableVisu => ({
    key: e.key,
    kind: e.kind,
    axis: e.axis,
    userToggleable: e.userToggleable,
    adminControllable: e.adminControllable,
    defaultVisible: e.defaultVisible,
    // story 19-15 : défaut de contenu info FICHE-NATIVE projeté dans le contrat partagé.
    info: e.info,
  }),
)

/**
 * Règle de dérivation UNIQUE (A.6) : une visu est filtrable dans un contexte
 * SSI son axe n'est PAS ancré par le contexte ET le contexte ∈ ses `contexts`.
 *
 * La fonction ne fait QUE des opérations ensemblistes sur des chaînes — elle
 * n'énumère JAMAIS les valeurs d'axe. Ajouter un axe (ex. `'validation'`) ⇒
 * ZÉRO modification ici (CS3, prouvé par le test « axe factice »).
 *
 * `profiles` est injectable (défaut `CONTEXT_PROFILES`) : c'est le point
 * d'extension que l'admin Epic 12 paramétrera (AD10) — fournir des profils
 * custom sans toucher la dérivation.
 */
export function isFilterableInContext(
  visu: VisuDescriptor,
  context: FicheContext,
  profiles: Record<FicheContext, ContextProfile> = CONTEXT_PROFILES,
): boolean {
  if (!visu.contexts.includes(context)) return false
  return !profiles[context].anchored.includes(visu.axis)
}

// `isVisibleByAdmin` a MIGRÉ vers le contrat partagé (prep-postEpic15-4) :
// `@/lib/visu/toggleableVisu` — lecteur UNIQUE fiche + territoire de signature
// finale `(registryKey, adminConfig)`. Il n'est plus défini ici pour garder le
// flux d'import à SENS UNIQUE (visu/ → fiches/registry) et éviter tout cycle
// runtime. Les consommateurs l'importent désormais depuis `@/lib/visu/toggleableVisu`.

/** Les entrées analytiques (`userToggleable`) rendues dans un contexte donné. */
export function ficheAnalyticalEntries(context: FicheContext): FicheVisuEntry[] {
  return FICHE_VISU_REGISTRY.filter(
    (e) => e.userToggleable && e.contexts.includes(context),
  )
}

/**
 * Entrées flaggées « lisibles à faible volume » (`lowVolumeReadable`, story 18-1) rendues
 * dans un contexte donné. Source PURE (sans admin) du crochet par-représentation : le
 * fallback `<DonneesLimitees>` rend ces visus même sous le seuil. La couche admin-aware
 * (`ficheLowVolumeReadableKeys` de `visu/ficheVisibility`) filtre ensuite le masquage tenant.
 */
export function ficheLowVolumeReadableEntries(context: FicheContext): FicheVisuEntry[] {
  return FICHE_VISU_REGISTRY.filter(
    (e) => e.lowVolumeReadable && e.contexts.includes(context),
  )
}

/**
 * Seed de l'état initial `visibleStats`/`statsOrder` du `ficheStore` depuis le
 * registre (C6) : les entrées analytiques `defaultVisible` du contexte, dans
 * l'ordre du registre (face-à-face V1 neutre car tout `'full'`). C'est le chaînon
 * qui fait que « `defaultVisible:true` = parité de montage » fonctionne réellement
 * (sans seed, `statsOrder.filter(...)` rendrait un écran vide).
 */
export function seedFicheVisibility(context: FicheContext): {
  visibleStats: Record<string, boolean>
  statsOrder: string[]
} {
  const entries = ficheAnalyticalEntries(context).filter((e) => e.defaultVisible)
  return {
    statsOrder: entries.map((e) => e.key),
    visibleStats: Object.fromEntries(entries.map((e) => [e.key, true])),
  }
}

/**
 * Exceptions de LARGEUR fiche — vide au départ (story prep-postepic16-2 §OUT : infrastructure
 * d'override sans alimentation spéculative). Une entrée n'est légitime QUE si la fiche doit
 * VRAIMENT diverger du territoire pour une clé promue ; verrouillé par le test « zéro override
 * largeur orphelin » (clé promue réelle ET valeur ≠ largeur territoire).
 */
export const FICHE_WIDTH_OVERRIDE: Record<string, 'half' | 'full'> = {}

/** Résolveur de largeur des visus fiche (injecté à `createFicheStore`, pilote le
 * face-à-face half/full via `insertStatIntoOrder` + le `getColSpan` fiche 16-7).
 *
 * Patron (story prep-postepic16-2, P8) — lookup SÉQUENTIEL, court-circuit à la 1ère valeur :
 *   1. natifs `fiche.*` (registre) — repartitionMonde/galeriePhotos = half, reste = full.
 *      ⚠️ Court-circuit : si la clé est un natif, les étapes 2 et 3 ne s'appliquent PAS
 *      (`FICHE_WIDTH_OVERRIDE` est ignoré pour les natifs).
 *   2. `FICHE_WIDTH_OVERRIDE[key]` — exception fiche justifiée pour clés PROMUES (vide au départ).
 *   3. DÉRIVATION territoire : `STATS_REGISTRY[key].width` — la fiche hérite du territoire
 *      par défaut (effet : `phenologie` repasse `half` automatiquement, fin de la divergence
 *      « phéno en demi/plein » figée jadis dans `FICHE_PLACEMENT.width`).
 * Clé inconnue ⇒ `undefined` (append simple). */
export function ficheStatWidth(key: string): 'half' | 'full' | undefined {
  const native = FICHE_VISU_REGISTRY.find((e) => e.key === key)?.width
  if (native) return native
  return FICHE_WIDTH_OVERRIDE[key] ?? STATS_REGISTRY.find((s) => s.key === key)?.width
}

/**
 * Plancher de largeur mobile des graphiques de fiche — COMPLÉMENT du registre territoire
 * (story 28-2.1, D1). Consommé par `ficheStatMobileMinWidth`, lui-même câblé au rendu par
 * 28-2.2 (`FichePromotedChartCard` → `MobileScrollContainer`).
 *
 * ⚠️ NE PAS confondre avec sa voisine `FICHE_WIDTH_OVERRIDE`, dix lignes plus haut : elles
 * ont la même FORME et le contrat INVERSE.
 *
 *   | | `FICHE_WIDTH_OVERRIDE` | `FICHE_MOBILE_MIN_WIDTH` |
 *   |---|---|---|
 *   | rôle | ÉCRASER une valeur territoire | COMBLER une absence de valeur |
 *   | contenu légitime | clé promue QUI A une largeur territoire | clé qui n'a AUCUN plancher territoire |
 *   | garde | « zéro override orphelin » | intersection VIDE avec les clés valuées |
 *
 * ⛔ Ne jamais y écrire une clé qui porte déjà un plancher côté territoire (G7/R2) : deux
 * vérités sur la même question, réglées à deux endroits, divergeraient au premier ajustement
 * territoire sans qu'aucun test ne rougisse.
 *
 * ⚠️ **CUL-DE-SAC CONNU, relevé en revue adverse et laissé ouvert SCIEMMENT** : R2 interdit
 * donc exactement la divergence que sa voisine `FICHE_WIDTH_OVERRIDE` existe pour permettre.
 * Le jour où une clé promue passe `full` → `half` sur la fiche, son plancher lisible n'est plus
 * celui du territoire (`calendarObs` à 700 en demi-écran), et la seule façon de l'exprimer est
 * une ligne ici — que R2 rend rouge par construction, sans valve, contrairement à R1. Le cas est
 * **latent** (`FICHE_WIDTH_OVERRIDE` est vide, aucune divergence de largeur n'existe). ⛔ Le
 * remède n'est PAS de retirer R2 : c'est de lui donner une valve **le jour où le besoin naît**,
 * pour que la divergence soit une décision écrite et non un effet de bord.
 *
 * ⚠️ `'fluide'` n'est PAS « je n'ai pas décidé » : c'est une affirmation testable (« ce
 * graphique reste lisible à 358 px ») qui engage la revue de 28-2.2 au même titre qu'un
 * palier. La garde G6 refuse l'ABSENCE, jamais la valeur.
 *
 * Règle de décision (D6), applicable par quelqu'un qui n'a pas participé :
 *   1. aucun axe catégoriel horizontal (radial, camembert, sunburst, radar, waffle,
 *      entonnoir) ⇒ la figure rétrécit sans que rien ne se chevauche ⇒ `'fluide'` ;
 *   1bis. ⚠️ **SAUF si la marge horizontale porte la LÉGENDE ou les LIBELLÉS, hors de la
 *      figure** — auquel cas la figure ne « rétrécit » pas, elle est ÉCRASÉE par un chrome de
 *      taille fixe, et la règle 1 conclut juste sur le chevauchement en se trompant sur le
 *      résultat.
 *      ⛔ Ajoutée par la story 28-2.5 (2026-09-07) sur DEUX contre-exemples mesurés en
 *      navigateur, tous deux classés `'fluide'` ici par la règle 1 et tous deux faux :
 *      `pieGroupes` (220 px de marge ⇒ à 390 px de viewport, rayon **45 px** quand les radiales
 *      saines de la même page en rendent 118 à 123 ; 30 px à 360) et `radarComparaison`
 *      (160 px de marge ⇒ **3 libellés d'axes tranchés** à 360, 390 et 412 px, 0 à 768). Les
 *      deux ont reçu un plancher CÔTÉ TERRITOIRE et ont donc quitté cette table (G7).
 *
 *      ⛔ **IL N'Y A PAS DE DISCRIMINANT PUREMENT MÉCANIQUE, et surtout pas `innerW < innerH`.**
 *      La première rédaction de 1bis en proposait un sous ce nom (« calculable sans jugement ») ;
 *      il a été **retiré en revue adverse le 2026-09-07 parce que les relevés de la story qui
 *      l'écrivait le démentent** (`docs/captures/28-2.5/_releve-*.json`, champ `bride`). À 390 px,
 *      trois graphiques **sains** portent `bride: "LARGEUR"` et restent `'fluide'` à juste titre :
 *      `funnelFraicheur` (innerW 270 / innerH 330), `radialBarPheno` (145 / 310) et, côté fiche,
 *      `sunburstTaxo`. Un lecteur qui appliquerait le prédicat tel quel replanchéierait **trois
 *      graphiques sur les cinq qu'il désigne** — la moitié de faux positifs, c'est-à-dire
 *      exactement le dommage que 1bis existe pour empêcher.
 *      ⚠️ `radialBarPheno` est le cas décisif : 165 px de marge, prédicat VRAI, et **rose
 *      parfaitement lisible** (12 mois et 12 valeurs) — Nivo `RadialBar` n'applique pas la marge
 *      que la formule lui suppose (aucun `translate` de marge en tête de SVG, `concordance:
 *      "n/a"` dans le relevé). Son « rayon 72,5 » est une valeur de FORMULE, jamais un fait de
 *      rendu : ne pas le reprendre comme tel.
 *      ⇒ **La marge horizontale rapportée à la boîte est un SIGNAL DE SUSPICION** (220/310 et
 *      160/310 pour les deux fautifs, contre 40/310 et 20/310 pour les sains) ; **le VERDICT
 *      vient de la figure RENDUE** — rayon comparé à celui de ses voisines de la même page, et
 *      nombre de `<text>` dépassant du SVG. Une mesure au navigateur, jamais un calcul.
 *      ⛔ Le remède n'est jamais de compacter la marge fautive : elle est l'endroit où la
 *      légende est dessinée, la rétrécir rend une figure plus grande et sans clé de lecture.
 *   2. un axe catégoriel horizontal (mois, années, groupes, tuiles étiquetées) ⇒ un palier,
 *      celui du JUMEAU DE FORME déjà valué côté territoire, jamais un nombre neuf.
 *
 * ⚠️ **Un palier n'améliore pas par principe, et la mesure de 28-2.5 l'a montré sur une ligne
 * de cette table même** : à 390 px, `phenologie` planchéié à 450 rend **9 mois sur 12** et
 * exige un geste, là où la même courbe sans plancher (territoire, 310 px de boîte) les rend
 * **tous les 12**. La ligne est conservée telle quelle (décision du porteur, 2026-09-07), mais
 * elle interdit de lire ce tableau comme « un plancher vaut mieux que rien ».
 *
 * ⚠️ Asymétrie fiche ↔ territoire ASSUMÉE (D5) : `phenologie` aura 450 ici et rien côté
 * territoire. Les 23 valeurs territoire (20 jusqu'au 2026-09-07, +3 par 28-2.5) ont été réglées
 * stat par stat ; les 20 premières sont validées à l'usage, les 3 dernières par la mesure ;
 * la fiche est le trou. Remonter ces paliers vers le territoire est une décision de rendu,
 * avec sa propre mesure — donc une autre story, pas un « au passage ».
 *
 * @see src/lib/fiches/__tests__/mobileMinWidth.test.ts (G6 exhaustivité, G7 unicité)
 */
export const FICHE_MOBILE_MIN_WIDTH: Record<string, MobilePalier | 'fluide'> = {
  // — Natifs `fiche.*` (kind:'chart') —
  // ⚠️ Les deux premiers ne sont JAMAIS enveloppés par `FichePromotedChartCard` : rendus par
  // `BlocStatutsEspece` et `BlocRepartitionLr` (ce dernier refuse la card promue nommément).
  // Un palier y serait décoratif — `'fluide'` est ici un FAIT, pas une préférence. Si une story
  // future les promeut dans la card, ces deux lignes redeviennent de vraies décisions.
  'fiche.statutsDetail': 'fluide',
  'fiche.repartitionLr': 'fluide',
  // ⚠️ ÉCART ASSUMÉ vs la table de cadrage de l'Epic (450) : le jumeau de forme de cette courbe
  // cumulative annuelle est `accumulationCurve` (territoire), réglé à 550. Deux courbes
  // cumulatives à deux planchers différents est exactement la divergence muette que l'Epic
  // combat. ⛔ Ne pas « réaligner » sur l'Epic sans mesure au navigateur.
  'fiche.accumulationObs': 550,

  // — Promues territoire sans plancher (7) —
  // ⚠️ Elles étaient 10. Story 28-2.5 (2026-09-07) : `pieGroupes`, `radarComparaison` et
  // `decouvertesAnnuelles` ont reçu un plancher CÔTÉ TERRITOIRE sur mesure en navigateur, elles
  // ne sont donc plus « sans valeur territoire » et G7/R2 EXIGE le retrait de leur ligne ici —
  // ce n'est pas un oubli de rangement, c'est le contrat « jamais deux vérités ». Elles n'y
  // perdent rien : la cascade `ficheStatMobileMinWidth` leur sert désormais la valeur
  // territoire (500 / 450 / 550). Pour `decouvertesAnnuelles`, qui valait déjà 550 ici, le
  // comportement de la fiche est INCHANGÉ — seule la divergence F4 avec le territoire est close.
  phenologie: 450, // PhenoLine, 12 ticks de mois. Ancre : `listesRouges` (450), le palier le plus bas en service.
  radialBarPheno: 'fluide', // rose phénologique : radial, aucun axe horizontal (règle 1)
  funnelFraicheur: 'fluide', // entonnoir vertical (règle 1)
  groupes: 500, // GroupBubble, libellés de groupes taxonomiques longs. Ancre : `treemapTaxo` (500).
  sunburstTaxo: 'fluide', // sunburst (règle 1)
  // ⚠️ ÉCART ASSUMÉ vs la table de cadrage de l'Epic (450) : le composant est `StatusTreemap`,
  // pas un graphique à barres. Son jumeau de forme est `treemapTaxo` (500) — deux treemaps à
  // texte-dans-la-tuile ne peuvent pas avoir deux planchers différents.
  statutsReglementaires: 500,
  waffleStatuts: 'fluide', // gaufre : grille de carrés, se recompose (règle 1)
}

/**
 * Résolveur du plancher de largeur mobile d'une visu fiche — miroir de `ficheStatWidth`.
 *
 * Cascade à DEUX étapes, et non trois (D2/F2) : `FicheVisuEntry` ne porte AUCUN champ
 * `mobileMinWidth` et ne doit pas en recevoir un — ce serait la seconde déclaration que G7
 * interdit. Les 3 natifs `kind:'chart'` vivent donc dans la table, comme les 7 promues.
 *   1. `FICHE_MOBILE_MIN_WIDTH[key]` — palier explicite, ou `'fluide'` (⇒ aucun plancher) ;
 *   2. DÉRIVATION territoire : `STATS_REGISTRY[key].mobileMinWidth` (héritage par défaut).
 * Clé inconnue ⇒ `undefined`.
 *
 * ⚠️ G7/R2 rend les deux étapes MUTUELLEMENT EXCLUSIVES : leur ordre est inobservable, il est
 * écrit dans l'ordre du miroir `ficheStatWidth` pour la lisibilité, pas parce qu'une précédence
 * serait exercée.
 *
 * ⛔ NE PAS écrire `FICHE_MOBILE_MIN_WIDTH[key] ?? STATS_REGISTRY…`, si tentant que soit le
 * copier-coller de `ficheStatWidth` ci-dessus : `'fluide'` est une chaîne TRUTHY, le `??` la
 * laisserait passer, et la fonction rendrait la chaîne là où un `number | undefined` est
 * attendu — posée telle quelle en `min-width` inline par 28-2.2, sur une story qui n'aurait
 * rien fait de mal. Là-haut les deux branches sont du même type ; ici, non.
 */
export function ficheStatMobileMinWidth(key: string): number | undefined {
  // `Object.hasOwn` et non `!== undefined` : un littéral d'objet hérite d'`Object.prototype`,
  // donc `FICHE_MOBILE_MIN_WIDTH['toString']` remonte une FONCTION — que la branche
  // `!== undefined` renverrait telle quelle, depuis une signature `number | undefined`.
  // Même précaution qu'`EXCEPTIONS_ACCENTUATION_FAMILLE` (`statutsNomenclature.ts`).
  // Aucune clé de registre ne s'appelle ainsi aujourd'hui ; le contrat de retour, lui, doit
  // être vrai pour toute chaîne, puisque c'est ce que le type promet à 28-2.2.
  const declare = Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, key)
    ? FICHE_MOBILE_MIN_WIDTH[key]
    : undefined
  if (declare === 'fluide') return undefined
  if (declare !== undefined) return declare
  return STATS_REGISTRY.find((s) => s.key === key)?.mobileMinWidth
}

/**
 * Libellé du REGISTRE d'une visu fiche — natifs `fiche.*` puis stats territoire **promues**
 * (`FICHE_PLACEMENT`, story 16-7). C'est le DÉFAUT de la cascade, sans aucun override admin.
 *
 * Séparé de `ficheVisuLabel` par la story backlog-admin-parite-personnaliser-icone-titre :
 * l'éditeur admin a besoin du défaut NU (placeholder « voici ce que tu remplaces », et
 * comparaison « ≠ défaut » qui décide si l'override mérite d'être persisté). S'il lisait le
 * résolveur, un override déjà posé se présenterait à lui comme s'il était le défaut, et
 * l'admin ne pourrait plus jamais revenir en arrière.
 */
export function ficheVisuRegistryLabel(key: string): string {
  return FICHE_VISU_REGISTRY.find((e) => e.key === key)?.label ?? FICHE_PLACEMENT[key]?.label ?? key
}

/**
 * Libellé humain RÉSOLU d'une visu fiche (chipset + titres de section).
 *
 * Cascade (story backlog-admin-parite-personnaliser-icone-titre, AC17) :
 * `override admin (visu_config.label)` > `défaut du registre fiche` > clé.
 * Sans override, le rendu est strictement inchangé — l'override est lu depuis le porteur
 * `visuDecoration`, vide tant que `FicheStoreProvider` n'a rien installé.
 */
export function ficheVisuLabel(key: string): string {
  return ficheVisuLabelOverride(key) ?? ficheVisuRegistryLabel(key)
}

/**
 * La clé est-elle un bloc ÉDITORIAL (story backlog-admin-parite-personnaliser-axes, D6) ?
 *
 * Les 4 blocs `kind:'editorial'` (Position taxonomique, À propos, Répartition mondiale,
 * En images) n'ont PAS de bouton « i » côté public — ils sont montés hors binding, sans
 * `StatInfoBox`. Leur proposer « Méthode de calcul » / « Intérêt » dans l'admin
 * fabriquerait du texte que personne ne verrait jamais : exactement la maladie que la
 * story répare côté axes. L'éditeur admin s'appuie sur ce prédicat pour ne rendre aucun
 * contrôle d'information sur ces clés.
 *
 * Lu depuis `FICHE_VISU_REGISTRY` (source unique du `kind`) et NON via
 * `ficheChartTarget()` : cette projection CAST délibérément `'editorial'` vers
 * `ChartActionKind` (elle ne projette jamais de clé éditoriale), donc la comparaison y
 * serait un test sur une valeur que le type déclare impossible. Le registre territoire ne
 * produit jamais `kind:'editorial'` (INV-2) ⇒ le prédicat est faux partout ailleurs.
 */
export function ficheVisuIsEditorial(key: string): boolean {
  return FICHE_VISU_REGISTRY.find((e) => e.key === key)?.kind === 'editorial'
}

/**
 * Méta d'icône d'une clé FICHE-NATIVE (story prep-postepic16-10, écart 3 — SEAM). Lit
 * `icon`/`iconColor` du `FICHE_VISU_REGISTRY` pour les clés hors `STATS_REGISTRY` (Option B,
 * ex. `fiche.accumulationObs`). Forme alignée sur `FICHE_STAT_ICON` (`{ icon, color }`) pour
 * un fallback transparent dans `FichePromotedChartCard` (`FICHE_STAT_ICON ?? ficheVisuIconMeta`).
 * Clé sans icône déclarée ⇒ `undefined` (pas d'icône). Ferme le trou pour TOUTE clé native future.
 */
export function ficheVisuIconMeta(key: string): { icon: string; color?: string } | undefined {
  const e = FICHE_VISU_REGISTRY.find((x) => x.key === key)
  return e?.icon ? { icon: e.icon, color: e.iconColor } : undefined
}

/**
 * Icône par DÉFAUT (hors override admin) d'une visu fiche — cascade `promue territoire >
 * native fiche`, exactement celle que rend `FichePromotedChartCard`.
 *
 * ⚠️ Existe pour qu'il n'y ait QU'UNE définition du « défaut ». L'éditeur admin s'en sert
 * pour l'état « hérité » (D21) : s'il lisait `ficheVisuIconMeta` seul, toutes les clés
 * PROMUES (la majorité de la fiche) lui apparaîtraient sans icône et le panneau afficherait
 * « Aucune icône » pendant que le public en affiche une — le mensonge d'écran que D21
 * prétend précisément fermer.
 */
export function ficheVisuIconDefaut(key: string): { icon: string; color?: string } | undefined {
  const promue = STATS_REGISTRY.find((s) => s.key === key)
  if (promue?.icon) return { icon: promue.icon, color: promue.iconColor }
  return ficheVisuIconMeta(key)
}

/**
 * Clés natives `fiche.*` dont l'en-tête est rendu par `FichePromotedChartCard` (donc
 * porteuses d'un override d'icône/titre effectif). SOURCE DE VÉRITÉ : les call-sites
 * `<FichePromotedChartCard statKey="fiche.…">`. Non dérivable du `kind` — `fiche.statutsDetail`
 * est `kind:'chart'` et pourtant rendue par sa propre section (`BlocStatutsEspece`).
 */
const FICHE_NATIVE_DECORABLE_KEYS: string[] = ['fiche.accumulationObs']

/**
 * L'override `icone`/`titre_alt` de cette clé a-t-il un effet PUBLIC ?
 *
 * Seul `FichePromotedChartCard` lit la décoration. Les clés natives rendues par une section
 * dédiée (`fiche.kpi`, `fiche.map`, `fiche.statutsDetail`, `fiche.especes` — en-tête littéral) et
 * les 4 blocs `kind:'editorial'` n'en consomment rien : leur proposer la grille d'icônes et
 * le champ titre persisterait des valeurs qu'aucun rendu ne lit. C'est le mode de panne
 * F-dette-1 (« l'écran ment ») que cette story ferme — pas qu'elle déplace.
 */
export function ficheVisuDecorable(key: string): boolean {
  return FICHE_PROMOTED_KEYS.includes(key) || FICHE_NATIVE_DECORABLE_KEYS.includes(key)
}

/**
 * `defaultVisible` du registre fiche pour une clé (story 16-4) — registryDefault
 * injecté à `resolveVisibleByDefault` + comparaison « ≠ default » de l'éditeur admin.
 * Clé absente ⇒ `true` (INV-E : neutre = visible).
 */
export function ficheVisuDefaultVisible(key: string): boolean {
  return FICHE_VISU_REGISTRY.find((e) => e.key === key)?.defaultVisible ?? true
}

/**
 * DÉFAUT MÉTIER du seuil de rang d'une visu (story backlog-fiche-admin-seuil-rang-visu, T3) —
 * source UNIQUE du défaut registry, lue par `passesRangThresholdGate` (`visu_config.min_rang[key]
 * ?? ficheVisuMinRang(key)`). Natifs `fiche.*` (`FicheVisuEntry.minRang`) PUIS stats territoire
 * promues (`FICHE_PLACEMENT[key].minRang`). Clé sans défaut ⇒ `undefined` (visible à tous les rangs,
 * restriction OPT-IN). DÉCISION PO 2026-06-23 (« mécanisme prêt, zéro seed prod ») : AUCUNE entrée
 * n'est seedée pour l'instant — le champ est livré prêt, le 1ᵉʳ vrai seed viendra avec la story qui
 * portera une stat « classement de familles » rendue sur la fiche taxon (backlog 18-4..N).
 */
export function ficheVisuMinRang(key: string): TaxonRangSupra | undefined {
  return FICHE_VISU_REGISTRY.find((e) => e.key === key)?.minRang ?? FICHE_PLACEMENT[key]?.minRang
}

// ─── Promotion des stats territoire au catalogue fiche (story 16-7, A.9/A.11/A.8) ───

/**
 * Métadonnées FICHE-SPÉCIFIQUES des stats territoire **promues** au catalogue fiche
 * (story 16-7, AC2/AC4). PAS une duplication de `STATS_REGISTRY` : la clé/kind/axe
 * vivent dans le registre territoire (référencés via `availableContextsForKey` +
 * `CATEGORY_AXIS`) — cette table ne porte QUE ce qui est propre au rendu fiche : le
 * libellé de section et l'`order` de lecture A.8 (KPI → temporel → carte → composition
 * → statuts).
 *
 * ⚠️ La LARGEUR n'est PLUS portée ici (story prep-postepic16-2, P8) : elle DÉRIVE du
 * territoire via `ficheStatWidth` (`STATS_REGISTRY[key].width`, sauf `FICHE_WIDTH_OVERRIDE`).
 * Figer la largeur ici recréait la divergence « phéno en demi/plein ».
 *
 * ⚠️ PÉRIMÈTRE RENDABLE (décision dev 16-7, validée 2026-06-12) : seules les clés
 * disposant d'une **présentation props-only + adaptateur fiche** livrés par 16-5/16-6
 * (13 charts) figurent ici. Les autres stats territoire (capability ⊇ taxon mais sans
 * présentation : accumulationCurve, decouvertesAnnuelles) ne sont
 * PAS encore rendables → ABSENTES de la table (le catalogue se réduit dignement, A.12 ; à câbler
 * quand leur présentation existera). Les ports « au fil de l'eau » Epic 18 (bumpFamilles 18-45,
 * areaBumpFamilles 18-46, groupes 18-47, scatterRichesse 18-49, swarmplotEspeces 18-50,
 * radarComparaison 18-51, chordStatuts 18-52, evolutionGroupes 18-53, funnelFraicheur 18-54,
 * pieGroupes 18-55, topEspeces 18-56, effortRichesse 18-57) sont
 * désormais PLACÉS ci-dessous. La carte (`cartePointages`) et le KPI (`kpiCards`) ne
 * sont PAS promus : ils restent rendus par les natifs `fiche.map`/`fiche.kpi` (anti-doublon,
 * Question ouverte n°2).
 */
export const FICHE_PLACEMENT: Record<string, { label: string; order: number; minRang?: TaxonRangSupra; info?: StatInfo; table: DescripteurTable }> = {
  // — temporel / phénologie (espèce + taxon) —
  phenologie: { label: 'Phénologie', order: 20, table: { mode: 'projetee', mesure: 'nb_obs' } },
  radialBarPheno: { label: 'Phénologie (cadran)', order: 24, table: { mode: 'projetee', mesure: 'nb_obs' } },
  observationsAnnuelles: { label: 'Observations par année', order: 30, table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Taxon' } },
  // story 18-57 — effort vs richesse (ligne 2 séries normalisées % du max, taxon-only). SYNTHÈSE
  // normalisée des deux métriques annuelles (effort = obs, richesse = espèces) déjà portées
  // séparément par observationsAnnuelles (30) + richesseAnnuelle (34) → placée ENTRE elles (order 32).
  // PAS de `minRang` (abscisse = ANNÉE, jamais dégénérée par le rang — Décision B, parité avec les
  // jumeaux annuels). `defaultVisible:false` en fiche (anti-doublon, Décision H — ABSENTE de
  // FICHE_DEFAULT_VISIBLE). Largeur dérivée `full` (STATS_REGISTRY). Titre IDENTIQUE au territoire.
  effortRichesse: { label: 'Effort vs Richesse', order: 32, table: { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'] } },
  // story 18-58 — rythme de découverte (histogramme, une barre = une année, Y = nb de nouvelles
  // espèces à leur première détection ; taxon-only). 4ᵉ carte annuelle, dans la zone temporelle
  // entre observationsAnnuelles (30) et richesseAnnuelle (34). order 32 (adjacent à effortRichesse,
  // collision bénigne — l'ordre est stable, cf. scatterRichesse/evolutionGroupes déjà à 38). PAS de
  // `minRang` (abscisse = ANNÉE, jamais dégénérée par le rang — visible règne→famille, Décision C).
  // PAS de `width` (dérivée `half` via STATS_REGISTRY). `defaultVisible:false` hérité du registre
  // (Décision G — ABSENTE de FICHE_DEFAULT_VISIBLE). Titre IDENTIQUE au territoire.
  decouvertesAnnuelles: { label: 'Rythme de découverte', order: 32, table: { mode: 'projetee', mesure: 'nb_especes' } },
  richesseAnnuelle: { label: 'Richesse par année', order: 34, table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Taxon' } },
  // story 18-54 — fraîcheur des connaissances (entonnoir 4 cohortes d'espèces distinctes, taxon-only).
  // ⚠️ CORRECTION D'AUDIT : 16-8 a livré la présentation + le `case` du binding + `buildFunnelCohortsFromAnnuel`
  // MAIS a OMIS de PLACER la clé ici (comment historique l. 332 « funnelFraicheur attend 16-8 » jamais purgé) →
  // le `case` était du CODE MORT (clé absente de FICHE_PROMOTED_KEYS ⇒ jamais énumérable au chipset ⇒ jamais rendue).
  // Le re-travail 18-54 (re-dérivation espèces) EXIGE que la carte s'affiche : on la place donc enfin. PAS de
  // `minRang` (cohortes temporelles, aucune dimension taxo — Décision H, visible à tous les rangs supra). Titre
  // IDENTIQUE au territoire (parité, Décision A). Largeur dérivée `half` (STATS_REGISTRY). `defaultVisible:false`
  // en fiche (opt-in) garanti par l'absence de FICHE_DEFAULT_VISIBLE (Décision G). order 35 (cluster temporel).
  funnelFraicheur: { label: 'Fraîcheur des connaissances', order: 35, table: { mode: 'projetee', mesure: 'nb_obs' } },
  // story 18-56 — top 15 espèces les plus observées (barres horizontales, taxon-only). Version
  // graphique de la table `fiche.especes` (même donnée top-15 par nb_obs), clic NAVIGUE vers
  // `/espece/[cd_ref]` (drilldown `na`, précédent `fiche.especes` — naviguer ≠ filtrer). PAS de
  // `minRang` (les espèces existent à TOUS les rangs supra — ≠ familles qui dégénèrent) ; gate de
  // cardinalité espèce ≥ 2 runtime (Décision E). Titre IDENTIQUE au territoire (parité, Décision A).
  // Largeur dérivée `half` (STATS_REGISTRY). `defaultVisible:false` en fiche (Décision D, anti-doublon
  // avec la table déjà seedée on) garanti par l'absence de FICHE_DEFAULT_VISIBLE. order 35 (cluster).
  topEspeces: { label: 'Top espèces', order: 35, table: { mode: 'projetee', mesure: 'nb_obs' } },
  // story 18-45 — classement des 10 familles par année (taxon-only, axe X = année). Gate métier
  // `minRang:'ordre'` (Décision D) : masqué sur fiche FAMILLE (classement dégénéré à 1 ligne),
  // visible dès l'ORDRE et au-dessus ; override admin par tenant via `passesRangThresholdGate`.
  // Titre IDENTIQUE au territoire (parité stricte, Décision A). Largeur dérivée `full` (STATS_REGISTRY).
  bumpFamilles: { label: 'Classement des 10 familles les plus observées', order: 36, minRang: 'ordre', table: { mode: 'projetee', mesure: 'rang', dimension: 'Famille' } },
  // story 18-46 — évolution (streamgraph VOLUME) des 10 familles par année. Jumeau de `bumpFamilles`
  // (order 36) : même gate `minRang:'ordre'` (Décision D), ADJACENT (order 37, Décision K) pour la
  // lecture du contraste rang↔volume. Titre IDENTIQUE au territoire (parité stricte). Largeur `full`.
  areaBumpFamilles: { label: 'Évolution des 10 familles les plus observées', order: 37, minRang: 'ordre', table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Famille' } },
  // story 18-53 — évolution des groupes (stream empilé, X = année, séries = group2_inpn ; taxon-only).
  // FUSION 18-45 (axe X = année, sœur des bumps) × 18-47 (axe `groupe`, gate `minRang:'phylum'` +
  // cardinalité group2 ≥ 2 runtime). Mesure VM identique 18-47 : la diversité group2 n'existe qu'à
  // phylum+règne (sans `min_rang_sens`, défaut 'haut' suffit → masqué classe/ordre/famille). Titre
  // IDENTIQUE au territoire (parité, Décision A). `defaultVisible:false` hérité du registre (Décision H).
  // Largeur dérivée `full` (STATS_REGISTRY). order 38 (cluster bumps année-en-X, avant calendarObs).
  evolutionGroupes: { label: 'Évolution des groupes', order: 38, minRang: 'phylum', table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Taxon' } },
  // story 18-49 — richesse vs abondance (scatter, 1 famille = 1 point ; X = richesse, Y = abondance,
  // taxon-only). Jumeau de `bumpFamilles`/`areaBumpFamilles` (granularité FAMILLE) : même gate
  // `minRang:'ordre'` (Décision D, mesure VM ≥ 2 familles : ordre 60 %/classe 65 %/phylum 54 %/règne
  // 100 % — dégénéré sous l'ordre ; sans `min_rang_sens`, défaut 'haut' suffit) + gate cardinalité
  // famille ≥ 2 runtime (Décision E). Titre IDENTIQUE au territoire (parité, Décision A). Largeur `full`.
  scatterRichesse: { label: 'Richesse vs Abondance', order: 38, minRang: 'ordre', table: { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'], dimension: 'Famille' } },
  // story 18-51 — profil biodiversité (radar, séries = FAMILLES, 5 axes normalisés ; taxon-only).
  // DISPLAY-ONLY (Δ#1 : aucun drill posté). Même gate `minRang:'ordre'` que bumpFamilles/scatterRichesse
  // (Décision D, mesure VM ≥ 2 familles : ordre 60 %/classe 65 %/phylum 54 %/règne 100 % — sûr AuRA,
  // sans `min_rang_sens`, défaut 'haut' suffit) MAIS **sans gate cardinalité runtime** (Décision E : le
  // radar tolère 1 série — un ordre mono-famille affiche honnêtement le profil de sa famille unique).
  // `defaultVisible:false` hérité du registre (Décision F : catalogue + réglable admin, hors seed). Largeur
  // dérivée `half` (STATS_REGISTRY). Pas d'entrée FICHE_VISU_REGISTRY (clé promue, icon `Radar` — Décision I).
  radarComparaison: { label: 'Profil biodiversité', order: 39, minRang: 'ordre', table: { mode: 'projetee', mesure: 'taux_pct', dimension: 'Famille' } },
  calendarObs: { label: 'Calendrier des observations', order: 40, table: { mode: 'projetee', mesure: 'nb_obs' } },
  // — structure / composition (taxon) —
  // story 18-47 — groupes taxonomiques (circle-packing par group2_inpn, taxon-only). Gate métier
  // `minRang:'phylum'` (Décision B, mesure VM cardinalité group2 par rang : règne 33 %/phylum 31 %/
  // classe 3,8 %) : visible règne + phylum, masqué classe/ordre/famille ; override admin par tenant
  // via `passesRangThresholdGate` (sans `min_rang_sens`, défaut 'haut' suffit). Titre IDENTIQUE au
  // territoire (parité, Décision A). Largeur dérivée `half` (STATS_REGISTRY).
  groupes: { label: 'Groupes taxonomiques', order: 58, minRang: 'phylum', table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Taxon' } },
  // story 18-55 — répartition groupes (camembert par group2_inpn, taxon-only). JUMEAU quasi-clone de
  // `groupes` (même agrégat, forme camembert vs bulles) : MÊME gate métier `minRang:'phylum'` (mesure
  // VM cardinalité group2 par rang : règne 33 %/phylum 31 %/classe 3,8 %) → visible règne + phylum,
  // masqué classe/ordre/famille ; override admin par tenant via `passesRangThresholdGate` (sans
  // `min_rang_sens`, défaut 'haut'). Inséré juste après `groupes` (order 59). Largeur dérivée `half`
  // (STATS_REGISTRY). defaultVisible:false IMPÉRATIF (anti-doublon, PAS dans FICHE_DEFAULT_VISIBLE).
  pieGroupes: { label: 'Répartition groupes', order: 59, minRang: 'phylum', table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Taxon' } },
  heatmapGroupe: { label: 'Saisonnalité par groupe', order: 60, table: { mode: 'projetee', mesure: 'nb_obs', dimension: 'Taxon' } },
  // story 18-50 — distribution individuelle espèces (swarmplot par group2_inpn, taxon-only). JUMEAU
  // de `groupes` : MÊME gate métier `minRang:'phylum'` (mesure VM cardinalité group2 par rang : règne
  // 33 %/phylum 31 %/classe 3,8 %) → visible règne + phylum, masqué classe/ordre/famille ; override
  // admin par tenant via `passesRangThresholdGate` (sans `min_rang_sens`, défaut 'haut'). Titre
  // IDENTIQUE au territoire (parité, Décision A). Largeur dérivée `full` (STATS_REGISTRY).
  swarmplotEspeces: { label: 'Distribution individuelle espèces', order: 62, minRang: 'phylum', table: { mode: 'projetee', mesure: 'nb_obs' } },
  sunburstTaxo: { label: 'Composition taxonomique', order: 64, table: { mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] } },
  treemapTaxo: { label: 'Arbre de composition', order: 68, table: { mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] } },
  // — statuts de conservation (taxon) —
  listesRouges: { label: 'Listes rouges', order: 80, table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Catégorie UICN' } },
  statutsReglementaires: { label: 'Statuts réglementaires', order: 82, table: { mode: 'projetee', mesure: 'nb_especes' } },
  waffleStatuts: { label: 'Espèces à statut', order: 84, table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Catégorie UICN' } },
  sankeyGroupesStatuts: { label: 'Groupes et statuts', order: 86, table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' } },
  // story 18-52 — chord « Groupes × Statuts LR » : ADJACENT au sankey (matrice proche, forme circulaire),
  // order 87. `minRang:'phylum'` (mesure VM cardinalité group2 par rang : règne 33 %/phylum 31 %/classe
  // 3,8 % ⇒ visible règne+phylum, masqué classe/ordre/famille — Décision C, sûr AuRA sans re-mesure). SANS
  // `width` (dérivée `full` de STATS_REGISTRY) ni `min_rang_sens` (défaut `'haut'` du gate suffit).
  chordStatuts: { label: 'Groupes × Statuts LR', order: 87, minRang: 'phylum', table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' } },
  bumpStatutsLR: { label: 'Évolution des listes rouges', order: 88, table: { mode: 'projetee', mesure: 'nb_especes', dimension: 'Catégorie UICN' } },
}

/** Clés territoire promues rendables en fiche (story 16-7) — clés de `FICHE_PLACEMENT`. */
export const FICHE_PROMOTED_KEYS: string[] = Object.keys(FICHE_PLACEMENT)

/**
 * Whitelist des `stat_key` éditables en contexte FICHE (story 19-17, AC2). DÉRIVÉE
 * (jamais codée en dur, sinon elle dérive) : natifs `fiche.*` (`FICHE_VISU_REGISTRY`)
 * ∪ promues territoire (`FICHE_PLACEMENT`). Dédoublonnée. Sert la validation Zod de
 * `POST /api/admin/stat-info` quand `world='fiche'` — une clé hors de cet ensemble → 400.
 */
export const FICHE_STAT_INFO_KEYS: string[] = Array.from(
  new Set<string>([...FICHE_VISU_REGISTRY.map((e) => e.key), ...FICHE_PROMOTED_KEYS]),
)

/**
 * Ordre de lecture A.8 d'une clé du catalogue fiche (story 16-7). Combine l'`order`
 * des promues (`FICHE_PLACEMENT`) et un ordre fixe des natifs `fiche.*` analytiques,
 * pour produire un statsOrder par défaut cohérent (KPI en tête, statuts en signature).
 * Clé inconnue ⇒ `999` (appendée en fin).
 */
const FICHE_NATIVE_ORDER: Record<string, number> = {
  // Capsule « Le saviez-vous ? » (story v3-s1) — ordre BAS pour mener le contenu par défaut :
  // en config vide (INV-E) `orderFicheCatalog` appende par ordre de lecture, 5 < kpi 10 ⇒ le slot
  // éditorial `fiche.capsule` sort AVANT la grille analytique (proximité du placement d'origine).
  'fiche.capsule': 5,
  'fiche.kpi': 10,
  // Zone temporelle : entre observationsAnnuelles (30) et calendarObs (40) — story prep-postepic16-9.
  'fiche.accumulationObs': 35,
  'fiche.map': 41, // 41 > calendarObs (40) pour un tri stable espèce (A.8)
  // ⚠️ Le 50 est VACANT depuis le retrait de `fiche.statutLr` (2026-08-06), et il le reste
  // exprès : renuméroter en 50 ne changerait aucun rendu (seul l'ORDRE RELATIF compte) et
  // effacerait la trace qu'un organe vivait là, juste avant celui-ci. Le trou est la note.
  'fiche.statutsDetail': 51,
  // Story `backlog-statuts-s4` — EN TÊTE du cluster statuts taxon (`listesRouges` est à 80) : ce
  // bloc porte le dénominateur et le taux d'évaluation, c'est-à-dire la clé de lecture de tout ce
  // qui suit. Le placer après reviendrait à donner les distributions avant de dire sur quoi elles
  // portent.
  'fiche.repartitionLr': 79,
}
export function ficheReadingOrder(key: string): number {
  return FICHE_PLACEMENT[key]?.order ?? FICHE_NATIVE_ORDER[key] ?? 999
}

/**
 * Curation `defaultVisible` EFFECTIVE en fiche par contexte (story 16-7, A.11 / AC3 ;
 * bascule effective story 16-11 ; curation taxon « wahoo » story 18-3).
 *
 * Espèce (5) : `fiche.kpi`, `phenologie`, `calendarObs`, `fiche.map`,
 *   `fiche.statutsDetail`. (6 avant le retrait de `fiche.statutLr` le 2026-08-06.)
 * Taxon (14) : `fiche.kpi`, `phenologie`, `radialBarPheno`, `observationsAnnuelles`,
 * `richesseAnnuelle`, `fiche.map`, `heatmapGroupe`, `sunburstTaxo`, `treemapTaxo`,
 * `listesRouges`, `statutsReglementaires`, `waffleStatuts`, `sankeyGroupesStatuts`,
 * `bumpStatutsLR`.
 *
 * Story 18-3 (« wahoo », PO 2026-06-19 — RENVERSE l'« Épuré » v0.2) : le seed taxon par
 * défaut a un rôle VITRINE COMMERCIALE (démo multi-tenant / AuRA canary) → on maximise la
 * DIVERSITÉ visuelle. Règle de tri : seeder par défaut, n'écarter une stat QUE si elle est
 * purement redondante avec une autre déjà seedée — « même donnée + MÊME forme ». Même donnée
 * + forme différente = on garde (la variété de forme EST la valeur vitrine : sunburst↔treemap,
 * barres↔rose radiale). En cas de doute → seeder (l'admin tenant masque via `visible_by_default`,
 * l'utilisateur toggle via le chipset — modèle 2 niveaux Epic 12). Résultat : les 8 promues
 * rendables sont seedées (aucune paire « même donnée + même forme » dans le lot). Justification
 * par stat + matrice « 9 registres visuels » : voir `18-3-curation-stats-promues-defaut-taxon.md`.
 * Espèce INCHANGÉ (5 clés, sobriété mono-espèce préservée).
 *
 * Couvre la zone analytique (`statsOrder`) — les blocs éditoriaux restent gouvernés par le
 * flux unifié, hors de ce set. Story 18-26 : la table `fiche.especes` (désormais `userToggleable`)
 * EST incluse ici (défaut-on taxon) bien qu'elle soit rendue par un slot pleine largeur séparé,
 * hors de la grille de graphes (`FICHE_NON_GRID_KEYS`).
 */
export const FICHE_DEFAULT_VISIBLE: Record<FicheContext, ReadonlySet<string>> = {
  territoire: new Set<string>(), // non pertinent (le territoire a son propre dashboard)
  espece: new Set<string>([
    'fiche.kpi',
    'phenologie',
    'calendarObs',
    'fiche.map',
    // Story `backlog-statuts-s3` : seedé par défaut, et SEUL organe de statuts depuis le
    // retrait de `fiche.statutLr` (2026-08-06) — la paire cohabitait ici au motif « même
    // donnée, forme différente » (18-3), verdict renversé à l'écran par le PO : ce n'était
    // pas une autre forme, c'était la même en moins précis. Ne coûte rien aux 72 % de taxons
    // sans statut : le bloc ne se rend pas du tout (AC7).
    'fiche.statutsDetail',
  ]),
  taxon: new Set<string>([
    'fiche.kpi',
    // — temporel : 4 lectures du temps (linéaire / rose radiale / volume / diversité) —
    'phenologie',
    'radialBarPheno', // rythme saisonnier en rose des vents — forme RADIALE ≠ barres — seed 18-3 wahoo
    'observationsAnnuelles', // volume/effort par année (≠ richesse) — seed 18-3 wahoo
    'richesseAnnuelle', // diversité dans le temps (taxon-distinctif) — seed 18-3
    'fiche.map',
    // — composition : anneaux radiaux ⟷ pavé rectangulaire (même donnée, formes contrastées) —
    'heatmapGroupe',
    'sunburstTaxo', // composition « de quoi ce taxon est fait » — seed 18-3
    'treemapTaxo', // même composition, FORME pavé (variété visuelle, réversion verdict « doublon » v0.2) — seed 18-3 wahoo
    // — statuts de conservation : part chiffrée / distribution / treemap / waffle / flux / bump —
    // Story `backlog-statuts-s4` : seedé par défaut car il REMPLACE un encart qui était toujours
    // affiché (bandeau d'identité) — ne pas le seeder retirerait de la fiche, sans un mot, une
    // information qui y était. Coexiste avec `listesRouges` : même donnée, forme différente,
    // c'est-à-dire le cas que la règle 18-3 dit de GARDER.
    'fiche.repartitionLr',
    'listesRouges',
    'statutsReglementaires', // protection réglementaire (≠ Liste Rouge) — seed 18-3 wahoo
    'waffleStatuts',
    'sankeyGroupesStatuts', // forme FLUX unique (brille aux rangs hauts ; admin masque si gênant) — seed 18-3 wahoo
    'bumpStatutsLR', // forme BUMP unique (classement LR dans le temps, niche mais l'admin arbitre) — seed 18-3 wahoo
    // — navigation descendante : table « Espèces de ce taxon » (story 18-26) —
    // Devenue `userToggleable`, elle DOIT figurer ici sinon `ficheRenderableDefaultOrder('taxon')`
    // la jugerait défaut-OFF (régression : table cachée par défaut). Non cube-dependent → reste
    // dans le seed de montage. Rendue HORS grille (slot pleine largeur, `FICHE_NON_GRID_KEYS`).
    'fiche.especes',
  ]),
}

/** Curation `defaultVisible` fiche pour une clé/contexte (registryDefault de `resolveVisibleByDefault`). */
export function ficheCuratedDefaultVisible(context: FicheContext, key: string): boolean {
  return FICHE_DEFAULT_VISIBLE[context].has(key)
}
