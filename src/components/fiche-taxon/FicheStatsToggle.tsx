// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Chipset utilisateur des statistiques ANALYTIQUES de la fiche (prep-postEpic15-3 — AC4).
 *
 * MIROIR VISUEL de `StatsToggle` territoire (chips actifs avec X + chips inactifs à
 * (ré)ajouter + « Tout effacer »), et JAMAIS un import de celui-ci : `StatsToggle` est couplé au
 * singleton `useAppStore` (interdit côté fiche — isolation AD1/CS4). Ici on lit le `ficheStore`
 * FACTORY context-scoped (`statsOrder`/`visibleStats`/`toggleStat`/`clearStats`).
 *
 * ⛔ **Ce que les deux partagent passe par `src/components/filters/`, jamais par l'autre
 * chipset** — y compris une simple chaîne d'annonce : importer `StatsToggle` pour une fonction
 * pure chargerait le module qui construit le singleton territoire, ce que cette isolation
 * existe précisément pour empêcher.
 *
 * Ne rend un chip QUE pour les entrées `userToggleable:true` du contexte (KPI, phéno, top,
 * carte, + statut LR sur espèce) — JAMAIS pour les blocs éditoriaux (`userToggleable:false`,
 * séparation structurelle : ils ne passent pas par `visibleStats`/`statsOrder`).
 *
 * Reduced-motion (C9/AC4bis) : aucune animation JS de réorganisation — la liste se re-rend
 * (apparition/disparition instantanée des cards). Les transitions CSS héritées (`fade-in-up`)
 * sont déjà gatées par la règle globale `prefers-reduced-motion` (globals.css). Rien à gater ici.
 *
 * ## Depuis 28-3.4 : le markup des cases n'est plus recopié, il est PARTAGÉ
 *
 * Le groupement par section, les comptes, l'indicateur de position et le saut vivent dans
 * `ChipsetSections` (`src/components/filters/`), une primitive DUMB que le chipset territoire
 * monte aussi. La recopie que cette docstring décrivait portait sur le MARKUP ; l'isolation
 * AD1/CS4 porte sur l'ÉTAT — et elle est intacte : la primitive n'importe aucun état partagé
 * (garde `storeAgnostic.test.ts`), c'est ce fichier qui lui passe ses cases.
 *
 * ⛔ **Le prédicat de gabarit est POSITIF** (G11), et c'est le MÊME que celui du territoire :
 * sans cette entrée dans la whitelist G10, un seul des deux mondes basculerait en feuille, et
 * un visiteur trouverait une feuille sur une page et une rangée débordante sur la suivante.
 *
 * ⚠️ **Le groupement ne se dérive PAS du catalogue de l'hôte**, mais des cases que CE chipset
 * rend (F1) : le catalogue de la fiche porte cinq blocs éditoriaux `userToggleable:false`, qui
 * ne sont pas des cases. Les lui donner fabriquerait un groupe « Présentation · 0 affichés
 * sur 5 » que rien ne peut jamais remplir.
 */

