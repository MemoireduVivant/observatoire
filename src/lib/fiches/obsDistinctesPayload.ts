// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat du flux DISTINCT de la fiche taxon — `GET /api/taxons/[rang]/[cd_ref]/obs-distinctes/`
 * (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D3). Module PUR, sans `pool` : partagé
 * par la route (composition) et par le loader client (hydratation).
 *
 * ⛔ CE QUE CE FLUX EST. La matière que la fiche filtre dans le navigateur quand aucun lieu n'est
 * posé : une ligne par `(cd_ref, an, mois)`, `nb_obs` = observations DISTINCTES. Elle remplace, pour
 * compter des observations, la somme des lignes de commune de `/observations-filtrables`, qui comptait
 * une observation autant de fois qu'elle touchait de communes (INV-009).
 *
 * ⚠️ FORME COMPACTE, RÉ-ÉTALÉE ICI ET NULLE PART AILLEURS. La réponse porte la taxonomie UNE fois par
 * `cd_ref` (`taxons`) et des lignes de quatre nombres (`lignes`) ; `hydraterObsDistinctes` rend des
 * lignes aux MÊMES noms de champs qu'`ObservationFiltrableRow`, pour que `filterRows` et ses
 * accesseurs (taxo, groupe, LR, réglementaire) s'y appliquent SANS modification. Les champs de zone
 * valent `ZONE_ABSENTE` : cette matière n'a pas de zone, et ne doit jamais servir à en compter.
 *
 * ⚠️ `indisponible` ≠ vide. `indisponible: true` (VM absente sur l'instance, VM vide, taxon absent du
 * catalogue) ⇒ le client retombe sur les communes (comportement d'avant la story). ⛔ Jamais un
 * tableau vide à sa place : une fiche afficherait « 0 observation » sous un filtre.
 */
import { ZONE_ABSENTE } from './selectors'
import type { ObservationFiltrableRow } from './observationsFiltrablesQuery'

/** Taxonomie d'un `cd_ref`, portée une fois par la réponse. */
export interface TaxonObsDistinctes {
  cd_ref_sp: string | null
  nom_valide: string | null
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  ordre: string | null
  famille: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
}

/** Ligne compacte `[cd_ref, an_obs, mois_obs, nb_obs]`. */
export type LigneObsDistinctes = [string, number, number, number]

export type ObsDistinctesPayload =
  | { taxons: Record<string, TaxonObsDistinctes>; lignes: LigneObsDistinctes[] }
  | { indisponible: true; raison: string }

/**
 * Ré-étale la réponse en lignes au contrat `ObservationFiltrableRow`. `null` ⇒ indisponible (repli).
 *
 * ⛔ Une ligne dont le `cd_ref` n'a pas de taxonomie ne DISPARAÎT pas : elle garde son `nb_obs`
 * (la somme reste juste), ses champs taxonomiques valent `null` — comme une ligne grain-ligne sans
 * rang renseigné. La route ne l'émet jamais (les lignes sont tirées de la liste des taxons).
 */
export function hydraterObsDistinctes(payload: unknown): ObservationFiltrableRow[] | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Partial<{ taxons: Record<string, TaxonObsDistinctes>; lignes: unknown; indisponible: boolean }>
  if (p.indisponible === true) return null
  if (!p.taxons || typeof p.taxons !== 'object' || !Array.isArray(p.lignes)) return null
  const taxons = p.taxons
  const out: ObservationFiltrableRow[] = []
  for (const l of p.lignes as unknown[]) {
    if (!Array.isArray(l) || l.length !== 4) return null
    const [cd_ref, an_obs, mois_obs, nb_obs] = l as LigneObsDistinctes
    const t = taxons[String(cd_ref)]
    out.push({
      type_territoire: ZONE_ABSENTE,
      code_zone: ZONE_ABSENTE,
      nom_zone: ZONE_ABSENTE,
      an_obs: Number(an_obs),
      mois_obs: Number(mois_obs),
      cd_ref: String(cd_ref),
      // ⚠️ `cd_ref_sp` relayé VERBATIM, `null` compris (« pas une espèce », INV-004). Taxon inconnu
      // ⇒ `null` aussi : jamais `cd_ref`, qui en ferait une espèce.
      cd_ref_sp: t ? t.cd_ref_sp : null,
      nom_valide: t?.nom_valide ?? null,
      nom_vern: t?.nom_vern ?? null,
      group1_inpn: t?.group1_inpn ?? null,
      group2_inpn: t?.group2_inpn ?? null,
      ordre: t?.ordre ?? null,
      famille: t?.famille ?? null,
      classe: t?.classe ?? null,
      phylum: t?.phylum ?? null,
      regne: t?.regne ?? null,
      nb_obs: Number(nb_obs),
    })
  }
  return out
}
