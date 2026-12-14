// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `FiltresPanel` — contenu de filtrage taxonomique partagé `/especes` (story
 * prep-postepic10-13, T1/T6). Factorisé de l'ex-`CatalogueFiltres` (zone 6, 10-8) :
 *   - **chips actifs** = source de vérité du filtrage (un clic-nœud d'arbre y produit
 *     un chip ; ✕ → `removeFilter`) ;
 *   - **« Tout effacer »** → `clearFilters` ;
 *   - **champs taxo** (`FiltresTaxoDropdowns` : champs à suggestions et champ unifié depuis
 *     backlog-filtres-especes-4).
 *
 * Réutilise (AD4) le `filtersSlice` EXISTANT (`selectedRegne/Phylum/Classe/Ordre/
 * Famille/Group2` + `removeFilter`/`clearFilters`) — ZÉRO nouveau slice.
 *
 * Unique chemin de code/test (V6) : monté à la fois dans l'overlay-dialog desktop
 * (`FiltresOverlay`) et dans le drawer mobile (`EspecesPageClient`). Plus de divergence
 * `showAddFilter` / progressive-disclosure : les dropdowns sont toujours visibles, le
 * point d'entrée est désormais le trigger entonnoir (desktop) / le hamburger (mobile).
 * La signature « Mémoire du Vivant » a déménagé en pied du panneau « À propos » (V5e).
 *
 * Story backlog-smartphone-4 (D3) : monté dans une feuille plein écran (le tiroir, qui pose
 * `FeuilleEcranSuivant`), ses champs deviennent des LIGNES qui ouvrent un écran de choix ; dans
 * l'overlay du grand gabarit, rien ne change. Le panneau ne le décide pas : ses enfants lisent
 * `useEcranSuivant()`.
 */
import React, { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import FiltresTaxoDropdowns, { type ChampTaxo } from './FiltresTaxoDropdowns'
import FiltresStatutsEspeces from './FiltresStatutsEspeces'
import FiltresObservationEspeces from './FiltresObservationEspeces'
import RaccourcisEspeces from './RaccourcisEspeces'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import type { ParametresRaccourcis } from '@/lib/especes/raccourcisParametres'
import ActiveFilterChips, { type FilterChip } from '@/components/filters/ActiveFilterChips'
import { useZonesLieu } from '@/hooks/useZonesLieu'
import { compterFiltresObservation, pilulesObservation } from '@/lib/especes/filtresObservationAccueil'
import type { TypeLieuAccueil } from '@/lib/especes/filtresAccueilUrl'
import { chipColorAt } from '@/lib/filterChipColor'
import { filtreLrActif, filtreReglActif } from '@/hooks/useCatalogueEspeces'
import { libellePiluleLr, libellePiluleRegl } from '@/lib/especes/filtresStatutsAccueil'
import { domaineStatutsPartage } from '@/lib/especes/catalogueDerivation'
import { filtreRaccourcisActif, libellePiluleRaccourci, retirerRaccourciFiltre } from '@/lib/especes/raccourcisAccueil'
import { getFilterDisplayValue } from '@/utils/filterHelpers'
import { ARBRE_TAXO_KEYS, estCleTaxoArbre, type ArbreFilterKey, type ArbreTaxoKey } from '@/lib/filterConfig'
import { RANG_LIBELLE, type TaxonRangSupra } from '@/lib/taxonRang'

/** Clés taxo affichées en chips (sous-ensemble du `filtersSlice`). Phylum n'a pas
 * de dropdown mais reste un chip légitime (l'arbre peut produire un chip phylum). */
type TaxoFilterKey =
  | 'selectedRegne'
  | 'selectedPhylum'
  | 'selectedClasse'
  | 'selectedOrdre'
  | 'selectedFamille'
  | 'selectedGroup2'

/** Rang taxo du registre arbre (`filters_config_arbre`) → clé `filtersSlice` (chip/dropdown). */
const ARBRE_KEY_TO_STATE: Record<ArbreTaxoKey, TaxoFilterKey> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
  group2_inpn: 'selectedGroup2',
}

/** Ordre d'affichage des chips par défaut (INV-E : ordre du registre arbre). */
const DEFAULT_CHIP_KEYS: TaxoFilterKey[] = ARBRE_TAXO_KEYS.map((k) => ARBRE_KEY_TO_STATE[k])

