// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Quatrième source de la relecture des noms français : le premier paragraphe Wikipédia FR du
 * taxon, celui que le panneau « À propos » affiche déjà (série `backlog-noms-fr`, story 1, T5).
 * LECTURE SEULE.
 *
 *   npx tsx scripts/noms-fr/enrichir-wiki.ts [relecture-sources.csv] [sortie.csv]
 *
 * Aucune requête réseau : les introductions sont lues dans la table `taxon_descriptions` de la base
 * de `.env.local`, alimentée par `scripts/ingest_taxon_descriptions.ts` (Wikidata P225 → article
 * frwiki → API `prop=extracts`). Un taxon que l'ingestion n'a pas couvert n'a pas de proposition.
 *
 * L'extracteur repère les tournures qui introduisent un nom vernaculaire : un nom entre parenthèses
 * juste après le latin (« Les Tettigoniidae (Sauterelles) »), « appelés », « nommés », « connus sous
 * le nom de », « noms vernaculaires », un nom entre guillemets. Il rend les CANDIDATS et la phrase
 * d'où ils viennent : le relecteur juge sur pièce, rien n'est validé ici. Le texte de Wikipédia est sous
 * CC-BY-SA ; un nom vernaculaire n'est pas une œuvre, la phrase n'est qu'un appui de relecture.
 *
 * Ajoute `wiki_fr` (candidats séparés par ` | `) et `wiki_phrase`, puis recalcule `proposition`,
 * `accord` et `confiance` avec Wikipédia comme source indépendante de plus.
 */
import fs from 'fs'
import path from 'path'
import { ecrireCsv, exigerEntree, lireCsv, relectureParDefaut } from './enrichir-inat'
import { calculerAccord, type NomGbif } from './enrichir-gbif'

const VERBES = String.raw`(?:(?:communément|couramment|souvent|aussi|également|parfois|plus simplement)\s+)?(?:appel[ée]e?s?|nomm[ée]e?s?|dénomm[ée]e?s?|surnomm[ée]e?s?|connu(?:e|s|es)? sous (?:le|les) noms? de|dits?|dites?)`
const ADVERBE = String.raw`(?:\s+(?:collectivement|communément|couramment|vulgairement|simplement))?`
const ARTICLE = String.raw`(?:les\s+|des\s+|la\s+|le\s+|l['’]\s*|en français\s+)?`

