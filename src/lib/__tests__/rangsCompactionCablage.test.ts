// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` (AC6) — **garde statique** de la règle de
 * compaction des rangs.
 *
 * ── Pourquoi une garde statique, et pas le compilateur ───────────────────────
 * La règle (D-B1-1) est une propriété de FORME : « aucun rang n'est présumé renseigné ». Un
 * `if (regne === 'Fungi')` ajouté demain compile, passe les tests de rendu de la branche sur
 * laquelle il a été écrit, et **diverge en silence sur une autre** — parce que le trou n'est
 * pas une propriété du référentiel mais du couple (règne, rang), et qu'il se déplace : chez
 * Plantae c'est le phylum (10,8 % de complétude), chez Fungi la classe (73,4 %), chez Archaea
 * la famille (60,6 %). Mesuré sur TaxRef le 2026-09-13.
 *
 * ⛔ **Ce lot a déjà commis la faute une fois** : un correctif « sauter le phylum » avait été
 * acté au cadrage. Il est faux dans son PRINCIPE, pas insuffisant — chez Fungi il écarterait
 * un rang plein (100 %) en conservant un rang troué. C'est cette faute-là que le scan attrape,
 * et c'est pourquoi la garde porte sur la forme et non sur un comportement observé.
 *
 * ── Périmètre AUTO-DÉCOUVERT ─────────────────────────────────────────────────
 * ⚠️ **Tout fichier de `src/**` qui importe le résolveur est dedans**, plus les call-sites de
 * chaîne historiques. Une liste de fichiers surveillés écrite à la main serait aveugle au
 * consommateur ajouté demain — c'est-à-dire précisément à celui qui n'a pas lu la story.
 *
 * ⚠️ Le découpage des commentaires est **partagé** (`src/test/stripComments`) : une copie
 * locale rouvrirait l'angle mort mesuré sur INV-003 (89 lignes de code invisibles au scan).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { TAXON_RANGS_SUPRA } from '@/lib/taxonRang'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const SRC = path.join(REPO_ROOT, 'src')

/** Le module dont l'import fait entrer un fichier dans le périmètre. */
const RESOLVEUR = '@/lib/taxonLignee'

/**
 * Call-sites de chaîne qui décident de l'affichage d'une lignée **sans** forcément importer le
 * résolveur (les deux fils d'Ariane appliquent la règle par un filtre de label vide, ce qui est
 * conforme mais ne passe pas par l'import). Ancrage explicite : ils sont nommés parce que
 * l'auto-découverte ne peut pas les voir.
 *
 * ⚠️ Un chemin qui disparaît fait ROUGIR la garde — un fichier renommé sans que sa règle soit
 * reportée est exactement l'accident que cette liste existe pour signaler.
 */
const ANCRAGES = [
  'lib/taxonLignee.ts',
  'lib/taxonPath.ts',
  'lib/especes/buildTaxoTree.ts',
  'lib/especes/flattenTaxoTree.ts',
  'components/fiche-taxon/sections/FilArianeTaxonomique.tsx',
]

/**
 * Valve — la raison est **obligatoire**, c'est elle qui rend la décision relisible. Elle couvre
 * la ligne SUIVANTE, et elle seule.
 */
const VALVE = /compaction-rang-exempt\s*:\s*\S/

const RANGS = TAXON_RANGS_SUPRA.join('|')

/**
 * Les règnes de TaxRef, nommés pour être interdits. ⛔ Cette liste est la SEULE occurrence
 * légitime de ces noms dans le périmètre : elle sert à les bannir, pas à les utiliser.
 */
const REGNES =
  'Animalia|Plantae|Fungi|Chromista|Bacteria|Protozoa|Archaea|Orthornavirae|Viruses'

interface Motif {
  nom: string
  re: RegExp
  pourquoi: string
}

const MOTIFS: Motif[] = [
  {
    nom: 'condition sur un nom de RANG',
    re: new RegExp(`(===|!==|==(?!=)|!=(?!=))\\s*['"\`](${RANGS})['"\`]|['"\`](${RANGS})['"\`]\\s*(===|!==|==(?!=)|!=(?!=))|\\bcase\\s+['"\`](${RANGS})['"\`]`),
    pourquoi:
      "le rang à sauter dépend du RÈGNE et se déplace — une condition sur un nom de rang est fausse sur la branche qu'on n'a pas testée",
  },
  {
    nom: 'nom de RÈGNE en dur',
    re: new RegExp(`['"\`](${REGNES})['"\`]`),
    pourquoi:
      "une instance flore est servie par le même code qu'une instance faune — un règne en dur y est faux ou inerte",
  },
  {
    nom: 'COALESCE entre deux colonnes de rang',
    re: new RegExp(`COALESCE\\s*\\(\\s*\\w*\\.?(${RANGS})\\s*,\\s*\\w*\\.?(${RANGS})`, 'i'),
    pourquoi:
      "on compacte, on ne REMPLACE jamais : un nœud étiqueté « embranchement » portant une classe est faux ET cohérent, donc invisible",
  },
]

/** Fichiers `.ts`/`.tsx` de `src/**`, tests exclus (ils exercent légitimement des cas nommés). */
function fichiersSource(dir: string): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      out.push(...fichiersSource(abs))
    } else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      out.push(abs)
    }
  }
  return out
}

