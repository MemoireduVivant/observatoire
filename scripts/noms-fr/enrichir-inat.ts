// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Seconde source pour la relecture des noms français (série `backlog-noms-fr`, story 1, T5).
 *
 *   npx tsx scripts/noms-fr/enrichir-inat.ts [relecture.csv] [sortie.csv]
 *
 * Ajoute au CSV de relecture (`brouillon.ts`) trois colonnes, après celles de l'atelier :
 * `inat_fr` (nom commun français d'iNaturalist), `inat_en` (anglais, pour départager) et `inat_id`.
 * iNaturalist donne des noms de GROUPE au pluriel (« Pouillots », « Sauterelles »), ce que veut la
 * convention D-N9, là où TaxRef donne souvent un nom d'individu ou rien. Wikidata a été essayé :
 * pour les rangs supra, il ne rend que le latin (titres des articles Wikipédia FR, libellés).
 *
 * C'est une PROPOSITION, jamais un nom validé : la relecture humaine tranche, et une ligne
 * gardée entre au TSV avec la source `inat-relu` (`docs/conventions/noms-francais.md`).
 *
 * API publique `api.inaturalist.org/v1/taxa`, une requête par seconde (recommandation d'iNaturalist),
 * cache JSON à côté de la sortie (son nom, `.csv` remplacé par `.cache.json`) : une coupure reprend
 * où elle s'était arrêtée. Correspondance EXACTE du nom latin et du rang ; plusieurs taxons actifs
 * au même nom et au même rang (homonymes entre règnes) : aucune proposition, la ligne le dit.
 */
import fs from 'fs'
import path from 'path'

/** Rang du fichier des noms → rang iNaturalist. */
const RANG_INAT: Record<string, string> = {
  regne: 'kingdom', phylum: 'phylum', classe: 'class', ordre: 'order', famille: 'family', espece: 'species',
}

export interface PropositionInat {
  fr: string
  en: string
  id: string
  note: string
}

interface TaxonInat {
  id: number
  name: string
  rank: string
  is_active?: boolean
  preferred_common_name?: string
  english_common_name?: string
}

/** Choisit la proposition parmi les résultats d'une recherche : nom exact, rang exact, un seul taxon actif. */
export function choisirProposition(resultats: readonly TaxonInat[], latin: string, rang: string): PropositionInat {
  const rangInat = RANG_INAT[rang]
  const exacts = resultats.filter((t) => t.name === latin && t.rank === rangInat && t.is_active !== false)
  if (exacts.length === 0) {
    const autreRang = resultats.find((t) => t.name === latin)
    return { fr: '', en: '', id: '', note: autreRang ? `iNaturalist : rang ${autreRang.rank}` : 'iNaturalist : introuvable' }
  }
  if (exacts.length > 1) return { fr: '', en: '', id: '', note: `iNaturalist : ${exacts.length} homonymes au même rang` }
  const t = exacts[0]
  const fr = t.preferred_common_name?.trim() ?? ''
  // Un « nom commun » identique au latin n'est pas un nom français (D-N9).
  return { fr: fr.toLowerCase() === latin.toLowerCase() ? '' : fr, en: t.english_common_name?.trim() ?? '', id: String(t.id), note: '' }
}

/** CSV à `;`, guillemets doublés, BOM éventuel : le format écrit par `brouillon.ts`. */
export function lireCsv(texte: string): string[][] {
  const t = texte.replace(/^﻿/, '')
  const lignes: string[][] = []
  let champ = ''
  let ligne: string[] = []
  let guillemets = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (guillemets) {
      if (c === '"' && t[i + 1] === '"') { champ += '"'; i++ }
      else if (c === '"') guillemets = false
      else champ += c
    } else if (c === '"') guillemets = true
    else if (c === ';') { ligne.push(champ); champ = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      ligne.push(champ); champ = ''
      if (ligne.some((x) => x !== '')) lignes.push(ligne)
      ligne = []
    } else champ += c
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne) }
  return lignes
}

