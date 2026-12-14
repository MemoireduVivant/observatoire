// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Combien d'espèces sous ce taxon ?
/**
 * P3 : le compteur d'espèces d'un taxon contre la liste qu'on montre sous ce taxon.
 *
 * DEUX SURFACES, décision du projet du 2026-09-29. L'AC16 à la lettre (« liste comptée par
 * `cleEspece`, jamais `rows.length` ») rendait P3 VERTE sur le défaut qu'elle existe pour trouver,
 * mesuré dans la baseline :
 *
 *   · FICHE TAXON : compteur `/stats` (`kpi.nb_especes`) contre la liste `/especes` comptée par
 *     `cleEspece` (INV-004). ✅ AC16 à la lettre. Cette surface attrape un COMPTEUR gonflé (un
 *     genre compté comme espèce) : compter les lignes y rendrait la paire verte sur ce défaut-là.
 *   · ARBRE DE `/especes` : compteur du nœud (`deriveTaxonKpi`, le code livré de la card mise en
 *     avant taxon) contre le NOMBRE DE CARDS que la page rend sous ce nœud, par la chaîne livrée de
 *     la zone des cards (`facetCatalogue` sur la facette que pose le clic, puis
 *     `filterAndSortCatalogue` sans recherche). ⛔ Ici, et ici seulement, la liste se compte en
 *     cards : le compteur de l'arbre EST déjà `cleEspece` sur les lignes du feed, donc compter les
 *     cards par `cleEspece` recalculerait le compteur lui-même. C'est là que vivait le défaut : 667
 *     cards sous « 504 espèces » (Aves, sur une base réelle), 11 340 cards sous 9 555.
 *     ⚠️ Les cards passent par `filterAndSortCatalogue` et JAMAIS par `lignes.length` du feed : le
 *     chantier B garde les non-espèces dans le FEED (elles portent des observations du total) et
 *     les retire de la LISTE dans cette fonction. Compter le feed resterait rouge après B, sur une
 *     page juste (revue adverse du 2026-09-29).
 *
 * ⛔ CAS OBLIGATOIRE : `classe = ''` (24 121 observations, 26 espèces, 54 cards sur une base
 * réelle). Une P3 qui n'échantillonne que des taxons bien nommés est verte sur la branche exacte où
 * le produit ment (M-b). ⚠️ Depuis `175bf8bc` (compaction des rangs, 2026-09-22), l'arbre ne crée PLUS de nœud
 * « Classe non renseignée » : un rang vide ne produit aucun segment (`ligneeRangsRenseignes`), et
 * ces espèces s'accrochent au rang renseigné le plus proche. La version précédente de cette paire
 * mesurait donc un nœud que le visiteur ne voit pas. Le cas est désormais mesuré LÀ OÙ IL VIT :
 * pour chaque rang vide présent dans le feed, le nœud renseigné le plus proche au-dessus qui porte
 * le plus de ces taxons (`noeudsPortantRangsVides`). Un nom de rang vide n'a pas de fiche (aucun
 * `cd_ref`) : il n'est mesuré que sur la surface de l'arbre.
 *
 * ⚠️ Limite connue du côté fiche : la route `/especes` d'une fiche taxon ne sert pas `cd_ref_sp`
 * (`TaxonEspeceItem`), donc `cleEspece` y retombe sur le `cd_ref` (état `undefined` d'INV-004). La
 * liste étant déjà repliée par espèce représentative et bornée aux espèces côté SQL
 * (`SQL_EST_ESPECE`), c'est juste aujourd'hui ; si la route servait un jour un genre, la sonde le
 * compterait comme une espèce. Consigné : `CONC-0-FICHE-TAXON-SANS-SP`.
 *
 * ÉTAGE CHER (D-C0-5) : l'écart dépend de la proportion réelle de sous-espèces, de genres et de
 * rangs non renseignés dans la base du tenant. Il faudrait l'inventer pour le fixturer, et
 * l'inventer est exactement le bug.
 */
