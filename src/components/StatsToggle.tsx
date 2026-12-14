// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Le chipset « Statistiques » de la page TERRITOIRE (groupé par section depuis 28-3.4).
 *
 * Le markup des cases, des groupes, des comptes et du saut vit dans `ChipsetSections`
 * (`src/components/filters/`), partagé avec le chipset de la fiche : ce fichier ne décide plus
 * que de DEUX choses — d'où viennent les cases (le singleton d'état territoire), et sous quel
 * gabarit le panneau devient une feuille plein écran.
 *
 * ⛔ **Le prédicat de gabarit est POSITIF** (G11) : `useGabarit()` est TRI-ÉTAT et
 * `null !== 'large'` vaut `true`, ce qui monterait la feuille sur un écran de bureau le temps
 * d'un frame. Même prédicat, mot pour mot, que la barre de filtres et que le chipset de la
 * fiche — sans quoi un seul des deux mondes basculerait.
 *
 * ⚠️ **`useMobileInitialCollapse` a disparu d'ici, et ce n'est pas un oubli** (F8/AC8) : sous
 * `petit` et `moyen` le panneau s'ouvre désormais sur clic, donc il EST replié par
 * construction ; sous `large` il n'a jamais été replié. Le hook n'a plus de cas — exactement ce
 * qui est arrivé à la barre de filtres en 28-3.3. Le rajouter « par symétrie » ferait un
 * déclencheur qu'il faut déplier avant de pouvoir l'ouvrir.
 */

