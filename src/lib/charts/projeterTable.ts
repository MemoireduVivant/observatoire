// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `projeterTable` : le projecteur PUR « props de présentation → table », commun à la fiche et au
 * territoire (story `backlog-vue-tableau-1`, D-VT3 ; prolonge ADR-19-03 de l'Epic 19).
 *
 * Il lit les **props que la présentation reçoit** (la même source que les pixels) et les met en
 * forme selon le contrat de colonnes C1 à C9 (`docs/tables/contrat-vue-tableau.md`) :
 *  - C1 : forme longue, une ligne par marque dessinée (barres empilées, heatmap) ;
 *  - C2 : dimensions du plus général au plus fin, puis le temps, puis la mesure dessinée, puis les annexes ;
 *  - C3 : en-têtes nommés par la mesure ({@link LIBELLE_MESURE}) ou la dimension, jamais « Valeur » ;
 *  - C4 : un taxon porte son nom français, colonne « Nom français » (série `backlog-noms-fr`, story 4) :
 *    une espèce par `nomAffichableTaxon` (« Nom scientifique » et « Nom vernaculaire » restent), un rang
 *    supra par `nomAffichableValeur` à côté de sa valeur latine ;
 *  - C5 : un mois s'écrit en toutes lettres, précédé de son numéro (jamais le libellé d'axe) ;
 *  - C6 : aucune cellule vide, « Non renseigné ».
 *
 * ANCRAGE FAMILLE, ZÉRO branche par clé de stat (garde `projeterTable.sansBrancheParCle.test.ts`) :
 * un `switch` sur la famille de présentation, un `case` par valeur de l'ensemble fermé
 * `FICHE_TABLE_PRESENTATION_KINDS`. Ce qui est propre à une stat (mesure, dimension, ancêtres)
 * arrive par le {@link ContexteTable}, que fournit le descripteur `table` du registre.
 *
 * `null` ⇒ famille non projetable, ou props vides ou dégénérées ⇒ pas d'option Tableau.
 *
 * Module PUR : aucun import React, store, DB ou réseau ; aucun `Blob` ni téléchargement (la
 * sérialisation CSV vit dans `@/utils/chartDataExport`, C9 : table = CSV = PDF).
 */
