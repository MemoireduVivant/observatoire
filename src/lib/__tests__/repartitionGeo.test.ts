// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — helpers purs de jointure ISO-2 (story 13-4, AC6).
 *
 * Verrouille : normalisation casse, set observé (dédup / codes vides ignorés),
 * `featureFill` (observé→vert, inconnu/absent→gris), équivalence
 * `buildFillColorExpression` ↔ `featureFill` (dont set vide = couleur plate, AC3).
 */
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  normalizeIso2,
  observedIso2Set,
  featureFill,
  buildFillColorExpression,
  featureIso2Set,
  findUnmappedObservedCodes,
  nbTerritoires,
  KNOWN_UNMAPPED,
  REPARTITION_COLORS,
  type WorldFeatureLike,
} from '../repartitionGeo'
import type { RepartitionPays } from '../taxonRepartition'
import codesFixture from './fixtures/taxon_repartition_codes.json'

const pays = (country_code: string, nb_occ = 1): RepartitionPays => ({ country_code, nb_occ })

// ── Asset GeoJSON monde RÉELLEMENT LIVRÉ (Natural Earth 1:50m admin_0_map_units) ──
// On lit le fichier livré (pas une fixture) : le RED honnête de ce fix est GÉOMÉTRIQUE
// (présence des features DOM `GF/RE/GP/MQ/YT`), pas l'expression `fill-color` qui, elle,
// passait déjà (le bug était une France-MultiPolygon englobant la Guyane, pas du code).
const WORLD_PATH = path.join(process.cwd(), 'public', 'assets', 'geo', 'world-countries.geojson')
interface RawWorldFeature {
  properties?: { iso2?: string | null } | null
  geometry?: { type?: string } | null
}
const world = JSON.parse(fs.readFileSync(WORLD_PATH, 'utf8')) as {
  features: RawWorldFeature[]
}
const findFeature = (iso2: string): RawWorldFeature | undefined =>
  world.features.find((f) => f.properties?.iso2 === iso2)

describe('normalizeIso2', () => {
  it('met en majuscules et trim', () => {
    expect(normalizeIso2(' fr ')).toBe('FR')
    expect(normalizeIso2('be')).toBe('BE')
  })
  it('renvoie null pour vide / non-string', () => {
    expect(normalizeIso2('')).toBeNull()
    expect(normalizeIso2('   ')).toBeNull()
    expect(normalizeIso2(null)).toBeNull()
    expect(normalizeIso2(undefined)).toBeNull()
    expect(normalizeIso2(42)).toBeNull()
  })
})

describe('observedIso2Set', () => {
  it('construit un set normalisé et dédupliqué', () => {
    const set = observedIso2Set([pays('fr'), pays('FR'), pays('be'), pays(' de ')])
    expect([...set].sort()).toEqual(['BE', 'DE', 'FR'])
  })
  it('ignore les codes vides sans crasher', () => {
    const set = observedIso2Set([pays('fr'), pays(''), pays('  ')])
    expect([...set]).toEqual(['FR'])
  })
  it('renvoie un set vide pour null / undefined / []', () => {
    expect(observedIso2Set(null).size).toBe(0)
    expect(observedIso2Set(undefined).size).toBe(0)
    expect(observedIso2Set([]).size).toBe(0)
  })
})

describe('nbTerritoires — compteur ≡ territoires coloriés (story B, DB7/DB8)', () => {
  it('exclut le placeholder ZZ ({FR, ZZ} → 1, pas 2)', () => {
    expect(nbTerritoires([pays('FR'), pays('ZZ')])).toBe(1)
  })
  it('exclut TOUT KNOWN_UNMAPPED, pas seulement ZZ ({FR, GI, UM, BV} → 1)', () => {
    // GI/UM/BV sont des territoires réels mais sans feature à 1:50m → non coloriés,
    // donc non comptés (le chiffre ne doit jamais dépasser ce qui est peint).
    expect(nbTerritoires([pays('FR'), pays('GI'), pays('UM'), pays('BV')])).toBe(1)
  })
  it('normalise la casse et déduplique ({fr, FR, be} → 2)', () => {
    expect(nbTerritoires([pays('fr'), pays('FR'), pays('be')])).toBe(2)
  })
  it('ignore les codes vides / non joignables', () => {
    expect(nbTerritoires([pays('FR'), pays(''), pays('  ')])).toBe(1)
  })
  it('renvoie 0 pour null / undefined / [] / que du KNOWN_UNMAPPED', () => {
    expect(nbTerritoires(null)).toBe(0)
    expect(nbTerritoires(undefined)).toBe(0)
    expect(nbTerritoires([])).toBe(0)
    expect(nbTerritoires([pays('ZZ')])).toBe(0)
  })
})

