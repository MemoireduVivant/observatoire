// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  REPRESENTATION_IDS,
  REPRESENTATION_ZOOM,
  isZoomableRepr,
  hasZoomIndicator,
  type RepresentationId,
} from '../representationsCatalog'
import { ZOOMABLE_REPRESENTATION_IDS, isZoomableRepresentation } from '../especes/zoomLimits'

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (T1, AC3 / D1-D3-D8) — **le profil de zoom
 * est une DONNÉE du catalogue, plus une déduction de fichier.**
 *
 * ⭐ **Pourquoi le catalogue PUR et non `representationsRegistry.tsx`, contre la lettre de D1.**
 * D1 place les deux champs sur `RepresentationEntry` — et ils y sont, prouvé par
 * `representations/__tests__/representationsRegistry.test.ts` §AC3 (accord de valeurs **et** garde
 * structurelle « spread seul »). ⚠️ Ce renvoi désignait « un test plus bas » qui n'existait pas :
 * écrit en revue adverse le 2026-08-01. Mais la
 * *source* ne peut pas y vivre : le registre importe React ET les sept composants, et son en-tête
 * l'interdit explicitement aux résolveurs serveur (INV-B). Or D8 désigne **26-15** comme second
 * consommateur, et 26-15 est déjà livré : `ZOOMABLE_REPRESENTATION_IDS` (`zoomLimits.ts`) est lu par
 * `page.tsx` (SERVEUR), `adminSchemas.ts` et `usePanZoom`. Faire dériver un module serveur du
 * registre composant tirerait d3/Nivo dans le rendu serveur.
 *
 * ⇒ La vérité vit dans le noyau **pur** (`representationsCatalog.ts`, la moitié « métadonnées » de
 * l'axe INV-B), le registre l'EXPOSE sans la re-saisir, et `zoomLimits` la CONSOMME. Un seul
 * endroit répond à la question, et les trois surfaces le lisent — ce que D8 demandait.
 *
 * ⚠️ **La divergence que D8 annonçait avait déjà eu lieu** : 26-15 avait sa propre définition
 * (`filter(id => id !== 'table' && id !== 'galaxie')`), une exclusion en dur sans lien avec le
 * catalogue. Les deux listes coïncidaient — jusqu'à la 8ᵉ représentation. Ce fichier est ce qui
 * empêche qu'elles se remettent à diverger.
 */
describe('AC3 — le profil de zoom couvre l’union, et chaque valeur est celle que la story écrit', () => {
  it('les 7 ids ont une entrée (couverture d’union, forcing function à la compile)', () => {
    for (const id of REPRESENTATION_IDS) {
      expect(REPRESENTATION_ZOOM[id], id).toBeDefined()
      expect(typeof REPRESENTATION_ZOOM[id].zoomable, id).toBe('boolean')
      expect(typeof REPRESENTATION_ZOOM[id].zoomIndicator, id).toBe('boolean')
    }
    expect(Object.keys(REPRESENTATION_ZOOM).sort()).toEqual([...REPRESENTATION_IDS].sort())
  })

  it('les valeurs sont EXACTEMENT celles d’AC3 (aucune n’est déduite, toutes sont tranchées)', () => {
    expect(REPRESENTATION_ZOOM).toEqual({
      tree: { zoomable: true, zoomIndicator: false },
      table: { zoomable: false, zoomIndicator: false },
      icicle: { zoomable: true, zoomIndicator: true },
      sunburst: { zoomable: true, zoomIndicator: true },
      treemap: { zoomable: true, zoomIndicator: true },
      galaxie: { zoomable: false, zoomIndicator: false },
      radial: { zoomable: true, zoomIndicator: true },
    })
  })

  it('⭐ l’Arbre zoome SANS indicateur — c’est D2, et c’est le seul cas', () => {
    // Sur l'Arbre, `contentWidth/Height` est une taille DÉRIVÉE DU CONTENU (`especeTreeNaturalSize`
    // depuis `renderedDepth`/`leafCount`/`frameSize`), pas une taille de boîte : `fitScale` — le
    // dénominateur de `z = scale / fitScale` — bouge donc SANS geste de zoom (clic de focus, resize).
    // On n'affiche pas un chiffre qu'on ne sait pas garantir. Ce test empêche qu'on « répare »
    // l'Arbre dans six mois en rallumant l'indicateur.
    // ⚠️ Motif corrigé le 2026-08-01 : la story parlait d'un LOD piloté par le zoom (`lodScale`),
    // supprimé depuis 10-3 — son critère de sortie était déjà satisfait. Énoncé canonique + critère
    // de sortie vérifiable : `REPRESENTATION_ZOOM` dans `representationsCatalog.ts`.
    expect(REPRESENTATION_ZOOM.tree.zoomable).toBe(true)
    expect(REPRESENTATION_ZOOM.tree.zoomIndicator).toBe(false)
    const avecIndicateur = REPRESENTATION_IDS.filter((id) => REPRESENTATION_ZOOM[id].zoomIndicator)
    expect(avecIndicateur.sort()).toEqual(['icicle', 'radial', 'sunburst', 'treemap'])
  })

  it('`hasZoomIndicator` EXIGE `zoomable` — un indicateur sans zoom n’a aucun sens (D3)', () => {
    // Le contrat est écrit dans le type (« n'a de sens que si `zoomable === true` ») : le prédicat
    // doit le FAIRE RESPECTER, pas seulement le documenter. Sans cette conjonction, une entrée
    // future `{zoomable:false, zoomIndicator:true}` — une faute de frappe — publierait un `×N` sur
    // une repr qui ne zoome pas.
    expect(hasZoomIndicator('icicle')).toBe(true)
    expect(hasZoomIndicator('tree')).toBe(false)
    expect(hasZoomIndicator('table')).toBe(false)
    expect(hasZoomIndicator('galaxie')).toBe(false)
    // Prédicat, pas lookup : un id inconnu au runtime (appel non typé) ne throw jamais.
    expect(isZoomableRepr('trapèze' as RepresentationId)).toBe(false)
    expect(hasZoomIndicator('trapèze' as RepresentationId)).toBe(false)
  })
})

describe('D8 — 26-15 CONSOMME le profil, il ne le re-devine plus', () => {
  it('`ZOOMABLE_REPRESENTATION_IDS` ≡ les ids `zoomable` du catalogue', () => {
    const attendu = REPRESENTATION_IDS.filter((id) => REPRESENTATION_ZOOM[id].zoomable)
    expect([...ZOOMABLE_REPRESENTATION_IDS].sort()).toEqual([...attendu].sort())
    for (const id of REPRESENTATION_IDS) {
      expect(isZoomableRepresentation(id), id).toBe(isZoomableRepr(id))
    }
  })

  it('⭐ `zoomLimits` ne porte PLUS d’exclusion en dur de `table`/`galaxie` (la seconde source est morte)', () => {
    // Assertion STRUCTURELLE, et c'est le seul outil possible : tant que les deux listes coïncident,
    // aucun test de comportement ne peut distinguer « dérivé » de « recopié ». La faute ne se voit
    // qu'au jour où une 8ᵉ repr arrive — c'est-à-dire trop tard.
    const src = readFileSync(join(process.cwd(), 'src/lib/especes/zoomLimits.ts'), 'utf8')
    const declaration = src.slice(src.indexOf('export const ZOOMABLE_REPRESENTATION_IDS'))
    const corps = declaration.slice(0, declaration.indexOf('\n)') + 2)
    expect(corps).not.toMatch(/!==\s*'table'/)
    expect(corps).not.toMatch(/!==\s*'galaxie'/)
    expect(corps).toMatch(/isZoomableRepr|REPRESENTATION_ZOOM/)
  })
})