import type { ChartTableData } from '@/utils/chartDataExport'
import { MOIS_COURTS, MOIS_LONGS } from '@/lib/moisLibelles'
import { RANG_LIBELLE, TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import { nomAffichableValeur, nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'
import { COLONNE_GRAIN_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import { regrouperAutres } from '@/lib/charts/regroupementAutres'

/* ------------------------------------------------------------------ */
/* Contrat                                                             */
/* ------------------------------------------------------------------ */

/** Mesure qu'une table peut porter (D1-2). La mesure DESSINÉE vient en premier (C2). */
export type MesureTable =
  | 'nb_obs'
  | 'nb_especes'
  | 'part_pct'
  | 'rang'
  | 'nb_annees'
  | 'nb_mois'
  | 'nb_statuts'
  | 'taux_pct'
  | 'nb_nouvelles_especes'
  | 'nb_especes_cumule'

/** En-tête de chaque mesure, avec son unité (C3). */
export const LIBELLE_MESURE: Record<MesureTable, string> = {
  nb_obs: "Nb d'observations",
  nb_especes: "Nb d'espèces",
  part_pct: 'Part (%)',
  rang: 'Rang',
  nb_annees: "Nb d'années",
  nb_mois: 'Nb de mois',
  nb_statuts: 'Nb de statuts',
  taux_pct: 'Taux (%)',
  nb_nouvelles_especes: 'Nb de nouvelles espèces',
  nb_especes_cumule: "Nb cumulé d'espèces",
}

/** Une colonne ancêtre (C2) : le nom du niveau et sa valeur. */
export interface ColonneAncetre {
  libelle: string
  valeur: string
}

/** Ce qu'une stat dit d'elle-même au projecteur (D1-2). */
export interface ContexteTable {
  /** La mesure DESSINÉE (C2, C3). */
  mesure: MesureTable
  /** Mesures lues dans les props si présentes, après la mesure dessinée (C2). */
  mesuresAnnexes?: MesureTable[]
  /** Libellé de la colonne des catégories (« Sous-groupe », « Famille », « Catégorie UICN »…). */
  dimension?: string
  /** Libellé de la seconde dimension d'un flux (sankey, chord) : la cible du lien. */
  dimensionCible?: string
  /** Colonnes ancêtres (C2), du plus général au plus fin, en tête de chaque ligne. */
  ancetres?: ColonneAncetre[]
  /** Niveau affiché, pour la ligne de contexte au-dessus de la table (C7, story 2). */
  niveauAffiche?: string
  /**
   * Seuil du pliage « Autres » que le graphique applique (camembert, `regroupementAutres.ts`,
   * D4-3) : la table plie comme lui. Absent : aucun pliage.
   */
  regroupementAutres?: number
  /** Ce que la table dit d'elle-même dans sa ligne de contexte (C7), comme un top 10. */
  note?: string
}

/** Cellule vide interdite (C6). */
export const NON_RENSEIGNE = 'Non renseigné'

/** Contexte appliqué quand l'appelant n'en fournit aucun. */
const CONTEXTE_PAR_DEFAUT: ContexteTable = { mesure: 'nb_obs' }

/** Dimension par défaut d'une famille sans `dimension` au contexte : neutre, jamais « Série ». */
const DIMENSION_PAR_DEFAUT = 'Catégorie'

/* ------------------------------------------------------------------ */
/* Mois (C5)                                                           */
/* ------------------------------------------------------------------ */

/**
 * Numéro (1 à 12) d'un mois donné par son libellé long, son libellé court ou son numéro ;
 * `null` sinon. Lit `MOIS_LONGS` et `MOIS_COURTS`, n'en recopie aucune (garde `moisLibellesCablage`).
 */
export function numeroMois(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 1 && v <= 12 ? v : null
  if (typeof v !== 'string') return null
  const longs: readonly string[] = MOIS_LONGS
  const courts: readonly string[] = MOIS_COURTS
  const i = longs.indexOf(v) >= 0 ? longs.indexOf(v) : courts.indexOf(v)
  return i >= 0 ? i + 1 : null
}

/** Les deux cellules d'un mois : numéro, puis nom en toutes lettres. */
function cellulesMois(n: number): [number, string] {
  return [n, MOIS_LONGS[n - 1]]
}

/* ------------------------------------------------------------------ */
/* Lecteurs défensifs (props: unknown, objet React `el.props`)         */
/* ------------------------------------------------------------------ */

type Rec = Record<string, unknown>
type Cellule = string | number

function asRec(v: unknown): Rec {
  return v && typeof v === 'object' ? (v as Rec) : {}
}
function asArray(v: unknown): Rec[] | null {
  return Array.isArray(v) && v.length > 0 && v.every((e) => e !== null && typeof e === 'object') ? (v as Rec[]) : null
}
function estNombre(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}
function num(v: unknown): number {
  return estNombre(v) ? v : 0
}
/** Valeur de mesure : le nombre s'il existe, « Non renseigné » sinon (C6, absent ≠ 0). */
function valeur(v: unknown): Cellule {
  return estNombre(v) ? v : NON_RENSEIGNE
}
function str(v: unknown): string {
  return v == null ? '' : String(v)
}
function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str) : []
}
function libelle(m: MesureTable): string {
  return LIBELLE_MESURE[m]
}

/** Garde de retour : pas de ligne ⇒ `null` ; toute cellule texte vide devient « Non renseigné » (C6). */
function table(headers: string[], rows: Cellule[][]): ChartTableData | null {
  if (rows.length === 0) return null
  return {
    headers,
    rows: rows.map((r) => r.map((c) => (typeof c === 'string' && c.trim() === '' ? NON_RENSEIGNE : c))),
  }
}

/* ------------------------------------------------------------------ */
/* Noms français (C4, série `backlog-noms-fr`, story 4, D4-3)          */
/* ------------------------------------------------------------------ */

/** En-tête de la colonne du nom français d'un taxon (C3, C4). */
export const NOM_FRANCAIS = 'Nom français'

/** Le rang d'une dimension nommée par son rang (`RANG_LIBELLE` : « Classe », « Famille »…). */
const RANG_DE_DIMENSION: ReadonlyMap<string, TaxonRangSupra> = new Map(TAXON_RANGS_SUPRA.map((r) => [RANG_LIBELLE[r], r]))

/**
 * La dimension des graphiques de la fiche dont le rang suit le drill (sous-groupe INPN, ordre,
 * famille…) : le projecteur ne connaît pas ce rang.
 */
const DIMENSION_TAXON = 'Taxon'

/** Le nom français d'une valeur supra, ou `null` : jamais le latin recopié (D-N1). */
function nomFrancaisSupra(valeur: string, rang: TaxonRangSupra | null): string | null {
  const nom = nomAffichableValeur(valeur, rang)
  return nom.secondaire === null ? null : nom.principal
}

/** Remplit la cellule « Nom français » d'une valeur de dimension. */
type NommerValeur = (valeur: string) => string

/**
 * La colonne « Nom français » d'une dimension supra (C4) : la fonction qui remplit sa cellule depuis
 * la valeur ÉCRITE dans la colonne de la dimension (le latin, D-N2), ou `null` sans colonne.
 *  - dimension nommée par son rang (`RANG_LIBELLE`) : la colonne est toujours là, « Non renseigné »
 *    pour une valeur sans nom français (C6), comme dans le tabulateur d'arbre ;
 *  - « Taxon » (fiche) : le rang suit le drill et un sous-groupe INPN est déjà français ; la colonne
 *    n'apparaît que si une valeur au moins a un nom français ;
 *  - toute autre dimension (groupe INPN, catégorie UICN, statut, axe, territoire) : aucune colonne.
 * La colonne suit immédiatement celle qu'elle nomme (C2 : elle appartient aux dimensions).
 */
function colonneNomFrancais(dimension: string | undefined, valeurs: readonly string[]): NommerValeur | null {
  if (dimension === undefined) return null
  const rang = RANG_DE_DIMENSION.get(dimension)
  if (rang !== undefined) return (v) => nomFrancaisSupra(v, rang) ?? NON_RENSEIGNE
  if (dimension !== DIMENSION_TAXON || !valeurs.some((v) => nomFrancaisSupra(v, null) !== null)) return null
  return (v) => nomFrancaisSupra(v, null) ?? NON_RENSEIGNE
}

/** La cellule « Nom français » d'une valeur, si la colonne existe (à étaler dans la ligne). */
function celluleNom(nommer: NommerValeur | null, valeur: string): Cellule[] {
  return nommer ? [nommer(valeur)] : []
}

/** L'en-tête « Nom français », si la colonne existe (à étaler dans les en-têtes). */
function enteteNom(nommer: NommerValeur | null): string[] {
  return nommer ? [NOM_FRANCAIS] : []
}

/**
 * Le `nom_vern` TaxRef d'une espèce, tel quel (D-N12 : la donnée brute), `''` quand la marque n'en
 * a pas : un constructeur qui replie l'absence sur le latin ou le `cd_ref` (`topEspeces`) ne fabrique
 * pas un nom vernaculaire, et la table ne montre jamais le latin dans deux colonnes (D-N1).
 */
function nomVernBrut(nomVern: unknown, latin: string, cdRef: unknown): string {
  const v = str(nomVern).trim()
  return v === '' || v === latin.trim() || v === str(cdRef) ? '' : str(nomVern)
}

/**
 * Le nom français d'une espèce (C4) : `nomFrancaisOuNull` (la surcharge éditoriale de `noms-fr.tsv`
 * par `cd_ref`, sinon le premier nom TaxRef), « Non renseigné » sans nom.
 */
function nomFrancaisDeLEspece(latin: string, nomVern: string, cdRef: unknown): string {
  return nomFrancaisOuNull({ latin, nomVern, cdRef }) ?? NON_RENSEIGNE
}

/** Champ d'index d'une barre qui porte l'année. */
function estChampAnnee(field: string): boolean {
  return field === 'year' || field === 'année'
}

/** Libellé d'index de barre : `year`/`année` → « Année », sinon le nom de champ tel quel. */
function indexLabel(field: string): string {
  return estChampAnnee(field) ? 'Année' : field
}

/** Cellule d'index : une année s'écrit en nombre (tri numérique, comme les familles `line` et `bump`). */
function celluleIndex(field: string, v: unknown): Cellule {
  return estChampAnnee(field) && /^\d+$/.test(str(v)) ? Number(v) : str(v)
}

/* ------------------------------------------------------------------ */
/* Projecteurs par famille                                             */
/* ------------------------------------------------------------------ */

/**
 * Barres indexées : `data` (ou `points`) = `[{ <index>, …keys }]` + `keys?`. Mono-série : une
 * ligne par barre, zéros compris (l'année est sur l'axe). Empilées : forme longue
 * `[Année, <dimension>, <mesure>]`, une ligne par segment DESSINÉ, sans les zéros de remplissage
 * (C1, piège GroupsEvolutionStream), dans l'ordre du graphique (année, puis ordre d'empilement).
 *
 * Barres par niveau taxonomique (story `backlog-vue-tableau-5`) : `ancetres: { <clé>: [{ libelle,
 * valeur }] }` porte les ancêtres de chaque série, en colonnes de tête (C2) ; la forme longue tient
 * alors même avec une seule série (la colonne du niveau ne disparaît pas).
 */
function projectBar(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data) ?? asArray(props.points)
  if (!data) return null
  const first = data[0]
  const keys = strArray(props.keys).length
    ? strArray(props.keys)
    : Object.keys(first).filter((k) => typeof first[k] === 'number')
  const indexFields = Object.keys(first).filter((k) => !keys.includes(k))
  if (keys.length === 0 || indexFields.length === 0) return null
  const index = (d: Rec) => indexFields.map((f) => celluleIndex(f, d[f]))
  const parNiveau = props.ancetres !== null && typeof props.ancetres === 'object' && !Array.isArray(props.ancetres)

  if (keys.length === 1 && !parNiveau) {
    return table(
      [...indexFields.map(indexLabel), libelle(ctx.mesure)],
      data.map((d) => [...index(d), valeur(d[keys[0]])]),
    )
  }
  const ancetresParCle = asRec(props.ancetres)
  const ancetresDeCle = (k: string) => ancetresDe({ ancetres: ancetresParCle[k] })
  // Colonnes lues sur la première série qui porte des ancêtres.
  const colonnesAncetres = (keys.map(ancetresDeCle).find((a) => a.length > 0) ?? []).map((a) => a.libelle)
  const nommer = colonneNomFrancais(ctx.dimension, keys)
  const rows: Cellule[][] = []
  for (const d of data) {
    for (const k of keys) {
      const v = d[k]
      if (!estNombre(v) || v === 0) continue
      const ancetres = ancetresDeCle(k)
      rows.push([
        ...colonnesAncetres.map((l) => ancetres.find((a) => a.libelle === l)?.valeur ?? NON_RENSEIGNE),
        ...index(d),
        k,
        ...celluleNom(nommer, k),
        v,
      ])
    }
  }
  return table(
    [...colonnesAncetres, ...indexFields.map(indexLabel), ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), libelle(ctx.mesure)],
    rows,
  )
}