/** Lignes de CODE (commentaires retirés) + les lignes couvertes par une valve. */
export function analyser(contenu: string): {
  lignes: { n: number; texte: string }[]
  valves: Set<number>
} {
  const valves = new Set<number>()
  contenu.split('\n').forEach((brute, i) => {
    if (VALVE.test(brute)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
  })
  const lignes = stripComments(contenu)
    .split('\n')
    .map((texte, i) => ({ n: i + 1, texte }))
    .filter((l) => l.texte.trim() !== '')
  return { lignes, valves }
}

/** Les violations d'un contenu, valves appliquées. */
export function violations(contenu: string): string[] {
  const { lignes, valves } = analyser(contenu)
  const out: string[] = []
  for (const { n, texte } of lignes) {
    if (valves.has(n)) continue
    for (const m of MOTIFS) {
      if (m.re.test(texte)) out.push(`L${n} — ${m.nom} : ${texte.trim()}`)
    }
  }
  return out
}

/** Le périmètre : ancrages + tout fichier qui importe le résolveur. */
function perimetre(): string[] {
  const dansPerimetre = new Set<string>()
  for (const rel of ANCRAGES) dansPerimetre.add(path.join(SRC, rel))
  for (const abs of fichiersSource(SRC)) {
    if (fs.readFileSync(abs, 'utf8').includes(RESOLVEUR)) dansPerimetre.add(abs)
  }
  return [...dansPerimetre].sort()
}

describe('AC6 — la règle de compaction ne se réécrit pas en conditions', () => {
  it('les ancrages existent tous (un renommage silencieux fait rougir)', () => {
    for (const rel of ANCRAGES) {
      expect(fs.existsSync(path.join(SRC, rel)), `ancrage disparu : ${rel}`).toBe(true)
    }
  })

  it('le périmètre est AUTO-DÉCOUVERT, pas seulement la liste écrite à la main', () => {
    const p = perimetre()
    // Le résolveur a au moins deux consommateurs réels, sinon l'auto-découverte ne prouve rien.
    const importeurs = p.filter((f) => fs.readFileSync(f, 'utf8').includes(RESOLVEUR))
    expect(importeurs.length).toBeGreaterThanOrEqual(2)
  })

  it('⛔ aucune condition sur un nom de rang, aucun règne en dur, aucun COALESCE inter-rangs', () => {
    const fautes: string[] = []
    for (const abs of perimetre()) {
      for (const v of violations(fs.readFileSync(abs, 'utf8'))) {
        fautes.push(`${path.relative(REPO_ROOT, abs)}:${v}`)
      }
    }
    expect(fautes, `\n${fautes.join('\n')}\n\nValve : « compaction-rang-exempt: <raison> » sur la ligne au-dessus.`).toEqual([])
  })
})

/**
 * ⛔ **Contrôle ANTI-TAUTOLOGIE.** Une garde verte ne prouve rien tant qu'on ne l'a pas vue
 * mordre : le scan pourrait être aveugle (motif jamais compilé, périmètre vide, découpage de
 * commentaires qui avale le fichier) et rester vert pour toujours. On lui soumet donc les
 * violations réelles que la story interdit, et on exige qu'il les refuse.
 */
describe('la garde MORD — cas de violation fabriqués', () => {
  it.each([
    ["if (rang === 'phylum') return null", 'condition sur un nom de RANG'],
    ["const saut = 'classe' === r", 'condition sur un nom de RANG'],
    ["switch (r) { case 'famille': break }", 'condition sur un nom de RANG'],
    ["if (sp.regne === 'Fungi') sauterLaClasse()", 'nom de RÈGNE en dur'],
    ['const col = `COALESCE(phylum, classe)`', 'COALESCE entre deux colonnes de rang'],
    ["const col = 'COALESCE(t.phylum, t.classe)'", 'COALESCE entre deux colonnes de rang'],
  ])('refuse « %s »', (source, motif) => {
    const v = violations(source)
    expect(v.length, `non détecté : ${source}`).toBeGreaterThan(0)
    expect(v.join('\n')).toContain(motif)
  })

  it('⛔ le motif n’est PAS aveuglé par un commentaire de bloc mal refermé', () => {
    // Le défaut mesuré sur INV-003 : un `/*` vu DANS une chaîne ouvrait un bloc fantôme et
    // rendait la suite du fichier invisible au scan. `stripComments` est partagé pour ça.
    const source = "const motif = '/* pas un commentaire'\nif (rang === 'phylum') stop()\n"
    expect(violations(source).length).toBeGreaterThan(0)
  })

  it('n’accuse PAS le code conforme (pas de faux positif sur l’idiome de la story)', () => {
    const conforme = [
      "for (const rang of TAXON_RANGS_SUPRA) { if (estRangVide(source[rang])) continue }",
      'const segments = ligneeRangsRenseignes(sp)',
      "RANG_COL[rang]",
      "{ regne: sp.regne, phylum: sp.phylum, classe: sp.classe }",
    ].join('\n')
    expect(violations(conforme)).toEqual([])
  })

  it('la valve couvre la ligne SUIVANTE, et elle seule', () => {
    const avec = "// compaction-rang-exempt: mapping de sous-niveau, pas un saut de rang\nif (r === 'phylum') x()\nif (r === 'classe') y()\n"
    const v = violations(avec)
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('L3')
  })

  it('une valve SANS raison ne couvre rien', () => {
    expect(violations("// compaction-rang-exempt:\nif (r === 'phylum') x()\n")).toHaveLength(1)
  })
})