import { useEffect, useId, useMemo, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { ChevronDown } from 'lucide-react'
import { STATS_REGISTRY } from '../lib/statsRegistry'
import type { StatsKeys } from '../lib/statsRegistry'
import { useGabarit } from '../hooks/useGabarit'
import { useClesAfficheesTerritoire } from '../hooks/useGroupesAffichesTerritoire'
import { sommaireActif, type DispositifSections } from '../lib/layoutMonde'
import type { SegmentLayout } from '../lib/charts/composerAffichage'
import ChipsetSections, { annonceStatsAffichees, ICONE_CHIPSET, type CaseChipset } from './filters/ChipsetSections'
import FilterSheet from './filters/FilterSheet'
import FilterSheetTrigger from './filters/FilterSheetTrigger'
import FilterSheetFooter from './filters/FilterSheetFooter'

interface StatsToggleProps {
  /**
   * Le dispositif de sections du monde `territoire`, dérivé une fois par le client de la page
   * (`deriverDispositif`, story `backlog-sommaire-11a`). Requis : un hôte oublieux ne compile pas.
   */
  dispositif: DispositifSections
  /**
   * Les groupes du chipset : la SORTIE UNIQUE de l'hôte (`segmentsDeLaSurface`, story
   * `backlog-sommaire-12`, AC2), la même valeur que lit son sommaire. Requise : jamais recalculée ici.
   */
  segments: readonly SegmentLayout<string>[]
  compactPadding?: boolean
  noBottomMargin?: boolean
  isLocked?: boolean
}

/**
 * Le libellé d'une case territoire, surcharge admin comprise. Partagé avec les pilules du sommaire
 * (story `backlog-sommaire-12`, AC7) : la pilule porte le nom de la case, jamais un second libellé.
 */
export function libelleCaseTerritoire(key: string, adminStatsLabels: Readonly<Record<string, string>>): string {
  return adminStatsLabels[key] ?? STATS_REGISTRY.find((s) => s.key === key)?.title ?? key
}

export default function StatsToggle({ dispositif, segments, compactPadding = false, noBottomMargin = false, isLocked = false }: StatsToggleProps) {
  const { visibleStats, toggleStatVisibility, clearAllStats, adminEnabledStats, adminStatsLabels } = useAppStore()
  // Story `backlog-sommaire-11b` (AC4) : les cases actives suivent l'ordre AFFICHÉ par la grille,
  // jamais `statsOrder` brut : la case cochée en deuxième est le graphique affiché en deuxième.
  const ordreAffiche = useClesAfficheesTerritoire()
  const gabarit = useGabarit()
  const [isOpen, setIsOpen] = useState(true)
  const [feuilleOuverte, setFeuilleOuverte] = useState(false)
  /** ⚠️ `useId` : ce composant est monté DEUX FOIS sur la page de comparaison (T0.3, F5). */
  const feuilleId = useId()
  const enFeuille = gabarit === 'petit' || gabarit === 'moyen'
  /**
   * **LE TENANT A-T-IL DES SECTIONS ?** (story `backlog-sommaire-11a`, AC2, D-S4, D-S8)
   *
   * ⛔ **Le prédicat est appelé ICI, jamais réinliné** (garde `sommaireActifCablage.test.ts`,
   * valve `sommaire-actif-exempt: <raison>`) : un troisième exemplaire ferait diverger les deux
   * mondes en silence, une rangée plate sur une page et des titres de section sur la suivante.
   *
   * Aucune section : l'encart « Statistiques » d'origine, à plat, sur tous les appareils. Le
   * prédicat ne dépend plus du gabarit : il est connu dès le premier rendu, sans rendu transitoire.
   */
  const groupementAutorise = sommaireActif(dispositif)

  /**
   * ⛔ **LA FEUILLE NE SURVIT PAS À LA SORTIE DE SON GABARIT** — garde reprise mot pour mot de
   * `FilterBar.tsx:142-147` et `FicheFiltres.tsx:255-260`, qui manquait aux DEUX chipsets
   * (revue adverse du 2026-09-12, panne reproduite par sonde).
   *
   * `useGabarit` est VIVANT (il écoute `change`) : `enFeuille` retombe dès qu'une tablette
   * ouverte en portrait passe en paysage, qu'un écran est branché, ou qu'un clavier logiciel
   * redimensionne le viewport. Sans cette remise à zéro, deux défauts s'enchaînaient, et le
   * second est visible par n'importe qui : le dialogue était retiré en pleine interaction sans
   * que rien ne le ferme (le `returnFocus` de `FocusLock` visant un déclencheur lui aussi
   * démonté, le focus retombait sur `<body>`), et le RETOUR au gabarit étroit **ROUVRAIT le
   * panneau plein écran spontanément, sans clic**.
   */
  useEffect(() => {
    if (!enFeuille) setFeuilleOuverte(false)
  }, [enFeuille])

  if (isLocked) return null

  // Stats actives dans l'ordre affiché (le store garde l'ordre de clic, la grille replie)
  const activeStats: CaseChipset[] = ordreAffiche.map(key => ({
    key,
    label: libelleCaseTerritoire(key, adminStatsLabels),
  }))

  // Stats inactives dans l'ordre du registre (exclure celles désactivées en admin)
  // ⚠️ Le filtre admin porte sur les INACTIFS et pas sur les ACTIFS : asymétrie PRÉEXISTANTE,
  // sans conséquence pratique (`setStatsFromURL` applique le même filtre en amont). ⛔ Ne pas
  // la « corriger » au passage : elle changerait ce que rend un lien partagé.
  const inactiveStats: CaseChipset[] = STATS_REGISTRY
    .filter(s => !visibleStats[s.key as StatsKeys])
    .filter(s => adminEnabledStats === null || adminEnabledStats.includes(s.key))
    .map(s => ({ key: s.key, label: libelleCaseTerritoire(s.key, adminStatsLabels) }))

  /**
   * ⛔ **ZÉRO CASE RENDABLE ⇒ AUCUN ENCART**, jamais un titre suivi de rien — la doctrine
   * `isCouchesPanelVisible` (« un `aria-expanded` qui déplie du vide est le pire cas d'a11y de
   * la série »), que le jumeau `FicheStatsToggle.tsx` applique déjà et que ce fichier n'avait
   * pas. Deux chipsets qui divergent sur la règle que la story déclare partager : relevé en
   * revue adverse le 2026-09-12, reproduit par sonde.
   *
   * ⚠️ **L'état est atteignable par l'admin, pas par le visiteur** : `/admin/statistiques` peut
   * désactiver toutes les visualisations (`adminEnabledStats = []`), et `statsOrder` est alors
   * vide lui aussi. La card à chevron vide, sous `large`, préexistait à cette story ; **le
   * déclencheur qui ouvre une feuille plein écran vide est neuf** — c'est lui qui fait passer le
   * défaut d'inesthétique à cul-de-sac, puisqu'il faut refermer un dialogue pour en sortir.
   */
  if (activeStats.length === 0 && inactiveStats.length === 0) return null

  const retirer = (key: string) => toggleStatVisibility(key as StatsKeys)
  const afficher = (key: string) => toggleStatVisibility(key as StatsKeys)

  if (enFeuille) {
    return (
      /* ⚠️ **`compactPadding` est SANS OBJET ici, et ce n'est pas un oubli** (revue adverse du
         2026-09-12) : il ne règle que le rembourrage de la card `.modern-card`, que cette branche
         ne rend pas — le cadre est devenu un déclencheur. `TerritoirePageClient.tsx:690` le passe
         pourtant à `true`, d'où cette ligne : un prop silencieusement inerte sous deux gabarits
         sur trois se relit comme un défaut de câblage. `noBottomMargin`, lui, garde son sens (il
         règle l'espace SOUS le bloc, qui existe dans les deux présentations). */
      <div className={noBottomMargin ? '' : 'mb-8'}>
        <FilterSheetTrigger
          count={activeStats.length}
          open={feuilleOuverte}
          onOpen={() => setFeuilleOuverte(true)}
          controlsId={feuilleId}
          label="Statistiques"
          annonce={annonceStatsAffichees(activeStats.length)}
          icone={ICONE_CHIPSET}
          testId="stats-sheet-trigger"
        />

        {feuilleOuverte && (
          <FilterSheet
            id={feuilleId}
            onClose={() => setFeuilleOuverte(false)}
            /* Les deux disent la MÊME chose, volontairement : un `h2` visible et un nom
               accessible qui divergent donnent deux noms concurrents à la même boîte. */
            ariaLabel="Statistiques"
            title="Statistiques"
            icone={ICONE_CHIPSET}
            testId="stats-sheet"
            closeLabel="Fermer les statistiques"
            footer={
              <FilterSheetFooter
                onClose={() => setFeuilleOuverte(false)}
                onClearAll={activeStats.length > 0 ? clearAllStats : undefined}
                /* AC14 — nom DISTINCT de celui du pied des filtres, sur la même page. */
                clearAllAriaLabel="Tout effacer les statistiques"
              />
            }
          >
            <ChipsetSections
              actifs={activeStats}
              inactifs={inactiveStats}
              onRetirer={retirer}
              onAfficher={afficher}
              /* ⛔ Repliés : la feuille EST l'état replié (D3/AC8). */
              groupesOuvertsParDefaut={false}
              groupementAutorise={groupementAutorise}
              segments={segments}
              /* Sauter derrière un panneau plein écran opaque ne montre rien (D8). */
              onAvantSaut={() => setFeuilleOuverte(false)}
            />
          </FilterSheet>
        )}
      </div>
    )
  }

  return (
    <div className={`modern-card z-filters shadow-xl fade-in-up ${noBottomMargin ? '' : 'mb-8'} ${compactPadding ? 'p-3' : ''}`}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <ICONE_CHIPSET size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-xl font-bold text-gradient">Statistiques</span>
          <button
            type="button"
            onClick={() => setIsOpen(v => !v)}
            className="shrink-0 flex items-center justify-center w-6 h-6 rounded-md border border-field-border/50 input-search-bg"
            aria-expanded={isOpen}
            aria-label="Plier statistiques"
          >
            <ChevronDown
              size={14}
              color="var(--color-accent-ink-site)"
              strokeWidth={2.5}
              className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="mt-4">
          <ChipsetSections
            actifs={activeStats}
            inactifs={inactiveStats}
            onRetirer={retirer}
            onAfficher={afficher}
            /* ⛔ DÉPLIÉS sous `large` (D3) : sur bureau le chipset est un inventaire visible, et
               le replier serait « la table des matières là où on attendait un observatoire ».
               C'est aussi ce qu'exigent les 18 suites E2E qui cochent leurs cases sans jamais
               déplier un groupe. */
            groupesOuvertsParDefaut
            groupementAutorise={groupementAutorise}
            segments={segments}
            onToutEffacer={clearAllStats}
          />
        </div>
      )}
    </div>
  )
}