/** Barre catégorielle (RedListBar) : `data: [{ id, category, value }]`. */
function projectRedListBar(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data)
  if (!data) return null
  return table(
    [ctx.dimension ?? DIMENSION_PAR_DEFAUT, libelle(ctx.mesure)],
    data.map((d) => [str(d.category ?? d.id), valeur(d.value)]),
  )
}

/**
 * Top espèces (TopEspecesBar) : `bars: [{ cdRef, nomVern, nomValide, groupe, nbObs, grainDiffusion? }]`,
 * dans l'ordre du graphique (#1 en tête). Le nom vernaculaire (la liste TaxRef) et le nom
 * scientifique, puis le nom français de l'espèce (C4) ; la colonne de grain de diffusion quand les
 * barres le portent (série `backlog-sensibilite`, story 7). Une barre sans nom vernaculaire (le
 * constructeur y replie le latin) laisse la colonne vide : le latin n'est jamais écrit deux fois.
 */
function projectTopEspeces(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const bars = asArray(props.bars)
  if (!bars) return null
  const avecGrain = bars.some((b) => typeof b.grainDiffusion === 'string')
  return table(
    ['Nom vernaculaire', 'Nom scientifique', NOM_FRANCAIS, ctx.dimension ?? 'Groupe', libelle(ctx.mesure), ...(avecGrain ? [COLONNE_GRAIN_DIFFUSION] : [])],
    bars.map((b) => {
      const latin = str(b.nomValide)
      const vern = nomVernBrut(b.nomVern, latin, b.cdRef)
      return [vern, latin, nomFrancaisDeLEspece(latin, vern, b.cdRef), str(b.groupe), valeur(b.nbObs), ...(avecGrain ? [str(b.grainDiffusion)] : [])]
    }),
  )
}

/**
 * Séries x/y : PhenoLine et RadialBar (`data: [{ id, data: [{x,y}] }]`), AccumulationCurve
 * (`data: [{x,y}]` plat), EffortRichesseLine (`series: [{ id, data: [{an_obs, value}] }]`).
 *
 * Axe : x numérique ⇒ « Année » ; x tous mois (long, court) ⇒ « N° du mois », « Mois » (C5) ;
 * sinon la dimension. Séries :
 *  - une seule ⇒ une colonne, la mesure dessinée ;
 *  - autant que `[mesure, …mesuresAnnexes]` ⇒ ce sont des MESURES : une colonne chacune, dans
 *    l'ordre des séries (effort/richesse) ; une valeur absente ⇒ « Non renseigné » ;
 *  - sinon ⇒ ce sont des CATÉGORIES : forme longue `[<dimension>, <axe>, <mesure>]` (C1).
 */
function projectSeriesXY(props: Rec, ctx: ContexteTable): ChartTableData | null {
  let series: Rec[] | null = null
  if (Array.isArray(props.series)) {
    series = props.series as Rec[]
  } else if (Array.isArray(props.data)) {
    const data = props.data as Rec[]
    series = data.length > 0 && data[0] !== null && typeof data[0] === 'object' && 'data' in data[0] ? data : [{ id: str(props.serieId), data }]
  }
  if (!series || series.length === 0) return null

  const points = (s: Rec) => (Array.isArray(s.data) ? (s.data as Rec[]) : [])
  const xDe = (p: Rec) => p.x ?? p.an_obs
  const tousX = series.flatMap((s) => points(s).map(xDe))
  if (tousX.length === 0) return null

  const enAnnees = tousX.every((x) => typeof x === 'number')
  const enMois = !enAnnees && tousX.every((x) => typeof x === 'string' && numeroMois(x) !== null)
  const axeEntetes = enAnnees ? ['Année'] : enMois ? ['N° du mois', 'Mois'] : [ctx.dimension ?? DIMENSION_PAR_DEFAUT]
  const axeCellules = (x: unknown): Cellule[] =>
    enAnnees ? [num(x)] : enMois ? cellulesMois(numeroMois(x)!) : [str(x)]

  const mesures = [ctx.mesure, ...(ctx.mesuresAnnexes ?? [])]
  if (series.length === 1 || series.length === mesures.length) {
    const xOrdre: unknown[] = []
    const vus = new Set<string>()
    const cellules = new Map<string, Map<number, number>>()
    series.forEach((s, i) => {
      for (const p of points(s)) {
        const x = xDe(p)
        const cle = str(x)
        if (!vus.has(cle)) {
          vus.add(cle)
          xOrdre.push(x)
          cellules.set(cle, new Map())
        }
        const v = p.y ?? p.value
        if (estNombre(v)) cellules.get(cle)!.set(i, v)
      }
    })
    const entetes = series.length === 1 ? [libelle(ctx.mesure)] : mesures.map(libelle)
    return table(
      [...axeEntetes, ...entetes],
      xOrdre.map((x) => [
        ...axeCellules(x),
        ...series!.map((_, i) => valeur(cellules.get(str(x))!.get(i))),
      ]),
    )
  }

  const rows: Cellule[][] = []
  for (const s of series) {
    for (const p of points(s)) rows.push([str(s.id), ...axeCellules(xDe(p)), valeur(p.y ?? p.value)])
  }
  return table([ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...axeEntetes, libelle(ctx.mesure)], rows)
}

