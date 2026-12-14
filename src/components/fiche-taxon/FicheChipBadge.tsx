// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Cœur de chip « entonnoir » PARTAGÉ des surfaces de fiche (story 18-15, T4) — EXTRAIT de
 * `FichePromotedChartCard` pour être branché À L'IDENTIQUE sur les représentations rendues HORS
 * de la carte promue (`fiche.kpi` espèce/taxon, `fiche.map` espèce/taxon). Une seule logique :
 * pas de copie de `handleRemove`/`ficheChipDetails` dans chaque wrapper (anti-dette / anti-divergence).
 *
 * PROPS-IN minimal (`statKey` + `filterable`) ; tout le reste est DÉRIVÉ du store fiche isolé
 * (`useFicheFilters`/`useFicheStore` — JAMAIS `useAppStore`, AD1/CS4). Rend le cœur présentationnel
 * partagé `FilterCountBadgeView` (DOM territoire figé) — qui rend `null` quand aucun axe n'est actif,
 * donc poser ce composant dans un en-tête est sûr même à filtre vide (auto-nullification).
 *
 * Invariants préservés (parité territoire, non-régression AC4) :
 *  - `handleRemove` relaie l'axe BRUT au store fiche ⇒ retrait GLOBAL (mute l'état partagé fiche),
 *    parité `removeFilter` territoire — vide l'axe ENTIER sans toucher les autres.
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) — les DEUX verbes de nature
 * (« Filtré · » ET « Mis en évidence · ») ont été RETIRÉS du rendu : le popover territoire n'en a
 * jamais porté, et la condition d'arrêt de la story est que les deux popovers se lisent pareil.
 * Mais la NATURE reste dans le TYPE et `ficheChipDetails` continue de la calculer (`ChipNature`) :
 * un axe de surlignage ne restreint pas le jeu de données, il le marque — le popover cesse de le
 * DIRE, ça ne veut pas dire que le code doit cesser de le SAVOIR. La retirer du modèle exposerait
 * plus tard un comptage faux, silencieusement.
 *
 * ⚠️ DETTE NOMMÉE avec sa condition de réveil : le jour où un axe de surlignage et un axe
 * de filtrage COEXISTENT dans le même popover, deux lignes typographiquement identiques promettent
 * deux effets opposés. Signe minimal exigé alors : une puce de forme ou d'opacité distincte + un
 * `title` disant que les données sont conservées. Pas un badge, pas une couleur, pas un mot. Un signe.
 *
 * `'use client'` (lit le store).
 */

import React, { useCallback, useMemo } from 'react'
import { FilterCountBadgeView, type FilterDetail } from '@/components/FilterCountBadge'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { ficheChipDetails } from '@/lib/fiches/ficheChipAxes'

export interface FicheChipBadgeProps {
  /** Clé de la représentation (résout ses axes réactifs via `FICHE_STAT_AXIS_NATURE`). */
  statKey: string
  /**
   * Le cross-filtering de la surface est-il ACTIF (matière présente / re-dérivation effective) ?
   * `false` ⇒ aucun détail (chip masqué) même si un filtre est posé — sinon le chip mentirait sur
   * une re-dérivation inopérante (honnêteté, parité `FichePromotedChartCard`). Défaut `true`.
   */
  filterable?: boolean
}