/** Nettoie un candidat : guillemets, article, ponctuation de fin ; vide s'il n'a pas l'air d'un nom. */
function nettoyer(brut: string, latin: string): string {
  const n = brut
    .replace(/[«»"“”]/g, '')
    .replace(/^\s*(?:la\s+)?(?:famille|ordre|classe|sous-ordre|super-famille)\s+(?:des|du)\s+/i, '')
    .replace(/^\s*(?:les|des|la|le|l['’])\s+/i, '')
    .replace(/^\s*(?:(?:aussi|encore|parfois|souvent|également|plus|familièrement|régionalement|localement|vulgairement|communément)\s+)+(?:(?:les|des|la|le|l['’])\s+)?/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+en français$/i, '')
    .replace(/[\s,;:.]+$/, '')
  if (n.length < 3 || n.length > 40) return ''
  if (n.toLowerCase() === latin.toLowerCase()) return ''
  if (/\d/.test(n)) return ''
  // Un nom vernaculaire tient en quelques mots ; une proposition relative n'en est pas un.
  if (n.split(' ').length > 5 || /\b(qui|que|dont|est|sont|ont|par|pour|avec|forment?|regroupe|comprend|une|un)\b/i.test(n)) return ''
  // Un adverbe seul (« Régionalement », « Familièrement ») n'est pas un nom.
  if (!n.includes(' ') && /ment$/i.test(n)) return ''
  return n.charAt(0).toUpperCase() + n.slice(1)
}

export interface CandidatsWiki {
  noms: string[]
  phrase: string
}

/** Les noms vernaculaires qu'un premier paragraphe introduit, et la phrase où il les introduit. */
export function extraireNomsWiki(texte: string, latin: string): CandidatsWiki {
  const paragraphe = texte.split(/\n\s*\n/)[0] ?? ''
  const phrases = paragraphe.split(/(?<=[.!?])\s+(?=[A-ZÉÈÀÂÎÔÛ«"])/)
  const noms: string[] = []
  let phrase = ''
  const garder = (brut: string, p: string) => {
    for (const morceau of brut.split(/,|\bou\b|\bet\b/)) {
      const n = nettoyer(morceau, latin)
      if (n && !noms.some((x) => x.toLowerCase() === n.toLowerCase())) {
        noms.push(n)
        if (!phrase) phrase = p.trim()
      }
    }
  }
  const latinEchappe = latin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  for (const p of phrases) {
    // « Les Tettigoniidae (Sauterelles) forment… » : la parenthèse qui suit le latin.
    const paren = p.match(new RegExp(`${latinEchappe}\\s*\\(([^)]{3,60})\\)`))
    if (paren && !/\b(?:[A-Z][a-z]+,?\s+\d{4}|latin|grec|sens|syn)/i.test(paren[1])) garder(paren[1], p)
    // « Les lestes (Lestidae) », « Les Falconidés (Falconidae) », « Les cervidés (Cervidae, du latin… ».
    const avant = p.match(new RegExp(`^(?:Les|La famille des|L['’])\\s+([^(),.]{3,40}?)\\s*\\(\\s*${latinEchappe}\\b`))
    if (avant) garder(avant[1], p)
    // « La famille des Carabidés, ou Carabidae » ; « Viverridae, les Viverridés, sont… ».
    const ou = p.match(new RegExp(`(?:^|des\\s+|Les\\s+)([^(),.]{3,40}?),\\s*ou\\s+${latinEchappe}\\b`))
    if (ou) garder(ou[1], p)
    const apres = p.match(new RegExp(`^${latinEchappe},\\s*(?:les|la|le)\\s+([^(),.]{3,40}?),`))
    if (apres) garder(apres[1], p)
    // « … appelés troglodytes », « … également appelés "guêpe-coucou" », « nommés collectivement « moules d'eau douce » ».
    for (const m of p.matchAll(new RegExp(`${VERBES}${ADVERBE}\\s+${ARTICLE}([«"“]?[^.;:()«»"“”]{3,60}[»"”]?)`, 'gi'))) garder(m[1], p)
    // « noms vernaculaires : « guêpe-bijou », « guêpe d'or » ».
    if (/noms? (?:vernaculaires?|communs?|usuels?)/i.test(p)) {
      for (const m of p.matchAll(/[«"“]\s*([^«»"“”]{3,40}?)\s*[»"”]/g)) garder(m[1], p)
    }
  }
  return { noms, phrase: phrase.length > 300 ? phrase.slice(0, 297) + '…' : phrase }
}

function loadEnvLocal(): void {
  const envPath = path.join(__dirname, '..', '..', '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}

/** `Nom (source) | Nom (source)` de la colonne `gbif_fr`, relu pour recalculer l'accord. */
function relireGbif(cellule: string): NomGbif[] {
  return cellule
    .split(' | ')
    .map((x) => x.match(/^(.*) \(([^()]*)\)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ nom: m[1], source: m[2] }))
}

async function main(): Promise<void> {
  loadEnvLocal()
  const { vm } = await import('../../src/lib/dbSchema')
  const { Client } = await import('pg')
  const entree = process.argv[2] ?? relectureParDefaut('-sources')
  exigerEntree(entree, 'enrichir-gbif.ts')
  const sortie = process.argv[3] ?? entree.replace(/-sources\.csv$/, '-sources-wiki.csv')

  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 5432), database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  })
  await client.connect()
  const intro = new Map<string, string>()
  try {
    await client.query('SET default_transaction_read_only = on')
    const { rows } = await client.query<{ rang: string; lb_nom: string; description: string }>(
      `SELECT d.rang, t.lb_nom, d.description
         FROM ${vm('taxon_descriptions')} d
         JOIN taxonomie.taxref t ON t.cd_nom = d.cd_ref
        WHERE d.description IS NOT NULL AND d.description <> ''`,
    )
    for (const r of rows) intro.set(`${r.rang}|${r.lb_nom}`, r.description)
  } finally {
    await client.end()
  }

  const [entete, ...lignes] = lireCsv(fs.readFileSync(entree, 'utf8'))
  const i = (c: string) => {
    const k = entete.indexOf(c)
    if (k < 0) throw new Error(`${entree} : colonne ${c} attendue`)
    return k
  }
  const [iRang, iLatin, iTaxref, iInat, iGbif, iProp, iAcc, iConf, iEn] =
    ['rang', 'lb_nom', 'brouillon_taxref', 'inat_fr', 'gbif_fr', 'proposition', 'accord', 'confiance', 'inat_en'].map(i)

  const sortieLignes = [[...entete.slice(0, iProp), 'wiki_fr', 'wiki_phrase', 'proposition', 'accord', 'confiance', 'inat_en']]
  let avecIntro = 0
  for (const l of lignes) {
    const texte = intro.get(`${l[iRang]}|${l[iLatin]}`)
    if (texte) avecIntro++
    const w = texte ? extraireNomsWiki(texte, l[iLatin]) : { noms: [], phrase: '' }
    const a = calculerAccord(l[iTaxref], l[iInat], relireGbif(l[iGbif]), w.noms)
    sortieLignes.push([...l.slice(0, iProp), w.noms.join(' | '), w.phrase, a.proposition, String(a.accord), a.confiance, l[iEn]])
  }
  void iAcc; void iConf
  // Ordre de relecture : le bloc (manquant, espèce, existant), le rang, la confiance forte d'abord,
  // puis les plus observés : le relecteur peut s'arrêter à tout moment sur ce qui compte le plus.
  const iStatut = entete.indexOf('statut')
  const iObs = entete.indexOf('nb_obs')
  const ordre = (liste: string[], v: string) => (liste.indexOf(v) < 0 ? liste.length : liste.indexOf(v))
  const STATUTS = ['manquant', 'espece', 'existant']
  const RANGS = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'espece']
  const CONFIANCES = ['forte', 'a-verifier', 'aucune']
  const corps = sortieLignes.slice(1).sort((a, b) =>
    ordre(STATUTS, a[iStatut]) - ordre(STATUTS, b[iStatut]) ||
    ordre(RANGS, a[iRang]) - ordre(RANGS, b[iRang]) ||
    ordre(CONFIANCES, a[a.length - 2]) - ordre(CONFIANCES, b[b.length - 2]) ||
    Number(b[iObs] || 0) - Number(a[iObs] || 0))
  sortieLignes.splice(1, corps.length, ...corps)
  fs.writeFileSync(sortie, ecrireCsv(sortieLignes))
  const compte = (c: string) => sortieLignes.slice(1).filter((l) => l[l.length - 2] === c).length
  const avecNomWiki = sortieLignes.slice(1).filter((l) => l[iProp] !== '').length
  console.log(`${path.relative(process.cwd(), sortie)} : ${lignes.length} lignes, ${avecIntro} avec une introduction en base, ${avecNomWiki} avec un nom extrait ; confiance forte ${compte('forte')}, à vérifier ${compte('a-verifier')}, aucune ${compte('aucune')}.`)
}

if (process.argv[1] && /noms-fr[\\/]enrichir-wiki\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