describe('featureFill', () => {
  const observed = observedIso2Set([pays('FR'), pays('ES')])
  const feat = (iso2: string | null | undefined): WorldFeatureLike => ({ properties: { iso2 } })

  it('colore en vert thème un pays observé (casse insensible)', () => {
    expect(featureFill(feat('FR'), observed)).toBe(REPARTITION_COLORS.observed)
    expect(featureFill(feat('fr'), observed)).toBe(REPARTITION_COLORS.observed)
  })
  it('colore en gris un pays non observé', () => {
    expect(featureFill(feat('DE'), observed)).toBe(REPARTITION_COLORS.unobserved)
  })
  it('colore en gris une feature sans iso2 (territoire disputé) sans crasher', () => {
    expect(featureFill(feat(null), observed)).toBe(REPARTITION_COLORS.unobserved)
    expect(featureFill(feat(undefined), observed)).toBe(REPARTITION_COLORS.unobserved)
    expect(featureFill({ properties: null }, observed)).toBe(REPARTITION_COLORS.unobserved)
    expect(featureFill({}, observed)).toBe(REPARTITION_COLORS.unobserved)
  })
})

describe('buildFillColorExpression', () => {
  it('renvoie la couleur plate unobserved quand aucun pays observé (AC3)', () => {
    expect(buildFillColorExpression(observedIso2Set([]))).toBe(REPARTITION_COLORS.unobserved)
  })

  it("produit un match MapLibre cohérent avec featureFill", () => {
    const observed = observedIso2Set([pays('FR'), pays('ES')])
    const expr = buildFillColorExpression(observed) as unknown[]
    expect(expr[0]).toBe('match')
    expect(expr[1]).toEqual(['get', 'iso2'])
    expect([...(expr[2] as string[])].sort()).toEqual(['ES', 'FR'])
    expect(expr[3]).toBe(REPARTITION_COLORS.observed)
    expect(expr[4]).toBe(REPARTITION_COLORS.unobserved)

    // Équivalence sémantique : pour chaque code, l'expression désigne la même
    // couleur que featureFill.
    for (const code of ['FR', 'ES', 'DE', 'ZZ']) {
      const viaFeature = featureFill({ properties: { iso2: code } }, observed)
      const labels = expr[2] as string[]
      const viaExpr = labels.includes(code) ? expr[3] : expr[4]
      expect(viaExpr).toBe(viaFeature)
    }
  })
})

// ════════════════════════════════════════════════════════════════════════════
// Non-régression JUSTESSE de la carte (story backlog-repartition-A)
// Swap couche Natural Earth Countries 110m → admin_0_map_units 50m.
// ════════════════════════════════════════════════════════════════════════════

// Codes des DOM-TOM français attendus comme features DISTINCTES de `FR`.
const DOM_TOM = ['GF', 'RE', 'GP', 'MQ', 'YT', 'PF', 'NC', 'PM', 'WF', 'MF', 'BL'] as const

describe('AC-A2 — territoires ultramarins = features à code propre', () => {
  it('la métropole FR existe et est une feature à part entière', () => {
    expect(findFeature('FR')).toBeDefined()
  })

  it.each(DOM_TOM)('la feature %s existe, distincte de FR (fix du faux négatif)', (code) => {
    // RED honnête : au 110m Countries, GF/RE/GP/MQ/YT n'existaient PAS (soudés sous
    // FR ou trop petits) → ce bloc rougissait avant le swap de couche.
    expect(findFeature(code)).toBeDefined()
  })
})

describe('AC-A1 — un taxon métropolitain ne peint PAS la Guyane', () => {
  it('observed = {FR} seul ⇒ la feature GF reste unobserved', () => {
    const observed = observedIso2Set([pays('FR')])
    const gf = findFeature('GF')
    expect(gf).toBeDefined()
    // Le cœur du fix : GF est une feature séparée ⇒ colorier FR ne la touche pas.
    expect(featureFill(gf as WorldFeatureLike, observed)).toBe(REPARTITION_COLORS.unobserved)
    // ...et la métropole, elle, se colorie bien.
    const fr = findFeature('FR')
    expect(featureFill(fr as WorldFeatureLike, observed)).toBe(REPARTITION_COLORS.observed)
  })

  it('un taxon à vraies données GF colorie GF ET FR distinctement', () => {
    const observed = observedIso2Set([pays('GF'), pays('FR')])
    expect(featureFill(findFeature('GF') as WorldFeatureLike, observed)).toBe(
      REPARTITION_COLORS.observed
    )
    expect(featureFill(findFeature('FR') as WorldFeatureLike, observed)).toBe(
      REPARTITION_COLORS.observed
    )
    // La Réunion, elle, non observée : reste grise (aplat par territoire).
    expect(featureFill(findFeature('RE') as WorldFeatureLike, observed)).toBe(
      REPARTITION_COLORS.unobserved
    )
  })
})

