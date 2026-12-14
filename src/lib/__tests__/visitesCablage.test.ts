// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-2, D1-3, D1-7, D1-9, AC3, AC6, AC7, AC9) : **gardes
 * statiques du moteur de visite**.
 *
 * ## Ce qu'elles empêchent, et pourquoi elles sont STATIQUES
 *
 * Les quatre fautes visées sont **muettes** :
 *
 * 1. **driver.js importé hors de l'adaptateur.** Rien ne casse : la visite marche, mais le
 *    contenu est désormais branché en dur sur une bibliothèque qu'on ne pourra plus remplacer
 *    par une bulle maison sans réécrire les deux visites (D1-2).
 * 2. **Un import statique de plus dans l'amorce.** Elle est montée dans le RootLayout de
 *    l'instance qui a des visites, sur CHAQUE page, y compris pour le visiteur qui n'en lance
 *    aucune. Un import statique de l'orchestrateur, du contenu ou de driver.js y ferait entrer
 *    tout le moteur, sans un test rouge : le coût mesuré d'un montage au RootLayout est de
 *    224 ms à 2 800 ms de processeur sur une fiche légère (`sections-config.md:26`).
 * 3. **La machine qui touche au DOM ou au store.** Elle cesserait d'être testable sans
 *    navigateur, et c'est là que la logique d'avancement se disperserait.
 * 4. **Le parcours de test servi en production.** `__test__` est une valeur réservée : le
 *    registre ne l'ouvre que hors production, et elle ne doit apparaître nulle part ailleurs.
 *
 * ⚠️ Commentaires blanchis par le module PARTAGÉ `stripComments` (ne pas le ré-inliner : sept
 * copies maison ont déjà rendu des gardiens aveugles dans ce dépôt). Les `__tests__/` sont hors
 * scan : un test a le droit d'écrire `__test__`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../../test/stripComments'

const SRC = path.join(__dirname, '..', '..')
const ADAPTATEUR = path.join('components', 'visites', 'renduDriver.ts')
const AMORCE = path.join('components', 'visites', 'VisiteAmorce.tsx')
const MACHINE = path.join('lib', 'visites', 'machine.ts')
const REGISTRE = path.join('content', 'visites', 'index.ts')
const LAYOUT = path.join('app', 'layout.tsx')

/** Un import de driver.js sous toutes ses formes : statique, dynamique, `require`, sous-chemin. */
const MOTIF_DRIVER = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"`]driver\.js(?:\/[^'"`]*)?['"`]/
const VALVE_DRIVER = /visite-driver-exempt\s*:\s*\S/

/** Le parcours de test : la valeur réservée et son dossier. */
const MOTIF_FIXTURE = /__test__|__fixtures__/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.(tsx?|css)$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/** Lignes de code numérotées (commentaires blanchis) ; la valve couvre la ligne SUIVANTE. */
function lignesDeCode(contenu: string, valve: RegExp) {
  const valves = new Set<number>()
  contenu.split('\n').forEach((brute, i) => {
    if (valve.test(brute)) valves.add(i + 2)
  })
  const lignes = stripComments(contenu)
    .split('\n')
    .map((texte, i) => ({ n: i + 1, texte }))
    .filter(({ texte }) => texte.trim())
  return { lignes, valves }
}

const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')

/** Les spécificateurs des imports STATIQUES d'un fichier (commentaires blanchis). */
function importsStatiques(contenu: string): string[] {
  const code = stripComments(contenu)
  const re = /^\s*import\s+(?:type\s+)?(?:[\s\S]*?\sfrom\s+)?['"]([^'"]+)['"]/gm
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) out.push(m[1])
  return out
}

