// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (D2, AC4) : garde de câblage, en cliquet, de l'étiquette tactile.
 *
 * La règle : **tout graphique qui agit au clic montre d'abord au doigt.** Au doigt, le premier
 * toucher ouvre une étiquette (`useEtiquetteTactile`), le filtre attend son bouton ; à la souris,
 * rien ne change. Un graphique neuf qui câble un `onClick` Nivo sans le crochet filtre au premier
 * toucher, et rien ne le dit : aucun test de rendu ne rougit, aucun type ne proteste.
 *
 * ## Ce qu'elle scanne
 *
 * Découverte automatique, jamais une liste recopiée (une liste est aveugle au fichier neuf) : tout
 * fichier de `src/components/dashboards/**` (hors `__tests__`) qui importe `@nivo/` ET câble un
 * geste d'action (`onClick`, `onSelect`, `onNodeSelect`, ou un `addEventListener('click')`) doit
 * appeler `useEtiquetteTactile(`, ou porter, en commentaire, la valve
 * `etiquette-tactile-exempt: <raison>` (motif obligatoire). Lecture après `stripComments` : un
 * crochet cité en commentaire ne compte pas, une valve écrite dans une chaîne non plus.
 *
 * ## Le cliquet
 *
 * Le nombre de valves est gelé dans `PLAFOND_EXEMPTIONS` : la garde échoue s'il monte, ET s'il
 * descend sans que la constante soit rabaissée dans le même diff (patron
 * `adminUiCliquet.test.ts` : un cliquet se gèle au plus bas atteint). Un fichier qui appelle le
 * crochet ET garde sa valve échoue aussi : une valve ne peut que disparaître.
 *
 * Témoins anti-tautologie en mémoire, passés par LA MÊME fonction pure que le disque (patron
 * `attributionGeoCablage.test.ts`).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..')

/**
 * Valves gelées, à la baisse seulement. Plafond de départ mesuré le 2026-10-10 au commit
 * `b4c6ed53`, avant toute conversion du lot : 29 fichiers (24 présentations, les 4 graphiques
 * territoire branchés sur le store, `GalaxieRepresentation`). Puis `RedListBar`, 29 → 28 ; puis le
 * reste du lot (story backlog-smartphone-11, 11a et 11b), 28 → 2.
 *
 * Les deux restantes sont définitives tant que leur condition ne change pas : `TreeTaxonomique`
 * (D7, double-clic de drill et pan-zoom, item de `deferred-work.md`) et `GalaxieRepresentation`
 * (accueil Espèce, hors des deux mondes : story backlog-smartphone-9).
 */
const PLAFOND_EXEMPTIONS = 2

type Etat = 'hors-champ' | 'converti' | 'valve' | 'fautif'

interface Fichier {
  chemin: string
  contenu: string
}

interface Verdict {
  etat: Etat
  /** Pourquoi le fichier est fautif, ou la raison de sa valve. */
  raison?: string
}

