// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR du champ « Groupe taxonomique » (backlog-filtre-taxo-unifie-territoire).
 *
 * Un champ à suggestions qui couvre d'un coup les groupes INPN et les cinq rangs du règne à la
 * famille, pour qu'un visiteur arrive à « les oiseaux de ma commune » sans savoir si « oiseaux »
 * est une classe, un ordre ou une famille.
 *
 * ⛔ **Le champ est une SAISIE, il ne crée AUCUN état.** Choisir une suggestion écrit dans le
 * `stateKey` EXISTANT du rang choisi (`selectedFamille` pour « Corvidés »). Une septième clé de
 * store casserait en silence les liens partagés, « Tout effacer », les exports et le PDF, qui
 * énumèrent des clés. C'est aussi ce qui rend la sélection visible dans le menu déroulant du rang.
 *
 * ⛔ **Aucune source serveur** : l'index est construit sur les listes `available*` que
 * `FilterBar` calcule déjà en mémoire, bornées au territoire consulté et aux autres filtres
 * actifs. Aucune suggestion ne peut donc mener à une page vide, et aucune requête ne s'ajoute
 * au budget de page.
 *
 * ⚠️ **Recherche sur le libellé français ET sur le latin** (contrat `value = latin` /
 * `label = français` de `backlog-libelles-fr-filtres-taxo`) : le visiteur tape « oiseaux », le
 * naturaliste tape « Aves », les deux trouvent la classe. Chercher sur le seul libellé rendrait
 * les familles non traduites (la majorité) introuvables en français et les autres introuvables
 * en latin.
 */
// Seuil de déclenchement : celui des deux autres champs de recherche, importé, jamais redéclaré (AC6).
import { TYPEAHEAD_MIN_CHARS } from '@/components/filters/TypeaheadShell'
import { getFilterByKey, libelleValeurFiltre } from '@/lib/filterConfig'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import { sommeNbObs } from '@/utils/filterUtils'
import type { FilterState, SyntheseInsee } from '@/types'
import { normaliserRecherche } from '@/lib/normaliserRecherche'
import { aliasSupra } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * Les SIX clés de registre que le champ indexe, dans l'ordre FIXE des sections du panneau.
 * Les groupes INPN d'abord (décision D5) : c'est le mot que le visiteur tape.
 *
 * ⛔ Liste nommée UNE fois (garde G6) : le composant n'écrit que dans le `stateKey` de l'une
 * de ces clés, résolu depuis le registre par `stateKeyTaxoUnifie`.
 */
export const CLES_TAXO_UNIFIE = ['group2_inpn', 'regne', 'phylum', 'classe', 'ordre', 'famille'] as const
export type CleTaxoUnifiee = (typeof CLES_TAXO_UNIFIE)[number]

type CleRang = Exclude<CleTaxoUnifiee, 'group2_inpn'>

/** Le `stateKey` du store où écrit une suggestion de cette clé. Source : `FILTER_REGISTRY`. */
export function stateKeyTaxoUnifie(cle: CleTaxoUnifiee): keyof FilterState {
  const stateKey = getFilterByKey(cle)?.stateKey
  // Inatteignable tant que le registre porte les six entrées ; les tests du registre le verrouillent.
  if (!stateKey) throw new Error(`Filtre « ${cle} » sans stateKey dans FILTER_REGISTRY`)
  return stateKey
}

/** Puce de rang d'une suggestion (« Famille », « Groupe »). Rangs : `RANG_LIBELLE`. */
export const PUCE_TAXO_UNIFIE: Record<CleTaxoUnifiee, string> = {
  group2_inpn: 'Groupe',
  ...RANG_LIBELLE,
}

/** Titre de section du panneau. */
export const SECTION_TAXO_UNIFIE: Record<CleTaxoUnifiee, string> = {
  group2_inpn: "Groupes d'espèces",
  regne: `${RANG_LIBELLE.regne}s`,
  phylum: `${RANG_LIBELLE.phylum}s`,
  classe: `${RANG_LIBELLE.classe}s`,
  ordre: `${RANG_LIBELLE.ordre}s`,
  famille: `${RANG_LIBELLE.famille}s`,
}

/** Rang immédiatement supérieur, pour la ligne secondaire « dans Passériformes ». */
const PARENT: Partial<Record<CleRang, CleRang>> = {
  phylum: 'regne',
  classe: 'phylum',
  ordre: 'classe',
  famille: 'ordre',
}

