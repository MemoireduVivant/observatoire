// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT — « rattachements » et « observations » ne se mélangent pas
 * (story `backlog-comptage-obs-distinctes-1-fiches`, D2 / AC13).
 *
 * ⛔ CE QUE CETTE GARDE PROTÈGE, ET POURQUOI ELLE EST STATIQUE ET NON UN TYPE.
 *
 * Deux mesures coexistent désormais dans la base, et rien ne les distingue à l'exécution :
 *   - `nb_obs`          — compte des RATTACHEMENTS (grain zone). ADDITIF. JUSTE : c'est lui
 *                         qui sert la carte choroplèthe et toutes les pages territoire.
 *   - `nb_obs_distinct` — compte des OBSERVATIONS (grain sans zone). NON ADDITIF par zone.
 *
 * Les deux sont des `bigint`, tous deux s'appellent « nombre d'observations » à l'écran, et
 * le SQL qui les lit projette même le second sous l'alias `nb_obs`. Un call-site qui les
 * mélange ne lève AUCUNE erreur, ne rougit AUCUN type, ne casse AUCUN test de rendu : il
 * affiche simplement deux chiffres qui se contredisent dans la même page. Le compilateur ne
 * peut rien voir — d'où une garde de dépôt.
 *
 * ⚠️ LE MÉCANISME EST CELUI D'`especeComptable.ts` (INV-004), UN CRAN PLUS BAS : INV-004
 * garde l'axe TAXON (« ce taxon est-il une espèce ? »), celle-ci garde l'axe ZONE (« ce
 * nombre a-t-il franchi une frontière de zone ? »). Même figure, même valve bornée à la
 * ligne, même raison d'être : l'échec est MUET.
 *
 * Ce qu'elle exige : `nb_obs_distinct` et les deux VM de comptage distinct n'apparaissent
 * dans `src/**` QUE dans le point de passage unique `src/lib/fiches/comptageObsDistinctes.ts`.
 * Tout nouveau call-site doit donc importer un builder de ce module — c'est-à-dire lire son
 * bandeau, où la règle est écrite.
 *
 * ⚠️ Le découpage des commentaires est le module PARTAGÉ `src/test/stripComments.ts`, jamais
 * une copie locale : un découpage maison voit un `/*` ou un backtick DANS UNE CHAÎNE et ouvre
 * un bloc fantôme qui aveugle le scanner sur des dizaines de lignes — défaut mesuré sur
 * INV-003 (89 lignes dans 8 fichiers) et sur INV-007, le même jour. Un faux négatif de
 * gardien est MUET PAR CONSTRUCTION : il rend la CI verte à l'instant précis où elle devrait
 * mordre.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')

/** Le point de passage unique — seul fichier de `src/**` autorisé à nommer ces symboles. */
const CHOKEPOINT = path.join('lib', 'fiches', 'comptageObsDistinctes.ts')

/**
 * Les trois symboles qui ne doivent pas s'éparpiller : la colonne de mesure et les deux VM
 * qui la portent. ⚠️ Les VM en font partie autant que la colonne : un call-site qui lirait
 * `observatoire_espece_temporel` en écrivant son propre `SUM(nb_obs_distinct)` serait le
 * geste exact que ce module existe pour empêcher.
 */
const SYMBOLES = [
  'nb_obs_distinct',
  'observatoire_espece_temporel',
  'observatoire_taxon_temporel_distinct',
] as const

/**
 * Valve — bornée à la LIGNE SUIVANTE, jamais globale (doctrine `inv-none:` du rituel
 * invariants et `espece-key-exempt:` d'INV-004). La raison est OBLIGATOIRE : c'est elle qui
 * rend la décision relisible par le prochain lecteur.
 */
