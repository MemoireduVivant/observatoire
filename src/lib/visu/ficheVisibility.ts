// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Couche de visibilité ADMIN-AWARE des visus fiche (story 12-2 / T5) — module
 * client-safe (zéro import `db`/`vm`). Compose les primitives PURES du registre
 * (`ficheAnalyticalEntries`, `EDITORIAL_ORDER`) avec le contrat admin gelé 15-4
 * (`getAdminOrder`, `isVisibleByAdmin`).
 *
 * Sens d'import respecté (C7) : `visu/` consomme `fiches/registry` (jamais
 * l'inverse — le registre n'importe `toggleableVisu` qu'en type-only). Ces helpers
 * ne PEUVENT donc PAS vivre dans `registry.ts` sans créer un cycle runtime.
 *
 * INV-E : `visuConfig` vide (`EMPTY_VISU_CONFIG`) ⇒ comportement IDENTIQUE à
 * l'avant-12-2 (toutes visibles, ordre du registre). La fiche reste déployable et
 * verte en CI sans DB (config indisponible → fail-open lecture = tout visible).
 *
 * ⛔ **L'ordre admin n'est plus lu dans `visuConfig`** (story `backlog-sommaire-10`,
 * ADR-SOMMAIRE-01) : il arrive en argument `ordre`, **requis, sans défaut, juste après
 * `visuConfig`**, c'est-à-dire le monde `espece` de `layout_config` aplati
 * (`aplatirMonde(layoutEspece)`, dérivé une fois par Content). Sans ligne `layout_config`,
 * c'est la dérivation historique de `resolveLayoutConfig`, qui reproduit l'ancien ordre
 * (instantané `layoutEquivalenceFiches.test.ts`). Ce module n'importe JAMAIS
 * `layoutConfig.ts` à l'exécution : le noyau importe `ficheAdminEditorOrder` d'ici.
 */
import {
  getAdminOrder,
  getActivableVisus,
  isVisibleByAdmin,
  availableContextsForKey,
  resolveDisponibilite,
  resolveVisibleByDefaultCtx,
  clampDefautVisibilite,
  defautVisibiliteFromContexts,
  EMPTY_VISU_CONFIG,
  type AdminVisuConfig,
  type Disponibilite,
  type DefautVisibilite,
} from './toggleableVisu'
import {
  ficheAnalyticalEntries,
  ficheLowVolumeReadableEntries,
  EDITORIAL_ORDER,
  FICHE_PROMOTED_KEYS,
  FICHE_DEFAULT_VISIBLE,
  ficheReadingOrder,
  ficheCuratedDefaultVisible,
  ficheStatWidth,
  ficheVisuMinRang,
} from '@/lib/fiches/registry'
import {
  passesRangWindow,
  rangBoundsFromSeuilSens,
  isTaxonRangSupra,
  type RangSeuilSens,
  type TaxonRangSupra,
} from '@/lib/taxonRang'
import { clesRetireesParLesDonnees, type FicheGateCube, type FicheGateCubePartiel } from '@/lib/fiches/conditionsDonnees'
import type { FicheContext } from '@/lib/fiches/types'
// Story `backlog-kpi-placement-2-rendu-fiche` — noyau PUR du placement (aucun `pool`, cf.
// l'en-tête de `kpiPlacement.ts`) : ce module est client-safe, l'import ne tire rien de `pg`.
import { KPI_ROW_KEY, type KpiPlacement } from '@/lib/kpiPlacement'

// ─── Gate seuil de rang par visu (story backlog-fiche-admin-seuil-rang-visu, T4/AC3/AC4/AC9) ───

/**
 * POINT DE COMPOSITION UNIQUE du seuil de rang (AC9) — la visu `key` doit-elle s'afficher sur
 * une fiche taxon de rang `rangCourant` ? Résout seuil + sens (override admin `visu_config` ⤳
 * défaut métier registry), les traduit en fenêtre `[min..max]` (`rangBoundsFromSeuilSens`), puis
 * délègue à l'UNIQUE inégalité `passesRangWindow` (taxonRang.ts — aucun second `<=`/`>=` ici).
 *
 *  - `rangCourant === null` (contexte ESPÈCE, AC5) ⇒ `true` : le seuil est une notion purement
 *    taxon, ignoré hors fiche supra ;
 *  - aucun seuil (ni override `min_rang[key]` ni défaut `ficheVisuMinRang`) ⇒ `true` : restriction
 *    OPT-IN, jamais de masquage par surprise (AC2) ;
 *  - seuil/rang invalide (JSONB hors-app, rang inconnu) ⇒ FAIL-OPEN `true` (défense en profondeur,
 *    cohérent avec INV-E : une config corrompue ne masque jamais en dur).
 *
 * Composé en `&&` dans la chaîne de visibilité (`ficheRenderableVisus`, `ficheGetAdminOrder`) APRÈS
 * `isVisibleByAdmin`/disponibilité — jamais appelé au site de rendu (AC9).
 */
export function passesRangThresholdGate(
  key: string,
  rangCourant: TaxonRangSupra | null,
  visuConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): boolean {
  return passesSeuilRang(rangCourant, visuConfig.min_rang?.[key] ?? ficheVisuMinRang(key), visuConfig.min_rang_sens?.[key])
}

/**
 * Le seuil de rang SANS la résolution par clé (story `backlog-sommaire-7-disponibilite-section-fiche`,
 * AC4) : extrait tel quel de `passesRangThresholdGate`, qui garde la résolution du seuil (override
 * `min_rang[key]` ⤳ défaut registre). Une section du layout passe ses propres champs, sans défaut de
 * registre, et obtient ainsi les mêmes règles que les stats :
 *  - `rang` null (espèce) ou hors whitelist ⇒ `true` ;
 *  - seuil absent ou illisible ⇒ `true` (fail-open : la restriction est ignorée) ;
 *  - sens illisible ⇒ `'haut'` : la restriction TIENT, elle n'est pas ignorée.
 */
export function passesSeuilRang(
  rang: TaxonRangSupra | null,
  seuil: string | null | undefined,
  sens: string | null | undefined,
): boolean {
  if (rang == null || !isTaxonRangSupra(rang)) return true
  if (!seuil || !isTaxonRangSupra(seuil)) return true
  const sensLu: RangSeuilSens = sens === 'bas' ? 'bas' : 'haut'
  const { min, max } = rangBoundsFromSeuilSens(seuil, sensLu)
  return passesRangWindow(rang, min, max)
}

/**
 * Replie le gate seuil de rang sur une liste de clés déjà résolue admin (story
 * backlog-fiche-admin-seuil-rang-visu, T4). `rang == null` (espèce / appelant non-taxon) ⇒
 * liste INCHANGÉE (zéro filtrage — rétro-compat dure de tous les call-sites existants).
 */
