// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { TypeTerritoireResolu } from '@/lib/typesTerritoire'
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react'
import { Landmark, X, Search, Home, ClipboardList, Eye, Leaf, Map as MapIcon, Globe } from 'lucide-react'
import Map from '../components/Map'
import WelcomePopup from '../components/WelcomePopup'
import { popupForSurface } from '../lib/editorialPopups'
import Sidebar from '../components/Sidebar'
import StatsPanel from '../components/StatsPanel'
import { useAppStore } from '../store/useAppStore'
import { formatNumberFull } from '../utils/formatters'
import { MAPTILER_CONFIG } from '../config/maptiler'
import { PREDEFINED_BASEMAPS, fondsParDefaut } from '../lib/basemapConfig'
import type { AdminConfig } from '../lib/adminConfig'
import { loadGlobalStats } from '@/lib/data/home'
import AxeBanner from '@/components/layout/AxeBanner'
import ProvenanceLigne from '@/components/ProvenanceLigne'
import { useProvenance } from '@/components/ProvenanceProvider'
import { libelleEspeces } from '@/lib/provenance'
import { resolveTitleForAxe, resolveSubtitleForAxe } from '@/lib/seoEspece'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import type { AppMode } from '@/lib/appMode'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { WIDE_LAYOUT_QUERY } from '@/lib/responsive/breakpoints'
import { useChoroplethData } from '@/hooks/useChoroplethData'
import { BoutonMenu, CompteursMenu, DialogueMenu, useEtatMenu } from '@/components/navigation/MenuPage'
import type { BoiteCadrage } from '@/lib/zonage/cadrageEmprise'

// Breakpoint du layout accueil : le gabarit `large` (≥ 1024px, story 28-1.4) monte la
// variante bureau (carte + sidebar côte à côte) ; en dessous, la variante étroite (carte
// pleine largeur + menu hamburger). Le seuil n'est PAS redéclaré ici : `WIDE_LAYOUT_QUERY`
// et la classe Tailwind `lg:` du JSX ci-dessous nomment le même nombre, une seule fois,
// dans `src/lib/responsive/breakpoints.ts`.

const WELCOME_POPUP_FIT_BOUNDS_DELAY_MS = 1500

interface HomePageProps {
  basemapsConfig: AdminConfig['basemaps']
  featuresConfig: AdminConfig['features']
  /** Story backlog-territoires-5 (D5-11) : la liste résolue serveur (`getTypesTerritoire`). */
  typesTerritoire: TypeTerritoireResolu[]
  editorialConfig: AdminConfig['editorial']
  seoConfig: AdminConfig['seo']
  /**
   * Story A3 (AC11) — mention de source des CONTOURS, **déjà résolue** par le Server
   * Component (`attributionGeo(seo)`). ⛔ Jamais `seoConfig.geo_attribution` lu à cru ici :
   * le résolveur est ce qui transforme une chaîne blanche en absence.
   */
  attributionGeo?: string
  logoConfig?: AdminConfig['logo']
  themeConfig?: AdminConfig['theme']
  shareConfig?: AdminConfig['share_config']
  shareMenuConfig?: AdminConfig['share_menu']
  mapConstraintsConfig?: AdminConfig['map_constraints']
  /**
   * Boîte de cadrage de l'emprise de l'instance, lue par la page serveur (story
   * `backlog-territoires-3-emprise-instance`, D3-7) ; `null` sans emprise publiée.
   */
  cadrageEmprise?: BoiteCadrage | null
  /**
   * Empreinte du réglage des zones montrées autour du territoire, lue par la page serveur (story
   * `backlog-territoires-6`, D6-7) ; `null` sans emprise publiée. Passée à la carte et à la liste.
   */
  empreinteZonesAccueil?: string | null
  /** L'accueil montre aussi les zones sans observation (story `backlog-zones-vides-2-communes`). */
  zonesVidesAccueil?: boolean
  /**
   * Version des contours en tuiles, lue par la page serveur (story `backlog-contours-4`, D4-1) ;
   * `null` : instance sans VM de contours, la carte garde le chemin GeoJSON.
   */
  versionTuiles?: string | null
  /** Mode d'application (story 12-1). Défaut `'dual'` ⇒ toggle d'axe visible (rétrocompat). */
  appMode?: AppMode
}