const champCsv = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
export const ecrireCsv = (lignes: readonly string[][]) => '﻿' + lignes.map((l) => l.map(champCsv).join(';')).join('\r\n') + '\r\n'

/**
 * Chemin par défaut d'un fichier de la chaîne : `sorties/noms-fr/relecture-<base><suffixe>.csv`,
 * dossier ignoré par git. `<base>` est le `DB_NAME` de l'environnement, sinon de `.env.local`,
 * comme le lit `brouillon.ts` : chaque étape trouve par défaut ce que la précédente a écrit.
 */
export function relectureParDefaut(suffixe = ''): string {
  const racine = path.join(__dirname, '..', '..')
  const envLocal = path.join(racine, '.env.local')
  const lu = fs.existsSync(envLocal)
    ? /^[ \t]*DB_NAME[ \t]*=(.*)$/m.exec(fs.readFileSync(envLocal, 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
    : undefined
  return path.join(racine, 'sorties', 'noms-fr', `relecture-${process.env.DB_NAME || lu || 'base'}${suffixe}.csv`)
}

/** Arrête la chaîne sur une phrase quand l'entrée par défaut manque : l'étape d'avant n'a pas tourné. */
export function exigerEntree(chemin: string, etapePrecedente: string): void {
  if (!fs.existsSync(chemin)) {
    throw new Error(`${path.relative(process.cwd(), chemin)} introuvable : lancez d'abord ${etapePrecedente}, ou passez le fichier en argument.`)
  }
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function chercher(latin: string): Promise<TaxonInat[]> {
  const url = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(latin)}&locale=fr&per_page=10`
  for (let essai = 0; essai < 4; essai++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'ObservatoireMemoireDuVivant/0.1 (noms-fr, relecture)' } })
    if (r.ok) return ((await r.json()) as { results: TaxonInat[] }).results ?? []
    await attendre(r.status === 429 ? 30_000 : 5_000)
  }
  throw new Error(`iNaturalist injoignable pour « ${latin} »`)
}

async function main(): Promise<void> {
  const entree = process.argv[2] ?? relectureParDefaut()
  exigerEntree(entree, 'brouillon.ts')
  const sortie = process.argv[3] ?? entree.replace(/\.csv$/, '-inat.csv')
  const cacheChemin = sortie.replace(/\.csv$/, '.cache.json')
  const cache: Record<string, TaxonInat[]> = fs.existsSync(cacheChemin) ? JSON.parse(fs.readFileSync(cacheChemin, 'utf8')) : {}

  const [entete, ...lignes] = lireCsv(fs.readFileSync(entree, 'utf8'))
  const iRang = entete.indexOf('rang')
  const iLatin = entete.indexOf('lb_nom')
  if (iRang < 0 || iLatin < 0) throw new Error(`${entree} : colonnes rang et lb_nom attendues`)

  let faites = 0
  const sortieLignes = [[...entete, 'inat_fr', 'inat_en', 'inat_id', 'inat_note']]
  for (const l of lignes) {
    const latin = l[iLatin]
    if (!Object.hasOwn(cache, latin)) {
      cache[latin] = await chercher(latin)
      faites++
      if (faites % 25 === 0) {
        fs.writeFileSync(cacheChemin, JSON.stringify(cache))
        console.log(`${faites} requêtes, dernière : ${latin}`)
      }
      await attendre(1_000)
    }
    const p = choisirProposition(cache[latin], latin, l[iRang])
    sortieLignes.push([...l, p.fr, p.en, p.id, p.note])
  }
  fs.writeFileSync(cacheChemin, JSON.stringify(cache))
  fs.writeFileSync(sortie, ecrireCsv(sortieLignes))
  const avecNom = sortieLignes.slice(1).filter((l) => l[l.length - 4] !== '').length
  console.log(`${path.relative(process.cwd(), sortie)} : ${lignes.length} lignes, ${avecNom} avec un nom iNaturalist.`)
}

if (process.argv[1] && /noms-fr[\\/]enrichir-inat\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
