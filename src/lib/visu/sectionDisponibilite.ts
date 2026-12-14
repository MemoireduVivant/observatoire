// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Disponibilité d'une section du layout sur les fiches du monde Espèces (story
 * `backlog-sommaire-7-disponibilite-section-fiche`, décision D-S6, relecture R7-1 à R7-11).
 *
 * Une section s'affiche sur une fiche si et seulement si :
 *  - **dérivé** : au moins un de ses blocs est rendable sur cette fiche (`ficheGetAdminOrder`, KPI
 *    épinglé retiré) ; « rendable » veut dire disponible, pas visible par défaut ;
 *  - **ET déclaré** : sa disponibilité (`espece`, `taxon`, `both`) et sa fenêtre de rang autorisent
 *    la fiche, par les MÊMES évaluateurs que les stats (`disponibiliteAuthorizes`, `passesSeuilRang`).
 * Une section ne peut donc que restreindre, jamais élargir. Restreinte, elle emporte ses graphiques
 * dans les deux modes (`clesDesSectionsIndisponibles`) ; sortis de la section, ils ne dépendent plus
 * que de leurs propres règles.
 *
 * Module pur et client-safe : la fiche et l'écran admin le consomment. Il rend des DONNÉES, jamais
 * de phrase : les libellés de l'admin vivent dans `src/components/admin/**` (story 14b).
 *
 * ⛔ **Sens d'import** : ce module importe `ficheVisibility.ts` ; ni `ficheVisibility.ts` ni
 * `layoutConfig.ts` ne l'importent. La disponibilité est un filtre de RENDU, appliqué par l'hôte sur
 * la sortie de `ordonnerPourAffichage`, pas une règle de résolution du layout.
 *
 * Hors champ : les gates qui dépendent des données (cardinalité, cubes paresseux) se traitent au
 * rendu ; le monde territoire n'a ni disponibilité ni rang (une section sans champ déclaré ne dépend
 * que du dérivé).
 *
 * Doc : `docs/admin-config/layout-config.md`, « Disponibilité d'une section sur fiche ».
 */