import { cleEspece } from '@/lib/especeComptable'
import { estRegneInclus } from '@/lib/perimetreRegnesCore'
import { estRangVide } from '@/lib/taxonLignee'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { deriveTaxonKpi } from '@/app/especes/EspecesPageClient'
import { filterAndSortCatalogue } from '@/components/especes/Zone5Especes'
import { facetCatalogue, type CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { champ, lireCatalogue, lireNombre } from '../lectures'
import { absente, Indetermine, serie, valeur, type Contexte, type Paire, type Point, type Rejeu } from '../types'

type Rang = 'phylum' | 'classe' | 'ordre' | 'famille'
/** Rangs dont l'absence est mesurée, et l'ordre des rangs au-dessus (du plus proche au plus loin). */
const RANGS_VIDES: readonly Rang[] = ['phylum', 'classe', 'ordre', 'famille']
const ORDRE_RANGS: readonly TaxonRangSupra[] = ['regne', 'phylum', 'classe', 'ordre', 'famille']
/** La facette que pose un clic sur un nœud de l'arbre (miroir de `RANG_TO_FILTER_KEY` de la page). */
const FACETTE_DU_RANG: Record<TaxonRangSupra, keyof CatalogueTaxoFilters> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
}

interface NoeudArbre {
  readonly rang: TaxonRangSupra
  readonly nom: string
}
/** Combien de taxons nommés par rang : les plus fournis en cards. */
const TAXONS_NOMMES: readonly [Rang, number][] = [
  ['classe', 3],
  ['ordre', 1],
  ['famille', 1],
]

interface TaxonNomme {
  readonly rang: Rang
  readonly nom: string
  readonly cdRef: number
}

