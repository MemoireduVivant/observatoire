// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useEffect, useRef, useMemo, useCallback, useId } from 'react'
import { X, Download, FileText, Loader2, RefreshCw } from 'lucide-react'
import dynamic from 'next/dynamic'
import FocusLock from 'react-focus-lock'
import { exportChartsAsPNG } from '@/utils/exportUtils'
import { generateZipBlob } from '@/utils/zipExport'
import { useShareWorld, TerritoireShareProvider, useHasShareWorld } from '@/components/share/ShareContext'
import type { ShareLinkOptions } from '@/components/share/shareWorld'
import { formatDateDDMMYYYY, formatNumberFull, normalizeFilename } from '@/utils/formatters'
import {
  computeHash, formatFilterValue, FILTER_LABELS, TABS_ALL, TAB_BETA_FLAG, type Tab,
} from '@/utils/shareExportHelpers'
import BetaBadge, { BetaNotice } from '@/components/ui/BetaBadge'
import PDFDocument, { generatePDFBlob } from './PDFDocument'
import type { ChartTableData } from '@/utils/chartDataExport'
import SynthesePDFDocument from './SynthesePDFDocument'
import { sommeDiluees } from '@/lib/sensibilite/dilution'
import SignaletiquePDFDocument from './SignaletiquePDFDocument'
import TerrainA5PDFDocument from './TerrainA5PDFDocument'
import DonneesTab from './DonneesTab'
import PartagerTab from './PartagerTab'
import ScopeSegmented from '@/components/share/ui/ScopeSegmented'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { captureMapImage, captureLiveMapWithOverlays, readObsMapPresentGroupLabels } from '@/utils/mapCapture'
import { useEpaisseurContours } from '@/contexts/EpaisseurContoursContext'
import { useCouleursContour } from '@/contexts/CouleursContourContext'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { fondCaptureHorsEcran, formaterCreditExport } from '@/lib/carte/creditsCarte'
import type { CibleCreditCarte } from '@/lib/carte/creditCarteAffichee'
import { GROUPE_KEYS } from '@/utils/obsMapColors'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useGabarit } from '@/hooks/useGabarit'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import { CIBLE_TACTILE_GROUPEE, CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import { empilerEscape, sommetEscape } from './partager/pileEscape'
import { FeuilleEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { generateCategoricalColors } from '@/utils/colors'
import { generatePDFBackground, imageToDataUrl } from '@/utils/pdfBackground'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'
import { construireTableauxPdf } from '@/lib/export/tableauxPdf'
import { loadSiteInfo } from '@/lib/data/share'
import { repartitionListeRougeParCategorie } from '@/utils/dataJoiner'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { encartDiffusionVisible } from '@/lib/diffusionAffichageCore'
import { periodeExportTerritoire } from '@/lib/chart-actions/periodeExport'

// PDFBlobViewer — import dynamique obligatoire (BlobProvider utilise un worker browser)
const PDFBlobViewer = dynamic(() => import('./PDFBlobViewer'), { ssr: false })
// PDFViewer — import dynamique obligatoire (utilise un worker browser)
const PDFViewer = dynamic(
  () => import('@react-pdf/renderer').then((m) => ({ default: m.PDFViewer })),
  { ssr: false }
)

/**
 * Boîte de l'aperçu PDF des onglets bêta EN FEUILLE (backlog-smartphone-3, D4, F2).
 *
 * Au bureau, l'aperçu (`PDFViewer height="100%"`, `PDFBlobViewer`) prend la hauteur d'une colonne
 * comptée dans une modale `h-[90dvh]`. En feuille, le contenu défile dans un corps sans hauteur
 * imposée : `100 %` de rien vaut zéro. Il lui faut donc une hauteur EXPLICITE, en `dvh` (R5,
 * cliquet 28-1.5), assez grande pour lire une page et assez courte pour laisser voir qu'il y a
 * une suite au défilement. `shrink-0` : un enfant flex ne rogne pas l'aperçu.
 * ⚠️ Invisible sur une instance par défaut (onglets bêta OFF, INV-001) : se mesure en local
 * avec `BETA_PDF=1 BETA_FICHE_SYNTHESE=1` (AC11).
 */
const APERCU_PDF_FEUILLE = 'w-full h-[70dvh] shrink-0'

interface ShareExportModalProps {
  isOpen: boolean
  onClose: () => void
  type: string
  code: string
  nomZone?: string
  initialTab?: Tab
}

// ─── Modal principal ───────────────────────────────────────────────────────────
// Helpers et constantes purs extraits dans `src/utils/shareExportHelpers.ts` (R3-bis Phase C).
// (Le hook `useShareExportState` a été supprimé en 14-3 / D9 : orphelin, 0 call-site, sa logique
// vivait déjà en double ici et dans `ShareContext`.)

// Tronc world-agnostic (story 14-2a) : n'importe JAMAIS le store applicatif, les helpers
// d'URL de partage, ni la config des types de territoire. Toute la lecture d'état /
// fabrication d'URL / résolution de config vit dans l'adaptateur de surface
// (`TerritoireShareProvider`), injectée via `useShareWorld()`. Verrouillé par le test-garde.
function ShareExportModalTrunk({
  isOpen,
  onClose,
  type,
  code,
  nomZone,
  initialTab,
}: ShareExportModalProps) {
  const world = useShareWorld()

  /**
   * FEUILLE PLEIN ÉCRAN sous 1024 px, gabarits `petit` ET `moyen` (backlog-smartphone-3, D1).
   *
   * Revirement daté (P8-3, 2026-10-07) : 28-3.5 bornait une feuille BASSE à `< 640` et
   * laissait la tablette et le paysage téléphone (844 × 390, gabarit `moyen`) sur la modale
   * centrée du bureau. Depuis cette story, tout ce qui est sous 1024 px reçoit la feuille plein
   * écran, paysage téléphone compris ; le bureau (`large`) garde la modale centrée de 14-9 (P7-2).
   *
   * ⛔ **Prédicat POSITIF, jamais `!== 'large'`.** `useGabarit()` est tri-état et rend `null`
   * au SSR et au premier rendu client : `null !== 'large'` vaut `true`, donc la forme négative
   * monterait la feuille sur un poste de bureau puis la démonterait après hydratation. Interdit
   * par le rideau G11(b) (`gabaritsCablage.test.ts`). Pendant `null`, `enFeuille` vaut `false`
   * ⇒ la modale CENTRÉE historique, celle que le bureau reçoit.
   *
   * ⛔ Ce fichier est le SEUL importeur de seuil de la feuille (G10) : `PartagerTab` et
   * `DonneesTab` reçoivent `enFeuille` en prop, jamais `useGabarit()`.
   *
   * ⚠️ Ce qui bascule est le PLACEMENT, le CHROME et la PROFONDEUR. Jamais la composition :
   * ni la liste des onglets, ni leur ordre, ni la liste des options (D2 de 28-3.5, INV-002).
   */
  const gabarit = useGabarit()
  const enFeuille = gabarit === 'petit' || gabarit === 'moyen'
  // Ids du titre et du sous-titre de la feuille, qui la nomment (`aria-labelledby`, D3).
  const idEntete = useId()

  // Slices brutes + capacités injectées (mêmes noms locaux qu'avant l'extraction)
  const { speciesData, communeData, statsOrder, statsOrderAffiche, adminStatsLabels, filters, shareMode, setShareMode, scopeLabels, activeUrl, serializeLink, notify } = world
  // ⛔ Deux ordres (story `backlog-sommaire-11b`, AC4) : `statsOrder` (brut) pour ce qui fabrique une
  // URL (empreinte, README du ZIP) ; `statsOrderAffiche` pour ce qui montre des graphiques (PDF, PNG,
  // liste « Contenu du rapport », capture du ZIP), sinon le rapport contredit l'écran.
  const removeFilter = world.removeFilter
  // Rename-on-destructure (14-5, E1) : la policy a changé de forme (`tabs` ordonné + `options`
  // résolu), mais le CORPS du composant garde ses noms locaux — `partageOptions.qrcode` et
  // consorts restent inchangés aux ~9 call-sites.
  const { tabs: allowedTabs, options: partageOptions } = world.tabsPolicy
  const { hasActiveFilters, filterSummary } = world.snapshot()

  // Agrégateurs pré-calculés (couplage ① migré dans le provider)
  const {
    activeSpeciesData, ficheStats, signaStats, terrainStats,
    periodeMin, periodeMax, fichePeriodeDebut, fichePeriodeFin, activeFicheFilterSummary,
  } = world.stats

  // Onglets — UI locale, sourcée de la tabsPolicy world (déjà résolue ET déjà gatée beta).
  //
  // ⚠️ L'ORDRE vient de l'ADMIN (14-5, AC7) : on itère `allowedTabs` (le tableau ordonné de la
  // policy), et `TABS_ALL` ne sert plus qu'à retrouver le LIBELLÉ. Un tenant qui écrit
  // `["donnees","partager"]` voit donc Données en premier. Itérer `TABS_ALL` à la place
  // ré-imposerait silencieusement l'ordre du code.
  //
  // Le fail-open historique `partage || lien` a disparu d'ici : « Lien & Réseaux » a fusionné
  // dans « Partager » (14-3, D2) et la traduction de la clé legacy vit désormais dans le shim de
  // `getShareConfig` — le seul endroit qui connaisse encore `share_menu`.
  const TABS = useMemo(
    () =>
      allowedTabs
        .map((id) => TABS_ALL.find((t) => t.id === id))
        .filter((t): t is (typeof TABS_ALL)[number] => t !== undefined),
    [allowedTabs]
  )
  const [activeTab, setActiveTab] = useState<Tab>(initialTab ?? 'partager')
  // deferred `:2038` — `TABS` change d'identité quand `adminShareMenu` arrive (fetch admin après
  // le premier rendu). Sans ce ref, l'effet ci-dessous rejouait et REPOSAIT l'onglet sur `wanted`,
  // annulant le choix que l'utilisateur venait de faire. On ne réinitialise donc plus un onglet
  // choisi à la main — sauf s'il devient interdit par la policy (`isActiveStillEnabled`).
  const userPickedTab = useRef(false)
  useEffect(() => {
    if (!isOpen) {
      userPickedTab.current = false
      return
    }
    const isActiveStillEnabled = TABS.some((t) => t.id === activeTab)
    if (userPickedTab.current && isActiveStillEnabled) return
    const wanted = initialTab ?? 'partager'
    const isWantedEnabled = TABS.some((t) => t.id === wanted)
    if (isWantedEnabled) setActiveTab(wanted)
    else if (TABS.length > 0) setActiveTab(TABS[0].id)
    // `activeTab` est LU (pour savoir s'il reste autorisé) mais volontairement hors des deps :
    // l'y mettre relancerait l'effet à chaque changement d'onglet, ce qui rejouerait le reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, TABS])

  /**
   * Le corps défilant de la feuille et sa barre d'onglets (backlog-smartphone-3, D4).
   *
   * ⚠️ Un seul scroller pour tous les onglets : changer d'onglet après avoir défilé laissait le
   * visiteur au MILIEU du nouvel onglet (mesuré à 390 px : le périmètre de « Fiche synthèse » à
   * -534 px), ce qu'aucun des anciens scrollers par onglet ne faisait. Au changement d'onglet, le
   * corps remonte donc juste assez pour que le nouveau contenu commence sous la barre collée ; il
   * ne descend jamais (un visiteur en haut y reste).
   */
  const corpsFeuilleRef = useRef<HTMLDivElement>(null)
  const barreOngletsRef = useRef<HTMLDivElement>(null)
  const handleSelectTab = useCallback((id: Tab) => {
    userPickedTab.current = true
    setActiveTab(id)
    const corpsFeuille = corpsFeuilleRef.current
    const barre = barreOngletsRef.current
    if (!corpsFeuille || !barre) return
    // Position NATURELLE de la barre dans le corps (le corps est son `offsetParent`), lue sur ce
    // qui la précède : la sienne, `sticky`, dit où elle est COLLÉE, pas où elle commence.
    const avant = barre.previousElementSibling as HTMLElement | null
    const haut = avant ? avant.offsetTop + avant.offsetHeight : 0
    if (corpsFeuille.scrollTop > haut) corpsFeuille.scrollTop = haut
  }, [])

  // R7 AC5 : fermeture par Escape (audit `08` §1.2 — handler Escape absent pré-R7).
  //
  // 28-3.5 (D6) — le handler passe par la PILE DES FERMEURS : depuis que la feuille peut ouvrir
  // un SECOND niveau, un Escape doit fermer le niveau du dessus, **un seul**. C'est la condition
  // de réouverture qu'annonçait la dette `[P2]` (`deferred-work.md`, « à reprendre si nesting
  // introduit ») ; elle est refermée ICI, pour ce nesting, et reste ouverte pour
  // `ChartFullscreenDialog`.
  //
  // backlog-smartphone-3 (D6) — ce gestionnaire est désormais le SEUL de la feuille : il appelle
  // le fermeur du SOMMET de la pile. L'écran suivant d'un tiroir s'y inscrit (`FeuilleEcranSuivant`,
  // `inscrireRetour`) sans écouteur à lui : un Escape le referme, le suivant ferme la feuille.
  //
  // ⚠️ `fermerRef` n'est pas une commodité : le fermeur inscrit doit être STABLE. `onClose`
  // change d'identité à chaque rendu de `TerritoirePageClient` ; un effet qui en dépendrait se
  // ré-exécuterait et **rempilerait ce niveau AU SOMMET** pendant que le second est ouvert,
  // rendant l'Escape au mauvais niveau — sans un mot. L'effet ne dépend donc que d'`isOpen`.
  const fermerRef = useRef(onClose)
  // ⚠️ Écrite dans un EFFET, jamais pendant le rendu (revue adverse 28-3.5) : une mutation de ref
  // en phase de rendu peut être exécutée par un rendu abandonné (StrictMode, rendu concurrent
  // interrompu), et la ref porterait alors le `onClose` d'un arbre qui n'a jamais été committé.
  useEffect(() => {
    fermerRef.current = onClose
  })
  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le retour d'Android ET Escape passent
  // par le watcher de la feuille, et par celui du niveau 2 ouvert (`EcranSuivant`), qui est au-dessus.
  // La pile et son écouteur ne restent qu'en repli (Safari) : sinon une frappe fermerait le niveau 2
  // par la pile, puis la feuille par le watcher.
  useFermetureFeuille(isOpen, () => fermerRef.current())
  useEffect(() => {
    if (!isOpen || closeWatcherDisponible()) return
    const fermer = () => fermerRef.current()
    const retirer = empilerEscape(fermer)
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // ⛔ Un contrôle qui gère DÉJÀ Escape a la priorité (revue adverse 28-3.5) : une listbox
      // déployée, l'éditeur Tiptap ou la saisie du code PIN consomment la touche pour se refermer
      // eux-mêmes. Sans ce test, un seul appui produit DEUX effets — le contrôle se ferme ET le
      // niveau aussi. La pile ne dit rien des consommateurs qui ne s'y inscrivent pas, et ils
      // vivent désormais DANS le second niveau.
      if (e.defaultPrevented) return
      sommetEscape()?.()
    }
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('keydown', handleEscape)
      retirer()
    }
  }, [isOpen])

  // Résumé filtres pour le badge — undefined si non filtré (déclenche pastille + ligne)
  const badgeFilterSummary = activeFicheFilterSummary || undefined

  // Legacy alias — keep `shareUrl` pointing to the active URL for PDF footers etc.
  const shareUrl = activeUrl

  const [hash, setHash] = useState('')
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')

  useEffect(() => {
    if (!isOpen) return
    computeHash(JSON.stringify({ type, code, statsOrder, filters })).then(setHash)
  }, [isOpen, type, code, statsOrder, filters])

  // P4 — .catch() sur QRCode pour éviter unhandled rejection
  useEffect(() => {
    if (!isOpen || !shareUrl) return
    import('qrcode')
      .then((QRCode) =>
        QRCode.default
          .toDataURL(shareUrl, { width: 64, margin: 0 })
          .then(setQrCodeDataUrl)
          .catch(() => { /* QR optionnel — modal fonctionne sans */ })
      )
      .catch(() => { /* import dynamique échoué — QR optionnel */ })
  }, [isOpen, shareUrl])

  // État de composition du lien, possédé par le tronc et prêté à l'onglet Partager. Il vit ICI
  // (et pas dans les étages) parce que les tiroirs de l'onglet DÉMONTENT leur contenu au repli :
  // c'est ce qui permet à un aperçu rédigé de survivre à un repli.
  const [tiptapContent, setTiptapContent] = useState<object | null>(null)
  const [tiptapCharCount, setTiptapCharCount] = useState(0)
  const [shareOptions, setShareOptions] = useState<ShareLinkOptions>({})

  const enrichedUrl = useMemo(() => {
    const hasImage = !!(tiptapContent && (tiptapContent as Record<string, unknown>)._imgId)
    const hasValidMeta = tiptapContent && tiptapCharCount <= 500 && (tiptapCharCount > 0 || hasImage)
    const meta = hasValidMeta ? tiptapContent : undefined
    return serializeLink({ mode: 'quick', meta: meta ?? undefined, options: shareOptions })
  }, [tiptapContent, tiptapCharCount, shareOptions, serializeLink])

  // État onglet PDF
  const [coverTitle, setCoverTitle] = useState(nomZone ?? '')
  const [coverDescription, setCoverDescription] = useState('')
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string | null>(null)
  const [coverImageError, setCoverImageError] = useState<string | null>(null)
  const [includeCover, setIncludeCover] = useState(false)
  const [bgImageDataUrl, setBgImageDataUrl] = useState<string | undefined>(undefined)
  const [siteLogoDataUrl, setSiteLogoDataUrl] = useState<string | undefined>(undefined)
  const [accentColor, setAccentColor] = useState<string | undefined>(undefined)
  const [siteTitle, setSiteTitle] = useState<string | undefined>(undefined)
  const [siteSubtitle, setSiteSubtitle] = useState<string | undefined>(undefined)
  const [citationAuthor, setCitationAuthor] = useState<string | undefined>(undefined)
  // Fournisseur de données du tenant (métadonnées exports CSV/XLSX/ZIP) — fallback neutre côté util (story prep-postepic10-6).
  const [dataProvider, setDataProvider] = useState<string | undefined>(undefined)
  // Label observatoire pour le footer du badge — admin seo.title uniquement
  // Note : déclaré ici (et non plus haut) pour respecter l'ordre des hooks après siteTitle.
  const badgeSiteLabel = useMemo(() => {
    return (siteTitle ?? '').trim() || 'Mon Observatoire'
  }, [siteTitle])
  const [comments, setComments] = useState<Record<string, string>>({})
  // D2 — confirmedComments : commentaires confirmés via bouton "Aperçu" (pas à chaque frappe)
  const [confirmedComments, setConfirmedComments] = useState<Record<string, string>>({})
  // Stats exclues du PDF (toggle décoché) — vide par défaut = toutes incluses
  const [excludedPdfStats, setExcludedPdfStats] = useState<Set<string>>(new Set())
  const [chartImages, setChartImages] = useState<Record<string, string>>({})
  const [pdfReady, setPdfReady] = useState(false)
  const [pdfDownloading, setPdfDownloading] = useState(false)
  const [showPdfPreview, setShowPdfPreview] = useState(false)
  const [pdfViewerLoading, setPdfViewerLoading] = useState(false)
  const [showFichePreview, setShowFichePreview] = useState(false)
  const [showTerrainPreview, setShowTerrainPreview] = useState(false)
  const [showSignaPreview, setShowSignaPreview] = useState(false)

  // État onglet Fiche synthèse
  const [ficheLoading, setFicheLoading] = useState(false)
  const [ficheDownloading, setFicheDownloading] = useState(false)
  const [zipLoading, setZipLoading] = useState(false)
  const [mapImageDataUrl, setMapImageDataUrl] = useState('')
  // Crédit du fond réellement capturé pour `mapImageDataUrl` (story backlog-carte-credits-3) : il
  // dépend de la voie qui a produit l'image (live ou hors écran), d'où un état jumeau.
  const [creditCarteFiche, setCreditCarteFiche] = useState('')
  // État sous-onglets fiche (5.8)
  const [selectedFicheTab, setSelectedFicheTab] = useState<'synthese' | 'terrain'>('synthese')
  // État sous-onglets fiche (5.10) — Fiche A4 / Signalétique A3
  const [ficheType, setFicheType] = useState<'synthese' | 'signaletique'>('synthese')
  const [signaMapImageDataUrl, setSignaMapImageDataUrl] = useState('')
  const [creditCarteSigna, setCreditCarteSigna] = useState('')
  const [signaLoading, setSignaLoading] = useState(false)
  const [signaLogoDataUrl, setSignaLogoDataUrl] = useState<string | null>(null)
  const [signaLogoError, setSignaLogoError] = useState<string | null>(null)
  const [signaDownloading, setSignaDownloading] = useState(false)
  const [pedagogiqueFields, setPedagogiqueFields] = useState<string[]>([])
  const [mapGroupColors, setMapGroupColors] = useState<Record<string, string>>({})
  const [terrainDownloading, setTerrainDownloading] = useState(false)

  const coverFileInputRef = useRef<HTMLInputElement>(null)
  const zipInProgress = useRef(false)
  const dateExport = formatDateDDMMYYYY(new Date())

  // Crédit de la carte d'un export, lu au moment de la capture (story backlog-carte-credits-3).
  // Sans capacité du world (fiche), seul le fond hors écran est connu : la capture live, dont on
  // ignorerait le fond, est alors écartée au profit de la capture hors écran (jamais d'image sans crédit).
  const creditCarteWorld = world.creditCarte
  const creditCarte = useCallback(
    (cible: CibleCreditCarte): string =>
      creditCarteWorld
        ? creditCarteWorld(cible)
        : formaterCreditExport(fondCaptureHorsEcran(MAPTILER_CONFIG.apiKey), {}),
    [creditCarteWorld]
  )

  // Épaisseur des contours de la capture hors écran (backlog-admin-27), posée par la page.
  const facteurContour = useEpaisseurContours()
  // Couleur des voisins dans l'image (backlog-admin-28, AC4) : le fond de capture est clair.
  const couleurContour = useCouleursContour().claire

  // Couleurs groupes (miroir d'ObsMap) — pour la légende de la carte PDF A4
  const chartRamp = useChartRamp()
  const groupeColorsPDF = useMemo<Record<string, string>>(() => {
    const colors = generateCategoricalColors(GROUPE_KEYS.length, chartRamp)
    return Object.fromEntries(GROUPE_KEYS.map((key, i) => [key, colors[i] ?? chartRamp[0]]))
  }, [chartRamp])

  // Groupes réellement présents dans les données filtrées (group1_inpn = sp.groupe)
  const presentGroupColors = useMemo<Record<string, string>>(() => {
    if (!activeSpeciesData?.size) return groupeColorsPDF
    const seen = new Set<string>()
    activeSpeciesData.forEach((sp) => { if (sp.groupe) seen.add(sp.groupe) })
    const filtered: Record<string, string> = {}
    for (const [key, color] of Object.entries(groupeColorsPDF)) {
      if (seen.has(key)) filtered[key] = color
    }
    return Object.keys(filtered).length > 0 ? filtered : groupeColorsPDF
  }, [activeSpeciesData, groupeColorsPDF])

  // D3 — Reset complet de l'état PDF à chaque ouverture du modal
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    setCoverTitle(nomZone ?? '')
    setCoverDescription('')
    setCoverImageDataUrl(null)
    setCoverImageError(null)
    setIncludeCover(false)
    setBgImageDataUrl(undefined)
    setSiteLogoDataUrl(undefined)
    setAccentColor(undefined)
    setComments({})
    setConfirmedComments({})
    setExcludedPdfStats(new Set())
    setChartImages({})
    setPdfReady(false)
    setShowPdfPreview(false)
    setShowFichePreview(false)
    setShowTerrainPreview(false)
    setShowSignaPreview(false)
    setSelectedFicheTab('synthese')
    setPedagogiqueFields([])
    setFicheType('synthese')
    setSignaLogoDataUrl(null)
    setSignaLogoError(null)
    setSignaMapImageDataUrl('')
    // Charge logo + accent color depuis l'endpoint public (pas d'auth requise)
    loadSiteInfo()
      .then((data) => {
        if (cancelled || !data) return
        if (data.accentColor) setAccentColor(data.accentColor)
        if (data.siteTitle) setSiteTitle(data.siteTitle)
        if (data.siteSubtitle) setSiteSubtitle(data.siteSubtitle)
        if (data.citationAuthor !== undefined) setCitationAuthor(data.citationAuthor)
        if (data.dataProvider) setDataProvider(data.dataProvider)
        if (data.logo?.data) {
          imageToDataUrl(data.logo.data).then((dataUrl) => {
            if (!cancelled && dataUrl) setSiteLogoDataUrl(dataUrl)
          })
        }
      })
      .catch(() => { /* fallback sur valeurs par défaut du modal — /api/site-info indisponible */ })
    return () => { cancelled = true }
  }, [isOpen, nomZone])

  // Stats PDF filtrées — exclut les stats décochées par l'utilisateur
  const pdfStatsOrder = useMemo(
    () => (statsOrderAffiche as StatsKeys[]).filter((key) => !excludedPdfStats.has(key)),
    [statsOrderAffiche, excludedPdfStats]
  )

  // Capture des graphiques + génération du fond à l'activation de l'onglet PDF
  useEffect(() => {
    if (activeTab !== 'pdf' || !isOpen) return
    let cancelled = false
    setPdfReady(false)
    // Génère le fond avec les taches du thème actif
    const bgDataUrl = generatePDFBackground()
    if (!cancelled) setBgImageDataUrl(bgDataUrl)
    exportChartsAsPNG(statsOrderAffiche as StatsKeys[]).then((images) => {
      if (!cancelled) {
        setChartImages(images)
        setPdfReady(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeTab, isOpen, statsOrderAffiche])

  // ficheStats / signaStats / terrainStats / activeSpeciesData : pré-calculés dans le
  // provider (world.stats, couplage ① migré) — déstructurés en tête de composant.

  // Chargement carte pour la fiche A4 : capture live ObsMap (clusters + donuts), fallback offscreen
  useEffect(() => {
    if (activeTab !== 'fiche_synthese' || !isOpen) return
    let cancelled = false
    setFicheLoading(true)
    setMapImageDataUrl('')
    setCreditCarteFiche('')
    setMapGroupColors({})
    // Génère le fond de page si ce n'est pas déjà fait (l'onglet pdf peut ne pas avoir été visité)
    setBgImageDataUrl((prev) => prev ?? generatePDFBackground())
    ;(async () => {
      try {
        // Lire les groupes présents AVANT la capture (la map est encore visible)
        const presentLabels = readObsMapPresentGroupLabels()
        const live = creditCarteWorld ? await captureLiveMapWithOverlays() : null
        if (!cancelled) {
          if (live) {
            setMapImageDataUrl(live)
            setCreditCarteFiche(creditCarte('affiche'))
            // Filtrer les couleurs aux groupes réellement présents (DOM) ou fallback données
            if (presentLabels.length > 0) {
              const filtered: Record<string, string> = {}
              for (const label of presentLabels) {
                if (groupeColorsPDF[label]) filtered[label] = groupeColorsPDF[label]
              }
              setMapGroupColors(Object.keys(filtered).length > 0 ? filtered : presentGroupColors)
            } else {
              setMapGroupColors(presentGroupColors)
            }
          } else {
            const fallback = await captureMapImage({ type, code, width: 400, height: 300, facteurContour, couleurContour })
            if (!cancelled) {
              setMapImageDataUrl(fallback)
              setCreditCarteFiche(creditCarte('horsEcran'))
              setMapGroupColors(presentGroupColors)
            }
          }
        }
      } catch {
        if (!cancelled) notify({ type: 'warning', message: 'Impossible de capturer la carte — le PDF sera généré sans aperçu cartographique' })
      } finally {
        if (!cancelled) setFicheLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [activeTab, isOpen, type, code, groupeColorsPDF, presentGroupColors, notify, creditCarte, creditCarteWorld, facteurContour, couleurContour])

  // Chargement carte haute résolution 800×500 pour signalétique A3 (5.10) — maxZoom: 14 (AC3)
  useEffect(() => {
    if (activeTab !== 'fiche_synthese' || ficheType !== 'signaletique' || !isOpen) return
    if (signaMapImageDataUrl) return
    let cancelled = false
    setSignaLoading(true)
    captureMapImage({ type, code, width: 800, height: 500, maxZoom: 14, facteurContour, couleurContour })
      .then((dataUrl) => {
        if (cancelled) return
        setSignaMapImageDataUrl(dataUrl)
        setCreditCarteSigna(creditCarte('horsEcran'))
      })
      .catch(() => { notify({ type: 'warning', message: 'Impossible de capturer la carte haute résolution' }) })
      .finally(() => { if (!cancelled) setSignaLoading(false) })
    return () => { cancelled = true }
  }, [activeTab, ficheType, isOpen, type, code, signaMapImageDataUrl, notify, creditCarte, creditCarteWorld, facteurContour, couleurContour])

  // Répartition Liste rouge de la signalétique A3 (5.10, AC6) — story
  // `backlog-lr-territoire-verdict-partage` (AC6) : UN verdict par espèce, celui que la page a
  // retenu (`speciesData[…].listeRouge`, règle partagée d'INV-007). ⛔ Plus de lecture des lignes
  // brutes de `/api/territoires/statuts` : une espèce y était comptée sous chaque code qu'elle
  // porte, toutes listes confondues. Restreint aux espèces observées dans la zone exportée : sur
  // la page de comparaison, `speciesData` réunit les deux zones.
  const signaLRStatuts = useMemo(() => {
    const zone = communeData?.get(code)
    // Zone non résolue : rien plutôt qu'un comptage de toutes les espèces (les deux zones en comparaison).
    if (!speciesData || !zone) return []
    return repartitionListeRougeParCategorie(speciesData, zone.observations.map((o) => o['Cd Ref']))
  }, [speciesData, communeData, code])

  // Story backlog-sensibilite-7 (AC8) : la zone exportée porte-t-elle une observation non précise ?
  // Vrai ⇒ la mention de l'écran dans chaque document. Fiche (pas de zone) : non.
  // Story backlog-sensibilite-11 (D11-7, AC12) : et seulement sous le signal `encart`, comme l'écran.
  const encartVisible = encartDiffusionVisible(useDiffusionAffichage())
  const mentionDiffusionExport = useMemo(() => {
    const zone = communeData?.get(code)
    return encartVisible && zone ? sommeDiluees(zone.observations) > 0 : false
  }, [communeData, code, encartVisible])

  // Document fiche synthèse mémoïsé
  const ficheDoc = useMemo(
    () => (
      <SynthesePDFDocument
        mentionDiffusion={mentionDiffusionExport}
        nomZone={nomZone ?? code}
        typeZone={type}
        nbObs={ficheStats.nbObs}
        nbEspeces={ficheStats.nbEspeces}
        anneeRecente={ficheStats.anneeRecente}
        groupeDominant={ficheStats.groupeDominant}
        top5Especes={ficheStats.top5}
        mapImageDataUrl={mapImageDataUrl}
        creditCarte={creditCarteFiche}
        periodeDebut={fichePeriodeDebut}
        periodeFin={fichePeriodeFin}
        filterSummary={activeFicheFilterSummary}
        shareUrl={shareUrl}
        hash={hash}
        qrCodeDataUrl={qrCodeDataUrl}
        dateExport={dateExport}
        bgImageDataUrl={bgImageDataUrl}
        logoDataUrl={siteLogoDataUrl}
        accentColor={accentColor}
        siteTitle={siteTitle}
        phenoParMois={signaStats.phenoMensuelle}
        topGroupes={signaStats.topGroupes}
        groupColors={Object.keys(mapGroupColors).length > 0 ? mapGroupColors : presentGroupColors}
        kpiColor={chartRamp[0]}
      />
    ),
    [ficheStats, signaStats, mapImageDataUrl, creditCarteFiche, mapGroupColors, presentGroupColors, nomZone, code, type, fichePeriodeDebut, fichePeriodeFin, activeFicheFilterSummary, shareUrl, hash, qrCodeDataUrl, dateExport, bgImageDataUrl, siteLogoDataUrl, accentColor, chartRamp, siteTitle, mentionDiffusionExport]
  )

  // Document fiche terrain mémoïsé (5.8)
  const terrainDoc = useMemo(() => {
    if (!terrainStats || (terrainStats.topEspecesMois.length === 0 && terrainStats.phenoParMois.every((p) => p.nbObs === 0))) return null
    return (
      <TerrainA5PDFDocument
        mentionDiffusion={mentionDiffusionExport}
        nomZone={nomZone ?? code}
        typeZone={type}
        moisCourant={terrainStats.moisCourant}
        topEspecesMois={terrainStats.topEspecesMois}
        phenoParMois={terrainStats.phenoParMois}
        nbEspeces={ficheStats.nbEspeces}
        nbObs={ficheStats.nbObs}
        groupeDominant={ficheStats.groupeDominant}
        periodePic={terrainStats.periodePic}
        mapImageDataUrl={mapImageDataUrl}
        creditCarte={creditCarteFiche}
        periodeDebut={periodeMin}
        periodeFin={periodeMax}
        shareUrl={shareUrl}
        hash={hash}
        qrCodeDataUrl={qrCodeDataUrl}
        dateExport={dateExport}
        pedagogique={pedagogiqueFields.length > 0}
        pedagogiqueFields={pedagogiqueFields}
        accentColor={accentColor}
        siteTitle={siteTitle}
        topGroupesMois={terrainStats.topGroupesMois}
      />
    )
  }, [terrainStats, ficheStats, pedagogiqueFields, mapImageDataUrl, creditCarteFiche, nomZone, code, type, periodeMin, periodeMax, shareUrl, hash, qrCodeDataUrl, dateExport, accentColor, siteTitle, mentionDiffusionExport])

  // Téléchargement de la fiche terrain PDF (5.8)
  const handleDownloadTerrain = useCallback(async () => {
    if (!terrainDoc) return
    setTerrainDownloading(true)
    try {
      const blob = await generatePDFBlob(terrainDoc)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `fiche-terrain-${normalizeFilename(nomZone ?? code)}-${dateExport}.pdf`
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      notify({ type: 'error', message: 'Erreur lors de la génération du PDF terrain' })
    } finally {
      setTerrainDownloading(false)
    }
  }, [terrainDoc, nomZone, code, dateExport, notify])

  // Document signalétique A3 mémoïsé (5.10)
  const signaDoc = useMemo(
    () => (
      <SignaletiquePDFDocument
        mentionDiffusion={mentionDiffusionExport}
        nomZone={nomZone ?? code}
        typeZone={type}
        nbObs={ficheStats.nbObs}
        nbEspeces={ficheStats.nbEspeces}
        anneeRecente={ficheStats.anneeRecente}
        groupeDominant={ficheStats.groupeDominant}
        topGroupes={signaStats.topGroupes}
        phenoMensuelle={signaStats.phenoMensuelle}
        mapImageDataUrl={signaMapImageDataUrl}
        creditCarte={creditCarteSigna}
        logoDataUrl={signaLogoDataUrl ?? siteLogoDataUrl}
        periodeDebut={periodeMin}
        periodeFin={periodeMax}
        shareUrl={shareUrl}
        hash={hash}
        qrCodeDataUrl={qrCodeDataUrl}
        dateExport={dateExport}
        accentColor={accentColor}
        siteTitle={siteTitle}
        statutsLR={signaLRStatuts.length > 0 ? signaLRStatuts : undefined}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ficheStats, signaStats, signaMapImageDataUrl, creditCarteSigna, signaLogoDataUrl, nomZone, code, type, periodeMin, periodeMax, shareUrl, hash, qrCodeDataUrl, dateExport, accentColor, signaLRStatuts, siteTitle]
  )

  // Téléchargement signalétique A3 (5.10)
  const handleDownloadSignaletique = useCallback(async () => {
    setSignaDownloading(true)
    try {
      const blob = await generatePDFBlob(signaDoc)
      const safeName = normalizeFilename(nomZone ?? code)
      const dateStr = new Date().toISOString().slice(0, 10)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `signaletique-a3-${safeName}-${dateStr}.pdf`
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      notify({ type: 'error', message: 'Erreur lors de la génération du PDF signalétique' })
    } finally {
      setSignaDownloading(false)
    }
  }, [signaDoc, nomZone, code, notify])

  // Upload logo signalétique (5.10)
  const handleSignaLogoUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) { setSignaLogoError('Image trop volumineuse (max 10 Mo).'); return }
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) { setSignaLogoError('Format non supporté. Utilisez JPEG, PNG ou WebP.'); return }
    setSignaLogoError(null)
    const reader = new FileReader()
    reader.onload = (ev) => setSignaLogoDataUrl(ev.target?.result as string)
    reader.onerror = () => setSignaLogoError('Erreur de lecture du fichier.')
    reader.onabort = () => setSignaLogoError('Lecture du fichier annulée.')
    // image-compression-exempt: cette data URL ne quitte JAMAIS le navigateur — elle alimente
    // le PDF signalétique généré côté client (`SignaletiquePDFDocument`), n'est postée à aucune
    // route et n'entre dans aucune clé `admin_config`. Elle n'est donc pas dans le périmètre de
    // la story `backlog-images-admin-config`, dont le payeur est la base partagée. ⚠️ Le poids
    // reste un sujet — 10 Mo bruts alourdissent le PDF —, mais ce défaut-là est VISIBLE (le
    // fichier téléchargé est gros), donc il n'a pas le coût-du-mensonge qui justifie ce rideau.
    // Consigné au travail différé.
    reader.readAsDataURL(file) // image-compression-exempt: PDF client, jamais en base
  }, [])

  // Téléchargement de la fiche synthèse
  const handleDownloadFiche = useCallback(async () => {
    setFicheDownloading(true)
    try {
      const blob = await generatePDFBlob(ficheDoc)
      const safeName = normalizeFilename(nomZone ?? code)
      const dateStr = new Date().toISOString().slice(0, 10)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `fiche-synthese-${safeName}-${dateStr}.pdf`
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      notify({ type: 'error', message: 'Erreur lors de la génération de la fiche synthèse' })
    } finally {
      setFicheDownloading(false)
    }
  }, [ficheDoc, nomZone, code, notify])

  // P2 — Validation image de couverture (taille max 10 Mo, MIME restreint)
  const handleCoverImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setCoverImageError("Image trop volumineuse (max 10 Mo).")
      return
    }
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type)) {
      setCoverImageError("Format non supporté. Utilisez JPEG, PNG, WebP ou GIF.")
      return
    }
    setCoverImageError(null)
    const reader = new FileReader()
    reader.onload = (ev) => {
      setCoverImageDataUrl(ev.target?.result as string)
    }
    // image-compression-exempt: même raison que le logo signalétique ci-dessus — image de
    // couverture du PDF, générée et consommée côté client, jamais stockée en base.
    reader.readAsDataURL(file) // image-compression-exempt: PDF client, jamais en base
  }, [])

  const handleCommentChange = useCallback((key: string, value: string) => {
    setComments((prev) => ({ ...prev, [key]: value }))
  }, [])

  // D2 — "Aperçu" : confirme les commentaires courants dans le document mémoïsé
  const handleApplyComments = useCallback(() => {
    setConfirmedComments((prev) => ({ ...prev, ...comments }))
  }, [comments])

  // Données tabulaires pour les graphiques ayant pdfLayout === 'viz+table'. Story
  // `backlog-vue-tableau-2` (D2-4) : calculées avec les filtres courants, ceux sous lesquels les
  // graphiques ont été capturés, jamais sur les données brutes seules.
  const chartTableData = useMemo<Record<string, ChartTableData>>(() => {
    if (!communeData || !speciesData) return {}
    const commune = communeData.get(code)
    if (!commune) return {}
    return construireTableauxPdf({ commune, speciesData, statsOrder: statsOrderAffiche, filters })
  }, [communeData, speciesData, statsOrderAffiche, code, filters])

  // Construit un élément PDFDocument avec les commentaires fournis en paramètre.
  // Permet au téléchargement d'utiliser les commentaires live (comments) sans passer par "Aperçu".
  const buildPdfDocElement = useCallback(
    (commentsArg: Record<string, string>) => (
      <PDFDocument
        mentionDiffusion={mentionDiffusionExport}
        nomZone={nomZone ?? code}
        typeZone={type}
        statsOrder={pdfStatsOrder}
        chartImages={chartImages}
        chartTableData={chartTableData}
        comments={commentsArg}
        statLabels={adminStatsLabels}
        coverConfig={
          includeCover
            ? {
                imageDataUrl: coverImageDataUrl ?? undefined,
                title: coverTitle,
                description: coverDescription,
              }
            : undefined
        }
        filters={filters}
        periodeDebut={periodeMin}
        periodeFin={periodeMax}
        shareUrl={shareUrl}
        hash={hash}
        qrCodeDataUrl={qrCodeDataUrl}
        dateExport={dateExport}
        bgImageDataUrl={bgImageDataUrl}
        logoDataUrl={siteLogoDataUrl}
        accentColor={accentColor}
        siteTitle={siteTitle}
        siteSubtitle={siteSubtitle}
        nbObs={ficheStats.nbObs}
        nbEspeces={ficheStats.nbEspeces}
      />
    ),
    [
      chartImages,
      mentionDiffusionExport,
      includeCover,
      coverTitle,
      coverDescription,
      coverImageDataUrl,
      nomZone,
      code,
      type,
      pdfStatsOrder,
      filters,
      periodeMin,
      periodeMax,
      shareUrl,
      hash,
      qrCodeDataUrl,
      adminStatsLabels,
      dateExport,
      bgImageDataUrl,
      siteLogoDataUrl,
      accentColor,
      siteTitle,
      siteSubtitle,
      ficheStats.nbObs,
      ficheStats.nbEspeces,
      chartTableData,
    ]
  )

  // D2 — Document PDF mémoïsé pour le PDFViewer : se régénère sur confirmedComments, pas à chaque frappe
  const pdfDoc = useMemo(
    () => buildPdfDocElement(confirmedComments),
    [buildPdfDocElement, confirmedComments]
  )

  // P6+P8+P10 — Téléchargement PDF avec catch, anchor pattern cross-browser, safeName normalisé
  const handleDownloadPDF = useCallback(async () => {
    setPdfDownloading(true)
    // Laisser React re-rendre le spinner avant que generatePDFBlob bloque le thread
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    try {
      const blob = await generatePDFBlob(buildPdfDocElement(comments))
      const safeName = normalizeFilename(nomZone ?? code)
      const dateStr = new Date().toISOString().slice(0, 10)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `rapport-${safeName}-${dateStr}.pdf`
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      notify({ type: 'error', message: 'Erreur lors de la génération du rapport PDF' })
    } finally {
      setPdfDownloading(false)
    }
  }, [buildPdfDocElement, comments, nomZone, code, notify])

  // Téléchargement du dossier complet ZIP
  const handleDownloadZip = useCallback(async () => {
    if (!speciesData || speciesData.size === 0) return
    if (zipInProgress.current) return
    zipInProgress.current = true
    setZipLoading(true)
    try {
      const snap = world.snapshotNow()
      // Story 7-24 : recapture systématique avec ChartExportCard (header + chart + footer)
      // pour garantir cohérence ZIP ↔ PNG individuel et inclure filtres + source dans chaque PNG.
      // On n'utilise jamais le cache `chartImages` (capture pré-PDF en mode brut, sans wrapping).
      const currentChartImages = await exportChartsAsPNG(snap.statsOrderAffiche as StatsKeys[], {
        wrapInExportCard: true,
        filtersSnapshot: snap.filters,
        territoireNom: nomZone ?? code,
        territoireType: world.identity.typeLabelSingular,
        // Story `backlog-export-png-1` (AC4) : l'appelant fournit la période FILTRÉE (celle des
        // filtres capturés), comme les PNG unitaires ; le PDF et le README gardent la leur.
        ...periodeExportTerritoire(
          { periodeDebut: periodeMin, periodeFin: periodeMax },
          snap.filters,
          new Date().getFullYear(),
        ),
        orgName: siteTitle,
        mentionDiffusion: mentionDiffusionExport,
      })

      let currentMapImageDataUrl = mapImageDataUrl
      let currentCreditCarte = creditCarteFiche
      if (!currentMapImageDataUrl) {
        try {
          const live = creditCarteWorld ? await captureLiveMapWithOverlays() : null
          if (live) {
            currentMapImageDataUrl = live
            currentCreditCarte = creditCarte('affiche')
          } else {
            currentMapImageDataUrl = await captureMapImage({ type, code, facteurContour, couleurContour })
            currentCreditCarte = creditCarte('horsEcran')
          }
        } catch {
          // Carte indisponible — continuer sans
        }
      }

      const currentFicheDoc = (
        <SynthesePDFDocument
          mentionDiffusion={mentionDiffusionExport}
          nomZone={nomZone ?? code}
          typeZone={type}
          nbObs={ficheStats.nbObs}
          nbEspeces={ficheStats.nbEspeces}
          anneeRecente={ficheStats.anneeRecente}
          groupeDominant={ficheStats.groupeDominant}
          top5Especes={ficheStats.top5}
          mapImageDataUrl={currentMapImageDataUrl}
          creditCarte={currentCreditCarte}
          periodeDebut={fichePeriodeDebut}
          periodeFin={fichePeriodeFin}
          filterSummary={activeFicheFilterSummary}
          shareUrl={shareUrl}
          hash={hash}
          qrCodeDataUrl={qrCodeDataUrl}
          dateExport={dateExport}
          bgImageDataUrl={bgImageDataUrl}
          logoDataUrl={siteLogoDataUrl}
          accentColor={accentColor}
          phenoParMois={signaStats.phenoMensuelle}
          topGroupes={signaStats.topGroupes}
          groupColors={groupeColorsPDF}
        />
      )

      const zipBlob = await generateZipBlob({
        nomZone: nomZone ?? code,
        typeZone: world.identity.typeLabel,
        type,
        code,
        // L'URL du README : l'ordre BRUT, comme tout lien partagé.
        statsOrder: snap.statsOrder as StatsKeys[],
        filters: snap.filters,
        speciesData: speciesData,
        pdfDoc: buildPdfDocElement(comments),
        ficheDoc: currentFicheDoc,
        periodeDebut: periodeMin,
        periodeFin: periodeMax,
        chartImages: currentChartImages,
        productName: siteTitle,
        dataProvider,
      })

      const safeName = normalizeFilename(nomZone ?? code)
      const dateStr = new Date().toISOString().slice(0, 10)
      const dlUrl = URL.createObjectURL(zipBlob)
      const a = document.createElement('a')
      a.href = dlUrl
      a.download = `dossier-${safeName}-${dateStr}.zip`
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(dlUrl), 10000)
    } catch {
      notify({ type: 'error', message: 'Erreur lors de la génération du dossier ZIP' })
    } finally {
      zipInProgress.current = false
      setZipLoading(false)
    }
  // `world` : lu dans la closure (snapshotNow / identity). Aujourd'hui `identity` ne dérive que de
  // type/code/nomZone — déjà listés — mais un world dont l'identité vient d'ailleurs (fiche 14-2b)
  // figerait sinon le libellé du premier rendu dans le ZIP, silencieusement. Le disable ci-dessous
  // est préexistant (deps volontairement figées) et ne couvre pas cet ajout.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speciesData, mapImageDataUrl, creditCarteFiche, creditCarte, nomZone, code, type, ficheStats, periodeMin, periodeMax, shareUrl, hash, qrCodeDataUrl, dateExport, bgImageDataUrl, siteLogoDataUrl, accentColor, buildPdfDocElement, comments, world, notify, facteurContour, couleurContour])


  if (!isOpen) return null

  // Titre du BUREAU, inchangé (P7-2) : le tiret cadratin y reste, P8-4 ne vaut que pour la
  // feuille (F6 de backlog-smartphone-3).
  const title = nomZone ? `Partager / Exporter — ${nomZone}` : 'Partager / Exporter'

  /* Périmètre — ce segmented n'appartient PAS qu'à l'onglet Partager : `shareMode` gouverne
     `computeActiveSpeciesData` (`ShareContext.tsx:111`), donc le périmètre des exports PDF / Fiche
     synthèse aussi. Il reste rendu par le tronc pour PDF / Fiche synthèse (le supprimer priverait
     ces onglets du choix filtré/entier).
     Il est MASQUÉ sur DEUX onglets : « Partager » (qui rend le sien à l'Étage 0) et, depuis 14-12
     (D3), « Données » (qui rend le sien entre son bandeau récap et sa grille de formats). Le laisser
     ici empilerait deux segmenteds pilotant le même `shareMode`, ce que l'AC2 (« 3 contrôles
     actionnables… rien d'autre ») et le §4ter (« un objet, un endroit, un moment ») interdisent.
     Sur le bureau, il vit dans l'en-tête à côté du titre ; en feuille, il descend en tête du corps
     qui défile (backlog-smartphone-3, D3), mêmes gates : l'en-tête de feuille ne porte que titre
     et X. */
  const scopeTronc =
    activeTab !== 'partager' && activeTab !== 'donnees' ? (
      <ScopeSegmented
        labels={scopeLabels}
        value={shareMode}
        onChange={setShareMode}
        filteredDisabled={!hasActiveFilters}
      />
    ) : null
  const corps = (
    <>
      {/* Filtres actifs */}
      {/* Revirement daté (backlog-smartphone-3, D4) : 28-3.5 bornait ce bandeau sous `petit`
          (`max-h-20` + son propre défilement), parce qu'il se prenait sur un contenu à hauteur
          comptée. En feuille plein écran, il vit DANS le corps qui défile : il prend sa hauteur
          naturelle, et huit filtres poussent simplement le contenu plus bas, sans second
          ascenseur. Au bureau, il n'a jamais été borné.
          Il reste un CONTRÔLE côté territoire (la croix retire le filtre) ;
          côté fiche, `ficheShareWorld` ne fournit pas `removeFilter` et la croix n'existe pas
          — décision 14-2b/D4. La règle est donc PAR SURFACE, jamais globale. */}
      {shareMode === 'filtered' && hasActiveFilters && (
        <div
          data-testid="share-filtres-actifs"
          className="flex flex-wrap items-center gap-1.5 px-6 py-2 border-b border-green-900/10 shrink-0 bg-white/20"
        >
          <span className="text-xs font-medium text-gray-500 mr-1">Filtres :</span>
          {Object.entries(filters)
            .filter(([key, val]) => key !== 'activeFilters' && key !== 'excludeIncompleteYear' && key !== 'viewPresent' && val !== null)
            .map(([key, value], index, arr) => {
              const ratio = arr.length === 1 ? 0.5 : index / (arr.length - 1)
              const primaryPct = Math.round((1 - ratio) * 100)
              return (
                <div
                  key={key}
                  className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-0.5 text-xs text-white"
                  style={{ background: `color-mix(in srgb, var(--color-primary) ${primaryPct}%, var(--color-accent))`, opacity: 0.9 }}
                >
                  <span className="font-medium">
                    {FILTER_LABELS[key] || key}:
                  </span>
                  <span className="opacity-90">{formatFilterValue(key, value)}</span>
                  {/* Croix rendue seulement si le monde sait retirer un filtre : un world sans
                      `removeFilter` (fiche, 14-2b) affiche des pastilles en lecture seule plutôt
                      qu'un bouton mort. Contrat `ShareWorld.removeFilter?` (shareWorld.ts). */}
                  {removeFilter && (
                    <button
                      onClick={() => removeFilter(key as keyof typeof filters)}
                      aria-label={`Retirer le filtre ${FILTER_LABELS[key] || key}`}
                      /* 28-3.5 (D11) — 11 × 11 px mesurés. `CIBLE_TACTILE_GROUPEE` (24) et non
                         `ISOLEE` (44) : la croix vit DANS une pastille, au sein d'une rangée
                         dense — l'exception « inline / groupe » de WCAG 2.5.8.
                         ⛔ Et pas `CIBLE_TACTILE_ETENDUE` (zone en pseudo-élément), dont la
                         docstring pose une condition que ce bandeau ne tient pas : « aucun ancêtre
                         `overflow-hidden` », or il vit dans un conteneur qui défile (le corps de
                         la feuille, ou le panneau `overflow-hidden` du bureau). La zone serait
                         rognée, donc la cible serait un mensonge. */
                      className={`${CIBLE_TACTILE_GROUPEE} -mr-1 ml-0.5 inline-flex items-center justify-center text-white/80 hover:text-white transition-colors`}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )
            })}
        </div>
      )}

      {/* Onglets.
          backlog-smartphone-3 (P8-5, D4) — en feuille, la barre est le SEUL élément collant :
          `sticky top-0` dans le corps qui défile, au-dessus du contenu (`z-20`), sur un fond
          OPAQUE (le dégradé de la feuille) et ⛔ sans `backdrop-filter` (un filtre ferait d'elle
          le bloc conteneur de descendants `fixed`, et sur iOS il coûte à chaque image). */}
      <div
        ref={enFeuille ? barreOngletsRef : undefined}
        className={`shrink-0 ${enFeuille ? 'sidebar-overlay-solid sticky top-0 z-20 border-0' : 'relative'}`}
      >
        <div className="flex flex-row border-b border-green-900/10 overflow-x-auto sm:overflow-visible">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`relative px-5 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-all -mb-px ${
                activeTab === tab.id
                  ? 'text-gradient bg-white/40'
                  : 'text-(--color-accent-ink-site) opacity-70 hover:opacity-100 hover:bg-white/30'
              }`}
            >
              {tab.label}
              {/* Badge « Bêta » — lu dans une constante STATIQUE du code (D11), jamais dans
                  la valeur résolue : un onglet rendu ici EST forcément activé (le gate vit
                  en amont, dans l'adaptateur de surface), donc l'interroger serait une
                  tautologie — et ferait entrer la config des features en test dans le
                  tronc, ce que D3 interdit. Périphrase volontaire : le grep de garde de
                  l'AC6 doit rester vide sur ce fichier. */}
              {TAB_BETA_FLAG[tab.id] && <BetaBadge className="ml-1.5 align-middle" />}
              {activeTab === tab.id && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-0.5"
                  style={{ background: 'linear-gradient(90deg, var(--color-accent), var(--color-primary))' }}
                />
              )}
            </button>
          ))}
        </div>
        {/* Indicateur gradient côté droit — visible uniquement sur mobile */}
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-linear-to-l from-white/80 to-transparent sm:hidden" />
      </div>

      {/* Contenu des onglets.
          Bureau, 14-9 (D1) — `min-h-0` : ce nœud est enfant du conteneur `h-[90dvh] flex flex-col` ;
          sans lui, `min-height: auto` l'empêche de rétrécir sous la hauteur de son contenu, il
          grandit et déborde (l'`overflow-hidden rounded-[24px]` du conteneur clippe alors les
          arrondis et les étages hors viewport). Maillon COMMUN aux 4 onglets (D5) — ne pas défaire.
          Feuille, backlog-smartphone-3 (D4) — ni `min-h-0` ni `overflow-hidden` : ce nœud prend la
          hauteur de son contenu dans le corps qui défile (`flex-1` le laisse remplir l'écran
          quand le contenu est court, l'état vide compris). `data-testid` : cliquet du garde 14-9. */}
      <div
        data-testid="share-tab-content"
        className={`flex flex-1 p-6 gap-4 ${enFeuille ? '' : 'min-h-0 overflow-hidden'}`}
      >
        {TABS.length === 0 && (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-sm text-gray-500 text-center">
              Aucun mode de partage disponible.<br />
              Contactez l&rsquo;administrateur du site.
            </p>
          </div>
        )}

          {/* backlog-smartphone-3 (D4) — en feuille (sous 1024 px), les colonnes empilées ne
              défilent plus seules et le conteneur n'est plus `overflow-hidden` : tout descend
              dans le corps de la feuille. L'aperçu, qui prenait `height="100%"` d'un parent à
              hauteur comptée, reçoit une hauteur explicite (`APERCU_PDF_FEUILLE`).
              28-3.5 (D13, F3) — sous `petit`, les colonnes 40/60 s'EMPILENT : contrôles
              d'abord, aperçu ensuite. Mesuré le 2026-09-06 à 390 px avec `BETA_PDF=1` : la
              colonne de contrôles fait **123,2 px** et l'aperçu **168,8 px** (parent 308) ;
              côté Fiche synthèse, 110,6 et 165,4. Le cadrage estimait 143 / 215 : c'est pire
              que ce qu'il croyait.
              ⛔ **Invisible sur l'instance** — ces deux onglets sont bêta, donc OFF par défaut
              (`TAB_BETA_FLAG`, fail-safe OFF, INV-001). C'est le seul endroit du fichier où le
              mobile est catastrophique, et celui qu'aucune mesure d'instance ne peut voir : il
              se mesure en local avec `BETA_PDF=1 BETA_FICHE_SYNTHESE=1`, et se prouve
              unitairement. ⚠️ Ne pas croire un E2E vert sur cette branche (le serveur E2E est
              nu) — même précédent que le shim `share_menu` et `default_world`.
              Les trois autres conteneurs (Synthèse A4, Terrain A5, Signalétique A3) portent le
              même fork ; c'est un changement de PLACEMENT, donc licite sous D2. */}
        {/* ─── Onglet PDF ─── */}
        {activeTab === 'pdf' && allowedTabs.includes('pdf') && (
          <div className={`flex flex-1 gap-4 ${enFeuille ? 'flex-col' : 'flex-row overflow-hidden'}`}>
            {/* Panneau gauche — Configuration (40%) */}
            <div className={`${enFeuille ? 'w-full' : 'w-2/5'} flex flex-col gap-3`}>
              <div className={`flex-1 flex flex-col gap-4 ${enFeuille ? '' : 'overflow-y-auto pr-2'}`}>
                {/* AC8 — l'onglet est rendu, donc la beta est activée : on le dit ici plutôt
                    que derrière un bandeau bloquant (la feature est un choix de l'exploitant). */}
                <BetaNotice />
                <h3 className="text-sm font-medium text-gray-700">Configuration du rapport PDF</h3>

                {/* Couverture */}
                <div className="flex flex-col gap-3 p-3 rounded-xl border border-green-900/10 bg-white/50">
                  <div className="flex items-center gap-2">
                    <input
                      id="include-cover"
                      type="checkbox"
                      checked={includeCover}
                      onChange={(e) => setIncludeCover(e.target.checked)}
                      className="w-4 h-4 accent-(--color-primary)"
                    />
                    <label htmlFor="include-cover" className="text-xs text-gray-700">
                      Inclure une page de couverture
                    </label>
                  </div>

                  {includeCover && (
                    <div className="flex flex-col gap-2">
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Image de couverture</label>
                        <input
                          ref={coverFileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleCoverImageUpload}
                          className="hidden"
                        />
                        <button
                          onClick={() => coverFileInputRef.current?.click()}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-500 text-xs hover:bg-white/90 transition-colors text-left"
                        >
                          {coverImageDataUrl ? "Changer l\u2019image\u2026" : "Choisir une image\u2026"}
                        </button>
                        {coverImageError && (
                          <p className="mt-1 text-xs text-red-500">{coverImageError}</p>
                        )}
                        {coverImageDataUrl && (
                          // next/image non adapté ici (base64 dynamique)
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={coverImageDataUrl}
                            alt="Aperçu couverture"
                            className="mt-2 rounded-lg h-20 w-full object-cover"
                          />
                        )}
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Titre</label>
                        <input
                          type="text"
                          value={coverTitle}
                          onChange={(e) => setCoverTitle(e.target.value)}
                          placeholder="Titre du rapport…"
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary)"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 mb-1 block">Description</label>
                        <textarea
                          value={coverDescription}
                          onChange={(e) => setCoverDescription(e.target.value)}
                          placeholder="Description du territoire…"
                          rows={3}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary) resize-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Sélection des stats + commentaires par graphique */}
                {statsOrderAffiche.length > 0 && (
                  <div className="flex flex-col gap-3">
                    <h4 className="text-xs font-medium text-gray-500">
                      Contenu du rapport
                    </h4>
                    {statsOrderAffiche.map((key) => {
                      const statDef = STATS_REGISTRY.find((s) => s.key === key)
                      // Graphiques non exportables en PDF → absents de la liste
                      if (statDef?.exportProfile?.pdfEnabled === false) return null
                      const included = !excludedPdfStats.has(key)
                      const label = adminStatsLabels[key] || statDef?.title || key
                      return (
                        <div key={key} className="flex flex-col gap-1.5">
                          {/* Story backlog-cliquables-2 : un vrai interrupteur, plus un `<label onClick>` sans input. */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={included}
                            className="flex items-center gap-2 text-left rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                            onClick={() => {
                              setExcludedPdfStats((prev) => {
                                const next = new Set(prev)
                                if (next.has(key)) next.delete(key)
                                else next.add(key)
                                return next
                              })
                            }}
                          >
                            <span aria-hidden="true" className={`relative block w-9 h-5 rounded-full transition-colors shrink-0 ${included ? 'bg-(--color-primary)' : 'bg-gray-300'}`}>
                              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${included ? 'translate-x-4' : 'translate-x-0'}`} />
                            </span>
                            <span className={`text-xs ${included ? 'text-gray-600' : 'text-gray-400'}`}>
                              {label}
                            </span>
                          </button>
                          {included && (
                            <textarea
                              value={comments[key] ?? ''}
                              onChange={(e) => handleCommentChange(key, e.target.value)}
                              placeholder="Commentaire optionnel…"
                              rows={2}
                              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white/70 text-gray-800 text-xs placeholder:text-gray-300 focus:outline-hidden focus:border-(--color-primary) resize-none"
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Bouton téléchargement — toujours visible, hors du scroll */}
              <button
                onClick={handleDownloadPDF}
                disabled={!pdfReady || pdfDownloading}
                className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-primary hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-white text-sm font-medium"
              >
                {pdfDownloading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Génération…
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Télécharger le PDF
                  </>
                )}
              </button>
            </div>

            {/* Panneau droit — Prévisualisation (60%) */}
            <div className={`${enFeuille ? APERCU_PDF_FEUILLE : 'w-3/5'} flex flex-col overflow-hidden rounded-xl border border-green-900/10 bg-white/50`}>
              {!pdfReady ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                  <Loader2 className="w-8 h-8 animate-spin" />
                  <span className="text-sm">Préparation des graphiques…</span>
                </div>
              ) : !showPdfPreview ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                  <span className="text-sm text-center px-4">L&rsquo;aperçu est disponible mais peut être long à afficher.</span>
                  <button
                    onClick={() => { handleApplyComments(); setShowPdfPreview(true); setPdfViewerLoading(true) }}
                    className="px-4 py-2 rounded-lg bg-(--color-primary) text-(--color-on-primary) text-sm hover:opacity-90 transition-opacity"
                  >
                    Voir l&rsquo;aperçu
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex flex-col overflow-hidden relative">
                  {/* Overlay spinner pendant la génération PDF (BlobProvider loading) */}
                  {pdfViewerLoading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-gray-400 bg-white/80 z-10">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <span className="text-sm">Préparation de l&rsquo;aperçu…</span>
                    </div>
                  )}
                  <div className="flex justify-end px-2 py-1 shrink-0">
                    <button
                      onClick={() => { handleApplyComments(); setPdfViewerLoading(true) }}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-gray-300 bg-white/80 hover:bg-white text-gray-500 hover:text-(--color-primary-ink-site) text-xs transition-colors"
                      title="Actualiser l'aperçu avec les commentaires courants"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Actualiser
                    </button>
                  </div>
                  <PDFBlobViewer document={pdfDoc} onLoadingChange={setPdfViewerLoading} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── Onglet Fiche synthèse ─── */}
        {activeTab === 'fiche_synthese' && allowedTabs.includes('fiche_synthese') && (
          <div className="flex flex-col flex-1 gap-0 overflow-hidden">
            <BetaNotice className="mx-2 mt-2" />
            {/* Sous-onglets Fiche A4 / Signalétique A3 (5.10) */}
            <div className="flex flex-row gap-1 px-2 pt-2 pb-0 shrink-0">
              {(['synthese', 'signaletique'] as const).map((ft) => (
                <button
                  key={ft}
                  onClick={() => setFicheType(ft)}
                  className={`px-3 py-1 text-xs rounded-t-lg border-b-2 transition-colors ${
                    ficheType === ft
                      ? 'border-(--color-primary) text-gray-800 bg-white/60 font-medium'
                      : 'border-transparent text-gray-400 hover:text-gray-700 hover:bg-white/30'
                  }`}
                >
                  {ft === 'synthese' ? 'Fiche A4' : 'Signalétique A3'}
                </button>
              ))}
            </div>

            {/* ═══ Contenu Fiche A4 ═══ */}
            {ficheType === 'synthese' && (
            <div className="flex flex-col flex-1 overflow-hidden gap-3 pt-2 px-2">
            {/* Sous-onglets Synthèse A4 / Terrain A5 */}
            <div className="flex flex-row gap-1 shrink-0">
              <button
                onClick={() => setSelectedFicheTab('synthese')}
                className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors ${
                  selectedFicheTab === 'synthese'
                    ? 'bg-gradient-primary text-(--color-on-degrade)'
                    : 'bg-white/60 text-gray-600 hover:bg-white/90 border border-green-900/10'
                }`}
              >
                Synthèse A4
              </button>
              <button
                onClick={() => setSelectedFicheTab('terrain')}
                className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors ${
                  selectedFicheTab === 'terrain'
                    ? 'bg-gradient-primary text-(--color-on-degrade)'
                    : 'bg-white/60 text-gray-600 hover:bg-white/90 border border-green-900/10'
                }`}
              >
                Terrain A5
              </button>
            </div>

            {/* ── Contenu sous-onglet Synthèse A4 ── */}
            {selectedFicheTab === 'synthese' && (
              <div className={`flex flex-1 gap-4 ${enFeuille ? 'flex-col' : 'flex-row overflow-hidden'}`}>
                {/* Panneau gauche — Informations (40%) */}
                <div className={`${enFeuille ? 'w-full' : 'w-2/5 overflow-y-auto pr-2'} flex flex-col gap-4`}>
                  <h3 className="text-sm font-medium text-gray-700">Fiche synthèse A4</h3>
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-(--color-primary-ink-site) shrink-0" />
                      <span className="text-xs text-gray-700 font-medium">Template fixe institutionnel</span>
                    </div>
                    <p className="text-xs text-gray-500">
                      Une page A4 avec chiffres clés, carte du territoire et top 5 espèces. Non configurable — destiné aux partenaires.
                    </p>
                  </div>

                  {/* Chiffres clés récapitulatifs */}
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <span className="text-xs font-medium text-gray-600">Contenu de la fiche</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="text-center p-2 rounded-lg bg-white/80">
                        <div className="text-base font-bold text-(--color-primary-ink-site)">{formatNumberFull(ficheStats.nbObs)}</div>
                        <div className="text-xs text-gray-500">observations</div>
                      </div>
                      <div className="text-center p-2 rounded-lg bg-white/80">
                        <div className="text-base font-bold text-(--color-primary-ink-site)">{formatNumberFull(ficheStats.nbEspeces)}</div>
                        <div className="text-xs text-gray-500">espèces</div>
                      </div>
                    </div>
                    <div className="text-xs text-gray-500">
                      Groupe dominant : <span className="font-medium text-gray-700">{ficheStats.groupeDominant}</span>
                    </div>
                    <div className="text-xs text-gray-500">
                      Période : <span className="font-medium text-gray-700">{periodeMin === periodeMax ? periodeMin : `${periodeMin}–${periodeMax}`}</span>
                    </div>
                  </div>

                  {/* Bouton téléchargement.
                      28-3.5 (D12, F5) — `shrink-0` : correction de SYMÉTRIE. Ce bouton vit dans
                      une colonne `overflow-y-auto` ; sans lui, il est POUSSÉ hors de vue par le
                      contenu au lieu de rester épinglé. L'onglet PDF, lui, l'a toujours eu
                      (voir plus haut) : le patron correct existait déjà dans le fichier, et les
                      trois sous-vues de Fiche synthèse l'avaient manqué. Une ligne × trois,
                      aucune composition touchée. */}
                  <button
                    onClick={handleDownloadFiche}
                    disabled={ficheLoading || ficheDownloading}
                    className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-primary text-(--color-on-degrade) text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {ficheLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Chargement de la carte…
                      </>
                    ) : ficheDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Génération du PDF…
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Télécharger la fiche PDF
                      </>
                    )}
                  </button>
                </div>

                {/* Panneau droit — Prévisualisation (60%) */}
                <div className={`${enFeuille ? APERCU_PDF_FEUILLE : 'w-3/5'} flex flex-col overflow-hidden rounded-xl border border-green-900/10 bg-white/50`}>
                  {ficheLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <span className="text-sm">Chargement de la carte…</span>
                    </div>
                  ) : !showFichePreview ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <span className="text-sm text-center px-4">L&rsquo;aperçu est disponible mais peut être long à afficher.</span>
                      <button
                        onClick={() => setShowFichePreview(true)}
                        className="px-4 py-2 rounded-lg bg-(--color-primary) text-(--color-on-primary) text-sm hover:opacity-90 transition-opacity"
                      >
                        Voir l&rsquo;aperçu
                      </button>
                    </div>
                  ) : (
                    <PDFViewer width="100%" height="100%" showToolbar={false}>
                      {ficheDoc}
                    </PDFViewer>
                  )}
                </div>
              </div>
            )}

            {/* ── Contenu sous-onglet Terrain A5 ── */}
            {selectedFicheTab === 'terrain' && (
              <div className={`flex flex-1 gap-4 ${enFeuille ? 'flex-col' : 'flex-row overflow-hidden'}`}>
                {/* Panneau gauche — Configuration (40%) */}
                <div className={`${enFeuille ? 'w-full' : 'w-2/5 overflow-y-auto pr-2'} flex flex-col gap-4`}>
                  <h3 className="text-sm font-medium text-gray-700">Fiche terrain A5</h3>
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-(--color-primary-ink-site) shrink-0" />
                      <span className="text-xs text-gray-700 font-medium">Format recto-verso A5</span>
                    </div>
                    <p className="text-xs text-gray-500">
                      Fiche de terrain 2 pages A5 : top espèces du mois + phénologie. Idéale pour les sorties scolaires.
                    </p>
                    <p className="text-xs text-gray-400">
                      Mois courant détecté : <span className="font-medium text-gray-600">
                        {['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'][(terrainStats?.moisCourant ?? 1) - 1]}
                      </span>
                    </p>
                  </div>

                  {/* Mode pédagogique */}
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <span className="text-xs font-medium text-gray-600">Mode pédagogique</span>
                    <p className="text-xs text-gray-500">Cocher les champs à masquer — les élèves devinent les réponses.</p>
                    {[
                      { key: 'nb_especes', label: "Nombre d'espèces" },
                      { key: 'groupe_dominant', label: 'Groupe dominant' },
                      { key: 'periode_pic', label: 'Période de pic' },
                      { key: 'nb_obs', label: "Nombre d'observations" },
                    ].map(({ key, label }) => (
                      <label key={key} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pedagogiqueFields.includes(key)}
                          onChange={() =>
                            setPedagogiqueFields((prev) =>
                              prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                            )
                          }
                          className="w-4 h-4 accent-(--color-primary)"
                        />
                        <span className="text-xs text-gray-700">{label}</span>
                      </label>
                    ))}
                  </div>

                  {/* Bouton téléchargement terrain */}
                  <button
                    onClick={handleDownloadTerrain}
                    disabled={ficheLoading || terrainDownloading || !ficheStats.nbEspeces}
                    className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-primary text-(--color-on-degrade) text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {ficheLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Chargement de la carte…
                      </>
                    ) : terrainDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Génération du PDF…
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Télécharger la fiche terrain PDF
                      </>
                    )}
                  </button>
                </div>

                {/* Panneau droit — Prévisualisation (60%) */}
                <div className={`${enFeuille ? APERCU_PDF_FEUILLE : 'w-3/5'} flex flex-col overflow-hidden rounded-xl border border-green-900/10 bg-white/50`}>
                  {ficheLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <span className="text-sm">Chargement de la carte…</span>
                    </div>
                  ) : !terrainDoc ? (
                    <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
                      Données insuffisantes pour générer la fiche terrain.
                    </div>
                  ) : !showTerrainPreview ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <span className="text-sm text-center px-4">L&rsquo;aperçu est disponible mais peut être long à afficher.</span>
                      <button
                        onClick={() => setShowTerrainPreview(true)}
                        className="px-4 py-2 rounded-lg bg-(--color-primary) text-(--color-on-primary) text-sm hover:opacity-90 transition-opacity"
                      >
                        Voir l&rsquo;aperçu
                      </button>
                    </div>
                  ) : (
                    <PDFViewer width="100%" height="100%" showToolbar={false}>
                      {terrainDoc}
                    </PDFViewer>
                  )}
                </div>
              </div>
            )}
            </div>
            )} {/* fin ficheType === 'synthese' */}

            {/* ═══ Contenu Signalétique A3 ═══ */}
            {ficheType === 'signaletique' && (
              <div className={`flex flex-1 gap-4 p-2 ${enFeuille ? 'flex-col' : 'flex-row overflow-hidden'}`}>
                {/* Panneau gauche — Configuration */}
                <div className={`${enFeuille ? 'w-full' : 'w-2/5 overflow-y-auto pr-2'} flex flex-col gap-4`}>
                  <h3 className="text-sm font-medium text-gray-700">Signalétique A3 paysage</h3>
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-(--color-primary-ink-site) shrink-0" />
                      <span className="text-xs text-gray-700 font-medium">Panneau / kakémono A3</span>
                    </div>
                    <p className="text-xs text-gray-500">
                      Format A3 paysage prêt à imprimer : grande carte, chiffres clés, groupes et phénologie. Idéal pour les panneaux terrain.
                    </p>
                  </div>

                  {/* Upload logo optionnel */}
                  <div className="flex flex-col gap-2 p-3 rounded-xl border border-green-900/10 bg-white/50">
                    <span className="text-xs font-medium text-gray-600">Logo optionnel (PNG/JPEG)</span>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white/70 hover:bg-white/90 text-xs text-gray-700 transition-colors">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleSignaLogoUpload}
                          className="hidden"
                        />
                        {signaLogoDataUrl ? 'Changer le logo…' : 'Choisir un logo…'}
                      </label>
                      {signaLogoDataUrl && (
                        <button
                          onClick={() => { setSignaLogoDataUrl(null); setSignaLogoError(null) }}
                          className="text-xs text-red-500 hover:text-red-700 transition-colors"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                    {signaLogoError && (
                      <p className="text-xs text-red-500">{signaLogoError}</p>
                    )}
                    {signaLogoDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={signaLogoDataUrl}
                        alt="Aperçu logo"
                        className="mt-1 rounded"
                        style={{ maxHeight: 48, maxWidth: '100%', objectFit: 'contain' }}
                      />
                    )}
                  </div>

                  {/* Bouton téléchargement */}
                  <button
                    onClick={handleDownloadSignaletique}
                    disabled={signaLoading || signaDownloading}
                    className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-primary text-(--color-on-degrade) text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {signaLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Chargement de la carte A3…
                      </>
                    ) : signaDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Génération du PDF…
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Télécharger la signalétique A3
                      </>
                    )}
                  </button>
                </div>

                {/* Panneau droit — Prévisualisation */}
                <div className={`${enFeuille ? APERCU_PDF_FEUILLE : 'w-3/5'} flex flex-col overflow-hidden rounded-xl border border-green-900/10 bg-white/50`}>
                  {signaLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <span className="text-sm">Chargement de la carte A3…</span>
                    </div>
                  ) : !showSignaPreview ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                      <span className="text-sm text-center px-4">L&rsquo;aperçu est disponible mais peut être long à afficher.</span>
                      <button
                        onClick={() => setShowSignaPreview(true)}
                        className="px-4 py-2 rounded-lg bg-(--color-primary) text-(--color-on-primary) text-sm hover:opacity-90 transition-opacity"
                      >
                        Voir l&rsquo;aperçu
                      </button>
                    </div>
                  ) : (
                    <PDFViewer width="100%" height="100%" showToolbar={false}>
                      {signaDoc}
                    </PDFViewer>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Onglet Partager (fusion 14-3) ─── */}
        {/* Fail-open `partage || lien` : miroir exact du filtre de `TABS` (D2). Sans lui, un
            tenant ayant coupé `partage` mais gardé `lien` verrait l'onglet dans la barre et un
            contenu vide en dessous. */}
        {activeTab === 'partager' && allowedTabs.includes('partager') && (
          <PartagerTab
            enrichedUrl={enrichedUrl}
            tiptapCharCount={tiptapCharCount}
            tiptapContent={tiptapContent}
            onContentChange={(content, charCount) => {
              setTiptapContent(content)
              setTiptapCharCount(charCount)
            }}
            shareOptions={shareOptions}
            onShareOptionsChange={setShareOptions}
            citationAuthor={citationAuthor}
            siteLabel={badgeSiteLabel}
            filterSummary={badgeFilterSummary}
            enFeuille={enFeuille}
          />
        )}

        {/* ─── Onglet Données ─── */}
        {activeTab === 'donnees' && allowedTabs.includes('donnees') && (
          <DonneesTab
            speciesData={activeSpeciesData}
            nomZone={nomZone ?? code}
            typeZone={type}
            periodeDebut={periodeMin}
            periodeFin={periodeMax}
            type={type}
            code={code}
            onDownloadZip={handleDownloadZip}
            zipLoading={zipLoading}
            dataProvider={dataProvider}
            enFeuille={enFeuille}
          />
        )}
      </div>

    </>
  )


  /* ─── Pied de feuille (28-3.5 D12, rendu sobre par backlog-smartphone-3 D7) ──────────────
     « Fermer », en plus du X de l'en-tête, pour le pouce (P8-2 : exception assumée à P5-1 pour
     cette feuille). Rendu en feuille seulement, donc sous 1024 px, tablette comprise.
     ⛔ SOBRE : ni `bg-gradient-primary` ni texte blanc (P8-2, garde R2 de
     `enteteFeuilleCablage.test.ts`) ; fond clair, bordure, encre du thème, 44 px.
     ⚠️ Il porte « Fermer » NU, sans compteur : l'onglet « Données » a QUATRE actions et en épingler
     une serait arbitraire (leçon 3 de 28-3.3).
     ⚠️ La réserve `env(safe-area-inset-bottom)` est EXACTEMENT INERTE sans le
     `viewportFit: 'cover'` de 28-1.6 (`app/layout.tsx`) : verte en CI, fausse sur l'appareil.
     Les deux moitiés ne se séparent jamais (`zonesSures.28-1-6.test.ts`). */
  const pied = enFeuille ? (
    <div
      data-testid="share-sheet-footer"
      className="flex shrink-0 items-center justify-end border-t border-green-900/10 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        onClick={onClose}
        className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/10 bg-white/80 px-5 text-sm font-medium text-(--color-accent-ink-site) transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-1"
      >
        Fermer
      </button>
    </div>
  ) : null

  // R7 AC5 : FocusLock pour piéger le focus dans la modale (Tab cyclique audit `08` §1.2).
  // returnFocus rend le focus à l'élément déclencheur (bouton Partager) après fermeture.
  if (enFeuille) {
    /* FEUILLE PLEIN ÉCRAN (backlog-smartphone-3, D2). La racine `role="dialog"` EST la feuille :
       ni voile flouté, ni `items-end`, ni coins arrondis. Elle couvre le viewport, rien de la
       page ne se voit au-dessus (le défaut d'une capture sur iPhone).
       ⛔ Plus de tap hors feuille (D7 de 28-3.5, F4) : la feuille couvre l'overlay, il n'y a
       plus de « hors feuille » à toucher. On sort par le X, par le pied ou par Escape.
       ⛔ `dvh`, jamais `vh` (R5, cliquet 28-1.5).
       ⛔ Aucune réserve haute de zone sûre ici : elle vit sur la rangée de `EnteteFeuille` (sa
       D3), la poser aussi sur la racine la compterait deux fois.
       Le nom accessible est le texte visible : titre « Partager » et sous-titre (D3). */
    return (
      <FocusLock returnFocus>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={nomZone ? `${idEntete}-titre ${idEntete}-sous-titre` : `${idEntete}-titre`}
        /* `border-0` : la bordure de `sidebar-overlay-solid` n'a pas de sens en plein écran, et
           l'écran suivant (`absolute inset-0`, boîte de remplissage) en serait inset de 1 px. */
        className="sidebar-overlay-solid fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-hidden border-0"
      >
        {/* L'écran suivant des tiroirs (P6-1, D6) : le fournisseur entoure en-tête, corps et pied,
            qui deviennent `inert` pendant qu'un écran est ouvert, et l'écran couvre toute la
            feuille (`absolute inset-0` dans cette racine `fixed`), dans ce même `FocusLock`. */}
        <FeuilleEcranSuivant inscrireRetour={empilerEscape}>
        <EnteteFeuille
          titre="Partager"
          sousTitre={nomZone}
          idTitre={`${idEntete}-titre`}
          idSousTitre={`${idEntete}-sous-titre`}
          /* « Fermer LE PARTAGE », pas « Fermer » : le pied porte « Fermer », deux contrôles du
             même dialog ne portent pas le même nom accessible (28-3.5). */
          etiquetteFermer="Fermer le partage"
          onFermer={onClose}
        />
        {/* LE SEUL SCROLLER de la feuille (backlog-smartphone-3, D4, F1). Il contient, dans
            l'ordre, le périmètre des onglets bêta, la rangée Filtres, la barre d'onglets (seul
            élément collant) et le contenu de l'onglet : tout défile sur le même plan (P8-1).
            ⛔ Pas `partager-body` : rangée Filtres et onglets sont au-dessus de lui, ils ne
            défileraient pas avec le contenu. `partager-body` reste le scroller du BUREAU.
            `overscroll-contain` tient lieu de verrou : pas de scroll-lock (D7 de 28-3.3), la page
            derrière ne défile pas quand ce corps arrive en butée. Le corps s'arrête au-dessus du
            pied : le dernier tiroir n'est jamais masqué par lui. */}
        <div
          ref={corpsFeuilleRef}
          data-testid="share-feuille-corps"
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          {scopeTronc && (
            <div data-testid="share-feuille-scope" className="shrink-0 px-6 pt-3 pb-1">
              {scopeTronc}
            </div>
          )}
          {corps}
        </div>
        {pied}
        </FeuilleEcranSuivant>
      </div>
      </FocusLock>
    )
  }

  return (
    <FocusLock returnFocus>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md bg-white/20"
    >
      <div className="sidebar-overlay-solid w-full max-w-6xl h-[90dvh] flex flex-col overflow-hidden rounded-[24px] shadow-2xl">
        <div data-testid="share-modal-header" className="flex items-center justify-between px-6 py-4 border-b border-green-900/10 shrink-0">
          <div className="flex min-w-0 items-center gap-4">
            <h2 className="text-lg font-semibold text-gradient" title={title}>{title}</h2>
            {scopeTronc && <div className="shrink-0">{scopeTronc}</div>}
          </div>
          {/* 28-3.5 (D11) — plancher WCAG 2.5.5 posé au bureau aussi : une cible atteignable
              n'est pas un confort mobile.
              ⚠️ `inline-flex items-center justify-center` obligatoire avec `CIBLE_TACTILE_ISOLEE`
              (min-*, donc plancher) : sans centrage, la boîte grandit et le glyphe reste dans un
              coin. Nom « Fermer le partage », le même qu'en feuille. */}
          <button
            onClick={onClose}
            aria-label="Fermer le partage"
            className={`${CIBLE_TACTILE_ISOLEE} inline-flex shrink-0 items-center justify-center rounded-lg hover:bg-black/5 transition-colors text-gray-400 hover:text-gray-700`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {corps}
      </div>
    </div>
    </FocusLock>
  )
}

/**
 * Point d'entrée public — signature inchangée. Stratégie A (parité 14-2a) : si aucun
 * `ShareWorld` n'est présent dans l'arbre (cas territoire nominal + tests existants),
 * s'auto-enveloppe dans un `TerritoireShareProvider`. Une surface qui fournit déjà son
 * propre provider (fiche, 14-2b) rend directement le tronc.
 */
export default function ShareExportModal(props: ShareExportModalProps) {
  const hasWorld = useHasShareWorld()
  if (hasWorld) {
    return <ShareExportModalTrunk {...props} />
  }
  return (
    <TerritoireShareProvider type={props.type} code={props.code} nomZone={props.nomZone} isOpen={props.isOpen}>
      <ShareExportModalTrunk {...props} />
    </TerritoireShareProvider>
  )
}