const VALVE = /comptage-zone-exempt\s*:\s*\S/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/** Lignes de CODE (commentaires retirés) portant l'un des symboles, valves honorées. */
export function violations(contenu: string): { n: number; symbole: string }[] {
  const brutes = contenu.split('\n')
  const valves = new Set<number>()
  brutes.forEach((l, i) => {
    if (VALVE.test(l)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
  })
  const code = stripComments(contenu).split('\n')
  const out: { n: number; symbole: string }[] = []
  code.forEach((ligne, i) => {
    if (valves.has(i + 1)) return
    for (const s of SYMBOLES) {
      if (ligne.includes(s)) out.push({ n: i + 1, symbole: s })
    }
  })
  return out
}

describe('D2 — « rattachements » et « observations » ne se mélangent pas', () => {
  it('les symboles de comptage distinct ne vivent QUE dans le point de passage unique', () => {
    const fautifs: string[] = []
    for (const f of fichiersSource(SRC)) {
      const rel = path.relative(SRC, f)
      if (rel === CHOKEPOINT) continue
      for (const v of violations(fs.readFileSync(f, 'utf8'))) {
        fautifs.push(`src/${rel}:${v.n} → ${v.symbole}`)
      }
    }
    expect(
      fautifs,
      `Ces sites nomment une mesure de comptage distinct hors du point de passage unique.\n` +
        `Importer un builder de src/${CHOKEPOINT} (son bandeau porte la règle), ou poser une\n` +
        `valve « comptage-zone-exempt: <raison> » sur la ligne précédente.\n\n${fautifs.join('\n')}`
    ).toEqual([])
  })

  it('le point de passage unique existe et porte bien les trois symboles', () => {
    // Sans cette assertion, la garde serait VERTE le jour où quelqu'un renomme la colonne
    // ou supprime le module : elle ne trouverait plus rien à interdire, et se tairait.
    const contenu = fs.readFileSync(path.join(SRC, CHOKEPOINT), 'utf8')
    const code = stripComments(contenu)
    for (const s of SYMBOLES) expect(code, `symbole absent du chokepoint : ${s}`).toContain(s)
  })

  it('la garde saurait voir une faute réintroduite (anti-tautologie)', () => {
    // ⛔ Un gardien qui n'a jamais été vu mordre n'est pas un gardien. On lui soumet les
    // trois formes fautives, telles qu'un développeur pressé les écrirait.
    expect(violations('const t = row.nb_obs_distinct\n')).toHaveLength(1)
    expect(violations("await pool.query(`SELECT 1 FROM ${vm('observatoire_espece_temporel')}`)\n")).toHaveLength(1)
    expect(violations("const v = 'observatoire_taxon_temporel_distinct'\n")).toHaveLength(1)
  })

  it('un commentaire qui CITE le motif ne rougit pas', () => {
    // La garde ne doit pas punir la documentation de la règle qu'elle protège.
    expect(violations('// on ne lit jamais nb_obs_distinct ici\n')).toEqual([])
    expect(violations('/* observatoire_espece_temporel est hors de portée */\n')).toEqual([])
  })

  it('un `/*` vu DANS UNE CHAÎNE n’aveugle pas le scanner (défaut INV-003)', () => {
    // ⛔ Le cas qui a rendu six gardiens aveugles : un découpage maison prend ce `/*` pour
    // l'ouverture d'un bloc et ignore tout jusqu'au prochain `*​/` — donc la faute d'après.
    const source = "const motif = '/*'\nconst t = row.nb_obs_distinct\n"
    expect(violations(source)).toHaveLength(1)
  })

  it('la valve couvre la ligne suivante, et elle seule', () => {
    const couvert = '// comptage-zone-exempt: lecture de contrôle du golden\nconst a = row.nb_obs_distinct\n'
    expect(violations(couvert)).toEqual([])
    const debordement =
      '// comptage-zone-exempt: lecture de contrôle\nconst a = row.nb_obs_distinct\nconst b = row.nb_obs_distinct\n'
    expect(violations(debordement)).toHaveLength(1)
  })

  it('une valve SANS raison ne couvre rien', () => {
    expect(violations('// comptage-zone-exempt:\nconst a = row.nb_obs_distinct\n')).toHaveLength(1)
  })
})

describe('AC17 / D11 — la mesure distincte ne se replie JAMAIS sur 0', () => {
  // ⚠️ La story (AC17) demandait de « retirer le `?? 0` » de ce module : il n'y en avait AUCUN au
  // moment du lot (mesuré le 2026-09-29), le repli passait déjà par `nbObsServi` (`??` vers la
  // valeur de zone). La prémisse était fausse ; cette garde fixe l'état juste pour qu'il le reste.
  const code = stripComments(fs.readFileSync(path.join(SRC, CHOKEPOINT), 'utf8'))

  // Borné aux MESURES (`nb_obs*`, `nb_communes*`) : un compteur interne (`map.get(k) ?? 0`) est
  // légitime, et l'interdire ferait écrire des contorsions au lieu de protéger quoi que ce soit.
  const REPLI_ZERO = /\b(nb_obs\w*|nb_communes\w*)\s*(\?\?|\|\|)\s*0\b/
  const COALESCE_ZERO = /COALESCE\(\s*[^,]*nb_obs_distinct[^,]*,\s*0\s*\)/i

  it('aucun `?? 0` ni `|| 0` sur une mesure, dans le point de passage', () => {
    expect(code).not.toMatch(REPLI_ZERO)
  })

  it('aucun `COALESCE(…nb_obs_distinct…, 0)` dans le SQL du point de passage', () => {
    expect(code).not.toMatch(COALESCE_ZERO)
  })

  it('anti-tautologie : les motifs voient la faute qu\'ils interdisent, et pas le compteur légitime', () => {
    expect('const n = ligne.nb_obs_distinct ?? 0').toMatch(REPLI_ZERO)
    expect('return { nb_obs: l.nb_obs_sp || 0 }').toMatch(REPLI_ZERO)
    expect('COALESCE(SUM(nb_obs_distinct), 0)').toMatch(COALESCE_ZERO)
    expect('groupes.set(cle, (groupes.get(cle) ?? 0) + 1)').not.toMatch(REPLI_ZERO)
  })
})