function filterByRangThreshold(
  keys: string[],
  rang: TaxonRangSupra | null,
  visuConfig: AdminVisuConfig,
): string[] {
  if (rang == null) return keys
  return keys.filter((k) => passesRangThresholdGate(k, rang, visuConfig))
}

/**
 * Clés analytiques NATIVES (`fiche.*` `userToggleable`) du contexte, **filtrées admin**,
 * dans l'ordre statique du registre (`getAdminOrder`, qui ne lit plus d'ordre stocké depuis la
 * story `backlog-sommaire-10` ; `orderFicheCatalog` ordonne ensuite). C'est la partie native de la
 * famille analytique, AVANT union avec les stats promues — sous-ensemble interne consommé
 * par `ficheRenderableVisus` (qui y adjoint les promues). Ne PAS confondre avec
 * `ficheAnalyticalKeys` (public, = l'union complète).
 */
function ficheNativeAnalyticalKeys(
  context: FicheContext,
  visuConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): string[] {
  const analytical = new Set(ficheAnalyticalEntries(context).map((e) => e.key))
  return getAdminOrder('fiche', visuConfig).filter((k) => analytical.has(k))
}

/**
 * Clés analytiques (chipset utilisateur) du contexte = **UNION** des natives analytiques
 * et des stats territoire PROMUES rendables (story 18-6, AC2 — convergence de source). Source
 * unique des chips de `FicheStatsToggle` : tout graphe analytique RENDU (présent dans
 * `statsOrder`, donc énuméré par `ficheRenderableVisus`) est désormais énumérable au chipset
 * — fin du défaut « promue rendue sans chip » (P2). Une visu masquée admin en disparaît ;
 * ordre = `ordre` (l'aplati du monde `espece`), puis lecture A.8. IDENTIQUE à
 * `ficheRenderableVisus` (même contrat de catalogue analytique).
 */
export function ficheAnalyticalKeys(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
  kpiEpingle = false,
): string[] {
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC7, décision 4) — le KPI ÉPINGLÉ SORT DU CHIPSET.
  // Divergence ASSUMÉE avec le précédent `fiche.especes`, qui reste piloté par le chipset bien
  // qu'hors grille : un élément épinglé AU-DESSUS du cadre Statistiques, que le visiteur pourrait
  // décocher depuis un contrôle situé EN DESSOUS de lui, est l'action à distance que le refus du
  // glisser-déposer visait à éviter. « Toujours visible » veut dire toujours visible ; l'admin garde
  // le contrôle entier via `visu_config.hidden['fiche.kpi']`. En mode `'flux'` (défaut, tout le parc
  // existant) le KPI reste dans le chipset comme aujourd'hui — chemin BYTE-IDENTIQUE.
  const keys = ficheRenderableVisus(context, visuConfig, ordre, rang)
  return kpiEpingle ? keys.filter((k) => k !== FICHE_KPI_KEY) : keys
}

/**
 * Clés éditoriales (les 3 blocs `kind:'editorial'`) **filtrées admin** + réordonnées
 * selon l'ordre admin, restreintes à la zone éditoriale (jamais `fiche.especes`, qui
 * est une navigation descendante gérée à part). Sans ordre réglé : `EDITORIAL_ORDER`.
 */
export function ficheEditorialKeys(
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
): string[] {
  const editorial = new Set(EDITORIAL_ORDER)
  // Les éditoriaux sont bi-contexte (`['espece','taxon']`) → un contexte quelconque suffit ;
  // 'taxon' (superset rendable) les couvre tous. Délègue au résolveur union 18-6 pour que
  // l'ordre custom d'un éditorial soit honoré au même titre que les autres clés (AC3).
  // `rang` propagé : un éditorial seuillé (rare) disparaît aussi du flux (story seuil-rang).
  return ficheGetAdminOrder('taxon', visuConfig, ordre, rang).filter((k) => editorial.has(k))
}

/**
 * Clés des représentations « lisibles à faible volume » (story 18-1) à RENDRE sous le seuil
 * « données limitées », dans un contexte donné, **filtrées admin** (une visu masquée par le
 * tenant disparaît aussi du fallback) et ordonnées par l'ordre de lecture A.8.
 *
 * C'est le CROCHET que le fallback `<DonneesLimitees>` consulte : il ne teste JAMAIS une clé
 * en dur (`if (carte)`), il itère sur cette liste. Posée par le flag déclaratif
 * `FicheVisuEntry.lowVolumeReadable` (registre) → seul le flag bouge pour ajouter/retirer une
 * représentation. Défaut INV-E (`visuConfig` absent) ⇒ admin neutre = tout visible.
 *
 * NB : on NE filtre PAS sur l'état chipset (`statsOrder`/`visibleStats`) : sous le seuil le
 * chipset n'est pas monté, la représentation est gouvernée par sa seule visibilité tenant.
 */
export function ficheLowVolumeReadableKeys(
  context: FicheContext,
  visuConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): string[] {
  return ficheLowVolumeReadableEntries(context)
    .filter((e) => isVisibleByAdmin(e.key, visuConfig))
    .map((e) => e.key)
    .sort((a, b) => ficheReadingOrder(a) - ficheReadingOrder(b))
}

/**
 * Un emplacement du flux UNIFIÉ de la fiche (12-6, révisé 18-14). Trois natures :
 *  - `analytics` : la GRILLE de graphes cross-filtrés INSÉCABLE (pilotée par `statsOrder`,
 *    OU le fallback skeleton/état-vide/données-limitées). ⚠️ Les filtres + le chipset
 *    « Statistiques » ne sont PAS dans ce slot : le composant les rend ÉPINGLÉS en tête ;
 *  - `editorial` : un bloc éditorial individuel (Position taxo / À propos / En qq mots) ;
 *  - `especes`   : la table « Espèces de ce taxon » (navigation descendante, taxon only).
 */
export type FicheRenderSlot =
  | { kind: 'analytics' }
  | { kind: 'editorial'; key: string }
  | { kind: 'especes' }