/**
 * Ancêtres portés par une marque (`ancetres: [{ libelle, valeur }]`), C2 ; aucun si absents. Une
 * marque « Autres » (`membres`) prend la valeur commune de ses membres, « Regroupé » s'ils diffèrent.
 */
function ancetresDe(d: Rec): ColonneAncetre[] {
  if (Array.isArray(d.membres)) {
    const parMembre = (d.membres as Rec[]).map(ancetresDe)
    return (parMembre[0] ?? []).map(({ libelle: l }) => {
      const valeurs = new Set(parMembre.map((a) => a.find((x) => x.libelle === l)?.valeur ?? NON_RENSEIGNE))
      return { libelle: l, valeur: valeurs.size === 1 ? [...valeurs][0] : REGROUPE }
    })
  }
  return Array.isArray(d.ancetres)
    ? (d.ancetres as unknown[]).filter((a): a is Rec => !!a && typeof a === 'object').map((a) => ({ libelle: str(a.libelle), valeur: str(a.valeur) }))
    : []
}

/** Pourcentage arrondi au dixième. */
function pourcentage(part: number, total: number): number {
  return Math.round((part / total) * 1000) / 10
}

/**
 * Secteurs / bulles (PieGroupes `data`, GroupBubble `bubbles`) : `[{ id, value, label?, ancetres?,
 * nbEspeces? }]`. Colonnes : les ancêtres que portent les marques (C2), la dimension, la mesure
 * dessinée, puis les annexes : `part_pct` calculée sur le total dessiné, les autres lues sur la
 * marque (`nbEspeces`). Avec `regroupementAutres` au contexte, les marques se plient en « Autres »
 * comme dans le graphique (D4-3).
 */
function projectPie(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const brut = asArray(props.data) ?? asArray(props.bubbles)
  if (!brut) return null
  const data: Rec[] = ctx.regroupementAutres === undefined
    ? brut
    : regrouperAutres(brut.map((d) => ({ ...d, id: str(d.id), value: num(d.value) })), ctx.regroupementAutres) as unknown as Rec[]
  const annexes = ctx.mesuresAnnexes ?? []
  const total = data.reduce((s, d) => s + num(d.value), 0)
  // Colonnes lues sur la première marque qui porte des ancêtres (une marque sans ancêtres ne les fait pas disparaître).
  const colonnesAncetres = (data.map(ancetresDe).find((a) => a.length > 0) ?? []).map((a) => a.libelle)
  const annexe = (d: Rec, m: MesureTable): Cellule => {
    if (m === 'part_pct') return estNombre(d.value) && total > 0 ? pourcentage(d.value, total) : NON_RENSEIGNE
    const champ = CHAMP_MESURE_NOEUD[m]
    return champ ? valeur(d[champ]) : NON_RENSEIGNE
  }
  const categorie = (d: Rec) => str(d.label ?? d.id)
  const nommer = colonneNomFrancais(ctx.dimension, data.map(categorie))
  return table(
    [...colonnesAncetres, ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), libelle(ctx.mesure), ...annexes.map(libelle)],
    data.map((d) => {
      const ancetres = ancetresDe(d)
      return [
        ...colonnesAncetres.map((l) => ancetres.find((a) => a.libelle === l)?.valeur ?? NON_RENSEIGNE),
        categorie(d),
        ...celluleNom(nommer, categorie(d)),
        valeur(d.value),
        ...annexes.map((m) => annexe(d, m)),
      ]
    }),
  )
}

/**
 * Waffle (`data: [{ id, label, value }]` + `total?`) : `id` = libellé propre (sans le « (N) » de
 * `label`). Annexe `part_pct` : la part de la catégorie dans le total DESSINÉ (`total`, sinon la
 * somme des cellules), au dixième (story `backlog-vue-tableau-7`, D7-2).
 */
function projectWaffle(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data)
  if (!data) return null
  const annexes = ctx.mesuresAnnexes ?? []
  const total = estNombre(props.total) && props.total > 0 ? props.total : data.reduce((s, d) => s + num(d.value), 0)
  const annexe = (d: Rec, m: MesureTable): Cellule =>
    m === 'part_pct' && estNombre(d.value) && total > 0 ? pourcentage(d.value, total) : NON_RENSEIGNE
  return table(
    [ctx.dimension ?? DIMENSION_PAR_DEFAUT, libelle(ctx.mesure), ...annexes.map(libelle)],
    data.map((d) => [str(d.id ?? d.label), valeur(d.value), ...annexes.map((m) => annexe(d, m))]),
  )
}

/** Entonnoir (`data: FunnelData`, 4 périodes). `metricType` des props prime sur le contexte. */
function projectFunnel(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const d = props.data
  if (!d || typeof d !== 'object') return null
  const f = d as Rec
  const mesure: MesureTable =
    props.metricType === 'especes' ? 'nb_especes' : props.metricType === 'observations' ? 'nb_obs' : ctx.mesure
  const rows: Cellule[][] = [
    ['Total historique', valeur(f.total_historique)],
    ['Depuis 10 ans', valeur(f.depuis_10_ans)],
    ['Depuis 5 ans', valeur(f.depuis_5_ans)],
    ['Cette année', valeur(f.cette_annee)],
  ]
  if (rows.every((r) => r[1] === 0 || r[1] === NON_RENSEIGNE)) return null
  return table(['Période', libelle(mesure)], rows)
}

/**
 * Radar (`data: [{ axe, …familles }]` NORMALISÉ + `keys` + `rawValuesByKey` brut + `axisLabels`).
 * Valeurs BRUTES (le chiffre exact derrière le polygone), repli sur la valeur dessinée. Forme
 * inchangée jusqu'à la story 7 (axes de métriques hétérogènes).
 *
 * Les séries sont des COLONNES (une famille par colonne, radar de la fiche) : leurs en-têtes sont les
 * valeurs latines (D-N2), sans nom français (C4) ; il vit dans l'infobulle et la légende du radar.
 */