import {
  disponibiliteAuthorizes,
  ficheAnalyticalKeys,
  ficheGetAdminOrder,
  ficheKpiEpingle,
  FICHE_KPI_KEY,
  passesSeuilRang,
} from './ficheVisibility'
import type { AdminVisuConfig } from './toggleableVisu'
import { TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import type { KpiPlacement } from '@/lib/kpiPlacement'
import type { Bloc, BlocContenu, BlocSectionEspece } from '@/lib/layoutConfig'
import type { GroupeAffiche } from '@/lib/charts/ordonnerPourAffichage'

/** Une fiche routable du monde Espèces : la fiche espèce, ou une fiche taxon à un rang supra. */
export type ContexteFiche = { readonly contexte: 'espece' } | { readonly contexte: 'taxon'; readonly rang: TaxonRangSupra }

/** Pourquoi une section manque sur une fiche : aucun bloc rendable, ou sa restriction déclarée. */
export type CauseInvisible = 'derive' | 'declare'

export interface ContexteInvisible {
  readonly ctx: ContexteFiche
  readonly cause: CauseInvisible
}

/**
 * Toutes les fiches routables, dans l'ordre : l'espèce, puis un contexte taxon par rang de
 * `TAXON_RANGS_SUPRA` (le genre n'y est pas, il n'est pas routable). Dérivée, jamais recopiée.
 */
export const CONTEXTES_FICHE_ROUTABLES: readonly ContexteFiche[] = Object.freeze([
  Object.freeze({ contexte: 'espece' as const }),
  ...TAXON_RANGS_SUPRA.map((rang) => Object.freeze({ contexte: 'taxon' as const, rang })),
])

const rangDuContexte = (ctx: ContexteFiche): TaxonRangSupra | null => (ctx.contexte === 'taxon' ? ctx.rang : null)

/**
 * Ce que cette fiche peut rendre dans son flux : `ficheGetAdminOrder` (analytiques, éditoriaux et
 * `fiche.especes`, filtrés par contexte, masquage, disponibilité et rang), moins `fiche.kpi` quand il
 * est épinglé au-dessus des filtres dans CE contexte. `placementKpi` est le placement RÉSOLU
 * (`resolveKpiPlacement('fiche', …)`).
 */
export function clesRendablesDuContexte(
  ctx: ContexteFiche,
  visuConfig: AdminVisuConfig,
  placementKpi: KpiPlacement,
): ReadonlySet<string> {
  return clesRendablesFiche(ctx, visuConfig, ficheKpiEpingle(placementKpi, visuConfig, rangDuContexte(ctx)))
}

/**
 * Même ensemble que `clesRendablesDuContexte`, pour un hôte qui a déjà résolu l'épinglage du KPI
 * (`kpiEpingle`, la valeur du prédicat `ficheKpiEpingle`) : les explorables et le chipset de fiche
 * (story `backlog-sommaire-11a`). Une seule règle, deux entrées.
 */
export function clesRendablesFiche(ctx: ContexteFiche, visuConfig: AdminVisuConfig, kpiEpingle: boolean): ReadonlySet<string> {
  // L'ordre ne compte pas ici : on n'en garde qu'un `Set`. `[]` est passé parce qu'il est requis
  // (story `backlog-sommaire-10`, AC2), sans changer l'ensemble rendu.
  const cles = new Set(ficheGetAdminOrder(ctx.contexte, visuConfig, [], rangDuContexte(ctx)))
  if (kpiEpingle) cles.delete(FICHE_KPI_KEY)
  return cles
}

/** Le contexte de disponibilité d'une fiche ; une fiche taxon sans rang connu n'en a pas. */
export function contexteFiche(context: string, rang: TaxonRangSupra | null): ContexteFiche | undefined {
  if (context === 'espece') return { contexte: 'espece' }
  return context === 'taxon' && rang !== null ? { contexte: 'taxon', rang } : undefined
}

/**
 * Ce que le visiteur peut piloter (chipset, pilules) : `ficheAnalyticalKeys` tel quel, dans
 * l'ordre admin reçu (le monde `espece` aplati, story `backlog-sommaire-10`). Les éditoriaux
 * comptent pour la disponibilité d'une section, jamais pour ses pilules. Le rang se lit dans `ctx`,
 * jamais à part : un rang passé deux fois pouvait se contredire.
 */
export function clesPilotablesDuContexte(
  ctx: ContexteFiche,
  visuConfig: AdminVisuConfig,
  ordre: readonly string[],
  kpiEpingle: boolean,
): readonly string[] {
  return ficheAnalyticalKeys(ctx.contexte, visuConfig, ordre, rangDuContexte(ctx), kpiEpingle)
}

/** Un bloc compte-t-il pour la disponibilité ? Un nouveau type de bloc ne compile pas sans décider. */
function blocRendable(bloc: BlocContenu, rendables: ReadonlySet<string>): boolean {
  switch (bloc.type) {
    case 'stat':
      return rendables.has(bloc.cle)
    default: {
      const nonTraite: never = bloc.type
      return nonTraite
    }
  }
}

/** `null` si la section s'affiche, sinon la cause ; le dérivé l'emporte sur le déclaré. */
function causeInvisible(section: BlocSectionEspece, ctx: ContexteFiche, rendables: ReadonlySet<string>): CauseInvisible | null {
  if (!section.blocs.some((b) => blocRendable(b, rendables))) return 'derive'
  const declare =
    disponibiliteAuthorizes(section.disponibilite ?? 'both', ctx.contexte) &&
    passesSeuilRang(rangDuContexte(ctx), section.min_rang, section.min_rang_sens)
  return declare ? null : 'declare'
}

/**
 * Le prédicat unique : la section s'affiche-t-elle sur cette fiche ? `rendables` vient de
 * `clesRendablesDuContexte` pour le même contexte.
 */
export function sectionDisponible(section: BlocSectionEspece, ctx: ContexteFiche, rendables: ReadonlySet<string>): boolean {
  return causeInvisible(section, ctx, rendables) === null
}

/**
 * Les graphiques des sections absentes de cette fiche, que l'hôte retire de ce qu'il affiche et de
 * ce qu'il propose au chipset, dans les deux modes (en mode sommaire, à l'étape 2 de la composition,
 * avant `ordonnerPourAffichage`). Monde territoire (`ctx` absent) : aucun.
 */
export function clesDesSectionsIndisponibles(
  blocs: readonly Bloc[],
  ctx: ContexteFiche | undefined,
  rendables: ReadonlySet<string>,
): ReadonlySet<string> {
  const retirees = new Set<string>()
  if (!ctx) return retirees
  for (const bloc of blocs) {
    if (bloc.type !== 'section' || sectionDisponible(bloc, ctx, rendables)) continue
    for (const membre of bloc.blocs) retirees.add(membre.cle)
  }
  return retirees
}

/**
 * Pour l'écran admin : les fiches où la section ne s'affichera pas, dans l'ordre de
 * `CONTEXTES_FICHE_ROUTABLES`, avec leur cause. Les fiches où elle s'affiche sont le complément.
 */
export function contextesOuSectionInvisible(
  section: BlocSectionEspece,
  visuConfig: AdminVisuConfig,
  placementKpi: KpiPlacement,
): readonly ContexteInvisible[] {
  const invisibles: ContexteInvisible[] = []
  for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
    const cause = causeInvisible(section, ctx, clesRendablesDuContexte(ctx, visuConfig, placementKpi))
    if (cause) invisibles.push({ ctx, cause })
  }
  return invisibles
}

/**
 * Étape 4 de l'ordre de composition, sur la SORTIE de `ordonnerPourAffichage` : garde les groupes de
 * racine toujours, un groupe de section si et seulement si la section est disponible. Sans mutation,
 * ordre et identité des groupes conservés. Monde territoire (`ctx` absent) : `groupes` tel quel.
 */
export function filtrerGroupesDisponibles<K extends string>(
  groupes: readonly GroupeAffiche<K>[],
  ctx: ContexteFiche | undefined,
  rendables: ReadonlySet<string>,
): readonly GroupeAffiche<K>[] {
  if (!ctx) return groupes
  return groupes.filter((g) => g.section === null || sectionDisponible(g.section, ctx, rendables))
}
