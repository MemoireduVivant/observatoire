// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { SpeciesData, CommuneData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import { matchesSpeciesFilters, convertMonthNamesToNumbers } from '@/utils/filterUtils'
import { isValueInFilter } from '@/utils/filterHelpers'
import { MOIS_COURTS } from '@/lib/moisLibelles'

/**
 * Agrégateurs de partage/export territoire — fonctions PURES extraites verbatim de
 * `ShareExportModal.tsx` (story 14-2a, commit 1). Aucune modification algorithmique.
 *
 * Ce qui prouve la parité (revue 14-2a) : la relecture ligne à ligne contre
 * `bda18d0e:ShareExportModal.tsx:152-179 / 368-398 / 401-437 / 440-501`, et `ShareExportModal.test.tsx`
 * resté inchangé et vert. Le golden de `__tests__/territoireShareStats.test.ts` a été capturé
 * APRÈS extraction : c'est un filet **anti-drift** pour la suite, pas une preuve de parité.
 *
 * Le seul écart au « verbatim » est la paramétrisation de `currentMonth` dans
 * `computeTerrainStats` (défaut = mois système courant, identique à l'original) — nécessaire
 * pour un golden déterministe. Les call-sites du tronc ne passent pas l'argument → comportement
 * strictement inchangé.
 *
 * ⚠️ Deux asymétries de l'original sont PRÉSERVÉES à dessein (ne pas « harmoniser » ici — ce
 * sont des bugs préexistants à traiter dans une story dédiée, cf. deferred-work) :
 * - `computeFicheStats` compare `o['An Obs'] !== effectiveAnnee` (égalité stricte) là où
 *   `computeSignaStats` utilise `isValueInFilter(...)` : un `selectedAnnee` tableau y donne 0 obs.
 * - `selectedMois: []` active `hasTemporalFilter` et exclut les espèces sans observation.
 */

export type ShareMode = 'filtered' | 'full'

type SpeciesMap = Map<string, SpeciesData>

export interface FicheStats {
  nbObs: number
  nbEspeces: number
  anneeRecente: number
  groupeDominant: string
  /**
   * `cdRef` (série `backlog-noms-fr`, story 4) : le PDF nomme l'espèce par `nomAffichableTaxon`, dont
   * la surcharge éditoriale se cherche par `cd_ref` ; `nomVern` reste la liste TaxRef brute (donnée).
   * noms-fr-exempt: ce module porte la donnée du top, les PDF (`SynthesePDFDocument`, `TerrainA5PDFDocument`) la nomment.
   */
  top5: Array<{ cdRef: string; nomValide: string; nomVern: string; groupe: string; nbObs: number }>
}

export interface SignaStats {
  topGroupes: Array<{ groupe: string; nbObs: number; nbEspeces: number }>
  phenoMensuelle: Array<{ mois: number; nbObs: number; nonLocalise?: boolean }>
}

export interface TerrainStats {
  /** `cdRef` : la clé du nom français de l'espèce (voir `FicheStats.top5`). */
  topEspecesMois: Array<{ cdRef: string; groupe: string; nomValide: string; nomVern: string; nbObs: number }>
  phenoParMois: Array<{ mois: number; nbObs: number; nonLocalise?: boolean }>
  periodePic: string
  moisCourant: number
  topGroupesMois: Array<{ groupe: string; nbObs: number; nbEspeces: number }>
}

/**
 * Espèces filtrées pour les exports de données quand shareMode='filtered'.
 * Applique les filtres taxonomiques/statutaires ET les filtres temporels (année, mois).
 * D3 : selectedAnnee est ignoré quand anneeDebut/anneeFin sont définis (alignement filterUtils.ts:96-97).
 * Verbatim de ShareExportModal.tsx:155-182.
 */
export function computeActiveSpeciesData(
  speciesData: SpeciesMap | null,
  filters: FilterState,
  shareMode: ShareMode
): SpeciesMap | null {
  if (!speciesData || shareMode === 'full') return speciesData
  const filtered = new Map<string, SpeciesData>()
  const effectiveAnnee = filters.anneeDebut == null && filters.anneeFin == null ? filters.selectedAnnee : null
  const hasTemporalFilter = filters.anneeDebut != null || filters.anneeFin != null || effectiveAnnee != null || filters.selectedMois != null
  const monthNumbers = filters.selectedMois ? convertMonthNamesToNumbers(filters.selectedMois) : []

  speciesData.forEach((sp, cdRef) => {
    if (!matchesSpeciesFilters(sp, filters)) return

    if (hasTemporalFilter) {
      // Vérifier qu'au moins une observation passe les filtres temporels
      const hasMatchingObs = sp.observations.some(obs => {
        if (filters.anneeDebut != null && obs['An Obs'] < filters.anneeDebut) return false
        if (filters.anneeFin != null && obs['An Obs'] > filters.anneeFin) return false
        if (effectiveAnnee != null && !isValueInFilter(effectiveAnnee, obs['An Obs'])) return false
        return true
      })
      const hasMatchingPheno = monthNumbers.length > 0 && sp.phenologie
        ? sp.phenologie.some(p => monthNumbers.includes(p['Mois Obs']))
        : true
      if (!hasMatchingObs || !hasMatchingPheno) return
    }

    filtered.set(cdRef, sp)
  })
  return filtered
}