function projectRadar(props: Rec): ChartTableData | null {
  const data = asArray(props.data)
  const keys = strArray(props.keys)
  if (!data || keys.length === 0) return null
  const raw = asRec(props.rawValuesByKey)
  const axisLabels = asRec(props.axisLabels)
  return table(
    ['Axe', ...keys],
    data.map((d) => {
      const axe = str(d.axe)
      return [
        str(axisLabels[axe] ?? axe).replace(/\n/g, ' '),
        ...keys.map((k) => valeur(asRec(raw[k])[axe] ?? d[k])),
      ]
    }),
  )
}

/**
 * Marimekko (`data: [{ id, thickness, <catégorie>: n… }]` + `categories` + `ancetres?: { <id>: [{
 * libelle, valeur }] }`, story `backlog-vue-tableau-7`, D7-2) : forme longue, une ligne par CELLULE
 * non vide, colonne après colonne et dans l'ordre des catégories (C1, C8). Les ancêtres de la
 * colonne en tête (C2), puis la dimension, la catégorie, la mesure ; l'annexe `part_pct` est la
 * part de la cellule dans SA colonne (`thickness`), la hauteur que le graphique dessine.
 */
function projectMarimekko(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data)
  const categories = strArray(props.categories)
  if (!data || categories.length === 0) return null
  const ancetresParCle = asRec(props.ancetres)
  const ancetresDeCle = (k: string) => ancetresDe({ ancetres: ancetresParCle[k] })
  const colonnesAncetres = (data.map((d) => ancetresDeCle(str(d.id))).find((a) => a.length > 0) ?? []).map((a) => a.libelle)
  const annexes = ctx.mesuresAnnexes ?? []
  const nommer = colonneNomFrancais(ctx.dimension, data.map((d) => str(d.id)))
  const rows: Cellule[][] = []
  for (const d of data) {
    const ancetres = ancetresDeCle(str(d.id))
    for (const cat of categories) {
      const v = d[cat]
      if (!estNombre(v) || v === 0) continue
      rows.push([
        ...colonnesAncetres.map((l) => ancetres.find((a) => a.libelle === l)?.valeur ?? NON_RENSEIGNE),
        str(d.id),
        ...celluleNom(nommer, str(d.id)),
        cat,
        v,
        ...annexes.map((m) => (m === 'part_pct' && estNombre(d.thickness) && d.thickness > 0 ? pourcentage(v, d.thickness) : NON_RENSEIGNE)),
      ])
    }
  }
  return table(
    [...colonnesAncetres, ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), ctx.dimensionCible ?? 'Catégorie', libelle(ctx.mesure), ...annexes.map(libelle)],
    rows,
  )
}

/**
 * Coordonnées parallèles (`data: [{ id, _raw: { … } }]` + `axes: [{ champ, mesure }]`, story
 * `backlog-vue-tableau-7`, D7-2) : une ligne par ligne dessinée, la dimension puis une colonne par
 * axe, dans l'ordre des axes. Les valeurs sont BRUTES (`_raw[champ]`), jamais la normalisation
 * min-max du dessin ; l'en-tête de chaque axe est sa mesure (C3).
 */
function projectParallel(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data)
  const axes = asArray(props.axes)
  if (!data || !axes) return null
  const mesures = axes.map((a) => str(a.mesure) as MesureTable).filter((m) => Object.hasOwn(LIBELLE_MESURE, m))
  if (mesures.length !== axes.length) return null
  const nommer = colonneNomFrancais(ctx.dimension, data.map((d) => str(d.id)))
  return table(
    [ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), ...mesures.map(libelle)],
    data.map((d) => [str(d.id), ...celluleNom(nommer, str(d.id)), ...axes.map((a) => valeur(asRec(d._raw)[str(a.champ)]))]),
  )
}

/**
 * Heatmap (`rows: [{ id, ancetres?, data: [{x, y, rawY}] }]`) : forme longue, une ligne par tuile
 * NON NULLE (C1 ; la mesure est `rawY`, jamais le log de la couleur), mois en toutes lettres (C5).
 * Les ancêtres que portent les lignes viennent en tête (C2, story `backlog-vue-tableau-5`).
 */
function projectHeatmap(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const lignes = asArray(props.rows)
  if (!lignes) return null
  const cellules = lignes.flatMap((r) => (Array.isArray(r.data) ? (r.data as Rec[]) : []))
  if (cellules.length === 0) return null
  const enMois = cellules.every((c) => numeroMois(c.x) !== null)
  // Colonnes lues sur la première ligne qui porte des ancêtres.
  const colonnesAncetres = (lignes.map(ancetresDe).find((a) => a.length > 0) ?? []).map((a) => a.libelle)
  const nommer = colonneNomFrancais(ctx.dimension, lignes.map((r) => str(r.id)))
  const rows: Cellule[][] = []
  for (const r of lignes) {
    const ancetres = ancetresDe(r)
    for (const c of Array.isArray(r.data) ? (r.data as Rec[]) : []) {
      const v = c.rawY ?? c.y
      if (v === 0) continue // tuile vide : aucune observation ce mois-là
      rows.push([
        ...colonnesAncetres.map((l) => ancetres.find((a) => a.libelle === l)?.valeur ?? NON_RENSEIGNE),
        str(r.id),
        ...celluleNom(nommer, str(r.id)),
        ...(enMois ? cellulesMois(numeroMois(c.x)!) : [str(c.x)]),
        valeur(v),
      ])
    }
  }
  return table(
    [...colonnesAncetres, ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), ...(enMois ? ['N° du mois', 'Mois'] : ['Colonne']), libelle(ctx.mesure)],
    rows,
  )
}

/**
 * Swarm (`data: [{ id, groupe, nbObs, nomValide, nomVern }]`, `id` = `cd_ref` de l'espèce) : un
 * point par espèce. Le niveau qui range les points d'abord (C2, nommé par la dimension), puis
 * l'espèce (C4 : nom scientifique, nom vernaculaire TaxRef, nom français), puis la mesure.
 */
function projectSwarm(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const data = asArray(props.data)
  if (!data) return null
  return table(
    [ctx.dimension ?? 'Groupe', 'Nom scientifique', 'Nom vernaculaire', NOM_FRANCAIS, libelle(ctx.mesure)],
    data.map((d) => {
      const latin = str(d.nomValide ?? d.id)
      const vern = nomVernBrut(d.nomVern, latin, d.id)
      return [str(d.groupe), latin, vern, nomFrancaisDeLEspece(latin, vern, d.id), valeur(d.nbObs)]
    }),
  )
}

/**
 * Scatter (`points: [{ id, richesse, nbObs, groupe }]`) : un point par catégorie (famille). Les
 * deux mesures sont fixées par la famille de présentation (x = richesse, y = observations).
 */