const P3: Paire = {
  id: 'P3',
  question: 'Combien d’espèces sous ce taxon ?',
  etageCher:
    'L’écart dépend de la proportion réelle de sous-espèces, de genres et de rangs non renseignés dans la ' +
    'base du tenant : il faudrait l’inventer pour le fixturer, et l’inventer est exactement le bug.',
  // Le feed (≈ 11 000 lignes) plus cinq listes de fiche, dont Insecta (≈ 8 000 sur une base régionale).
  budgetLignes: 100_000,
  prerequis: {
    relations: ['observatoire_especes_catalogue', 'observatoire_taxon_rangs', 'observatoire_taxon_especes'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [
        {
          nom: 'compteur de la fiche taxon (GET /api/taxons/[rang]/[cd_ref]/stats/, kpi.nb_especes)',
          lecture: { mode: 'directe', pourquoi: 'aucun cache serveur de résultat ; fetch Node sans cache HTTP' },
        },
        {
          nom: 'compteur du nœud de l’arbre de /especes (deriveTaxonKpi sur le feed servi)',
          lecture: {
            mode: 'cachee',
            ageMax: '24 h (`unstable_cache`, tag `especes-catalogue`)',
            cle: 'arguments d’`unstable_cache` : la query string n’y entre pas',
            invalidation:
              'POST /api/admin/revalidate-catalogue ; sans effet sur le verdict de cette surface, les deux côtés ' +
              'étant lus dans le MÊME instantané du feed',
          },
        },
      ],
    },
    B: {
      nature: 'route',
      surfaces: [
        {
          nom: 'liste d’espèces de la fiche taxon (GET /api/taxons/[rang]/[cd_ref]/especes/), comptée par cleEspece',
          lecture: { mode: 'directe', pourquoi: 'aucun cache serveur de résultat ; fetch Node sans cache HTTP' },
        },
        {
          nom: 'cards de /especes sous ce nœud (facetCatalogue puis filterAndSortCatalogue), une par card',
          lecture: {
            mode: 'cachee',
            ageMax: '24 h (`unstable_cache`, tag `especes-catalogue`)',
            cle: 'arguments d’`unstable_cache` : la query string n’y entre pas',
            invalidation: 'POST /api/admin/revalidate-catalogue ; même instantané que le compteur de l’arbre',
          },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const feed = (await lireCatalogue(ctx)).filter((e) => estRegneInclus(e.regne, ctx.perimetre))
    const a: Point[] = []
    const b: Point[] = []

    for (const t of taxonsNommes(feed)) {
      const cle = `fiche taxon · ${t.rang} ${t.nom} (${t.cdRef})`
      a.push({ cle, v: await compteurFiche(ctx, t) })
      b.push({ cle, v: await listeFiche(ctx, t) })
    }

    for (const n of noeudsArbre(feed)) {
      const cle = cleArbre(n.rang, n.nom)
      const cards = filterAndSortCatalogue(facetCatalogue(feed, { [FACETTE_DU_RANG[n.rang]]: n.nom }), '')
      a.push({ cle, v: valeur(deriveTaxonKpi(feed, n.rang, n.nom).nbEspeces), lectureCachee: true })
      b.push({ cle, v: valeur(cards.length), lectureCachee: true })
    }
    return { A: serie(a), B: serie(b) }
  },

  rejouer(releve): Rejeu | null {
    const pts = champ(releve, 'P3', 'echantillon')
    if (!Array.isArray(pts) || pts.length === 0) return null
    const a: Point[] = []
    const b: Point[] = []
    for (const p of pts) {
      const rang = String(champ(p, 'rang'))
      const nom = String(champ(p, 'nom') ?? '')
      const cd = champ(p, 'cd_ref')
      const cdRefs = champ(p, 'B_liste_fiche_route_cd_refs')
      if (typeof cd === 'number' && Array.isArray(cdRefs)) {
        const cle = `fiche taxon · ${rang} ${nom} (${cd})`
        a.push({ cle, v: lireNombre(champ(p, 'A_compteur_fiche_route'), 'A_compteur_fiche_route') })
        // Le relevé archive les `cd_ref` servis, sans `cd_ref_sp` : `cleEspece` retombe sur le
        // `cd_ref` (état `undefined` d'INV-004), comme sur la route de l'époque.
        b.push({ cle, v: valeur(new Set(cdRefs.map((c) => cleEspece(Number(c), undefined))).size) })
      }
    }
    for (const p of pts) {
      const nom = String(champ(p, 'nom') ?? '')
      // Les points « rang non renseigné » du relevé mesuraient un nœud que l'arbre ne rendait déjà
      // plus (la compaction `175bf8bc` est dans le code de la baseline) : ils ne sont pas rejoués.
      if (nom === '') continue
      for (const k of ['especes_compteur_feed', 'especes_cards_feed']) {
        if (champ(p, k) === undefined) throw new Error(`point ${String(champ(p, 'rang'))} ${nom} sans champ ${k}`)
      }
      const cle = cleArbre(String(champ(p, 'rang')) as TaxonRangSupra, nom)
      a.push({ cle, v: lireNombre(champ(p, 'especes_compteur_feed'), 'especes_compteur_feed'), lectureCachee: true })
      b.push({ cle, v: lireNombre(champ(p, 'especes_cards_feed'), 'especes_cards_feed'), lectureCachee: true })
    }
    return {
      A: serie(a),
      B: serie(b),
      fraicheur: {
        attestee: true,
        comment: 'les points de l’arbre lisent leurs deux côtés dans le même instantané ; les points de fiche sont directs',
      },
    }
  },
}

function cleArbre(rang: TaxonRangSupra, nom: string): string {
  return `arbre /especes · ${rang} ${nom}`
}

/**
 * Les nœuds de l'arbre mesurés : les taxons nommés les plus fournis, puis ceux qui portent les
 * rangs vides. Dédupliqués par `(rang, nom)` : deux homonymes de `cd_ref` distincts sont UN seul
 * nœud de l'arbre (sa clé est `${rang}:${nom}`), et `serie()` refuserait la clé en double.
 */
export function noeudsArbre(feed: readonly EspeceCatalogue[]): NoeudArbre[] {
  const out = new Map<string, NoeudArbre>()
  for (const n of [...taxonsNommes(feed), ...noeudsPortantRangsVides(feed)]) {
    out.set(`${n.rang}:${n.nom}`, { rang: n.rang, nom: n.nom })
  }
  return [...out.values()]
}

/**
 * ⛔ AC16, là où le cas vit depuis la compaction : pour chaque rang vide présent dans le feed, le
 * nœud renseigné le plus proche AU-DESSUS qui porte le plus de ces taxons. C'est sous ce nœud que
 * l'arbre accroche une espèce sans classe, donc là que son compteur et ses cards se lisent.
 */
export function noeudsPortantRangsVides(feed: readonly EspeceCatalogue[]): NoeudArbre[] {
  const out: NoeudArbre[] = []
  for (const rang of RANGS_VIDES) {
    const auDessus = ORDRE_RANGS.slice(0, ORDRE_RANGS.indexOf(rang)).reverse()
    const compte = new Map<string, { noeud: NoeudArbre; n: number }>()
    for (const e of feed) {
      if (!estRangVide(e[rang])) continue
      const r = auDessus.find((x) => !estRangVide(e[x]))
      if (!r) continue
      const nom = e[r] as string
      const c = compte.get(`${r}:${nom}`) ?? { noeud: { rang: r, nom }, n: 0 }
      c.n++
      compte.set(`${r}:${nom}`, c)
    }
    // Le plus fourni ; à égalité, le rang le plus proche (le plus précis), puis le nom.
    const profondeur = (n: NoeudArbre) => ORDRE_RANGS.indexOf(n.rang)
    const meilleur = [...compte.values()].sort(
      (x, y) => y.n - x.n || profondeur(y.noeud) - profondeur(x.noeud) || x.noeud.nom.localeCompare(y.noeud.nom)
    )[0]
    if (meilleur) out.push(meilleur.noeud)
  }
  return out
}

/** Les taxons nommés les plus fournis en cards, par rang ; départagés par nom (déterministe). */
export function taxonsNommes(feed: readonly EspeceCatalogue[]): TaxonNomme[] {
  const out: TaxonNomme[] = []
  for (const [rang, combien] of TAXONS_NOMMES) {
    const compte = new Map<string, { nom: string; cdRef: number; n: number }>()
    for (const e of feed) {
      const nom = e[rang]
      const cd = e[`cd_ref_${rang}`]
      if (!nom || cd === null || cd === undefined) continue
      const k = `${nom}\u0001${cd}`
      const c = compte.get(k) ?? { nom, cdRef: cd, n: 0 }
      c.n++
      compte.set(k, c)
    }
    ;[...compte.values()]
      .sort((x, y) => y.n - x.n || x.nom.localeCompare(y.nom))
      .slice(0, combien)
      .forEach((c) => out.push({ rang, nom: c.nom, cdRef: c.cdRef }))
  }
  return out
}

async function compteurFiche(ctx: Contexte, t: TaxonNomme) {
  const r = await ctx.get(`/api/taxons/${t.rang}/${t.cdRef}/stats/`)
  ctx.compter(1)
  if (r.statut !== 200) return absente(`fiche taxon en ${r.statut}`)
  return lireNombre(champ(r.corps, 'kpi', 'nb_especes'), 'kpi.nb_especes')
}

async function listeFiche(ctx: Contexte, t: TaxonNomme) {
  const r = await ctx.get(`/api/taxons/${t.rang}/${t.cdRef}/especes/`)
  if (r.statut !== 200) return absente(`liste de la fiche taxon en ${r.statut}`)
  const especes = champ(r.corps, 'especes')
  if (!Array.isArray(especes)) throw new Indetermine(`/api/taxons/${t.rang}/${t.cdRef}/especes/ sans tableau especes`)
  ctx.compter(especes.length)
  const cles = new Set<number>()
  for (const it of especes as Record<string, unknown>[]) {
    // INV-004 : `cd_ref_sp` absent de l'item ⇒ `undefined` ⇒ repli sur `cd_ref` ; `null` ⇒ pas une espèce.
    const sp = 'cd_ref_sp' in it ? (it.cd_ref_sp === null ? null : Number(it.cd_ref_sp)) : undefined
    const cd = Number(it.cd_ref)
    // Un `cd_ref` illisible fondrait tous les `NaN` en une seule clé : sous-comptage muet.
    if (!Number.isInteger(cd) || (sp !== undefined && sp !== null && !Number.isInteger(sp))) {
      throw new Indetermine(`/api/taxons/${t.rang}/${t.cdRef}/especes/ : identifiant illisible (${String(it.cd_ref)})`)
    }
    const k = cleEspece(cd, sp)
    if (k !== null) cles.add(k)
  }
  return valeur(cles.size)
}

export default P3