/**
 * Stats de la fiche synthèse — utilise activeSpeciesData + filtre année obs par obs.
 * Verbatim de ShareExportModal.tsx:371-401.
 */
export function computeFicheStats(
  activeSpeciesData: SpeciesMap | null | undefined,
  periodeMax: number,
  filters: FilterState
): FicheStats {
  const data = activeSpeciesData
  if (!data || data.size === 0) {
    return { nbObs: 0, nbEspeces: 0, anneeRecente: periodeMax, groupeDominant: '—', top5: [] }
  }
  const { anneeDebut, anneeFin, selectedAnnee } = filters
  // D3 : selectedAnnee ignoré quand une plage anneeDebut/anneeFin est active
  const effectiveAnnee = anneeDebut == null && anneeFin == null ? selectedAnnee : null
  let nbObs = 0
  const speciesByObs: FicheStats['top5'] = []
  const groupeCounts = new Map<string, number>()
  data.forEach((sp) => {
    const spObs = sp.observations.reduce((sum, o) => {
      if (anneeDebut != null && o['An Obs'] < anneeDebut) return sum
      if (anneeFin != null && o['An Obs'] > anneeFin) return sum
      if (effectiveAnnee != null && o['An Obs'] !== effectiveAnnee) return sum
      return sum + o['Nb Obs']
    }, 0)
    nbObs += spObs
    speciesByObs.push({ cdRef: sp.cdRef, nomValide: sp.nomValide, nomVern: sp.nomVern, groupe: sp.group2 ?? '—', nbObs: spObs })
    const grp = sp.group2 || '—'
    groupeCounts.set(grp, (groupeCounts.get(grp) ?? 0) + spObs)
  })
  const top5 = speciesByObs.sort((a, b) => b.nbObs - a.nbObs).slice(0, 5)
  let groupeDominant = '—'
  let maxGrp = 0
  groupeCounts.forEach((count, groupe) => {
    if (count > maxGrp) { maxGrp = count; groupeDominant = groupe }
  })
  return { nbObs, nbEspeces: data.size, anneeRecente: periodeMax, groupeDominant, top5 }
}

/**
 * Stats signalétique A3 — topGroupes + phénologie mensuelle depuis activeSpeciesData + filtre année.
 * Verbatim de ShareExportModal.tsx:404-440.
 */
/**
 * Story `backlog-sensibilite-11` (AC9) : signal `hachures` de `diffusion_affichage`, résolu par
 * l'appelant. Faux ⇒ aucun mois `nonLocalise`, donc ni trame ni légende dans `PhenoBarsSVG` (PNG,
 * PDF). Absent ⇒ vrai, la forme de la story 7.
 */
export interface OptionsHachures {
  hachures?: boolean
}

export function computeSignaStats(
  activeSpeciesData: SpeciesMap | null | undefined,
  filters: FilterState,
  { hachures = true }: OptionsHachures = {},
): SignaStats {
  const emptyPheno = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: 0 }))
  const data = activeSpeciesData
  if (!data || data.size === 0) {
    return { topGroupes: [], phenoMensuelle: emptyPheno }
  }
  const { anneeDebut, anneeFin, selectedAnnee } = filters
  // D3 : selectedAnnee ignoré quand une plage anneeDebut/anneeFin est active
  const effectiveAnnee = anneeDebut == null && anneeFin == null ? selectedAnnee : null
  const groupeMap = new Map<string, { nbObs: number; cdRefs: Set<string> }>()
  const phenoDilMap = new Map<number, number>()
  const phenoMap = new Map<number, number>()
  for (let m = 1; m <= 12; m++) phenoMap.set(m, 0)
  data.forEach((sp, cdRef) => {
    const grp = sp.group2 || '—'
    const entry = groupeMap.get(grp) ?? { nbObs: 0, cdRefs: new Set<string>() }
    sp.observations.forEach((obs) => {
      if (anneeDebut != null && obs['An Obs'] < anneeDebut) return
      if (anneeFin != null && obs['An Obs'] > anneeFin) return
      if (effectiveAnnee != null && !isValueInFilter(effectiveAnnee, obs['An Obs'])) return
      entry.nbObs += obs['Nb Obs']
      entry.cdRefs.add(cdRef)
    })
    groupeMap.set(grp, entry)
    sp.phenologie?.forEach((ph) => {
      const mois = ph['Mois Obs']
      if (mois >= 1 && mois <= 12) {
        phenoMap.set(mois, (phenoMap.get(mois) ?? 0) + ph['Nb Donnees'])
        phenoDilMap.set(mois, (phenoDilMap.get(mois) ?? 0) + (ph['Nb Donnees Diluees'] ?? 0))
      }
    })
  })
  const topGroupes = Array.from(groupeMap.entries())
    .map(([groupe, { nbObs, cdRefs }]) => ({ groupe, nbObs, nbEspeces: cdRefs.size }))
    .sort((a, b) => b.nbObs - a.nbObs)
    .slice(0, 6)
  // Story backlog-sensibilite-7 (AC5, AC8) : `nonLocalise` posé SEULEMENT quand c'est vrai (mois
  // entièrement non localisé) : un feed sans la colonne garde la forme d'avant, au caractère près.
  const phenoMensuelle = Array.from(phenoMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([mois, nbObs]) => (hachures && nbObs > 0 && (phenoDilMap.get(mois) ?? 0) >= nbObs ? { mois, nbObs, nonLocalise: true } : { mois, nbObs }))
  return { topGroupes, phenoMensuelle }
}

