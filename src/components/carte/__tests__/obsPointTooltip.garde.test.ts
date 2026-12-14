// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Gardes STATIQUES — story backlog-popup-points-obs-cachees (AC-2, AC-8).
 *
 * Ces deux assertions ne testent pas un comportement : elles testent qu'on n'a pas
 * REVERTÉ une décision. Un test comportemental serait aveugle dans les deux cas —
 * remettre un `setHTML` rendrait une étiquette (verte au rendu), et ajouter
 * `clusterProperties` ne casserait rien de visible (juste un donut monochrome).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ESPECE_MAP = join(process.cwd(), 'src/components/fiche-taxon/sections/EspeceMap.tsx')
const source = readFileSync(ESPECE_MAP, 'utf-8')

/** Retire les commentaires : une décision est souvent CITÉE dans le commentaire qui l'interdit. */
function codeSeul(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n')
}

const code = codeSeul(source)

describe('AC-8 — EspeceMap ne revient jamais au popup MapLibre', () => {
  it("n'instancie plus `maplibregl.Popup`", () => {
    // C'est cette garde qui empêche la « re-simplification » vers un `setHTML` : le popup
    // lisait `e.features[0]` et jetait le reste de la pile — 29,4 % des observations
    // inatteignables au clic sur une base réelle (mesure du 2026-08-03).
    expect(code).not.toMatch(/new\s+maplibregl\.Popup/)
    expect(code).not.toMatch(/\.setHTML\s*\(/)
  })

  it('monte le panneau partagé à la place', () => {
    expect(source).toContain("from '@/components/carte/ObsPointTooltip'")
  })

  it('interroge TOUTE la pile, filtrée sur la couche des points non clusterisés (AC-1)', () => {
    // Sans le filtre `layers`, l'appel remonte aussi les mailles et tout ce qui est visible.
    // ⚠️ C'est cette assertion POSITIVE qui garde AC-1, et elle seule : elle échoue sur le
    // revert exact (le handler d'avant-story lisait `e.features?.[0]` et n'appelait jamais
    // `queryRenderedFeatures`).
    expect(code).toMatch(/queryRenderedFeatures\(\s*e\.point,\s*\{\s*\n?\s*layers:\s*\[POINTS_LAYER_UNCLUSTERED\]/)

    // ⛔ Une garde NÉGATIVE de la forme `not.toMatch(/const feat = e\.features\?\.\[0\][\s\S]{0,400}POINTS_LAYER_UNCLUSTERED/)`
    // a vécu ici : elle passait À VIDE. Le code d'origine plaçait la constante AVANT la
    // lecture (`map.on('click', POINTS_LAYER_UNCLUSTERED, (e) => { const feat = e.features?.[0]`),
    // donc l'ordre du motif ne s'y rencontrait jamais — elle serait restée verte sur le
    // revert qu'elle prétendait interdire. Une garde qui ne peut pas rougir est pire que pas
    // de garde : elle occupe la place de celle qui aurait mordu. Sa remplaçante teste le
    // handler des POINTS là où il vit, sans dépendre d'une distance textuelle : le handler
    // de la maille lit légitimement `e.features?.[0]`, lui.
    const handlerPoints = /map\.on\(\s*'click',\s*POINTS_LAYER_UNCLUSTERED[\s\S]*?\n {6}\}\)/.exec(code)
    expect(handlerPoints).not.toBeNull()
    expect(handlerPoints![0]).not.toContain('e.features?.[0]')
  })
})

describe('revue — le panneau tombe quand la DONNÉE change, pas seulement le mode', () => {
  it('le reset dépend du GeoJSON, pas du seul couple (mode, cdRef)', () => {
    // Le re-fetch filtré (17-6) remplace la source sans toucher ni au mode ni au `cdRef` :
    // un panneau ouvert sur une pile de 12 survivait au filtre et continuait d'annoncer
    // « 12 observations » en listant des dates que la carte ne montrait plus. Garde statique
    // parce qu'un test de rendu passerait par le mock MapLibre, aveugle au re-fetch.
    const reset = /useEffect\(\(\) => \{\n\s*setPanneau\(null\)\n\s*\}, \[([^\]]*)\]\)/.exec(source)
    expect(reset).not.toBeNull()
    expect(reset![1]).toContain('pointsGeojson')
    expect(reset![1]).toContain('maillesGeojson')
  })
})

describe('AC-2 (négatif) — le clustering espèce n’emprunte PAS la voie du territoire', () => {
  it("n'ajoute pas `clusterProperties` à la source de points", () => {
    // La mesure l'interdit : l'empilement est à coordonnée STRICTEMENT identique, il survit
    // donc au zoom maximal. Au moment où le visiteur clique une pile, MapLibre a déjà
    // dé-clusterisé — `getClusterLeaves` n'a plus rien à ouvrir. Et `clusterProperties`
    // agrège `group2_inpn` : sur une fiche espèce, tous les points partagent le même groupe
    // par construction, la sortie serait un donut monochrome — un mécanisme à sortie constante.
    expect(code).not.toContain('clusterProperties')
    expect(code).not.toContain('getClusterLeaves')
  })

  it('conserve le `easeTo` au clic sur un cluster (désagréger, jamais vider une liste)', () => {
    expect(code).toContain('getClusterExpansionZoom')
    expect(code).toContain('easeTo')
  })
})
