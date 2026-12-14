// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-choropleth-f-seuil-zoom-cadrage` — **garde STATIQUE du câblage.**
 *
 * ⛔⛔ **CODE REVIEW 2026-08-02 — les trois couches adverses ont convergé ici, et elles ont
 * raison.** Les 5 assertions de `choroplethConstants.test.ts` sont écrites *exclusivement en
 * termes des constantes* : avec `FIT = MAX − 0.5` et `isVisible = z < MAX`, elles sont des
 * identités algébriques. Elles ne peuvent rougir qu'en éditant `choroplethConstants.ts` —
 * c'est-à-dire le seul fichier où la valeur est déjà unique et déjà correcte. Réécrire
 * `maxZoom: 11` en dur sur un `fitBounds` de `Map.tsx`, ou décrocher le `maxzoom` du layer,
 * laissait la suite **entièrement verte**.
 *
 * ⭐ **Or la justification d'ordre de la story est un TAUX DE REPRODUCTION** : le littéral `11`
 * s'est reproduit une 5ᵉ fois, tout seul, dans le chemin critique, en trois jours. Un test qui
 * verrouille l'arithmétique protège le module ; il ne protège pas contre la faute qui a créé la
 * story. C'est l'« ancre-test qui ne mord pas » que `docs/invariants/README.md` §Couche adverse
 * charge précisément cette revue de signaler.
 *
 * ⭐ **Pourquoi une analyse de source et pas un rendu.** Ce que la story promet est une propriété
 * du DÉPÔT (« les cinq sites lisent la même constante »), pas d'un rendu particulier. Et le rendu
 * est hors d'atteinte : le choroplèthe est peint dans un `<canvas>` WebGL, la suite Playwright
 * tourne sans base de données (§Preuve de la story), et les tests qui touchent le layer
 * (`Map.tuiles.*.test.tsx`) n'observent pas son `maxzoom` sous tous les cadrages.
 * Même famille que `maxZoomCablage2615.test.ts`, `plafondZoomRelatif2614.test.ts` et
 * `dbSchema.noHardcodedSchema.test.ts` (INV-003).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const SRC = path.resolve(__dirname, '../..')
const MAP = fs.readFileSync(path.join(SRC, 'components/Map.tsx'), 'utf8')

/** Lignes de code seules — les commentaires ont le droit de parler du seuil, c'est leur travail. */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l)).join('\n')

const MAP_CODE = codeDe(MAP)
// Story `backlog-contours-4` (AC7) : le module pur de la carte en tuiles porte la spécification de la
// source vectorielle, donc un `maxzoom:` (celui des paliers), à côté de l'expression du choroplèthe.
const TUILES_CODE = codeDe(fs.readFileSync(path.join(SRC, 'lib/carte/contoursTuiles.ts'), 'utf8'))

