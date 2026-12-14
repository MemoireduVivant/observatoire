// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Matière des filtres de l'accueil Espèce portée par le catalogue (story
 * `backlog-filtres-especes-3-catalogue-statuts-annees`) : statuts réglementaires (AC2), années
 * d'observation (AC3) et disponibilité de chaque filtre (AC6). La Liste rouge par portée (AC1) vit
 * dans `especeStatuts.ts`, à côté de la pilule, parce qu'elle passe par `classifyStatuts`.
 *
 * ⛔ Module PUR, comme `catalogueCompact.ts` : la route l'appelle à l'encodage, le client à la
 * lecture. Ni `pool`, ni `next/cache`.
 */
import type { EspeceCatalogue, StatutReglementaireCatalogue } from '@/types/espece-catalogue'

/** Ligne de `regl_statuts` (jsonb de la VM, ou du repli live) telle que `pg` la parse. */
export interface LigneReglCandidate {
  cd_type_statut?: string | null
  label_statut?: string | null
}

/**
 * Statuts non Liste rouge d'une espèce, au format du filtre (AC2). Le SQL ne trie pas (aucun
 * `ORDER BY` dans un `jsonb_agg`, et un ordre de plan n'est pas un ordre) : le tri est fait ici,
 * pour qu'un `REFRESH` ne change pas les octets servis sans qu'une donnée ait changé.
 *
 * ⚠️ Le domaine est celui du filtre territoire (`/api/territoires/statuts`) : `REGLSO` et
 * `SENSNAT` restent (le second est une consigne de floutage, item `deferred-work.md`
 * « SENSIBILITE » ; l'écarter ici ferait diverger les deux filtres sans trancher l'item). Un
 * libellé vide garde son code : le territoire ne le propose pas comme valeur, mais un raccourci
 * par code (story 12) doit le voir.
 */
export function statutsReglementairesDepuisLignes(
  lignes: ReadonlyArray<LigneReglCandidate> | null | undefined
): StatutReglementaireCatalogue[] {
  if (!Array.isArray(lignes) || lignes.length === 0) return []
  const vus = new Map<string, StatutReglementaireCatalogue>()
  for (const l of lignes) {
    const cd_type_statut = (l.cd_type_statut ?? '').trim()
    const label = (l.label_statut ?? '').trim()
    if (cd_type_statut === '' && label === '') continue
    vus.set(JSON.stringify([cd_type_statut, label]), { cd_type_statut, label })
  }
  return [...vus.values()].sort(
    (a, b) => a.cd_type_statut.localeCompare(b.cd_type_statut, 'fr') || a.label.localeCompare(b.label, 'fr')
  )
}

/** Colonnes d'années de la VM. `undefined` = la lecture ne les porte pas. */
export interface LigneAnneesCatalogue {
  premiere_annee?: string | number | null
  derniere_annee?: string | number | null
  premiere_annee_sp?: string | number | null
  derniere_annee_sp?: string | number | null
}

const annee = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined) return null
  const n = typeof v === 'string' ? Number(v) : v
  return Number.isFinite(n) ? n : null
}

/**
 * Années servies (AC3), selon la règle de `mesuresServiesCatalogue` : catalogue replié ⇒ l'empan
 * du GROUPE (espèce et sous-espèces), sinon celui de la ligne.
 *
 * ⚠️ **Pourquoi le groupe.** La card d'une espèce repliée annonce les observations de ses
 * sous-espèces (`nb_obs_sp`). Lui servir les années de la seule ligne espèce ferait dire « non
 * revue depuis 2010 » (raccourci de la story 12) à une espèce dont une sous-espèce a été vue en
 * 2024, et que la même card compte dans ses observations.
 *
 * `undefined` quand la lecture ne porte pas les colonnes : le filtre est masqué, jamais servi vide.
 */
export function anneesServiesCatalogue(
  l: LigneAnneesCatalogue,
  replie: boolean
): { premiere_annee: number | null; derniere_annee: number | null } | undefined {
  if (l.premiere_annee === undefined || l.derniere_annee === undefined) return undefined
  if (replie) {
    return {
      premiere_annee: annee(l.premiere_annee_sp ?? l.premiere_annee),
      derniere_annee: annee(l.derniere_annee_sp ?? l.derniere_annee),
    }
  }
  return { premiere_annee: annee(l.premiere_annee), derniere_annee: annee(l.derniere_annee) }
}

/** Filtres de la story 3 que le catalogue servi permet de proposer (AC6). */
export interface FiltresCatalogueDisponibles {
  lrParPortee: boolean
  reglementaire: boolean
  annees: boolean
}

/**
 * Quels filtres ce catalogue permet-il ? (AC6, lu par les stories 5, 6 et 12).
 *
 * ⛔ **`undefined` masque, une valeur vide filtre.** Une VM pas encore rebâtie ne porte pas les
 * colonnes : le filtre disparaît, il ne rend pas « 0 espèce ». La présence est un fait du FLUX
 * (drapeaux de payload, `catalogueCompact.ts`), donc uniforme sur toutes les lignes : la première
 * suffit.
 */
export function filtresCatalogueDisponibles(especes: ReadonlyArray<EspeceCatalogue>): FiltresCatalogueDisponibles {
  const e = especes[0]
  if (e === undefined) return { lrParPortee: false, reglementaire: false, annees: false }
  return {
    lrParPortee: e.lr_portees !== undefined,
    reglementaire: e.statuts_regl !== undefined,
    annees: e.premiere_annee !== undefined,
  }
}
