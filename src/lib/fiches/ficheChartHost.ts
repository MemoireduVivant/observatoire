// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ficheChartHost` — adaptateur FICHE du port `ChartHost` (Epic 19, ADR-19-01).
 *
 * VANILLA : il reçoit l'INSTANCE `FicheStore` (Zustand vanilla, qui A `.getState()`) et lit
 * `store.getState().filters` AU MOMENT DE L'ÉVÉNEMENT (clic export), hors cycle de render.
 * Il n'importe JAMAIS `useFicheStore` (hook qui THROW hors Provider) ni `useAppStore`
 * (singleton territoire) ni aucun type/symbole territoire (AC NÉGATIVE 19 — garde grep #1).
 *
 * Le binding fiche (story 19-2) obtient l'instance via `useFicheStoreApi()` au render puis
 * construit `ficheChartHost(instance, target, features, subject)` — le host CAPTURE l'instance
 * en closure. Ce module pur ne résout PAS l'instance (pas d'import de `FicheStoreProvider` →
 * pas de cycle / dépendance React).
 */
import type {
  ChartHost,
  ChartActionTarget,
  ChartActionKind,
  FilterSnapshot,
} from '@/lib/charts/ChartHost'
import {
  deriveCapabilities,
  type DeriveCapabilitiesKind,
} from '@/lib/charts/deriveCapabilities'
import { flagFiche, type FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { COMPONENT_TO_PRESENTATION_KIND } from '@/lib/charts/presentationKind'
import type { FicheStore } from '@/store/ficheStore'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_PLACEMENT, FICHE_VISU_REGISTRY, ficheVisuLabel } from '@/lib/fiches/registry'
import type { ContexteTable } from '@/lib/charts/projeterTable'
import type { ChartTableData } from '@/utils/chartDataExport'
import { GENERIC_PRODUCT_NAME, GENERIC_PRODUCT_URL } from '@/lib/productIdentity'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/**
 * Libellé du sujet (taxon) — `{ primaire: nom_valide, secondaire: rang }`. Fourni par le
 * contexte fiche (identité SSR-hint déjà disponible au montage) ; le host pur ne le résout pas.
 */
export interface FicheChartSubject {
  primaire: string
  secondaire?: string
}

/**
 * Identité d'export PNG d'une fiche (story 19-4, AC11) — « carte d'identité » auto-suffisante
 * du screenshot orphelin. THREADÉE page → contenu → binding (miroir EXACT de `features` 19-2 /
 * `subject` 19-2) : prop React PURE, JAMAIS lue dans `useAppStore`, JAMAIS écrite dans le store
 * fiche (isolation du store factory préservée, Epic 15). Construite au binding de RANG où l'identité
 * SSR-hint + le KPI + `adminConfig.seo.title` sont DÉJÀ en scope — AUCUNE nouvelle requête.
 *
 *  - `nomVernaculaire` masqué si absent ; `nomScientifique` toujours présent ;
 *  - `nbObs` = `stats.kpi.nb_obs` (total fiche, pas le compte filtré — l'image montre déjà le
 *    graphique filtré, l'identité montre le sujet) ;
 *  - `periodeDebut`/`periodeFin` = min/max des années de `stats.annuel` (données existantes) ;
 *  - `ficheUrl` = URL canonique publique (`${NEXT_PUBLIC_BASE_URL}/espece/{cd_ref}` ou
 *    `/taxon/{rang}/{cd_ref}`), sans `?from=`/filtres (instantané autonome, pas un deep-link) ;
 *  - `orgName` = marque tenant DÉRIVÉE (`adminConfig.seo.title`, fallback `GENERIC_PRODUCT_NAME`) —
 *    JAMAIS une marque de tenant en dur (règle multi-tenant) ;
 *  - `rang` = rang de la fiche taxon supra ; absent sur une fiche espèce. Le host d'export en tire
 *    la ligne de sujet (story `backlog-export-png-2`, D2) : « Classe : Mammifères » ou « Espèce : … ».
 */
export interface FicheExportIdentity {
  nomVernaculaire?: string
  nomScientifique: string
  rang?: TaxonRangSupra
  nbObs: number
  periodeDebut: number
  periodeFin: number
  ficheUrl: string
  orgName: string
}

/**
 * Construit l'identité d'export PNG (story 19-4, AC11-14) — PURE et STORE-AGNOSTIQUE : appelée au
 * binding de rang (espèce/taxon) avec des primitives DÉJÀ en scope (identité SSR-hint + KPI +
 * `adminConfig.seo.title`), AUCUNE nouvelle requête. Factorisée (non dupliquée entre les deux
 * bindings). Période = min/max des `annees` (de `stats.annuel`, AC13), fallback `currentYear`.
 * `ficheUrl` = `${NEXT_PUBLIC_BASE_URL || GENERIC_PRODUCT_URL}` + `path` canonique (déjà construit
 * par `especeFicheHref`/`taxonFicheHref`, sans `?from=`). `orgName` DÉRIVÉ — fallback
 * `GENERIC_PRODUCT_NAME`, JAMAIS une marque de tenant en dur.
 */
