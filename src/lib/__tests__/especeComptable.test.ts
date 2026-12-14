// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou de la définition unique « comptable comme espèce » — story
 * backlog-comptage-especes-rangs-supra (T2), ancre-test d'INV-004 amendé.
 *
 * Deux moitiés, et elles ne couvrent PAS la même faute :
 *  1. le contrat à trois états (`undefined` / `null` / valeur) ;
 *  2. une garde STATIQUE anti-`??` : aucun site de comptage ne réintroduit
 *     `cd_ref_sp ?? cd_ref`. C'est la seule moitié qui mord sur un site NEUF —
 *     un test comportemental est aveugle à un dashboard ajouté demain.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  cleEspece,
  especeKey,
  especeKeyFeed,
  especeKeyNum,
  estEspece,
  addEspece,
  addEspeceFeed,
  addEspeceNum,
  compteEspeces,
  compteEspecesFeed,
  SQL_EST_ESPECE,
} from '../especeComptable'

describe('especeKey — les trois états de cd_ref_sp', () => {
  it('`undefined` (feed sans la colonne) ⇒ repli gracieux sur cd_ref', () => {
    // Tenant dont la VM est antérieure à 20-2 : on compte comme avant, jamais 0.
    expect(especeKey({ cd_ref: '60586' })).toBe('60586')
    expect(estEspece({ cd_ref: '60586' })).toBe(true)
  })

  it('`null` (taxon ≥ genre) ⇒ NON comptable', () => {
    // Le repli sur cd_ref ici serait exactement le bug de +18,4 % que la story corrige.
    expect(especeKey({ cd_ref: '60295', cd_ref_sp: null })).toBeNull()
    expect(estEspece({ cd_ref: '60295', cd_ref_sp: null })).toBe(false)
  })

  it('valeur ⇒ espèce repliée (sous-espèce → parente)', () => {
    expect(especeKey({ cd_ref: '971792', cd_ref_sp: '971791' })).toBe('971791')
    expect(estEspece({ cd_ref: '971792', cd_ref_sp: '971791' })).toBe(true)
  })

  it('`undefined` et `null` ne sont PAS interchangeables', () => {
    // Le cœur de l'amendement INV-004 : `??` rendrait ces deux lignes égales.
    expect(especeKey({ cd_ref: '42' })).not.toBe(especeKey({ cd_ref: '42', cd_ref_sp: null }))
  })
})

describe('especeKeyFeed — pendant feed territoire (Title Case)', () => {
  it('applique le même contrat à trois états', () => {
    expect(especeKeyFeed({ 'Cd Ref': '60586' })).toBe('60586')
    expect(especeKeyFeed({ 'Cd Ref': '60295', 'Cd Ref Sp': null })).toBeNull()
    expect(especeKeyFeed({ 'Cd Ref': '971792', 'Cd Ref Sp': '971791' })).toBe('971791')
  })
})

describe('especeKeyNum / cleEspece — pendants numériques (catalogue, arbre du vivant)', () => {
  it('especeKeyNum applique le même contrat à trois états', () => {
    expect(especeKeyNum({ cd_ref: 60586 })).toBe(60586)
    expect(especeKeyNum({ cd_ref: 60295, cd_ref_sp: null })).toBeNull()
    expect(especeKeyNum({ cd_ref: 971792, cd_ref_sp: 971791 })).toBe(971791)
  })

  it('addEspeceNum n\'ajoute jamais de non-espèce', () => {
    const set = new Set<number>()
    addEspeceNum(set, { cd_ref: 60418, cd_ref_sp: 60418 })
    addEspeceNum(set, { cd_ref: 60419, cd_ref_sp: 60418 })
    addEspeceNum(set, { cd_ref: 60295, cd_ref_sp: null })
    expect(set).toEqual(new Set([60418]))
  })

  it('cleEspece est la primitive : même contrat, forme libre (arbre du vivant)', () => {
    // `buildTaxoTree` n'a pas de « ligne » : il a un cd_ref et un cdRefSp séparés.
    expect(cleEspece(60586, undefined)).toBe(60586)
    expect(cleEspece(60295, null)).toBeNull()
    expect(cleEspece(971792, 971791)).toBe(971791)
  })
})