/** Clé `filtersSlice` d'un rang supra → ce rang. `selectedGroup2` n'en est pas un (`group2_inpn`). */
const RANG_DE_CLE: Record<Exclude<TaxoFilterKey, 'selectedGroup2'>, TaxonRangSupra> = {
  selectedRegne: 'regne',
  selectedPhylum: 'phylum',
  selectedClasse: 'classe',
  selectedOrdre: 'ordre',
  selectedFamille: 'famille',
}

/**
 * Nom du rang affiché devant la valeur d'une puce. Story backlog-mobile-2 (D7) : les rangs
 * DÉRIVENT de `RANG_LIBELLE`, la table que lit le bloc de périmètre de `Zone5Especes`. Une table
 * locale écrivait « Phylum » à côté d'un bandeau « Embranchement », sur le même écran (capture 4).
 * Garde : `FiltresPanel.libellesRangs.test.tsx`.
 */
const CHIP_LABELS: Record<TaxoFilterKey, string> = {
  selectedRegne: RANG_LIBELLE[RANG_DE_CLE.selectedRegne],
  selectedPhylum: RANG_LIBELLE[RANG_DE_CLE.selectedPhylum],
  selectedClasse: RANG_LIBELLE[RANG_DE_CLE.selectedClasse],
  selectedOrdre: RANG_LIBELLE[RANG_DE_CLE.selectedOrdre],
  selectedFamille: RANG_LIBELLE[RANG_DE_CLE.selectedFamille],
  selectedGroup2: "Groupe d'espèces",
}

/** Libellé affiché d'un chip (valeur unique ou condensée). La clé passée au foyer de rendu
 * y applique les libellés français des rangs (registre, `valeursLatines`) ; `group2_inpn`
 * reste tel quel. */
function formatChipValue(key: TaxoFilterKey, value: string | string[]): string {
  return getFilterDisplayValue(value, undefined, key)
}

interface FiltresPanelProps {
  /** Story 12-2b — clés arbre activées par l'admin, ordonnées (`filters_config_arbre`).
   *  `undefined` ⇒ les 6 filtres taxo, ordre du registre (comportement actuel, INV-E).
   *  Pilote l'ordre + la visibilité des chips ET des dropdowns. */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Story `backlog-filtres-especes-9` : types de lieu proposés (`territories_config`). */
  typesLieu?: readonly TypeLieuAccueil[]
  /** Story `backlog-filtres-especes-10` (gate du 2026-10-02) : un rang (règne → famille) vient
   *  d'être choisi dans le panneau. La page y répond en zoomant l'arbre dessus. */
  onRangChoisi?: () => void
  /** Story `backlog-filtres-especes-12` (AC6) : paramètres N des raccourcis, résolus serveur. */
  parametresRaccourcis?: ParametresRaccourcis
  /**
   * Story backlog-smartphone-4 (D7) : le pied des écrans de choix multiples, « ← Retour · 1 204
   * espèces ». C'est le chiffre de la cellule « Espèces » de l'en-tête, passé par la page qui le
   * montre, ou `null` tant qu'elle montre « — » : le pied dit alors « Retour » seul. ⛔ Jamais un
   * `0` par défaut. Sans objet hors d'une feuille plein écran (aucun écran de choix).
   */
  compteEspeces?: string | null
}

