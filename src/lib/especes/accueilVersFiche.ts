// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` : **la fiche ouverte depuis l'accueil Espèce
 * hérite de ses filtres.** Module PUR (aucun React, aucun `window`, aucun store) et SITE UNIQUE de la
 * traduction (AC1) : les cards, le panneau « À propos » d'un nœud de l'arbre, le lien du périmètre et
 * la navigation de la table passent tous par lui, via `heritageDepuisAccueil`.
 *
 * La sortie est faite des paramètres de `ficheShareState` (le lien « Vue filtrée » de la fiche) et
 * produite PAR son sérialiseur : l'héritage est une traduction vers une grammaire qui existe, pas un
 * second format que la fiche devrait apprendre.
 *
 * Règle d'héritage, gelée au cadrage (décision F2) puis précisée le 2026-10-02 :
 *
 * | Filtre de l'accueil        | Fiche espèce    | Fiche taxon supra                                   |
 * |----------------------------|-----------------|-----------------------------------------------------|
 * | Années, mois, lieux        | transmis        | transmis                                            |
 * | Liste rouge, réglementaire | non transmis    | **non transmis** (voir ⛔ ci-dessous)               |
 * | Taxonomie                  | non transmis    | valeur UNIQUE au rang le plus profond sous le nœud  |
 * | Groupe INPN                | non transmis    | valeurs présentes sous le nœud                      |
 * | Tri, raccourcis            | non transmis    | non transmis                                        |
 *
 * Sur la fiche espèce, taxonomie, Liste rouge et réglementaire ont servi à CHOISIR l'espèce : ce sont
 * des faits de l'espèce, pas des filtres. Ils ne sont ni transmis ni rappelés (AC3, silence).
 *
 * ⛔ **Liste rouge et réglementaire ne passent pas à la fiche supra, alors que le cadrage le
 * prévoyait** : aucune traduction fidèle n'existe. L'accueil
 * filtre « la liste nationale dit VU » sur toutes les lignes d'une portée ; la fiche filtre sur la
 * SEULE ligne retenue par la pilule, et son adresse refuse les clés à portée. L'accueil filtre le
 * réglementaire par type (« Protection nationale », « Directive Habitats »…), la fiche n'a que deux
 * tags (`protege` = PN + PR, `znieff`). Transmettre une approximation afficherait d'autres espèces
 * que l'accueil, sous des pastilles qui prétendent le contraire. Story dédiée au travail différé.
 *
 * Taxonomie supra (décision du 2026-10-02) : l'axe `taxo` de la fiche porte UNE valeur et la colonne
 * qu'elle vise. On retient le rang le plus profond SOUS le nœud dont une valeur de l'accueil descend
 * du nœud (vérifié sur le catalogue) ; s'il en porte une, elle passe ; s'il en porte plusieurs, rien
 * ne passe (la fiche ne sait pas dire « Paridae OU Turdidae »). Une valeur ascendante (ou le nœud
 * lui-même) ou étrangère est retirée. Sans catalogue, la descendance est invérifiable : rien de
 * taxonomique ne passe, plutôt qu'une valeur qui viderait la fiche.
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { TAXON_RANGS_SUPRA } from '@/lib/taxonRang'
import type { FicheFilterState } from '@/lib/fiches/types'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import { parseFicheShareState, serializeFicheShareState } from '@/lib/fiches/ficheShareState'
import { analyser, type EtatFiltresAccueil } from './filtresAccueilUrl'

/** Les colonnes de lignée qu'il faut au catalogue pour trancher la descendance. */
export type LigneeTaxo = Readonly<Record<TaxonRangSupra | 'group2_inpn', string | null>>

/** La fiche que le lien ouvre. Une fiche supra a besoin du catalogue (domaine) pour tronquer. */
export type CibleFiche =
  | { rang: 'espece' }
  | { rang: TaxonRangSupra; nom: string; catalogue: readonly LigneeTaxo[] }

