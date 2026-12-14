// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-6-tri-liste` : **l'ordre de la liste de l'accueil Espèce.**
 * Décision F9 du cadrage : « rare » est un tri, pas un filtre à seuil arbitraire.
 *
 * ⛔ Module PUR : ni React, ni store, ni `window`. La liste (`Zone5Especes`) lit ses comparateurs
 * ici, et nulle part ailleurs.
 *
 * Trois règles communes à tous les tris :
 *  - **départage par `cd_ref`** (AC3) : l'ordre est déterministe, donc testable, et les clés de
 *    virtualisation restent stables d'un rendu à l'autre ;
 *  - **valeur absente en dernier**, quel que soit le sens du tri : une espèce non évaluée ne passe
 *    pas devant les menacées, une année inconnue ne passe pas pour la plus ancienne ;
 *  - **les comptes sont ceux que la card montre** (AC4) : sous un filtre d'années, de mois ou de
 *    lieux, la liste reçoit le catalogue SOUS OBSERVATION (story 7, `appliquerSurcouche`), dont les
 *    lignes portent déjà les comptes de la surcouche et d'où les espèces absentes sont retirées.
 *    Les comparateurs lisent donc `nb_obs` et `nb_communes` de la ligne, sans second canal ;
 *    `nb_communes` y vaut `null` hors lieu communal, et va en dernier.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { lrSeverityRank } from '@/lib/especeStatuts'
import { categoriesEspece, type CibleLr } from './filtresStatutsAccueil'
import { filtresCatalogueDisponibles } from './catalogueFiltres'
import { TRIS_ACCUEIL, TRI_ACCUEIL_DEFAUT, type TriAccueil } from './filtresAccueilUrl'
import { comparerNomsAffiches, nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

export interface ContexteTri {
  /** Portée du filtre Liste rouge ACTIF (AC1). Absente : la catégorie de la pilule de la card. */
  lr?: CibleLr | null
}

export type ComparateurEspeces = (a: EspeceCatalogue, b: EspeceCatalogue) => number

/** Libellés du contrôle « Trier par » (AC1), dans l'ordre de `TRIS_ACCUEIL`. */
export const LIBELLE_TRI: Record<TriAccueil, string> = {
  observations: 'Les plus observées',
  communes: 'Les plus localisées',
  derniere_observation: 'Non revues depuis longtemps',
  liste_rouge: 'Les plus menacées',
  alphabetique: 'Ordre alphabétique',
}

/**
 * Les tris que ce catalogue permet, dans l'ordre de `TRIS_ACCUEIL`. ⛔ Sans la colonne des années
 * (VM pas encore rebâtie, `undefined` ≠ `null`, story 3), pas de tri par dernière observation : il
 * rangerait toute la liste par `cd_ref`, en silence, sous un libellé qui promet « non revues ».
 * La gravité Liste rouge, elle, a toujours de quoi trier : la pilule de la card (`lr_categorie`).
 */
export function trisOfferts(catalogue: ReadonlyArray<EspeceCatalogue>): TriAccueil[] {
  const { annees } = filtresCatalogueDisponibles(catalogue)
  return TRIS_ACCUEIL.filter((t) => t !== 'derniere_observation' || annees)
}

/**
 * Le tri que la liste applique (AC2) : celui du store si l'admin active l'entrée `tri` et que le
 * catalogue le permet (`offerts`, tous par défaut), le tri actuel sinon. Un store qui porterait un
 * tri alors que l'admin l'a éteint n'a aucun effet.
 */
export function triEffectif(
  tri: string | null | undefined,
  cles: readonly ArbreFilterKey[] | undefined,
  offerts: readonly TriAccueil[] = TRIS_ACCUEIL
): TriAccueil {
  if (!cles?.includes('tri')) return TRI_ACCUEIL_DEFAUT
  return offerts.find((t) => t === tri) ?? TRI_ACCUEIL_DEFAUT
}

/** Compare deux clés numériques, `null` en dernier dans les deux sens. */
function parCle(a: number | null, b: number | null, sens: 1 | -1): number {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  return sens * (a - b)
}

const ou = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * Le comparateur d'un tri. Construit une fois par état (tri, portée LR), puis passé à
 * `Array.prototype.sort` : chaque comparaison ne fait que lire des clés.
 */
export function comparateurTri(tri: TriAccueil, ctx: ContexteTri = {}): ComparateurEspeces {
  let cle: (e: EspeceCatalogue) => number | null
  let sens: 1 | -1 = 1
  switch (tri) {
    case 'observations':
      // Le catalogue : `nb_obs` falsy gardé à 0, comme le tri historique (aucun `NaN` propagé).
      cle = (e) => e.nb_obs ?? 0
      sens = -1
      break
    case 'communes':
      // ⚠️ Zéro commune rattachée n'est pas « la plus localisée » : la donnée ne dit rien de son
      // emprise (observation sans rattachement communal). Elle va en dernier, comme une absence.
      cle = (e) => {
        const n = ou(e.nb_communes)
        return n !== null && n > 0 ? n : null
      }
      break
    case 'derniere_observation':
      cle = (e) => ou(e.derniere_annee)
      break
    case 'liste_rouge': {
      const cible = ctx.lr ?? null
      // `lrSeverityRank` est l'ordre de gravité unique (`classifyStatuts` le lit aussi) : les
      // catégories de disparition (EX, EW, RE, CR*) passent devant CR, NE et NA après LC.
      cle = cible
        ? (e) => ou(Math.min(...categoriesEspece(e, cible).map(lrSeverityRank)))
        : (e) => (e.lr_categorie ? ou(lrSeverityRank(e.lr_categorie)) : null)
      break
    }
    case 'alphabetique': {
      // Un nom par espèce et par comparateur : `sort` compare chaque ligne O(log n) fois.
      const noms = new WeakMap<EspeceCatalogue, NomAffichable>()
      const nom = (e: EspeceCatalogue): NomAffichable => {
        let n = noms.get(e)
        if (n === undefined) noms.set(e, (n = nomAffiche(e)))
        return n
      }
      return (a, b) => {
        const na = nom(a)
        const nb = nom(b)
        if (na.principal === '') return nb.principal === '' ? a.cd_ref - b.cd_ref : 1
        if (nb.principal === '') return -1
        return comparerNomsAffiches(na, nb) || a.cd_ref - b.cd_ref
      }
    }
  }
  return (a, b) => parCle(cle(a), cle(b), sens) || a.cd_ref - b.cd_ref
}

/**
 * Le nom que la card montre en titre (`resolveEspeceHeader`) : le nom français, surcharge comprise,
 * sinon le latin (série `backlog-noms-fr`, suite « tris »). `principal` vide : aucun nom, en dernier.
 */
function nomAffiche(e: EspeceCatalogue): NomAffichable {
  return nomAffichableTaxon({ rang: 'espece', latin: e.nom_valide?.trim() || '', nomVern: e.nom_vern, cdRef: e.cd_ref })
}

/** Le tri actuel, celui d'avant la story : le défaut de la liste et des ajouts par ancien nom. */
export const COMPARATEUR_PAR_DEFAUT: ComparateurEspeces = comparateurTri(TRI_ACCUEIL_DEFAUT)
