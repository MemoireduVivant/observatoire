// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE des légendes Nivo (story `backlog-mobile-3-legende-et-mois`, D6, AC5).
 *
 * ⚠️ **Ce que cette garde protège.** La règle « une légende qui ne distingue rien et ne fait rien
 * ne se dessine pas » vit dans `legendeSeries` (`src/lib/charts/legendeSeries.ts`). Une prop
 * `legends={[ … ]}` écrite à la main dans un nouveau graphique ne casse rien et ne rougit aucun
 * test : elle ramène seulement la légende « ■ Observations » qui mange la moitié du graphique
 * sur téléphone, et garde sa réserve de marge. D'où la règle : **toute prop JSX `legends=` de
 * `src/**` a pour valeur la sortie du helper**, c'est-à-dire `x.legends` où `x = legendeSeries(…)`
 * dans le même fichier.
 *
 * Les chaînes `'legends'` des tableaux `layers` ne sont pas des props et ne comptent pas.
 * Valve par ligne : `legende-exempt: <raison>`. La garde démarre à 0 violation (les 7 sites sont
 * migrés), sans cliquet.
 *
 * Découpage des commentaires par le module PARTAGÉ `@/test/stripComments`, jamais une regex
 * locale (angle mort des marqueurs vus dans une chaîne, mesuré sur le gardien d'INV-003).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..', '..')
const VALVE = /legende-exempt:\s*\S/

function fichiersTsx(dossier: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      out.push(...fichiersTsx(chemin))
    } else if (nom.endsWith('.tsx') && !nom.includes('.test.')) {
      out.push(chemin)
    }
  }
  return out
}

/** Expression entre accolades équilibrées à partir de l'accolade ouvrante `debut`. */
function expressionAccolades(source: string, debut: number): string {
  let profondeur = 0
  for (let i = debut; i < source.length; i++) {
    if (source[i] === '{') profondeur++
    else if (source[i] === '}') {
      profondeur--
      if (profondeur === 0) return source.slice(debut + 1, i)
    }
  }
  return source.slice(debut + 1)
}

interface SiteLegende {
  ligne: number
  expression: string
  conforme: boolean
}

/**
 * Tous les sites `legends={…}` d'une source, avec leur verdict. Fonction PURE : le témoin en
 * mémoire et le disque passent par elle, la garde ne peut donc pas être verte par construction.
 */
function sitesLegendes(source: string): SiteLegende[] {
  const code = stripComments(source)
  const brut = source.split('\n')
  const sites: SiteLegende[] = []
  const motif = /\blegends=\{/g
  let m: RegExpExecArray | null
  while ((m = motif.exec(code)) !== null) {
    const accolade = m.index + m[0].length - 1
    const expression = expressionAccolades(code, accolade).trim()
    const ligne = code.slice(0, m.index).split('\n').length
    const sortie = /^([A-Za-z_$][\w$]*)\.legends$/.exec(expression)
    const helper = sortie !== null
      && new RegExp(`\\b${sortie[1]}\\s*=\\s*legendeSeries\\(`).test(code)
    sites.push({ ligne, expression, conforme: helper || VALVE.test(brut[ligne - 1] ?? '') })
  }
  return sites
}

describe('câblage des légendes Nivo sur legendeSeries (backlog-mobile-3, D6)', () => {
  it('témoin : une légende littérale rougit, la sortie du helper passe', () => {
    const litteral = `<ResponsiveBar\n  legends={[{ anchor: 'right', itemWidth: 80 }]}\n/>`
    expect(sitesLegendes(litteral).map(s => s.conforme)).toEqual([false])

    const helper = `const legende = legendeSeries({ nbSeries: 1, geste: false, legende: {} })\n<ResponsiveBar legends={legende.legends} />`
    expect(sitesLegendes(helper).map(s => s.conforme)).toEqual([true])
  })

  it('témoin : `x.legends` sans `x = legendeSeries(…)` rougit (un alias ne blanchit pas)', () => {
    const alias = `const cfg = { legends: [{ anchor: 'right' }] }\n<ResponsiveBar legends={cfg.legends} />`
    expect(sitesLegendes(alias).map(s => s.conforme)).toEqual([false])
  })

  it('témoin : la valve par ligne passe, la chaîne `legends` d\'un tableau `layers` ne compte pas', () => {
    const valve = `<ResponsiveBar legends={[{ anchor: 'right' }]} /> // legende-exempt: légende HTML de repli`
    expect(sitesLegendes(valve).map(s => s.conforme)).toEqual([true])
    expect(sitesLegendes(`layers={['grid', 'legends']}`)).toEqual([])
  })

  it('témoin : un `legends=` commenté ne compte pas', () => {
    expect(sitesLegendes(`// legends={[{ anchor: 'right' }]}\n/* legends={[]} */`)).toEqual([])
  })

  it('disque : toute prop `legends=` de src/** lit la sortie de legendeSeries (0 violation)', () => {
    const fichiers = fichiersTsx(join(RACINE, 'src'))
    const tous: string[] = []
    const violations: string[] = []
    for (const f of fichiers) {
      for (const s of sitesLegendes(readFileSync(f, 'utf8'))) {
        const ou = `${relative(RACINE, f)}:${s.ligne}`
        tous.push(ou)
        if (!s.conforme) violations.push(`${ou} → legends={${s.expression.slice(0, 60)}}`)
      }
    }
    // Anti-vacuité : les 7 sites migrés par la story sont bien vus.
    expect(tous.length).toBeGreaterThanOrEqual(7)
    expect(violations).toEqual([])
  })
})
