// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le nom affichable d'un taxon, partout où un taxon s'affiche (série `backlog-noms-fr`,
 * story 1, D1-5). Un seul endroit traduit : la route renvoie de la donnée, ce helper la nomme.
 *
 * Règle D-N1 : le nom français en principal, le nom latin en second ; sans nom français, le
 * latin seul, jamais en double, jamais vide. Vaut pour les espèces et les rangs supra.
 *
 *  - Rang supra : `NOMS_FR_SUPRA[rang][latin]`, clé d'exécution `(rang, lb_nom)` (D-N8 : les
 *    VMs ne portent que le nom latin des rangs supra, pas leur `cd_ref`).
 *  - Espèce : `nomFrancaisEspece(cdRef, nomVern)`, surcharge éditoriale sinon premier segment
 *    TaxRef (D-N4).
 *
 * ⚠️ D-N2 : seule la CHAÎNE AFFICHÉE change. Store, URL, lien partagé, SQL, clés `admin_config`
 * portent l'identifiant latin (ou `cd_ref_sp`) ; ne jamais écrire `principal` dans une valeur.
 *
 * Module pur, sans import serveur : importable par un Client Component comme par une route.
 */
import { ALIAS_FR_SUPRA, NOMS_FR_SUPRA, SURCHARGES_ESPECES_FR } from './nomsFr.genere'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'
import { normaliserRecherche } from '@/lib/normaliserRecherche'
import type { TaxonRangSupra } from '@/lib/taxonRang'

export type RangNomme = TaxonRangSupra | 'espece'

export interface TaxonANommer {
  rang: RangNomme
  /** `lb_nom` (supra) ou `nom_valide` (espèce) : la valeur, jamais traduite. */
  latin: string
  /** `nom_vern` TaxRef brut, pour une espèce. */
  nomVern?: string | null
  /** `cd_ref` d'une espèce, clé de sa surcharge éditoriale. */
  cdRef?: number | null
}

export interface NomAffichable {
  /** Le nom à lire : français s'il existe, sinon latin. Jamais vide. */
  principal: string
  /** Le latin quand `principal` est français ; `null` sinon (jamais le même nom deux fois). */
  secondaire: string | null
  nature: 'fr' | 'latin'
  /** Le nom LATIN, où qu'il soit rendu, s'écrit en italique : du genre jusqu'en dessous (D-N10). */
  italique: boolean
}

/** Nom français d'un rang supra, ou `null`. `Object.hasOwn` : une valeur d'URL ne lit jamais le prototype. */
function nomFrSupra(rang: TaxonRangSupra, latin: string): string | null {
  const table = NOMS_FR_SUPRA[rang]
  return Object.hasOwn(table, latin) ? table[latin] : null
}

export function nomAffichableTaxon(taxon: TaxonANommer): NomAffichable {
  const { rang, latin } = taxon
  const fr = rang === 'espece' ? nomFrancaisEspece(taxon.cdRef, taxon.nomVern) : nomFrSupra(rang, latin)
  const italique = rang === 'espece'
  // Un nom « français » de même graphie que le latin (« Primates ») n'apporte rien en second.
  // Comparaison au nom français : la casse est ignorée, PAS les accents (« Passériformes » ≠
  // « Passeriformes », revue N2).
  if (fr === null || fr.toLowerCase() === latin.toLowerCase()) return { principal: latin, secondaire: null, nature: 'latin', italique }
  return { principal: fr, secondaire: latin, nature: 'fr', italique }
}

/** `lb_nom` → français, tous rangs aplatis : sans ambiguïté par construction (le générateur refuse un même `lb_nom` à deux noms, D1-4). */
const NOMS_FR_TOUS_RANGS: Record<string, string> = Object.assign({}, ...Object.values(NOMS_FR_SUPRA))

/**
 * Le nom affichable d'une VALEUR de rang supra quand le site de rendu ne connaît pas son rang : la
 * série d'un graphique dont le niveau change au drill (groupe INPN, ordre, famille…). Un rang connu
 * passe par `nomAffichableTaxon` ; sinon la clé `lb_nom` seule suffit (D1-4). Une valeur absente du
 * fichier, groupe INPN compris (déjà français), ressort telle quelle, sans second nom.
 */
export function nomAffichableValeur(valeur: string, rang?: TaxonRangSupra | null): NomAffichable {
  if (rang) return nomAffichableTaxon({ rang, latin: valeur })
  const fr = Object.hasOwn(NOMS_FR_TOUS_RANGS, valeur) ? NOMS_FR_TOUS_RANGS[valeur] : null
  if (fr === null || fr.toLowerCase() === valeur.toLowerCase()) return { principal: valeur, secondaire: null, nature: 'latin', italique: false }
  return { principal: fr, secondaire: valeur, nature: 'fr', italique: false }
}

/** Les props d'une infobulle qui nomme un taxon, à passer telles quelles à `ChartTooltipContent`. */
export interface InfobulleTaxon {
  label: string
  /** Le titre est un latin d'espèce (pas de nom français) : italique (D-N10). */
  labelItalique: boolean
  surtitre?: { texte: string; italique: boolean }
}

/**
 * Titre et surtitre d'une INFOBULLE qui nomme un taxon (D-N11) : le nom français en titre, le latin
 * en surtitre, suivi du rang quand l'appelant le connaît (« Aves · classe »). Sans nom français : le
 * titre seul, une fois, en italique pour une espèce.
 */