/** Années, mois et lieux : les attributs de l'observation, transmis à toute fiche. */
function filtresObservation(etat: EtatFiltresAccueil): Partial<FicheFilterState> {
  const out: Partial<FicheFilterState> = {}
  if (etat.anneeMin !== null || etat.anneeMax !== null) out.annee = { min: etat.anneeMin, max: etat.anneeMax }
  if (etat.mois.length > 0) out.temporal = etat.mois.length === 1 ? etat.mois[0] : [...etat.mois]
  if (etat.lieu && etat.lieu.codes.length > 0) {
    out.geographic = etat.lieu.codes.length === 1 ? etat.lieu.codes[0] : [...etat.lieu.codes]
    out.typeLieu = etat.lieu.type
  }
  return out
}

/** Taxonomie et groupe tronqués au nœud de la fiche supra. */
function filtresTaxoSupra(etat: EtatFiltresAccueil, rang: TaxonRangSupra, nom: string, catalogue: readonly LigneeTaxo[]): Partial<FicheFilterState> {
  const sousLeNoeud = TAXON_RANGS_SUPRA.slice(TAXON_RANGS_SUPRA.indexOf(rang) + 1)
  // Rien à trancher : pas de balayage du catalogue (le panneau d'un nœud rappelle cette fonction à
  // chaque rendu, sur ~10 k lignes).
  if (sousLeNoeud.every((r) => (etat.taxo[r] ?? []).length === 0) && (etat.taxo.groupe ?? []).length === 0) return {}
  const descendants = catalogue.filter((l) => l[rang] === nom)
  if (descendants.length === 0) return {}
  const out: Partial<FicheFilterState> = {}

  for (const r of [...sousLeNoeud].reverse()) {
    const valeurs = (etat.taxo[r] ?? []).filter((v) => descendants.some((l) => l[r] === v))
    if (valeurs.length === 0) continue
    if (valeurs.length === 1) {
      out.taxo = [valeurs[0]]
      out.taxoCol = r
    }
    break
  }

  const groupes = (etat.taxo.groupe ?? []).filter((g) => descendants.some((l) => l.group2_inpn === g))
  if (groupes.length > 0) out.groupe = groupes
  return out
}

/**
 * Les paramètres de fiche hérités de l'état de l'accueil. État sans filtre transmissible : paramètres
 * vides, donc l'adresse canonique nue de la fiche (AC8).
 */
export function accueilVersFiche(etat: EtatFiltresAccueil, cible: CibleFiche): URLSearchParams {
  const partiel: Partial<FicheFilterState> =
    cible.rang === 'espece'
      ? filtresObservation(etat)
      : { ...filtresObservation(etat), ...filtresTaxoSupra(etat, cible.rang, cible.nom, cible.catalogue) }
  return serializeFicheShareState({ ...EMPTY_FICHE_FILTERS, ...partiel })
}

/**
 * Les paramètres hérités d'une provenance : l'adresse de l'accueil Espèce que porte le `?from=` des
 * liens sortants (`hrefAccueilEspeces`, sérialisée depuis le store). Toute autre provenance (fiche,
 * territoire, accueil nu, rien) n'hérite de rien.
 *
 * ⚠️ Relire l'adresse plutôt que recevoir l'état : la provenance EST la sérialisation de l'état
 * (`analyser(serialiser(e)) ≡ e`, story 1), et elle arrive déjà jusqu'à chaque lien. Une adresse
 * repliée sur `/especes` parce que trop longue (`MAX_HREF_ACCUEIL_ESPECES`) n'hérite de rien : le
 * retour ne restaurerait pas non plus ces filtres, la fiche ne prétend pas les avoir reçus.
 */
export function heritageDepuisAccueil(fromHref: string | null | undefined, cible: CibleFiche): URLSearchParams {
  if (!fromHref || !fromHref.startsWith('/especes?')) return new URLSearchParams()
  return accueilVersFiche(analyser(fromHref.slice('/especes?'.length)), cible)
}

/**
 * Côté fiche : l'adresse courante a-t-elle été produite par un lien de l'accueil filtré ? Vrai si elle
 * porte des filtres de fiche ET une provenance `?from=/especes?…` (AC4 : le bouton « Voir toutes les
 * observations »). Un lien « Vue filtrée » partagé, une fiche ouverte depuis un territoire ou depuis
 * l'accueil nu ne l'est pas.
 */
export function heritageRecu(search: string | URLSearchParams): boolean {
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search
  const from = sp.get('from') ?? ''
  return from.startsWith('/especes?') && Object.keys(parseFicheShareState(sp).filters).length > 0
}
