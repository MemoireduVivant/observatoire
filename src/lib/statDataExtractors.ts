// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { CommuneData, SpeciesData } from '../utils/dataJoiner'
import type { ChartTableData } from '../utils/chartDataExport'
import type { FilterState } from '../types'
import { filterObservations } from '../utils/filterUtils'
import { buildSpeciesRepresentatives } from '../utils/dataJoiner'
import { lrSeverityRank } from './especeStatuts'
import { hasProtectionStatut } from './statutProtection'
import { especeKeyFeed } from '@/lib/especeComptable'
import { PAS_SUR_CETTE_LISTE, type ColonneLr } from './colonnesLr'
import { grainDiffusionExport } from '@/lib/sensibilite/dilution'
import { COLONNE_GRAIN_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import { nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'
import type { SyntheseInsee } from '../types'

/**
 * En-tête de la colonne du nom français, AJOUTÉE en dernière position des listes d'espèces
 * exportées (série `backlog-noms-fr`, D-N12, story 4) : celles d'avant gardent leur nom, leur place
 * et leur contenu (AC5), dont « Nom vernaculaire », la liste TaxRef brute. Le libellé est celui de la
 * Vue tableau (contrat C4, `docs/tables/contrat-vue-tableau.md`) : ces tables ont des en-têtes lisibles.
 */
export const ENTETE_NOM_FRANCAIS = 'Nom français'

/**
 * Le nom français d'une espèce du catalogue : `nomFrancaisOuNull` (surcharge éditoriale de
 * `noms-fr.tsv`, sinon le premier nom TaxRef), `''` sans nom, jamais le latin recopié (D-N1).
 */
function nomFrancaisDe(sp: SpeciesData | undefined): string {
  if (!sp) return ''
  return nomFrancaisOuNull({ latin: sp.nomValide, nomVern: sp.nomVern, cdRef: sp.cdRef }) ?? ''
}

/**
 * Story backlog-sensibilite-7 (AC8) : les lignes du feed filtré, regroupées par clé de ligne de
 * l'export, pour la colonne `grain_diffusion` (jamais vide, critère négatif 2).
 */
function lignesParCle(observations: readonly SyntheseInsee[], cle: (o: SyntheseInsee) => string | null): Map<string, SyntheseInsee[]> {
  const m = new Map<string, SyntheseInsee[]>()
  for (const o of observations) {
    const k = cle(o)
    if (k === null) continue
    const l = m.get(k)
    if (l) l.push(o)
    else m.set(k, [o])
  }
  return m
}

type Extractor = (commune: CommuneData, speciesData: Map<string, SpeciesData>, filters?: FilterState) => ChartTableData

// Rang de sévérité UICN complet, fini et NaN-safe (story 20-4). Même canonique partagé
// (`lrSeverityRank`) que l'écran (`ListePatrimoniale`) → parité d'ordre export ↔ affichage.
// Sentinel `Infinity` (code inconnu/vide) replié sur `999` fini : `aO - bO` ne vaut jamais NaN.
const lrSortRank = (code: string): number => {
  const r = lrSeverityRank(code)
  return Number.isFinite(r) ? r : 999
}

/**
 * Liste patrimoniale : espèces menacées (LR) et/ou protégées réglementairement.
 *
 * `colonnesLr` (story `backlog-liste-patrimoniale-colonnes-lr`, AC7) : les colonnes de Listes
 * rouges réglées, telles que la page serveur les a résolues, mêmes en-têtes qu'à l'écran. Comme à
 * l'écran (amendement du 2026-10-11), elles REMPLACENT « Statut LR » et le tri suit la première ;
 * sans colonne, « Statut LR » et son tri. ⚠️ **4ᵉ argument OPTIONNEL, pas un élargissement d'`Extractor`** :
 * le registre appelle tous ses extracteurs à 3 arguments, et ses autres lecteurs (onglet Données,
 * PDF) gardent les 7 colonnes. Seul l'export du tableau (`TerritoirePageClient`) le passe, avec la
 * liste que lit l'écran.
 */
export function extractListePatrimoniale(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  colonnesLr: readonly ColonneLr[] = []
): ChartTableData {
  const observations = filters ? filterObservations(commune.observations, speciesData, filters) : commune.observations
  const avecColonnes = colonnesLr.length > 0

  // Story 20-9 (ADR-20-04) : miroir STRICT de l'écran `ListePatrimoniale.tsx` — repli
  // par `cd_ref_sp` via taxon représentant (même helper, même garde `speciesData.has`,
  // même « nbObs = somme », même statut = représentant). Parité écran ↔ export (D3).
  const reps = buildSpeciesRepresentatives(observations, speciesData)

  const totals = new Map<string, number>()
  observations.forEach(obs => {
    if (!speciesData.has(obs['Cd Ref'])) return
    const sp = especeKeyFeed(obs)
    if (sp === null) return // non-espèce : hors liste patrimoniale
    totals.set(sp, (totals.get(sp) || 0) + obs['Nb Obs'])
  })

  const maxYears = new Map<string, number>()
  observations.forEach(obs => {
    if (!speciesData.has(obs['Cd Ref'])) return
    const sp = especeKeyFeed(obs)
    if (sp === null) return // non-espèce : hors liste patrimoniale
    const current = maxYears.get(sp) ?? 0
    if (obs['An Obs'] > current) maxYears.set(sp, obs['An Obs'])
  })

  const rows: (string | number)[][] = []
  totals.forEach((nbObs, cdRefSp) => {
    const representant = reps.get(cdRefSp)
    if (!representant) return  // ceinture+bretelles (garde d'agrégation alignée sur reps)
    const sp = speciesData.get(representant)
    if (!sp) return

    // Parité écran ↔ export : même appartenance, le verdict que `joinSpeciesData` a tranché
    // avec la définition de l'instance (story backlog-patrimoniale-definition-instance).
    if (!sp.patrimoniale) return

    const lrCode = sp.listeRouge?.['Code Statut'] ?? null
    // Même définition « protégé » (regroupement Protection, story 20-5), pour la colonne.
    const isProtected = hasProtectionStatut(sp.statuts)

    // Une lecture par liste (`lrParListe`, INV-007), même source que l'écran ; une cellule n'est
    // jamais vide. `?.` : une SpeciesData fabriquée hors jointure.
    const codesListes = colonnesLr.map(
      ({ cle }) => sp.lrParListe?.[cle]?.['Code Statut']?.trim() || PAS_SUR_CETTE_LISTE
    )

    rows.push([
      sp.nomValide,
      sp.nomVern || '',
      sp.group2 || sp.groupe || '',
      ...(avecColonnes ? codesListes : [lrCode ?? '']),
      isProtected ? 'Oui' : 'Non',
      nbObs,
      maxYears.get(cdRefSp) ?? '',
      nomFrancaisDe(sp),
    ])
  })

  // Le nombre d'observations suit les colonnes de Listes rouges (puis « Protection ») : son index
  // en dépend. La colonne triée est la 4ᵉ (index 3) dans les deux cas : « Statut LR », ou la
  // première liste réglée, dont « Pas sur cette liste » vient après tout code.
  const iNbObs = 3 + (avecColonnes ? colonnesLr.length : 1) + 1
  const rang = (v: unknown) => (avecColonnes && v === PAS_SUR_CETTE_LISTE ? 1000 : lrSortRank(String(v ?? '')))
  rows.sort((a, b) => {
    const aO = rang(a[3])
    const bO = rang(b[3])
    if (aO !== bO) return aO - bO
    return Number(b[iNbObs]) - Number(a[iNbObs])
  })

  return {
    headers: [
      'Nom scientifique', 'Nom vernaculaire', 'Groupe',
      ...(avecColonnes ? colonnesLr.map((c) => c.libelle) : ['Statut LR']),
      'Protection', 'Nb observations', 'Dernière année', ENTETE_NOM_FRANCAIS,
    ],
    rows,
  }
}

/** Liste des espèces — toutes les espèces avec nb observations */
export const extractListeEspeces: Extractor = (commune, speciesData, filters) => {
  const observations = filters ? filterObservations(commune.observations, speciesData, filters) : commune.observations
  const totals = new Map<string, number>()
  observations.forEach(obs => {
    totals.set(obs['Cd Ref'], (totals.get(obs['Cd Ref']) || 0) + obs['Nb Obs'])
  })
  const lignes = lignesParCle(observations, (o) => o['Cd Ref'])
  const rows = Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cdRef, nbObs]) => {
      const sp = speciesData.get(cdRef)
      return [
        sp?.nomComplet ?? cdRef,
        sp?.nomVern ?? '',
        sp?.groupe ?? '',
        sp?.famille ?? '',
        nbObs,
        grainDiffusionExport(lignes.get(cdRef) ?? []),
        nomFrancaisDe(sp),
      ] as (string | number)[]
    })
  return {
    headers: ['Nom scientifique', 'Nom vernaculaire', 'Groupe', 'Famille', 'Nb observations', COLONNE_GRAIN_DIFFUSION, ENTETE_NOM_FRANCAIS],
    rows,
  }
}