describe('comptage', () => {
  const lignes = [
    { cd_ref: '971791', cd_ref_sp: '971791' }, // espèce
    { cd_ref: '971792', cd_ref_sp: '971791' }, // sa sous-espèce → même espèce
    { cd_ref: '52992', cd_ref_sp: '52992' }, // agrégat d'espèces (AGES, Q1) → compte
    { cd_ref: '60295', cd_ref_sp: null }, // genre « Bourdon sp. » → ne compte pas
    { cd_ref: '11111', cd_ref_sp: null }, // famille → ne compte pas
  ]

  it('replie les sous-espèces ET écarte les non-espèces', () => {
    expect(compteEspeces(lignes)).toBe(2)
  })

  it('addEspece n\'ajoute jamais de non-espèce au Set', () => {
    const set = new Set<string>()
    lignes.forEach((l) => addEspece(set, l))
    expect(set).toEqual(new Set(['971791', '52992']))
  })

  it('le pendant feed compte à l\'identique', () => {
    const feed = lignes.map((l) => ({ 'Cd Ref': l.cd_ref, 'Cd Ref Sp': l.cd_ref_sp }))
    expect(compteEspecesFeed(feed)).toBe(2)
    const set = new Set<string>()
    feed.forEach((o) => addEspeceFeed(set, o))
    expect(set.size).toBe(2)
  })

  it('un feed SANS la colonne compte toutes les lignes (repli gracieux, jamais 0)', () => {
    const vieuxTenant = lignes.map((l) => ({ cd_ref: l.cd_ref }))
    expect(compteEspeces(vieuxTenant)).toBe(5)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Garde STATIQUE — la moitié qui mord sur un site neuf.
// ─────────────────────────────────────────────────────────────────────────────

const SRC = path.join(__dirname, '..', '..')

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/**
 * Le repli fautif, sous ses trois écritures (snake_case, Title Case feed, camelCase arbre).
 * On ne scanne QUE du code : les blocs de commentaire qui citent le motif pour l'expliquer
 * (ce fichier, `especeComptable.ts`, la doc des types) ne doivent pas rougir — sinon la
 * garde punirait la documentation de la règle qu'elle protège.
 *
 * ⚠️ `??` ET `||` : le second n'est pas une variante de style, il est STRICTEMENT PIRE.
 * `cd_ref_sp || cd_ref` confond `undefined` et `null` comme `??` (donc recompte les genres),
 * et replie EN PLUS `0` et `''` — deux valeurs qu'un feed dégradé peut produire. Ne garder
 * que `??` laissait passer le geste jumeau, celui qu'écrit quiconque n'a pas lu ce fichier.
 */
const MOTIF_FAUTIF = /(?:cd_ref_sp|cdRefSp|'Cd Ref Sp'\])\s*(?:\?\?|\|\|)/

/**
 * Valve — bornée à la LIGNE, jamais globale (même doctrine qu'`inv-none:` du rituel
 * invariants). Un repli sur `cd_ref` peut être légitime hors comptage : « quel cd_ref
 * interroger pour l'ascendance d'un genre » n'est pas « ce genre est-il une espèce ».
 * La raison est obligatoire — c'est elle qui rend la décision relisible.
 */
const VALVE = /espece-key-exempt\s*:\s*\S/

function lignesDeCode(contenu: string, valves: Set<number> = new Set()): { n: number; texte: string }[] {
  const out: { n: number; texte: string }[] = []
  let dansBloc = false
  contenu.split('\n').forEach((brute, i) => {
    if (VALVE.test(brute)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
    let l = brute
    if (dansBloc) {
      const fin = l.indexOf('*/')
      if (fin === -1) return
      l = l.slice(fin + 2)
      dansBloc = false
    }
    const debut = l.indexOf('/*')
    if (debut !== -1) {
      const fin = l.indexOf('*/', debut)
      if (fin === -1) {
        l = l.slice(0, debut)
        dansBloc = true
      } else {
        l = l.slice(0, debut) + l.slice(fin + 2)
      }
    }
    const ligne = l.indexOf('//')
    if (ligne !== -1) l = l.slice(0, ligne)
    if (l.trim()) out.push({ n: i + 1, texte: l })
  })
  return out
}

describe('garde statique : le repli `?? cd_ref` ne revient pas', () => {
  it('aucun fichier source ne confond `undefined` et `null` sur cd_ref_sp', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      if (f.endsWith(path.join('lib', 'especeComptable.ts'))) continue // le seul autorisé à décider
      const valves = new Set<number>()
      for (const { n, texte } of lignesDeCode(fs.readFileSync(f, 'utf8'), valves)) {
        if (MOTIF_FAUTIF.test(texte) && !valves.has(n)) {
          fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(
      fautes,
      `Le motif \`cd_ref_sp ?? cd_ref\` compte un genre/une famille comme une espèce ` +
        `(+18,4 % mesuré sur une base réelle) et ne fait AUCUN bruit. Passer par ` +
        `especeKey()/addEspece() de src/lib/especeComptable.ts :\n` +
        fautes.join('\n')
    ).toEqual([])
  })

  it('la garde saurait voir une faute réintroduite (anti-tautologie)', () => {
    // Sans ça, la garde ci-dessus pourrait être verte parce qu'elle ne regarde rien.
    const faux = lignesDeCode(`const sp = r.cd_ref_sp ?? r.cd_ref\n`)
    expect(faux.some(({ texte }) => MOTIF_FAUTIF.test(texte))).toBe(true)
    // …y compris sous sa forme `||`, la plus fautive des deux (elle replie aussi 0 et '').
    const fauxOu = lignesDeCode(`const sp = r.cd_ref_sp || r.cd_ref\n`)
    expect(fauxOu.some(({ texte }) => MOTIF_FAUTIF.test(texte))).toBe(true)
    const fauxOuFeed = lignesDeCode(`const sp = o['Cd Ref Sp'] || o['Cd Ref']\n`)
    expect(fauxOuFeed.some(({ texte }) => MOTIF_FAUTIF.test(texte))).toBe(true)
    // …et qu'elle ignore bien un commentaire qui cite le motif.
    const commente = lignesDeCode(`// ancien code : r.cd_ref_sp ?? r.cd_ref\n`)
    expect(commente.some(({ texte }) => MOTIF_FAUTIF.test(texte))).toBe(false)
  })

  it('la valve couvre la ligne suivante, et elle seule', () => {
    const valves = new Set<number>()
    lignesDeCode(
      '// espece-key-exempt: ascendance, pas un comptage\n' +
        'const a = cdRefSp ?? cdRef\n' +
        'const b = cdRefSp ?? cdRef\n',
      valves
    )
    expect(valves.has(2)).toBe(true) // la ligne couverte
    expect(valves.has(3)).toBe(false) // la suivante ne l'est pas
  })

  it('une valve SANS raison ne couvre rien', () => {
    const valves = new Set<number>()
    lignesDeCode('// espece-key-exempt:\nconst a = cdRefSp ?? cdRef\n', valves)
    expect(valves.size).toBe(0)
  })
})

describe('fragment SQL des listes', () => {
  it('exclut les non-espèces sans toucher aux comptages', () => {
    expect(SQL_EST_ESPECE).toBe('cd_ref_sp IS NOT NULL')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Garde STATIQUE SQL — le groupe NULL d'un `GROUP BY cd_ref_sp` (backlog-noms-fr-0).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `GROUP BY cd_ref_sp` comme CLÉ d'espèce (premier terme, ou ensemble `(cd_ref_sp)` d'un
 * `GROUPING SETS`) réunit tous les non-espèces dans UN groupe NULL : une fausse espèce. Elle a
 * été servie trois fois sans un bruit : la ligne fantôme des listes d'espèces, « Amphibia ·
 * espèce » dans la recherche du choroplèthe (id 0, carte grise), une découverte de trop sur
 * 572 fiches taxon d'une base réelle. Le `WHERE` du même `SELECT` (du `FROM` qui précède jusqu'au
 * `GROUP BY`) porte `SQL_EST_ESPECE` ou `cd_ref_sp IS NOT NULL`.
 *
 * Au grain `cd_ref` (`GROUP BY …, cd_ref, cd_ref_sp`), `cd_ref_sp` est porté, pas groupé : hors
 * motif, les lignes non-espèce y sont voulues (les observations d'un genre restent comptées).
 */
const CLE_ESPECE_SQL = /GROUP BY\s+(?:\w+\.)?cd_ref_sp\b|GROUPING SETS\s*\(.*\(\s*(?:\w+\.)?cd_ref_sp\s*\)/
const FILTRE_ESPECE_SQL = /SQL_EST_ESPECE|cd_ref_sp IS NOT NULL/

/**
 * Valve : un groupe NULL consommé en connaissance de cause (la route l'écarte elle-même). Elle
 * se pose dans les 15 lignes qui précèdent le `GROUP BY`, hors de la chaîne SQL, raison
 * obligatoire.
 */
const VALVE_GROUPE_NULL = /cd-ref-sp-null-assume\s*:\s*\S/
const PORTEE_VALVE = 15

/** Lignes (1-based) d'un `GROUP BY cd_ref_sp` sans filtre d'espèce dans son `WHERE`, ni valve. */
function groupesNullNonFiltres(contenu: string): number[] {
  const brutes = contenu.split('\n')
  const fautes: number[] = []
  for (const { n, texte } of lignesDeCode(contenu)) {
    if (!CLE_ESPECE_SQL.test(texte)) continue
    const i = n - 1
    let debut = i
    while (debut > 0 && i - debut < 40 && !/\bFROM\b/.test(brutes[debut])) debut--
    if (FILTRE_ESPECE_SQL.test(brutes.slice(debut, i + 1).join('\n'))) continue
    if (brutes.slice(Math.max(0, i - PORTEE_VALVE), i + 1).some((l) => VALVE_GROUPE_NULL.test(l))) continue
    fautes.push(n)
  }
  return fautes
}

describe('garde statique : un `GROUP BY cd_ref_sp` exclut le groupe NULL', () => {
  it('aucun fichier source ne groupe par espèce sans écarter les non-espèces', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      const contenu = fs.readFileSync(f, 'utf8')
      for (const n of groupesNullNonFiltres(contenu)) {
        fautes.push(`${path.relative(SRC, f)}:${n} → ${contenu.split('\n')[n - 1].trim()}`)
      }
    }
    expect(
      fautes,
      `Un GROUP BY cd_ref_sp sans \`AND \${SQL_EST_ESPECE}\` fabrique une fausse espèce (le groupe ` +
        `NULL des genres, familles, classes…) et ne fait AUCUN bruit :\n` +
        fautes.join('\n')
    ).toEqual([])
  })

  it('la garde saurait voir le défaut réintroduit (anti-tautologie)', () => {
    const fautif = 'const sql = `\n  SELECT cd_ref_sp, MIN(an_obs)\n    FROM ${vm}\n   WHERE rang = $1\n   GROUP BY cd_ref_sp`\n'
    expect(groupesNullNonFiltres(fautif)).toEqual([5])
    const ensembles = 'const sql = `\n  SELECT 1\n    FROM ${vm} z\n   GROUP BY GROUPING SETS ((z.cd_ref, z.cd_ref_sp), (z.cd_ref_sp))`\n'
    expect(groupesNullNonFiltres(ensembles)).toEqual([4])
  })

  it('filtre dans le WHERE, grain cd_ref, commentaire : rien à redire', () => {
    const filtre = 'const sql = `\n    FROM ${vm}\n   WHERE rang = $1 AND ${SQL_EST_ESPECE}\n   GROUP BY cd_ref_sp`\n'
    expect(groupesNullNonFiltres(filtre)).toEqual([])
    const grainCdRef = 'const sql = `\n    FROM ${vm}\n   GROUP BY code_zone, an_obs, cd_ref, cd_ref_sp`\n'
    expect(groupesNullNonFiltres(grainCdRef)).toEqual([])
    expect(groupesNullNonFiltres('// GROUP BY cd_ref_sp, cité pour l’expliquer\n')).toEqual([])
  })

  it('la valve, avec sa raison, couvre le GROUP BY qui la suit ; sans raison, rien', () => {
    const avecRaison = '// cd-ref-sp-null-assume: la route écarte la ligne NULL\nconst sql = `\n    FROM ${vm}\n   GROUP BY cd_ref_sp`\n'
    expect(groupesNullNonFiltres(avecRaison)).toEqual([])
    const sansRaison = '// cd-ref-sp-null-assume:\nconst sql = `\n    FROM ${vm}\n   GROUP BY cd_ref_sp`\n'
    expect(groupesNullNonFiltres(sansRaison)).toEqual([4])
  })
})
