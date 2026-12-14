// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Dispositifs de sections pour les tests (story `backlog-sommaire-11a`) : ce que reçoivent les trois
 * décideurs (`SectionTOC`, `StatsToggle`, `FicheStatsToggle`) à la place de l'ancien contexte
 * `sections_config`.
 */
import { aplatirMonde, deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc, type DispositifSections, type LayoutMondePublic, type Titres } from '@/lib/layoutMonde'
import { entreesDuSommaire, segmentsDeLaSurface, type EntreeSommaire, type SegmentLayout } from '@/lib/charts/composerAffichage'
import type { AffichageFiche } from '@/hooks/groupesAffiches'
import { clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { catalogueDuMonde } from '@/lib/layoutConfig'
import { SECTION_LABELS, SECTION_ORDER, sectionOf, type SectionId } from '@/lib/charts/sections'

/** Toute instance sans ligne `layout_config` : aucune section, donc aucun sommaire, encart à plat. */
export const DISPOSITIF_SANS_SECTION: DispositifSections = deriverDispositif({ blocs: [] })

/**
 * Un layout qui a au moins une section : le dispositif est actif (sommaire, chipset groupé si le
 * profil des cases le mérite). La section est vide : à la story 11a, seul `sommaireActif` la lit.
 */
export const DISPOSITIF_AVEC_SECTIONS: DispositifSections = deriverDispositif({
  blocs: [{ type: 'section', id: 'sec-fixture1', titre: 'Section de test', blocs: [] }],
})

/**
 * Le layout PROPOSÉ (les sept sections de `sections.ts`), sur l'union des catalogues des deux
 * mondes, avec pour `id` l'identifiant de section d'origine (`taxonomie`, `cartographie`…).
 *
 * ⚠️ Un vrai `id` de section a la forme `sec-…` (`FORME_ID_SECTION`) ; ici l'ancien identifiant est
 * gardé exprès : les tests de FORME du sommaire et du chipset (comptes, saut, libellés, ordre)
 * gardent leurs ancres `data-section="taxonomie"` et leurs libellés, seule la source change. Les
 * composants ne lisent jamais la forme de l'`id`.
 */
export function dispositifPropose(cles: readonly string[] = CLES_DES_DEUX_MONDES): DispositifSections {
  const tete: Bloc[] = []
  const parSection = new Map<SectionId, string[]>()
  for (const cle of new Set(cles)) {
    const section = sectionOf(cle)
    if (section === null) tete.push({ type: 'stat', cle })
    else parSection.set(section, [...(parSection.get(section) ?? []), cle])
  }
  const sections: Bloc[] = SECTION_ORDER.filter((id) => parSection.has(id)).map((id) => ({
    type: 'section',
    id,
    titre: SECTION_LABELS[id],
    blocs: parSection.get(id)!.map((cle) => ({ type: 'stat', cle })),
  }))
  return deriverDispositif({ blocs: [...tete, ...sections] })
}

const CLES_DES_DEUX_MONDES: readonly string[] = [...catalogueDuMonde('territoire'), ...catalogueDuMonde('espece')]

/** Le layout proposé sur les deux mondes : le dispositif actif par défaut des tests de forme. */
export const DISPOSITIF_PROPOSE: DispositifSections = dispositifPropose()

/**
 * L'affichage d'une fiche pour les tests (story `backlog-sommaire-11b`) : ce que le Content construit
 * par `useAffichageFiche`. Par défaut, le layout proposé, mode sommaire, clés rendables du contexte
 * (sans réglage admin) : sans elles, toute section serait jugée indisponible et sortirait du flux.
 */
export function affichageFicheDeTest(
  contexte: 'espece' | 'taxon' | 'territoire' = 'espece',
  blocs: readonly Bloc[] = DISPOSITIF_PROPOSE.blocs,
  titres: Titres = 'sommaire',
  rang: TaxonRangSupra | null = null,
): AffichageFiche {
  // Les blocs d'une fixture sont ceux d'un monde quelconque : le monde `espece` les lit tels quels.
  const monde = { blocs, presentation: { ...PRESENTATION_PAR_DEFAUT.espece, titres }, origine: 'reglee' } as LayoutMondePublic<'espece'>
  const ctx = contexteFiche(contexte, rang)
  return {
    monde,
    dispositif: deriverDispositif(monde),
    // Un chipset monté en contexte `territoire` (tests de forme) se lit comme une fiche espèce.
    contexte: contexte === 'taxon' ? 'taxon' : 'espece',
    rang,
    rendables: ctx ? clesRendablesFiche(ctx, {}, false) : new Set(),
  }
}

/**
 * La sortie unique d'un dispositif pour les tests des chipsets (story `backlog-sommaire-12`, AC2) :
 * `segmentsDeLaSurface` sur le catalogue donné, par défaut toutes les clés du layout (aucune section
 * retirée faute de catalogue). Les chipsets écartent eux-mêmes les cases indisponibles ; un groupe
 * sans case n'est jamais rendu.
 */
export function segmentsDu(dispositif: DispositifSections, catalogue?: readonly string[]): readonly SegmentLayout<string>[] {
  return segmentsDeLaSurface<string>(dispositif.blocs, new Set(catalogue ?? aplatirMonde(dispositif)))
}

/**
 * Les entrées du sommaire d'un dispositif pour les tests de `SectionTOC` (story
 * `backlog-sommaire-12`, AC5) : la sortie unique sur `catalogue`, puis `entreesDuSommaire`. Par
 * défaut, tout le catalogue est affiché (chaque entrée active) et pilotable, libellé = la clé.
 */
export function entreesDu(
  dispositif: DispositifSections,
  catalogue: readonly string[],
  options: { allumees?: readonly string[]; pilotables?: readonly string[]; libelle?: (cle: string) => string } = {},
): readonly EntreeSommaire[] {
  return entreesDuSommaire(segmentsDu(dispositif, catalogue), {
    allumees: new Set(options.allumees ?? catalogue),
    pilotables: new Set(options.pilotables ?? catalogue),
    libelle: options.libelle ?? ((cle) => cle),
  })
}

/**
 * La première clé de chacune des sections nommées du layout proposé : de quoi « afficher une
 * statistique » dans une section, pour les tests de la pastille (story `backlog-sommaire-12`, AC5).
 */
export function premieresClesDe(...ids: readonly string[]): readonly string[] {
  return DISPOSITIF_PROPOSE.sections.filter((s) => ids.includes(s.id)).map((s) => s.blocs[0].cle)
}
