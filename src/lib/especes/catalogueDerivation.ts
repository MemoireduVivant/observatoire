// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B3 — la dérivation du catalogue a lieu UNE FOIS par `(catalogue, filtres)`, quel
 * que soit le nombre de composants qui la consomment.
 *
 * ## Le problème, mesuré, pas supposé
 *
 * `/especes` monte **trois** instances de `useCatalogueEspeces` (le dépôt le savait et
 * l'avait écrit : `src/lib/__tests__/catalogueFormeCablage.test.ts`), et **deux** branches
 * de gabarit sont simultanément dans le DOM, l'une masquée par CSS. Un changement de filtre
 * change l'identité de `filters`, donc invalide TOUS les mémos qui en dépendent. Compté sur
 * le code le 2026-09-20 (AC09) :
 *
 * ```
 * overlay fermé  : 1 (KPI) + 2 (deux Zone5Especes) + 5×1 (menus) =  8 balayages
 * overlay OUVERT : 1       + 2                     + 5×2         = 13 balayages
 * ```
 *
 * …et c'est overlay OUVERT que le geste est fait, puisque c'est là que vivent les menus.
 *
 * ## Pourquoi un cache de MODULE, et pas un `useMemo` de plus
 *
 * ⛔ **Les trois consommateurs ne peuvent PAS partager un `useMemo`** : chacun construit son
 * propre objet `taxoFilters` (trois `useMemo` distincts, trois identités), donc trois mémos
 * qui recalculent la même chose sur des entrées structurellement égales et référentiellement
 * différentes. Le partage doit donc se faire sur une clé **structurelle**, hors de React.
 *
 * ⛔ **Et surtout PAS en démontant une branche de gabarit sous `lg`.** C'est le geste
 * naturel, il supprimerait le double calcul en une ligne, et il est **interdit en
 * permanence** : `EspecesPageClient.tsx` rappelle la décision D6 de la story 28-4.3a,
 * « une composition dépendante du viewport (D6, interdiction permanente) ». Une story de
 * performance n'a pas autorité pour lever une interdiction de composition. Les deux
 * branches restent montées, à l'identique ; c'est la DÉRIVATION qui est partagée.
 *
 * ## Ce qui est partagé, et ce qui ne peut pas l'être
 *
 * ✅ `facetPartage` — `facetCatalogue(catalogue, filtres)` est une fonction **pure** de ses
 * deux arguments : partageable sans réserve.
 *
 * ⛔ **Le TRI de la liste ne l'est PAS**, et le partager serait une régression fonctionnelle
 * muette sur la surface la plus visible de la page. `filterAndSortCatalogue(faceted, query)`
 * dépend du `query` **local** de chaque `Zone5Especes` : les deux montages ont chacun leur
 * champ de recherche, donc leur état. Servir à l'un le résultat de la recherche de l'autre
 * ne lèverait aucune erreur et n'écrirait aucun log. Ce module ne l'offre donc pas.
 *
 * ## Le cache
 *
 * ⚠️ **Une seule entrée par dérivation, et c'est suffisant** : les trois consommateurs sont
 * appelés dans la même passe de rendu, avec les mêmes `(catalogue, filtres)`. Le premier
 * calcule, les deux suivants lisent. Une entrée de plus n'aurait rien à servir.
 *
 * ⚠️ **Le cache retient une référence au catalogue et à son résultat.** C'est borné : le
 * catalogue est déjà retenu par les trois états de hook, et le résultat est au pire le
 * catalogue lui-même (chemin rapide de `facetCatalogue`, qui rend la référence d'entrée
 * quand aucune facette n'est active — propriété **préservée** ici, et dont dépend
 * l'identité de `faceted` vue par les consommateurs).
 *
 * ⚠️ **Aucune invalidation n'est nécessaire au changement de catalogue** : la comparaison
 * porte sur la RÉFÉRENCE du tableau, qu'un nouveau chargement remplace.
 *
 * ⛔ **UN `let` DE MODULE A LA PORTÉE DU PROCESS CÔTÉ SERVEUR, et c'est la faute que
 * `PreviewProvider` documente dans `docs/admin-config/bac-a-sable-et-preview.md`** — il faut donc dire pourquoi elle ne se
 * produit pas ici, plutôt que de laisser un futur lecteur la redécouvrir. Deux raisons, et
 * la seconde tient même si la première tombe :
 *
 * 1. Les trois consommateurs vivent sous `/especes`, dont le client est monté par
 *    `dynamic({ ssr: false })` (`EspecesPageClientLoader.tsx`) : ce module n'est jamais
 *    évalué pendant un rendu serveur.
 * 2. **Et même s'il l'était**, la clé de cache porte la **RÉFÉRENCE** du tableau de
 *    catalogue, que chaque instance de hook crée pour elle-même (`useState([])`). Deux
 *    requêtes ne peuvent pas partager cette référence, donc aucune ne peut lire l'entrée de
 *    l'autre. ⛔ **Ne pas « optimiser » la clé en remplaçant la référence par une longueur,
 *    un hachage ou un identifiant de tenant** : c'est précisément ce qui ouvrirait la fuite
 *    inter-requêtes que ce paragraphe existe pour écarter.
 */
import { facetCatalogue, type CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { addEspeceNum } from '@/lib/especeComptable'
import { aliasSupra } from '@/lib/nomsFr/nomAffichableTaxon'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { filtresHorsLignee } from './arbreFiltre'
import { ARBRE_TAXO_KEYS, estAxeValeursLatines, optionsValeursFiltre, type ArbreTaxoKey } from '@/lib/filterConfig'
import { domainesTaxoCatalogue, verdictValeurUnique, type VerdictValeurUnique } from './filtresValeurUnique'
import {
  domaineStatutsCatalogue,
  optionsLr,
  optionsRegl,
  type CibleLr,
  type DomaineStatutsCatalogue,
  type OptionLr,
  type OptionRegl,
} from './filtresStatutsAccueil'

/** Les facettes, dans un ordre FIXE : la clé n'a de valeur que si elle est stable. */
const FACETTES: (keyof CatalogueTaxoFilters)[] = [
  'selectedRegne',
  'selectedPhylum',
  'selectedClasse',
  'selectedOrdre',
  'selectedFamille',
  'selectedGroup2',
  // Story `backlog-filtres-especes-5` : oublier l'une de ces clés servirait à la liste le
  // facettage d'une AUTRE Liste rouge, sans erreur. Garde : `facetStatuts.test.ts`.
  'selectedRedListCategory',
  'selectedLrPortee',
  'selectedLrRegion',
  'selectedStatutReglementaire',
  // Story `backlog-filtres-especes-12` : un objet (raccourcis posés + seuils), mis en clé par
  // `cleRaccourcis`. L'oublier servirait le facettage d'avant le clic sur un raccourci.
  'selectedRaccourcisEspeces',
]

/**
 * Clé STRUCTURELLE d'un état de filtres taxo.
 *
 * ⛔ **`JSON.stringify` de l'objet entier ne conviendrait pas** : l'ordre des clés d'un
 * littéral n'est garanti que pour des clés non numériques, et surtout un appelant qui
 * ajouterait une clé étrangère produirait une clé différente pour un filtrage identique —
 * le cache manquerait sans que rien ne le dise. On énumère donc `FACETTES`, pas l'objet
 * reçu : même discipline que `gateOptions` de `shareConfig` (INV-002), qui énumère
 * `SHARE_OPTION_IDS` et jamais le tableau reçu.
 *
 * ⚠️ `null`, `undefined` et `[]` sont tous « passe-tout » pour `facetCatalogue` : ils
 * doivent donc produire la MÊME clé, sans quoi deux états équivalents manqueraient le cache.
 *
 * ⚠️ **Une facette multi-valeurs est TRIÉE avant d'entrer dans la clé** : `matchFilter`
 * teste l'appartenance (`isValueInFilter`), pas l'ordre — deux tableaux aux mêmes valeurs
 * dans un ordre différent filtrent IDENTIQUEMENT, et doivent donc produire la MÊME clé,
 * sans quoi un simple retoggle (retirer puis reposer une valeur) manquerait le cache sans
 * qu'aucun test ne le voie.
 */
export function cleFiltresTaxo(filtres: CatalogueTaxoFilters): string {
  const parts: string[] = []
  for (const f of FACETTES) {
    if (f === 'selectedRaccourcisEspeces') {
      parts.push(cleRaccourcis(filtres.selectedRaccourcisEspeces))
      continue
    }
    const v = filtres[f] as string | string[] | null | undefined
    if (v === null || v === undefined) parts.push('')
    else if (Array.isArray(v)) parts.push(v.length === 0 ? '' : [...v].sort().join('\u0002'))
    else parts.push(String(v))
  }
  return parts.join('\u0001')
}

/**
 * Clé du filtre de raccourcis : les raccourcis posés (triés, l'ordre de pose ne filtre pas
 * autrement) et les deux seuils, qui changent le résultat. Aucun posé ⇒ `''`, comme `null`.
 */
function cleRaccourcis(v: CatalogueTaxoFilters['selectedRaccourcisEspeces']): string {
  if (!v || v.ids.length === 0) return ''
  return `${[...v.ids].sort().join('\u0002')}\u0002${v.derniereAvant}\u0002${v.premiereDepuis}`
}

let cacheFacet: { catalogue: EspeceCatalogue[]; cle: string; resultat: EspeceCatalogue[] } | null = null

/**
 * Facettage du catalogue, calculé une fois et servi N fois.
 *
 * Substituable à `facetCatalogue(catalogue, filtres)` partout où l'appelant n'a pas besoin
 * d'un tableau qui lui soit propre — ce qui est le cas des trois consommateurs de la page,
 * qui ne mutent jamais le résultat.
 */
export function facetPartage(
  catalogue: EspeceCatalogue[],
  filtres: CatalogueTaxoFilters
): EspeceCatalogue[] {
  const cle = cleFiltresTaxo(filtres)
  if (cacheFacet && cacheFacet.catalogue === catalogue && cacheFacet.cle === cle) {
    return cacheFacet.resultat
  }
  const resultat = facetCatalogue(catalogue, filtres)
  cacheFacet = { catalogue, cle, resultat }
  return resultat
}

/**
 * Un menu à dériver : sa clé de filtre et la colonne qu'il énumère.
 *
 * ⛔ Plus de `translate` par entrée (story `backlog-libelles-fr-filtres-taxo`) : il n'était
 * déclaré que sur le règne, et c'est exactement ainsi que les quatre autres rangs sont restés
 * en latin. Le libellé vient désormais du registre (`optionsValeursFiltre`, champ
 * `valeursLatines` de `FilterDef`), par la clé du menu.
 */
export interface MenuADeriver {
  key: keyof CatalogueTaxoFilters
  col: keyof EspeceCatalogue
}

export interface OptionMenu {
  value: string
  label: string
  /**
   * Espèces du catalogue filtré par les AUTRES filtres qui portent cette valeur
   * (backlog-filtres-especes-4, AC3 : « Odonates (64) »). Comptées par `addEspeceNum` (INV-004) :
   * un taxon au genre ne compte pas, une sous-espèce compte pour son espèce.
   */
  nbEspeces: number
  /**
   * Série `backlog-noms-fr` (D-N11) : le latin, à montrer en SOUS-LIGNE de la suggestion, quand le
   * libellé est un nom français. Absent sur un axe qui n'est pas latin, sur une valeur sans nom
   * français (le libellé est déjà le latin) et sur une option d'homonymes, dont le libellé porte
   * déjà le latin entre parenthèses : jamais deux fois le même nom (D-N1). Affichage seul (D-N2).
   */
  detail?: string
  /**
   * Les alias du fichier des noms (`aliasSupra`) : cherchés par `filtrerSuggestionsRang`, montrés
   * seulement quand la saisie les a trouvés (« aussi : Lépidoptères »). Absent sans alias.
   */
  alias?: readonly string[]
}

/**
 * Le latin en sous-ligne d'une option d'un axe latin (D-N11), ou `undefined`. Rangs supra : romain
 * au rendu (D-N10).
 */
function detailLatin(key: string, value: string, label: string): string | undefined {
  if (!estAxeValeursLatines(key) || label === value || label.endsWith(`(${value})`)) return undefined
  return value
}

let cacheMenus: {
  catalogue: EspeceCatalogue[]
  cle: string
  resultat: Record<string, OptionMenu[]>
} | null = null

/**
 * Options des menus déroulants, calculées une fois et servies N fois.
 *
 * ⛔ **Seuls les menus REÇUS sont dérivés** (AC06). Avant cette story, le mémo itérait la
 * constante `DROPDOWNS` entière : un tenant qui a réglé `filters_config_arbre` sur deux
 * filtres payait **cinq** balayages et **cinq** tris `localeCompare`, dont trois pour des
 * menus qu'il ne rend pas.
 *
 * ⛔ **MAIS le calcul de `others` reste fondé sur les SIX facettes, pas sur les menus
 * rendus**, et c'est la nuance qui décide de la justesse. Chaque menu s'exclut lui-même du
 * facettage (`{ ...filtres, [key]: null }`), et une facette **active mais non rendue** —
 * typiquement posée par un clic dans l'arbre du vivant — doit continuer de filtrer les
 * autres menus. La restreindre aux menus rendus élargirait silencieusement toutes les
 * listes d'options dès qu'un filtre masqué-admin est actif.
 */
export function optionsMenusPartage(
  catalogue: EspeceCatalogue[],
  filtres: CatalogueTaxoFilters,
  menus: readonly MenuADeriver[]
): Record<string, OptionMenu[]> {
  // La clé porte les menus DEMANDÉS : deux montages qui n'affichent pas les mêmes menus
  // n'ont pas la même dérivation, et se servir l'un l'autre rendrait des listes absentes.
  const cle = `${cleFiltresTaxo(filtres)}\u0003${menus.map((m) => m.key).join(',')}`
  if (cacheMenus && cacheMenus.catalogue === catalogue && cacheMenus.cle === cle) {
    return cacheMenus.resultat
  }
  const out: Record<string, OptionMenu[]> = {}
  for (const { key, col } of menus) {
    const others = { ...filtres, [key]: null }
    const subset = facetCatalogue(catalogue, others)
    const especesParValeur = new Map<string, Set<number>>()
    for (const e of subset) {
      const v = e[col]
      if (typeof v !== 'string' || !v) continue
      let especes = especesParValeur.get(v)
      if (!especes) especesParValeur.set(v, (especes = new Set<number>()))
      addEspeceNum(especes, e)
    }
    // `value` = latin (store, URL, SQL), `label` = libellé résolu par le registre ; un axe
    // latin est re-trié sur son libellé, les autres gardent ce tri.
    out[key] = optionsValeursFiltre(
      key,
      Array.from(especesParValeur.keys()).sort((a, b) => a.localeCompare(b, 'fr'))
    ).map((o) => {
      const detail = detailLatin(key, o.value, o.label)
      const alias = isTaxonRangSupra(col) ? aliasSupra(col, o.value) : []
      return {
        ...o,
        nbEspeces: especesParValeur.get(o.value)!.size,
        ...(detail ? { detail } : {}),
        ...(alias.length ? { alias } : {}),
      }
    })
  }
  cacheMenus = { catalogue, cle, resultat: out }
  return out
}

let cacheVerdict: { catalogue: EspeceCatalogue[]; resultat: VerdictValeurUnique<ArbreTaxoKey> } | null = null

/**
 * Verdict « valeur unique » des rangs taxonomiques (backlog-filtres-especes-4, AC4, F11),
 * calculé une fois par catalogue chargé et servi à tous les montages (panneau, overlay, liste).
 *
 * ⛔ **La clé de cache est la SEULE référence du catalogue, et aucun filtre n'y entre** : c'est
 * ce qui garantit que poser un filtre ne masque aucun champ. Voir `filtresValeurUnique.ts`.
 */
export function verdictTaxoPartage(catalogue: EspeceCatalogue[]): VerdictValeurUnique<ArbreTaxoKey> {
  if (cacheVerdict && cacheVerdict.catalogue === catalogue) return cacheVerdict.resultat
  const resultat = verdictValeurUnique(domainesTaxoCatalogue(catalogue), ARBRE_TAXO_KEYS)
  cacheVerdict = { catalogue, resultat }
  return resultat
}

let cacheDomaineStatuts: { catalogue: EspeceCatalogue[]; resultat: DomaineStatutsCatalogue } | null = null

/**
 * Domaine des filtres Liste rouge et réglementaire (story `backlog-filtres-especes-5`), calculé
 * une fois par catalogue chargé, comme `verdictTaxoPartage` et pour la même raison : aucun filtre
 * n'y entre, donc poser une catégorie ne retire ni une portée ni une pastille.
 */
export function domaineStatutsPartage(catalogue: EspeceCatalogue[]): DomaineStatutsCatalogue {
  if (cacheDomaineStatuts && cacheDomaineStatuts.catalogue === catalogue) return cacheDomaineStatuts.resultat
  const resultat = domaineStatutsCatalogue(catalogue)
  cacheDomaineStatuts = { catalogue, resultat }
  return resultat
}

let cacheOptionsStatuts: {
  catalogue: EspeceCatalogue[]
  cle: string
  resultat: { lr: OptionLr[]; regl: OptionRegl[] }
} | null = null

/**
 * Pastilles Liste rouge et valeurs réglementaires avec leur nombre d'espèces, chacune comptée sur
 * le catalogue filtré par les AUTRES filtres (même règle que `optionsMenusPartage`) : une pastille
 * ne se compte pas sous ses propres catégories, sinon cocher VU mettrait EN à zéro.
 */
export function optionsStatutsPartage(
  catalogue: EspeceCatalogue[],
  filtres: CatalogueTaxoFilters,
  cible: CibleLr | null,
  domaine: DomaineStatutsCatalogue
): { lr: OptionLr[]; regl: OptionRegl[] } {
  const cle = `${cleFiltresTaxo(filtres)}\u0003${cible ? `${cible.portee}\u0002${cible.region ?? ''}` : ''}`
  if (cacheOptionsStatuts && cacheOptionsStatuts.catalogue === catalogue && cacheOptionsStatuts.cle === cle) {
    return cacheOptionsStatuts.resultat
  }
  const lr = cible ? optionsLr(facetCatalogue(catalogue, { ...filtres, selectedRedListCategory: null }), cible, domaine) : []
  const regl = optionsRegl(facetCatalogue(catalogue, { ...filtres, selectedStatutReglementaire: null }), domaine)
  const resultat = { lr, regl }
  cacheOptionsStatuts = { catalogue, cle, resultat }
  return resultat
}

let cacheArbre: { catalogue: EspeceCatalogue[]; cle: string; resultat: EspeceCatalogue[] } | null = null

/**
 * Story `backlog-filtres-especes-10` — le catalogue facetté SANS la lignée (règne → famille), dont
 * l'arbre du vivant tire sa sélection (`filtresHorsLignee`, `arbreFiltre.ts`).
 *
 * ⛔ **Son cache est SÉPARÉ de `cacheFacet`, et c'est la raison d'être de cette fonction.** Passer
 * par `facetPartage` avec une clé sans lignée évincerait, à chaque rendu, l'entrée que la liste et
 * les KPI y occupent avec la clé AVEC lignée : trois balayages de plus par geste, exactement ce que
 * B3 a retiré. Une entrée par dérivation, comme les autres caches de ce module.
 *
 * Conserve la propriété de `facetCatalogue` : sans facette active, la RÉFÉRENCE d'entrée est
 * rendue (c'est ce qui dit « aucun filtre » à `selectionDepuisCatalogues`).
 */
export function facetHorsLigneePartage(
  catalogue: EspeceCatalogue[],
  filtres: CatalogueTaxoFilters
): EspeceCatalogue[] {
  const horsLignee = filtresHorsLignee(filtres)
  const cle = cleFiltresTaxo(horsLignee)
  if (cacheArbre && cacheArbre.catalogue === catalogue && cacheArbre.cle === cle) return cacheArbre.resultat
  const resultat = facetCatalogue(catalogue, horsLignee)
  cacheArbre = { catalogue, cle, resultat }
  return resultat
}

/**
 * Vide les caches. **Réservé aux tests** — la page n'en a pas besoin (les caches sont
 * invalidés par la référence du catalogue et par la clé de filtres).
 *
 * ⚠️ Sans lui, un test qui compte les appels à `facetCatalogue` lirait le cache laissé par
 * le test précédent et compterait **zéro**, c'est-à-dire un succès pour la mauvaise raison.
 */
export function _viderCachesDerivation(): void {
  cacheFacet = null
  cacheMenus = null
  cacheVerdict = null
  cacheDomaineStatuts = null
  cacheOptionsStatuts = null
  cacheArbre = null
}