import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { useGabarit } from '@/hooks/useGabarit'
import { sommaireActif, type DispositifSections } from '@/lib/layoutMonde'
import type { SegmentLayout } from '@/lib/charts/composerAffichage'
import { AUCUNE_CLE_ECARTEE, ordreAffiche, type AffichageFiche } from '@/hooks/groupesAffiches'
import { useGroupesAffichesDeLaFiche } from '@/hooks/useGroupesAffichesFiche'
import { clesDesSectionsIndisponibles, clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import ChipsetSections, {
  annonceStatsAffichees,
  ICONE_CHIPSET,
  type CaseChipset,
} from '@/components/filters/ChipsetSections'
import FilterSheet from '@/components/filters/FilterSheet'
import FilterSheetTrigger from '@/components/filters/FilterSheetTrigger'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { ficheAnalyticalKeys } from '@/lib/visu/ficheVisibility'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { FicheContext } from '@/lib/fiches/types'
import type { TaxonRangSupra } from '@/lib/taxonRang'

interface FicheStatsToggleCommunProps {
  /** SSR-hint admin (story 12-2) — retire les visus masquées du chipset. */
  visuConfig?: AdminVisuConfig
  /**
   * L'ordre admin des visus : le monde `espece` de `layout_config` aplati, dérivé UNE fois par le
   * Content (`aplatirMonde`, story `backlog-sommaire-10`). Requis : un câblage oublié ne compile pas.
   */
  ordreFiche: readonly string[]
  /**
   * Le dispositif de sections du monde `espece`, dérivé une fois par le Content
   * (`deriverDispositif`, story `backlog-sommaire-11a`). Requis : un hôte oublieux ne compile pas.
   */
  dispositif: DispositifSections
  /**
   * Les groupes du chipset : la SORTIE UNIQUE de l'explorable (`segmentsDeLaSurface`, disponibilité
   * de la story 7 comprise, story `backlog-sommaire-12`, AC2), la même valeur que lit son sommaire.
   * Requise : jamais recalculée ici.
   */
  segments: readonly SegmentLayout<string>[]
  /**
   * L'affichage de la fiche (story `backlog-sommaire-11b`, AC4) : les cases actives suivent l'ordre
   * AFFICHÉ par la grille (mêmes groupes, même hook), jamais `statsOrder` brut. Requis.
   */
  affichage: AffichageFiche
  /**
   * Le bandeau KPI est-il ÉPINGLÉ en tête ? (story `backlog-kpi-placement-2-rendu-fiche`, AC7 /
   * décision 4). `true` ⇒ `'fiche.kpi'` DISPARAÎT du chipset.
   *
   * ⚠️ Divergence ASSUMÉE avec le précédent `fiche.especes`, qui reste piloté par le chipset bien
   * qu'hors grille : un élément épinglé AU-DESSUS du cadre Statistiques, décochable depuis un
   * contrôle situé EN DESSOUS de lui, est l'action à distance que le refus du glisser-déposer
   * visait à éviter. Conséquence à ne PAS traiter comme un bug : en mode `'entete'` le visiteur
   * perd la possibilité de masquer le bandeau ; l'admin la garde entière (`visu_config.hidden`).
   */
  kpiEpingle?: boolean
  /**
   * Les visus que les DONNÉES du taxon retirent (story `backlog-admin-31`, AC4, D2 : absence pure
   * jusque dans le chipset). Même règle que le seuil de rang ci-dessus : une pastille dont la
   * carte ne se rendrait pas, ou se rendrait dégénérée, est trompeuse. Source :
   * `clesRetireesSurCubesConnus` (`src/lib/fiches/conditionsDonnees.ts`), qui ne juge que les cubes
   * CHARGÉS. Absent (fiche espèce, ou cubes en vol) ⇒ chipset inchangé, la pastille disparaît à
   * l'arrivée du cube comme la carte (anti-saut C.4).
   */
  clesRetirees?: ReadonlySet<string>
}

/**
 * Le contexte fiche borne les chips aux entrées analytiques de ce contexte. Le rang courant
 * (story backlog-fiche-admin-seuil-rang-visu) retire du chipset les visus dont le seuil de rang
 * l'exclut ; il est REQUIS sur une fiche taxon (revue de la story `backlog-sommaire-7`) : sans lui,
 * `contexteFiche` ne rend aucun contexte de disponibilité et le chipset lirait la fiche comme le
 * monde territoire, sections réservées à l'espèce comprises. Hors taxon, pas de rang (seuil ignoré, AC5).
 */
export type FicheStatsToggleProps = FicheStatsToggleCommunProps &
  (
    | { context: Extract<FicheContext, 'taxon'>; rang: TaxonRangSupra }
    | { context: Exclude<FicheContext, 'taxon'>; rang?: null }
  )

export default function FicheStatsToggle({ context, visuConfig, ordreFiche, dispositif, segments, affichage, rang = null, kpiEpingle = false, clesRetirees }: FicheStatsToggleProps) {
  /**
   * L'ordre affiché (story `backlog-sommaire-11b`, AC4) : les groupes de la grille, mêmes clés
   * écartées que ses gates de données (`clesRetirees`, d'identité stable chez l'hôte). La case cochée
   * en deuxième est le graphique affiché en deuxième, jamais celui cliqué en deuxième.
   */
  const { groupes } = useGroupesAffichesDeLaFiche(affichage, clesRetirees ?? AUCUNE_CLE_ECARTEE)
  const visibleStats = useFicheStore((s) => s.visibleStats)
  const toggleStat = useFicheStore((s) => s.toggleStat)
  const clearStats = useFicheStore((s) => s.clearStats)
  const [ouvert, setOuvert] = useState(true)
  const gabarit = useGabarit()
  const [feuilleOuverte, setFeuilleOuverte] = useState(false)
  const feuilleId = useId()
  const enFeuille = gabarit === 'petit' || gabarit === 'moyen'
  /**
   * **LE TENANT A-T-IL DES SECTIONS ?** (story `backlog-sommaire-11a`, AC2, D-S4, D-S8)
   *
   * ⛔ **Le prédicat est appelé ICI, jamais réinliné** (garde `sommaireActifCablage.test.ts`,
   * valve `sommaire-actif-exempt: <raison>`), et c'est le même appel que le jumeau territoire :
   * un seul monde câblé ferait une rangée plate sur une page et des titres sur la suivante.
   *
   * Aucune section : l'encart « Statistiques » d'origine, à plat, sur tous les appareils.
   */
  const groupementAutorise = sommaireActif(dispositif)
  /**
   * Les graphiques des sections indisponibles sur cette fiche (étape 2, story 7) n'ont ni segment ni
   * carte : pas de case non plus, sinon elle tombe dans « Autres » et ne fait rien de visible (revue
   * 11a). Les groupes, eux, arrivent en prop (`segments`, sortie unique de l'hôte).
   */
  const clesIndisponibles = useMemo(() => {
    const ctx = contexteFiche(context, rang)
    return ctx
      ? clesDesSectionsIndisponibles(dispositif.blocs, ctx, clesRendablesFiche(ctx, visuConfig ?? EMPTY_VISU_CONFIG, kpiEpingle))
      : (new Set<string>() as ReadonlySet<string>)
  }, [dispositif.blocs, context, rang, visuConfig, kpiEpingle])

  /**
   * ⛔ **LA FEUILLE NE SURVIT PAS À LA SORTIE DE SON GABARIT** — garde reprise mot pour mot de
   * `FicheFiltres.tsx:255-260` et `FilterBar.tsx:142-147`, qui manquait aux DEUX chipsets (revue
   * adverse du 2026-09-12, panne reproduite par sonde sur le jumeau territoire).
   *
   * `useGabarit` est VIVANT (il écoute `change`) : `enFeuille` retombe dès qu'une tablette
   * ouverte en portrait passe en paysage, qu'un écran est branché, ou qu'un clavier logiciel
   * redimensionne le viewport. Sans cette remise à zéro, le dialogue était retiré en pleine
   * interaction sans que rien ne le ferme (`returnFocus` visant un déclencheur lui aussi démonté
   * ⇒ focus sur `<body>`), et le RETOUR au gabarit étroit **ROUVRAIT le panneau spontanément**.
   *
   * ⚠️ Le prédicat est calculé ICI, au-dessus du retour anticipé « zéro chip » : un `useEffect`
   * placé après lui serait un hook conditionnel.
   */
  useEffect(() => {
    if (!enFeuille) setFeuilleOuverte(false)
  }, [enFeuille])

  // Clés analytiques (userToggleable) du contexte, filtrées admin (masquées retirées)
  // + ordre admin — seule source des chips (12-2 / T5).
  // Story `backlog-admin-31` (AC4) : moins les clés que les données du taxon retirent.
  const analyticalKeys = ficheAnalyticalKeys(context, visuConfig ?? EMPTY_VISU_CONFIG, ordreFiche, rang, kpiEpingle).filter(
    (k) => !clesRetirees?.has(k) && !clesIndisponibles.has(k),
  )
  const analyticalSet = new Set(analyticalKeys)

  // Actifs = ordre AFFICHÉ (story backlog-sommaire-11b), restreint aux analytiques du contexte.
  const actifs = ordreAffiche(groupes).filter((k) => analyticalSet.has(k))
  // Inactifs = analytiques du contexte non visibles, dans l'ordre du registre.
  const inactifs = analyticalKeys.filter((k) => !visibleStats[k])

  // ⛔ ZÉRO CHIP RENDABLE ⇒ AUCUN ENCART, jamais une card à titre et à vide (doctrine
  // `isCouchesPanelVisible` : « un `aria-expanded` qui déplie du vide est le pire cas d'a11y de la
  // série »). Ce cul-de-sac n'était PAS atteignable avant la story `backlog-kpi-placement-2` :
  // `fiche.kpi` étant `defaultVisible` + `adminControllable`, il restait toujours au moins un chip
  // quoi que l'admin masque. Sa SORTIE du chipset en mode `'entete'` (AC7) rend l'ensemble vide
  // atteignable — un tenant qui épingle le KPI et masque toutes les autres analytiques obtenait un
  // cadre « Statistiques » avec son chevron et rien dedans. Relevé en revue adverse le 2026-09-02.
  if (analyticalKeys.length === 0) return null

  const cases = (cles: readonly string[]): CaseChipset[] =>
    cles.map((key) => ({ key, label: ficheVisuLabel(key) }))
  const casActifs = cases(actifs)
  const casInactifs = cases(inactifs)

  if (enFeuille) {
    return (
      <div data-testid="fiche-stats-toggle">
        <FilterSheetTrigger
          count={casActifs.length}
          open={feuilleOuverte}
          onOpen={() => setFeuilleOuverte(true)}
          controlsId={feuilleId}
          label="Statistiques"
          annonce={annonceStatsAffichees(casActifs.length)}
          icone={ICONE_CHIPSET}
          testId="stats-sheet-trigger"
        />

        {feuilleOuverte && (
          <FilterSheet
            id={feuilleId}
            onClose={() => setFeuilleOuverte(false)}
            ariaLabel="Statistiques"
            title="Statistiques"
            icone={ICONE_CHIPSET}
            testId="stats-sheet"
            closeLabel="Fermer les statistiques"
            footer={
              <FilterSheetFooter
                onClose={() => setFeuilleOuverte(false)}
                onClearAll={casActifs.length > 0 ? clearStats : undefined}
                clearAllAriaLabel="Tout effacer les statistiques"
              />
            }
          >
            <ChipsetSections
              actifs={casActifs}
              inactifs={casInactifs}
              onRetirer={toggleStat}
              onAfficher={toggleStat}
              groupesOuvertsParDefaut={false}
              groupementAutorise={groupementAutorise}
              segments={segments}
              onAvantSaut={() => setFeuilleOuverte(false)}
            />
          </FilterSheet>
        )}
      </div>
    )
  }

  return (
    <div className="modern-card z-filters shadow-xl fade-in-up" data-testid="fiche-stats-toggle">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <ICONE_CHIPSET size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-xl font-bold text-gradient">Statistiques</span>
          <button
            type="button"
            onClick={() => setOuvert((v) => !v)}
            className="shrink-0 flex items-center justify-center w-6 h-6 rounded-md border border-field-border/50 input-search-bg"
            aria-expanded={ouvert}
            aria-label={ouvert ? 'Replier statistiques' : 'Déplier statistiques'}
          >
            <ChevronDown
              size={14}
              color="var(--color-accent-ink-site)"
              strokeWidth={2.5}
              className={`transition-transform duration-200 ${ouvert ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {ouvert && (
        <div id="fiche-stats-toggle-region" className="mt-4">
          <ChipsetSections
            actifs={casActifs}
            inactifs={casInactifs}
            onRetirer={toggleStat}
            onAfficher={toggleStat}
            groupesOuvertsParDefaut
            groupementAutorise={groupementAutorise}
            segments={segments}
            onToutEffacer={casActifs.length > 0 ? clearStats : undefined}
          />
        </div>
      )}
    </div>
  )
}