/** Champ de `SpeciesData` qui porte la valeur de chaque clé. */
const CHAMP: Record<CleTaxoUnifiee, 'group2' | CleRang> = {
  group2_inpn: 'group2',
  regne: 'regne',
  phylum: 'phylum',
  classe: 'classe',
  ordre: 'ordre',
  famille: 'famille',
}

/** Ce que l'index lit d'une espèce (sous-ensemble de `SpeciesData`). */
export interface EspeceIndexable {
  regne: string
  phylum: string
  classe: string
  ordre: string
  famille: string
  group2: string
  /** Observations du territoire (`SpeciesData`), sommées par `sommeNbObs`. */
  observations?: readonly SyntheseInsee[]
  /**
   * Volume DÉJÀ agrégé, qui prime sur `observations` : le catalogue de l'accueil Espèce porte une
   * ligne par taxon avec son `nb_obs` (backlog-filtres-especes-4, AC2 : le module est réutilisé,
   * pas forké).
   */
  nbObs?: number
}

export interface EntreeTaxo {
  cle: CleTaxoUnifiee
  /** Valeur BRUTE (latin pour les rangs) : c'est elle qui part au store et à l'URL. */
  valeur: string
  /** Libellé affiché (`libelleValeurFiltre`), repli sur la valeur. */
  libelle: string
  parent?: { cle: CleRang; valeur: string; libelle: string }
  /** Observations du territoire pour cette valeur. Sert au tri, jamais affiché comme un compteur. */
  nbObs: number
  /**
   * Espèces que porte cette valeur, quand l'appelant les fournit (accueil Espèce, AC3 de
   * backlog-filtres-especes-4). Absent : le champ n'affiche aucun compteur (territoire).
   */
  nbEspeces?: number
  /**
   * Alias du fichier des noms (rangs seulement, « Passériformes » pour Passereaux) : cherchés,
   * montrés seulement quand la saisie les a trouvés (`aliasTrouve`). Absent sans alias.
   */
  alias?: readonly string[]
  /** Termes normalisés recherchés : libellé, valeur et alias. */
  termes: readonly string[]
}

export interface SectionTaxo {
  cle: CleTaxoUnifiee
  titre: string
  entrees: EntreeTaxo[]
  /** Nombre de correspondances avant la borne d'affichage. */
  total: number
}

export type DisponiblesTaxo = Partial<Record<CleTaxoUnifiee, readonly string[]>>

/** Nombre d'espèces par valeur, par clé, quand l'appelant sait le compter. */
export type NbEspecesTaxo = Partial<Record<CleTaxoUnifiee, ReadonlyMap<string, number>>>

// Normalisation partagée, déplacée dans un module pur (backlog-noms-fr-1) ; réexportée pour les appelants existants.
export { normaliserRecherche }

/**
 * Construit l'index : une entrée par valeur DISPONIBLE (et seulement celles-là) de chacune des
 * six clés, avec son volume d'observations sur le territoire et son parent quand il est unique.
 */
export function construireIndexTaxoUnifie(
  especes: Iterable<EspeceIndexable>,
  disponibles: DisponiblesTaxo,
  nbEspeces?: NbEspecesTaxo,
): EntreeTaxo[] {
  const nbObs = new Map<string, number>()
  const parents = new Map<string, Set<string>>()
  const cleDe = (cle: CleTaxoUnifiee, valeur: string) => `${cle}\u0000${valeur}`

  for (const sp of especes) {
    const n = sp.nbObs ?? sommeNbObs(sp.observations ?? [])
    for (const cle of CLES_TAXO_UNIFIE) {
      const valeur = sp[CHAMP[cle]]
      if (!valeur) continue
      const k = cleDe(cle, valeur)
      nbObs.set(k, (nbObs.get(k) ?? 0) + n)
      const cleParent = cle === 'group2_inpn' ? undefined : PARENT[cle]
      if (cleParent) {
        const vp = sp[CHAMP[cleParent]]
        if (vp) {
          const set = parents.get(k) ?? new Set<string>()
          set.add(vp)
          parents.set(k, set)
        }
      }
    }
  }

  const index: EntreeTaxo[] = []
  for (const cle of CLES_TAXO_UNIFIE) {
    for (const valeur of disponibles[cle] ?? []) {
      const k = cleDe(cle, valeur)
      const libelle = libelleValeurFiltre(cle, valeur)
      const alias = cle === 'group2_inpn' ? [] : aliasSupra(cle, valeur)
      const cleParent = cle === 'group2_inpn' ? undefined : PARENT[cle]
      const ps = parents.get(k)
      // Un parent n'est affiché que s'il est UNIQUE : en afficher un au hasard mentirait.
      const valeurParent = cleParent && ps && ps.size === 1 ? [...ps][0] : undefined
      index.push({
        cle,
        valeur,
        libelle,
        parent: cleParent && valeurParent
          ? { cle: cleParent, valeur: valeurParent, libelle: libelleValeurFiltre(cleParent, valeurParent) }
          : undefined,
        nbObs: nbObs.get(k) ?? 0,
        nbEspeces: nbEspeces?.[cle]?.get(valeur),
        ...(alias.length ? { alias } : {}),
        termes: [...new Set([normaliserRecherche(libelle), normaliserRecherche(valeur), ...alias.map(normaliserRecherche)])],
      })
    }
  }
  return index
}