/**
 * Clés `userToggleable` qui ne sont PAS rendues dans la grille de graphes cross-filtrés
 * (story 18-26). `fiche.especes` est une TABLE de navigation descendante, pas un chart : elle
 * entre dans le chipset/`visibleStats`/le défaut par contexte 18-22 (machinerie standard) MAIS
 * est rendue par son slot pleine largeur séparé (`{kind:'especes'}`). Deux points d'exclusion
 * la tiennent hors de la grille :
 *  1. `ficheUnifiedSlots` la retire du set `analytical` → elle émet `{kind:'especes'}`, jamais
 *     `{kind:'analytics'}` (pas de double rendu, pas de case fantôme dans `ficheGetColSpan`) ;
 *  2. le binding (`FicheTaxonCrossFilterBinding`) l'ajoute à `gatedOutStatKeys` (réemploi 18-17)
 *     → exclue du `statsOrder` rendu par `FicheCrossFilterBindingBase` (`switch (key)` ne la voit
 *     jamais ; parité half/full calculée SANS elle).
 */
export const FICHE_NON_GRID_KEYS: ReadonlySet<string> = new Set<string>(['fiche.especes'])

/**
 * ⛔ **CE QUE COÛTE VRAIMENT L'OUBLI DU POINT D'EXCLUSION N°2 — énoncé canonique, à ne pas
 * reformuler ailleurs** (rectification de revue adverse, 2026-09-02).
 *
 * La story `backlog-kpi-placement-2-rendu-fiche` a été écrite, et le code d'abord commenté, sur la
 * thèse « la clé fantôme reste comptée dans la PARITÉ half/full et décale le rythme visuel de ses
 * voisines, sans erreur ni warning » (la « panne B »). **Cette thèse est FAUSSE pour `fiche.kpi`,
 * et elle l'était le premier jour** : la clé est déclarée `width:'full'` (`registry.ts`), et
 * `ficheGetColSpan` sort immédiatement sur `full` puis ne compte QUE les clés `half`. Retirer —
 * ou laisser — une clé `full` dans `renderedStatsOrder` ne peut donc déplacer aucune voisine.
 *
 * Ce que le gate empêche réellement est plus banal, et **bruyant** : le DOUBLE RENDU du bandeau
 * (une fois épinglé, une fois dans la grille) dès que `statsOrder` porte la clé alors que le
 * bandeau est épinglé — ce qui arrive par un lien partagé `?stats=…,fiche.kpi,…` (17-7) ou par un
 * toggle hérité, pas dans le cas nominal (le seed l'a déjà retirée).
 *
 * ⚠️ **Le gate reste NÉCESSAIRE, et la parité redeviendrait un vrai risque — silencieux, lui —
 * le jour où une clé `half` serait épinglée.** C'est pourquoi on ne le retire pas et pourquoi
 * cette note existe : un raisonnement faux écrit à six endroits protège moins bien qu'un
 * raisonnement juste écrit à un seul. Ne pas ré-écrire « parité half/full » au-dessus d'un gate
 * qui n'en dépend pas.
 */
/**
 * Clé de registre du bandeau de chiffres clés — nommée UNE fois, jamais réécrite en littéral.
 *
 * ⚠️ **DÉRIVÉE de `KPI_ROW_KEY.fiche`, plus un littéral local** (story 3) : depuis que l'écran
 * admin doit reconnaître CETTE ligne pour y rendre son groupe radio « Emplacement », la même
 * chaîne est lue par deux modules. Deux littéraux auraient dérivé au premier renommage, et leur
 * divergence est MUETTE : le gate de rendu continuerait de fonctionner sur sa clé pendant que le
 * groupe radio cesserait d'apparaître sur la sienne — réglage inatteignable, suite verte.
 * (`kpiPlacement.ts` est un noyau pur sans dépendance : la flèche va d'ici vers lui, jamais
 * l'inverse.)
 */
// ⚠️ **Aucune annotation `: string`** : elle ÉLARGIRAIT le type littéral que `KPI_ROW_KEY` porte
// (`as const`), et ferait perdre en silence toute vérification à la compilation aux consommateurs
// qui s'en servent comme clé de `Record`, membre d'union ou cible d'un `satisfies`.
export const FICHE_KPI_KEY = KPI_ROW_KEY.fiche

/**
 * PRÉDICAT UNIQUE de l'épinglage du bandeau KPI (story `backlog-kpi-placement-2-rendu-fiche`,
 * AC1 / décision 3) — « le KPI doit-il être rendu ÉPINGLÉ, sous la carte de titre, AVANT les
 * cadres Filtres et Statistiques ? ».
 *
 * Une seule fonction décide, pour l'INSERTION comme pour les DEUX EXCLUSIONS. Ses consommateurs
 * (slot épinglé des deux explorables, `ficheUnifiedSlots`, `gatedOutStatKeys` des deux bindings,
 * chipset, seed du store) la CONSULTENT ; aucun ne ré-inline la condition. L'écrire trois fois
 * créerait trois vérités désynchronisables, et leur divergence est MUETTE : elle produit soit un
 * doublon, soit une disparition. Doctrine constante du projet (`isCouchesPanelVisible` : « un seul
 * prédicat décide, pour l'encart ET pour son contenu », `gateChoroplethDefault`, `gateTerrainDefault`).
 *
 * ⚠️ **Le masquage admin GAGNE sur le placement** (AC8 / décision 5) : `{ hidden:true, placement:
 * 'entete' }` est un état LÉGAL en base, jamais réparé à l'écriture (doctrine `app_mode` /
 * `default_world` / `statuts_config`) — c'est la LECTURE qui le normalise, ici. Sans ce gate, un
 * tenant qui masque le KPI puis change son placement obtiendrait une bande vide, ou pire un bandeau
 * réapparu que l'écran admin dit masqué. Même cul-de-sac que `gateChoroplethDefault`, autre porte.
 *
 * ⚠️ Le paramètre est le placement DÉJÀ RÉSOLU (`resolveKpiPlacement('fiche', …)`), jamais la
 * valeur brute de `admin_config` : le résolveur est le seul juge de ce que vaut un JSONB illisible.
 *
 * ⚠️ **Le prédicat porte les DEUX gates admin de `ficheRenderableVisus`, pas seulement le
 * masquage** (relevé en revue adverse le 2026-09-02, avant livraison). `isVisibleByAdmin` seul
 * laissait le placement DÉCIDER SI UN RÉGLAGE ADMIN EST HONORÉ : avec
 * `visu_config.min_rang['fiche.kpi']`, le mode `'flux'` faisait bien disparaître le bandeau hors
 * de la fenêtre de rang (le gate vit dans `ficheRenderableVisus`, en amont du chipset et de la
 * grille) pendant que le mode `'entete'` continuait de le peindre — muet, et divergent entre
 * espèce (`rang === null` ⇒ gate no-op) et taxon supra. Un réglage admin dont l'effet dépend d'un
 * AUTRE réglage admin est exactement la classe de mensonge que le prédicat unique existe pour tuer.
 */