export default function HomePageClient({ basemapsConfig, featuresConfig, typesTerritoire, editorialConfig, seoConfig, logoConfig, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, cadrageEmprise = null, empreinteZonesAccueil = null, zonesVidesAccueil = false, versionTuiles = null, attributionGeo, appMode = 'dual' }: HomePageProps) {
  // Story 12-1 (AC6) — en mono-monde, la nav publique masque le toggle d'axe.
  const showAxeToggle = appMode === 'dual'
  // Story backlog-toggle-monde-titre (D1/AC12) — les DEUX titres résolus par la
  // MÊME fonction pure : celui du monde courant (le `<h1>`) et celui du monde
  // d'en face (libellé du lien de bascule). Fallback ultime = constante unique.
  const titreTerritoire = resolveTitleForAxe(seoConfig, 'territoire') || GENERIC_PRODUCT_NAME
  const titreEspece = resolveTitleForAxe(seoConfig, 'espece') || GENERIC_PRODUCT_NAME
  // Le sous-titre passe par le MÊME helper que le titre (et non `seoConfig.subtitle`
  // brut) : ces helpers sont la seule porte d'entrée, sinon on réintroduit ici
  // exactement l'asymétrie inline que la story solde par ailleurs.
  const sousTitreTerritoire = resolveSubtitleForAxe(seoConfig, 'territoire')
  const {
    communeData,
    selectedCommune,
    setSelectedCommune,
    showCommunes,
    setShowCommunes,
    show3D,
    setShow3D,
    mapStyle,
    setMapStyle,
    clickToNavigateMode,
    setClickToNavigateMode,
    activeTerritoireType,
    initPublicConfig,
    setAttributionGeo,
    adminBasemapsConfig,
  } = useAppStore()

  const availableBasemaps = useMemo(() => {
    if (!adminBasemapsConfig) {
      const cles = fondsParDefaut(MAPTILER_CONFIG.apiKey)
      return PREDEFINED_BASEMAPS.filter(b => cles.includes(b.key)).map(b => ({ key: b.key, name: b.name }))
    }
    const labels = adminBasemapsConfig.labels ?? {}
    const predefined = PREDEFINED_BASEMAPS.filter(b => adminBasemapsConfig.predefined.includes(b.key))
    const custom = adminBasemapsConfig.custom
      .map(c => ({ key: c.key, name: labels[c.key] || c.name }))
    return [...predefined.map(b => ({ key: b.key, name: labels[b.key] || b.name })), ...custom]
  }, [adminBasemapsConfig])
  // Story backlog-perf-accueil-payload (F5) — une SEULE instance `<Map>` montée.
  // Les deux variantes de layout (desktop/mobile) restent dans le DOM (chrome léger,
  // pilotées en CSS `hidden`/`flex lg:hidden`), MAIS la carte MapLibre —
  // lourde (parse + rendu WebGL du GeoJSON overview) — n'est montée que dans la
  // variante réellement visible. Tri-état : tant que `isWide === null` (SSR + 1er
  // rendu client), aucune carte n'est montée → on évite un montage « étroit » suivi
  // d'un remount « large » après hydratation sur desktop (= le double montage que
  // cette story corrige). Le franchissement de breakpoint (rare) remonte la carte de
  // l'autre côté ; l'état métier (commune/zone sélectionnée, choroplèthe, type actif)
  // vit dans le store Zustand et survit au remount.
  const isWide = useMediaQuery(WIDE_LAYOUT_QUERY)

  // Cycle de données du choroplèthe accueil (story backlog-choropleth-d) — monté ICI, dans la
  // couche TOUJOURS présente, pas dans `ChoroplethSection` (montée seulement quand la card
  // « Couches » est dépliée). C'est ce qui permet à la carte de se peindre sur le défaut tenant DÈS le
  // chargement (auto-activation), et à l'état de survivre au remount de `<Map>` au franchissement
  // de breakpoint. Bootstrap idempotent (guardé), fetch réactif à l'état du store.
  useChoroplethData()
  // Story backlog-bandeau-7 (D7-1, D7-5) : le menu étroit est le dialogue du menu de la page
  // (`DialogueMenu`), qui porte tout le contrat de modale : portail, `FocusLock`, retours des
  // écrans de choix en pile, `CloseWatcher` et repli Escape sur `window` (la `Sidebar` replie son
  // panneau des types par un écouteur sur `document`, qui passe donc AVANT), fermeture au passage
  // en large. 0 : l'accueil territoire n'a pas de filtres, donc ni badge ni nombre dans le nom.
  const { ouvert: menuOuvert, ouvrir: ouvrirMenu, fermer: fermerMenu } = useEtatMenu(0)
  const [searchTerm, setSearchTerm] = useState('')
  const [globalStats, setGlobalStats] = useState({ totalObs: 0, totalEsp: 0 })
  // Story A5a — tout libellé de compteur d'espèces passe par `libelleEspeces` (garde
  // `provenanceCablage.test.ts`). Sans provenance, `{ libelle: 'Espèces', qualificatif: null }` :
  // rendu identique à avant la story (AC1).
  const libEspeces = libelleEspeces('Espèces', useProvenance())
  const [fitBoundsBlocked, setFitBoundsBlocked] = useState(false)
  const fitBoundsReleaseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Story 12-5 — pop'up éditoriale de la surface territoire (migration douce des
  // champs welcome* legacy comprise, D-s2). Rendue via le composant partagé
  // `WelcomePopup` (extrait du JSX inline, T3/A-10).
  const territoirePopup = useMemo(
    () => popupForSurface(editorialConfig, 'territoire'),
    [editorialConfig],
  )

  useEffect(() => {
    return () => {
      if (fitBoundsReleaseTimeoutRef.current !== null) {
        clearTimeout(fitBoundsReleaseTimeoutRef.current)
        fitBoundsReleaseTimeoutRef.current = null
      }
    }
  }, [])

  // Bloque le fitBounds de la carte pendant l'affichage de la pop'up, le relâche
  // ~1,5 s après sa fermeture (comportement repris à l'identique de l'inline).
  const handlePopupVisibility = useCallback((visible: boolean) => {
    if (visible) {
      setFitBoundsBlocked(true)
      return
    }
    if (fitBoundsReleaseTimeoutRef.current !== null) {
      clearTimeout(fitBoundsReleaseTimeoutRef.current)
    }
    fitBoundsReleaseTimeoutRef.current = setTimeout(() => {
      setFitBoundsBlocked(false)
      fitBoundsReleaseTimeoutRef.current = null
    }, WELCOME_POPUP_FIT_BOUNDS_DELAY_MS)
  }, [])

  useLayoutEffect(() => {
    initPublicConfig(basemapsConfig, featuresConfig, typesTerritoire, themeConfig, shareMenuConfig, mapConstraintsConfig, shareConfig)
    // Story A3 (AC11) — setter DÉDIÉ, hors de la signature positionnelle ci-dessus : son
    // propre commentaire rappelle qu'y oublier une entrée est un échec MUET.
    setAttributionGeo(attributionGeo)
  }, [basemapsConfig, featuresConfig, typesTerritoire, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, initPublicConfig, attributionGeo, setAttributionGeo])

  useEffect(() => {
    loadGlobalStats(activeTerritoireType)
      .then(data => { if (typeof data.totalObs === 'number') setGlobalStats(data) })
      .catch(console.error)
  }, [activeTerritoireType])

  return (
    <main className="h-svh flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]">
      {/* Pop'up d'accueil éditoriale — surface territoire (composant partagé, T3) */}
      <WelcomePopup popup={territoirePopup} onVisibilityChange={handlePopupVisibility} />
      {/* Layout bureau — gabarit `large` (≥ 1024px) avec optimisation hauteur */}
      <div className="hidden lg:flex flex-1 min-h-0 p-2 pb-3 gap-3 overflow-hidden">
        {/* Zone carte avec header et panneau de stats - maintenant à gauche */}
        {/* Pas de marge basse ici : le conteneur externe (`pb-3`) en est le seul propriétaire,
            et la carte finit au niveau de la dernière carte de la sidebar (spec
            alignement-bas-de-page-deux-mondes, jumeau de `EspecesPageClient`). */}
        <div data-testid="accueil-colonne-principale" className="flex-1 flex flex-col min-h-0 fade-in-up gap-2" style={{ animationDelay: '0.1s' }}>
          {/* Header moderne avec style cohérent - hauteur réduite */}
          <div className="shrink-0">
            <div className="flex items-stretch gap-3 fade-in-up">
              {/* Titre principal + lien de bascule de monde (AxeBanner, D10). */}
              <AxeBanner
                variant="desktop"
                title={titreTerritoire}
                subtitle={sousTitreTerritoire}
                otherTitle={titreEspece}
                logoConfig={logoConfig}
                showAxeToggle={showAxeToggle}
              />

              {/* Observations - taille réduite */}
              <div className="modern-card shadow-xl">
                <div className="p-2 h-full flex flex-col items-center justify-center min-w-[100px]">
                  <div className="text-lg font-bold text-gradient mb-0.5">
                    {formatNumberFull(globalStats.totalObs)}
                  </div>
                  <div className="data-label-unified text-sm">
                    Observations
                  </div>
                </div>
              </div>

              {/* Espèces - taille réduite. Le qualificatif (story A5a, AC6) est DÉCLARÉ par
                  l'opérateur, jamais déduit (D-5a-3) ; il vit sous le libellé, qui ne change pas,
                  et `max-w` borne la card pour qu'un qualificatif long ne l'élargisse pas. */}
              <div className="modern-card shadow-xl">
                <div className="p-2 h-full flex flex-col items-center justify-center min-w-[100px] max-w-[160px]">
                  <div className="text-lg font-bold text-gradient mb-0.5">
                    {formatNumberFull(globalStats.totalEsp)}
                  </div>
                  <div className="data-label-unified text-sm">
                    {libEspeces.libelle}
                  </div>
                  {libEspeces.qualificatif && (
                    <div className="text-xs text-gray-600 text-center leading-tight">
                      {libEspeces.qualificatif}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {/* Provenance des chiffres (story A5a, S1) — `null` sans provenance déclarée. */}
            <ProvenanceLigne className="mt-1 px-1" />
          </div>

          {/* Zone carte - s'adapte à l'espace restant */}
          <div className="flex-1 relative min-h-0">
            {/* `accueil.carte` (story backlog-visites-12-contenu-v1) : posée sur le cadre de la SEULE
                carte montée, jamais sur les deux (la visite viserait celle qui est masquée). */}
            <div className="h-full modern-card shadow-xl overflow-hidden" data-tour={isWide === true ? 'accueil.carte' : undefined}>
              {/* Carte montée uniquement côté desktop (F5, instance unique) */}
              {isWide === true && <Map fitBoundsBlocked={fitBoundsBlocked} cadrageEmprise={cadrageEmprise} empreinteZonesAccueil={empreinteZonesAccueil} zonesVidesAccueil={zonesVidesAccueil} versionTuiles={versionTuiles} />}
              <StatsPanel />
            </div>
          </div>
        </div>

        {/* Sidebar moderne, à droite. Story 28-4.3b : 288 px dans la bande 1024-1279
            (32 px rendus au héros), 320 px au-delà de 1280, où LA LARGEUR DE CETTE COLONNE
            est celle d'avant la story (D2). Le préfixe porté par la ligne ci-dessous
            n'ouvre PAS un quatrième gabarit : rien n'apparaît ni ne disparaît à 1280,
            seule une largeur change. C'est ce qui rend sa valve légitime au sens de R1
            (D5, F5).
            ⛔ D2 porte sur CETTE largeur, PAS sur le rendu entier de la sidebar : le
            remède de D7 (`ZoneRow.tsx:176-177`, gouttières à `gap-1`) est inconditionnel
            et s'applique donc AUSSI au-delà de 1280, où il n'était pas nécessaire. Coût
            mesuré : 12 px de respiration dans une rangée de 198, aucune hauteur touchée.
            Le conditionner aurait demandé deux valves G2 de plus pour un gain nul.
            (⚠️ Ne PAS écrire ici le préfixe de la classe suivi de son deux-points : ce
            commentaire est un bloc JSX, et l'heuristique `estCommentaire` de la garde G2
            ne reconnaît que les lignes commençant par `//`, `/*` ou `*`. Une ligne de
            CONTINUATION qui le nommerait deviendrait une violation R3 — mesuré.)
            Ne pas relire « byte-identique » ici : le témoin à 1280 mesure une largeur,
            il est aveugle à une gouttière. */}
        <div
          data-testid="accueil-sidebar"
          className="slide-in-right w-72 xl:w-80 shrink-0 h-full" /* gabarit-exempt: largeur-sidebar-28-4-3b */
          style={{ animationDelay: '0.2s' }}
        >
          {/* `overflow-x-clip` : les côtés restent rognés comme avant (wrappers
              `.container-hover-safe` à marge négative, ombres latérales), mais `clip` ne crée
              pas de conteneur défilant et laisse l'axe vertical visible : l'ombre de la
              dernière carte descend dans les 12 px du conteneur externe. */}
          <Sidebar className="overflow-x-clip" empreinteZonesAccueil={empreinteZonesAccueil} zonesVidesAccueil={zonesVidesAccueil} />
        </div>
      </div>

      {/* Layout étroit — gabarits `petit` et `moyen` (< 1024px) */}
      <div className="flex lg:hidden flex-col h-full">
        {/* Cadre 1 — l'en-tête étroit, UNE `.modern-card` (story backlog-mobile-1, D1/D2).
            Story 28-4.3a (D1/D5/D7) — `p-2`, SANS variante : cette branche couvre PETIT **ET**
            MOYEN (il n'y a que deux branches dans ce shell, pas trois), et l'AC de ratio est
            exigé à 768 px, où plus aucun `max-sm:` ne s'applique. Les 16 px repris ici vont à
            la figure, qui est le seul nœud sans hauteur naturelle.
            Depuis backlog-mobile-1 (décision M1 du porteur) : titre, bascule, compteurs et
            déclencheur du tiroir vivent dans `AxeBanner variant="mobile"`, sur deux lignes à
            hauteur FIXE ; la rangée KPI de 28-4.3a n'est plus un cadre séparé.
            ⛔ Pas d'`aria-live` sur les compteurs du territoire, et c'est une DÉCISION (28-4.3a,
            D5) : statiques et globaux (`globalStats`), les annoncer ferait dire à un lecteur
            d'écran une valeur qui n'a pas changé. Côté `/especes`, la prop est posée.
            ⛔ Le `p-3` et le `min-w-[60px]` du bouton ne sont PAS touchés (28-1.1/D3) : sa
            disposition `flex-row` le fait tenir dans les 44 px de la ligne 2 sans réduire sa
            cible tactile.
            La ligne `provenance` (story A5a, S2) a quitté l'en-tête (D10) : elle qualifie des
            chiffres qui n'y sont plus en petit. Elle est rendue dans le tiroir, sous le
            sous-titre, texte intégral. */}
        <div className="shrink-0 p-2">
          <AxeBanner
            variant="mobile"
            title={titreTerritoire}
            subtitle={sousTitreTerritoire}
            otherTitle={titreEspece}
            logoConfig={logoConfig}
            showAxeToggle={showAxeToggle}
            cellulesKpi={[
              { valeur: formatNumberFull(globalStats.totalObs), libelle: 'Observations' },
              { valeur: formatNumberFull(globalStats.totalEsp), libelle: libEspeces.libelle },
            ]}
            declencheur={
              <BoutonMenu
                nbFiltres={0}
                ouvert={menuOuvert}
                onOuvrir={ouvrirMenu}
                idDialogue="mobile-menu-panel"
                apparence="entete"
                dataTour="accueil.tiroir"
                className="p-3 min-w-[60px] h-full flex flex-row items-center justify-center gap-1.5"
              />
            }
          />
        </div>

        {/* Zone carte — story 28-4.3a (D1/D5) : le SEUL nœud `flex-1 min-h-0` de cette
            branche, tout le reste est `shrink-0` et de hauteur mesurée.
            ⛔ `p-0` sur la card, et ce n'est pas de la cosmétique : `.modern-card` porte
            `1rem` sous 640 et `1.5rem` au-delà (`globals.css:268`, `:655`), soit **32 à
            48 px de hauteur** pris à une card dont le contenu unique est une figure qui doit
            remplir son cadre. Le padding d'une card sans texte EST du chrome, et le budget de
            hauteur se prend sur le chrome, jamais sur la figure (D5). Mesuré : c'est ce qui
            fait passer `/especes` de 0,650 (marge 0,4 px) à 0,698 à 390 × 844 — sans lui,
            l'AC tiendrait à un demi-pixel près, donc ne tiendrait pas.
            ⚠️ La carte MapLibre porte déjà `rounded-2xl overflow-hidden` (`Map.tsx:1235`) :
            sans padding, son arrondi coïncide avec celui de la card, il n'y a pas de coin
            carré qui dépasse. */}
        <div className="flex-1 relative min-h-0 px-2 pb-2">
          <div className="h-full modern-card shadow-xl overflow-hidden p-0" data-tour={isWide === false ? 'accueil.carte' : undefined}>
            {/* Carte montée uniquement côté mobile (F5, instance unique) */}
            {isWide === false && <Map fitBoundsBlocked={fitBoundsBlocked} cadrageEmprise={cadrageEmprise} empreinteZonesAccueil={empreinteZonesAccueil} zonesVidesAccueil={zonesVidesAccueil} versionTuiles={versionTuiles} />}
            <StatsPanel />
          </div>
        </div>

        {/* Menu mobile plein écran. Story backlog-bandeau-7 (D7-1, D7-3, D7-6) : le dialogue du
            menu de la page, titré « Menu » (le nom qu'il portait), ses compteurs au format court,
            le X dans son en-tête (il a quitté la carte « Territoires » de la `Sidebar`). Le
            contenu défile seul (`defilement="contenu"`) : la liste des zones est virtualisée dans
            la `Sidebar`, un défileur parent la déroulerait en entier. Pas de pied (D7-5) : pas de
            filtres, donc pas de N à « voir ». L'`id` reste celui que vise `aria-controls`. */}
        <DialogueMenu
          ouvert={menuOuvert}
          onFermer={fermerMenu}
          id="mobile-menu-panel"
          titre="Menu"
          compteurs={
            globalStats.totalObs > 0 ? (
              <CompteursMenu
                compteurs={[
                  { n: globalStats.totalEsp, singulier: 'espèce', pluriel: 'espèces' },
                  { n: globalStats.totalObs, singulier: 'observation', pluriel: 'observations' },
                ]}
              />
            ) : undefined
          }
          etiquetteFermer="Fermer le menu"
          defilement="contenu"
        >
          <div className="flex-1 min-h-0 overflow-hidden m-3 mb-[calc(0.75rem_+_env(safe-area-inset-bottom))] flex flex-col">
            {/* Ni sous-titre du tenant ni ligne `provenance` dans le tiroir : la liste commence en haut (story `backlog-mobile-10-retrait-i-tiroirs`, D1 et D2). */}
            <Sidebar
              className="overflow-hidden pb-3"
              empreinteZonesAccueil={empreinteZonesAccueil}
              zonesVidesAccueil={zonesVidesAccueil}
              subHeader={
                <button
                  onClick={() => { setClickToNavigateMode(!clickToNavigateMode); fermerMenu() }}
                  aria-pressed={Boolean(clickToNavigateMode)}
                  aria-label={clickToNavigateMode ? 'Désactiver le clic sur la carte pour naviguer' : 'Activer le clic sur la carte pour naviguer'}
                  title={clickToNavigateMode ? 'Désactiver : clic carte → fiche' : 'Activer : clic carte → fiche'}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200 border ${
                    clickToNavigateMode
                      ? 'text-white border-transparent shadow-md'
                      : 'text-gradient bg-white/50 border-field-border/50 hover:bg-white/80'
                  }`}
                  style={clickToNavigateMode ? {
                    background: 'linear-gradient(135deg, #a76528, #2d5016)',
                    border: 'none'
                  } : {}}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" strokeWidth="2" stroke={clickToNavigateMode ? 'white' : '#a76528'}>
                    <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
                    <path d="M13 13l6 6"/>
                  </svg>
                  Clic sur la carte
                </button>
              }
            />
          </div>
        </DialogueMenu>
      </div>
    </main>
  )
}
