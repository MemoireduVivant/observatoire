// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Saisonnalité par groupe » du territoire (story `backlog-vue-tableau-5`, D5-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `HeatmapMoisGroupe` l'appelle
 * pour dessiner, l'extracteur de la Vue tableau pour tabuler : la table lit les tuiles affichées.
 *
 * Niveau affiché par `resoudreNiveauAffiche` (départ « heatmap », auto-descente, fratrie au
 * terminal : le comportement du graphique, story 3), `selectedMois` retiré (il pilote un voile).
 * Une ligne par valeur du niveau, par observations décroissantes ; douze tuiles, `y` en log1p pour
 * la couleur, `rawY` brut pour l'étiquette et la table. Les observations sans mois ne font pas de
 * tuile et ne comptent pas dans la descente.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `HeatmapMoisGroupePresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { HeatmapRow } from '@/components/dashboards/presentation/HeatmapMoisGroupePresentation'
import type { ColonneAncetre } from '@/lib/charts/projeterTable'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import { nbDiluees } from '@/lib/sensibilite/dilution'
import { MOIS_LONGS } from '@/lib/moisLibelles'
import {
  ancetresParValeur,
  HIERARCHIE_TERRITOIRE,
  resoudreNiveauAffiche,
  valeurTaxo,
  type NiveauTaxonomique,
} from '@/lib/drill/niveauTaxonomique'

export interface HeatmapGroupeMoisConstruite {
  niveau: NiveauTaxonomique
  /** Indice de `niveau` dans `HIERARCHIE_TERRITOIRE`. */
  indice: number
  /** Vide quand aucune tuile n'est non nulle. */
  rows: HeatmapRow[]
  /** Ancêtres de chaque ligne, du plus général au plus fin. */
  ancetres: Record<string, ColonneAncetre[]>
}

export interface OptionsHeatmap {
  /**
   * Signal `hachures` de la diffusion (story `backlog-sensibilite-11`, AC9) : marque `nonLocalise`
   * les tuiles dont toutes les observations sont non localisées précisément. Sans effet sur la table.
   */
  hachures?: boolean
}

export function construireHeatmapGroupeMois(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
  { hachures = false }: OptionsHeatmap = {},
): HeatmapGroupeMoisConstruite {
  const { indice, filtresDonnees } = resoudreNiveauAffiche({
    observations: observations.filter((obs) => obs['Mois Obs'] !== undefined),
    speciesData,
    filters: { ...filters, selectedMois: null },
    variante: 'heatmap', autoDescente: true, fratrie: true, mesure: 'nbObs',
  })
  const niveau = HIERARCHIE_TERRITOIRE[indice]
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, filtresDonnees)

  // Story backlog-sensibilite-7 (AC5) : la part diluée de chaque cellule, sur les MÊMES lignes.
  const dilParCellule = new Map<string, number>()
  const parValeur = new Map<string, Map<number, number>>()
  for (const obs of dessinees) {
    const mois = obs['Mois Obs']
    if (mois === undefined) continue
    const espece = speciesData.get(obs['Cd Ref'])
    if (!espece) continue
    const cle = valeurTaxo(espece, niveau.champ)
    const m = parValeur.get(cle) ?? new Map<number, number>()
    parValeur.set(cle, m)
    m.set(mois, (m.get(mois) || 0) + obs['Nb Obs'])
    const cellule = `${cle}|${mois}`
    dilParCellule.set(cellule, (dilParCellule.get(cellule) || 0) + nbDiluees(obs))
  }

  const somme = (m: Map<number, number>) => Array.from(m.values()).reduce((s, v) => s + v, 0)
  const rows: HeatmapRow[] = Array.from(parValeur.entries())
    .sort((a, b) => somme(b[1]) - somme(a[1]))
    .map(([groupe, moisMap]) => ({
      id: groupe,
      data: MOIS_LONGS.map((label, i) => {
        const rawY = Math.round(moisMap.get(i + 1) || 0)
        const nonLocalise = hachures && rawY > 0 && (dilParCellule.get(`${groupe}|${i + 1}`) || 0) === rawY
        return nonLocalise ? { x: label, y: Math.log1p(rawY), rawY, nonLocalise } : { x: label, y: Math.log1p(rawY), rawY }
      }),
    }))

  const avecDonnees = rows.some((r) => r.data.some((c) => c.rawY > 0))
  return {
    niveau,
    indice,
    rows: avecDonnees ? rows : [],
    ancetres: Object.fromEntries(ancetresParValeur(dessinees, speciesData, indice)),
  }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `heatmap`) : chaque ligne porte ses ancêtres ; le niveau nomme la colonne. */
export function proprietesTableHeatmapGroupeMois(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const { niveau, rows, ancetres } = construireHeatmapGroupeMois(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return {
    props: { rows: rows.map((r) => ({ ...r, ancetres: ancetres[r.id] ?? [] })) },
    contexte: { dimension: niveau.libelle },
  }
}