export default function FicheChipBadge({ statKey, filterable = true }: FicheChipBadgeProps) {
  const { filters, applyFilterEvent, setAnnee, resetGeographic, clearSelectedAnnees, reset } = useFicheFilters()
  const rows = useFicheStore((s) => s.rows)
  const resolveZoneName = useCallback(
    (code: string) => rows.find((r) => r.code_zone === code)?.nom_zone ?? code,
    [rows],
  )
  // Gate `filterable` : matière absente / non re-dérivé ⇒ aucun détail (pas de chip menteur).
  const chipDetails = useMemo(
    () => (filterable ? ficheChipDetails(statKey, filters, resolveZoneName) : []),
    [filterable, statKey, filters, resolveZoneName],
  )
  // Projection vers le cœur partagé : le `label` est celui de la table UNIQUE des deux mondes
  // (D1) — SANS verbe de nature (D6). `filterKey` reste l'axe brut (relayé tel quel à
  // `handleRemove` ⇒ retrait GLOBAL inchangé) ; `d.nature` est DÉLIBÉRÉMENT non consommée ici.
  const badgeDetails = useMemo<FilterDetail[]>(
    () =>
      chipDetails.map((d) => ({
        filterKey: d.filterKey,
        label: d.label,
        display: d.display,
      })),
    [chipDetails],
  )
  // Mappage axe → action de RETRAIT : vide l'axe ENTIER (parité territoire `removeFilter`), sans
  // toucher les autres axes. Toute sémantique vit dans le réducteur 15-6 (CÂBLAGE ONLY, D3).
  const handleRemove = useCallback(
    (axis: string) => {
      if (axis === 'geographic') resetGeographic()
      else if (axis === 'annee') setAnnee(null, null)
      // prep-postepic16-10 — retrait du SET d'années cliqué (vide selectedAnnees, garde la borne).
      else if (axis === 'anneeSelect') clearSelectedAnnees()
      else if (axis === 'temporal') {
        // Vide l'axe temporal entier en re-togglant chaque mois sélectionné (le toggle d'une
        // valeur active la retire — primitive 15-6). Retrait GLOBAL (mute l'état fiche partagé).
        const t = filters.temporal
        const mois = t == null ? [] : Array.isArray(t) ? t : [t]
        mois.forEach((m) => applyFilterEvent({ axis: 'temporal', value: m, source: 'fiche.chip' }))
      }
      // Axes GRAIN-LIGNE (taxon) : retrait par re-toggle de CHAQUE valeur active (le toggle d'une
      // valeur active la retire — primitive 15-6). CÂBLAGE ONLY (sémantique dans `reduceFicheFilterEvent`).
      else if (axis === 'taxo') {
        const sub = filters.taxo == null ? [] : filters.taxo
        sub.forEach((v) => applyFilterEvent({ axis: 'taxo', value: v, source: 'fiche.chip' }))
      } else if (axis === 'groupe') {
        // story 18-15 — axe `groupe` (`group2_inpn`, multi) : itère les valeurs actives (drill heatmap).
        const g = filters.groupe
        const grs = g == null ? [] : Array.isArray(g) ? g : [g]
        grs.forEach((v) => applyFilterEvent({ axis: 'groupe', value: v, source: 'fiche.chip' }))
      } else if (axis === 'listeRouge') {
        const lr = filters.listeRouge
        const codes = lr == null ? [] : Array.isArray(lr) ? lr : [lr]
        codes.forEach((v) => applyFilterEvent({ axis: 'listeRouge', value: v, source: 'fiche.chip' }))
      } else if (axis === 'statutReglementaire') {
        const rg = filters.statutReglementaire
        const tags = rg == null ? [] : Array.isArray(rg) ? rg : [rg]
        tags.forEach((v) => applyFilterEvent({ axis: 'statutReglementaire', value: v, source: 'fiche.chip' }))
      }
    },
    [
      filters.temporal,
      filters.taxo,
      filters.groupe,
      filters.listeRouge,
      filters.statutReglementaire,
      applyFilterEvent,
      setAnnee,
      resetGeographic,
      clearSelectedAnnees,
    ],
  )

  // D7 — pilule « Tout effacer » de portée PAGE : `reset` est l'action que le bouton de
  // `FicheFiltres` câble déjà (miroir exact de `clearFilters` côté territoire). Une portée locale
  // au popover n'existe nulle part dans le code : l'inventer ici serait du scope creep déguisé en
  // principe UX. Divergence connue avec le territoire, assumée : `reset` ne réinjecte aucune borne
  // d'année par défaut (cf. `ficheStore.ts`).
  return <FilterCountBadgeView details={badgeDetails} onRemove={handleRemove} onClearAll={reset} />
}