function projectScatter(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const points = asArray(props.points)
  if (!points) return null
  const nommer = colonneNomFrancais(ctx.dimension, points.map((p) => str(p.id)))
  return table(
    ['Groupe', ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), libelle('nb_especes'), libelle('nb_obs')],
    points.map((p) => [str(p.groupe), str(p.id), ...celluleNom(nommer, str(p.id)), valeur(p.richesse), valeur(p.nbObs)]),
  )
}

/**
 * Bump et AreaBump (`series: [{ id, data: [{ x: année, y, nbObs? }] }]`) : forme longue
 * `[Année, <dimension>, <mesure>, …annexes]` (story `backlog-vue-tableau-5`, D5-2), une ligne par
 * point DESSINÉ : `y` nul (rang absent, série discontinue) ou zéro (aire de remplissage) omis. Ordre :
 * l'année, puis le classement de l'année (rang croissant ; volume décroissant pour une autre
 * mesure). Les annexes se lisent sur le point (`nbObs`).
 */
function projectBump(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const series = asArray(props.series)
  if (!series) return null
  const annexes = ctx.mesuresAnnexes ?? []
  const points: { x: unknown; id: string; y: number; p: Rec }[] = []
  for (const s of series) {
    for (const p of Array.isArray(s.data) ? (s.data as Rec[]) : []) {
      if (!estNombre(p.y) || p.y === 0) continue
      points.push({ x: p.x, id: str(s.id), y: p.y, p })
    }
  }
  const sens = ctx.mesure === 'rang' ? 1 : -1
  points.sort((a, b) => num(a.x) - num(b.x) || sens * (a.y - b.y))
  const nommer = colonneNomFrancais(ctx.dimension, series.map((s) => str(s.id)))
  return table(
    ['Année', ctx.dimension ?? DIMENSION_PAR_DEFAUT, ...enteteNom(nommer), libelle(ctx.mesure), ...annexes.map(libelle)],
    points.map(({ x, id, y, p }) => [
      valeur(x),
      id,
      ...celluleNom(nommer, id),
      y,
      ...annexes.map((m) => {
        const champ = CHAMP_MESURE_NOEUD[m]
        return champ ? valeur(p[champ]) : NON_RENSEIGNE
      }),
    ]),
  )
}

/** La colonne « Nom français » d'un côté de flux : son en-tête dit le rang qu'elle nomme (C3). */
interface NomDuFlux {
  entete: string
  nommer: NommerValeur
}

/**
 * Les colonnes « Nom français » d'un FLUX (sankey, réseau) :
 * l'origine ET la cible, chacune présente si sa dimension nomme un taxon (`colonneNomFrancais`),
 * sous « Nom français (classe) », « Nom français (famille) » : jamais deux en-têtes égaux (C3).
 */
function nomsDuFlux(ctx: ContexteTable, origines: string[], cibles: string[]): { origine: NomDuFlux | null; cible: NomDuFlux | null } {
  const cote = (dimension: string | undefined, valeurs: string[]): NomDuFlux | null => {
    const nommer = colonneNomFrancais(dimension, valeurs)
    return nommer && dimension ? { entete: `${NOM_FRANCAIS} (${dimension.toLowerCase()})`, nommer } : null
  }
  return { origine: cote(ctx.dimension, origines), cible: cote(ctx.dimensionCible, cibles) }
}

/** L'en-tête d'un côté de flux, s'il est nommé (à étaler dans les en-têtes). */
function enteteFlux(nom: NomDuFlux | null): string[] {
  return nom ? [nom.entete] : []
}

/** La cellule d'un côté de flux, s'il est nommé (à étaler dans la ligne). */
function celluleFlux(nom: NomDuFlux | null, valeur: string): Cellule[] {
  return nom ? [nom.nommer(valeur)] : []
}

/** Sankey (`links: [{ source, target, value }]`) : une ligne par lien. */
function projectSankey(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const links = asArray(props.links)
  if (!links) return null
  const noms = nomsDuFlux(ctx, links.map((l) => str(l.source)), links.map((l) => str(l.target)))
  return table(
    [ctx.dimension ?? 'Origine', ...enteteFlux(noms.origine), ctx.dimensionCible ?? 'Destination', ...enteteFlux(noms.cible), libelle(ctx.mesure)],
    links.map((l) => [
      str(l.source), ...celluleFlux(noms.origine, str(l.source)),
      str(l.target), ...celluleFlux(noms.cible, str(l.target)),
      valeur(l.value),
    ]),
  )
}

/**
 * Réseau (`data: { nodes: [{ id, libelle?, nbObs? }], links: [{ source, target }] }`) : une ligne par
 * lien, dans l'ordre des liens : le libellé de la source, celui de la cible, la mesure lue sur la
 * CIBLE (la Galaxie : un groupe, une famille, les observations de la famille).
 */
function projectNetwork(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const reseau = asRec(props.data)
  const nodes = asArray(reseau.nodes)
  const links = asArray(reseau.links)
  if (!nodes || !links) return null
  const parId = new Map(nodes.map((n) => [str(n.id), n]))
  const nom = (id: unknown) => {
    const n = parId.get(str(id))
    return n && n.libelle != null ? str(n.libelle) : str(id)
  }
  const champ = CHAMP_MESURE_NOEUD[ctx.mesure]
  const noms = nomsDuFlux(ctx, links.map((l) => nom(l.source)), links.map((l) => nom(l.target)))
  return table(
    [ctx.dimension ?? 'Origine', ...enteteFlux(noms.origine), ctx.dimensionCible ?? 'Destination', ...enteteFlux(noms.cible), libelle(ctx.mesure)],
    links.map((l) => {
      const cible = parId.get(str(l.target))
      return [
        nom(l.source), ...celluleFlux(noms.origine, nom(l.source)),
        nom(l.target), ...celluleFlux(noms.cible, nom(l.target)),
        champ && cible ? valeur(cible[champ]) : NON_RENSEIGNE,
      ]
    }),
  )
}

/**
 * Chord (`matrix` symétrique + `keys`) : paires non nulles du triangle supérieur. `ancetres: {
 * <clé>: [{ libelle, valeur }] }` porte les ancêtres de la source de chaque corde, en colonnes de
 * tête (C2, story `backlog-vue-tableau-7`).
 */
