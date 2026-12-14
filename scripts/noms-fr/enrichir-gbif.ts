// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Troisième source de la relecture des noms français, et l'accord entre sources (série
 * `backlog-noms-fr`, story 1, T5).
 *
 *   npx tsx scripts/noms-fr/enrichir-gbif.ts [relecture-inat.csv] [sortie.csv]
 *
 * Lit le CSV enrichi par `enrichir-inat.ts` et ajoute :
 *  - `gbif_fr` : les noms français que GBIF agrège (TaxRef, Catalogue of Life, ITIS…), chacun avec
 *    ses sources, séparés par ` | ` ;
 *  - `accord` : combien de sources INDÉPENDANTES (TaxRef, iNaturalist, une source de GBIF autre que
 *    TaxRef) donnent le nom proposé, à la casse et au nombre près ;
 *  - `confiance` : `forte` (2 sources ou plus), `a-verifier` (iNaturalist seul : souvent une
 *    traduction de l'anglais, « Perlides vertes » pour *Green Stoneflies*), `aucune` (pas de nom).
 *  - `proposition` : le nom à relire en premier (le plus partagé, iNaturalist à égalité).
 * La colonne anglaise `inat_en` est déplacée en dernière position : elle aide à départager, ce
 * n'est pas une proposition.
 *
 * Rien n'est validé ici : le relecteur tranche ligne à ligne. GBIF : `species/match` (nom et rang
 * stricts) puis `species/{key}/vernacularNames`, langue `fra`. Cache à côté de la sortie (son nom,
 * `.csv` remplacé par `.gbif.cache.json`).
 */
import fs from 'fs'
import path from 'path'
import { ecrireCsv, exigerEntree, lireCsv, relectureParDefaut } from './enrichir-inat'

const RANG_GBIF: Record<string, string> = {
  regne: 'KINGDOM', phylum: 'PHYLUM', classe: 'CLASS', ordre: 'ORDER', famille: 'FAMILY', espece: 'SPECIES',
}

export interface NomGbif {
  nom: string
  source: string
}

/** Forme de comparaison : casse, accents et pluriel en `s`/`x` final ignorés (« Taupin » = « Taupins »). */
export function cleNom(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ')
    .trim()
    .split(' ')
    .map((m) => m.replace(/[sx]$/, ''))
    .join(' ')
}

export interface Accord {
  proposition: string
  accord: number
  confiance: 'forte' | 'a-verifier' | 'aucune'
}

/**
 * Le nom à relire en premier et le nombre de sources indépendantes qui le donnent. TaxRef compte
 * une fois, qu'il vienne du brouillon ou de GBIF ; Wikipédia (`enrichir-wiki.ts`) est une source de plus.
 */
export function calculerAccord(taxref: string, inat: string, gbif: readonly NomGbif[], wiki: readonly string[] = []): Accord {
  const sourcesParCle = new Map<string, { nom: string; sources: Set<string> }>()
  const ajouter = (nom: string, source: string) => {
    for (const morceau of nom.split(',').map((s) => s.trim()).filter(Boolean)) {
      const cle = cleNom(morceau)
      const e = sourcesParCle.get(cle) ?? { nom: morceau, sources: new Set<string>() }
      e.sources.add(source)
      sourcesParCle.set(cle, e)
    }
  }
  if (inat) ajouter(inat, 'inat')
  if (taxref) ajouter(taxref, 'taxref')
  for (const g of gbif) ajouter(g.nom, /taxref/i.test(g.source) ? 'taxref' : `gbif:${g.source}`)
  for (const w of wiki) ajouter(w, 'wikipedia')
  if (sourcesParCle.size === 0) return { proposition: '', accord: 0, confiance: 'aucune' }
  // Le plus partagé ; à égalité, le nom d'iNaturalist (nom de groupe au pluriel, D-N9).
  const cleInat = inat ? cleNom(inat.split(',')[0].trim()) : ''
  const classes = [...sourcesParCle.entries()].sort(
    ([ca, a], [cb, b]) => b.sources.size - a.sources.size || Number(cb === cleInat) - Number(ca === cleInat),
  )
  const [, meilleur] = classes[0]
  const n = meilleur.sources.size
  const nom = meilleur.sources.has('inat') && inat ? inat : meilleur.nom
  return { proposition: nom, accord: n, confiance: n >= 2 ? 'forte' : 'a-verifier' }
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function json(url: string): Promise<unknown> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'ObservatoireMemoireDuVivant/0.1 (noms-fr, relecture)' } })
    if (r.ok) return r.json()
    await attendre(r.status === 429 ? 30_000 : 5_000)
  }
  throw new Error(`GBIF injoignable : ${url}`)
}