describe('AC2 — les sites de cadrage de `Map.tsx` consomment la constante, jamais un littéral', () => {
  it('non-vacuité : les options `maxZoom` sont bien trouvées (un renommage rendrait la garde muette)', () => {
    // Sans ce garde-fou, tout le describe passerait sur un ensemble vide le jour où MapLibre
    // renomme l'option ou où le fichier est restructuré : vert et aveugle.
    expect([...MAP_CODE.matchAll(/maxZoom:/g)].length).toBe(3)
  })

  it('⭐⭐ l’ENSEMBLE EXACT des `maxZoom` du fichier est celui que la story autorise', () => {
    // ⚠️ On vérifie l'ensemble complet, pas la seule présence des trois sites câblés : un
    // QUATRIÈME `fitBounds` ajouté demain avec `maxZoom: 11` reproduirait exactement le bug
    // d'origine — analyse éteinte à l'atterrissage sur les petites instances — en laissant
    // les trois sites corrigés parfaitement corrects. C'est cette faute-là qu'on attend.
    const valeurs = [...MAP_CODE.matchAll(/maxZoom:\s*([^,}\n]+)/g)]
      .map((m) => m[1].trim())
      .sort()

    // Story `backlog-contours-7-retrait` : `zoomToCommune` et les deux retours à l'emprise du chemin
    // GeoJSON sont partis avec lui ; leurs successeurs en tuiles sont `zoomerSurBoite` (la zone
    // sélectionnée) et `cadrerSurEnsemble` (atterrissage ET désélection, un seul site).
    expect(valeurs).toEqual([
      '14',                        // zoomerSurBoite : masquage VOLONTAIRE (D2), hors périmètre
      'CHOROPLETH_FIT_MAX_ZOOM',   // cadrerSurEnsemble : l'atterrissage `/territoires` (AC6 a) et la désélection
      'mc?.max_zoom ?? 18',        // plafond de la CARTE (D4), hors périmètre
    ])
  })

  it('⛔ le `maxzoom` du LAYER lit le seuil produit, jamais un nombre', () => {
    // `maxzoom` (minuscule, spec de layer MapLibre) est une clé distincte de `maxZoom`
    // (option de caméra) : elles se ressemblent assez pour qu'un grep étourdi rate celle-ci.
    const layer = [...MAP_CODE.matchAll(/maxzoom:\s*([^,}\n]+)/g)].map((m) => m[1].trim())
    expect(layer).toEqual(['CHOROPLETH_MAX_ZOOM'])
  })

  it('les deux constantes sont bien importées de la source de vérité unique', () => {
    expect(MAP_CODE).toMatch(
      /import\s*\{[^}]*CHOROPLETH_MAX_ZOOM[^}]*CHOROPLETH_FIT_MAX_ZOOM[^}]*\}\s*from\s*'@\/lib\/choroplethConstants'/
    )
  })
})

describe('backlog-contours-4 (AC7) — le module de la carte en tuiles ne porte aucun seuil du choroplèthe', () => {
  it('⛔ son seul `maxzoom` est celui de la SOURCE, lu sur les paliers de la table', () => {
    // La couche choroplèthe est posée par `Map.tsx`, avec
    // `maxzoom: CHOROPLETH_MAX_ZOOM` (assertion ci-dessus) : une seconde spécification de couche ici,
    // avec son propre `maxzoom`, rouvrirait les deux seuils divergents que D5 interdit.
    const valeurs = [...TUILES_CODE.matchAll(/maxzoom:\s*([^,}\n]+)/g)].map((m) => m[1].trim())
    expect(valeurs).toEqual(['table.paliers.max'])
  })

  it('⛔ aucun `maxZoom` de caméra : les cadrages restent dans `Map.tsx`, sous la garde ci-dessus', () => {
    expect(TUILES_CODE).not.toMatch(/maxZoom:/)
  })
})

// Le bloc « D5 — la bascule de détail géométrique interroge le PRÉDICAT » gardait `usePreciseGeojson`,
// retiré avec la route `precise` (story `backlog-contours-7-retrait`) : en tuiles, chaque palier est
// déjà juste, il n'y a plus de bascule de géométrie au seuil. Le prédicat garde son appelant de
// production, la légende (`choroplethLegendState.ts`), que le bloc suivant exige.

describe('le prédicat de visibilité a un call-site de PRODUCTION', () => {
  it('⭐ `isChoroplethVisibleAt` n’est pas une fonction morte que seuls ses tests appellent', () => {
    // Une fonction de visibilité sans appelant est un commentaire exécutable : sa doc affirme
    // que « toute décision passe par ici » pendant que chaque comparateur réel la contourne.
    // C'était l'état livré ; cette assertion empêche d'y retourner.
    const fichiers: string[] = []
    const parcours = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'node_modules') parcours(p)
        } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          fichiers.push(p)
        }
      }
    }
    parcours(SRC)

    const appelants = fichiers.filter(
      (f) =>
        !f.endsWith(path.join('lib', 'choroplethConstants.ts')) &&
        /isChoroplethVisibleAt\s*\(/.test(fs.readFileSync(f, 'utf8'))
    )
    expect(appelants.length).toBeGreaterThan(0)
  })
})