export function ficheKpiEpingle(
  placement: KpiPlacement,
  visuConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
  rang: TaxonRangSupra | null = null,
): boolean {
  return (
    placement === 'entete' &&
    isVisibleByAdmin(FICHE_KPI_KEY, visuConfig) &&
    passesRangThresholdGate(FICHE_KPI_KEY, rang, visuConfig)
  )
}

/**
 * Clés hors grille EFFECTIVES = la constante inconditionnelle `FICHE_NON_GRID_KEYS` (+ le KPI
 * quand, et SEULEMENT quand, le tenant l'a épinglé).
 *
 * ⛔ **Ne JAMAIS muter `FICHE_NON_GRID_KEYS` pour y ajouter `fiche.kpi`** (AC12) : cette constante
 * est INCONDITIONNELLE par contrat — une clé y est hors grille toujours, sur tous les tenants —
 * alors que le KPI ne l'est QUE si `kpi_placement.fiche === 'entete'`. Muter la constante (ou la
 * déclarer avec les deux clés) épinglerait le KPI sur TOUT LE PARC, silencieusement, dès le
 * déploiement, sans qu'aucun réglage n'ait bougé. Le set est donc DÉRIVÉ, jamais muté.
 */
function ficheNonGridKeys(kpiEpingle: boolean): ReadonlySet<string> {
  return kpiEpingle ? new Set([...FICHE_NON_GRID_KEYS, FICHE_KPI_KEY]) : FICHE_NON_GRID_KEYS
}

/**
 * Flux UNIFIÉ des visus fiche — graphes ET éditoriaux ENTRELACÉS dans l'ordre admin
 * (story 18-14, décision PO 2026-06-20 — INVERSE l'épinglage 0e66eca, restaure l'esprit 12-6).
 *
 * Layout produit : la fiche affiche la zone de TITRE, puis les MENUS de contrôle (cadre Filtres
 * + chipset « Statistiques », ÉPINGLÉS par le COMPOSANT hors de ce flux), puis le CONTENU =
 * graphes et éditoriaux entrelacés STRICTEMENT dans l'ordre admin (`ordre`, l'aplati du monde
 * `espece` de `layout_config`). Un éditorial placé
 * avant la 1ʳᵉ stat passe donc AU-DESSUS de la grille de graphes (fin de l'ancien « tout sous le
 * cadre » ; l'admin réordonne désormais l'intégralité du contenu, éditoriaux compris).
 *
 * Le slot `analytics` = la GRILLE de graphes (INSÉCABLE : le cross-filtering reste cohérent),
 * émise UNE seule fois à la POSITION de la 1ʳᵉ clé analytique de l'ordre admin (ssi ≥1 reste
 * visible) ; les autres clés analytiques s'y replient (la grille ne s'éclate pas). Filtres +
 * chipset, eux, sont épinglés en tête par le composant — ils ne dépendent pas de ce slot.
 *
 * Filtré par contexte : `fiche.statutsDetail` (espèce-only) analytique sur espèce, ignoré supra ;
 * `fiche.especes` (taxon-only) ignoré sur espèce. Visibilité admin déjà appliquée par
 * `ficheGetAdminOrder`. INV-E : config absente ⇒ ordre registre (kpi 1ʳᵉ clé ⇒ analytique en
 * tête, puis éditoriaux 999, puis table — iso-comportement de l'ancien rendu par défaut).
 */
export function ficheUnifiedSlots(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
  kpiEpingle = false,
): FicheRenderSlot[] {
  // Union analytique (natives ∪ promues, story 18-6) : toutes les clés analytiques se replient
  // dans la grille unique — sinon « tous natifs masqués + 1 promue visible » n'émettrait aucune grille.
  // Story 18-26 : on RETIRE les clés non-grille (`fiche.especes`) du set analytique — sinon, devenue
  // `userToggleable`, la table tomberait dans la branche `{kind:'analytics'}` au lieu de son slot
  // pleine largeur dédié `{kind:'especes'}` (double rendu + case fantôme). Elle reste pilotée par le
  // chipset (`ficheAnalyticalKeys` l'énumère), seul son SITE de rendu diffère.
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC4) : POINT D'EXCLUSION N°1 du KPI épinglé,
  // strictement le geste de 18-26 pour `fiche.especes` — la clé quitte le set `analytical`, donc
  // elle n'émet JAMAIS `{kind:'analytics'}` (pas de double rendu, pas de case fantôme dans
  // `ficheGetColSpan`). Le set hors-grille est DÉRIVÉ du placement (`ficheNonGridKeys`), jamais la
  // constante mutée. ⚠️ L'oublier rend le KPI DEUX fois — panne bruyante, donc peu dangereuse ;
  // c'est l'exclusion n°2 (`gatedOutStatKeys`, dans les bindings) qui est silencieuse.
  const nonGrid = ficheNonGridKeys(kpiEpingle)
  const analytical = new Set(
    ficheAnalyticalKeys(context, visuConfig, ordre, rang, kpiEpingle).filter((k) => !nonGrid.has(k)),
  )
  const editorial = new Set(EDITORIAL_ORDER)
  const order = ficheGetAdminOrder(context, visuConfig, ordre, rang)
  const slots: FicheRenderSlot[] = []
  let analyticsEmitted = false

  for (const key of order) {
    if (analytical.has(key)) {
      // 1ʳᵉ clé analytique → émet la GRILLE insécable à SA position admin ; les suivantes s'y replient.
      if (!analyticsEmitted) {
        slots.push({ kind: 'analytics' })
        analyticsEmitted = true
      }
    } else if (editorial.has(key)) {
      slots.push({ kind: 'editorial', key })
    } else if (key === 'fiche.especes' && context === 'taxon') {
      slots.push({ kind: 'especes' })
    }
    // autres (fiche.especes sur espèce, fiche.statutsDetail sur taxon) : ignorées.
    //
    // ⚠️ Une clé INCONNUE du registre — visu retirée que la config d'un tenant porte encore
    // (`fiche.statutLr`, 2026-08-06) — n'arrive PAS jusqu'ici : `ficheGetAdminOrder` construit
    // `order` à partir du CATALOGUE (`orderFicheCatalog` sur natives ∪ promues), pas du tableau
    // stocké ni de l'ordre reçu. C'est là qu'est la garde. Ne pas relâcher ce filtrage amont en croyant cette
    // boucle défensive : son `else` final est un filet de contexte, pas de validité.
  }
  return slots
}

