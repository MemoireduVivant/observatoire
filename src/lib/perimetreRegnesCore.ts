// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Périmètre taxonomique de l'instance — quels RÈGNES l'observatoire expose.
 * Story `backlog-perimetre-regnes-admin`. NOYAU **PUR** (aucun `pool`) : il est
 * consommé par l'écran admin, un Client Component. Le résolveur serveur qui lit
 * `admin_config` vit dans `perimetreRegnes.ts` — même discipline que
 * `betaFlags.ts` vs `betaFeatures.ts`, `shareConfig.ts`, `layersConfig.ts`.
 *
 * ── Pourquoi cette clé existe ────────────────────────────────────────────────
 * Une instance en service est un observatoire **faune**, et sa base porte
 * pourtant 15 observations non animales (6 taxons Plantae / 12 obs, 2 Fungi /
 * 3 obs — mesuré le 2026-08-04 sur `observatoire_commune`). Elles suffisaient à
 * ouvrir dans l'arbre du vivant une branche « Plantes → Embranchement non
 * renseigné » : TaxRef ne dénormalise PAS `phylum` pour les plantes vasculaires
 * (44 213 / 49 589 taxons Plantae valides sans phylum = 89,2 %, contre 0,0 %
 * chez Animalia), et ce trou ne se comble pas — `Tracheophyta` y est un CLADE,
 * placé SOUS `Equisetopsida`, l'inverse de la hiérarchie de Wikipédia.
 *
 * ⚠️ **PRÉSENCE = exposé, LISTE VIDE = tout exposé.** L'inverse du contrat de
 * `share_config.tabs` (où `[]` rend zéro onglet), et c'est **voulu** : ici la
 * liste vide est l'état d'une instance qui n'a jamais rien réglé, pas un choix
 * d'admin. Un `[]` qui viderait l'observatoire serait le pire défaut possible.
 * L'écran admin ne propose donc jamais « tout décocher » comme un réglage utile.
 *
 * ⚠️ **JAMAIS de règne codé en dur.** Le même code source sert des
 * instances où la flore est le cœur du sujet. `'Animalia'` n'apparaît nulle
 * part dans le noyau : c'est une valeur que le tenant écrit dans SA base.
 *
 * ⚠️ **`fail-open` ici = « ne throw jamais », repli sur le STATU QUO (tout
 * passe)** — ni sur OFF (`resolveBetaFeatures`), ni sur le permissif d'un autre
 * axe (`getAppMode` ⇒ `'dual'`). Une valeur illisible rend l'observatoire
 * d'avant le réglage. Un périmètre qu'on ne sait pas lire ne doit jamais effacer
 * la base : c'est la seule direction de repli qui ne fait pas disparaître des
 * données publiques sur un hoquet DB.
 *
 * ⚠️ La casse est celle de TaxRef (`Animalia`, `Plantae`, `Fungi`, `Chromista`…),
 * comparée **exactement** : aucune normalisation, la base est la référence. Les
 * valeurs proposées à l'admin sont d'ailleurs lues DANS sa base, jamais devinées.
 */

/** Forme stockée sous `admin_config['perimetre_regnes']`. */
export interface PerimetreRegnes {
  /** Règnes exposés, dans l'ordre d'écriture. VIDE = aucun filtre (défaut). */
  regnes: readonly string[]
}

/** Défaut : périmètre libre. Aucune ligne DB requise, zéro migration. */
export const PERIMETRE_REGNES_DEFAUT: PerimetreRegnes = { regnes: [] }

/**
 * Un règne présent dans la base du tenant, avec de quoi décider en connaissance
 * de cause. Type déclaré ICI (noyau pur) et non près de la requête qui le
 * remplit : l'écran admin est un Client Component, et un type qui vivrait dans
 * le module serveur ne serait importable que par `import type` — une contrainte
 * qu'un refactor casse sans bruit (l'import de valeur tirerait `pool` dans le
 * bundle navigateur).
 */
export interface RegnePresent {
  regne: string
  nbTaxons: number
  nbEspeces: number
  nbObs: number
}

/**
 * Normalise une valeur brute de `admin_config` en périmètre exploitable.
 * Tolère `null`, un objet mal formé, des entrées non-`string`, des doublons et
 * des blancs — tout ce qui n'est pas lisible retombe sur « aucun filtre ».
 */
