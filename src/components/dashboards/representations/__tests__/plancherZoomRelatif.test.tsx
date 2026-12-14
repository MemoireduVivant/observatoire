// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` — **AC10, garde STATIQUE du plancher de recul** : les
 * cinq surfaces reçoivent `minZoom`, il vient du hook `useMinZoom()`, et aucun plancher n'est écrit
 * ailleurs. Modèle : `plafondZoomRelatif2614.test.ts`, dont ce fichier reprend le découpage.
 *
 * ⭐ Pourquoi une analyse de source : une surface oubliée garde le recul à ×0,15 sans rien casser, et
 * un littéral au call-site rendrait le réglage admin de la story suivante inopérant sur cette surface.
 * Aucun test de rendu ne voit l'une ou l'autre faute.
 */
import fs from 'node:fs'
import path from 'node:path'
import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { DEFAULT_MIN_ZOOM } from '@/lib/especes/zoomLimits'
import { useMinZoom } from '../ZoomBoundsContext'

const SRC = path.resolve(__dirname, '../../../..') // → src/

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) fichiersTs(p, acc)
    else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p)
  }
  return acc
}

const TOUS_LES_TS = fichiersTs(SRC).filter((f) => !/__tests__/.test(f))

const estCommentaire = (ligne: string) => /^\s*(\/?\*|\/\/)/.test(ligne)

/** Tous les blocs d'ouverture `<PanZoomViewport … >` d'un fichier (cf. `plafondZoomRelatif2614`). */
function blocsViewport(fichier: string): string[] {
  const blocs: string[] = []
  let courant: string[] | null = null
  for (const ligne of fs.readFileSync(fichier, 'utf8').split('\n')) {
    if (estCommentaire(ligne)) continue
    if (courant === null) {
      if (!/<PanZoomViewport\b/.test(ligne)) continue
      courant = [ligne]
    } else {
      courant.push(ligne)
    }
    if (/(?<![=>])>\s*$/.test(ligne.replace(/=>/g, '  '))) {
      blocs.push(courant.join('\n'))
      courant = null
    }
  }
  if (courant) blocs.push(courant.join('\n'))
  return blocs
}

const MONTEURS = TOUS_LES_TS.filter((f) => blocsViewport(f).length > 0)
const BLOCS = MONTEURS.flatMap((f) => blocsViewport(f).map((bloc, i) => ({ f, i, bloc })))

describe('AC10 — le plancher de recul est câblé sur les cinq surfaces', () => {
  it('les 5 blocs `<PanZoomViewport>` sont trouvés (sinon la garde ne mesure rien)', () => {
    expect(BLOCS.length).toBe(5)
  })

  it('⭐ chaque `<PanZoomViewport>` reçoit `minZoom=`', () => {
    const sans = BLOCS.filter(({ bloc }) => !/\bminZoom=/.test(bloc)).map(
      ({ f, i }) => `${path.relative(SRC, f)}#${i}`
    )
    expect(sans).toEqual([])
  })

  it('⭐ et sa valeur est un identifiant issu de `useMinZoom()`, jamais un littéral', () => {
    const fautifs: string[] = []
    for (const { f, i, bloc } of BLOCS) {
      const valeur = /\bminZoom=\{([^}]*)\}/.exec(bloc)?.[1]?.trim() ?? ''
      const ou = `${path.relative(SRC, f)}#${i}`
      if (!/^[A-Za-z_$][\w$]*$/.test(valeur)) {
        fautifs.push(`${ou} → minZoom={${valeur}}`)
        continue
      }
      const contenu = fs.readFileSync(f, 'utf8')
      if (!new RegExp(`\\bconst\\s+${valeur}\\s*=\\s*useMinZoom\\(\\s*\\)`).test(contenu)) {
        fautifs.push(`${ou} → \`${valeur}\` non issu de useMinZoom()`)
      }
    }
    expect(fautifs).toEqual([])
  })

  it('⛔ aucune constante `*MIN_ZOOM*` / `*MIN_SCALE*` hors de `zoomLimits.ts` et `panZoomMath.ts`', () => {
    // ⚠️ Le motif admet une annotation de type (`const X: T =`) : la garde du plafond ne l'admet pas,
    // et c'est précisément par là que `LEVEL_MIN_ZOOM` lui échappe.
    const fautifs: string[] = []
    for (const f of TOUS_LES_TS) {
      if (/lib\/(especes\/zoomLimits|panZoomMath)\.ts$/.test(f)) continue
      for (const ligne of fs.readFileSync(f, 'utf8').split('\n')) {
        if (estCommentaire(ligne)) continue
        if (/\b(const|let)\s+[A-Z_]*MIN_(SCALE|ZOOM)[A-Z_]*\s*[:=]/.test(ligne)) {
          fautifs.push(`${path.relative(SRC, f)} → ${ligne.trim()}`)
        }
      }
    }
    // Seule exception, NOMMÉE : le barème de révélation des libellés de l'Arbre (un seuil de zoom
    // à partir duquel un rang s'affiche), une autre grandeur qu'un plancher de recul.
    expect(fautifs).toEqual(['lib/especes/labelFit.ts → const LEVEL_MIN_ZOOM: Record<number, number> = {'])
  })

  it('`useMinZoom()` hors provider renvoie `DEFAULT_MIN_ZOOM`', () => {
    const { result } = renderHook(() => useMinZoom())
    expect(result.current).toBe(DEFAULT_MIN_ZOOM)
  })
})
