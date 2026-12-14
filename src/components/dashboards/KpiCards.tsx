// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { chiffreCourt, dateCourte, formatNumberFull } from '@/utils/formatters'
import { Leaf, AlertTriangle, Eye, Calendar } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations, sommeNbObs } from '../../utils/filterUtils'
import { formatMonthLong } from '../../utils/formatters'
import type { SyntheseInsee } from '../../types'
import type { SpeciesData } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'
import { hasProtectionStatut } from '../../lib/statutProtection'
import { compteEspecesFeed } from '@/lib/especeComptable'
import { useProvenance } from '@/components/ProvenanceProvider'
import { libelleEspeces } from '@/lib/provenance'
import { KpiCard, classesFor } from '@/components/kpi/KpiCard'
import { ChiffresCompacts, CLASSE_CARTE_COMPACTE, CLASSE_FORME_COMPLETE, type EntreeChiffreCompact } from '@/components/kpi/ChiffresCompacts'

// ────────────────────────────────────────────────
// Constantes et utilitaires — hors composant (référence stable)
// ────────────────────────────────────────────────

const MENACEES_CODES = new Set(['CR', 'EN', 'VU'])

// ────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────

interface KpiData {
  totalEspeces: number
  nbMenacees: number
  pctMenacees: number
  totalObs: number
  nbProtegees: number
  lastYear: number | null
  lastMonth: number | null
}

// ────────────────────────────────────────────────
// buildKpiData — exporté pour tests unitaires
// ────────────────────────────────────────────────

export function buildKpiData(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): KpiData {
  // 1. Appliquer tous les filtres actifs (année, mois, espèces, taxonomie, statuts)
  const filtered = filterObservations(observations, speciesData, filters)

  // 2a. [20-2 / ADR-20-04] DÉNOMBREMENT d'espèces : repli sous-espèce → espèce
  //     parente (cd_ref_sp). `?? 'Cd Ref'` = repli gracieux si le feed/CSV ne porte
  //     pas la colonne (fallback statique → comportement d'avant 20-2).
  const totalEspeces = compteEspecesFeed(filtered)

  // 2b. Set des cd_ref RÉELS filtrés (O(n) une seule fois) — clé de LECTURE DE STATUT.
  //     ⚠️ Divergence assumée (§Bornes 20-2) : nbMenacees/nbProtegees lisent le statut
  //     d'un cd_ref PRÉCIS via speciesData ; replier cette clé sur cd_ref_sp mélangerait
  //     les statuts de sous-espèces → relève de 20-4 (tri UICN) / 20-5 (définition protégé).
  //     Seul le dénombrement (totalEspeces ci-dessus) est replié en 20-2.
  const filteredCdRefs = new Set(filtered.map(o => o['Cd Ref']))

  // 3. Total observations — story 28-3.3 (AC10) : source UNIQUE `sommeNbObs`, partagée avec
  //    le bandeau d'en-tête, la grille de comparaison et le pied du panneau de filtres plein
  //    écran. L'expression vivait à l'octet près en trois endroits ; le pied en aurait fait un
  //    quatrième, et « ce nombre-là ne veut pas dire la même chose » est exactement l'excuse
  //    que la condition d'arrêt de l'Epic 28 compte.
  const totalObs = sommeNbObs(filtered)

  // 4. Espèces menacées (CR, EN, VU uniquement — NT et DD exclus)
  let nbMenacees = 0
  filteredCdRefs.forEach(cdRef => {
    const sp = speciesData.get(cdRef)
    if (sp?.listeRouge && MENACEES_CODES.has(sp.listeRouge['Code Statut'])) {
      nbMenacees++
    }
  })
  const pctMenacees = totalEspeces > 0 ? Math.round(nbMenacees / totalEspeces * 100) : 0

  // 5. Espèces protégées : au moins 1 statut de regroupement `Protection` (PN/PR).
  //    Définition correcte partagée (story 20-5) — plus « tout ce qui n'est pas LR ».
  //    Statut lu sur le `cd_ref` réel (pas replié cd_ref_sp) — §Bornes 20-2.
  let nbProtegees = 0
  filteredCdRefs.forEach(cdRef => {
    const sp = speciesData.get(cdRef)
    if (sp && hasProtectionStatut(sp.statuts)) {
      nbProtegees++
    }
  })

  // 6. Dernière observation — (année, mois) depuis les observations filtrées
  //    Encode en an*100+mois pour trouver le max en un seul pass
  let lastYear: number | null = null
  let lastMonth: number | null = null
  if (filtered.length > 0) {
    let maxEncoded = 0
    for (const o of filtered) {
      const mois = o['Mois Obs'] ?? 0
      const encoded = o['An Obs'] * 100 + mois
      if (encoded > maxEncoded) maxEncoded = encoded
    }
    lastYear = Math.floor(maxEncoded / 100)
    const m = maxEncoded % 100
    lastMonth = m > 0 ? m : null
  }

  return { totalEspeces, nbMenacees, pctMenacees, totalObs, nbProtegees, lastYear, lastMonth }
}

/**
 * Les quatre chiffres du bandeau latéral (story `backlog-bandeau-8`, D8-3), lus dans `KpiData` :
 * aucun calcul neuf. Les précisions sont les sous-libellés de la carte d'aujourd'hui, à l'octet.
 */
