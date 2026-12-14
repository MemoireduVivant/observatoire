// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { estTypeGrille, libelleType, type TypeTerritoireResolu } from '@/lib/typesTerritoire'
import { useState, useMemo, useLayoutEffect, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES. Sans elle, le décor réglé par le
// prospect meurt au premier `router.push` (un clic « retour », un passage en comparaison).
import { usePreviewHref } from '@/components/PreviewProvider'
import type { CarteTerritoireMode } from '@/lib/carteTerritoireDefaut'
import { AlertTriangle, Share2, X, Copy, Check } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useAppStore } from '@/store/useAppStore'
import { useTerritoireData } from '@/hooks/useTerritoireData'
import { useMondeStable } from '@/hooks/useMondeStable'
import type { LayoutMondePublic } from '@/lib/layoutConfig'
import { bandeauLateralActif, deriverDispositif } from '@/lib/layoutMonde'
import { clesAffichees, entreesDuSommaire, segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import { phraseMethodePatrimoniale, phraseColonnesLr } from '@/lib/patrimonialeTexte'
import type { ColonneLr } from '@/lib/colonnesLr'
import { extractListePatrimoniale } from '@/lib/statDataExtractors'
import { resolveStatInfo } from '@/lib/statInfoResolver'
import { usePresentationMode } from '@/hooks/usePresentationMode'
import PresentationOverlay from '@/components/PresentationOverlay'
// Noyau PUR (`betaFlags`), jamais `betaFeatures` : ce fichier est un Client Component et le
// résolveur importe `pool`. Même discipline que `ShareContext`.
import { DEFAULT_BETA_FEATURES } from '@/lib/betaFlags'
import { getShareConfig } from '@/lib/shareConfig'
import type { AdminConfig } from '@/lib/adminConfig'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import FilterBar from '@/components/FilterBar'
import StatsToggle, { libelleCaseTerritoire } from '@/components/StatsToggle'
import NoDataAnimation from '@/components/NoDataAnimation'
import { isValueInFilter, buildFiltersDescription } from '@/utils/filterHelpers'
import { computePeriodeFromSpecies } from '@/utils/exportUtils'
import { periodeExportTerritoire } from '@/lib/chart-actions/periodeExport'
import { convertMonthNamesToNumbers, matchesSpeciesFilters, filterObservations, sommeNbObs } from '@/utils/filterUtils'
import { compteEspecesFeed } from '@/lib/especeComptable'
import { decodeMetaFromBase64url, decodeCiteFromBase64url, generateEmbedUrl, generateTerritoireShareLink } from '@/utils/urlUtils'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'
import SectionTOC from '@/components/navigation/SectionTOC'
import MenuPage, { CompteursMenu } from '@/components/navigation/MenuPage'
import MiseEnPageLaterale from '@/components/navigation/MiseEnPageLaterale'
import SommaireDuBandeau from '@/components/navigation/SommaireDuBandeau'
import FilterSheetFooter, { libelleObservations } from '@/components/filters/FilterSheetFooter'
import type { EtatFiltresActifs } from '@/components/filters/ResumeFiltresMenu'
import { useClesAfficheesTerritoire, useModePageTerritoire } from '@/hooks/useGroupesAffichesTerritoire'
import { rangsDuDegrade } from '@/lib/charts/degradeDesStatistiques'
import { RangsDegradeProvider } from '@/contexts/RangsDegradeContext'
import { useAccordeonSections } from '@/hooks/useAccordeonSections'
import { createTerritoireChartActionsHost } from '@/lib/chart-actions/createTerritoireChartActionsHost'
import { useOrgName } from '@/utils/orgName'
import { formatFiltersForExport, jetonsFiltresTerritoire } from '@/utils/filterHelpers'
import { exportChartToCSV } from '@/utils/chartDataExport'
import { formatNumberFull } from '@/utils/formatters'
import ShareWelcomePopup from '@/components/export/ShareWelcomePopup'
import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'
import { CLASSE_ACTION_TETE, FicheTete, FicheTeteRetour } from '@/components/fiche-taxon/FicheShell'
// Import STATIQUE : le wrapper n'accède pas à `window` (son enfant `KpiCards` reste `dynamic`),
// et toute cette page est déjà montée en `dynamic({ ssr: false })` par son loader.
import TerritoireKpiBandeau from '@/components/TerritoireKpiBandeau'
import ProvenanceLigne from '@/components/ProvenanceLigne'
import { EncartDiffusionTerritoire } from '@/components/EncartDiffusionTerritoire'
import { useMentionDiffusionExport } from '@/hooks/useDiffusionTerritoire'
import { useProvenance } from '@/components/ProvenanceProvider'
import { libelleEspeces } from '@/lib/provenance'
import { phraseZoneSansObservation } from '@/lib/zonesAffichees'
import { CarteListeEspecesTerritoire, CarteListePatrimonialeTerritoire } from '@/components/territoire/CartesTablesTerritoire'

const ZoneDashboards = dynamic(() => import('@/components/ZoneDashboards'), { ssr: false })
const ShareExportModal = dynamic(() => import('@/components/export/ShareExportModal'), { ssr: false })
const PinModal = dynamic(() => import('@/components/export/PinModal'), { ssr: false })

function formatDateDDMMYYYY(ts: number): string {
  const d = new Date(ts)
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}-${mm}-${yyyy}`
}

function getTitleSizeClass(name: string): string {
  const len = name.length
  if (len <= 20) return 'text-2xl'
  if (len <= 35) return 'text-xl'
  if (len <= 50) return 'text-lg'
  if (len <= 70) return 'text-base'
  return 'text-sm'
}

/** Aucune colonne de Liste rouge : référence stable (dépendance de `useMemo`). */
const AUCUNE_COLONNE_LR: readonly ColonneLr[] = []

interface Props {
  type: string
  code: string
  statsConfig: AdminConfig['stats_config']
  /** Story backlog-territoires-5 (D5-11) : la liste résolue serveur (`getTypesTerritoire`). */
  typesTerritoire: TypeTerritoireResolu[]
  featuresConfig: AdminConfig['features']
  filtersConfig: AdminConfig['filters_config']
  basemapsConfig: AdminConfig['basemaps']
  themeConfig?: AdminConfig['theme']
  shareConfig?: AdminConfig['share_config']
  shareMenuConfig?: AdminConfig['share_menu']
  mapConstraintsConfig?: AdminConfig['map_constraints']
  /**
   * Story A3 (AC11) — mention de source des CONTOURS, **déjà résolue** côté serveur par
   * `attributionGeo(seo)` (patron `kpiEpingle` : une valeur résolue, jamais brute).
   *
   * ⚠️ Défaut `undefined` = aucune mention, et c'est l'état de la quasi-totalité des
   * instances. Un câblage coupé en amont laisse donc la carte exactement comme avant la
   * story — muet, comme tous les maillons de cette série, et c'est pour cela que le
   * gardien est statique (`attributionGeoCablage.test.ts`).
   */
  attributionGeo?: string
  // Story 14-4 — flags beta déjà RÉSOLUS par le Server Component (cascade env>DB>défaut).
  betaFeatures?: AdminConfig['beta_features']
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Story `backlog-kpi-placement-3-admin-et-territoire` — PRÉDICAT résolu de
   * `kpi_placement.territoire` (`territoireKpiEpingle`), calculé côté serveur par `page.tsx`.
   *
   * ⛔ **UN SEUL booléen pour TROIS décisions** : remonter le bandeau au-dessus de `<FilterBar>`,
   * le retirer de `ZoneDashboards`, et neutraliser le doublon `show_header_kpis`. Écrire ces
   * conditions séparément ne donnerait pas « presque le même rendu » : la moindre divergence
   * produit soit TROIS blocs de chiffres sur la page, soit AUCUN.
   *
   * ⚠️ Défaut `false` = statu quo strict. Un câblage coupé en amont laisse donc la page
   * exactement comme avant la story — muet, comme tous les maillons de cette série.
   */
  kpiEpingle?: boolean
  /**
   * Story `backlog-sommaire-9` (AC1) : le monde `territoire` de `layout_config`, RÉSOLU par la page
   * serveur (projection publique). ⛔ Requise et sans défaut : sans elle, l'ordre initial ne suivrait
   * plus ce que l'admin a rangé, sans rien casser de visible. Jamais recomposée ici : elle passe par
   * `useMondeStable`, puis telle quelle à `initFromAdminConfig`. Gardien : `layoutCablage.test.ts`.
   */
  layoutTerritoire: LayoutMondePublic<'territoire'>
  /**
   * Story B12b (D9) — mode de carte demandé par `?map=`, **résolu côté serveur**.
   *
   * ⛔ Ce maillon est le troisième d'une chaîne de quatre (page → ce composant → `ZoneDashboards`
   * → `ObsMap`), et **chacun se coupe sans un bruit** : la carte retomberait simplement sur le
   * défaut du produit, ce qui est le comportement normal de 100 % des visites sans paramètre.
   * Le verrou est donc une garde statique de câblage (`carteTerritoireCablage.test.ts`), jamais un
   * test de rendu.
   */
  urlMap?: CarteTerritoireMode
  /**
   * Story `backlog-lr-territoire-verdict-partage` (AC5) — `statuts_config` RÉSOLUE et région de
   * référence normalisée, par la page serveur, pour `useTerritoireData` : la Liste rouge de chaque
   * espèce se choisit avec elles. ⚠️ Requises, sans défaut : un maillon coupé ne casserait rien
   * de visible, la page divergerait seulement de ses fiches. Gardien :
   * `lrVerdictTerritoireCablage.test.ts`.
   */
  statutsConfig: ResolvedStatutsConfig
  regionRef: readonly string[]
  /**
   * Story `backlog-liste-patrimoniale-colonnes-lr` : colonnes de Listes rouges du tableau
   * patrimonial, résolues par la page serveur (en-têtes compris). Le tableau, son export CSV et la
   * phrase de méthode lisent CETTE liste, jamais une seconde résolution. Absente : aucune colonne.
   * ⚠️ Optionnelle pour les montages de test ; la page la passe toujours, et c'est
   * `colonnesLrCablage.test.ts` qui le garde, pas le compilateur.
   */
  colonnesLr?: readonly ColonneLr[]
  /**
   * Story `backlog-zones-vides-2-communes` (AC8) : le libellé de la zone quand elle est sans
   * observation ET dans le périmètre que l'accueil montre (`lireZoneSansObservation`, page
   * serveur) ; `null` sinon. Posé, la page le dit au lieu de « Zone non trouvée ».
   */
  zoneSansObservation?: string | null
}

export default function TerritoirePageClient({ type, code, statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, attributionGeo, betaFeatures, statInfoOverrides, kpiEpingle = false, layoutTerritoire, urlMap, statutsConfig, regionRef, colonnesLr = AUCUNE_COLONNE_LR, zoneSansObservation = null }: Props) {
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  const { resetMapView, setActiveTerritoireType, visibleStats, communeData, speciesData, filters, statsOrder, adminEnabledStats, initFromAdminConfig, setAttributionGeo, resetAdminFiltersConfig, adminShareConfig, adminShareMenu, adminFeaturesConfig, setIsViewLocked, toggleStatVisibility, adminStatsLabels, clearFilters, masquerStats } = useAppStore()
  const { loading, error, nomZone } = useTerritoireData(type, code, statutsConfig, regionRef, true, estTypeGrille(type, typesTerritoire))
  const { isPresenting, currentIndex, totalCharts, enterPresentation, exitPresentation, goNext, goPrev } = usePresentationMode()
  // Story `backlog-sommaire-9` (AC1 ter). Le monde gardé par valeur : un rechargement RSC refait sa
  // référence, et l'effet d'init rejouerait son nettoyage puis réinitialiserait le store, ordre de
  // clic compris. Seul le layout est stabilisé ici, pas les autres props admin.
  const layoutStable = useMondeStable(layoutTerritoire)
  // Story `backlog-sommaire-11a` : le dispositif de sections (prédicat, table clé vers section,
  // sections résolues), dérivé UNE fois par monde, sur la valeur stable.
  const dispositif = useMemo(() => deriverDispositif(layoutStable), [layoutStable])

  /**
   * CATALOGUE des sections pour le sommaire (story 28-3.2, D4) — ce que la page PEUT rendre.
   *
   * ⛔ **Jamais la visibilité courante** : le sommaire changerait de longueur à chaque clic, et
   * l'entrée grisée — le seul indice qu’une section EXISTE et qu’elle est vide —
   * disparaîtrait exactement
   * quand elle sert.
   *
   * Le filtre est le MÊME prédicat que `StatsToggle.tsx:41` et `statsSlice.ts:91-94` :
   * `adminEnabledStats === null` vaut « aucune restriction », jamais « aucune stat ».
   */
  const catalogueSections = useMemo(
    () =>
      STATS_REGISTRY
        .filter((s) => adminEnabledStats === null || adminEnabledStats.includes(s.key))
        .map((s) => s.key),
    [adminEnabledStats],
  )
  /**
   * **LA SORTIE UNIQUE** de la page (story `backlog-sommaire-12`, AC2) : les segments du layout que
   * ce catalogue peut peupler, calculés UNE fois, lus par le sommaire ET par le chipset. Le territoire
   * n'a ni disponibilité ni rang.
   */
  const segmentsSurface = useMemo(
    () => segmentsDeLaSurface<string>(dispositif.blocs, new Set(catalogueSections)),
    [dispositif.blocs, catalogueSections],
  )

  /**
   * ⛔ **LE prédicat de rendu du bandeau épinglé — et le SEUL** (story 3, décision 4, durci en
   * revue adverse 2026-09-03).
   *
   * `kpiEpingle` seul ne suffit PAS à neutraliser le doublon d'en-tête : il dit « l'admin a
   * demandé l'épinglage », pas « le bandeau est effectivement rendu ». Or `visibleStats.kpiCards`
   * reste maître dans les deux modes (AC13), et le visiteur peut le mettre à `false` par TROIS
   * portes — le chipset « Statistiques », un défaut admin `visible_by_default: false`, ou un lien
   * partagé `?stats=…` sans `kpiCards` (irrattrapable sous `?lock=1`, où `StatsToggle` ne rend
   * rien). Gater le doublon sur `kpiEpingle` seul donnait alors **ZÉRO bloc de chiffres** sur la
   * page : le bandeau n'est pas rendu, et les 2 chiffres d'en-tête — que le visiteur n'a jamais
   * eu le pouvoir de masquer — disparaissent avec lui. C'est le cas « aucun » que la décision 4
   * nomme comme une panne au même titre que « trois bandeaux ».
   *
   * La neutralisation est donc conditionnée à un **remplacement effectif** : le doublon ne
   * s'efface QUE devant un bandeau réellement rendu. Les quatre états sont clos —
   * `entete`+visible ⇒ 1 bandeau remonté ; `entete`+masqué ⇒ l'en-tête, exactement comme en
   * `'flux'` ; `flux`+visible ⇒ bandeau dans le flux ; `flux`+masqué ⇒ l'en-tête seul.
   *
   * ⚠️ **Un seul nom, lu aux deux sites** : la remontée et la neutralisation lisent CETTE
   * constante, jamais deux expressions recopiées. `ZoneDashboards` continue de recevoir
   * `kpiEpingle` brut — il porte son propre `visibleStats.kpiCards`, et les deux sites restent
   * mutuellement exclusifs par construction.
   */
  const kpiBandeauEpingle = kpiEpingle && visibleStats.kpiCards

  /**
   * Story A5a (D-5a-6, note S3/S4) — **UNE ligne de provenance par page territoire, jamais deux,
   * jamais zéro.** Elle vit dans `TerritoireKpiBandeau`, dont les DEUX sites de rendu (remonté
   * sous `kpiBandeauEpingle`, dans le flux sous `!kpiEpingle && visibleStats.kpiCards`) sont gatés
   * par `visibleStats.kpiCards` : le bandeau est rendu, quel que soit le mode, SI ET SEULEMENT SI
   * `visibleStats.kpiCards`. Quand il ne l'est pas, c'est l'en-tête qui la porte.
   * ⛔ Ne pas écrire `!kpiBandeauEpingle` ici : en `'flux'` + visible, le bandeau est rendu dans
   * le flux ET `kpiBandeauEpingle` vaut `false` ⇒ deux lignes. Les quatre états sont verrouillés
   * par `provenanceTerritoire.test.tsx`.
   */
  const provenanceSousEntete = !visibleStats.kpiCards
  // La mention des PNG des listes (story backlog-sensibilite-11, AC12) : zone diluée et signal `encart`.
  const mentionDiffusion = useMentionDiffusionExport(code)
  const libEspeces = libelleEspeces('Espèces', useProvenance())

  // Carte "Liste des espèces" — export + info
  const speciesCardRef = useRef<HTMLDivElement>(null)
  const [showSpeciesInfo, setShowSpeciesInfo] = useState(false)
  const listeEspecesStat = STATS_REGISTRY.find(s => s.key === 'listeEspeces')!

  // Carte "Liste patrimoniale" — export + info
  const patrimonialCardRef = useRef<HTMLDivElement>(null)
  const [showPatrimonialInfo, setShowPatrimonialInfo] = useState(false)
  // Story `backlog-patrimoniale-definition-instance` (AC7) : le cadre d'information de la liste
  // ouvre sur une phrase GÉNÉRÉE depuis la définition de l'instance (aucune catégorie en dur),
  // puis le texte de l'admin s'il en a saisi un, sinon celui du registre.
  const infoPatrimoniale = useMemo(
    () => resolveStatInfo('listePatrimoniale', 'territoire', statInfoOverrides),
    [statInfoOverrides]
  )
  const phrasePatrimoniale = phraseMethodePatrimoniale(statutsConfig.patrimoniale)
  // Story `backlog-liste-patrimoniale-colonnes-lr` (AC8) : avec des colonnes de Listes rouges, une
  // phrase dit ce qu'elles montrent et qu'elles n'arbitrent rien. Sans colonne, `null`.
  const phraseColonnes = phraseColonnesLr(colonnesLr)
  // Le calque tactile (StatInfoBox) montre la même méthode que le cadre ci-dessus : phrases générées, puis texte de l'admin.
  const infoPatrimonialeCalque = infoPatrimoniale
    ? {
        ...infoPatrimoniale,
        insight: infoPatrimoniale.insight ?? '',
        method: [phrasePatrimoniale, phraseColonnes, infoPatrimoniale.method].filter(Boolean).join(' '),
      }
    : undefined
  const listePatrimonialeStat = STATS_REGISTRY.find(s => s.key === 'listePatrimoniale')!
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [shareModalInitialTab, setShareModalInitialTab] = useState<'pdf' | 'fiche_synthese' | 'donnees' | undefined>(undefined)
  const [welcomePopupMeta, setWelcomePopupMeta] = useState<object | null>(null)
  const [welcomePopupCite, setWelcomePopupCite] = useState<string | undefined>(undefined)
  const [isLocked, setIsLocked] = useState(false)
  // Story backlog-bandeau-3 : le nombre de filtres actifs, publié par la barre de filtres de la page
  // (le même que son bouton « Filtres »), lu par le menu de la page sous 1024 px.
  const [etatFiltres, setEtatFiltres] = useState<EtatFiltresActifs>({ nb: 0, effacable: false })
  /**
   * Story `backlog-sommaire-13a` (AC2, AC6, AC11) : en mode page, plus d'encart « Statistiques » ;
   * chaque groupe porte ses pilules, une par clé du catalogue (rien sous `?lock=1`). Le booléen est
   * celui du noyau (`modePageDe`), jamais une relecture de `presentation.titres`.
   */
  const modePage = useModePageTerritoire()
  /**
   * Story `backlog-sommaire-13a` (AC13) : en mode page, le titre des deux tables passe de `h4` à `h3`
   * (sous le `h2` des sections, au niveau des titres de carte) ; hors mode page, le plan est inchangé.
   */
  const TitreTable = modePage ? 'h3' : 'h4'
  /**
   * Story `backlog-sommaire-13b` (AC9, Q13-2) : en mode page, le bandeau épinglé en `'entete'` vit
   * hors des groupes et n'a de pilule nulle part, comme sur la fiche (seul l'admin le masque). Le
   * catalogue du flux le retire donc : ni pilule, ni membre d'une section. Hors mode page, le chipset
   * garde sa case (statu quo).
   */
  const catalogueFlux = useMemo<ReadonlySet<string>>(
    () => new Set(modePage && kpiEpingle ? catalogueSections.filter((k) => k !== 'kpiCards') : catalogueSections),
    [modePage, kpiEpingle, catalogueSections],
  )
  const pilotablesPage = useMemo<ReadonlySet<string>>(
    () => (isLocked ? new Set<string>() : catalogueFlux),
    [isLocked, catalogueFlux],
  )
  /**
   * Les entrées du sommaire (story `backlog-sommaire-12`, AC5, AC7, AC8) : par section de la sortie
   * unique, ce que la page montre (pastille et état des pilules, même source) et les pilules. Les
   * pilules sont le catalogue, et rien sous `?lock=1` (même règle que `StatsToggle`). Leur nom est le
   * libellé de la case du chipset, surcharge admin comprise.
   */
  const entreesSommaire = useMemo(
    () =>
      entreesDuSommaire(segmentsSurface, {
        allumees: clesAffichees({ statsOrder, grilleRendue: true }),
        pilotables: pilotablesPage,
        libelle: (cle) => libelleCaseTerritoire(cle, adminStatsLabels),
      }),
    [segmentsSurface, statsOrder, pilotablesPage, adminStatsLabels],
  )
  /**
   * Story `backlog-sommaire-17` (D17-2) : le rang du dégradé de chaque statistique affichée, UNE fois,
   * sur la liste des cases cochées du chipset (`StatsToggle` lit la même, l'ordre affiché). Lu par
   * les pilules du sommaire, du menu, du bandeau latéral et de la page, comme la case par
   * `rangsDuDegrade` : une même statistique, une même couleur.
   */
  const ordreAffiche = useClesAfficheesTerritoire()
  const rangsDegrade = useMemo(() => rangsDuDegrade(ordreAffiche), [ordreAffiche])
  /**
   * Story `backlog-bandeau-4` : l'accordéon des sections (disposition `lateral`), décidé UNE fois ici
   * et lu par la grille, le sommaire et le menu. Inerte en `classique`. Jamais en mode présentation :
   * il parcourt toutes les cartes de la page.
   */
  const accordeon = useAccordeonSections({
    presentation: layoutStable.presentation,
    entrees: entreesSommaire,
    sectionDe: dispositif.sectionDe,
    presentationMode: isPresenting,
    pret: !loading,
    cle: `${type}/${code}`,
  })
  // Règle 3 : la pilule d'une statistique rangée dans une section fermée ouvre la section.
  const basculerDepuisSommaire = accordeon.envelopperBascule(
    (cle) => toggleStatVisibility(cle as StatsKeys),
    (cle) => visibleStats[cle as StatsKeys] === true,
  )
  /**
   * Story `backlog-bandeau-5` (D5-1) : la page est-elle rendue dans le bandeau latéral ? LA seule
   * lecture de la disposition ici. Jamais en mode présentation (la coquille d'aujourd'hui).
   */
  const lateral = bandeauLateralActif(layoutStable.presentation, { presentationMode: isPresenting })
  const [expiryTimestamp, setExpiryTimestamp] = useState<number | null>(null)
  const [pinRequired, setPinRequired] = useState<string | null>(null)
  const [showPresentBanner, setShowPresentBanner] = useState(false)
  const [contactEmail, setContactEmail] = useState<string | null>(null)
  const [senderEmail, setSenderEmail] = useState<string | null>(null)

  useLayoutEffect(() => {
    initFromAdminConfig(statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareMenuConfig, mapConstraintsConfig, betaFeatures, shareConfig, layoutStable)
    // Story A3 (AC11) — setter DÉDIÉ, hors de la signature positionnelle ci-dessus.
    setAttributionGeo(attributionGeo)
    return () => { resetAdminFiltersConfig(); setIsViewLocked(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, attributionGeo, betaFeatures, layoutStable, initFromAdminConfig, setAttributionGeo, resetAdminFiltersConfig])

  // Sync activeTerritoireType avec le type de l'URL — nécessaire car
  // initFromAdminConfig le réinitialise au premier type activé (souvent 'com')
  useLayoutEffect(() => {
    setActiveTerritoireType(type)
  }, [type, setActiveTerritoireType])

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)

    // ?lock=1
    const locked = urlParams.get('lock') === '1'
    setIsLocked(locked)
    setIsViewLocked(locked)

    // ?expires=<timestamp ms>
    const expiresParam = urlParams.get('expires')
    if (expiresParam) {
      const ts = parseInt(expiresParam, 10)
      if (!isNaN(ts) && ts > 0 && ts < Number.MAX_SAFE_INTEGER) {
        setExpiryTimestamp(ts)
      }
    }

    // ?pin=<hash>
    const pinParam = urlParams.get('pin')
    if (pinParam) {
      setPinRequired(pinParam)
    }

    // ?view=present — gaté par la beta `presentation` (D6/AC9), côté CONSOMMATION du lien.
    //
    // `gateOptions` ne ferme que la PRODUCTION du lien (le toggle de l'Étage 2). Sans la garde
    // ci-dessous, un `?view=present` reçu d'ailleurs (autre instance, dev avec `BETA_PRESENTATION=1`,
    // URL tapée) sert la capacité en test sur une instance qui ne l'a JAMAIS activée — soit
    // précisément le sinistre que la story existe pour empêcher (« ne s'affiche jamais par accident
    // sur un site public »). Un lien non honoré est le comportement correct ici : la feature est OFF.
    //
    // `getState()` et non la valeur de render : `initFromAdminConfig` vit dans un `useLayoutEffect`,
    // qui a donc déjà couru quand ce `useEffect` s'exécute. Lire le store ici évite d'ajouter
    // `adminBetaFeatures` aux deps — ce qui rejouerait tout l'effet au 2ᵉ render et rouvrirait la
    // modale `?action=` que l'utilisateur vient peut-être de fermer.
    if (urlParams.get('view') === 'present') {
      const beta = useAppStore.getState().adminBetaFeatures ?? DEFAULT_BETA_FEATURES
      if (beta.presentation) {
        setShowPresentBanner(true)
      }
    }

    // ?action=pdf|synthese|donnees
    const actionParam = urlParams.get('action')
    if (actionParam === 'pdf' || actionParam === 'synthese' || actionParam === 'donnees') {
      const tabMap: Record<string, 'pdf' | 'fiche_synthese' | 'donnees'> = {
        pdf: 'pdf',
        synthese: 'fiche_synthese',
        donnees: 'donnees',
      }
      setShareModalInitialTab(tabMap[actionParam])
      setShareModalOpen(true)
    }

    // ?from= — email expéditeur pour confirmation de réception
    const fromParam = urlParams.get('from')
    if (fromParam) {
      const decodedFrom = decodeCiteFromBase64url(fromParam)
      // Longueur max RFC 5321 + regex email basique — pas de window.location assignment sur email non validé
      if (decodedFrom && decodedFrom.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decodedFrom)) {
        setSenderEmail(decodedFrom)
      }
    }

    // ?cite= — citation académique (indépendant de ?meta=)
    const citeParam = urlParams.get('cite')
    if (citeParam) {
      const decodedCite = decodeCiteFromBase64url(citeParam)
      if (decodedCite) {
        setWelcomePopupCite(decodedCite)
      }
    }

    // ?meta= — popup d'accueil
    const metaParam = urlParams.get('meta')
    if (metaParam) {
      const decoded = decodeMetaFromBase64url(metaParam)
      const isTiptapDoc = decoded !== null && typeof decoded === 'object' && !Array.isArray(decoded)
        && 'type' in decoded && (decoded as Record<string, unknown>).type === 'doc'
      if (isTiptapDoc) {
        // Extraire l'email de contact depuis le contenu meta si expiration
        const emailMatch = JSON.stringify(decoded).match(/[\w.+-]+@[\w-]+\.[\w.]+/)
        if (emailMatch) setContactEmail(emailMatch[0])

        try {
          const urlForHash = new URL(window.location.href)
          urlForHash.searchParams.delete('meta')
          const hash = btoa(urlForHash.toString()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
          if (!sessionStorage.getItem(`sharePopupSeen_${hash}`)) {
            sessionStorage.setItem(`sharePopupSeen_${hash}`, '1')
            setWelcomePopupMeta(decoded)
          }
        } catch {
          setWelcomePopupMeta(decoded)
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ⚠️ 2ᵉ lecteur de la composition, HORS du `ShareContext` (le bouton « Télécharger » du header
  // n'est pas dans la modale). Il passe donc par `getShareConfig` lui aussi — sinon il lirait
  // `share_menu`, clé MORTE dès la 1ʳᵉ écriture du writer admin, et le bouton cesserait de
  // suivre le réglage de Léa sans que rien ne casse.
  const showDownload   = featuresConfig?.download !== false
    && getShareConfig('territoire', { share_config: adminShareConfig, share_menu: adminShareMenu })
         .tabs.includes('donnees')
  const showComparison = featuresConfig?.comparison !== false
  const showShare      = featuresConfig?.share      !== false
  const showQuickCopy  = featuresConfig?.quick_copy === true

  const [quickCopied, setQuickCopied] = useState(false)

  const handleQuickCopy = useCallback(() => {
    const url = generateTerritoireShareLink(type, code, filters, statsOrder)
    navigator.clipboard.writeText(url).then(
      () => {
        setQuickCopied(true)
        setTimeout(() => setQuickCopied(false), 2000)
      },
      () => { window.prompt('Copiez le lien :', url) }
    )
  }, [type, code, filters, statsOrder])

  const handleReturnHome = () => {
    resetMapView()
    setActiveTerritoireType(type)
    router.push(avecPreviewHref('/territoires'))
  }

  // Story backlog-territoires-5 (D5-8) : le libellé du registre pour un type générique.
  const typeLabel = libelleType(type, typesTerritoire, 'singulier')
  const currentZone = communeData?.get(code)
  const displayName = nomZone ?? currentZone?.nom ?? code
  const loadingDisplayName = nomZone ?? currentZone?.nom

  // Story `backlog-export-png-1` (AC4, D3) : période FILTRÉE des PNG des deux tables (espèces,
  // patrimoniale), comme `ZoneDashboards`.
  const { periodeDebut, periodeFin } = useMemo(
    () => periodeExportTerritoire(computePeriodeFromSpecies(speciesData), filters, new Date().getFullYear()),
    [speciesData, filters],
  )
  const orgName = useOrgName()

  // Species card — export + info
  const speciesExportData = useMemo(() => {
    if (!currentZone || !speciesData || !listeEspecesStat.dataExtractor) return null
    return listeEspecesStat.dataExtractor(currentZone, speciesData, filters)
  }, [currentZone, speciesData, listeEspecesStat, filters])

  const handleSpeciesDataExport = useCallback(() => {
    if (!speciesExportData) return
    exportChartToCSV(speciesExportData, listeEspecesStat.title, displayName, buildFiltersDescription(filters) ?? undefined)
  }, [speciesExportData, listeEspecesStat.title, displayName, filters])

  const handleSpeciesEmbed = useCallback(() => {
    const embedUrl = generateEmbedUrl(type, code, 'listeEspeces', filters)
    const iframe = `<iframe src="${embedUrl}" width="100%" height="400" frameborder="0" style="border:0;border-radius:8px;" allowfullscreen></iframe>`
    navigator.clipboard.writeText(iframe).then(
      () => {},
      () => { window.prompt('Copiez le code embed :', iframe) }
    )
  }, [type, code, filters])

  const showSpeciesDataExportOpt = adminFeaturesConfig?.chart_data_export !== false && !!speciesExportData

  // Story 19-10 — host d'actions TERRITOIRE pour la table « Liste des espèces » (provider local au
  // call-site). `isEnabled` = flags globaux `adminFeaturesConfig.chart_*` ; `getExportCardMeta` résout
  // le titre via `STATS_REGISTRY`. `setRenderMode` route vers le store (inoffensif ici — table sans Nivo).
  const speciesHost = useMemo(
    () => createTerritoireChartActionsHost({
      features: adminFeaturesConfig,
      nomZone: displayName,
      typeLabel,
      filtersSummary: formatFiltersForExport(filters),
      filenameTokens: jetonsFiltresTerritoire(filters),
      periodeDebut,
      periodeFin,
      orgName,
      setRenderMode: (mode) => useAppStore.getState().setChartRenderMode(mode),
      mentionDiffusion,
    }),
    [adminFeaturesConfig, displayName, typeLabel, filters, periodeDebut, periodeFin, orgName, mentionDiffusion],
  )

  // Patrimonial card — export data
  // Story `backlog-liste-patrimoniale-colonnes-lr` (AC7) : l'export du tableau porte les mêmes
  // colonnes de Listes rouges que l'écran, en lisant la MÊME liste `colonnesLr` (aucune seconde
  // résolution). Appel direct de l'extracteur : le registre l'appelle à 3 arguments, sans colonnes.
  const patrimonialExportData = useMemo(() => {
    if (!currentZone || !speciesData) return null
    return extractListePatrimoniale(currentZone, speciesData, filters, colonnesLr)
  }, [currentZone, speciesData, filters, colonnesLr])

  const handlePatrimonialDataExport = useCallback(() => {
    if (!patrimonialExportData) return
    exportChartToCSV(patrimonialExportData, listePatrimonialeStat.title, displayName, buildFiltersDescription(filters) ?? undefined)
  }, [patrimonialExportData, listePatrimonialeStat.title, displayName, filters])

  const showPatrimonialDataExportOpt = adminFeaturesConfig?.chart_data_export !== false && !!patrimonialExportData

  // Story 19-10 — host d'actions TERRITOIRE pour la table « Liste patrimoniale » (même rôle que `speciesHost`).
  const patrimonialHost = useMemo(
    () => createTerritoireChartActionsHost({
      features: adminFeaturesConfig,
      nomZone: displayName,
      typeLabel,
      filtersSummary: formatFiltersForExport(filters),
      filenameTokens: jetonsFiltresTerritoire(filters),
      periodeDebut,
      periodeFin,
      orgName,
      setRenderMode: (mode) => useAppStore.getState().setChartRenderMode(mode),
      mentionDiffusion,
    }),
    [adminFeaturesConfig, displayName, typeLabel, filters, periodeDebut, periodeFin, orgName, mentionDiffusion],
  )

  /**
   * Les deux tables (story `backlog-sommaire-13b`, AC7) : UN nœud par table, placé après la grille
   * hors mode page, ou dans le groupe qui le contient en mode page. Le conteneur porte le seam
   * `data-stat-key` (story 8-9, AC5 : toute stat `kind:'table'` le porte, sinon le test paramétrique
   * du registre échoue) et l'ancre de section, lue dans la table du layout (story 28-3.0, A3, A4 :
   * `data-section` s'ajoute au seam, ne le remplace pas). ⚠️ `listePatrimoniale` est
   * `category:'conservation'`, pas `liste` : sa section suit le layout, jamais son nom.
   */
  const fromHrefTables = `/territoire/${type}/${code}`
  const noeudListeEspeces = visibleStats.listeEspeces ? (
    <div data-stat-key="listeEspeces" data-section={dispositif.sectionDe.get('listeEspeces')}>
      <CarteListeEspecesTerritoire
        cardRef={speciesCardRef}
        infoOuverte={showSpeciesInfo}
        onBasculerInfo={() => setShowSpeciesInfo(v => !v)}
        onFermerInfo={() => setShowSpeciesInfo(false)}
        stat={listeEspecesStat}
        TitreTable={TitreTable}
        codeZone={code}
        fromHref={fromHrefTables}
        host={speciesHost}
        onDataExport={showSpeciesDataExportOpt ? handleSpeciesDataExport : undefined}
        onIntegrer={handleSpeciesEmbed}
      />
    </div>
  ) : null
  const noeudListePatrimoniale = visibleStats.listePatrimoniale ? (
    <div data-stat-key="listePatrimoniale" data-tour="territoire.patrimoniales" data-section={dispositif.sectionDe.get('listePatrimoniale')}>
      <CarteListePatrimonialeTerritoire
        cardRef={patrimonialCardRef}
        infoOuverte={showPatrimonialInfo}
        onBasculerInfo={() => setShowPatrimonialInfo(v => !v)}
        onFermerInfo={() => setShowPatrimonialInfo(false)}
        stat={listePatrimonialeStat}
        TitreTable={TitreTable}
        codeZone={code}
        fromHref={fromHrefTables}
        host={patrimonialHost}
        onDataExport={showPatrimonialDataExportOpt ? handlePatrimonialDataExport : undefined}
        info={infoPatrimoniale}
        infoCalque={infoPatrimonialeCalque}
        phrasePatrimoniale={phrasePatrimoniale}
        phraseColonnes={phraseColonnes}
        colonnesLr={colonnesLr}
      />
    </div>
  ) : null

  const filteredStats = useMemo(() => {
    if (!currentZone || !speciesData) return { totalObs: 0, totalEsp: 0 }

    // Filtrage centralisé via filterObservations (année, mois, espèces, taxonomie, statuts)
    const filtered = filterObservations(currentZone.observations, speciesData, filters)

    // story 28-3.3 (AC10) — source UNIQUE `sommeNbObs`, partagée avec la carte
    // « Observations » du bandeau KPI et le pied du panneau de filtres plein écran.
    // Les espèces se comptent comme dans le bandeau (`compteEspecesFeed`) : une sous-espèce
    // compte pour son espèce, un genre ne compte pas. Compter les `Cd Ref` donnait ici des taxons,
    // soit 40 « espèces » en en-tête au-dessus d'un bandeau qui en annonçait 29.
    const totalObs = sommeNbObs(filtered)
    const totalEsp = compteEspecesFeed(filtered)

    return { totalObs, totalEsp }
  }, [currentZone, speciesData, filters])

  // Story `backlog-zones-vides-2-communes` (AC8) : le serveur dit la zone sans observation. Avant
  // le chargement et avant `currentZone` : le store peut porter la zone à 0 depuis la liste de
  // l'accueil, et la page rendrait alors une fiche vide. La phrase est celle du type (story
  // `backlog-zones-vides-3-autres-types`).
  if (zoneSansObservation) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
          <h2 className="text-2xl font-bold text-gradient mb-6">{phraseZoneSansObservation(type, zoneSansObservation)}</h2>
          <button
            onClick={handleReturnHome}
            className="modern-card hover:shadow-lg transition-all duration-200 px-6 py-3 rounded-xl"
          >
            <span className="data-label-unified font-medium">Retour à l&apos;accueil</span>
          </button>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <FicheLoadingScreen
        subtitle={`${typeLabel}${loadingDisplayName ? ` : ${loadingDisplayName}` : ''}`}
      />
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
          <div className="mb-6 flex justify-center"><AlertTriangle size={60} color="#a76528" /></div>
          <h2 className="text-2xl font-bold text-gradient mb-4">Erreur</h2>
          <p className="data-label-unified text-lg mb-6">{error}</p>
          <button
            onClick={handleReturnHome}
            className="modern-card hover:shadow-lg transition-all duration-200 px-6 py-3 rounded-xl"
          >
            <span className="data-label-unified font-medium">Retour à l&apos;accueil</span>
          </button>
        </div>
      </div>
    )
  }

  if (!currentZone) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
          <NoDataAnimation message={`Aucune donnée disponible pour ${typeLabel} ${code}`} size="large" />
          <h2 className="text-2xl font-bold text-gradient mb-6 mt-6">Zone non trouvée</h2>
          <button
            onClick={handleReturnHome}
            className="modern-card hover:shadow-lg transition-all duration-200 px-6 py-3 rounded-xl"
          >
            <span className="data-label-unified font-medium">Retour à l&apos;accueil</span>
          </button>
        </div>
      </div>
    )
  }

  // Lien expiré → afficher le message d'expiration (priorité 1)
  if (expiryTimestamp !== null && Date.now() > expiryTimestamp) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-center px-4">
        <AlertTriangle className="w-12 h-12 text-amber-400 mb-4" />
        <h1 className="text-xl font-semibold text-white mb-2">Ce lien a expiré</h1>
        <p className="text-gray-400 text-sm mb-4">
          Date d&apos;expiration : {formatDateDDMMYYYY(expiryTimestamp)}
        </p>
        {contactEmail && (
          <p className="text-gray-400 text-sm mb-4">Contactez : {contactEmail}</p>
        )}
        <button
          onClick={handleReturnHome}
          className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-500 transition-colors"
        >
          Retourner à l&apos;accueil
        </button>
      </div>
    )
  }

  // PIN requis et non validé → afficher PinModal (priorité 2)
  if (pinRequired) {
    return <PinModal pinHash={pinRequired} onSuccess={() => setPinRequired(null)} />
  }

  return (
    <RangsDegradeProvider value={rangsDegrade}>
    <div className="min-h-screen w-full full-width-layout pt-[env(safe-area-inset-top)]">
      {/* Bannière ?view=present (priorité 3 — non bloquante) */}
      {showPresentBanner && (
        <div className="fixed top-0 left-0 right-0 z-40 bg-green-800 text-white px-4 py-2 pt-[calc(0.5rem_+_env(safe-area-inset-top))] flex items-center justify-between">
          <span className="text-sm">Ce lien est prévu en mode présentation</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                enterPresentation()
                setShowPresentBanner(false)
              }}
              className="px-3 py-1 bg-white text-green-800 rounded text-sm font-medium"
            >
              Lancer
            </button>
            <button onClick={() => setShowPresentBanner(false)} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {/* Pile de premier niveau (story `backlog-mobile-4-rythme-vertical-fiches`, D3) : l'écart entre
          deux cadres appartient à CE conteneur, jamais au `mt-*`/`mb-*` d'un cadre. */}
      <main className={`w-full full-width-layout px-6 py-8 flex flex-col gap-espace-cadre${showPresentBanner ? ' pt-14' : ''}`} data-pile-cadres>
        {/* Story `backlog-bandeau-5` (D5-2 à D5-5) : en disposition `lateral`, la tête, les chiffres
            clés épinglés, la diffusion, le résumé des filtres et le sommaire passent dans le bandeau
            latéral (à partir de 1024 px ; en dessous, la pile d'aujourd'hui et le menu de la page).
            Inactif (`classique`, mode présentation), `MiseEnPageLaterale` rend la tête puis le reste :
            le DOM d'avant la story. */}
        <MiseEnPageLaterale
          actif={lateral}
          compte={lateral && !loading ? libelleObservations(filteredStats.totalObs) : null}
          sousLaTete={
            lateral ? (
              <>
                {kpiBandeauEpingle && (
                  <div>
                    {/* Story `backlog-bandeau-8` (D8-1) : le seul site qui passe la forme compacte. */}
                    <TerritoireKpiBandeau codeZone={code} dansLeBandeauLateral />
                  </div>
                )}
                <EncartDiffusionTerritoire codeZone={code} />
              </>
            ) : undefined
          }
          outils={
            lateral ? (
              <>
                {/* Le résumé des filtres : la MÊME `FilterBar` que le menu (`rendu="menu"`), dont
                    « Modifier les filtres » ouvre l'écran dans le bandeau latéral. Montée à toutes
                    les largeurs (cachée sous 1024 px) : c'est elle qui publie le compte au menu. */}
                <div className="modern-card shadow-xl p-marge-cadre">
                  <FilterBar
                    rendu="menu"
                    isLocked={isLocked}
                    nbObsFiltrees={filteredStats.totalObs}
                    nomTerritoire={displayName}
                    onEtatFiltres={setEtatFiltres}
                  />
                </div>
                {/* Correctif D-S37 : le « Tout effacer » de section quitte la page, il rejoint l'arbre. */}
                <SommaireDuBandeau sommaire={{ dispositif, sections: entreesSommaire, onBasculer: basculerDepuisSommaire, accordeon }} onToutEffacer={masquerStats} />
              </>
            ) : undefined
          }
          tete={
        /* Groupe de tête : l'en-tête et, s'il y a lieu, sa ligne de provenance. Un seul enfant de
            la pile, pour que la provenance reste collée à l'en-tête au lieu de recevoir un écart
            plein de cadre. */
        <div>
        {/* En-tête : la tête partagée avec les deux fiches (`FicheTete`). Sous 1024, UN cadre de
            tête (story `backlog-mobile-4-rythme-vertical-fiches`, D4/D5) et les 2 chiffres dessous
            en moyen ; à 1024 et plus, les cadres séparés retour | titre | chiffres | actions
            (story `backlog-mobile-9-tete-fiche-cadres-separes-ordinateur`, D3/D7). Les chiffres
            sont passés par l'emplacement `chiffres` : intercalés entre le titre et les actions en
            large, ils ne peuvent plus être un frère de la tête. */}
          <FicheTete
            colonne={lateral}
            retour={
              /* Même `<button>`, même `handleReturnHome` (remise à zéro de la vue de carte et
                 du type actif), même nom accessible : seule la forme change. */
              <FicheTeteRetour label="Retour à l'accueil" onClick={handleReturnHome} />
            }
            titre={
              <>
                <p className="data-label-unified text-xs mb-0.5">{typeLabel}</p>
                <h1 className={`${getTitleSizeClass(displayName)} font-bold leading-snug line-clamp-2`}>
                  <span className="text-gradient">{displayName}</span>
                </h1>
              </>
            }
            actions={
              /* Actions — boutons conditionnels. Plus de `.modern-card` propre : c'est le contenu
                 de l'emplacement `actions` du cadre de tête. */
              (showDownload || showComparison || showShare || showQuickCopy) ? (
                <div className="flex flex-row divide-x divide-white/20 h-full items-center" data-print-hide data-rangee-actions>
                  {/* Télécharger */}
                  {showDownload && (
                    <button
                      onClick={() => { setShareModalInitialTab('donnees'); setShareModalOpen(true) }}
                      className={CLASSE_ACTION_TETE}
                      title="Ouvrir les options de téléchargement (CSV, XLSX, GPKG, ZIP)"
                    >
                      <div className="text-sm lg:text-lg font-bold mb-1 flex justify-center">
                        <div className="w-6 h-6 lg:w-7 lg:h-7 rounded flex items-center justify-center" style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}>
                          <svg className="w-4 h-4 lg:w-5 lg:h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                          </svg>
                        </div>
                      </div>
                      <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">Télécharger</div>
                    </button>
                  )}

                  {/* Comparer */}
                  {showComparison && (
                    <button
                      onClick={() => router.push(avecPreviewHref(`/territoire/${type}/${code}/comparaison`))}
                      className={CLASSE_ACTION_TETE}
                      title="Comparer avec un autre territoire"
                    >
                      <div className="text-sm lg:text-lg font-bold mb-1 flex justify-center">
                        <div className="w-6 h-6 lg:w-7 lg:h-7 rounded flex items-center justify-center" style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}>
                          <svg className="w-4 h-4 lg:w-5 lg:h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M3 4a1 1 0 011-1h4a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM11 4a1 1 0 011-1h4a1 1 0 011 1v12a1 1 0 01-1 1h-4a1 1 0 01-1-1V4z" clipRule="evenodd" />
                          </svg>
                        </div>
                      </div>
                      <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">Comparer</div>
                    </button>
                  )}

                  {/* Partager / Exporter */}
                  {showShare && (
                    <button
                      onClick={() => setShareModalOpen(true)}
                      className={CLASSE_ACTION_TETE}
                      title="Partager / Exporter"
                    >
                      <div className="text-sm lg:text-lg font-bold mb-1 flex justify-center">
                        <div className="w-6 h-6 lg:w-7 lg:h-7 rounded flex items-center justify-center" style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}>
                          <Share2 className="w-4 h-4 lg:w-5 lg:h-5 text-white" />
                        </div>
                      </div>
                      <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">Partager</div>
                    </button>
                  )}

                  {/* Copie rapide */}
                  {showQuickCopy && (
                    <button
                      onClick={handleQuickCopy}
                      className={CLASSE_ACTION_TETE}
                      title="Copier le lien filtré dans le presse-papier"
                    >
                      <div className="text-sm lg:text-lg font-bold mb-1 flex justify-center">
                        <div className="w-6 h-6 lg:w-7 lg:h-7 rounded flex items-center justify-center" style={{ background: 'linear-gradient(135deg, var(--color-accent), var(--color-primary))' }}>
                          {quickCopied
                            ? <Check className="w-4 h-4 lg:w-5 lg:h-5 text-white" />
                            : <Copy className="w-4 h-4 lg:w-5 lg:h-5 text-white" />
                          }
                        </div>
                      </div>
                      <div className="data-label-unified text-xs! lg:text-sm! leading-tight whitespace-nowrap w-max mx-auto">
                        {quickCopied ? 'Copié !' : 'Lien'}
                      </div>
                    </button>
                  )}
                </div>
              ) : undefined
            }
            /* Statistiques — masquée sur mobile (KPIs déjà visibles dans la barre de filtres et les cards stats)

              ⛔ **`!kpiBandeauEpingle` : neutralisation, PAS suppression** (story 3, décision 4).
              Quand le bandeau complet remonte au-dessus des filtres, ces 2 chiffres deviendraient
              un TROISIÈME bloc sur la même page — le pire résultat possible de la story, visible
              au premier coup d'œil et invisible à tout test qui ne l'assert pas.
              Le flag `show_header_kpis` n'est NI supprimé, NI renommé, NI migré : en mode
              `'flux'` (le défaut de tout le parc) il gouverne exactement comme avant. Le
              retirer changerait le rendu de tenants qui n'ont rien réglé.
              ⛔ **Le gate lit `kpiBandeauEpingle`, JAMAIS `kpiEpingle` seul** (durcissement de
              la revue adverse 2026-09-03) : `kpiEpingle` dit que l'admin a demandé l'épinglage,
              pas que le bandeau est rendu. Sur `kpiEpingle && !visibleStats.kpiCards` — trois
              portes, dont un `?stats=` verrouillé — la version d'origine effaçait ces 2 chiffres
              DEVANT UN BANDEAU ABSENT : zéro chiffre sur la page, l'autre panne que la
              décision 4 nomme. La neutralisation suppose un REMPLACEMENT effectif.
              ⚠️ C'est la MÊME constante que celle qui décide de la remontée, quelques lignes
              plus bas. Deux conditions écrites séparément divergeraient, et leur divergence rend
              soit trois bandeaux, soit zéro.
              ⚠️ La condition reste ICI, à un seul endroit (mobile-9, D7) : `FicheTete` ne sait
              que « rempli ou vide ». Cette carte garde `.modern-card` à toutes les largeurs et ne
              porte pas `data-cadre-tete` : la règle des segments la peindrait une seconde fois. */
            chiffres={!kpiBandeauEpingle && featuresConfig?.show_header_kpis !== false && (
            <div className="modern-card shadow-xl lg:flex-none hidden sm:block" data-testid="territoire-header-kpis">
              <div className="flex divide-x divide-white/20 h-full items-center">
                <div
                  className="p-3 text-center flex-1 min-w-[90px] xl:min-w-[120px]" /* gabarit-exempt: compaction-20-8 */
                >
                  <div className="text-xl font-bold text-gradient mb-1">
                    {formatNumberFull(filteredStats.totalObs)}
                  </div>
                  <div className="data-label-unified">Observations</div>
                </div>
                <div
                  className="p-3 text-center flex-1 min-w-[90px] xl:min-w-[120px]" /* gabarit-exempt: compaction-20-8 */
                >
                  <div className="text-xl font-bold text-gradient mb-1">
                    {formatNumberFull(filteredStats.totalEsp)}
                  </div>
                  <div className="data-label-unified">{libEspeces.libelle}</div>
                  {/* Qualificatif déclaré (story A5a, AC6) : sous le libellé, qui ne change pas,
                      donc `min-w-[90px]` tient. */}
                  {libEspeces.qualificatif && (
                    <div className="text-xs text-gray-600 leading-tight">{libEspeces.qualificatif}</div>
                  )}
                </div>
              </div>
            </div>
            )}
          />

        {/* Provenance des chiffres quand AUCUN bandeau n'est rendu (story A5a, S3) — voir
            `provenanceSousEntete`. `null` sans provenance déclarée. */}
        {provenanceSousEntete && <ProvenanceLigne className="mt-2 px-1" />}
        </div>
          }
        >
        {/* Bandeau de chiffres clés ÉPINGLÉ (story 3, AC9/AC14) — entre la rangée de titre et le
            cadre Filtres. L'ordre du DOM EST l'ordre visuel : aucune remontée par CSS, pour que
            la lecture au lecteur d'écran suive ce que l'œil voit.
            ⚠️ `visibleStats.kpiCards` gouverne ICI AUSSI (AC13), via `kpiBandeauEpingle` :
            contrairement à la fiche, où le KPI épinglé sort du chipset visiteur, le territoire
            garde son entrée de chipset — un visiteur qui masque la stat ne voit aucun bandeau, où
            qu'il soit placé. Il retrouve alors les 2 chiffres d'en-tête, exactement comme en
            `'flux'` : c'est le gate du doublon, ci-dessus, qui le lui rend. */}
        {!lateral && kpiBandeauEpingle && (
          <div>
            <TerritoireKpiBandeau codeZone={code} />
          </div>
        )}

        {/* Encart « Diffusion des observations » (story backlog-sensibilite-11, D11-11) : place FIXE,
            après la rangée de titre ou le bandeau épinglé, avant le cadre Filtres, quel que soit
            `kpi_placement`. Son choix agit sur toute la page, comme les filtres. Il décide seul de
            sa présence (signal `encart`, zone qui porte une observation diffusée plus large). */}
        {!lateral && <EncartDiffusionTerritoire codeZone={code} />}

        {/* LE MENU DE LA PAGE, sous 1024 px (story backlog-bandeau-3, D-S21) : une barre collante à
            la place du bouton « Filtres », et le menu plein écran qu'elle ouvre (filtres, diffusion,
            sommaire). `lg:hidden` dans le composant : au-dessus, la page est inchangée. Jamais en
            mode présentation, comme le sommaire : la barre de filtres reste alors dans la page. */}
        {!isPresenting && (
          <MenuPage
            type={typeLabel}
            nom={displayName}
            compteurs={
              loading ? undefined : (
                <CompteursMenu
                  compteurs={[
                    { n: filteredStats.totalEsp, singulier: 'espèce', pluriel: 'espèces' },
                    { n: filteredStats.totalObs, singulier: 'observation', pluriel: 'observations' },
                  ]}
                />
              )
            }
            nbFiltres={etatFiltres.nb}
            onEffacer={!isLocked && etatFiltres.effacable ? clearFilters : undefined}
            dataTour="territoire.filtres-feuille"
            revision={`${statsOrder.join('|')}~${loading}`}
            blocs={
              <>
                <FilterBar
                  rendu="menu"
                  isLocked={isLocked}
                  nbObsFiltrees={filteredStats.totalObs}
                  nomTerritoire={displayName}
                />
                <EncartDiffusionTerritoire codeZone={code} />
              </>
            }
            sommaire={{
              dispositif,
              sections: entreesSommaire,
              onBasculer: basculerDepuisSommaire,
              accordeon,
            }}
            pied={(fermer) => (
              <FilterSheetFooter
                variante="menu"
                nbObs={loading ? undefined : filteredStats.totalObs}
                onClose={fermer}
                onClearAll={!isLocked && etatFiltres.effacable ? clearFilters : undefined}
              />
            )}
          />
        )}

        {/* Barre de filtres. Sous 1024 px, le menu de la page la porte (`max-lg:hidden`, story
            backlog-bandeau-3, D3-9) ; elle reste montée, c'est elle qui publie le compte. En
            `lateral`, absente : le résumé du bandeau latéral la remplace et publie le compte. */}
        {!lateral && (
        <div data-print-hide className={isPresenting ? undefined : 'max-lg:hidden'}>
          {/* story 28-3.3 (AC10) — `nbObsFiltrees` est LA MÊME VARIABLE que celle affichée par
              le bandeau d'en-tête ci-dessus : `filteredStats.totalObs`, une seule fois lue,
              deux fois rendue.
              ⚠️ Avec la carte « Observations » du bandeau KPI, la parité est d'un cran plus
              faible et il faut le dire : `buildKpiData` refait SON `filterObservations` sur SES
              entrées, puis applique la même primitive `sommeNbObs`. C'est la FORMULE qui est
              partagée, pas le calcul — les deux chiffres coïncident tant que les deux jeux
              d'observations coïncident, et c'est l'E2E d'AC14 qui le vérifie sur le chemin
              nominal, pas le typage. */}
          <FilterBar
            compactPadding={true}
            noBottomMargin={true}
            isLocked={isLocked}
            nbObsFiltrees={filteredStats.totalObs}
            nomTerritoire={displayName}
            onEtatFiltres={setEtatFiltres}
          />
        </div>
        )}

        {/* Stats Toggle : absent en mode page (story backlog-sommaire-13a, AC2), ni carte ni feuille ;
            chaque groupe du flux porte alors ses pilules et son « Tout effacer ». */}
        {!modePage && (
          <div data-print-hide>
            <StatsToggle dispositif={dispositif} segments={segmentsSurface} compactPadding={true} noBottomMargin={true} isLocked={isLocked} />
          </div>
        )}

        {/* Dashboards */}
        <div>
          <ZoneDashboards
            codeZone={code}
            type={type}
            statInfoOverrides={statInfoOverrides}
            kpiEpingle={kpiEpingle}
            urlMap={urlMap}
            sectionDe={dispositif.sectionDe}
            pilotables={pilotablesPage}
            catalogue={catalogueFlux}
            verrou={isLocked}
            blocsHorsGrille={modePage ? { listeEspeces: noeudListeEspeces, listePatrimoniale: noeudListePatrimoniale } : undefined}
            accordeon={accordeon}
            onRetirerFiltres={!isLocked && etatFiltres.effacable ? clearFilters : undefined}
          />
        </div>

        {/* Les deux tables, à leur position historique hors mode page ; en mode page, dans le groupe
            qui les contient (ZoneDashboards, story backlog-sommaire-13b, AC7). */}
        {!modePage && noeudListeEspeces}
        {!modePage && noeudListePatrimoniale}
        </MiseEnPageLaterale>
      </main>

      {/* Modal Partager / Exporter */}
      <ShareExportModal
        isOpen={shareModalOpen}
        onClose={() => { setShareModalOpen(false); setShareModalInitialTab(undefined) }}
        type={type}
        code={code}
        nomZone={displayName}
        initialTab={shareModalInitialTab}
      />

      {/* Popup d'accueil lien enrichi */}
      {welcomePopupMeta && (
        <ShareWelcomePopup
          meta={welcomePopupMeta}
          onClose={() => setWelcomePopupMeta(null)}
          cite={welcomePopupCite}
          isLocked={isLocked}
          senderEmail={senderEmail ?? undefined}
          territoireName={displayName}
        />
      )}

      {/* Overlay mode présentation */}
      {/* ── SOMMAIRE PAR SECTION (story 28-3.2, D1) ────────────────────────────────
          ⛔ **Monté ICI, dans `TerritoirePageClient`, JAMAIS dans `ZoneDashboards`** — que le
          cadrage désignait (fait F1). `ZoneDashboards` ne rend que la grille et la carte : les
          DEUX tables sont rendues par ce fichier, APRÈS lui (`listeEspeces` ci-dessus,
          `listePatrimoniale` plus bas). Or `listeEspeces` est la SEULE clé territoire de
          section `liste` (1 entrée sur 35). Un sommaire monté dans `ZoneDashboards` ignorerait
          donc la section « Liste » EN ENTIER — et rien ne rougirait : il serait cohérent avec
          ce qu'il voit. C'est le mode d'échec exact que la Phase 3 ne peut pas se permettre.

          Le CATALOGUE, pas la visibilité courante (D4) : `STATS_REGISTRY` filtré par
          `adminEnabledStats` (`null` ⇒ aucune restriction), c'est-à-dire le même prédicat que
          `StatsToggle.tsx:41` et `statsSlice.ts:91-94`.

          `revision` = l'ordre des cartes rendues : il change quand le visiteur coche ou
          décoche, et c'est ce qui fait re-balayer les ancres. ⛔ Ce n'est pas une lecture de
          store PAR le sommaire : c'est l'hôte qui la fournit (le composant reste DUMB, D2).

          ⚠️ Masqué en MODE PRÉSENTATION : `?view=present` est un mode kiosque qui pilote
          lui-même le défilement, carte après carte (`PresentationOverlay`). Deux systèmes de
          navigation concurrents sur le même écran désorientent au lieu d'orienter, ce qui est
          l'inverse de l'objet de cette story. Le coin bas-gauche resterait libre — ce n'est
          pas un conflit de PLACE, c'est un conflit de RÔLE. */}
      {/* ⚠️ **`isPresenting` est passé en PROP, il n'est plus une condition de montage** (story
          `backlog-groupement-sections-par-gabarit`, AC13). La condition finale a deux termes —
          le mode présentation ET le réglage de groupement du tenant — et un terme laissé ici
          aurait été recopié aux trois call-sites : précédent `kpiBandeauEpingle`, où la
          condition recopiée donnait « trois bandeaux, ou zéro ». Elle est nommée UNE FOIS, dans
          `SectionTOC`. */}
      <SectionTOC
        dispositif={dispositif}
        sections={entreesSommaire}
        onBasculer={basculerDepuisSommaire}
        accordeon={accordeon}
        masquePresentation={isPresenting}
        /* Story `backlog-bandeau-5` (D5-7) : en `lateral`, l'arbre est dans le bandeau latéral. */
        boutonFlottant={!lateral}
          /* ⚠️ **`loading` est le SECOND terme, et son absence était un défaut** (revue adverse
             2026-09-06). Les deux fiches passent `~${statsReady}~${donneesLimitees}` ; le
             territoire ne passait que l'ordre des cartes. Or `useTerritoireData` monte le flux
             AVANT que les cinq endpoints n'aient répondu : le balayage initial observait donc
             un DOM sans cartes peintes, et `statsOrder` ne changeant pas à l'arrivée des
             données, l'effet ne se rejouait JAMAIS. Le déclencheur restait bloqué sur
             « Sommaire » pendant tout le défilement, et les comptes sur ceux du chargement —
             jusqu'à ce que quelqu'un ouvre le panneau une fois (le seul autre terme de la
             clé). Le commentaire du point de montage des fiches nommait précisément ce risque ;
             cette surface ne l'appliquait pas. */
        revision={`${statsOrder.join('|')}~${loading}`}
      />

      {isPresenting && (
        <PresentationOverlay
          currentIndex={currentIndex}
          totalCharts={totalCharts}
          onNext={goNext}
          onPrev={goPrev}
          onExit={exitPresentation}
        />
      )}
    </div>
    </RangsDegradeProvider>
  )
}