export function infobulleTaxon(nom: NomAffichable, rangLibelle?: string | null): InfobulleTaxon {
  if (nom.secondaire === null) return { label: nom.principal, labelItalique: nom.italique }
  return {
    label: nom.principal,
    labelItalique: false,
    surtitre: { texte: rangLibelle ? `${nom.secondaire} · ${rangLibelle}` : nom.secondaire, italique: nom.italique },
  }
}

/** Collateur français, créé une fois : `localeCompare('fr')` en recrée un à chaque appel. */
const COLLATEUR_FR = new Intl.Collator('fr')

/**
 * L'ordre alphabétique d'une liste de taxons nommés (story 4, suite « tris ») : le nom AFFICHÉ
 * (`principal`, surcharge comprise), puis le latin pour départager deux noms identiques. Trier sur
 * la colonne brute (`nom_vern`, `nom_valide`) rangeait la ligne sous une lettre qu'elle ne montre
 * pas. `secondaire` absent : le principal est déjà le latin. Ne compare que des chaînes : la
 * valeur de tri d'une URL n'en dépend pas (D-N2).
 */
export function comparerNomsAffiches(a: Pick<NomAffichable, 'principal' | 'secondaire'>, b: Pick<NomAffichable, 'principal' | 'secondaire'>): number {
  return COLLATEUR_FR.compare(a.principal, b.principal) || COLLATEUR_FR.compare(a.secondaire ?? a.principal, b.secondaire ?? b.principal)
}

/** « Français (Latin) », ou le latin seul : le texte brut d'un nom pour l'admin (D-N13), une liste ou une phrase. */
export function nomEtLatin(nom: NomAffichable): string {
  return nom.secondaire === null ? nom.principal : `${nom.principal} (${nom.secondaire})`
}

/** Un `cd_ref` venu d'une ligne de données (nombre, chaîne de chiffres), ou `null` s'il est illisible. */
function cdRefEntier(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN
  return Number.isInteger(n) ? n : null
}

/**
 * LE nom français d'une espèce dans une cellule d'export (CSV, XLSX, GPKG, PDF, vue tableau), ou
 * `null` sans nom : la règle de `nomAffichableTaxon`, surcharge éditoriale comprise, jamais le latin
 * recopié (D-N1). L'appelant choisit son absence (`''`, `NULL`, « Non renseigné »).
 */
export function nomFrancaisOuNull(espece: { latin: string; nomVern?: string | null; cdRef?: unknown }): string | null {
  const nom = nomAffichableTaxon({ rang: 'espece', latin: espece.latin, nomVern: espece.nomVern || null, cdRef: cdRefEntier(espece.cdRef) })
  return nom.secondaire === null ? null : nom.principal
}

/**
 * Les ALIAS d'un rang supra : le nom savant que le nom d'usage
 * remplace (« Passériformes » pour Passereaux), cherchable, JAMAIS affiché en principal ni en second.
 * Seule une ligne de suggestion le montre, quand c'est lui que la saisie a trouvé (`aliasTrouve`).
 */
export function aliasSupra(rang: TaxonRangSupra, latin: string): readonly string[] {
  const table = ALIAS_FR_SUPRA[rang]
  return Object.hasOwn(table, latin) ? table[latin] : []
}

/**
 * L'alias que la saisie a trouvé, pour le troisième étage d'une suggestion (« aussi : X », le
 * mécanisme de D-N6) ; `null` si la saisie touche déjà l'un des `noms` affichés (la ligne dit alors
 * pourquoi elle est là) ou si aucun alias ne la contient.
 */
export function aliasTrouve(alias: readonly string[] | undefined, saisie: string, noms: readonly string[]): string | null {
  const q = normaliserRecherche(saisie)
  if (q === '' || !alias?.length || noms.some((n) => normaliserRecherche(n).includes(q))) return null
  return alias.find((a) => normaliserRecherche(a).includes(q)) ?? null
}

/** `aliasTrouve` pour un taxon supra connu par son rang et son latin. */
export function aliasCorrespondant(rang: TaxonRangSupra, latin: string, saisie: string): string | null {
  return aliasTrouve(aliasSupra(rang, latin), saisie, [nomAffichableTaxon({ rang, latin }).principal, latin])
}

/**
 * Index inverse supra pour la recherche (D-N3) : les `lb_nom` d'un rang dont le nom FRANÇAIS, ou
 * l'un de ses alias, contient la saisie, accents et casse indifférents. La recherche latine se fait
 * ailleurs (ILIKE sur la colonne) : un nom identique au latin n'ajoute rien et n'est pas rendu.
 */
export function latinsDontLeNomFrContient(rang: TaxonRangSupra, saisie: string): string[] {
  const q = normaliserRecherche(saisie)
  if (q === '') return []
  return Object.entries(NOMS_FR_SUPRA[rang])
    .filter(([latin, fr]) =>
      (fr !== latin && normaliserRecherche(fr).includes(q)) ||
      aliasSupra(rang, latin).some((a) => normaliserRecherche(a).includes(q)))
    .map(([latin]) => latin)
}

/**
 * Les `cd_ref` d'espèces dont la SURCHARGE éditoriale contient la saisie (D-N3) : un nom choisi
 * par un relecteur, absent du `nom_vern` TaxRef, doit rester cherchable. La route l'ajoute en
 * `cd_ref_sp = ANY($n)` à sa recherche par noms.
 */
export function especesDontLaSurchargeContient(saisie: string): number[] {
  const q = normaliserRecherche(saisie)
  if (q === '') return []
  return Object.entries(SURCHARGES_ESPECES_FR)
    .filter(([, nom]) => normaliserRecherche(nom).includes(q))
    .map(([cdRef]) => Number(cdRef))
}