const NIVO = /from\s+['"]@nivo\//
const GESTE = /\bon(?:Click|Select|NodeSelect)\b|addEventListener\(\s*['"]click['"]/
const CROCHET = /\buseEtiquetteTactile\s*\(/
const VALVE = /etiquette-tactile-exempt\s*:([^\n]*)/g

/** Les valves ÉCRITES EN COMMENTAIRE : présentes sur la ligne brute, absentes du code découpé. */
function valvesDe(contenu: string, code: string): string[] {
  const brutes = contenu.split('\n')
  const decoupees = code.split('\n')
  const motifs: string[] = []
  brutes.forEach((ligne, i) => {
    for (const m of ligne.matchAll(VALVE)) {
      if ((decoupees[i] ?? '').includes('etiquette-tactile-exempt')) continue
      motifs.push(m[1].replace(/\*\/|\}/g, '').trim())
    }
  })
  return motifs
}

function verdictEtiquette({ contenu }: Fichier): Verdict {
  const code = stripComments(contenu)
  if (!NIVO.test(code) || !GESTE.test(code)) return { etat: 'hors-champ' }
  const crochet = CROCHET.test(code)
  const valves = valvesDe(contenu, code)
  if (crochet && valves.length > 0) {
    return { etat: 'fautif', raison: 'appelle useEtiquetteTactile ET garde sa valve : retirer la valve' }
  }
  if (crochet) return { etat: 'converti' }
  if (valves.length === 0) {
    return { etat: 'fautif', raison: 'graphique Nivo à geste d\'action sans useEtiquetteTactile ni valve' }
  }
  if (valves.some((v) => v === '')) {
    return { etat: 'fautif', raison: 'valve `etiquette-tactile-exempt:` sans motif' }
  }
  return { etat: 'valve', raison: valves.join(' ; ') }
}

// ─── Le disque ───────────────────────────────────────────────────────────────

function fichiersDashboards(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p).replace(/\\/g, '/'), contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src/components/dashboards'))
  return out
}

const FICHIERS = fichiersDashboards().map((f) => ({ ...f, verdict: verdictEtiquette(f) }))
const dans = (etat: Etat) => FICHIERS.filter((f) => f.verdict.etat === etat)

// ─── Les tests ───────────────────────────────────────────────────────────────

describe('étiquette tactile, garde de câblage : anti-vide', () => {
  it('scanne les graphiques des deux mondes, et pas les tests', () => {
    const chemins = FICHIERS.map((f) => f.chemin)
    expect(chemins.some((c) => c.includes('__tests__'))).toBe(false)
    const enChamp = FICHIERS.filter((f) => f.verdict.etat !== 'hors-champ')
    expect(enChamp.length).toBeGreaterThanOrEqual(30)
  })

  it('les pilotes de la story 10 sont vus convertis ; le radar, en affichage seul, hors champ', () => {
    const etat = (nom: string) => FICHIERS.find((f) => f.chemin.endsWith(`/${nom}`))?.verdict.etat
    expect(etat('GroupBubblePresentation.tsx')).toBe('converti')
    expect(etat('PhenoLinePresentation.tsx')).toBe('converti')
    expect(etat('RadarComparaisonPresentation.tsx')).toBe('hors-champ')
    // Le clic par `addEventListener` est vu, pas seulement le `onClick` Nivo.
    expect(etat('ParallelCoordinatesFamilles.tsx')).not.toBe('hors-champ')
  })
})

describe('étiquette tactile, garde de câblage : anti-tautologie', () => {
  const temoin = (contenu: string) => verdictEtiquette({ chemin: 'temoin.tsx', contenu }).etat
  const NIVO_ONCLICK = [
    "import { ResponsiveBar } from '@nivo/bar'",
    'export default function T({ onSelect }) {',
    '  return <ResponsiveBar data={[]} onClick={(d) => onSelect({ dim: "mois", value: d.id })} />',
    '}',
  ].join('\n')

  it('un graphique Nivo à `onClick` sans crochet ni valve est fautif', () => {
    expect(temoin(NIVO_ONCLICK)).toBe('fautif')
  })

  it('un clic par `addEventListener` sans crochet est fautif', () => {
    const src = "import { line } from '@nivo/line'\nel.addEventListener('click', f)"
    expect(temoin(src)).toBe('fautif')
  })

  it('le crochet appelé le convertit', () => {
    expect(temoin(`${NIVO_ONCLICK}\nconst e = useEtiquetteTactile(courant)`)).toBe('converti')
  })

  it('le crochet cité en commentaire seulement ne compte pas', () => {
    expect(temoin(`// useEtiquetteTactile(courant)\n${NIVO_ONCLICK}`)).toBe('fautif')
    expect(temoin(`/** voir useEtiquetteTactile(courant) */\n${NIVO_ONCLICK}`)).toBe('fautif')
  })

  it('une valve motivée en commentaire l\'exempte', () => {
    expect(temoin(`// etiquette-tactile-exempt: double-clic de drill\n${NIVO_ONCLICK}`)).toBe('valve')
    expect(temoin(`/**\n * etiquette-tactile-exempt: double-clic de drill\n */\n${NIVO_ONCLICK}`)).toBe('valve')
  })

  it('une valve sans motif n\'exempte pas', () => {
    expect(temoin(`// etiquette-tactile-exempt:\n${NIVO_ONCLICK}`)).toBe('fautif')
    expect(temoin(`/* etiquette-tactile-exempt: */\n${NIVO_ONCLICK}`)).toBe('fautif')
  })

  it('une valve écrite dans une chaîne n\'est pas une valve', () => {
    expect(temoin(`const s = 'etiquette-tactile-exempt: raison'\n${NIVO_ONCLICK}`)).toBe('fautif')
  })

  it('un fichier converti qui garde sa valve est fautif (une valve ne peut que disparaître)', () => {
    const src = `// etiquette-tactile-exempt: raison\n${NIVO_ONCLICK}\nuseEtiquetteTactile(c)`
    expect(temoin(src)).toBe('fautif')
  })

  it('sans Nivo, ou sans geste, le fichier est hors champ', () => {
    expect(temoin('export const x = <button onClick={f} />')).toBe('hors-champ')
    expect(temoin("import { ResponsiveRadar } from '@nivo/radar'\n// onClick jamais câblé")).toBe('hors-champ')
  })
})

describe('étiquette tactile, garde de câblage : cliquet', () => {
  const liste = (xs: { chemin: string; verdict: Verdict }[]) =>
    xs.map((f) => `  ${f.chemin} : ${f.verdict.raison}`).join('\n')

  it('aucun graphique filtrable ne filtre au premier toucher sans se prononcer', () => {
    const fautifs = dans('fautif')
    expect(
      fautifs,
      'Au doigt, ce graphique filtrerait au premier toucher. Appeler `useEtiquetteTactile` ' +
        '(docs/nivo-patterns.md §2, « Au doigt »), ou porter une valve ' +
        '`etiquette-tactile-exempt: <raison>` comptée par le cliquet.\n' + liste(fautifs),
    ).toEqual([])
  })

  it(`valves gelées à ${PLAFOND_EXEMPTIONS}, à la baisse seulement`, () => {
    const valves = dans('valve')
    expect(
      valves.length,
      valves.length > PLAFOND_EXEMPTIONS
        ? `Valve de plus (${valves.length} > ${PLAFOND_EXEMPTIONS}) : un graphique neuf montre ` +
            `d'abord au doigt (useEtiquetteTactile).\n${liste(valves)}`
        : `Le compte est descendu à ${valves.length} : rabaisser PLAFOND_EXEMPTIONS à ` +
            `${valves.length} dans ce diff (un cliquet se gèle au plus bas atteint).`,
    ).toBe(PLAFOND_EXEMPTIONS)
  })
})