function projectChord(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const keys = strArray(props.keys)
  const matrix = props.matrix
  if (!Array.isArray(matrix) || keys.length === 0) return null
  const ancetresParCle = asRec(props.ancetres)
  const ancetresDeCle = (k: string) => ancetresDe({ ancetres: ancetresParCle[k] })
  const colonnesAncetres = (keys.map(ancetresDeCle).find((a) => a.length > 0) ?? []).map((a) => a.libelle)
  const rows: Cellule[][] = []
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i]
    if (!Array.isArray(row)) continue
    const ancetres = ancetresDeCle(str(keys[i]))
    for (let j = i + 1; j < row.length; j++) {
      const v = num(row[j])
      if (v > 0) {
        rows.push([
          ...colonnesAncetres.map((l) => ancetres.find((a) => a.libelle === l)?.valeur ?? NON_RENSEIGNE),
          str(keys[i]),
          str(keys[j]),
          v,
        ])
      }
    }
  }
  return table([...colonnesAncetres, ctx.dimension ?? 'Origine', ctx.dimensionCible ?? 'Destination', libelle(ctx.mesure)], rows)
}

/* ------------------------------------------------------------------ */
/* Arbres : le tabulateur (story `backlog-vue-tableau-6`)              */
/* ------------------------------------------------------------------ */

/**
 * Cellule d'un rang plus fin que la feuille quand la feuille est un REPLI (repli de rang de la
 * fiche, agrégat « Autres », coupe du Treemap territoire) : le rang existe sous elle, mais le
 * graphique ne le dessine pas (D6-2). Une feuille qui n'est pas un repli et à qui il manque un rang
 * porte « Non renseigné » (C6) : sa lignée s'arrête là.
 */
export const REGROUPE = 'Regroupé'

/** Rangs d'une table d'arbre, du plus général au plus fin (C2). */
const RANGS_ARBRE = [...TAXON_RANGS_SUPRA, 'espece'] as const
type RangArbre = (typeof RANGS_ARBRE)[number]

/** En-têtes des rangs : `RANG_LIBELLE` (« Embranchement » pour `phylum`), puis « Espèce ». */
const ENTETE_RANG: Record<RangArbre, string> = { ...RANG_LIBELLE, espece: 'Espèce' }

/**
 * Jeton d'identité du rang vide, posé par les trois constructeurs d'arbre (`'Inconnu'`, voir
 * `UNKNOWN_BUCKET`). Jamais affiché : il devient « Non renseigné » (C6).
 */
const JETON_RANG_VIDE = 'Inconnu'

/**
 * Rang d'un nœud, lu dans les trois formes du dépôt : `_level` texte (Treemap), `level` texte
 * (Sunburst ; `'nom_valide'`/`'espece'` pour l'espèce), `level` numérique au RANG RÉEL (arbre du
 * vivant : 0 = racine, 1 = règne … 5 = famille ; INV-008, jamais une profondeur). `null` : nœud
 * sans rang (treemap des statuts).
 */
function rangDe(node: Rec): RangArbre | 'root' | null {
  const l = node._level ?? node.level
  if (typeof l === 'number') return l === 0 ? 'root' : (TAXON_RANGS_SUPRA[l - 1] ?? null)
  if (l === 'root') return 'root'
  if (l === 'nom_valide' || l === 'espece') return 'espece'
  return (RANGS_ARBRE as readonly unknown[]).includes(l) ? (l as RangArbre) : null
}

/** Nom affiché d'un nœud : `name` (arbre du vivant) ou la tête de l'id en chemin (`'Nom|…'`). */
function nomDe(node: Rec): string {
  return node.name != null ? str(node.name) : str(node.id).split('|')[0]
}

/** Valeur de rang d'un nœud dans sa colonne : le rang vide devient « Non renseigné » (C6). */
function celluleRang(node: Rec): string {
  const nom = nomDe(node)
  return node.isUnknown === true || nom === JETON_RANG_VIDE || nom.trim() === '' ? NON_RENSEIGNE : nom
}

/** Champ d'une mesure annexe sur un nœud d'arbre (D6-3 : `nbEspeces` porté par les constructeurs). */
const CHAMP_MESURE_NOEUD: Partial<Record<MesureTable, string>> = { nb_especes: 'nbEspeces', nb_obs: 'nbObs' }

function enfantsDe(node: Rec): Rec[] {
  return Array.isArray(node.children) ? (node.children as Rec[]).filter((c) => c !== null && typeof c === 'object') : []
}

/**
 * « Nom français » d'un nœud d'arbre (C4, série `backlog-noms-fr`, story 4) : une espèce par
 * `nomAffichableTaxon` (son `cd_ref`, porté par le nœud ou en suffixe `|#<cd_ref>` de l'id du
 * treemap de la fiche, choisit la surcharge éditoriale ; son `nomVern` TaxRef, le premier nom) ; un
 * rang supra par `nomAffichableValeur` à son rang. « Non renseigné » sans nom (C6), jamais le latin.
 */
function nomFrancaisDuNoeud(noeud: Rec, rang: RangArbre | null): string {
  const nom = celluleRang(noeud)
  if (nom === NON_RENSEIGNE) return NON_RENSEIGNE
  if (rang === 'espece') {
    const cdRef = noeud.cdRef ?? /\|#(\d+)$/.exec(str(noeud.id))?.[1]
    return nomFrancaisDeLEspece(nom, nomVernBrut(noeud.nomVern, nom, cdRef), cdRef)
  }
  return nomFrancaisSupra(nom, rang) ?? NON_RENSEIGNE
}

/**
 * Le tabulateur d'arbre (D6-1), commun à `treemap`, `sunburst` et `tree` : une ligne par FEUILLE
 * affichée, plus une ligne pour la part PROPRE d'un nœud interne (`ownValue`, INV-008 : espèces dont
 * la lignée s'arrête sur lui, sans quoi la table perdrait ce que le graphique compte). Colonnes : un
 * rang par rang présent dans l'arbre, « Nom français » du rang le plus fin de la ligne (C4 : celui
 * de l'espèce par `nomAffichableTaxon`, sinon celui du rang supra par `nomAffichableValeur`), la
 * mesure DESSINÉE (`value`), puis les annexes
 * lues sur le nœud. La racine (le nœud passé en `data`) n'est jamais une ligne ; si elle porte un
 * rang (nœud affiché re-raciné), ce rang est une colonne.
 *
 * Un arbre sans aucun rang (treemap des statuts) se tabule en `[<dimension>, <mesure>]`.
 */