/**
 * Seed ADMIN-AWARE de l'état initial `visibleStats`/`statsOrder` du `ficheStore` :
 * les visus analytiques `defaultVisible` du contexte, NON masquées par l'admin, dans
 * l'ordre admin. Remplace `seedFicheVisibility(context)` (registre seul) au montage
 * du Provider. `visuConfig` vide et `ordre` vide ⇒ résultat IDENTIQUE au seed registre (INV-E).
 *
 * L'ordre admin n'est que l'ordre PAR DÉFAUT : l'ordre runtime (clics utilisateur)
 * reste l'affaire du store (AC3).
 */
export function seedFicheVisibilityAdmin(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
  kpiEpingle = false,
): { visibleStats: Record<string, boolean>; statsOrder: string[] } {
  // Story 16-7 : le seed couvre désormais le catalogue PROMU (natifs `fiche.*` ∪ stats
  // territoire rendables), curé par `FICHE_DEFAULT_VISIBLE`, dans l'ordre de lecture A.8.
  // Les clés dépendant d'un cube lazy (statuts/structure 16-2/16-3) sont EXCLUES du seed
  // de montage (anti-saut C.4) : elles sont composées une seule fois par `ficheComposeStatsOrder`
  // côté Explorable, une fois le payload du cube arrivé. INV-E préservé (config absente ⇒
  // curation par défaut, ordre A.8).
  // Story 18-14 : l'ordre admin est porté par `ficheRenderableDefaultOrder`. Story
  // `backlog-sommaire-11b` : plus de repli face-à-face ici, l'affichage replie (R6-5).
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC7) : le KPI épinglé ne doit pas être seedé —
  // il n'est plus une stat de la grille (ni un chip du chipset). Le gate de rendu
  // `gatedOutStatKeys` est la CEINTURE (il couvre aussi le toggle et le restore `?stats=`) ; ceci
  // est la bretelle. ⚠️ Sur ce que coûte VRAIMENT l'oubli du gate — un double rendu, PAS un
  // décalage de parité —, cf. la note canonique au-dessus de `FICHE_KPI_KEY`.
  const statsOrder = ficheRenderableDefaultOrder(context, visuConfig, ordre, rang)
    .filter((k) => !isFicheCubeDependent(k))
    .filter((k) => !(kpiEpingle && k === FICHE_KPI_KEY))
  return {
    statsOrder,
    visibleStats: Object.fromEntries(statsOrder.map((k) => [k, true])),
  }
}

// ─── Catalogue de visus rendables en fiche (story 16-7, A.9/A.11/A.8) ──────────

/*
 * ⚠️ Il n'y a PLUS de clé synthétique de « mention statuts » (ex-`FICHE_STATUTS_MENTION_KEY`,
 * stories 16-7 / 18-14) — story `backlog-statuts-c3`. Sous le seuil de masse, les formes
 * spectaculaires statuts sont désormais une ABSENCE PURE, comme le gate hiérarchique (A.10) :
 * zéro contenu rendable ⇒ aucun encart.
 *
 * Ne pas la réintroduire « pour ne pas laisser un vide ». Elle rendait, dans sa forme `0`,
 * une phrase qui affirmait une absence de menace que la donnée n'établit pas : mesuré sur le
 * tenant mesuré le 2026-08-04 (ordre de grandeur, pas une constante du produit — un tenant
 * flore a d'autres taux), 2 641 taxons observés sur 8 087 portent un statut. L'absence de
 * ligne Liste Rouge dit
 * « je ne sais pas » (pas assez d'observations, Listes Rouges non seedées sur ce tenant,
 * espèces non évaluées) bien plus souvent qu'elle ne dit « rien à protéger ici ».
 * Garde : `src/lib/visu/__tests__/absenceDeMenaceInterdite.test.ts`.
 */

/** Une disponibilité résolue autorise-t-elle ce contexte ? (`'both'` ou égal au contexte). */
export function disponibiliteAuthorizes(dispo: Disponibilite, context: FicheContext): boolean {
  return dispo === 'both' || dispo === context
}

/**
 * Clés territoire PROMUES rendables dans un contexte (story 16-7, AC1) : capability
 * (`availableContextsForKey ⊇ {context}`) ∩ policy (`resolveDisponibilite` autorise le
 * contexte) ∩ non masquée admin (`isVisibleByAdmin`). Ne dépend JAMAIS du registre brut :
 * passe par les résolveurs 16-4 (invariant A.2 `admin ∩ registre`).
 */
function fichePromotedRenderableKeys(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
): string[] {
  return FICHE_PROMOTED_KEYS.filter(
    (k) =>
      availableContextsForKey(k).includes(context) &&
      disponibiliteAuthorizes(resolveDisponibilite(k, visuConfig), context) &&
      isVisibleByAdmin(k, visuConfig),
  )
}

/**
 * Catalogue de visus RENDABLES en fiche pour un contexte (story 16-7, AC1) =
 * UNION des natifs `fiche.*` analytiques (filtrés contexte + admin) et des stats
 * territoire promues rendables, ordonné par `ordre` puis l'ordre de lecture A.8. C'est la source
 * unique consommée par le seed, le composeur de `statsOrder` et le `getColSpan` fiche.
 */
export function ficheRenderableVisus(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
): string[] {
  const natives = ficheNativeAnalyticalKeys(context, visuConfig)
  const promoted = fichePromotedRenderableKeys(context, visuConfig)
  // Gate seuil de rang (story seuil-rang, AC9) — composé en `&&` APRÈS admin/disponibilité, au
  // point UNIQUE qui alimente chipset + seed + compose + getColSpan. `rang == null` ⇒ no-op.
  return filterByRangThreshold(orderFicheCatalog([...natives, ...promoted], ordre), rang, visuConfig)
}

/**
 * Ordonne le catalogue fiche : les clés listées dans `ordre` passent en tête dans son ordre
 * (réordonnancement 12-2 préservé), les autres suivent par ordre de lecture A.8 (C.1 « ordre de
 * lecture = défaut curé »), ex aequo dans l'ordre d'entrée (tri stable). `[]` = aucun ordre : A.8
 * seul. Une clé en double garde sa DERNIÈRE position (`new Map`), règle dont la dérivation
 * historique hérite. Une clé de `ordre` absente de `keys` n'y entre jamais : la garde de clé
 * inconnue est ici, l'ordre ne construit pas le catalogue, il le trie.
 *
 * `ordre` vient du monde `espece` de `layout_config` aplati, jamais de `visu_config.order`
 * (story `backlog-sommaire-10`) : sans ligne, la dérivation historique de `resolveLayoutConfig`
 * rend la liste complète que ce tri rendait depuis `order.fiche`.
 */
function orderFicheCatalog(keys: string[], ordre: readonly string[]): string[] {
  const idx = new Map(ordre.map((k, i) => [k, i] as const))
  return [...keys].sort((a, b) => {
    const ai = idx.get(a)
    const bi = idx.get(b)
    if (ai != null && bi != null) return ai - bi
    if (ai != null) return -1
    if (bi != null) return 1
    return ficheReadingOrder(a) - ficheReadingOrder(b)
  })
}

