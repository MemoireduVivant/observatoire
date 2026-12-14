// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Vérificateur du seed Capsules Savoir — **v2** (story backlog-capsule-savoir-v2, AC7).
 *
 * Valide la **mécanique charte v2** de scripts/seed_taxon_facts.sql SANS DB (les vérifs
 * SQL — COUNT, CHAR_LENGTH — restent celles de l'AC7 côté opérateur, mais ce checker les
 * reproduit à l'authoring pour attraper une erreur avant le commit). Il NE vérifie PAS
 * l'existence des cd_ref (nécessite la DB — bloc de vérification en tête du .sql, exécuté
 * par l'opérateur).
 *
 * Contrat v2 vérifié (docs/charte-capsules-savoir.md) :
 *   - toutes `validated_by_human = true`, `lang = 'fr'` ;
 *   - `fact_rank` entre 0 et 4, UNIQUE par cd_ref, **≤ 5 faits par cd_ref** (accordéon) ;
 *   - titre : 3 à 5 mots ;
 *   - texte : **150 à 280 caractères** (longueur Unicode, gabarit v2), aucun tiret cadratin
 *     « — », aucun nom latin binomial évident ;
 *   - source + source_url (http) renseignés (attribution CC-BY-SA) ;
 *   - 4 registres (etonnant/tendre/drole/majestueux) présents, aucun ne domine (≤ 55 %).
 *
 * Usage : `npx tsx scripts/check_taxon_facts_seed.ts` (exit 0 = vert, 1 = échec).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const SQL_PATH = join(HERE, 'seed_taxon_facts.sql')

const MIN_LEN = 150
const MAX_LEN = 280
const MAX_PER_CDREF = 5

interface Row {
  cdRef: number
  factRank: number
  titre: string
  texte: string
  source: string
  sourceUrl: string
  lang: string
  validated: boolean
  registre: string | null
}

/** Tokenise une tuple SQL `( ... )` en champs, gère les chaînes '' échappées. */
function parseTuple(line: string): string[] | null {
  const open = line.indexOf('(')
  if (open < 0) return null
  const fields: string[] = []
  let i = open + 1
  let cur = ''
  let inStr = false
  for (; i < line.length; i++) {
    const c = line[i]
    if (inStr) {
      if (c === "'" && line[i + 1] === "'") {
        cur += "'"
        i++
      } else if (c === "'") {
        inStr = false
      } else {
        cur += c
      }
    } else if (c === "'") {
      inStr = true
    } else if (c === ',') {
      fields.push(cur.trim())
      cur = ''
    } else if (c === ')') {
      fields.push(cur.trim())
      return fields
    } else {
      cur += c
    }
  }
  return null
}

function main(): void {
  const sql = readFileSync(SQL_PATH, 'utf8')
  const rows: Row[] = []
  for (const raw of sql.split('\n')) {
    const line = raw.trim()
    if (!line.startsWith('(')) continue
    const f = parseTuple(line)
    if (!f || f.length < 8) continue
    const registreMatch = raw.match(/registre:\s*(\w+)/)
    rows.push({
      cdRef: Number(f[0]),
      factRank: Number(f[1]),
      titre: f[2],
      texte: f[3],
      source: f[4],
      sourceUrl: f[5],
      lang: f[6],
      validated: /true/i.test(f[7]),
      registre: registreMatch ? registreMatch[1].toLowerCase() : null,
    })
  }

  const errors: string[] = []
  const push = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }

  push(rows.length > 0, 'aucune ligne parsée')

  const registreCount: Record<string, number> = {}
  const ranksByCdRef = new Map<number, number[]>()

  for (const [idx, r] of rows.entries()) {
    const tag = `#${idx + 1} (cd_ref ${r.cdRef}, rank ${r.factRank})`
    push(r.factRank >= 0 && r.factRank <= 4, `${tag}: fact_rank = ${r.factRank}, attendu 0..4`)
    push(r.validated, `${tag}: validated_by_human doit être true`)
    push(r.lang === 'fr', `${tag}: lang = '${r.lang}', attendu 'fr'`)

    const texteLen = [...r.texte].length
    push(
      texteLen >= MIN_LEN && texteLen <= MAX_LEN,
      `${tag}: texte ${texteLen} car, hors [${MIN_LEN}..${MAX_LEN}] → « ${r.texte.slice(0, 60)}… »`,
    )
    push(!r.texte.includes('—'), `${tag}: texte contient un tiret cadratin « — » (interdit charte)`)
    push(
      !/\b[A-ZÀ-Ý][a-zà-ÿ]+ [a-zà-ÿ]{4,}us\b/.test(r.texte),
      `${tag}: nom latin binomial suspecté dans le texte`,
    )

    const words = r.titre.split(/\s+/).filter(Boolean).length
    push(words >= 3 && words <= 5, `${tag}: titre ${words} mots, attendu 3..5 → « ${r.titre} »`)

    push(!!r.source, `${tag}: source manquante`)
    push(/^https?:\/\//.test(r.sourceUrl), `${tag}: source_url invalide → « ${r.sourceUrl} »`)

    push(r.registre !== null, `${tag}: commentaire « registre:... » manquant`)
    if (r.registre) registreCount[r.registre] = (registreCount[r.registre] ?? 0) + 1

    const ranks = ranksByCdRef.get(r.cdRef) ?? []
    ranks.push(r.factRank)
    ranksByCdRef.set(r.cdRef, ranks)
  }

  // ≤ 5 faits par cd_ref + fact_rank unique par cd_ref (contrainte d'unicité seed).
  for (const [cdRef, ranks] of ranksByCdRef) {
    push(ranks.length <= MAX_PER_CDREF, `cd_ref ${cdRef}: ${ranks.length} faits > ${MAX_PER_CDREF} (plafond accordéon)`)
    push(new Set(ranks).size === ranks.length, `cd_ref ${cdRef}: fact_rank dupliqué → [${ranks.join(', ')}]`)
  }

  const REGISTRES = ['etonnant', 'tendre', 'drole', 'majestueux']
  for (const reg of REGISTRES) {
    push((registreCount[reg] ?? 0) >= 1, `registre « ${reg} » absent du lot`)
  }
  for (const [reg, n] of Object.entries(registreCount)) {
    push(REGISTRES.includes(reg), `registre inconnu « ${reg} »`)
    push(n <= Math.ceil(rows.length * 0.55), `registre « ${reg} » domine (${n}/${rows.length} > 55 %)`)
  }

  if (errors.length > 0) {
    console.error(`❌ Seed NON conforme (${errors.length} erreur(s)) :`)
    for (const e of errors) console.error('  - ' + e)
    process.exit(1)
  }
  const cdRefCount = ranksByCdRef.size
  console.log(`✅ Seed conforme (v2) : ${rows.length} faits sur ${cdRefCount} nœuds, charte respectée.`)
  console.log('   Registres :', JSON.stringify(registreCount))
  console.log(
    '   ⚠️ Existence + justesse des cd_ref NON vérifiées ici (voir bloc de vérification SQL en tête du seed).',
  )
}

main()
