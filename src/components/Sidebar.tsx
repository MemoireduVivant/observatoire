// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useLayoutEffect, useState, useRef, useMemo, useId, useCallback } from 'react'
import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES (le décor du prospect doit survivre
// au clic). Hors instance de démonstration, `usePreviewHref()` est l'identité.
import { usePreviewHref } from '@/components/PreviewProvider'
import { Home, Search, Map as MapIcon, Globe, LandPlot, TreePine, Trees, Shield, Building2, LayoutGrid } from 'lucide-react'
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * `useLayoutEffect` côté navigateur, `useEffect` au rendu serveur.
 *
 * `HomePageClient` (et donc `Sidebar`) est un Client Component SANS `ssr: false` : il
 * est bien rendu sur le serveur, où `useLayoutEffect` émet l'avertissement React
 * « useLayoutEffect does nothing on the server ». La mesure de `scrollMargin` DOIT
 * pourtant être un layout effect côté client — un `useEffect` la ferait après le
 * paint, laissant une frame de liste positionnée avec une marge nulle.
 *
 * Le ternaire est évalué une fois au chargement du module : la règle des hooks est
 * respectée, l'identité du hook ne change jamais dans une même exécution.
 */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const ICON_MAP: Record<string, LucideIcon> = {
  Home,        // com
  LandPlot,    // znieff
  TreePine,    // ens
  Trees,       // pnr
  Shield,      // rnn
  Building2,   // epci
  LayoutGrid,  // mailles
}
const getZoneIcon = (iconName: string | undefined): LucideIcon =>
  (iconName && ICON_MAP[iconName]) ? ICON_MAP[iconName] : LandPlot
import { useAppStore } from '../store/useAppStore'
import { loadTerritoireStats } from '../utils/csvLoader'
import type { TerritoireStats } from '../utils/csvLoader'
import { libelleType, trouverType, typesProposes, typesTerritoireStatuQuo } from '../lib/typesTerritoire'
import { useVirtualizer } from '@tanstack/react-virtual'
import ZoneRow, { ZONE_ROW_HEIGHT } from './sidebar/ZoneRow'
import ToggleSwitch from './ToggleSwitch'
import TerritoireSelector from './TerritoireSelector'
import ChoroplethSection from './ChoroplethSection'
import CollapsibleSidebarCard from './CollapsibleSidebarCard'
import CustomSelect from './CustomSelect'
import { useAvailableBasemaps } from '../hooks/useAvailableBasemaps'
import { fondPorteBatiments3d } from '../lib/basemapConfig'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { closeWatcherDisponible, useFermetureFeuille } from '../hooks/useFermetureFeuille'
import { isCouchesPanelVisible, renderableBlocks, resolveLayersConfig, type LayerBlockId } from '../lib/layersConfig'
import { isTerrainAvailable, reliefAPlat } from '../lib/terrainSource'
import { Spinner } from '@/components/ui/Spinner'
import { useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'

interface SidebarProps {
  subHeader?: ReactNode
  /** Rognage et marge basse de la racine, choisis par le call-site. Le bureau passe
   *  `overflow-x-clip` : sa marge basse appartient au seul conteneur externe de l'accueil, et
   *  l'ombre de la dernière carte y descend. Le tiroir mobile passe `overflow-hidden pb-3`,
   *  les classes que la racine portait pour tous avant ce changement. */
  className?: string
  /**
   * Empreinte du réglage des zones montrées autour du territoire (story `backlog-territoires-6`),
   * lue côté serveur par la page d'accueil : la liste et la recherche ne proposent alors que les
   * zones montrées. Absente (aucune emprise publiée) : la liste entière, comme avant.
   */
  empreinteZonesAccueil?: string | null
  /** L'accueil montre aussi les zones sans observation (story `backlog-zones-vides-2-communes`). */
  zonesVidesAccueil?: boolean
}

export default function Sidebar({ subHeader, className = '', empreinteZonesAccueil = null, zonesVidesAccueil = false }: SidebarProps = {}) {
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  // Le contenant décide (P6-2 de backlog-smartphone-5) : dans le menu mobile, la Sidebar est dans
  // une feuille plein écran, et ses listes y sont des lignes. ⛔ Aucun `useGabarit` ici.
  const enFeuille = useEcranSuivant() !== null
  const {
    selectedCommune,
    setSelectedCommune,
    selectedZone,
    setSelectedZone,
    showCommunes,
    setShowCommunes,
    show3D,
    setShow3D,
    terrain3d,
    setTerrain3D,
    mapStyle,
    setMapStyle,
    setCommuneData,
    activeTerritoireType,
    setActiveTerritoireType,
    typesTerritoire,
    adminBasemapsConfig,
    layersConfig,
  } = useAppStore()

  // Composition du panneau « Couches » (story backlog-couches-composition-admin).
  // ⚠️ `?? resolveLayersConfig(undefined)` : tant que le bootstrap n'a pas parlé, on rend le
  // STATU QUO — pas un panneau vide. Le repli d'un fail-open n'est ici ni « permissif »
  // (`getAppMode` ⇒ `'dual'`) ni « OFF » (`resolveBetaFeatures`) : c'est « exactement comme
  // avant » (ADR-03). Une instance vierge ne doit percevoir AUCUNE différence.
  const layers = useMemo(() => layersConfig ?? resolveLayersConfig(undefined), [layersConfig])

  // ⚠️ `activePanel` a été SUPPRIMÉ par 25-5, et avec lui `closeSubPanel`, `isMobile`
  // et l'overlay mobile plein écran : la card « Couches » n'a plus de sous-panneau qui
  // remplace son contenu, tout est rendu INLINE dans sa zone dépliable (ADR-25-03).
  // Ne pas le réintroduire sous un autre nom (`showChoropleth: boolean`, un état de
  // sous-panneau qui REMPLACE le contenu d'une card…) : `expandedCard` reste le SEUL
  // état de présentation de ce composant, et il ne gouverne que le dépli des deux cards.
  //
  // ⚠️ RÉÉCRIT par 25-7 (D2) : ce commentaire interdisait aussi « un troisième membre
  // dans l'union `expandedCard` ». Ce membre existe désormais (`'communes'`), et
  // l'interdit n'est PAS contourné — il est précisé. Ce qu'il visait, c'est la
  // résurrection d'`activePanel` : un état qui fait AUTRE CHOSE que du dépli.
  // `'communes'` ne fait que ça — il nomme la card dépliée par défaut, là où `null`
  // nommait « aucune ». La phrase « il ne gouverne que le dépli des deux cards » reste
  // vraie mot pour mot. Le test d'admission n'est donc pas « combien de membres ? »
  // mais « ce membre gouverne-t-il autre chose que du dépli ? » — `showChoropleth:
  // boolean` échouait à ce test, `'communes'` le passe.

  // Fonds de plan disponibles, dérivés de la config admin (cf. useAvailableBasemaps).
  const availableBasemaps = useAvailableBasemaps()
  // Le fond affiché dessine-t-il des bâtiments 3D ? (story backlog-fonds-libres-10, AC5)
  const batiments3dPossibles = fondPorteBatiments3d(mapStyle)

  /**
   * Blocs autorisés par le tenant mais qui, ICI, ne rendraient rien.
   *
   * ⚠️ `basemaps` a une SECONDE condition, et elle est externe à `layers_config` : « au moins
   * deux fonds de plan activés » (AC11 — proposer un choix entre un seul élément n'est pas un
   * choix). Le noyau pur ne peut pas la connaître, donc c'est ici qu'elle se déclare — et non
   * en `&&` ré-inliné au rendu, comme c'était le cas avant la 2ᵉ revue adverse. Ce `&&` faisait
   * deux vérités : `isCouchesPanelVisible` répondait `true` pour un tenant à un seul fond qui
   * ne gardait que `['basemaps']`, et l'encart était rendu avec un en-tête `aria-expanded`
   * dépliant un panneau vide — exactement la card qu'ADR-06 interdit, atteinte par une autre
   * porte que l'enfant orphelin.
   */
  const blocsSupprimes = useMemo<LayerBlockId[]>(
    () => [
      ...(availableBasemaps.length > 1 ? [] : ['basemaps' as const]),
      // ⚠️ TROISIÈME porte du même cul-de-sac (story `backlog-carte-terrain-3d`, D4) : un
      // tenant SANS source d'altitude ne peut pas servir de MNT — lui proposer l'interrupteur
      // donnerait une carte qui casse au clic.
      // La condition est EXTERNE à `layers_config`, donc elle se déclare ici, exactement comme
      // celle de `basemaps` — et surtout PAS en `&&` au rendu : le noyau resterait aveugle, et
      // un tenant qui ne garde que ce bloc obtiendrait l'encart à en-tête dépliable et à
      // contenu vide qu'ADR-06 interdit. Un seul prédicat décide, pour l'encart ET son contenu.
      // La condition est « une source d'altitude est résolue » (story backlog-fonds-libres-8) :
      // le choix de l'admin (`layers.relief`), ou le défaut d'usine qui suit la clé MapTiler.
      ...(isTerrainAvailable(layers.relief) ? [] : ['terrain3d' as const]),
    ],
    [availableBasemaps.length, layers.relief],
  )
  /**
   * ⚠️ Le prédicat de rendu est `renderableBlocks`, PAS `layers.blocks.includes` : le second
   * ignore l'orphelinat (ADR-05) comme les conditions externes, et servirait donc un bloc que
   * personne ne monte. Une seule fonction décide, pour l'encart ET pour son contenu.
   */
  const blocsRendables = useMemo(() => renderableBlocks(layers, blocsSupprimes), [layers, blocsSupprimes])
  const bloc = useCallback((id: LayerBlockId) => blocsRendables.includes(id), [blocsRendables])
  // ⚠️ ADR-06 : `enabled: true` + zéro bloc RENDABLE ⇒ AUCUN encart, jamais une card à titre
  // et à vide. Résolu par la fonction PARTAGÉE du noyau pur, pas par une expression
  // ré-inlinée : deux copies divergeraient, et la divergence produirait la sidebar morte
  // d'ADR-07.
  const couchesVisible = isCouchesPanelVisible(layers, blocsSupprimes)

  // Réinitialiser mapStyle si le style actuel n'est plus disponible après un changement de config admin
  useEffect(() => {
    if (availableBasemaps.length > 0 && !availableBasemaps.find(b => b.key === mapStyle)) {
      const defaultKey = adminBasemapsConfig?.default ?? availableBasemaps[0].key
      const fallback = availableBasemaps.find(b => b.key === defaultKey) ?? availableBasemaps[0]
      setMapStyle(fallback.key)
    }
  }, [availableBasemaps, mapStyle, adminBasemapsConfig, setMapStyle])

  // Story backlog-territoires-5 (D5-11) : la liste résolue serveur (types de la base compris) ;
  // non initialisée, le statu quo des 7 historiques. Le client ne lit jamais le registre.
  const types = useMemo(() => typesTerritoire ?? typesTerritoireStatuQuo(), [typesTerritoire])
  const orderedTerritoireTypes = useMemo(() => typesProposes(types).map((t) => t.key), [types])
  // Le type actif, s'il est servi (un type générique ouvert par un lien l'est même éteint, D5-2).
  const typeActif = useMemo(() => {
    const t = trouverType(activeTerritoireType, types)
    return t?.servi ? t : undefined
  }, [activeTerritoireType, types])
  // D5-9 : une grille (`mailles`, ou une grille de la base) n'a ni liste de zones ni recherche.
  const actifServi = typeActif !== undefined
  const actifGrille = typeActif?.famille === 'grille'

  const [searchQuery, setSearchQuery] = useState('')
  const [territoireZones, setTerritoireZones] = useState<TerritoireStats[] | null>(null)
  const [isLoadingZones, setIsLoadingZones] = useState(false)
  // Source unique de « quelle card de la sidebar est dépliée ». Union discriminante
  // et non deux booléens indépendants : « deux cards dépliées en même temps » n'est
  // pas un état représentable, donc il n'y a ni effect de synchronisation ni
  // garde-fou runtime à écrire — ni à tester.
  //
  // ⚠️ ACCORDÉON STRICT depuis 25-7 (D2) : `null` A DISPARU DU TYPE. « Jamais zéro
  // card ouverte » n'est donc plus une règle à tenir, c'est un état NON
  // REPRÉSENTABLE — garanti par le compilateur, pas par une garde runtime ni par un
  // test. Même figure que l'union discriminante de `CollapsibleSidebarCard`.
  //
  // Table de vérité — les trois lignes, et rien d'autre :
  //
  //   expandedCard    | card « Territoires » | overlay type | card « Couches »
  //   ----------------|----------------------|--------------|------------------
  //   'communes'      | DÉPLIÉE              | fermé        | repliée
  //   'territoire'    | DÉPLIÉE              | OUVERT       | repliée
  //   'couches'       | repliée              | fermé        | DÉPLIÉE
  //
  // ⇒ « la card Territoires est dépliée » ⟺ `expandedCard !== 'couches'`. L'overlay
  // n'est PAS une troisième card : il est rendu DANS la zone de la card Territoires,
  // qui est donc nécessairement dépliée quand il est ouvert. C'est ce qui permet à un
  // état à trois membres de rester un accordéon à DEUX cards.
  //
  // ⚠️ Corollaire ASSUMÉ : cliquer l'en-tête d'une card DÉJÀ ouverte est un NO-OP —
  // les deux `onToggle` écrivent toujours la MÊME valeur, jamais un updater à
  // bascule. L'utilisateur ne peut plus tout replier ; c'est le prix de « jamais
  // zéro », c'est le comportement normal d'un accordéon, et c'est sans conséquence :
  // la sidebar est une colonne de LARGEUR FIXE, tout replier n'a jamais agrandi la
  // carte.
  //
  // ⚠️ État LOCAL, volontairement : deux `<Sidebar />` coexistent (desktop + drawer
  // mobile, cf. HomePageClient) ; le remonter dans le store les couplerait à tort.
  //
  // ⚠️ ÉTAT BRUT (story backlog-couches-composition-admin / ADR-07). Il n'est JAMAIS lu
  // directement : tout le composant lit `expandedCard`, la valeur NORMALISÉE juste en
  // dessous. C'est le piège technique de la story, et il est mortel s'il est traité au
  // rendu — voir la note d'`expandedCard`.
  const [expandedCardBrut, setExpandedCard] = useState<'communes' | 'territoire' | 'couches'>('communes')
  /**
   * Card dépliée, NORMALISÉE par la composition du panneau (ADR-07).
   *
   * ⚠️ Le danger : la table de vérité dit « Territoires dépliée ⟺ `expandedCard !==
   * 'couches'` ». Si la card Couches disparaît (tenant qui la masque) alors que l'état vaut
   * `'couches'` — état initial restauré, clic antérieur, ou simple arrivée tardive du
   * bootstrap — alors Territoires est repliée ET **plus rien ne peut la déplier : sidebar
   * morte**, l'utilisateur n'a plus aucun contrôle.
   *
   * ⚠️ Le fix est une NORMALISATION À LA SOURCE, pas un patch au rendu : la valeur
   * `'couches'` est rendue **inatteignable** quand le panneau est masqué. Tous les lecteurs
   * en aval (`communesDepliee`, `inert`, l'overlay, les deux cards) héritent de la garantie
   * sans avoir à la connaître — y compris ceux qu'on écrira demain. Une garde posée sur
   * chaque site de lecture aurait tenu jusqu'au premier oubli. Verrouillé par AC3.
   *
   * ⚠️ Le setter (`setExpandedCard`) écrit toujours l'état BRUT : on ne « répare » pas la
   * valeur stockée. Si le tenant réexpose le panneau, l'intention de l'utilisateur est
   * intacte — même doctrine que `landingFor` (valeur stockée = intention, valeur résolue =
   * effet).
   */
  const expandedCard = !couchesVisible && expandedCardBrut === 'couches' ? 'communes' : expandedCardBrut
  /** Traduction unique de la table de vérité — ne pas la ré-inliner ailleurs. */
  const communesDepliee = expandedCard !== 'couches'
  const territoireListboxId = useId()
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  // ⚠️ Il n'y a PLUS de ref sur la card sélectionnée, et il ne faut pas en réintroduire
  // une : depuis la virtualisation, la ligne visée N'EST PAS MONTÉE quand elle est hors
  // fenêtre — exactement le cas où l'on voudrait la faire apparaître. Le geste est
  // devenu `rowVirtualizer.scrollToIndex` (cf. effect T6 plus bas).
  const prefersReducedMotion = usePrefersReducedMotion()

  // Peupler communeData pour le sélecteur mobile même si le type courant n'est pas 'com'.
  // La ref est flippée APRÈS que setCommuneData a été appelé avec succès (pas avant le fetch) :
  // si le fetch background est aborté par un switch rapide vers 'com' puis retour vers un autre
  // type avant que loadZones finisse, le prochain render re-tente jusqu'à peuplement effectif.
  // Le cas 'com' fait confiance à loadZones (cohérence : la ref est flippée au premier succès
  // de loadZones via `setCommuneData` dans cet effect).
  const didLoadCommuneDataRef = useRef(false)
  useEffect(() => {
    if (didLoadCommuneDataRef.current) return
    if (activeTerritoireType === 'com') {
      // loadZones va peupler communeData ; on ne flippe pas la ref ici — seule une écriture
      // effective de setCommuneData (quel que soit l'effect) doit la flipper.
      return
    }
    const controller = new AbortController()
    loadTerritoireStats('com', controller.signal, empreinteZonesAccueil, zonesVidesAccueil)
      .then(zones => {
        if (controller.signal.aborted) return
        setCommuneData(new Map(
          zones.map(z => [z.code, {
            insee: z.code,
            nom: z.nom,
            totalObs: z.nb_obs,
            totalEsp: z.nb_esp,
            observations: [],
            phenologie: [],
          }])
        ))
        didLoadCommuneDataRef.current = true
      })
      .catch(() => {}) // non critique — la liste mobile sera vide
    return () => { controller.abort() }
  }, [activeTerritoireType, actifServi, actifGrille, setCommuneData, empreinteZonesAccueil, zonesVidesAccueil])

  // Rend le focus au chevron du sélecteur après repli de l'overlay (25-2 / AC8b).
  // ⚠️ Requête DOM et NON `forwardRef` : l'API de `TerritoireSelector` est gelée
  // (ADR-25-02) — sa grammaire combobox ne doit rien emprunter à la grammaire
  // disclosure de la card « Couches », « même juste pour une ref ». Le chevron n'est
  // jamais démonté (seul l'overlay l'est), donc il est focalisable immédiatement.
  const focusTerritoireTrigger = useCallback(() => {
    cardRef.current
      ?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')
      ?.focus()
  }, [])

  // Repli de l'overlay territoire par ACTIVATION (Échap, choix d'un type) : le focus
  // peut être rendu SYNCHRONEMENT, aucune action par défaut du navigateur ne viendra
  // le contredire.
  // ⚠️ Ce n'est PAS le chemin unique de repli : le clic extérieur passe par
  // `closeTerritoireOverlayFromPointer` ci-dessous (contrainte navigateur, pas choix
  // de style), et deux `onToggle` (`TerritoireSelector`, card « Couches ») écrivent
  // aussi `expandedCard` — bénins pour le focus, le pointeur étant déjà sur eux.
  // Tout NOUVEAU chemin de repli doit choisir explicitement entre ces deux helpers.
  const closeTerritoireOverlay = useCallback(() => {
    // ⚠️ `'communes'` et non `null` (25-7 / D2) : replier l'overlay laisse la card
    // Territoires DÉPLIÉE, c'est la ligne 1 de la table de vérité. `null` n'est plus
    // représentable.
    setExpandedCard('communes')
    focusTerritoireTrigger()
  }, [focusTerritoireTrigger])

  // Repli par POINTEUR (clic extérieur). Le retour de focus ne peut pas y être
  // synchrone : les *focusing steps* sont l'action PAR DÉFAUT du `mousedown`,
  // exécutée APRÈS ses listeners — un `.focus()` posé ici serait écrasé par le
  // navigateur. jsdom, lui, n'implémente pas cette action par défaut : un test
  // synchrone serait vert ET faux. On repasse donc après le défaut (rAF), et
  // SEULEMENT si personne n'a pris le focus entre-temps : cliquer ailleurs est un
  // geste délibéré, on ne vole pas le focus à la cible du clic.
  const closeTerritoireOverlayFromPointer = useCallback(() => {
    setExpandedCard('communes')
    requestAnimationFrame(() => {
      const active = document.activeElement
      if (!active || active === document.body) focusTerritoireTrigger()
    })
  }, [focusTerritoireTrigger])

  // Fermer le sélecteur au clic extérieur.
  // ⚠️ La garde teste `!== 'territoire'`, PAS `!expandedCard` : `cardRef` est la card
  // TERRITOIRE. Un clic à l'intérieur de la card « Couches » (25-2) est « hors
  // cardRef » — avec une garde générique, elle se replierait sous le doigt de
  // l'utilisateur à chaque toggle. Depuis 25-2 c'est observable, et testé (AC6).
  useEffect(() => {
    if (expandedCard !== 'territoire') return
    const handleClickOutside = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        closeTerritoireOverlayFromPointer()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [expandedCard, closeTerritoireOverlayFromPointer])

  // Échap replie l'overlay (WCAG 2.1.2 — aucun piège au clavier). Le listener n'est
  // monté que quand l'overlay est déplié, avec un cleanup symétrique : sans cette
  // garde, deux `<Sidebar />` (desktop + drawer mobile) empileraient deux handlers
  // permanents pour rien.
  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le watcher replie l'overlay sur
  // Escape ET sur le retour d'Android ; posé après celui du menu de l'accueil, il passe avant lui.
  // L'écouteur ne reste qu'en repli (Safari).
  useFermetureFeuille(expandedCard === 'territoire', closeTerritoireOverlay)
  useEffect(() => {
    if (expandedCard !== 'territoire' || closeWatcherDisponible()) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Marqué : le menu mobile de l'accueil (écouteur sur `window`, qui passe après) ne se
      // ferme pas du même Escape (backlog-smartphone-5, D5 : Escape dépile un niveau à la fois).
      e.preventDefault()
      closeTerritoireOverlay()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [expandedCard, closeTerritoireOverlay])

  const handleSelectType = (type: string) => {
    if (!trouverType(type, types)?.servi) return
    setActiveTerritoireType(type)
    // ⚠️ Le repli passe par le helper : le clic a démonté l'option focalisée, donc
    // sans restauration explicite `document.activeElement` retomberait sur `<body>`.
    closeTerritoireOverlay()
  }

  const showSearchQuery = typeActif !== undefined && typeActif.maxZonesForSearch >= 200

  const selectedCode = activeTerritoireType === 'com'
    ? selectedCommune
    : (selectedZone?.code ?? null)

  // Une sélection venue de la LISTE ne doit pas scroller la liste (la card est sous
  // le doigt de l'utilisateur). Le flag est armé par `handleSelect` et consommé par
  // l'effect ci-dessous, quelle que soit la transition (y compris une désélection).
  const skipNextScrollRef = useRef(false)
  // ⚠️ `mountedRef` A ÉTÉ SUPPRIMÉ (revue 2026-07-29). Il portait la garde « pas
  // d'animation au premier scroll », armée par un effect déclaré AVANT son unique
  // lecteur : l'ordre d'exécution des effects la rendait toujours fausse. La garde vit
  // désormais dans `premierScrollRef`, déclarée AU CONTACT de l'effect T6 et armée
  // après le premier scroll effectif — donc insensible à un déplacement de code.

  useEffect(() => {
    setSelectedZone(null)
    setSelectedCommune(null)
    setSearchQuery('')

    if (!actifServi) return

    // Les mailles n'affichent pas de liste (ni nom propre, ni code lisible) : pas besoin de
    // charger les stats ici. La vue les porte pourtant, pour la choroplèthe. Toute grille de la
    // base de même (D5-9, par la famille, jamais par la clé).
    if (actifGrille) return

    const controller = new AbortController()
    const loadZones = async () => {
      try {
        setIsLoadingZones(true)
        const zones = await loadTerritoireStats(activeTerritoireType, controller.signal, empreinteZonesAccueil, zonesVidesAccueil)
        if (controller.signal.aborted) return
        setTerritoireZones(zones)
        // Pour com : peupler communeData (utilisé par HomePageClient pour la liste mobile)
        if (activeTerritoireType === 'com') {
          setCommuneData(new Map(
            zones.map(z => [z.code, {
              insee: z.code,
              nom: z.nom,
              totalObs: z.nb_obs,
              totalEsp: z.nb_esp,
              observations: [],
              phenologie: [],
            }])
          ))
          // Signale au mount-effect ci-dessus que communeData est peuplé — évite un
          // second fetch background inutile quand l'utilisateur quitte ensuite 'com'.
          didLoadCommuneDataRef.current = true
        }
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') return
        console.error('❌ Erreur chargement zones territoire:', error)
      } finally {
        if (!controller.signal.aborted) setIsLoadingZones(false)
      }
    }
    loadZones()
    return () => { controller.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTerritoireType, setCommuneData, empreinteZonesAccueil, zonesVidesAccueil])

  const visibleZones = useMemo(
    () => (territoireZones ?? []).filter(z =>
      (z.nom ?? z.code ?? '').toLowerCase().includes(searchQuery.toLowerCase())
    ),
    [territoireZones, searchQuery]
  )

  // ⚠️ Miroir en `ref` du tableau de zones, LU PAR LES HANDLERS et jamais par le
  // rendu. C'est ce qui permet à `handleSelectZone` de retrouver le `nom` d'un code
  // sans prendre `territoireZones` en dépendance : autrement, chaque chargement de
  // liste changerait l'identité du handler, donc les props de `ZoneRow`, donc son
  // `memo` — et la mémoïsation qui protège le scroll virtualisé (24 lignes × 60 fps)
  // ne servirait plus à rien.
  const zonesRef = useRef<TerritoireStats[] | null>(null)
  zonesRef.current = territoireZones

  // Toggle : re-cliquer la card sélectionnée la désélectionne. Pas de croix —
  // un contrôle de 44×44 collé au bouton fiche rendrait le mis-clic certain et
  // asymétriquement puni (on quitterait la page au lieu de désélectionner).
  const handleSelectZone = useCallback((code: string) => {
    const courant = activeTerritoireType === 'com' ? selectedCommune : (selectedZone?.code ?? null)
    const next = courant === code ? null : code
    // Sélection venue de la LISTE → pas de scroll de liste (cf. effect T6).
    if (next !== null) skipNextScrollRef.current = true
    if (activeTerritoireType === 'com') {
      setSelectedCommune(next)
    } else {
      // ⚠️ Repli sur le CODE si la zone est introuvable — jamais `undefined`. Le
      // `.find()` ne peut échouer que sur une course (clic pendant un rechargement de
      // liste), et un `nom: undefined` remonterait tel quel dans le store, où il
      // s'afficherait « undefined » dans le titre de la carte. C'est exactement le
      // repli que la ligne applique déjà pour son libellé (`zone.nom ?? zone.code`).
      const zone = zonesRef.current?.find(z => z.code === code)
      setSelectedZone(next === null
        ? null
        : { type: activeTerritoireType, code, nom: zone?.nom ?? code })
    }
  }, [activeTerritoireType, selectedCommune, selectedZone, setSelectedCommune, setSelectedZone])

  const handleOpenFiche = useCallback((code: string) => {
    router.push(avecPreviewHref(`/territoire/${activeTerritoireType}/${code}`))
  }, [router, activeTerritoireType, avecPreviewHref])

  // ── Virtualisation de la liste (story `backlog-perf-sidebar-virtualisation`) ──
  //
  // Mesuré en production le 2026-07-28, `/territoires/` type `com`, CPU bridé ×4 :
  // 2 457 lignes montées pour 7 visibles, 9 828 `<svg>`, 19 656 `<path>` (100 % des
  // paths de la page), 61 650 nœuds DOM, TBT 5 413 ms — soit NEUF FOIS le seuil
  // « médiocre » de Google. Aucun graphique n'était en cause : tout venait d'ici.
  //
  // ⚠️ LE HOOK EST APPELÉ ICI, HORS DE TOUTE GARDE, et surtout pas dans la branche
  // `visibleZones.length > 0` du rendu. `count: 0` est parfaitement légal ; l'appeler
  // dans la branche produirait « Rendered fewer hooks than expected » au premier
  // filtre sans résultat — c'est-à-dire à la première frappe malheureuse d'un
  // utilisateur, jamais chez le développeur. Verrouillé par AC-9.
  //
  // ⚠️ `estimateSize` CONSTANT et pas de `measureElement` : toutes les lignes font
  // exactement la même hauteur, et c'est `truncate` qui le garantit (cf. la note de
  // `ZONE_ROW_HEIGHT`). C'est une dépendance réelle entre deux fichiers, pas une
  // coïncidence — elle est testée des deux côtés.
  // ── `scrollMargin` — le repère du virtualiseur n'est PAS le haut du scroller ─────
  //
  // ⚠️ CORRECTIF DE REVUE 2026-07-29. Le conteneur scrollable contient, EN FLUX ET
  // AVANT la liste, le bandeau `sticky` (champ de recherche + compteur) : la liste
  // commence donc ~74 px sous l'origine du scroll. Sans `scrollMargin`, le virtualiseur
  // croit que l'item 0 est à `scrollTop === 0` et TOUS ses calculs d'offset sont
  // décalés de cette hauteur.
  //
  // Le symptôme n'est pas le montage (l'`overscan` absorbe le biais) mais
  // `scrollToIndex` : en `align:'auto'`, une ligne sous la fenêtre bascule en `'end'`
  // ⇒ `scrollTop = item.end - hauteurFenêtre`, et la ligne visée atterrit ~74 px SOUS
  // le bord bas — il n'en reste qu'une douzaine de pixels visibles. AC-7 était donc
  // faux EN NAVIGATEUR tout en restant vert en test : l'unitaire vérifie l'index passé
  // à `scrollToIndex`, jamais où la ligne atterrit, et jsdom n'a pas de layout.
  //
  // ⚠️ Deux conséquences à ne pas défaire :
  //   1. `item.start` INCLUT désormais `scrollMargin` ⇒ le `translateY` du rendu doit
  //      le RETRANCHER (les lignes sont positionnées dans le spacer, qui est déjà à
  //      cet offset). Les oublier décalerait toute la liste vers le bas.
  //   2. `getTotalSize()` le soustrait déjà lui-même (virtual-core) ⇒ la hauteur du
  //      spacer est INCHANGÉE, et AC-5 continue de mordre à l'identique.
  //
  // Mesuré par différence de rects plutôt que par `offsetTop` : le scroller n'est pas
  // `position: relative`, son `offsetParent` n'est donc pas lui. En jsdom les rects
  // valent 0 ⇒ `scrollMargin: 0`, exactement le comportement d'avant ce correctif.
  //
  // ⚠️ L'ancre est posée JUSTE APRÈS LE BANDEAU, avant le loader et avant l'encart
  // `mailles` — surtout PAS sur la liste elle-même. Sinon la marge mesurée inclurait
  // la hauteur du loader et changerait EXACTEMENT au commit où la liste apparaît,
  // c'est-à-dire au seul commit où l'effect T6 scrolle : il lirait l'ancienne valeur.
  // Ici la marge est stable dès le premier rendu, et le loader / l'encart mailles /
  // la liste sont mutuellement exclusifs — quand la liste est rendue, elle commence
  // bien à l'ancre.
  const listeAncreRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  useIsomorphicLayoutEffect(() => {
    const ancre = listeAncreRef.current
    const scroller = scrollContainerRef.current
    if (!ancre || !scroller) return
    const offset = Math.round(
      ancre.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    )
    // Garde d'égalité obligatoire : cet effect tourne à CHAQUE rendu (l'offset dépend
    // du loader, de l'encart mailles et de la présence du champ de recherche, pas
    // d'une liste de dépendances énumérable). Sans elle, boucle de rendu infinie.
    setScrollMargin(prev => (prev === offset ? prev : offset))
  })

  const rowVirtualizer = useVirtualizer({
    count: visibleZones.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ZONE_ROW_HEIGHT,
    overscan: 8,
    scrollMargin,
    // ⚠️ `true` ICI, alors que `Zone5Especes` est à `false` — ÉCART DÉLIBÉRÉ, ARBITRÉ
    // SUR MESURE, pas une inattention.
    //
    // AC-NEG-2 interdit la zone blanche pendant un fling. Mesuré au gate visuel
    // (Chromium, CPU ×4, 4 séries de 40 frames de scroll, une frame de peinture entre
    // chaque échantillon) :
    //
    //   useFlushSync: false → 3 frames sur 160 avec du vide, pire trou 134 px
    //   useFlushSync: true  → 0 frame sur 160, sur les 4 séries
    //
    // …et à budget de montage IDENTIQUE (24 lignes dans les deux cas). Les deux autres
    // parades testées coûtaient cher pour le même résultat : `overscan: 16` monte
    // 39 lignes, `overscan: 24` en monte 55 — l'un et l'autre au-dessus du plafond
    // d'AC-1, pour supprimer un vide que `flushSync` supprime gratuitement.
    //
    // Le warning React 19 que `Zone5Especes` évitait n'apparaît pas ici (console
    // surveillée pendant les séries) : tanstack ne passe `sync: true` que depuis un
    // événement de scroll, jamais depuis un cycle de rendu. Le seul appel qui pourrait
    // le faire — `rowVirtualizer.measure()` dans l'effect ci-dessous — notifie avec
    // `sync: false`. Si un futur refactor déclenche le warning, la question à se poser
    // est « qui appelle le virtualiseur pendant un rendu ? », pas « remettons false ».
    useFlushSync: true,
  })

  // ⚠️ CORRECTIF DE REVUE 2026-07-29 — CE QUE CET APPEL FAIT, ET CE QU'IL NE FAIT PAS.
  //
  // Le commentaire précédent lui prêtait une protection qu'il n'a jamais eue : « si une
  // hauteur 0 traverse la chaîne parente, `observeElementRect` remonte 0 et le
  // virtualiseur monte ZÉRO ligne ». `measure()` (virtual-core) se borne à vider le
  // cache de tailles des ITEMS et à notifier ; il ne relit NI le rect du conteneur NI
  // son offset — c'est le `ResizeObserver` d'`observeElementRect` qui s'en charge, et
  // lui seul. Aucun appel ici n'aurait réparé le scénario décrit.
  //
  // Le scénario ne peut d'ailleurs pas se produire tel quel : `CollapsibleSidebarCard`
  // rend son contenu en `{open && …}` — au repli le conteneur est DÉMONTÉ, pas mis à
  // hauteur 0, et `getScrollElement` renvoie au remontage un élément neuf que
  // react-virtual ré-observe.
  //
  // L'appel est conservé pour une raison plus modeste et vraie : la bascule
  // d'accordéon change la hauteur disponible, et repartir d'un cache de tailles vide
  // évite de propager des mesures faites dans l'ancienne géométrie. Coût : une
  // notification (donc un rendu) par bascule.
  useEffect(() => {
    rowVirtualizer.measure()
  }, [expandedCard, rowVirtualizer])

  // ── T5 — remise en tête au changement de FILTRE ou de TYPE (AC-10) ───────────
  //
  // Sans elle, filtrer depuis le bas d'une liste de 2 457 entrées laisse le
  // `scrollTop` là où il était : le navigateur le clampe à la nouvelle hauteur, et
  // l'utilisateur voit un écran vide ou la fin des 4 résultats trouvés.
  //
  // ⚠️ JAMAIS AU MONTAGE — d'où la ref de premier passage. Un deep-link
  // `?commune=80001` arrive avec une sélection déjà posée ; une remise en tête
  // inconditionnelle l'écraserait, et l'effet T6 juste en dessous ne se redéclencherait
  // pas (il ne réagit qu'aux CHANGEMENTS d'identité). Le résultat serait une fiche
  // ouverte sur une liste positionnée en tête, sélection invisible.
  //
  // ⚠️ `scrollToOffset(0)` et non `scrollToIndex(0)` : indépendant du `count`, donc
  // valide même quand le filtre ne rend aucun résultat.
  const premierPassageResetRef = useRef(true)
  useEffect(() => {
    if (premierPassageResetRef.current) {
      premierPassageResetRef.current = false
      return
    }
    rowVirtualizer.scrollToOffset(0)
  }, [searchQuery, activeTerritoireType, rowVirtualizer])

  // ── T6 — rendre visible la zone sélectionnée depuis la CARTE (AC-7 / AC-8) ───
  //
  // ⚠️ `scrollIntoView` (le geste d'avant la virtualisation) NE PEUT PLUS SERVIR : la
  // ligne visée n'est pas montée quand elle est hors fenêtre — précisément le cas où
  // l'on voudrait scroller. `scrollToIndex` en est l'équivalent virtualisé.
  //
  // ⚠️ `align: 'auto'` et non `'center'` : c'est l'équivalent exact du
  // `block: 'nearest'` d'avant, et il ne fait RIEN si la ligne est déjà visible. Un
  // recentrage systématique ferait sauter la liste sous les yeux de qui clique une
  // commune déjà à l'écran sur la carte — un mouvement gratuit que le comportement
  // historique évitait déjà. (Le cadrage écrivait `'center'` ; l'écart est assumé et
  // consigné, il préserve une propriété que la story ne demandait pas de perdre.)
  //
  // ⚠️ DÉCLENCHEUR = CHANGEMENT D'IDENTITÉ SÉLECTIONNÉE, JAMAIS L'INDEX. L'index est
  // dérivé de `visibleZones`, donc il bouge à CHAQUE frappe dans la recherche : piloter
  // l'effet dessus ramènerait l'utilisateur de force sur sa sélection à chaque
  // caractère tapé — pire que le bug d'origine. C'est tout l'objet d'AC-8.
  //
  // ⚠️ Ne jamais appeler `.focus()` ici : un clic sur la carte MapLibre doit laisser le
  // focus clavier sur la carte — un scroll ne le déplace pas.
  const derniereZoneScrolleeRef = useRef<string | null>(null)
  useEffect(() => {
    const skip = skipNextScrollRef.current
    skipNextScrollRef.current = false
    if (!selectedCode) {
      // Désélection : on réarme, la prochaine sélection scrollera (y compris la même
      // zone re-sélectionnée après un toggle).
      derniereZoneScrolleeRef.current = null
      return
    }
    // Sélection venue de la LISTE : la ligne est sous le doigt de l'utilisateur, elle
    // est donc visible. On mémorise quand même l'identité, sinon un scroll manuel
    // suivi d'un re-rendu la rattraperait.
    if (skip) {
      derniereZoneScrolleeRef.current = selectedCode
      return
    }
    if (derniereZoneScrolleeRef.current === selectedCode) return
    const index = visibleZones.findIndex(z => z.code === selectedCode)
    if (index < 0) return
    derniereZoneScrolleeRef.current = selectedCode
    // ⚠️ CORRECTIF DE REVUE 2026-07-29 — la condition était
    // `!mountedRef.current || prefersReducedMotion`. La première moitié était DU CODE
    // MORT, et l'était déjà AVANT cette story :
    //   1. `mountedRef` est armé par un effect déclaré plus HAUT ; les effects
    //      s'exécutant dans l'ordre de déclaration, il vaut déjà `true` ici ;
    //   2. et même dans l'ordre inverse, `visibleZones` est vide tant que le fetch n'a
    //      pas résolu — le premier passage UTILE a donc toujours lieu après le montage.
    // Le comportement observable a toujours été « animé, sauf préférence système ».
    //
    // La garde est SUPPRIMÉE plutôt que réparée : la « réparer » aurait introduit un
    // comportement neuf (premier scroll instantané) que personne n'a jamais vu, en fin
    // de revue et sans gate visuel. Si l'on veut vraiment un deep-link non animé, c'est
    // une décision produit à instruire — pas un effet de bord d'un nettoyage.
    const instant = prefersReducedMotion
    rowVirtualizer.scrollToIndex(index, {
      align: 'auto',
      behavior: instant ? 'auto' : 'smooth',
    })
  }, [selectedCode, visibleZones, prefersReducedMotion, rowVirtualizer])

  // Une saisie dans la recherche vide la sélection — ce qui ferme par construction le
  // cas « sélection masquée par le filtre ». ⚠️ Uniquement à la TRANSITION vide→non-vide :
  // écrire dans le store à chaque `onChange` re-rendrait MapLibre à chaque frappe.
  const handleSearchChange = (next: string) => {
    if (searchQuery.length === 0 && next.length > 0) {
      if (activeTerritoireType === 'com') setSelectedCommune(null)
      else setSelectedZone(null)
    }
    setSearchQuery(next)
  }

  return (
    <nav
      role="navigation"
      aria-label="Sélection du territoire"
      className={`w-full h-full flex flex-col gap-3 ${className}`}
    >
      {/* Card « Territoires » — DÉPLIÉE par défaut, repliée seulement quand « Couches »
          prend la main (accordéon strict, 25-7 / D2).
          ⚠️ `flex-1 min-h-0` dépliée / `shrink-0` repliée : c'est la traduction en
          LAYOUT de l'accordéon. Une seule des deux cards prend la hauteur — c'est ce
          qui a rendu inutile le `max-h-[30vh]` que 25-5 avait dû poser sur le
          choroplèthe (D4). */}
      <div className={`container-hover-safe ${communesDepliee ? 'flex-1 min-h-0' : 'shrink-0'}`}>
        <div ref={cardRef} className="modern-card shadow-xl fade-in-scale h-full flex flex-col">
          <CollapsibleSidebarCard
            // ⚠️ Libellé GÉNÉRIQUE et STABLE — « Territoires », dans TOUS les états,
            // jamais le nom du type actif (3ᵉ revue navigateur du porteur,
            // 2026-07-27). Le type est nommé UNE SEULE FOIS, par le sélecteur rendu
            // en première ligne du CORPS. Le mot n'apparaît donc jamais deux fois, et
            // l'en-tête n'a plus besoin de masquer quoi que ce soit : `labelHidden` a
            // été supprimé du composant partagé avec ce changement, et ADR-25-02
            // (« jamais un chevron nu ») redevient valide sans amendement.
            label="Territoires"
            // ⚠️ Icône FIXE et générique, PAS celle du type actif : l'en-tête nomme
            // la CARD, pas le territoire courant. L'icône par type vit avec le
            // sélecteur, dans le corps — là où le type est effectivement nommé.
            // ⚠️ `size={20}`, comme « Couches ». Le `size={32}` conditionnel des trois
            // libellés sur deux lignes (`ens`/`pnr`/`rnn`) est MORT : il compensait un
            // libellé de card qui portait le nom du type et pouvait retomber à la
            // ligne. Libellé générique ⇒ une seule ligne ⇒ plus rien à compenser, et
            // une icône de 32 px dans une rangée de 20 px déséquilibrait la sidebar.
            icon={<LandPlot size={20} color="var(--color-accent-ink-site)" />}
            headingLevel={3}
            // ⚠️ Un accordéon à UN SEUL membre n'est plus un accordéon (ADR-07) : quand le
            // tenant masque la card « Couches », « Territoires » perd son chevron et son
            // `aria-expanded`, et son en-tête cesse de répondre au clic (AC4). Sans ça,
            // l'utilisateur replie la seule card restante et regarde un écran vide.
            // ⚠️ La « pleine hauteur » n'a rien à ajouter ici : `communesDepliee` ne peut
            // plus valoir `false` (la normalisation d'`expandedCard` rend `'couches'`
            // inatteignable), donc le conteneur ci-dessus prend `flex-1 min-h-0` de
            // lui-même. Poser un second `flex-1` conditionnel ferait une deuxième vérité.
            staticOpen={!couchesVisible}
            isExpanded={communesDepliee}
            // ⚠️ BASCULE, plus une écriture constante (revue du porteur) : « le clic
            // sur le chevron de l'accordéon doit TOUJOURS avoir une action ». Cliquer
            // la card déjà ouverte ouvre donc l'autre — c'est le comportement d'un
            // accordéon à deux volets, et le no-op de la première version était
            // ressenti comme un bouton mort.
            // ⚠️ « Jamais zéro card ouverte » N'EST PAS AFFAIBLI : les deux branches
            // écrivent un membre de l'union, et `null` reste non représentable. Ce
            // sont deux propriétés distinctes — « le chevron agit » (comportement) et
            // « une card est toujours ouverte » (type) — qu'il ne faut pas confondre.
            onToggle={() => setExpandedCard(p => (p === 'couches' ? 'communes' : 'couches'))}
            // ⚠️ FRÈRE du bouton de disclosure, jamais son enfant (D3/D5) : un
            // `<button>` dans un `<button>` est invalide et casse le clavier.
            //
            // ⚠️ Ce slot est VIDE depuis la story backlog-bandeau-7 (D7-6). Il a porté le X du
            // drawer mobile (`BoutonFermerFeuille`, backlog-smartphone-2, P5-3 et D2), gardé ici
            // pour ne pas doubler le mot « Territoires » dans un en-tête de feuille. Le drawer
            // est devenu le dialogue du menu de la page (`DialogueMenu`), titré « Menu » : son
            // en-tête porte le X, comme sur les pages de détail. ⛔ Ne pas y remettre un second X.
            //
            // Le sélecteur
            // de type y a séjourné le temps d'une revue, puis en est ressorti : il ne
            // TENAIT PAS EN LARGEUR. Mesuré — la rangée fait 256 px, « Territoires ⌄ »
            // en réclame 151 et le sélecteur 139, soit 298 pour 256 ; on n'y arrivait
            // qu'en masquant le libellé de la card, ce qui laissait un en-tête sans
            // titre. Il est redescendu en première ligne du CORPS, où il a la pleine
            // largeur. Ne pas l'y remonter sans refaire la mesure.
            //
            // ⚠️ MISE À JOUR 28-4.3b (2026-09-06) : « 256 px » n'est plus vrai PARTOUT.
            // La sidebar est passée à `w-72` (288 px) dans la bande 1024-1279, donc la
            // rangée y fait 224 px, pas 256 — la conclusion tient A FORTIORI (il y a
            // MOINS de place, pas plus), mais le nombre cité n'est plus celui du produit
            // sur un portable ou un iPad en paysage. ⛔ Et le plancher réel du contenu
            // a lui aussi été re-mesuré : 278,5 px, pas 298 (le chiffre de 25-7 était
            // faux). Il déborde donc DÉJÀ de 22,5 px à 320 px de sidebar, et de 54,5 px
            // dans la bande. Défaut pré-existant, chiffré et consigné au travail différé
            // (`backlog-affordance-selecteur-territoire`) : refaire la mesure avant de
            // remonter quoi que ce soit ici veut dire la refaire AUX DEUX largeurs.
            // ⚠️ PAS de `footer` (AC6) : la signature « Une production Mémoire du Vivant »
            // reste sous la card « Couches », qui est la seule à en avoir un. La décision
            // D3 de 25-2 (« le footer est rendu dans les DEUX états ») vaut pour la card
            // QUI A un footer — elle n'oblige pas les autres à s'en donner un.
            className="flex-1 min-h-0 flex flex-col px-2 pt-4"
            // ⚠️ `flex flex-col` A QUITTÉ cette prop (story
            // backlog-accordeon-sidebar-animation-depli) : la région révélée est
            // désormais un GRID dont la piste s'anime, et `display: flex` l'écraserait
            // — la piste ne s'ouvrirait ni ne se refermerait, en silence. Le contexte
            // flex dont les enfants ont besoin est rétabli par le wrapper ci-dessous.
            contentClassName="flex-1 min-h-0"
          >
          {/* ⚠️ Wrapper de CONTEXTE, pas de style : il ne fait que rendre aux enfants
              le `flex flex-col` retiré de `contentClassName` (voir juste au-dessus).
              `h-full` et non `flex-1` : son parent est l'élément de piste du grid, pas
              un conteneur flex. Aucun padding, aucune marge, aucune couleur — le rendu
              au repos est celui d'avant. */}
          <div className="h-full min-h-0 flex flex-col">
          {/* Choix du type de territoire — PREMIÈRE LIGNE DU CORPS, sous l'en-tête
              générique (3ᵉ revue navigateur du porteur, 2026-07-27). C'est le montage
              d'avant-25-7, restauré : le sélecteur a la pleine largeur de la card, et
              l'en-tête retrouve son libellé visible + son chevron unique.

              ⚠️ Grammaire de SOUS-SECTION, calquée sur « Fonds de plan » /
              « Choroplèthe » / « Filtres » de la card « Couches » : icône 18 +
              `text-sm font-bold`. C'est ce qui le fait lire comme un RÉGLAGE de la
              card, et non comme un second titre en concurrence avec « Territoires ».

              ⚠️ La taille est imposée DEPUIS L'APPELANT, par variantes arbitraires :
              `TerritoireSelector` est gelé (ADR-25-02 / AC8) et porte `text-lg` en
              dur, sur son `<button>` (cas `canSelect`) comme sur son `<span>` (cas
              mono-type). L'override mord par SPÉCIFICITÉ — `.[&>button]:text-sm >
              button` vaut (0,1,1) contre (0,1,0) pour `.text-lg` — et non par ordre de
              déclaration. Retirer le `>` (`[&_button]`) marcherait aussi ; le garder
              évite d'atteindre les `<span>` internes du bouton.

              ⚠️ L'icône PAR TYPE vit ici, plus dans l'en-tête : c'est la seule ligne
              qui nomme le territoire courant, donc la seule qui doive le montrer.

              ⚠️ Rendu HORS du conteneur `inert` plus bas — sinon le sélecteur ne
              pourrait plus refermer l'overlay qu'il vient d'ouvrir. Invisible à tout
              test d'ouverture ; verrouillé par un test de FERMETURE.

              ⚠️ Et rendu À L'INTÉRIEUR de `cardRef` : sinon son `mousedown` serait vu
              comme un clic-extérieur (→ 'communes') et le `click` qui suit rouvrirait
              aussitôt. Verrouillé par le test « séquence navigateur réelle
              mousedown → click ». */}
          <div className="shrink-0 min-w-0 flex items-center gap-2 mb-3">
            {(() => { const Icon = getZoneIcon(typeActif?.icone); return <Icon size={18} color="var(--color-accent-ink-site)" aria-hidden="true" className="shrink-0" /> })()}
            {/* ⚠️ TRONCATURE IMPOSÉE DEPUIS L'APPELANT, pour la même raison de gel.
                Sans elle, « Réserves naturelles nationales » sort de la card — MESURÉ
                en navigateur, et invisible en test (jsdom ne calcule aucun layout).
                ⚠️ `min-w-0` sur le `<button>` ET sur son premier `<span>` : le second
                n'est PAS redondant. Un flex item a `min-width: auto`, donc le span du
                libellé refuse de descendre sous son contenu et le `truncate` n'a
                jamais de largeur à respecter — le texte débordait et RECOUVRAIT le
                chevron du sélecteur, sans ellipse. Le chevron, lui, est `shrink-0`
                chez lui : il n'est jamais rogné.
                ⚠️ `flex` sur CE wrapper n'est pas décoratif : un `<span>` est
                `display: inline` par défaut, et un inline ne contraint pas la largeur
                de son enfant — `min-w-0` y est inopérant. Sans lui, tout le reste de
                la chaîne est correct ET sans effet (vérifié : le CSS calculé portait
                bien `overflow:hidden` + `ellipsis`, le texte débordait quand même).
                ⚠️ Et toute la chaîne suppose une largeur bornée EN AMONT : la piste du
                grid `.collapse-region` (globals.css) est en `minmax(0, 1fr)`. Sans
                elle, la colonne prend la largeur du libellé et le chevron sort de la
                card (constaté le 2026-10-19 sur les Sites des Conservatoires). */}
            <span data-tour="accueil.type-territoire" className="min-w-0 flex [&>button]:min-w-0 [&>button]:text-sm [&>span]:text-sm [&>button>span:first-child]:min-w-0 [&>button>span:first-child]:truncate">
              <TerritoireSelector
                isOpen={expandedCard === 'territoire'}
                onToggle={() => orderedTerritoireTypes.length > 1 && setExpandedCard(p => (p === 'territoire' ? 'communes' : 'territoire'))}
                canSelect={orderedTerritoireTypes.length > 1}
                listboxId={territoireListboxId}
              />
            </span>
          </div>

          {subHeader}

          {/* Zone scrollable + overlay sélecteur.
              ⚠️ `-mx-2` annule le `px-2` du wrapper de card : la zone scrollable doit
              aller de bord à bord (ascenseur collé au bord, contenu réinsété par son
              propre `px-2`), et l'overlay `inset-0` doit couvrir toute la largeur. */}
          <div className="flex-1 min-h-0 relative -mx-2">
            {/* Overlay glassmorphic du sélecteur de territoire */}
            {expandedCard === 'territoire' && (
              <div
                id={territoireListboxId}
                /* liste-flottante-exempt: liste EN PLACE, `absolute inset-0` dans la carte qui la
                   contient (ni portail, ni position calculée sur le viewport) ; hors du PDF
                   smartphone (backlog-smartphone-5, registre D8). */
                role="listbox"
                aria-label="Type de territoire"
                className="absolute inset-0 z-40 rounded-xl overflow-y-auto py-2 sidebar-overlay-gradient"
              >
                {orderedTerritoireTypes.map(type => {
                  // Story backlog-territoires-5 (AC5) : seuls des types proposés, donc servis, sont
                  // listés ; l'option grisée « (bientôt) » n'a plus lieu d'être.
                  const isActive = type === activeTerritoireType
                  return (
                    <button
                      key={type}
                      role="option"
                      aria-selected={isActive}
                      data-tour="accueil.type-option"
                      data-tour-cle={type}
                      onClick={() => handleSelectType(type)}
                      className={`w-full text-left px-5 py-3 text-sm font-semibold transition-colors duration-150 ${
                        isActive ? 'bg-amber-50/50' : 'hover:bg-amber-50/40'
                      }`}
                    >
                      <span className="text-gradient">{libelleType(type, types, 'pluriel')}</span>
                    </button>
                  )
                })}
              </div>
            )}

          {/* Contenu scrollable avec hauteur maximale */}
          {/* ⚠️ `inert` et pas seulement `opacity-0` (25-2 / AC8c) : sans lui, Tab
              atteint SOUS l'overlay le champ de recherche invisible puis les boutons
              « fiche », et déclenche un `router.push()` depuis un contrôle que
              l'utilisateur ne voit pas. L'opacité ne retire rien du parcours clavier. */}
          {/* ⚠️ `[scrollbar-gutter:stable]` — AC-NEG-3. Piège macOS : les scrollbars
              overlay n'occupent aucune place, donc l'apparition/disparition de
              l'ascenseur pendant la bascule d'accordéon est INVISIBLE en dev sur Mac et
              produit un décalage d'un pixel sur Windows, où elles prennent de la
              largeur. La gouttière réservée en permanence supprime le sursaut sans rien
              changer à l'écran de développement. */}
          <div ref={scrollContainerRef} inert={expandedCard === 'territoire'} className={`h-full overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100 px-2 pt-1 pb-4 transition-opacity duration-150 ${expandedCard === 'territoire' ? 'opacity-0' : 'opacity-100'}`}>
        {/* Champ de recherche (tous types avec maxZonesForSearch >= 200).
            ⚠️ `sticky top-0` — AC-A5, et ce n'est PAS une coquetterie de mise en page.
            Avant la virtualisation, quelqu'un descendu au milieu de 2 457 communes
            avait toujours `Ctrl+F` sous la main. La virtualisation retire de la page le
            texte des ~2 433 lignes non montées : `Ctrl+F` ne trouve plus rien, et le
            seul chemin restant est CE CHAMP. Le laisser défiler hors de vue le rendait
            inatteignable sans remonter 200 écrans — constaté au gate visuel n°1, sur
            capture. « Visuellement dominant » veut d'abord dire « toujours là ».
            ⚠️ Il reste À L'INTÉRIEUR du conteneur `inert` : l'en sortir le rendrait
            atteignable au Tab pendant que l'overlay du sélecteur le recouvre — la
            régression que 25-2 / AC8c a précisément corrigée.
            ⚠️ AUCUN BANDEAU DE FOND — arbitrage produit du 2026-07-29, qui REMPLACE la
            consigne « fond opaque obligatoire » de la story de virtualisation. Le
            `bg-white/95 backdrop-blur-sm` posé sur toute la largeur dessinait un cadre
            blanc franc au milieu d'une carte glassmorphique : rejeté au gate visuel.
            L'opacité dont la virtualisation a besoin est descendue D'UN CRAN, du
            bandeau au CHAMP lui-même — c'est tout l'objet du `.sidebar-overlay-solid`
            ci-dessous.

            ⚠️ `.sidebar-overlay-solid` ET PAS `.input-search-bg` — SEUL call-site de
            champ à faire exception, et c'est délibéré. Les deux portent le MÊME
            dégradé accent/primary ; `input-search-bg` le compose sur `transparent`
            (~10 % d'opacité), `sidebar-overlay-solid` sur `white`. Or les lignes
            virtuelles passent DESSOUS ce champ en `position: absolute` : avec la
            version translucide, le nom de la commune survolée se lit littéralement à
            travers le placeholder (constaté en navigateur, capture à l'appui). C'est
            aussi la classe du sélecteur de territoire juste au-dessus et de tous les
            popups « sur fond inconnu » (`CustomSelect`, `TerritoireTypeahead`,
            `ChoroplethTaxoSearch`) — même famille visuelle, pas un one-off.
            NE PAS « harmoniser » ce champ vers `input-search-bg` : le rendu paraîtra
            identique tant qu'on ne défile pas, et la régression est invisible en test.
            ⚠️ La bordure reste l'utilitaire Tailwind `border-field-border/50` (jeton du
            thème `--color-field-border`, story backlog-admin-19) : il est en
            `@layer utilities`, la classe en `@layer components`, donc l'utilitaire
            gagne — même combinaison qu'aux call-sites ci-dessus. Ne jamais poser ce
            jeton par une règle de `globals.css` : la bordure de `.sidebar-overlay-solid`
            reprendrait la main, sans aucun test rouge. */}
        {showSearchQuery && (
          <div className="sticky top-0 z-20 mb-4">
            <div className="relative">
              <Search size={16} color="var(--color-primary-end)" className="absolute left-3 top-1/2 transform -translate-y-1/2 z-10" />
              <input
                type="text"
                placeholder={activeTerritoireType === 'com' ? 'Nom de la commune' : 'Rechercher une zone...'}
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="rounded-xl border border-field-border/50 px-3 py-2 text-sm focus:outline-hidden font-medium w-full pl-10 pr-4 input-commune sidebar-overlay-solid"
              />
            </div>
          </div>
        )}
        {/* ⚠️ PLUS DE COMPTEUR DE RÉSULTATS — arbitrage produit du 2026-07-29, qui
            RETIRE AC-3 et AC-A4 de la story de virtualisation. Le `<p aria-live>`
            « 2 457 résultats » a été jugé superflu au gate visuel et supprimé sur
            demande explicite. La LISTE MUETTE qu'il laissait (rien à l'écran quand le
            filtre ne rend rien) est levée par la story `backlog-zones-vides-2-communes`
            (AC7) : une recherche sans résultat se lisait comme une commune perdue, alors
            qu'elle ne correspond à aucun nom. Le message est sous la liste, ci-dessous.
            La perte est RÉELLE et connue : ce compteur était la compensation de la
            perte de `Ctrl+F` (la virtualisation retire du DOM le texte des ~2 433
            lignes non montées, la recherche native du navigateur n'y trouve plus
            rien). Elle repose désormais sur le seul champ collant ci-dessus. Le
            réintroduire un jour = le remonter EN PERMANENCE (un `aria-live` inséré
            contenu compris n'est pas annoncé) et le dériver de `visibleZones.length`,
            jamais des `virtualItems`. */}

        {/* Ancre de mesure de `scrollMargin` — hauteur nulle, volontairement placée
            AVANT le loader et l'encart mailles (cf. la note du virtualiseur). */}
        <div ref={listeAncreRef} aria-hidden="true" />

          {/* Indicateur de chargement */}
          {isLoadingZones && (
            <div className="modern-card shadow-lg p-4 text-center mb-4">
              <Spinner taille={32} surface="sidebar" className="mx-auto mb-3" />
              <p className="data-label-unified font-medium text-sm">Chargement des zones...</p>
            </div>
          )}

          {/* Encart spécifique mailles — pas de liste de zones (codes non lisibles) */}
          {actifGrille && !isLoadingZones && (
            <div className="modern-card shadow-lg p-4 text-center">
              <LayoutGrid size={24} color="var(--color-accent-ink-site)" className="mx-auto mb-2" />
              <p className="data-label-unified text-sm font-medium">Cliquez sur une maille pour voir le détail</p>
            </div>
          )}

          {/* Liste unifiée de toutes les zones (com, ZNIEFF, ENS, etc.) — sauf mailles.
              VIRTUALISÉE : seules les ~24 lignes de la fenêtre (+ overscan) sont montées.

              ⚠️ PLUS DE `space-y-1.5`. Les 6 px de gouttière sont ABSORBÉS dans
              `ZONE_ROW_HEIGHT` et rendus par le `pb-1.5` du conteneur de ligne. Une
              marge est incompatible avec `position: absolute` : elle décalerait
              l'élément par rapport à son `translateY`, et chaque ligne dériverait de
              6 px de plus que la précédente. C'est aussi ce qui explique l'écart de
              14 810 px relevé à l'audit entre la hauteur de contenu mesurée
              (211 370 px) et 2 457 × 80.

              ⚠️ La hauteur du conteneur vient de `getTotalSize()` — c'est elle qui
              donne sa course à l'ascenseur. Un total faux est le piège n°1 de la
              virtualisation : la fin de la liste devient INATTEIGNABLE, sans erreur.
              Verrouillé par AC-5 (unitaire) et par l'E2E qui scrolle jusqu'en bas. */}
          {!actifGrille && !isLoadingZones && visibleZones.length > 0 && (
            <div
              data-testid="zone-list"
              style={{ height: rowVirtualizer.getTotalSize(), width: '100%', position: 'relative' }}
            >
              {rowVirtualizer.getVirtualItems().map(item => {
                const zone = visibleZones[item.index]
                if (!zone) return null
                return (
                  <div
                    // ⚠️ Repli sur l'index si `code` est nullish (le filtre au-dessus
                    // écrit `z.code ?? ''`, il pose donc le cas). Deux zones à `code`
                    // nul produiraient sinon deux `key={null}` en collision — d'autant
                    // plus probable que la virtualisation recycle les lignes.
                    key={zone.code ?? `zone-index-${item.index}`}
                    className="pb-1.5"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: item.size,
                      // ⚠️ `- scrollMargin` OBLIGATOIRE : `item.start` est exprimé
                      // dans le repère du SCROLLER, or ces lignes sont positionnées
                      // dans le spacer, qui est déjà à `scrollMargin` du haut. Sans
                      // la soustraction, toute la liste descendrait de la hauteur du
                      // bandeau. (`getTotalSize()`, lui, retranche déjà `scrollMargin`
                      // côté virtual-core — la hauteur du spacer est inchangée.)
                      transform: `translateY(${item.start - scrollMargin}px)`,
                    }}
                  >
                    <ZoneRow
                      zone={zone}
                      isSelected={zone.code === selectedCode}
                      iconName={typeActif?.icone}
                      onSelect={handleSelectZone}
                      onOpenFiche={handleOpenFiche}
                      dataTour="accueil.zone-fiche"
                      dataTourCle={zone.code}
                    />
                  </div>
                )
              })}
            </div>
          )}
          {/* Story `backlog-zones-vides-2-communes` (AC7) : la recherche qui ne trouve rien le
              dit. Ni compteur ni `aria-live` (arbitrage du 2026-07-29, ci-dessus). */}
          {!actifGrille && !isLoadingZones && territoireZones !== null && visibleZones.length === 0 && searchQuery.trim() !== '' && (
            <p className="data-label-unified text-sm text-center px-2 py-4 break-words">
              {activeTerritoireType === 'com' ? 'Aucune commune' : 'Aucune zone'} ne correspond à « {searchQuery.trim()} »
            </p>
          )}
          </div>
          </div>{/* fin relative wrapper */}
          </div>{/* fin wrapper de contexte flex */}
          </CollapsibleSidebarCard>
        </div>
      </div>

      {/* Card « Couches » — repliée par défaut ; dépliée, c'est ELLE qui prend la
          hauteur et « Territoires » qui se réduit à son en-tête (D2/D4).
          ⚠️ Rendue SOUS CONDITION depuis `backlog-couches-composition-admin` : un tenant
          peut masquer l'encart (`enabled: false`), et ADR-06 masque aussi le cas
          « `enabled: true` mais aucun bloc retenu » — jamais une card à titre et à vide,
          dont l'en-tête `aria-expanded` déplierait un panneau sans contenu. La garantie
          « une card toujours ouverte » survit par la normalisation d'`expandedCard`. */}
      {couchesVisible && (
      <div className={`container-hover-safe ${expandedCard === 'couches' ? 'flex-1 min-h-0' : 'shrink-0'}`}>
        <div className="modern-card shadow-lg fade-in-scale relative overflow-hidden h-full flex flex-col">
            <CollapsibleSidebarCard
              label="Couches"
              icon={<MapIcon size={20} color="var(--color-accent-ink-site)" />}
              // Mode CONTRÔLÉ : l'état vit dans `expandedCard`, partagé avec le
              // sélecteur de territoire — c'est ce qui rend les deux dépliages
              // mutuellement exclusifs sans effect de synchronisation (ADR-25-03).
              isExpanded={expandedCard === 'couches'}
              // ⚠️ EXACTEMENT le même handler que la card « Territoires », et c'est
              // voulu : avec deux volets, « replier celui-ci » et « déplier l'autre »
              // sont le même geste. Écrire deux expressions différentes donnerait deux
              // vérités à maintenir pour un seul comportement.
              // ⚠️ Le repli vers `'communes'` et non `null` : « zéro card ouverte »
              // reste non représentable (le type l'interdit), même si le chevron a
              // désormais toujours une action (revue du porteur).
              onToggle={() => setExpandedCard(p => (p === 'couches' ? 'communes' : 'couches'))}
              // La signature reste visible card REPLIÉE (D3) : elle vivait dans le
              // bloc qui devient la zone repliable, l'y laisser la ferait disparaître.
              footer={
                <div className="mt-3 pt-2">
                  <div className="text-center">
                    <p className="text-xs text-gray-600">
                      Une production{' '}
                      <a
                        href="https://memoireduvivant.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-gradient hover:underline"
                      >
                        Mémoire du Vivant
                      </a>
                    </p>
                  </div>
                </div>
              }
              // Padding porté par le wrapper plutôt que re-padder header, contenu et
              // footer séparément. ⚠️ Pas de `.modern-card` ici : elle est déjà sur le
              // conteneur ci-dessus (D2 de 25-2) — l'ajouter ferait une double enveloppe.
              className="px-2 pt-4 pb-4 flex-1 min-h-0 flex flex-col"
              // ⚠️ `flex flex-col` a quitté cette prop — même motif que la card
              // « Territoires » ci-dessus : la région révélée est un grid animé.
              contentClassName="flex-1 min-h-0"
            >
              {/* Wrapper de CONTEXTE (voir card « Territoires ») — rend aux enfants le
                  `flex flex-col` retiré de `contentClassName`, rien d'autre. */}
              <div className="h-full min-h-0 flex flex-col">
              {/* ⚠️ `flex-1 min-h-0` et NON un plafond en `vh` (25-7 / D4). 25-5 avait dû
                  poser un `max-h-[30vh]` MESURÉ pour empêcher le choroplèthe inline
                  (~525 px de contenu) d'écraser la liste des territoires quand les DEUX
                  cards étaient ouvertes en même temps. L'accordéon strict (D2) supprime
                  cette situation : le pansement a perdu sa justification, et avec lui les
                  trois viewports d'arbitrage qui le documentaient.
                  ⚠️ Ne pas réintroduire de hauteur en `vh` ici : un `max-height` en `vh`
                  borne par rapport à l'ÉCRAN, alors que le partage de hauteur se joue
                  entre deux cards d'un même flex — c'est ce désaccord qui avait rendu le
                  premier jet (`60vh`) inopérant sur les trois viewports.

                  ⚠️ `pr-1` est la GOUTTIÈRE : sans elle l'ascenseur mange la bordure
                  droite du champ de recherche taxo (défaut remonté par la revue du
                  porteur, 2026-07-27). Elle reste utile même sans plafond — la zone
                  scrolle toujours sur petit écran.

                  ⚠️ Ce conteneur est SCROLLABLE : c'est pourquoi le portail du dropdown
                  taxo écoute `scroll` en CAPTURE (un `scroll` ne bouillonne pas — sans la
                  capture, le dropdown resterait figé pendant que le champ glisse dessous). */}
              <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              {/* Toggles compacts.
                  ⚠️ Le toggle « Communes » n'est PAS composable (ADR-02) : c'est le contrôle
                  de la couche de territoires elle-même, pas une option de confort. Le
                  masquer laisserait une carte dont on ne peut plus afficher les zones.
                  Décision explicite — ne pas la « compléter » en revue. */}
              <div className="space-y-2">
                <ToggleSwitch
                  label={libelleType(activeTerritoireType, types, 'pluriel')}
                  checked={showCommunes}
                  onChange={setShowCommunes}
                />
                {/* ⚠️ Le Relief est PHYSIQUEMENT au-dessus de « Bâtiments 3D », et c'est le
                    SEUL endroit où cette exigence peut se satisfaire (story
                    `backlog-carte-terrain-3d`, D2). L'ordre de `LAYER_BLOCK_IDS` n'a aucun
                    effet visuel ici — `blocks` n'y sert qu'à un test d'appartenance, à la
                    différence de `share_config.tabs` où l'ordre stocké EST l'ordre. Déplacer
                    l'entrée du registre en croyant déplacer ce toggle est l'erreur à ne pas
                    faire ; l'ordre DOM est verrouillé par `Sidebar.composition.test.tsx`.
                    ⚠️ `setTerrain3D` et non `setState` : c'est LUI qui arme `terrain3dTouched`
                    (D6), sans quoi le défaut tenant recocherait la case à l'arrivée de la
                    config — le visiteur se retrouvant dans la vue inclinée qu'il vient de
                    refuser, le pitch n'étant pas restauré au décochage (D9). */}
                {/* L'estompage IGN se lit à plat (story backlog-fonds-libres-9) : même
                    interrupteur, même place, son libellé dit ce qu'il allume. */}
                {bloc('terrain3d') && (
                  <ToggleSwitch
                    label={reliefAPlat(layers.relief) ? 'Relief ombré' : 'Relief 3D'}
                    checked={terrain3d}
                    onChange={setTerrain3D}
                  />
                )}
                {/* Story backlog-fonds-libres-10 (AC5, D10-1) : sur un fond sans couche `building`
                    (IGN, VersaTiles, raster, fond personnalisé), la case est grisée, éteinte, et
                    dit pourquoi. `show3D` n'est PAS touché : revenu sur un fond compatible, le
                    choix du visiteur se réapplique sans geste. */}
                {bloc('buildings3d') && (
                  <ToggleSwitch
                    label="Bâtiments 3D"
                    checked={show3D && batiments3dPossibles}
                    onChange={setShow3D}
                    disabled={!batiments3dPossibles}
                    aide={batiments3dPossibles ? undefined : 'Pas de bâtiments sur ce fond de plan.'}
                  />
                )}
              </div>

              {/* Fonds de plan — dropdown EN PLACE, plus une entrée à panneau (25-4 /
                  ADR-25-03). Volontairement HORS du `space-y-2` ci-dessus : ce n'est
                  pas un toggle, il ne doit pas en feindre la forme.
                  Masqué sous 2 fonds : une liste déroulante à une option n'est pas un
                  choix (acquis D5 de la story révoquée). Cas réel : un tenant dont la
                  config admin ne retient qu'un style.
                  ⚠️ Le toggle admin `basemaps` est une SECONDE condition, pas un
                  remplacement (T3 / AC11) : un tenant qui autorise le bloc mais n'expose
                  qu'un seul fond ne doit toujours PAS voir de liste à une option. Les deux
                  raisons de masquer sont indépendantes — la conjonction est le contrat.
                  ⚠️ La conjonction n'est plus écrite ICI (2ᵉ revue adverse) : le `&&
                  availableBasemaps.length > 1` de cette ligne était une SECONDE vérité, que
                  `isCouchesPanelVisible` ne voyait pas — d'où une card vide chez un tenant à
                  un seul fond ne gardant que ce bloc. La condition externe est déclarée une
                  fois, dans `blocsSupprimes`, et `bloc()` la porte pour tout le monde. */}
              {bloc('basemaps') && (
                <div className="mt-4">
                  {/* Dans le menu sous 1024 px (feuille plein écran, backlog-smartphone-5), le
                      contrôle est une ligne « Fonds de plan : {fond} › » qui porte déjà le nom :
                      le libellé le répéterait juste au-dessus. */}
                  {!enFeuille && (
                    <label className="flex items-center gap-2 text-sm font-bold mb-2">
                      <Globe size={18} color="var(--color-accent-ink-site)" aria-hidden="true" />
                      <span className="text-gradient">Fonds de plan</span>
                    </label>
                  )}
                  {/* ⚠️ `selectedSingle` et NON `placeholder={nom du fond actif}` (D2) :
                      le montage historique affichait bien le nom au repos, mais laissait
                      `selectedSingle` à `undefined` — donc AUCUNE option ne portait
                      `aria-selected="true"` dans le listbox ouvert. Ici le nom au repos
                      est résolu par `displayLabel` (même rendu) ET l'option active est
                      annoncée. Pas d'`onClear` : « effacer le fond de plan » n'a pas de
                      sens, il y en a toujours un.

                      ⚠️ LE `placeholder` DOIT ÊTRE LE TEXTE DU `<label>` CI-DESSUS, MOT
                      POUR MOT. `CustomSelect` en fait l'`aria-label` du trigger ET du
                      listbox ([CustomSelect.tsx:165] et [:245]) — c'est donc lui, et non
                      le `<label>`, qui porte le NOM ACCESSIBLE du contrôle. Le `<label>`
                      n'a ni `htmlFor` ni contrôle enveloppé : il est inerte pour l'arbre
                      d'accessibilité, il ne sert qu'à l'œil. Les désynchroniser rouvrirait
                      la violation WCAG 2.5.3 « Label in Name » que la revue de 25-4 a
                      corrigée : le contrôle s'annonçait « Choisir un fond » alors que
                      l'écran affichait « Fonds de plan », si bien qu'un utilisateur en
                      commande vocale disant « Fonds de plan » ne déclenchait rien. C'est
                      aussi la convention des autres sites de `CustomSelect` (douze sites JSX dans
                      quatre fichiers au 2026-10-09, backlog-smartphone-5 F1), où le `placeholder` est
                      toujours le NOM DU CHAMP (« Statuts de listes rouges », « Tous les
                      règnes »), jamais une invite à l'impératif. Verrouillé par un test. */}
                  <CustomSelect
                    placeholder="Fonds de plan"
                    selectedSingle={mapStyle}
                    options={availableBasemaps.map(({ key, name }) => ({ value: key, label: name }))}
                    onChange={setMapStyle}
                    className="w-full"
                  />
                </div>
              )}

              {/* Choroplèthe — INLINE depuis 25-5 (ADR-25-03) : plus d'entrée-bouton,
                  plus de sous-panneau, plus de pastille ni de chip tronqué à 8
                  caractères. La métrique active est signalée par le surlignage de son
                  bouton dans `ChoroplethControls`, et le filtre actif par le chip
                  ENTIER et retirable de `ChoroplethTaxoSearch` — le rendre deux fois,
                  dont une version tronquée, était une redondance du temps où le réglage
                  vivait derrière un panneau.
                  ⚠️ La SEULE condition admise ici est la COMPOSITION TENANT (story
                  backlog-couches-composition-admin) : une valeur venue de la config admin,
                  stable pour toute la session, jamais un état d'interface. L'interdit de
                  25-5 visait un état de présentation local — `activePanel` déguisé en
                  `showChoropleth: boolean` — et il tient mot pour mot.
                  ⚠️ `opacity` et `choropleth_filters` sont les ENFANTS de ce bloc (ADR-05) :
                  ils passent en props plutôt que d'être relus du store un cran plus bas.
                  Le parent n'allume jamais, il éteint — gate à sens unique.
                  ⚠️ Placé APRÈS « Fonds de plan » (AC2) — inversion assumée par rapport
                  à l'ordre historique : le bloc court passe avant le bloc long, et le
                  choroplèthe devient la section terminale, celle dont le dropdown a le
                  plus besoin de place sous lui. */}
              {bloc('choropleth') && (
                <ChoroplethSection
                  showOpacity={bloc('opacity')}
                  showFiltres={bloc('choropleth_filters')}
                />
              )}
              </div>
              </div>{/* fin wrapper de contexte flex */}
            </CollapsibleSidebarCard>
        </div>
      </div>
      )}
    </nav>
  )
}