/**
 * Stats terrain calculées depuis communeData + activeSpeciesData — filtré.
 * Verbatim de ShareExportModal.tsx:443-504, avec `currentMonth` paramétré (défaut = mois système
 * courant, identique à l'original) pour déterminisme du golden.
 */
export function computeTerrainStats(
  communeData: Map<string, CommuneData> | null | undefined,
  activeSpeciesData: SpeciesMap | null | undefined,
  currentMonth: number = new Date().getMonth() + 1, // 1–12
  { hachures = true }: OptionsHachures = {},
): TerrainStats {
  const emptyPheno = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: 0 }))
  const data = activeSpeciesData
  if (!communeData || communeData.size === 0 || !data) {
    return { topEspecesMois: [], phenoParMois: emptyPheno, periodePic: '—', moisCourant: currentMonth, topGroupesMois: [] }
  }

  // Agréger phénologie de toutes les zones — uniquement les espèces passant les filtres
  const phenoByMonth = new Map<number, number>()
  const phenoDilByMonth = new Map<number, number>()
  const phenoByCdRef = new Map<string, number>()

  communeData.forEach((zoneData: CommuneData) => {
    zoneData.phenologie.forEach((p) => {
      const cdRef = p['CD REF (pheno!mois!insee)']
      if (!data.has(cdRef)) return
      phenoByMonth.set(p['Mois Obs'], (phenoByMonth.get(p['Mois Obs']) ?? 0) + p['Nb Donnees'])
      phenoDilByMonth.set(p['Mois Obs'], (phenoDilByMonth.get(p['Mois Obs']) ?? 0) + (p['Nb Donnees Diluees'] ?? 0))
      if (p['Mois Obs'] === currentMonth) {
        phenoByCdRef.set(cdRef, (phenoByCdRef.get(cdRef) ?? 0) + p['Nb Donnees'])
      }
    })
  })

  // Top espèces du mois courant avec groupe (jointure activeSpeciesData)
  const topEspecesMois = Array.from(phenoByCdRef.entries())
    .map(([cdRef, nbObs]) => {
      const sp = data.get(cdRef)
      return { cdRef, groupe: sp?.group2 ?? '—', nomValide: sp?.nomValide ?? cdRef, nomVern: sp?.nomVern ?? '', nbObs }
    })
    .sort((a, b) => b.nbObs - a.nbObs)
    .slice(0, 10)

  // Phénologie par mois — tableau 12 entrées
  const phenoParMois = Array.from({ length: 12 }, (_, i) => {
    const nbObs = phenoByMonth.get(i + 1) ?? 0
    // Story backlog-sensibilite-7 : `nonLocalise` seulement quand il est vrai (forme d'avant sinon).
    return hachures && nbObs > 0 && (phenoDilByMonth.get(i + 1) ?? 0) >= nbObs ? { mois: i + 1, nbObs, nonLocalise: true } : { mois: i + 1, nbObs }
  })

  // Période de pic — mois avec > 80% du max
  const maxObs = Math.max(...phenoParMois.map((p) => p.nbObs), 1)
  const threshold = maxObs * 0.8
  const picMonths = phenoParMois.filter((p) => p.nbObs >= threshold).map((p) => MOIS_COURTS[p.mois - 1])
  const periodePic = picMonths.length > 0
    ? `${picMonths[0]}${picMonths.length > 1 ? `–${picMonths[picMonths.length - 1]}` : ''}`
    : '—'

  // Groupes taxonomiques du mois courant
  const groupeMoisMap = new Map<string, { nbObs: number; nbEspeces: number }>()
  Array.from(phenoByCdRef.entries()).forEach(([cdRef, nbObsMois]) => {
    const sp = data.get(cdRef)
    const grp = sp?.group2 ?? '—'
    const entry = groupeMoisMap.get(grp) ?? { nbObs: 0, nbEspeces: 0 }
    groupeMoisMap.set(grp, { nbObs: entry.nbObs + nbObsMois, nbEspeces: entry.nbEspeces + 1 })
  })
  const topGroupesMois = Array.from(groupeMoisMap.entries())
    .map(([groupe, { nbObs, nbEspeces: nbEsp }]) => ({ groupe, nbObs, nbEspeces: nbEsp }))
    .sort((a, b) => b.nbObs - a.nbObs)
    .slice(0, 6)

  return { topEspecesMois, phenoParMois, periodePic, moisCourant: currentMonth, topGroupesMois }
}