describe('visites · D1-2 / AC6 : driver.js n’est importé que par l’adaptateur', () => {
  it('aucun autre fichier de `src/**` n’importe driver.js (ni sa feuille CSS)', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      if (f.endsWith(ADAPTATEUR)) continue
      const { lignes, valves } = lignesDeCode(fs.readFileSync(f, 'utf8'), VALVE_DRIVER)
      for (const { n, texte } of lignes) {
        if ((MOTIF_DRIVER.test(texte) || /driver\.js\/dist/.test(texte)) && !valves.has(n)) {
          fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(
      fautes,
      'driver.js doit rester derrière l’interface `RenduEtiquette` (src/lib/visites/rendu.ts) : ' +
        'passer par l’adaptateur, ou motiver la ligne avec `visite-driver-exempt: <raison>` :\n' +
        fautes.join('\n'),
    ).toEqual([])
  })

  it('la garde voit bien l’import de l’adaptateur (sinon elle passerait à vide)', () => {
    expect(lire(ADAPTATEUR)).toMatch(MOTIF_DRIVER)
  })

  it.each([
    ['un import nommé', "import { driver } from 'driver.js'"],
    ['un import dynamique', "const m = await import('driver.js')"],
    ['un require', "const d = require(\"driver.js\")"],
    ['un import de feuille', "import 'driver.js/dist/driver.css'"],
    ['un sous-module', "import { hints } from 'driver.js/hints'"],
  ])('anti-tautologie : la garde voit %s', (_l, ligne) => {
    const { lignes } = lignesDeCode(`${ligne}\n`, VALVE_DRIVER)
    expect(lignes.some(({ texte }) => MOTIF_DRIVER.test(texte))).toBe(true)
  })

  it.each([
    ['un commentaire qui cite l’import', "// import { driver } from 'driver.js'"],
    ['un texte qui nomme la bibliothèque', "const credit = 'Bulle : driver.js, MIT'"],
    ['un autre paquet au nom voisin', "import x from 'driver.js-react'"],
  ])('anti-faux-positif : la garde ne tire pas sur %s', (_l, ligne) => {
    const { lignes } = lignesDeCode(`${ligne}\n`, VALVE_DRIVER)
    expect(lignes.some(({ texte }) => MOTIF_DRIVER.test(texte))).toBe(false)
  })

  it('la valve couvre la ligne suivante, et elle seule', () => {
    const { valves } = lignesDeCode(
      "// visite-driver-exempt: essai\nimport { driver } from 'driver.js'\nimport { driver as d } from 'driver.js'\n",
      VALVE_DRIVER,
    )
    expect([...valves]).toEqual([2])
  })
})

describe('visites · D1-7 / AC7 : l’amorce reste minuscule', () => {
  // `next/navigation` (retours du 2026-11-02) : le chemin courant, pour ne rien faire sur `/acces`.
  // Il est déjà dans le bundle de toute page de l'App Router : il n'ajoute rien au visiteur.
  it('n’importe statiquement que React, `next/navigation` et `@/lib/visites/amorce`', () => {
    const imports = importsStatiques(lire(AMORCE))
    expect(imports.length).toBeGreaterThan(0)
    const hors = imports.filter((s) => s !== 'react' && s !== 'next/navigation' && s !== '@/lib/visites/amorce')
    expect(
      hors,
      'L’amorce est montée sur CHAQUE page de l’instance qui a des visites : tout import statique ' +
        'y entre pour tous les visiteurs. Charger le reste par `import()`.',
    ).toEqual([])
  })

  it('charge l’orchestrateur par import dynamique', () => {
    expect(stripComments(lire(AMORCE))).toMatch(/import\(\s*['"]@\/components\/visites\/VisiteOrchestrateur['"]\s*\)/)
  })

  it('anti-tautologie : l’extracteur voit un import statique de trop', () => {
    const faux = "'use client'\nimport { useEffect } from 'react'\nimport Orchestrateur from '@/components/visites/VisiteOrchestrateur'\nimport type { X } from './x'\nimport 'driver.js/dist/driver.css'\n"
    expect(importsStatiques(faux)).toEqual(['react', '@/components/visites/VisiteOrchestrateur', './x', 'driver.js/dist/driver.css'])
  })

  it('le RootLayout ne monte l’amorce que si l’instance a des visites, valeur résolue côté serveur', () => {
    const code = stripComments(lire(LAYOUT))
    expect(code).toMatch(/const visites = lireVisitesInstance\(\)/)
    expect(code).toMatch(/\{visites && <VisiteAmorce instance=\{visites\} \/>\}/)
    // Un seul montage : un second, inconditionnel, ruinerait le « vrai zéro ».
    expect(code.match(/<VisiteAmorce\b/g)?.length).toBe(1)
  })
})

describe('visites · D1-3 / AC3 : la machine est pure', () => {
  it('n’importe que des types de son propre module', () => {
    const code = stripComments(lire(MACHINE))
    const imports = importsStatiques(lire(MACHINE))
    expect(imports.every((s) => s === './types')).toBe(true)
    expect(code).toMatch(/import type /)
    for (const interdit of [/\bdocument\b/, /\bwindow\b/, /useAppStore/, /driver\.js/, /\bDate\b/, /setTimeout/]) {
      expect(code, `machine.ts ne doit pas toucher à ${interdit}`).not.toMatch(interdit)
    }
  })
})

describe('visites · AC9 : le parcours de test n’est jamais servi en production', () => {
  it('`__test__` et `__fixtures__` n’apparaissent que dans le registre, sous garde NODE_ENV', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      if (f.includes(`${path.sep}__fixtures__${path.sep}`)) continue // le parcours lui-même
      const { lignes } = lignesDeCode(fs.readFileSync(f, 'utf8'), /$^/)
      for (const { n, texte } of lignes) {
        if (!MOTIF_FIXTURE.test(texte)) continue
        const garde = f.endsWith(REGISTRE) && /process\.env\.NODE_ENV !== 'production'/.test(texte)
        if (!garde) fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
      }
    }
    expect(
      fautes,
      'Le parcours de test ne s’ouvre que par le registre `src/content/visites/index.ts`, sur la ' +
        'même ligne qu’une garde `process.env.NODE_ENV !== \'production\'` (le build de production ' +
        'retire alors l’import, et `VISITES_INSTANCE=__test__` y reste sans effet) :\n' +
        fautes.join('\n'),
    ).toEqual([])
  })

  it('la garde voit bien l’entrée du registre (sinon elle passerait à vide)', () => {
    expect(stripComments(lire(REGISTRE))).toMatch(MOTIF_FIXTURE)
  })
})

describe('visites · story backlog-visites-4-etat-visiteur (D4-5, AC4) : le store par ses actions seules', () => {
  /**
   * « Recommencer » vide les filtres et rétablit les statistiques. Un `setState` brut le ferait
   * aussi, en silence, mais désynchroniserait `visibleStats` et `statsOrder` (cadrage §11) et
   * contournerait la garde `isViewLocked`. Rien ne rougirait : la page s'afficherait, simplement
   * fausse pour le visiteur suivant.
   */
  const MOTIF_SET_STATE = /\.setState\s*\(/
  const DOSSIERS = [path.join(SRC, 'components', 'visites'), path.join(SRC, 'lib', 'visites')]

  it('aucun `.setState(` dans `src/components/visites/**` ni `src/lib/visites/**`', () => {
    const fautes: string[] = []
    let scannes = 0
    for (const d of DOSSIERS) {
      for (const f of fichiersSource(d)) {
        scannes++
        const { lignes } = lignesDeCode(fs.readFileSync(f, 'utf8'), /$^/)
        for (const { n, texte } of lignes) {
          if (MOTIF_SET_STATE.test(texte)) fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(scannes, 'la garde doit voir des fichiers (sinon elle passerait à vide)').toBeGreaterThan(10)
    expect(
      fautes,
      'Passer par les actions du store (`clearFilters`, `setStatsFromURL`…), jamais `setState` :\n' + fautes.join('\n'),
    ).toEqual([])
  })

  it('anti-tautologie : la garde voit un `setState` et épargne un setter React', () => {
    expect(MOTIF_SET_STATE.test('useAppStore.setState({ filters })')).toBe(true)
    expect(MOTIF_SET_STATE.test('store.setState (x)')).toBe(true)
    expect(MOTIF_SET_STATE.test('setEnCours(null)')).toBe(false)
    expect(MOTIF_SET_STATE.test('const [x, setState] = useState(0); setState(1)')).toBe(false)
  })
})

describe('visites : la page reste cliquable, le focus et le défilement restent au visiteur', () => {
  /**
   * driver.js rend la page inerte hors de la cible, piège la tabulation, prend le focus et fait
   * défiler la page ; l'adaptateur le lui interdit par ses réglages (`allowPageInteraction`,
   * `focus: 'none'`, `scrollIntoView: false`). Ces fils tendus lisent le code et la feuille livrés :
   * une montée qui changerait l'un de ces mécanismes rendrait un réglage muet, sans test rouge
   * ailleurs (les tests de l'adaptateur simulent driver.js).
   */
  const SURCHARGE = path.join('components', 'visites', 'driverSurcharge.css')
  const DRIVER_CSS = path.join(SRC, '..', 'node_modules', 'driver.js', 'dist', 'driver.css')
  const DRIVER_JS = path.join(SRC, '..', 'node_modules', 'driver.js', 'dist', 'driver.js.mjs')
  const js = () => fs.readFileSync(DRIVER_JS, 'utf8')

  it('l’adaptateur importe la surcharge APRÈS la feuille de driver.js', () => {
    const code = stripComments(lire(ADAPTATEUR))
    const iDriver = code.indexOf("import 'driver.js/dist/driver.css'")
    const iSurcharge = code.indexOf("import './driverSurcharge.css'")
    expect(iDriver).toBeGreaterThan(-1)
    expect(iSurcharge).toBeGreaterThan(iDriver)
  })

  it('l’adaptateur pose les trois réglages', () => {
    const code = stripComments(lire(ADAPTATEUR))
    expect(code).toMatch(/allowPageInteraction:\s*true/)
    expect(code).toMatch(/focus:\s*'none'/)
    expect(code).toMatch(/scrollIntoView:\s*false/)
  })

  it('fil tendu : la page interactive lève l’inertie et rend le voile traversable', () => {
    const css = fs.readFileSync(DRIVER_CSS, 'utf8')
    expect(css).toMatch(/\.driver-active :where\(:not\(\.driver-page-interactive \*,[^)]*\)\)\{pointer-events:none\}/)
    expect(css).toMatch(/\.driver-active \.driver-overlay\{pointer-events:none\}/)
    // Le tracé du voile porte `pointer-events: auto` en ligne : seul ce `!important` passe devant.
    expect(css).toMatch(/\.driver-page-interactive \.driver-overlay path\{pointer-events:none!important\}/)
    expect(js()).toMatch(/style\.pointerEvents=`auto`/)
    expect(js()).toMatch(/=`driver-page-interactive`/)
    expect(js()).toMatch(/classList\.toggle\(\w+,!!\w+\(e,n,`allowPageInteraction`\)\)/)
  })

  it('fil tendu : le piège de tabulation se désarme sur la page interactive', () => {
    const piege = /if\(!e\.state\.isInitialized\|\|!\(t\.key===`Tab`\|\|t\.keyCode===9\)\|\|(\w+)\(e\)\)return/.exec(js())
    expect(piege).not.toBeNull()
    const lecture = new RegExp(`function ${piege![1]}\\(e\\)\\{return!!\\w+\\(e,e\\.state\\.activeStep,\`allowPageInteraction\`\\)\\}`)
    expect(js()).toMatch(lecture)
  })

  it('fil tendu : `focus: none` garde le focus, `scrollIntoView: false` coupe les deux défilements', () => {
    expect(js()).toMatch(/\|\|\w+\(e,n,`focus`\)===`none`\|\|/)
    expect(js()).toMatch(/let (\w+)=\w+\(e,n,`scrollIntoView`\);\1!==!1&&/)
    expect(js()).toMatch(/\.scrollIntoView!==!1&&/)
  })

  it('fil tendu : la zone d’annonce de driver.js existe, et la surcharge la retire de l’arbre d’accessibilité', () => {
    expect(js()).toMatch(/className=`driver-live-region`,\w+\.setAttribute\(`aria-live`,`polite`\)/)
    const surcharge = lire(SURCHARGE).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(surcharge).toMatch(/\.driver-live-region\s*\{\s*display:\s*none !important;?\s*\}/)
  })
})