describe('AC-A3 — couverture multi-tenant, doublons, snapshot golden', () => {
  const featureCodes = featureIso2Set(world)

  it('zéro doublon d\'iso2 entre features (deux features même code = aplat ambigu)', () => {
    const counts = new Map<string, number>()
    for (const f of world.features) {
      const c = f.properties?.iso2
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    const dups = [...counts.entries()].filter(([, n]) => n > 1).map(([c]) => c)
    expect(dups).toEqual([])
  })

  it('tout code de la base a une feature, sauf KNOWN_UNMAPPED', () => {
    const codes = codesFixture.codes as string[]
    const uncovered = codes.filter((c) => !featureCodes.has(c) && !KNOWN_UNMAPPED.has(c))
    expect(uncovered).toEqual([])
  })

  it('KNOWN_UNMAPPED ne contient aucun code qui A une feature (liste honnête, pas gonflée)', () => {
    // Empêche de « faire passer » la couverture en jetant tout l'alphabet dans
    // KNOWN_UNMAPPED : chaque entrée doit être un vrai trou du GeoJSON.
    for (const code of KNOWN_UNMAPPED) {
      expect(featureCodes.has(code)).toBe(false)
    }
  })

  it('XK (Kosovo) est mappé par map_units (via ISO_A2_EH), donc HORS KNOWN_UNMAPPED', () => {
    expect(featureCodes.has('XK')).toBe(true)
    expect(KNOWN_UNMAPPED.has('XK')).toBe(false)
  })

  it('snapshot golden du Set des iso2 livrés (tout futur swap fait diff-er la liste)', () => {
    expect([...featureCodes].sort()).toMatchSnapshot()
  })
})

describe('AC-A4 — dérivation iso2 : aucun code fréquent ne tombe à vide/-99', () => {
  it.each(['FR', 'GB', 'DE', 'ES', 'IT', 'US', 'BE', 'NL', 'PT', 'CH'])(
    'le code fréquent %s est présent et bien formé (2 lettres A-Z)',
    (code) => {
      const f = findFeature(code)
      expect(f).toBeDefined()
      expect(code).toMatch(/^[A-Z]{2}$/)
    }
  )

  it('aucune feature ne porte un iso2 mal formé (-99, FR-973, longueur ≠ 2)', () => {
    const malformed = world.features
      .map((f) => f.properties?.iso2)
      .filter((c): c is string => typeof c === 'string' && !/^[A-Z]{2}$/.test(c))
    expect(malformed).toEqual([])
  })
})

describe('AC-A5 — garde-fou dev : code servi sans feature', () => {
  const featureCodes = featureIso2Set(world)

  it('signale un code observé absent des features ET de KNOWN_UNMAPPED', () => {
    const warn = vi.fn()
    // 'QQ' : code bidon, ni feature ni unmapped → doit être signalé.
    const missing = findUnmappedObservedCodes(observedIso2Set([pays('FR'), pays('QQ')]), featureCodes, warn)
    expect(missing).toEqual(['QQ'])
    expect(warn).toHaveBeenCalledOnce()
  })

  it('ne signale PAS les codes couverts ni ceux de KNOWN_UNMAPPED', () => {
    const warn = vi.fn()
    const missing = findUnmappedObservedCodes(
      observedIso2Set([pays('FR'), pays('GF'), pays('ZZ'), pays('GI')]),
      featureCodes,
      warn
    )
    expect(missing).toEqual([])
    expect(warn).not.toHaveBeenCalled()
  })

  it('est muet en production (NODE_ENV=production ⇒ renvoie [] sans avertir)', () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      const warn = vi.fn()
      const missing = findUnmappedObservedCodes(observedIso2Set([pays('QQ')]), featureCodes, warn)
      expect(missing).toEqual([])
      expect(warn).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
