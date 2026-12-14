// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Dernière étape de la relecture des noms français (série `backlog-noms-fr`, story 1, T5) : la
 * liste courte à valider, puis l'intégration des décisions dans `noms-fr.tsv`.
 *
 *   npx tsx scripts/noms-fr/valider.ts liste [relecture-sources-wiki.csv] [sortie.csv]
 *   npx tsx scripts/noms-fr/valider.ts integrer [liste-validee.csv]
 *
 * `liste` ne garde du fichier enrichi que ce qu'un relecteur peut trancher d'un coup d'œil, les
 * règles du guide (`docs/conventions/noms-francais.md`) déjà appliquées :
 *  - `manquant` : une valeur supra absente du fichier, dont la proposition a au moins deux sources
 *    d'accord, n'est pas une liste, tient en 28 caractères, est au pluriel et diffère du latin ;
 *  - `changement` : une entrée existante dont la proposition change le nom (Q-N1, le nom d'usage),
 *    mêmes règles de forme ; l'ancien nom devient un alias ;
 *  - `surcharge` : une espèce dont la proposition remplace le titre actuel, sans parenthèse ;
 *  - `identique-latin` : une entrée du seed dont le nom est le latin, à retirer (inerte).
 * Chaque ligne arrive avec `decision` à `garder` (`rejeter` pour `identique-latin`), le nom retenu,
 * ses alias et sa source préremplis : le relecteur corrige ce qui est faux, rien n'est validé ici.
 *
 * `integrer` applique les lignes gardées au TSV, avec leur source et leurs alias, puis relit le
 * résultat par le générateur. Il refuse, ligne de la liste à l'appui : une décision autre que
 * `garder` ou `rejeter` (un `a-trancher` oublié), un nom gardé qui enfreint les règles de forme, une
 * source inconnue, une source `editorial` sans note qui cite sa référence, des décisions mêlées
 * sur le bloc `identique-latin` (la décision vaut pour toutes les lignes du TSV dont le nom est le
 * latin, observées ou non).
 */
import fs from 'fs'
import path from 'path'
import { ecrireCsv, exigerEntree, lireCsv, relectureParDefaut } from './enrichir-inat'
import { cleNom } from './enrichir-gbif'
import { RANGS_NOMS_FR, SOURCES_NOMS_FR, lireNomsFr } from './generer'

export const ENTETE_LISTE = [
  'bloc', 'decision', 'rang', 'lb_nom', 'cd_ref', 'nb_obs', 'nom_actuel', 'nom_retenu', 'alias', 'source', 'appui', 'wiki_phrase', 'note',
] as const
type ColonneListe = (typeof ENTETE_LISTE)[number]
export type LigneListe = Record<ColonneListe, string>

const LONGUEUR_MAX_SUPRA = 28
const SAVANT = /(?:idés|idées|inés|ptères|iformes|acés|odes|ides)$/i

const capitaliser = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Une liste (« Hérons et apparentés », « Ibis, Spatules ») n'est pas un nom de groupe (D-N9). */
const estListe = (nom: string) => /,| et |&|"|apparent|\(|\//i.test(nom)

/** Pluriel au dernier mot (« Grèbes », « Sphinx ») ; un singulier nomme un individu. */
const auPluriel = (nom: string) => /[sxz]$/i.test(nom.trim().split(/\s+/).pop() ?? '')

/** Le motif de rejet d'un nom de rang supra, ou `null` s'il passe les règles de forme. */
export function motifRejetSupra(nom: string, latin: string): string | null {
  if (!nom) return 'aucune proposition'
  if (estListe(nom)) return 'liste'
  if (nom.length > LONGUEUR_MAX_SUPRA) return `plus de ${LONGUEUR_MAX_SUPRA} caractères`
  if (nom.toLowerCase() === latin.toLowerCase()) return 'identique au latin'
  if (!auPluriel(nom)) return 'singulier'
  return null
}

/** Les noms d'une colonne de source (`a, b`, `a | b`, `a (TAXREF) | b (ITIS)`). */
function noms(brut: string): string[] {
  return brut
    .split(/\s*\|\s*|,\s*/)
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter(Boolean)
}

interface Sources {
  taxref: string[]
  inat: string[]
  gbif: string[]
  wiki: string[]
}

function sourcesDe(l: Record<string, string>): Sources {
  const gbif = (l.gbif_fr ?? '').split(/\s*\|\s*/).filter(Boolean)
  return {
    taxref: [...noms(l.brouillon_taxref ?? ''), ...gbif.filter((g) => /\(TAXREF\)/i.test(g)).flatMap(noms)],
    inat: noms(l.inat_fr ?? ''),
    gbif: gbif.filter((g) => !/\(TAXREF\)/i.test(g)).flatMap(noms),
    wiki: noms(l.wiki_fr ?? ''),
  }
}

const contient = (liste: string[], nom: string) => liste.some((x) => cleNom(x) === cleNom(nom))

/** La source du TSV : la proposition de TaxRef d'abord, d'iNaturalist ensuite, sinon un choix éditorial. */
export function sourceDuNom(nom: string, s: Sources): 'taxref-relu' | 'inat-relu' | 'editorial' {
  if (contient(s.taxref, nom)) return 'taxref-relu'
  if (contient(s.inat, nom)) return 'inat-relu'
  return 'editorial'
}

function appui(nom: string, s: Sources): string {
  const qui = [
    contient(s.taxref, nom) && 'TaxRef',
    contient(s.inat, nom) && 'iNaturalist',
    contient(s.gbif, nom) && 'GBIF',
    contient(s.wiki, nom) && 'Wikipédia',
  ].filter(Boolean)
  return qui.join(', ')
}

/** Les noms savants que les sources citent (« Falconidés ») : alias cherchables, jamais affichés. */
function aliasSavants(retenu: string, latin: string, s: Sources): string[] {
  const vus = new Set([cleNom(retenu), cleNom(latin)])
  const out: string[] = []
  for (const n of [...s.taxref, ...s.gbif, ...s.wiki]) {
    const c = cleNom(n)
    if (vus.has(c) || n.includes(' ') || !SAVANT.test(n)) continue
    vus.add(c)
    out.push(capitaliser(n))
  }
  return out
}

const ordreLigne = (a: LigneListe, b: LigneListe) =>
  ENTREES_BLOC.indexOf(a.bloc) - ENTREES_BLOC.indexOf(b.bloc) ||
  RANGS_NOMS_FR.indexOf(a.rang as (typeof RANGS_NOMS_FR)[number]) - RANGS_NOMS_FR.indexOf(b.rang as (typeof RANGS_NOMS_FR)[number]) ||
  Number(b.nb_obs) - Number(a.nb_obs)
const ENTREES_BLOC = ['changement', 'manquant', 'surcharge', 'identique-latin']

/** La liste courte, depuis les lignes du fichier enrichi (`relecture-<base>-sources-wiki.csv`). */
export function preparerListe(lignes: readonly Record<string, string>[]): LigneListe[] {
  const out: LigneListe[] = []
  for (const l of lignes) {
    const s = sourcesDe(l)
    const prop = capitaliser((l.proposition ?? '').trim())
    const base = { rang: l.rang, lb_nom: l.lb_nom, cd_ref: l.cd_ref, nb_obs: l.nb_obs, wiki_phrase: l.wiki_phrase ?? '', note: '' }

    if (l.statut === 'manquant') {
      if (l.confiance !== 'forte' || motifRejetSupra(prop, l.lb_nom)) continue
      out.push({
        ...base, bloc: 'manquant', decision: 'garder', nom_actuel: '', nom_retenu: prop,
        alias: aliasSavants(prop, l.lb_nom, s).join(' | '), source: sourceDuNom(prop, s), appui: appui(prop, s),
      })
    } else if (l.statut === 'existant') {
      const actuel = l.nom_fr
      const identiqueLatin = actuel.toLowerCase() === l.lb_nom.toLowerCase()
      const change = prop && prop.toLowerCase() !== actuel.toLowerCase() && !motifRejetSupra(prop, l.lb_nom)
      if (change) {
        // Une graphie corrigée (« Émydidés ») n'a pas besoin d'alias : la recherche ignore les accents.
        const alias = !identiqueLatin && cleNom(actuel) !== cleNom(prop) ? [actuel] : []
        out.push({
          ...base, bloc: 'changement', decision: 'garder', nom_actuel: actuel, nom_retenu: prop,
          alias: alias.join(' | '), source: sourceDuNom(prop, s), appui: appui(prop, s),
        })
      } else if (identiqueLatin) {
        out.push({
          ...base, bloc: 'identique-latin', decision: 'rejeter', nom_actuel: actuel, nom_retenu: '', alias: '', source: '', appui: '',
          note: 'nom identique au latin : inerte, l’affichage montre déjà le latin',
        })
      }
    } else if (l.statut === 'espece') {
      const titre = (l.note ?? '').match(/^titre actuel : ([^;]+)/)?.[1]?.trim() ?? ''
      if (!prop || /\(/.test(prop) || cleNom(prop) === cleNom(titre)) continue
      out.push({
        ...base, bloc: 'surcharge', decision: 'garder', nom_actuel: titre, nom_retenu: prop,
        alias: '', source: sourceDuNom(prop, s), appui: appui(prop, s),
      })
    }
  }
  return out.sort(ordreLigne)
}

const ENTETE_TSV = 'cd_ref\trang\tlb_nom\tnom_fr\tsource\talias'

interface LigneTsv {
  cdRef: string
  rang: string
  lbNom: string
  nomFr: string
  source: string
  alias: string[]
}

const separerAlias = (brut: string) => brut.split('|').map((a) => a.trim()).filter(Boolean)
const cleTsv = (rang: string, lbNom: string) => `${rang}\u0000${lbNom}`
const nomEstLeLatin = (l: LigneTsv) => l.nomFr.toLowerCase() === l.lbNom.toLowerCase()

/** Le TSV après application des décisions ; les lignes modifiées, pour le Change Log (AC2). */
export function integrerDecisions(tsv: string, liste: readonly LigneListe[]): { tsv: string; modifiees: string[] } {
  const [entete, ...brutes] = tsv.replace(/\r\n/g, '\n').split('\n')
  if (entete !== ENTETE_TSV) throw new Error(`noms-fr.tsv : en-tête attendu « ${ENTETE_TSV.replace(/\t/g, ' ⇥ ')} »`)
  const lignes = new Map<string, LigneTsv>()
  for (const b of brutes.filter((x) => x.trim() !== '')) {
    const [cdRef, rang, lbNom, nomFr, source, alias = ''] = b.split('\t').map((c) => c.trim())
    lignes.set(cleTsv(rang, lbNom), { cdRef, rang, lbNom, nomFr, source, alias: separerAlias(alias) })
  }

  const modifiees: string[] = []
  liste.forEach((l, i) => {
    const echec = (raison: string) => {
      throw new Error(`liste à valider, ligne ${i + 2} (${l.rang} ${l.lb_nom}) : ${raison}`)
    }
    if (l.decision !== 'garder' && l.decision !== 'rejeter') echec(`décision « ${l.decision} » : garder ou rejeter`)
    if (l.decision === 'rejeter' || l.bloc === 'identique-latin') return
    const nom = l.nom_retenu.trim()
    if (!(SOURCES_NOMS_FR as readonly string[]).includes(l.source)) echec(`source « ${l.source} » inconnue (${SOURCES_NOMS_FR.join(', ')})`)
    // Le guide : un nom `editorial` cite sa référence dans la note de relecture, rien d'inventé.
    if (l.source === 'editorial' && !l.note.trim()) echec('source editorial sans note : citez la référence du nom')
    if (l.rang !== 'espece') {
      const motif = motifRejetSupra(nom, l.lb_nom)
      if (motif) echec(`« ${nom} » refusé : ${motif}`)
    } else if (!nom) echec('nom retenu vide')
    const cle = cleTsv(l.rang, l.lb_nom)
    const avant = lignes.get(cle)
    if (l.bloc === 'changement' && !avant) echec('entrée absente du TSV')
    if (l.bloc !== 'changement' && avant) echec('entrée déjà dans le TSV')
    const alias = [...new Set([...(avant?.alias ?? []), ...separerAlias(l.alias)])]
    lignes.set(cle, { cdRef: avant?.cdRef || l.cd_ref, rang: l.rang, lbNom: l.lb_nom, nomFr: nom, source: l.source, alias })
    modifiees.push(avant ? `${l.rang} ${l.lb_nom} : « ${avant.nomFr} » → « ${nom} »` : `${l.rang} ${l.lb_nom} : « ${nom} » (nouveau)`)
  })

  const identiques = new Set(liste.filter((l) => l.bloc === 'identique-latin').map((l) => l.decision))
  if (identiques.size > 1) throw new Error('liste à valider : le bloc identique-latin mêle garder et rejeter ; la décision vaut pour toutes ces lignes')
  if (identiques.has('rejeter')) {
    for (const [cle, l] of lignes) {
      if (!nomEstLeLatin(l)) continue
      lignes.delete(cle)
      modifiees.push(`${l.rang} ${l.lbNom} : « ${l.nomFr} » retiré (identique au latin)`)
    }
  }

  const rangDe = (r: string) => RANGS_NOMS_FR.indexOf(r as (typeof RANGS_NOMS_FR)[number])
  const triees = [...lignes.values()].sort((a, b) => rangDe(a.rang) - rangDe(b.rang) || (a.lbNom < b.lbNom ? -1 : a.lbNom > b.lbNom ? 1 : 0))
  const sortie = [ENTETE_TSV, ...triees.map((l) => [l.cdRef, l.rang, l.lbNom, l.nomFr, l.source, l.alias.join(' | ')].join('\t'))].join('\n') + '\n'
  lireNomsFr(sortie) // les refus du générateur valent ici aussi (doubles, homonymes, alias)
  return { tsv: sortie, modifiees }
}

function main(): void {
  const [commande, entreeArg, sortieArg] = process.argv.slice(2)
  const lire = (chemin: string) => {
    const [entete, ...brutes] = lireCsv(fs.readFileSync(chemin, 'utf8'))
    return brutes.map((l) => Object.fromEntries(entete.map((c, k) => [c, l[k] ?? ''])))
  }
  if (commande === 'integrer') {
    const listeChemin = entreeArg ?? relectureParDefaut('-a-valider')
    exigerEntree(listeChemin, 'valider.ts liste')
    const tsvChemin = path.join(__dirname, '..', '..', 'src', 'lib', 'nomsFr', 'noms-fr.tsv')
    const { tsv, modifiees } = integrerDecisions(fs.readFileSync(tsvChemin, 'utf8'), lire(listeChemin) as unknown as LigneListe[])
    fs.writeFileSync(tsvChemin, tsv)
    console.log(`${path.relative(process.cwd(), tsvChemin)} : ${modifiees.length} lignes modifiées.\n${modifiees.join('\n')}`)
    console.log('Puis : npm run noms-fr:generer')
    return
  }
  if (commande !== 'liste') throw new Error('usage : valider.ts liste|integrer [entree.csv] [sortie.csv]')
  const entree = entreeArg ?? relectureParDefaut('-sources-wiki')
  exigerEntree(entree, 'enrichir-wiki.ts')
  const sortie = sortieArg ?? entree.replace(/-sources-wiki\.csv$/, '-a-valider.csv')
  const liste = preparerListe(lire(entree))
  fs.writeFileSync(sortie, ecrireCsv([[...ENTETE_LISTE], ...liste.map((l) => ENTETE_LISTE.map((c) => l[c]))]))
  const compte = (b: string) => liste.filter((l) => l.bloc === b).length
  console.log(
    `${path.relative(process.cwd(), sortie)} : ${liste.length} lignes ; changement ${compte('changement')}, manquant ${compte('manquant')}, surcharge ${compte('surcharge')}, identique-latin ${compte('identique-latin')}.`,
  )
}

if (process.argv[1] && /noms-fr[\\/]valider\.ts$/.test(process.argv[1])) main()