/**
 * Résolveur CANONIQUE de `statsOrder` (story 18-14, P3 runtime) — l'UNIQUE source d'ordre des
 * stats visibles : ordre admin (rang dans `ficheRenderableVisus`, qui honore `ordre` via
 * `orderFicheCatalog` et est déjà la source du chipset). Les 3 chemins d'écriture de `statsOrder`
 * (seed, compose taxon, toggle chipset) en dérivent.
 *
 * ⛔ **Aucun repli face-à-face** (story `backlog-sommaire-11b`, R6-5) : le store garde l'ordre admin
 * NON replié, l'affichage replie (`ordonnerPourAffichage`, hook `useGroupesAffichesFiche`). Le repli
 * de la story 18-14 (`ficheFaceToFacePack`) est retiré avec ses trois appelants : un repli global
 * dans le store contaminerait l'ordre d'une section par la parité d'une autre.
 *
 *  - clé du catalogue → rang = son index dans `ficheRenderableVisus(context, visuConfig, ordre)` ;
 *  - autre clé hors catalogue → fallback `ficheReadingOrder` APPENDÉ après le catalogue.
 *
 * ⚠️ Il n'y a plus de cas particulier pour la mention statuts (supprimée par
 * `backlog-statuts-c3`). Un lien partagé AVANT la suppression peut encore porter sa clé dans
 * `?stats=` : elle est écartée en amont par la garde URL par contexte de
 * `buildFicheRestoreOptions` (`availableContextsForKey` rend `[]` sur une clé hors registre),
 * donc elle n'atteint jamais la grille — pas de case vide héritée.
 *
 * `visibleKeys` peut contenir des doublons / un ordre arbitraire (issu d'un `[...statsOrder, key]`)
 * — le tri par rang le normalise.
 */
export function ficheOrderVisibleStats(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  visibleKeys: readonly string[] = [],
  rang: TaxonRangSupra | null = null,
): string[] {
  const canon = ficheRenderableVisus(context, visuConfig, ordre, rang)
  const rank = new Map(canon.map((k, i) => [k, i] as const))
  const rankOf = (k: string): number => rank.get(k) ?? canon.length + ficheReadingOrder(k)
  // Dédup (un `[...statsOrder, key]` peut redoubler une clé déjà visible) puis tri stable par rang.
  return Array.from(new Set(visibleKeys)).sort((a, b) => rankOf(a) - rankOf(b))
}

/**
 * Ordre admin FICHE-SPÉCIFIQUE (story 18-6, AC3/AC4/AC5) — analogue de `getAdminOrder` mais
 * sur l'UNION RENDABLE (natives `adminControllable` ∪ stats promues), JAMAIS sur le seul
 * registre natif (`getAdminOrder('fiche')` = 9 natives, défaut P3 qui DROPPAIT une clé promue
 * d'un ordre admin). C'est le résolveur d'ordre des surfaces de CONTRÔLE fiche (chipset via
 * `ficheAnalyticalKeys`, flux unifié `ficheUnifiedSlots`) : il fait converger ces surfaces vers
 * la même union que `ficheRenderableVisus` (le rendu, déjà correct).
 *
 * ⚠️ `getAdminOrder` (contrat NEUTRE territoire + fiche, `toggleableVisu.ts`) reste INTACT —
 * invariant `getAdminOrder('territoire', EMPTY) === ORIGINAL_ORDER` (compat URLs `?stats=`). On
 * n'élargit PAS sa base : l'élargissement vit ICI, côté `visu/`, sans coupler le territoire au
 * catalogue promu fiche.
 *
 * Base = { natives `adminControllable` disponibles dans `context` } ∪ { promues rendables
 * (capability ∩ policy) }, post-filtre `isVisibleByAdmin`. Composition IDENTIQUE à `getAdminOrder`
 * via `orderFicheCatalog` : les clés connues listées dans `ordre` passent en tête dans leur
 * ordre, le reste est APPENDÉ par ordre de lecture A.8 (garde multi-tenant E : un tenant seedé à
 * 9 clés voit quand même les promues appendées, jamais omises silencieusement).
 */
export function ficheGetAdminOrder(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
): string[] {
  const natives = getActivableVisus('fiche', 'admin', visuConfig)
    .map((v) => v.key)
    .filter((k) => availableContextsForKey(k).includes(context))
  const promoted = fichePromotedRenderableKeys(context, visuConfig)
  // Gate seuil de rang (story seuil-rang, AC9) — second site composant le MÊME prédicat unique,
  // pour que le flux unifié (éditoriaux/non-userToggleable) honore aussi le seuil. `rang == null` ⇒ no-op.
  return filterByRangThreshold(orderFicheCatalog([...natives, ...promoted], ordre), rang, visuConfig)
}

/**
 * Ordre admin de l'ÉDITEUR fiche (story 18-6, AC1) — base CONTEXT-FREE : toutes les visus
 * `adminControllable` (natives ∪ les 13 promues `FICHE_PROMOTED_KEYS`), les DEUX contextes
 * confondus. L'éditeur `/admin/statistiques?monde=especes` est une liste PLATE pilotant
 * espèce ET taxon — il liste donc TOUT ce qui est pilotable sur l'une OU l'autre fiche (ex.
 * `listesRouges` taxon-only y figure).
 *
 * Ne filtre PAS `isVisibleByAdmin` (on passe `getActivableVisus` sans `hidden`) : une visu
 * masquée reste LISTÉE, donc réactivable par l'admin. Composition custom + A.8 via
 * `orderFicheCatalog` (mêmes règles que le rendu). `enabled` est porté à part par l'éditeur.
 *
 * `ordreStocke` est la liste `visu_config.order.fiche` telle que l'appelant l'a lue, **requise** :
 * `[]` veut dire « aucun ordre stocké » (tri A.8). Jamais optionnelle : un câblage oublié
 * compilerait en rendant l'ordre A.8 (story `backlog-sommaire-10`, AC7). Ses trois appelants :
 * l'éditeur (`adminVisuEditor.ts`, jusqu'à la story 14a), la dérivation historique et
 * `catalogueDuMonde('espece')` (`[]`) de `layoutConfig.ts`.
 */
export function ficheAdminEditorOrder(ordreStocke: readonly string[]): string[] {
  const natives = getActivableVisus('fiche', 'admin').map((v) => v.key)
  return orderFicheCatalog([...natives, ...FICHE_PROMOTED_KEYS], ordreStocke)
}