const COLLATEUR_FR = new Intl.Collator('fr')

/**
 * Suggestions pour une saisie : sections non vides dans l'ordre FIXE de `CLES_TAXO_UNIFIE`
 * (jamais triées par volume), chacune bornée à `maxParSection`. Dans une section : les
 * correspondances en DÉBUT de terme d'abord, puis le volume observé, puis le libellé.
 */
export function rechercherTaxoUnifie(
  index: readonly EntreeTaxo[],
  requete: string,
  maxParSection = 8,
): SectionTaxo[] {
  const q = normaliserRecherche(requete)
  if (q.length < TYPEAHEAD_MIN_CHARS) return []
  const sections: SectionTaxo[] = []
  for (const cle of CLES_TAXO_UNIFIE) {
    const trouvees = index
      .filter((e) => e.cle === cle && e.termes.some((t) => t.includes(q)))
      .map((e) => ({ e, debut: e.termes.some((t) => t.startsWith(q)) }))
      .sort((a, b) =>
        Number(b.debut) - Number(a.debut) ||
        b.e.nbObs - a.e.nbObs ||
        COLLATEUR_FR.compare(a.e.libelle, b.e.libelle))
      .map((x) => x.e)
    if (trouvees.length > 0) {
      sections.push({ cle, titre: SECTION_TAXO_UNIFIE[cle], entrees: trouvees.slice(0, maxParSection), total: trouvees.length })
    }
  }
  return sections
}

/**
 * État vide = mode découverte : les valeurs les plus observées du territoire, rangs mélangés,
 * au plus `maxParRang` par clé. Une clé qui n'a qu'UNE valeur disponible est écartée : la
 * suggérer ne filtrerait rien (le règne `Animalia` d'un territoire sans flore).
 *
 * Un LIBELLÉ déjà proposé n'est pas répété : le groupe INPN « Oiseaux » et la classe `Aves`
 * (« Oiseaux ») pèsent souvent le même volume, et la liste de découverte est À PLAT, sans titres
 * de section pour les distinguer. Le premier gagne, donc le groupe INPN (ordre des sections au
 * tie-break) : c'est le mot du visiteur. La recherche, elle, garde les deux sous leurs sections
 * (décision D5).
 *
 * ⛔ Tirée des données du tenant, jamais d'une liste d'exemples : « Oiseaux, Amphibiens… »
 * serait un mensonge sur une instance flore.
 */
export function decouverteTaxoUnifie(
  index: readonly EntreeTaxo[],
  disponibles: DisponiblesTaxo,
  max = 8,
  maxParRang = 2,
): EntreeTaxo[] {
  const parRang = new Map<CleTaxoUnifiee, number>()
  const libellesVus = new Set<string>()
  const out: EntreeTaxo[] = []
  const candidates = index
    .filter((e) => e.nbObs > 0 && (disponibles[e.cle]?.length ?? 0) > 1)
    .slice()
    // Tie-break : l'ordre fixe des sections, puis le libellé. Déterministe.
    .sort((a, b) =>
      b.nbObs - a.nbObs ||
      CLES_TAXO_UNIFIE.indexOf(a.cle) - CLES_TAXO_UNIFIE.indexOf(b.cle) ||
      COLLATEUR_FR.compare(a.libelle, b.libelle))
  for (const e of candidates) {
    if (out.length >= max) break
    const n = parRang.get(e.cle) ?? 0
    if (n >= maxParRang) continue
    const libelle = normaliserRecherche(e.libelle)
    if (libellesVus.has(libelle)) continue
    libellesVus.add(libelle)
    parRang.set(e.cle, n + 1)
    out.push(e)
  }
  return out
}