async function nomsGbif(latin: string, rang: string): Promise<NomGbif[]> {
  const m = (await json(`https://api.gbif.org/v1/species/match?name=${encodeURIComponent(latin)}&rank=${RANG_GBIF[rang]}&strict=true`)) as {
    usageKey?: number; matchType?: string; rank?: string
  }
  if (!m.usageKey || m.matchType !== 'EXACT' || m.rank !== RANG_GBIF[rang]) return []
  const v = (await json(`https://api.gbif.org/v1/species/${m.usageKey}/vernacularNames?limit=300`)) as {
    results?: { vernacularName: string; language?: string; source?: string }[]
  }
  const vus = new Set<string>()
  const out: NomGbif[] = []
  for (const r of v.results ?? []) {
    if (r.language !== 'fra') continue
    const cle = `${r.vernacularName}|${r.source ?? ''}`
    if (vus.has(cle)) continue
    vus.add(cle)
    out.push({ nom: r.vernacularName.trim(), source: (r.source ?? 'GBIF').trim() })
  }
  return out
}

async function main(): Promise<void> {
  const entree = process.argv[2] ?? relectureParDefaut('-inat')
  exigerEntree(entree, 'enrichir-inat.ts')
  const sortie = process.argv[3] ?? entree.replace(/-inat\.csv$/, '-sources.csv')
  const cacheChemin = sortie.replace(/\.csv$/, '.gbif.cache.json')
  const cache: Record<string, NomGbif[]> = fs.existsSync(cacheChemin) ? JSON.parse(fs.readFileSync(cacheChemin, 'utf8')) : {}

  const [entete, ...lignes] = lireCsv(fs.readFileSync(entree, 'utf8'))
  const i = (c: string) => {
    const k = entete.indexOf(c)
    if (k < 0) throw new Error(`${entree} : colonne ${c} attendue`)
    return k
  }
  const [iRang, iLatin, iTaxref, iInat, iEn] = [i('rang'), i('lb_nom'), i('brouillon_taxref'), i('inat_fr'), i('inat_en')]
  const sansEn = (l: string[]) => l.filter((_, k) => k !== iEn)

  let faites = 0
  const sortieLignes = [[...sansEn(entete), 'gbif_fr', 'proposition', 'accord', 'confiance', 'inat_en']]
  for (const l of lignes) {
    const cle = `${l[iRang]}|${l[iLatin]}`
    if (!Object.hasOwn(cache, cle)) {
      cache[cle] = RANG_GBIF[l[iRang]] ? await nomsGbif(l[iLatin], l[iRang]) : []
      faites++
      if (faites % 50 === 0) {
        fs.writeFileSync(cacheChemin, JSON.stringify(cache))
        console.log(`${faites} taxons interrogés, dernier : ${l[iLatin]}`)
      }
      await attendre(200)
    }
    const gbif = cache[cle]
    const a = calculerAccord(l[iTaxref], l[iInat], gbif)
    sortieLignes.push([
      ...sansEn(l),
      gbif.map((g) => `${g.nom} (${g.source})`).join(' | '),
      a.proposition, String(a.accord), a.confiance, l[iEn],
    ])
  }
  fs.writeFileSync(cacheChemin, JSON.stringify(cache))
  fs.writeFileSync(sortie, ecrireCsv(sortieLignes))
  const compte = (c: string) => sortieLignes.slice(1).filter((l) => l[l.length - 2] === c).length
  console.log(`${path.relative(process.cwd(), sortie)} : ${lignes.length} lignes ; confiance forte ${compte('forte')}, à vérifier ${compte('a-verifier')}, aucune ${compte('aucune')}.`)
}

if (process.argv[1] && /noms-fr[\\/]enrichir-gbif\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