function projectTree(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const root = props.data
  if (!root || typeof root !== 'object') return null
  const racine = root as Rec

  type Ligne = { chemin: Map<RangArbre, Rec>; rang: RangArbre | null; noeud: Rec; regroupe: boolean; valeur: unknown; propre: boolean; sansRang: string[] }
  const lignes: Ligne[] = []
  const rangsPresents = new Set<RangArbre>()

  const visiter = (node: Rec, chemin: Map<RangArbre, Rec>, sansRang: string[], estRacine: boolean) => {
    const rang = rangDe(node)
    const ici = new Map(chemin)
    const sansRangIci = estRacine || rang !== null ? sansRang : [...sansRang, nomDe(node)]
    if (rang !== null && rang !== 'root') {
      ici.set(rang, node)
      rangsPresents.add(rang)
    }
    const enfants = enfantsDe(node)
    if (estRacine) {
      enfants.forEach((c) => visiter(c, ici, sansRangIci, false))
      return
    }
    const rangLigne = rang === 'root' ? null : rang
    if (enfants.length === 0) {
      lignes.push({ chemin: ici, rang: rangLigne, noeud: node, regroupe: node.regroupe === true || node.isRest === true, valeur: node.value, propre: false, sansRang: sansRangIci })
      return
    }
    if (estNombre(node.ownValue) && node.ownValue > 0) {
      lignes.push({ chemin: ici, rang: rangLigne, noeud: node, regroupe: false, valeur: node.ownValue, propre: true, sansRang: sansRangIci })
    }
    enfants.forEach((c) => visiter(c, ici, sansRangIci, false))
  }
  visiter(racine, new Map(), [], true)
  if (lignes.length === 0) return null

  const mesures = [ctx.mesure, ...(ctx.mesuresAnnexes ?? [])]
  const cellulesMesures = (l: Ligne): Cellule[] =>
    mesures.map((m, i) => {
      if (i === 0) return valeur(l.valeur)
      const champ = CHAMP_MESURE_NOEUD[m]
      // Une part propre n'a pas d'annexe portée par le nœud (qui porte le total de son sous-arbre).
      return champ && !l.propre ? valeur(l.noeud[champ]) : NON_RENSEIGNE
    })

  // Arbre sans aucun rang : une colonne par profondeur, la première nommée par le contexte.
  if (rangsPresents.size === 0) {
    const profondeur = Math.max(...lignes.map((l) => l.sansRang.length))
    const dimension = ctx.dimension ?? DIMENSION_PAR_DEFAUT
    const entetes = Array.from({ length: profondeur }, (_, i) => (i === 0 ? dimension : `${dimension} (niveau ${i + 1})`))
    return table(
      [...entetes, ...mesures.map(libelle)],
      lignes.map((l) => [...entetes.map((_, i) => l.sansRang[i] ?? NON_RENSEIGNE), ...cellulesMesures(l)]),
    )
  }

  const colonnes = RANGS_ARBRE.filter((r) => rangsPresents.has(r))
  const rows = lignes.map((l) => {
    const indexLigne = l.rang ? RANGS_ARBRE.indexOf(l.rang) : RANGS_ARBRE.length
    const rangs = colonnes.map((r) => {
      const n = l.chemin.get(r)
      if (n) return celluleRang(n)
      // Rang plus fin que la feuille : regroupé si la feuille est un repli, sinon non renseigné.
      return l.regroupe && RANGS_ARBRE.indexOf(r) > indexLigne ? REGROUPE : NON_RENSEIGNE
    })
    return [...rangs, nomFrancaisDuNoeud(l.noeud, l.rang), ...cellulesMesures(l)]
  })
  return table([...colonnes.map((r) => ENTETE_RANG[r]), NOM_FRANCAIS, ...mesures.map(libelle)], rows)
}

/**
 * Calendrier : `journalier: [{ date_iso, nb_obs }]` (fiche), ou `data: [{ day, value }]` + `metric`
 * (territoire, story `backlog-vue-tableau-5`, D5-3 : les jours que la présentation reçoit). Une
 * ligne par jour (`AAAA-MM-JJ`), chronologique. `metric` des props prime sur le contexte : la
 * mesure suit la bascule observations / espèces affichée.
 */
function projectCalendar(props: Rec, ctx: ContexteTable): ChartTableData | null {
  const j = asArray(props.journalier)
  if (j) return table(['Jour', libelle(ctx.mesure)], j.map((d) => [str(d.date_iso), valeur(d.nb_obs)]))
  const jours = asArray(props.data)
  if (!jours) return null
  const mesure: MesureTable = props.metric === 'especes' ? 'nb_especes' : props.metric === 'obs' ? 'nb_obs' : ctx.mesure
  return table(
    ['Jour', libelle(mesure)],
    jours
      .slice()
      .sort((a, b) => str(a.day).localeCompare(str(b.day)))
      .map((d) => [str(d.day), valeur(d.value)]),
  )
}

/* ------------------------------------------------------------------ */
/* Point d'entrée : switch par famille                                 */
/* ------------------------------------------------------------------ */

function projeterFamille(famille: string, p: Rec, ctx: ContexteTable): ChartTableData | null {
  switch (famille) {
    case 'bar':
      return projectBar(p, ctx)
    case 'redListBar':
      return projectRedListBar(p, ctx)
    case 'topEspeces':
      return projectTopEspeces(p, ctx)
    case 'line':
    case 'radialBar':
      return projectSeriesXY(p, ctx)
    case 'pie':
      return projectPie(p, ctx)
    case 'waffle':
      return projectWaffle(p, ctx)
    case 'funnel':
      return projectFunnel(p, ctx)
    case 'radar':
      return projectRadar(p)
    case 'parallel':
      return projectParallel(p, ctx)
    case 'marimekko':
      return projectMarimekko(p, ctx)
    case 'heatmap':
      return projectHeatmap(p, ctx)
    case 'swarm':
      return projectSwarm(p, ctx)
    case 'scatter':
      return projectScatter(p, ctx)
    case 'bump':
      return projectBump(p, ctx)
    case 'sankey':
      return projectSankey(p, ctx)
    case 'chord':
      return projectChord(p, ctx)
    case 'network':
      return projectNetwork(p, ctx)
    case 'treemap':
    case 'sunburst':
    case 'tree':
      return projectTree(p, ctx)
    case 'calendar':
      return projectCalendar(p, ctx)
    default:
      return null
  }
}

/**
 * Projette les props d'une présentation de la famille `famille` en table. Les ancêtres du
 * contexte deviennent des colonnes en tête de chaque ligne (C2). Aucun total n'est ajouté :
 * `nb_especes` ne s'additionne pas entre catégories.
 */
export function projeterTable(
  famille: string,
  props: unknown,
  contexte?: ContexteTable,
): ChartTableData | null {
  const ctx = contexte ?? CONTEXTE_PAR_DEFAUT
  const t = projeterFamille(famille, asRec(props), ctx)
  const ancetres = ctx.ancetres ?? []
  const avecAncetres = !t || ancetres.length === 0
    ? t
    : table(
        [...ancetres.map((a) => a.libelle), ...t.headers],
        t.rows.map((r) => [...ancetres.map((a) => a.valeur), ...r]),
      )
  return avecAncetres && ctx.note ? { ...avecAncetres, note: ctx.note } : avecAncetres
}