export function resolvePerimetreRegnes(raw: unknown): PerimetreRegnes {
  if (!raw || typeof raw !== 'object') return PERIMETRE_REGNES_DEFAUT
  const brut = (raw as { regnes?: unknown }).regnes
  if (!Array.isArray(brut)) return PERIMETRE_REGNES_DEFAUT
  const vus = new Set<string>()
  for (const v of brut) {
    if (typeof v !== 'string') continue
    const t = v.trim()
    if (t) vus.add(t)
  }
  return { regnes: [...vus] }
}

/** Le périmètre est-il restreint ? (sinon : tout passe, aucun SQL n'est modifié) */
export function estPerimetreRestreint(p: PerimetreRegnes): boolean {
  return p.regnes.length > 0
}

/**
 * Ce règne est-il exposé ? Un taxon SANS règne (`null` / `''` — `Biota` et 2
 * autres dans TaxRef) passe quand le périmètre est libre, et est EXCLU dès qu'il
 * est posé : une instance qui déclare ses règnes ne veut pas d'un taxon hors règne.
 */
export function estRegneInclus(regne: string | null | undefined, p: PerimetreRegnes): boolean {
  if (!estPerimetreRestreint(p)) return true
  return !!regne && p.regnes.includes(regne)
}

/**
 * Fragment SQL à coller dans un `WHERE` déjà ouvert, pour une requête qui a
 * DÉJÀ la colonne `regne` (VMs `observatoire_*`, ou double jointure TaxRef).
 *
 * @param alias  alias portant `regne` — TOUJOURS le taxon de RÉFÉRENCE (`tref`)
 *               quand la source est `taxref` : un synonyme pur n'a pas ses
 *               colonnes taxonomiques renseignées (`docs/sql-geonature.md`).
 * @param numeroParam numéro du prochain `$N` libre chez l'appelant.
 *
 * Périmètre libre ⇒ `clause` et `params` VIDES : le SQL reste **byte-identique**
 * à celui d'avant la story, aucun plan d'exécution touché sur les instances non
 * restreintes. La liste part en paramètre positionnel (`$N::text[]`), jamais
 * concaténée (`docs/sql-geonature.md`) ; seul l'`alias`, constante
 * serveur du call-site, est interpolé.
 */
export function sqlFiltreRegne(
  alias: string,
  numeroParam: number,
  p: PerimetreRegnes,
): { clause: string; params: unknown[] } {
  if (!estPerimetreRestreint(p)) return { clause: '', params: [] }
  return {
    clause: ` AND ${alias}.regne = ANY($${numeroParam}::text[])`,
    params: [[...p.regnes]],
  }
}

/** Alias internes du bloc de jointure — préfixés pour ne heurter aucun alias
 *  existant des call-sites (`s`, `t`, `tref`, `m`, `a`, `cas`…). */
const ALIAS_SAISI = 'pr_t'
const ALIAS_REF = 'pr_tref'

/**
 * Variante pour les requêtes sur les observations qui n'ont **pas déjà**
 * la double jointure TaxRef (le calendrier d'une zone en métrique `obs` n'en
 * a aucune ; en métrique `especes` il n'a que le `cd_nom` saisi).
 *
 * Les deux jointures sont 1:1 (`cd_nom` est la PK de `taxonomie.taxref`) : la
 * cardinalité de la requête hôte est **inchangée**, un `COUNT(*)` reste le même.
 * Elles ne sont ajoutées que si le périmètre est posé.
 */
export function sqlPerimetreRegne(
  numeroParam: number,
  p: PerimetreRegnes,
  aliasSynthese = 's',
): { joins: string; clause: string; params: unknown[] } {
  if (!estPerimetreRestreint(p)) return { joins: '', clause: '', params: [] }
  return {
    joins:
      `JOIN taxonomie.taxref ${ALIAS_SAISI} ON ${ALIAS_SAISI}.cd_nom = ${aliasSynthese}.cd_nom\n` +
      `      JOIN taxonomie.taxref ${ALIAS_REF} ON ${ALIAS_REF}.cd_nom = ${ALIAS_SAISI}.cd_ref`,
    clause: ` AND ${ALIAS_REF}.regne = ANY($${numeroParam}::text[])`,
    params: [[...p.regnes]],
  }
}