/**
 * Sous-ensemble du catalogue rendable qui est VISIBLE par défaut, ordonné A.8 (story
 * 16-7, révisé 18-22). Le défaut est résolu PAR CONTEXTE : override admin
 * `visible_by_default` (legacy booléen OU enum `DefautVisibilite` espèce/taxon) s'il est
 * posé, SINON curation `FICHE_DEFAULT_VISIBLE[context]`. C'est le fix 18-22 : avant, le
 * lecteur plat `resolveVisibleByDefault` ignorait le contexte, donc un « ON » admin sur
 * une promue espèce-capable mais curée taxon-only était silencieusement perdu sur la fiche
 * espèce. Inclut les clés dépendant d'un cube (le seed de montage les retire ; le composeur
 * les rétablit après gate). C'est la base de `ficheComposeStatsOrder`.
 */
export function ficheRenderableDefaultOrder(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  rang: TaxonRangSupra | null = null,
): string[] {
  return ficheRenderableVisus(context, visuConfig, ordre, rang).filter((k) =>
    resolveVisibleByDefaultCtx(k, context, visuConfig, ficheCuratedDefaultVisible(context, k)),
  )
}

/**
 * Défaut visible CURÉ d'une clé exprimé en enum `DefautVisibilite` (story 18-22) — réduit
 * `ficheCuratedDefaultVisible('espece', k)` + `('taxon', k)` (curation `FICHE_DEFAULT_VISIBLE`)
 * en `'none'|'espece'|'taxon'|'both'`, clampé à la capability (défense). C'est la baseline
 * DOUBLE de l'éditeur admin (12-2/16-4 → 18-22) : l'état AFFICHÉ par défaut quand aucun
 * override n'est posé ET la référence « ≠ default » de la sérialisation. Aligner cette
 * baseline sur la même curation que le READ path (`ficheRenderableDefaultOrder`) supprime
 * l'asymétrie racine du bug 18-22 (avant : éditeur sur `ficheVisuDefaultVisible` context-free,
 * lecture sur `ficheCuratedDefaultVisible` par contexte).
 */
export function ficheCuratedDefautVisibilite(key: string): DefautVisibilite {
  const set = new Set<FicheContext>()
  if (ficheCuratedDefaultVisible('espece', key)) set.add('espece')
  if (ficheCuratedDefaultVisible('taxon', key)) set.add('taxon')
  return clampDefautVisibilite(defautVisibiliteFromContexts(set), availableContextsForKey(key))
}

/** Clés du catalogue dont le rendu dépend d'un cube lazy taxon (statuts 16-2 / structure 16-3). */
const FICHE_CUBE_DEPENDENT = new Set<string>([
  // cube statuts (16-2)
  // story `backlog-statuts-s4` — `fiche.repartitionLr` sert le cube `/statuts` verbatim tant
  // qu'aucun axe n'est posé : sans cette ligne elle entrerait dans le SEED DE MONTAGE, se
  // rendrait vide (0 espèce ⇒ `null`), puis apparaîtrait à l'arrivée du cube — le saut de
  // montage C.4, sur une carte pleine largeur, donc le plus visible du lot.
  'fiche.repartitionLr',
  'listesRouges',
  'statutsReglementaires',
  'waffleStatuts',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
  // cube structure (16-3)
  'heatmapGroupe',
  'sunburstTaxo',
  'treemapTaxo',
  // story 18-45 — bumpFamilles sert le cube `/structure` verbatim en dégradé volume (repli serveur).
  'bumpFamilles',
  // story 18-46 — areaBumpFamilles (jumeau VOLUME) : même repli cube `/structure` verbatim.
  'areaBumpFamilles',
  // story 18-47 — groupes : circle-packing par group2_inpn, sert `saisonnaliteGroupe` verbatim en
  // dégradé (anti-saut de montage C.4 ; gate cardinalité runtime aligné sur heatmapGroupe).
  'groupes',
  // story 18-55 — pieGroupes : JUMEAU de `groupes` (camembert par group2_inpn), sert `saisonnaliteGroupe`
  // verbatim en dégradé (anti-saut de montage C.4 ; gate cardinalité group2 runtime aligné sur groupes).
  'pieGroupes',
  // story 18-53 — evolutionGroupes : stream group2_inpn × année, sert le cube `/structure` (especes,
  // AVEC borne année) verbatim en dégradé (anti-saut de montage C.4 ; gate cardinalité group2 runtime
  // aligné sur heatmapGroupe/groupes).
  'evolutionGroupes',
  // story 18-49 — scatterRichesse : richesse vs abondance par famille, sert le cube `/structure`
  // (especes) verbatim en dégradé (anti-saut de montage C.4 ; gate cardinalité famille runtime).
  'scatterRichesse',
  // story 18-50 — swarmplotEspeces : swarm des espèces par group2_inpn, sert le cube `/structure`
  // (especes, SANS borne année) verbatim en dégradé (anti-saut de montage C.4 ; gate cardinalité
  // group2 runtime aligné sur heatmapGroupe/groupes).
  'swarmplotEspeces',
  // story 18-52 — chordStatuts : chord group2 × LR, sert le cube `/statuts` verbatim en dégradé
  // (anti-saut de montage C.4 ; double gate cardinalité group2 runtime + hasStatuts compose).
  'chordStatuts',
  // story 18-56 — topEspeces : top 15 espèces (barres), sert le cube `/structure` (especes, AVEC
  // borne année) verbatim en dégradé (anti-saut de montage C.4 ; gate cardinalité espèce ≥ 2 runtime).
  'topEspeces',
])
export function isFicheCubeDependent(key: string): boolean {
  return FICHE_CUBE_DEPENDENT.has(key)
}

/**
 * Les gates de DONNÉES de la fiche taxon (statuts présents, masse de statuts, hiérarchie,
 * cardinalités groupe, famille et espèce) vivent dans UNE table : `CONDITIONS_DONNEES`
 * (`src/lib/fiches/conditionsDonnees.ts`, story `backlog-admin-31`). Les anciens Sets
 * `FICHE_MASS_GATED`, `FICHE_STATUTS_NONGATED` et `FICHE_HIERARCHY_GATED` y sont devenus des
 * conditions, avec leur phrase admin ; l'avertissement « le gate hiérarchique n'est PAS un
 * garde-fou de volume » est porté par la condition `HIERARCHIE`.
 */
export type { FicheGateCube } from '@/lib/fiches/conditionsDonnees'