export function buildFicheExportIdentity(params: {
  nomScientifique: string
  nomVernaculaire?: string | null
  /** Rang de la fiche taxon supra ; absent ⇒ fiche espèce. */
  rang?: TaxonRangSupra
  nbObs: number
  /** Années d'observation (ex. `stats.annuel.map((p) => p.an_obs)`) — min/max = période. */
  annees: number[]
  /** Chemin canonique RELATIF de la fiche (`especeFicheHref`/`taxonFicheHref`, sans `?from=`). */
  path: string
  orgName?: string | null
  currentYear: number
}): FicheExportIdentity {
  const { nomScientifique, nomVernaculaire, rang, nbObs, annees, path, orgName, currentYear } = params
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || GENERIC_PRODUCT_URL
  return {
    nomVernaculaire: nomVernaculaire ?? undefined,
    nomScientifique,
    ...(rang ? { rang } : {}),
    nbObs,
    periodeDebut: annees.length ? Math.min(...annees) : currentYear,
    periodeFin: annees.length ? Math.max(...annees) : currentYear,
    ficheUrl: `${baseUrl}${path}`,
    orgName: orgName ?? GENERIC_PRODUCT_NAME,
  }
}

/**
 * Construit le `ChartHost` fiche. `capabilities` = `deriveCapabilities(...)` ∩
 * `flagFiche(features, …)` (l'intersection « dérivée ∩ flag actif » est appliquée ICI, le
 * host étant le seul à connaître les flags — `deriveCapabilities` reste pur).
 *
 * Stubs INTENTIONNELS `null` (le port reste honnête — `null` ⇒ capacité absente, JSDoc 19-0) :
 *  - `buildEmbedUrl`  → routes embed = story 19-5.
 * `buildTableData` est SERVI depuis 19-3 : il retourne la `tableData` DÉJÀ projetée au call-site
 * (`buildFicheTableData(presentationKind, el.props)` dans `ctx.chartActions`) — host « bête »,
 * parité TERRITOIRE (`territoireChartHost.tableData`). `null` ⇒ pas d'option Table (à la carte
 * honnête, ADR-19-09 — famille non projetable OU rows vides/dégénérées).
 * `resolveInfoText` est SERVI depuis 19-2 : il retourne `infoText ?? null` (texte résolu en
 * amont par le resolver world-aware `resolveStatInfo(key, 'fiche', overrides)` (19-15/19-16),
 * PAS calculé ici — charts promus territoire « s'allument » sans DB ni seed via
 * `STATS_REGISTRY[key].info`). `null` ⇒ pas d'option Info (à la carte honnête, AC3).
 * `onError` laissé `undefined` : la fiche n'a AUCUN canal de toast (dégradation
 * `if (host.onError) … else console.error(msg)` appliquée dans `ChartExportButton`). Dette UX
 * `→ dette acceptée` déjà inscrite dans `deferred-work.md` (Epic 19 cadrage, 2026-06-29).
 *
 * ⚠️ Signature POSITIONNELLE (héritée de 19-2 : `infoText` en 5ᵉ) — 19-3 ajoute `tableData` en
 * 6ᵉ position (additif, call-site UNIQUE `ctx.chartActions`). Aucune collision.
 */
export function ficheChartHost(
  store: FicheStore,
  target: ChartActionTarget,
  features: FicheFlagFeatures,
  subject: FicheChartSubject,
  infoText?: string | null,
  tableData?: ChartTableData | null,
): ChartHost {
  const derived = deriveCapabilities({
    kind: target.kind as DeriveCapabilitiesKind,
    presentationKind: target.presentationKind,
  })
  // ∩ flag actif (§5.6 in fine) — seules les capacités dérivées dont le flag fiche est ON.
  const capabilities = derived.filter((c) => flagFiche(features, c))

  return {
    // Fil 1 — lu AU CLIC (vanilla). `FicheFilterState` est structurellement compatible avec
    // `FilterSnapshot = Record<string, unknown>` (port opaque) ; la forme grain-ligne fiche
    // diverge de la forme territoire — assumé (cast au franchissement du port).
    getFilterSnapshot: (): FilterSnapshot =>
      store.getState().filters as unknown as FilterSnapshot,
    getSubjectLabel: () => ({ primaire: subject.primaire, secondaire: subject.secondaire }),
    buildTableData: () => tableData ?? null, // servi 19-3 (table projetée en amont)
    buildEmbedUrl: () => null, // → story 19-5
    resolveInfoText: () => infoText ?? null, // servi 19-2 (texte résolu en amont)
    // onError volontairement absent (undefined) — pas de canal de toast côté fiche.
    capabilities,
  }
}