export function entreesTerritoire(kpi: KpiData, libEspeces: { libelle: string; qualificatif: string | null }): EntreeChiffreCompact[] {
  return [
    { valeur: chiffreCourt(kpi.totalEspeces), libelleCourt: libEspeces.libelle, libelleComplet: libEspeces.libelle, precision: libEspeces.qualificatif },
    { valeur: chiffreCourt(kpi.nbMenacees), libelleCourt: 'Menacées', libelleComplet: 'Menacées', precision: `${kpi.pctMenacees}% des espèces` },
    { valeur: chiffreCourt(kpi.totalObs), libelleCourt: 'Obs.', libelleComplet: 'Observations', precision: `${formatNumberFull(kpi.nbProtegees)} protégées` },
    { valeur: dateCourte(kpi.lastYear, kpi.lastMonth), libelleCourt: 'Dernière obs.', libelleComplet: 'Dernière observation' },
  ]
}

// ────────────────────────────────────────────────
// La carte : celle des fiches espèce et taxon, variant `'fiche'`
// ────────────────────────────────────────────────

// ⛔ Plus de `KpiCard` local (story backlog-mobile-5-kpi-fiches, D1) : c'était une copie de
// celle des fiches, avec quatre écarts sans raison écrite. Une retouche se fait dans
// `src/components/kpi/KpiCard.tsx`, et vaut pour les trois fiches et la comparaison.
const FICHE = classesFor('fiche')
// `'fiche'` rend toujours ses icônes : seul `'cadre'` a `icon: null`. Lu dans la table, jamais
// recopié ici, sinon la taille des icônes territoire divergerait de celle des fiches en silence.
const ICONE = FICHE.icon!

// ────────────────────────────────────────────────
// Composant principal
// ────────────────────────────────────────────────

/**
 * @param cadreStat Vrai quand le bandeau est une stat du flux (backlog-smartphone-12) : son cadre
 * tombe sous 640 px (`data-cadre-stat`). Absent pour le KPI épinglé et pour `ComparisonStatsGrid`,
 * qui gardent leur cadre (D6).
 * @param dansLeBandeauLateral Le bandeau épinglé est monté dans le bandeau latéral (story
 * `backlog-bandeau-8`, D8-1) : la carte rend EN PLUS la grille compacte, et la requête de conteneur
 * `bandeau` choisit laquelle se voit. Passé par le seul `sousLaTete` de la page territoire ; absent,
 * le DOM est celui d'avant la story, à l'octet (comparaison, flux, `classique`).
 * @param coinOccupe Le badge de filtres est rendu dans le coin haut droit (D8-6) : la forme compacte
 * lui laisse une bande en tête de carte. Lu sous `dansLeBandeauLateral` seulement.
 */
export default function KpiCards({
  codeZone,
  cadreStat = false,
  dansLeBandeauLateral = false,
  coinOccupe = false,
}: {
  codeZone: string
  cadreStat?: boolean
  dansLeBandeauLateral?: boolean
  coinOccupe?: boolean
}) {
  const { communeData, speciesData, filters } = useAppStore()
  // Story A5a (AC6) — le qualificatif DÉCLARÉ par l'opérateur va dans le `sublabel` : le libellé
  // ne change pas, donc la grille `grid-cols-2` non plus. Sans provenance : `null`, aucun sublabel,
  // rendu identique à avant la story. Appelé AVANT le garde de chargement (règle des hooks).
  const libEspeces = libelleEspeces('Espèces', useProvenance())

  const kpiData = useMemo(() => {
    if (!communeData || !speciesData) return null
    const commune = communeData.get(codeZone)
    if (!commune) return null
    return buildKpiData(commune.observations, speciesData, filters)
  }, [communeData, speciesData, codeZone, filters])

  // Null guard — composant muet pendant le chargement, pas d'animation parasite
  if (!kpiData) return null

  const { totalEspeces, nbMenacees, pctMenacees, totalObs, nbProtegees, lastYear, lastMonth } = kpiData

  // Date formatée : "Février 2026" ou année seule si pas de mois
  const lastDateLabel = lastYear
    ? lastMonth
      ? `${formatMonthLong(lastMonth)} ${lastYear}`
      : String(lastYear)
    : '—'

  const grille = (
    <div className={FICHE.grid}>
      {/* KPI 1 — Espèces */}
      <KpiCard
        icon={<Leaf size={ICONE.size} className={ICONE.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={formatNumberFull(totalEspeces)}
        label={libEspeces.libelle}
        sublabel={libEspeces.qualificatif}
      />
      {/* KPI 2 — Menacées */}
      <KpiCard
        icon={<AlertTriangle size={ICONE.size} className={ICONE.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={formatNumberFull(nbMenacees)}
        label="Menacées"
        sublabel={`${pctMenacees}% des espèces`}
      />
      {/* KPI 3 — Observations + Protégées */}
      <KpiCard
        icon={<Eye size={ICONE.size} className={ICONE.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={formatNumberFull(totalObs)}
        label="Observations"
        sublabel={`${formatNumberFull(nbProtegees)} protégées`}
      />
      {/* KPI 4 — Dernière obs. */}
      <KpiCard
        icon={<Calendar size={ICONE.size} className={ICONE.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={lastDateLabel}
        label="Dernière obs."
      />
    </div>
  )

  // Un seul émetteur de `data-cadre-stat` pour les deux formes (garde `cadreStatCablage`).
  const marque = cadreStat ? { 'data-cadre-stat': '' } : {}
  if (!dansLeBandeauLateral) {
    return (
      <div className="modern-card shadow-xl fade-in-up" {...marque}>
        {grille}
      </div>
    )
  }
  return (
    <div
      className={`modern-card shadow-xl fade-in-up ${CLASSE_CARTE_COMPACTE}${coinOccupe ? ' @max-md/bandeau:pt-10' : ''}`}
      {...marque}
    >
      <div className={CLASSE_FORME_COMPLETE}>{grille}</div>
      <ChiffresCompacts entrees={entreesTerritoire(kpiData, libEspeces)} />
    </div>
  )
}