/**
 * Compose le `statsOrder` FINAL de la fiche taxon (story 16-7, AC7/AC8 — A.10/A.12),
 * une seule fois le cube arrivé (anti-saut C.4). Part du défaut curé ordonné A.8, puis
 * **filtre AVANT composition** (jamais un `return null` tardif qui laisserait une demi-case
 * orpheline comptée par `getColSpan`), selon la table `CONDITIONS_DONNEES`
 * (`src/lib/fiches/conditionsDonnees.ts`, story `backlog-admin-31`) :
 *  - statuts NON gardés (listesRouges/statutsReglementaires) : présents ssi le cube statuts
 *    a des espèces (sinon fallback gracieux 42P01 → la stat disparaît dignement) ;
 *  - statuts gardés (sankey/bump/waffle) : présents ssi `passesStatusMassGate` ; sous le seuil,
 *    ABSENCE PURE (story `backlog-statuts-c3` — la mention de remplacement est supprimée) ;
 *  - structure : heatmap par groupe présente ssi saisonnalité non vide ET la dimension
 *    `group2_inpn` a ≥2 valeurs distinctes (`passesGroupCardinalityGate`, 18-7 — sinon
 *    absence pure : la phéno native couvre le mono-groupe) ; sunburst/treemap présents ssi
 *    `passesHierarchyGate` (faux à famille et en dessous → absence pure, A.10).
 *
 * Le contexte espèce n'a pas de cluster cube → renvoie le seed immédiat tel quel.
 */
export function ficheComposeStatsOrder(
  context: FicheContext,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  cube: FicheGateCube,
  kpiEpingle = false,
): string[] {
  // Gate seuil de rang (story seuil-rang, AC9) : `cube.rang` porte le rang courant pour le contexte
  // taxon — on l'injecte dans la base RÉSOLUE (une stat seuillée hors fenêtre disparaît AVANT
  // composition, comme les gates cube). Contexte espèce ⇒ `null` (seuil ignoré, AC5).
  const rang: TaxonRangSupra | null =
    context === 'taxon' && cube.rang && isTaxonRangSupra(cube.rang) ? cube.rang : null
  // Story `backlog-kpi-placement-2-rendu-fiche` (AC7) — la RECOMPOSITION (une fois les cubes
  // arrivés) repart du défaut curé : sans ce retrait elle RÉINTRODUIRAIT le KPI épinglé dans
  // `statsOrder`, quelques centaines de ms après un seed qui l'en avait sorti. Même filtre, même
  // raison qu'au seed.
  const base = ficheRenderableDefaultOrder(context, visuConfig, ordre, rang).filter(
    (k) => !(kpiEpingle && k === FICHE_KPI_KEY),
  )
  if (context !== 'taxon') return base

  // Story `backlog-admin-31` (AC3) : un seul filtre, lu dans la table des conditions de données
  // (`CONDITIONS_DONNEES`), que la grille (`gatedOutStatKeys`) et le chipset lisent aussi. Sous
  // chaque condition, ABSENCE PURE : jamais un `return null` tardif qui laisserait une demi-case
  // orpheline comptée par `getColSpan`, jamais de mention de remplacement (`backlog-statuts-c3`).
  const retirees = clesRetireesParLesDonnees(cube)
  const kept = base.filter((key) => !retirees.has(key))

  // `kept` est en ordre admin, tel quel : l'affichage replie (story `backlog-sommaire-11b`).
  return kept
}

/**
 * Les clés que la GRILLE de la fiche taxon ne rend pas (`gatedOutStatKeys` du binding taxon),
 * même si `statsOrder` les porte : un toggle, ou un `?stats=` restauré avant l'arrivée des cubes.
 *
 * Trois sources, dans cet ordre :
 *  - `FICHE_NON_GRID_KEYS` (`fiche.especes`, rendu dans son propre slot, story 18-26) ;
 *  - le KPI, s'il est ÉPINGLÉ (point d'exclusion n°2, cf. la note canonique de `FICHE_KPI_KEY`) ;
 *  - les gates de données, lus dans `CONDITIONS_DONNEES` (story `backlog-admin-31`, AC3), la MÊME
 *    table que `ficheComposeStatsOrder`. Avant la story, la grille n'appliquait que les
 *    cardinalités : une pastille « Composition taxonomique » cliquée sur une famille rendait des
 *    anneaux vides que le compose avait refusés.
 *
 * Un cube pas encore chargé (`undefined` ou `null`) se lit VIDE : la carte reste cachée tant que
 * ses données n'ont pas prouvé qu'elle se rend (comportement 18-17 conservé). Le chipset suit la
 * politique inverse, `clesRetireesSurCubesConnus` : il ne retire une pastille que sur un cube connu.
 */
export function ficheTaxonGatedOutKeys(
  cube: FicheGateCubePartiel,
  kpiEpingle = false,
): ReadonlySet<string> {
  const out = new Set<string>(FICHE_NON_GRID_KEYS)
  if (kpiEpingle) out.add(FICHE_KPI_KEY)
  const retirees = clesRetireesParLesDonnees({
    statutsEspeces: cube.statutsEspeces ?? [],
    structureEspeces: cube.structureEspeces ?? [],
    structureSaison: cube.structureSaison ?? [],
    rang: cube.rang,
  })
  for (const k of retirees) out.add(k)
  return out
}

/**
 * `getColSpan` FICHE (story 16-7, AC7 — A.12) : porte la logique de parité de
 * `ZoneDashboards` (l.487-499) mais calculée sur l'**ensemble effectivement RENDU**
 * (`statsOrder` du store fiche, déjà résolu `availableContexts ∩ visu_config ∩ contexte
 * ∩ gates`), JAMAIS sur le registre brut. Une stat masquée par un gate (absente de
 * `statsOrder`) ne compte donc pas dans la parité → pas de demi-case orpheline.
 *
 * Renvoie la classe Tailwind de span (miroir territoire) : `full` → 2 colonnes ;
 * `half` → 1 colonne, sauf le dernier half orphelin (count impair) qui prend 2 colonnes.
 * Largeur inconnue (clé hors registre — p.ex. héritée d'un `?stats=` ancien) ⇒ `full`.
 */
export function ficheGetColSpan(
  statsOrder: readonly string[],
  key: string,
  getWidth: (k: string) => 'half' | 'full' | undefined = ficheStatWidth,
): string {
  const width = getWidth(key) ?? 'full'
  if (width === 'full') return 'col-span-1 lg:col-span-2'
  const halfKeys = statsOrder.filter((k) => (getWidth(k) ?? 'full') === 'half')
  const halfCount = halfKeys.length
  const halfIndex = halfKeys.indexOf(key)
  if (halfCount % 2 === 1 && halfIndex === halfCount - 1) {
    return 'col-span-1 lg:col-span-2'
  }
  return 'col-span-1'
}