/**
 * Projection PURE `key → ChartActionTarget` côté fiche (story 19-2, AC20). Symétrique de la
 * dérivation territoire (`StatDefinition → ChartActionTarget`) mais pour le catalogue fiche.
 *
 *  - `label` = `ficheVisuLabel(key)` (natifs `fiche.*` PUIS promues territoire) ;
 *  - `kind` résolu par le MÊME fallback natif→territoire que l'icône de la carte
 *    ([FichePromotedChartCard.tsx:131]) : `STATS_REGISTRY[key].kind` (clé promue territoire)
 *    SINON `FICHE_VISU_REGISTRY[key].kind` (clé fiche-native) — défaut `'chart'` ;
 *  - `presentationKind` RÉSOLU (story 19-3) via {@link resolveFichePresentationKind} (plus `undefined`) ;
 *  - AUCUN `capabilitiesOverride` (la dérivation suffit — un override = signal de fuite, AC NÉGATIVE 19-1).
 *
 * NB : `FicheVisuEntry.kind` peut valoir `'editorial'` (hors `ChartActionKind`), mais le binding
 * ne PROJETTE jamais de clé éditoriale (montée hors `FichePromotedChartCard` — DEFERRED AC28) :
 * en pratique les clés passées ici sont toutes `chart`/`kpi`/`map`/`table`. Le cast est donc sûr.
 */
export function ficheChartTarget(key: string): ChartActionTarget {
  const promotedKind = STATS_REGISTRY.find((s) => s.key === key)?.kind
  const nativeKind = FICHE_VISU_REGISTRY.find((e) => e.key === key)?.kind
  const kind = (promotedKind ?? nativeKind ?? 'chart') as ChartActionKind
  return {
    statKey: key,
    label: ficheVisuLabel(key),
    kind,
    presentationKind: resolveFichePresentationKind(key), // story 19-3 (table-projectable)
  }
}

/**
 * Clés FICHE-NATIVES (hors `STATS_REGISTRY`, donc sans `component`) → `presentationKind` explicite
 * (AC8). Aujourd'hui une seule : `fiche.accumulationObs` (courbe d'accumulation native — famille
 * `line`). Les autres natives (`fiche.kpi`/`fiche.map`/`fiche.statutsDetail`/`fiche.especes`) n'ont PAS
 * de famille de présentation projetable ⇒ absentes ⇒ `undefined` ⇒ pas de table (honnête).
 */
const FICHE_NATIVE_PRESENTATION_KIND: Record<string, string> = {
  'fiche.accumulationObs': 'line',
}

/**
 * Résout le `presentationKind` (famille projetable en table, story 19-3, AC8) d'une clé fiche :
 *  - clé PROMUE territoire → `STATS_REGISTRY[key].component` mappé par `COMPONENT_TO_PRESENTATION_KIND`
 *    (donnée de registre, PAS le store — garde #1 préservée) ;
 *  - clé FICHE-NATIVE (sans `component`) → entrée explicite `FICHE_NATIVE_PRESENTATION_KIND`.
 * Une clé sans correspondance ⇒ `undefined` ⇒ `chart` ne dérive pas `table` (pas d'option morte).
 * Les valeurs retournées appartiennent TOUJOURS à `FICHE_TABLE_PRESENTATION_KINDS` (source unique,
 * verrouillé par le test de cohérence AC16).
 */
export function resolveFichePresentationKind(key: string): string | undefined {
  const component = STATS_REGISTRY.find((s) => s.key === key)?.component
  if (component) return COMPONENT_TO_PRESENTATION_KIND[component]
  return FICHE_NATIVE_PRESENTATION_KIND[key]
}

/**
 * `ContexteTable` d'une clé fiche, lu dans son descripteur `table` (story `backlog-vue-tableau-1`,
 * D1-4) : `FICHE_PLACEMENT[key].table` (clé promue) PUIS `FICHE_VISU_REGISTRY[key].table` (native).
 * Seul un descripteur `projetee` donne un contexte (mesure, annexes, dimensions) ; tout autre mode
 * ⇒ `undefined` (le projecteur applique alors son contexte par défaut). Les ancêtres et le niveau
 * affiché viendront de la story `backlog-vue-tableau-8`. Pur : donnée de registre, jamais le store.
 */
export function ficheContexteTable(key: string): ContexteTable | undefined {
  const d = FICHE_PLACEMENT[key]?.table ?? FICHE_VISU_REGISTRY.find((e) => e.key === key)?.table
  if (d?.mode !== 'projetee') return undefined
  return {
    mesure: d.mesure,
    ...(d.mesuresAnnexes ? { mesuresAnnexes: d.mesuresAnnexes } : {}),
    ...(d.dimension ? { dimension: d.dimension } : {}),
    ...(d.dimensionCible ? { dimensionCible: d.dimensionCible } : {}),
  }
}