export default function FiltresPanel({ arbreFilterKeys, typesLieu, onRangChoisi, parametresRaccourcis, compteEspeces }: FiltresPanelProps = {}) {
  const filters = useAppStore((s) => s.filters)
  const removeFilter = useAppStore((s) => s.removeFilter)
  const clearFilters = useAppStore((s) => s.clearFilters)
  const setFilter = useAppStore((s) => s.setFilter)
  // Le catalogue ENTIER, pour les raccourcis : la requête partagée que lisent déjà les champs.
  const { catalogue, libellesLr } = useCatalogueObservations()

  // Clés ordonnées issues du config admin (ou défaut registre). Pilote chips + dropdowns.
  // Seuls les rangs taxo ont un menu ici : les autres entrées activées (backlog-filtres-especes-2)
  // sont rendues par leur propre surface, ou par aucune tant qu'elle n'existe pas.
  const chipKeys = useMemo<TaxoFilterKey[]>(
    () => (arbreFilterKeys ? arbreFilterKeys.filter(estCleTaxoArbre).map((k) => ARBRE_KEY_TO_STATE[k]) : DEFAULT_CHIP_KEYS),
    [arbreFilterKeys]
  )
  // Champs du panneau : les rangs, plus le champ unifié à sa place dans l'ordre réglé
  // (backlog-filtres-especes-4, AC2). Il écrit dans les clés des rangs : pas de puce à lui.
  const champs = useMemo<ChampTaxo[] | undefined>(
    () =>
      arbreFilterKeys?.flatMap((k): ChampTaxo[] =>
        estCleTaxoArbre(k) ? [ARBRE_KEY_TO_STATE[k]] : k === 'taxon_unifie' ? ['taxon_unifie'] : []
      ),
    [arbreFilterKeys]
  )

  // Chips actifs (clés taxo activées-admin, non nulles), dans l'ordre du config.
  const activeChips = useMemo(
    () =>
      chipKeys.map((key) => ({ key, value: filters[key] as string | string[] | null })).filter(
        (c) => c.value !== null && c.value !== undefined && !(Array.isArray(c.value) && c.value.length === 0)
      ),
    [filters, chipKeys]
  )

  // Story `backlog-filtres-especes-5` (AC5) : une pilule par filtre de statut, lisible seule
  // (« LR nationale : VU, EN »), retirable par ×. Le × de la Liste rouge retire les catégories ;
  // la portée reste le choix d'affichage du contrôle.
  // Story `backlog-filtres-especes-12` (AC2) : une pilule par raccourci-filtre posé, qui ÉNONCE sa
  // définition (« Patrimoniales : … », générée depuis la définition de l'instance). Le × ne retire
  // que ce raccourci, les autres restent.
  const chipsStatuts = useMemo(() => {
    const out: { key: string; label: string; retirer: () => void }[] = []
    const lr = filtreLrActif(filters)
    if (lr) {
      // Story `backlog-lr-regionale-noms-de-lieux` (AC2) : la pilule nomme le lieu, la région
      // implicite d'un tenant à une région comprise (domaine du catalogue ENTIER).
      const regionsServies = domaineStatutsPartage(catalogue).lr.regions
      out.push({
        key: 'selectedRedListCategory',
        label: libellePiluleLr(lr, libellesLr, regionsServies),
        retirer: () => removeFilter('selectedRedListCategory'),
      })
    }
    const regl = filtreReglActif(filters)
    if (regl.length > 0) {
      out.push({ key: 'selectedStatutReglementaire', label: libellePiluleRegl(regl), retirer: () => removeFilter('selectedStatutReglementaire') })
    }
    const raccourcis = filtreRaccourcisActif(filters.selectedRaccourcisEspeces)
    for (const id of raccourcis?.ids ?? []) {
      out.push({
        key: `raccourci-${id}`,
        label: libellePiluleRaccourci(id, raccourcis!),
        retirer: () => setFilter('selectedRaccourcisEspeces', retirerRaccourciFiltre(filters.selectedRaccourcisEspeces, id)),
      })
    }
    return out
  }, [filters, removeFilter, setFilter, catalogue, libellesLr])

  // Story `backlog-filtres-especes-9` (AC4) : une pilule par année, mois et lieu posés, rendue par
  // la primitive des fiches (`ActiveFilterChips`). Au-delà de trois lieux, une pilule condensée
  // dépliable. Les noms des lieux viennent de l'annuaire du type posé (requête partagée).
  const obs = filters.selectedObservationEspeces
  const { zones } = useZonesLieu(obs?.lieu && obs.lieu.codes.length > 0 ? obs.lieu.type : null)
  const [lieuxDeplies, setLieuxDeplies] = useState(false)
  const chipsObservation = useMemo<FilterChip[]>(() => {
    const noms = new Map(zones.map((z) => [z.code, z.nom]))
    const pilules = pilulesObservation(obs, (code) => noms.get(code) ?? code, lieuxDeplies)
    return pilules.map((p, i) => ({
      key: p.key,
      label: p.label,
      value: p.value,
      color: chipColorAt(i, pilules.length),
      ariaLabel: p.ariaLabel,
      onRemove: () => setFilter('selectedObservationEspeces', p.suivant),
      ...(p.deplier ? { deplier: { ...p.deplier, onToggle: () => setLieuxDeplies((v) => !v) } } : {}),
    }))
  }, [obs, zones, lieuxDeplies, setFilter])

  const hasChips = activeChips.length > 0 || chipsStatuts.length > 0 || chipsObservation.length > 0

  // Échappatoire « Tout effacer » : gatée sur l'état RÉEL du store (les 6 clés taxo), pas
  // seulement les chips activés-admin. Sinon un filtre masqué-admin mais actif via clic-arbre
  // (rang masqué cliqué dans `TreeTaxonomique`) contraint le catalogue SANS aucun moyen de le
  // révoquer depuis le panneau (chip absent + bouton caché). On affiche donc le bouton dès
  // qu'un filtre taxo quelconque est posé — le chip, lui, reste masqué (spec : contrôle absent).
  const hasAnyActiveFilter = useMemo(
    () =>
      DEFAULT_CHIP_KEYS.some((key) => {
        const v = filters[key] as string | string[] | null | undefined
        return v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)
      }) ||
      filtreLrActif(filters) !== null ||
      filtreReglActif(filters).length > 0 ||
      filtreRaccourcisActif(filters.selectedRaccourcisEspeces) !== null ||
      compterFiltresObservation(filters.selectedObservationEspeces) > 0,
    [filters]
  )

  return (
    <div className="flex flex-col gap-3">
      {/* Chips actifs = source de vérité (sinon hint discret) */}
      {hasChips ? (
        <div className="flex flex-wrap gap-2">
          {activeChips.map(({ key, value }, index) => {
            const ratio = activeChips.length === 1 ? 0.5 : index / (activeChips.length - 1)
            const primaryPct = Math.round((1 - ratio) * 100)
            const displayValue = formatChipValue(key, value as string | string[])
            const label = `${CHIP_LABELS[key]}: ${displayValue}`
            return (
              <div
                key={key}
                className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-1 text-xs text-white max-w-full overflow-hidden"
                style={{
                  background: `color-mix(in srgb, var(--color-primary) ${primaryPct}%, var(--color-accent))`,
                  opacity: 0.9,
                }}
              >
                <span className="font-medium shrink-0">{CHIP_LABELS[key]}:</span>
                <span className="opacity-90 truncate min-w-0 flex-1" title={displayValue}>
                  {displayValue}
                </span>
                <button
                  type="button"
                  onClick={() => removeFilter(key)}
                  aria-label={`Retirer le filtre ${label}`}
                  className="ml-1 shrink-0 text-white/80 hover:text-white transition-colors"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )
          })}
          {chipsStatuts.map(({ key, label, retirer }) => (
            <div
              key={key}
              className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-1 text-xs text-(--color-on-accent) max-w-full overflow-hidden bg-(--color-accent)"
              style={{ opacity: 0.9 }}
            >
              <span className="font-medium truncate min-w-0 flex-1" title={label}>
                {label}
              </span>
              <button
                type="button"
                onClick={retirer}
                aria-label={`Retirer le filtre ${label}`}
                className="ml-1 shrink-0 text-white/80 hover:text-white transition-colors"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
          {/* `contents` : les pilules d'observation rejoignent la rangée, elles ne forment pas un bloc. */}
          <ActiveFilterChips chips={chipsObservation} className="contents" />
        </div>
      ) : (
        <p className="text-xs text-gray-500 italic">Aucun filtre actif. Choisissez un rang ci-dessous ou cliquez un nœud de l’arbre.</p>
      )}

      {/* Story `backlog-filtres-especes-13` (AC3) : les raccourcis, en tête des champs. Ils
          quittent la colonne de la liste, qu'ils encombraient. Rien sans raccourci activé et
          pourvu de données. */}
      <RaccourcisEspeces catalogue={catalogue} arbreFilterKeys={arbreFilterKeys} parametres={parametresRaccourcis} />

      {/* Champs de filtre — visibles + ordonnés selon le config admin (les clés sans champ,
          ex. phylum, sont ignorées ; les champs à valeur unique ne sont pas rendus, AC4). */}
      <FiltresTaxoDropdowns orderedKeys={champs} onRangChoisi={onRangChoisi} compteEspeces={compteEspeces} />

      {/* Liste rouge et statut réglementaire (story backlog-filtres-especes-5) : groupe « Statut »
          du réglage admin, après les rangs (groupe « Quoi »). Rien sans entrée activée. */}
      <FiltresStatutsEspeces arbreFilterKeys={arbreFilterKeys} compteEspeces={compteEspeces} />

      {/* Années, mois et lieux (story backlog-filtres-especes-9) : groupes « Quand » et « Où » du
          réglage admin. Ils déclenchent la surcouche (story 7). Rien sans entrée activée. */}
      <FiltresObservationEspeces arbreFilterKeys={arbreFilterKeys} typesLieu={typesLieu} compteEspeces={compteEspeces} />

      {/* Tout effacer (gradient) — visible dès qu'un filtre taxo est posé, même masqué-admin. */}
      {hasAnyActiveFilter && (
        <button
          type="button"
          onClick={clearFilters}
          className="text-xs px-3 py-1.5 rounded-full text-white font-medium transition-all hover:shadow-lg w-full bg-gradient-primary"
        >
          Tout effacer
        </button>
      )}
    </div>
  )
}
