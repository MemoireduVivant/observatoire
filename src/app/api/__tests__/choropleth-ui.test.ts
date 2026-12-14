// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/choropleth-ui (GET public)
 *
 * Couvre :
 *  - Lecture publique (sans auth) du singleton web.admin_config['choropleth_ui']
 *  - Headers de cache CACHE_AGGREGATES
 *  - Fallback DEFAULT_ADMIN_CONFIG si la DB est indisponible
 *  - Exposition du défaut RÉSOLU `choropleth_default` (story backlog-choropleth-d) :
 *    null quand aucune ligne (vierge), objet résolu quand configuré.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// Story BAS-1 — la route lit désormais la configuration par la PORTE UNIQUE
// (`getAdminConfigForRequest`), qui appelle `headers()`. Sous Vitest il n'existe aucun
// contexte de requête : Next lève, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError`
// doit remonter, cf. `adminConfigEffective.ts`). On rebranche donc la porte sur la lecture que
// cette route faisait déjà — le chemin exercé ici est identique à celui d'avant.
vi.mock('@/lib/adminConfigEffective', async () => ({
  requetePorteUnPreview: async () => false,
  getAdminConfigForRequest: async () =>
    (await import('@/lib/adminConfig')).getAdminConfigCached(),
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
// unstable_cache n'est pas trivial à tester ; on stub en passthrough
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import pool from '@/lib/db'
import { GET } from '../choropleth-ui/route'

const mockQuery = vi.mocked(pool.query)

/**
 * Composition RÉSOLUE d'une instance vierge (story backlog-couches-composition-admin).
 * ⚠️ Écrite EN DUR et non dérivée de `resolveLayersConfig` : ces assertions doivent rougir
 * si le STATU QUO change, pas suivre le résolveur en silence. Un `resolveLayersConfig({})`
 * ici serait une tautologie — il rendrait le test vert quel que soit le nouveau défaut.
 *
 * ⚠️ **Et elle le RESTE** (story `backlog-carte-terrain-3d`) : ajouter le 6ᵉ bloc a fait rougir
 * cinq assertions de ce fichier, et la tentation de « réparer » en dérivant du résolveur était
 * exactement le piège que la note ci-dessus décrit d'avance. Le rouge était le mécanisme qui
 * fonctionne : il oblige à REGARDER ce que le statu quo public devient. Mise à jour à la main,
 * volontairement, à chaque bloc — c'est le prix, et il est bon marché.
 */
const STATU_QUO_LAYERS = {
  enabled: true,
  blocks: ['basemaps', 'terrain3d', 'buildings3d', 'choropleth', 'opacity', 'choropleth_filters'],
  defaults: { buildings3d: false, terrain3d: false },
  // Story backlog-fonds-libres-8 : rien de stocké ⇒ `null`, PAS une source. Le défaut d'usine
  // dépend de la clé MapTiler d'environnement, et seul le client le résout (`sourceReliefResolue`).
  relief: null,
}

/**
 * Style RÉSOLU d'une instance vierge (story `backlog-admin-05-bas-choropleth-style-cle`) : les
 * rampes par défaut du produit. ⚠️ Écrit EN DUR, même doctrine que `STATU_QUO_LAYERS` : ces
 * assertions doivent rougir si le statu quo public change, pas suivre le résolveur.
 */
const STYLE_PAR_DEFAUT = {
  obs: {
    color_start: '#edf8e9', color_end: '#006d2c',
    ramp: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
    fill_opacity: 1, outline_color_light: null, outline_color_dark: null,
  },
  species: {
    color_start: '#eff3ff', color_end: '#084594',
    ramp: ['#eff3ff', '#bdd7e7', '#6baed6', '#2171b5', '#084594'],
    fill_opacity: 1, outline_color_light: null, outline_color_dark: null,
  },
}

beforeEach(() => {
  mockQuery.mockReset()
  // « DB indisponible » fait aussi échouer la lecture de la table legacy, qui le journalise.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('GET /api/choropleth-ui', () => {
  it('résout allowed_ranks depuis le nouveau format allowed_ranks en DB', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_ui', value: { allowed_ranks: ['groupe', 'ordre'] }, updated_at: new Date() },
      ],
    } as any)

    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ allowed_ranks: ['groupe', 'ordre'], choropleth_default: null, ramps_allowed: null, layers: STATU_QUO_LAYERS, choropleth_style: STYLE_PAR_DEFAUT, outline_width_factor: 1 })
  })

  it('shim legacy : max_filter_level=group2 → allowed_ranks=[groupe] (D1, jamais DROP)', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_ui', value: { max_filter_level: 'group2' }, updated_at: new Date() },
      ],
    } as any)

    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null, layers: STATU_QUO_LAYERS, choropleth_style: STYLE_PAR_DEFAUT, outline_width_factor: 1 })
  })

  it('défaut permissif (toutes dimensions) si la clé est absente en DB', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as any)

    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({
      allowed_ranks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
      choropleth_default: null,
      // Story backlog-rampes-librairie-et-selecteur : `null` = AUCUNE curation ⇒ le visiteur
      // voit la sélection par défaut. `[]` voudrait dire « aucun sélecteur » — jamais confondre.
      ramps_allowed: null,
      // Story backlog-couches-composition-admin : composition RÉSOLUE. Aucune ligne en
      // base ⇒ statu quo strict (encart actif, 5 blocs dans l'ordre du registre, 3D
      // éteinte) — une instance vierge rend EXACTEMENT le panneau d'avant la story.
      layers: STATU_QUO_LAYERS,
      // Story backlog-admin-05 : ni clé ni ligne de table ⇒ les rampes par défaut.
      choropleth_style: STYLE_PAR_DEFAUT,
      // Story backlog-admin-26 : l'épaisseur des contours, toujours servie, 1 par défaut.
      outline_width_factor: 1,
    })
  })

  it('défaut permissif si la DB est indisponible', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))

    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({
      allowed_ranks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
      choropleth_default: null,
      // Story backlog-rampes-librairie-et-selecteur : `null` = AUCUNE curation ⇒ le visiteur
      // voit la sélection par défaut. `[]` voudrait dire « aucun sélecteur » — jamais confondre.
      ramps_allowed: null,
      // Story backlog-couches-composition-admin : composition RÉSOLUE. Aucune ligne en
      // base ⇒ statu quo strict (encart actif, 5 blocs dans l'ordre du registre, 3D
      // éteinte) — une instance vierge rend EXACTEMENT le panneau d'avant la story.
      layers: STATU_QUO_LAYERS,
      // Story backlog-admin-05 : ni clé ni ligne de table ⇒ les rampes par défaut.
      choropleth_style: STYLE_PAR_DEFAUT,
      // Story backlog-admin-26 : l'épaisseur des contours, toujours servie, 1 par défaut.
      outline_width_factor: 1,
      // …mais la table n'a pas pu être LUE : ces défauts ne sont pas le style du tenant, et
      // `/admin/carte` refuse de les graver dans la clé.
      choropleth_style_illisible: true,
    })
    expect(res.headers.get('Cache-Control')).toContain('no-store')
  })

  // ───────────────────────────────────────────────────────────────────────────
  //  AC4 — story `backlog-exposition-partage-public`.
  //
  //  Le cas ci-dessus jette une `Error` générique ; celui-ci jette la forme RÉELLE d'une
  //  instance `mdv` non seedée : `42P01` (PG_UNDEFINED), le code que tout le dépôt traite
  //  nommément (INV-005). Ce n'est pas une redondance : la garde amont est un `catch {}`
  //  aveugle aujourd'hui, mais le jour où quelqu'un le rend sélectif (`if (e.code === …)`)
  //  — geste raisonnable et courant — seul un test qui porte le VRAI code saura dire
  //  laquelle des deux branches il vient de créer.
  //
  //  ⚠️ Ce test ne réclame PAS de `try/catch` dans la route : `getAdminConfig` porte déjà
  //  le sien (`src/lib/adminConfig.ts` ~l.712). Il CONTRACTUALISE une propriété héritée,
  //  pour qu'elle cesse de dépendre d'un détail d'implémentation d'un autre fichier.
  // ───────────────────────────────────────────────────────────────────────────
  it('AC4 — 42P01 (admin_config absente, instance mdv non seedée) ⇒ 200 statu quo, jamais 500', async () => {
    const err = new Error('relation "mdv.admin_config" does not exist') as Error & { code: string }
    err.code = '42P01'
    mockQuery.mockRejectedValueOnce(err)

    const res = await GET()
    // Le visiteur d'un tenant non seedé voit la carte d'accueil, pas un écran cassé.
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.layers).toEqual(STATU_QUO_LAYERS)
    expect(data.choropleth_default).toBeNull()
  })

  // ─── Exposition du défaut choroplèthe (story backlog-choropleth-d) ───

  it('choropleth_default null quand aucune ligne (vierge → bootstrap no-op, AC7)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as any)
    const data = await (await GET()).json()
    expect(data.choropleth_default).toBeNull()
  })

  it('choropleth_default RÉSOLU (metric + ChoroplethFiltre validé) quand configuré', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: { rang: 'groupe', valeur: 'Oiseaux', label: 'Oiseaux' } }, updated_at: new Date() },
      ],
    } as any)
    const data = await (await GET()).json()
    expect(data.choropleth_default).toEqual({
      metric: 'species',
      filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' },
    })
  })

  it('choropleth_default : filtre illisible en base ⇒ résout metric seule sans throw (D6)', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: { rang: 'genre', valeur: 'Vulpes' } }, updated_at: new Date() },
      ],
    } as any)
    const data = await (await GET()).json()
    expect(data.choropleth_default).toEqual({ metric: 'species', filtre: null })
  })

  // ─── Curation des palettes visiteur (AC6) ──────────────────────────────────
  // ⚠️ Les autres cas de ce fichier renvoient tous `ramps_allowed: null` : le chemin
  // « une ligne `layers_config` EXISTE en base ⇒ la liste arrive au visiteur » n'avait
  // aucune preuve de bout en bout (revue de code). Le câblage `PUBLIC_CONFIG_KEYS` était
  // testé par regex sur le source — ce qui prouve que la ligne est écrite, pas qu'elle
  // traverse. Or son oubli est un échec MUET : le POST admin réussit, et le visiteur garde
  // les 7 rampes par défaut pour toujours.

  it('AC6 — une curation en base traverse jusqu\'à la réponse publique', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'layers_config', value: { ramps: { allowed: ['viridis', 'greens'] } }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.ramps_allowed).toEqual(['viridis', 'greens'])
  })

  it('AC7 — une curation VIDE traverse telle quelle (`[]` ≠ `null`, jamais réparée)', async () => {
    // C'est le cas où la confusion coûte le plus cher : `[]` = « je ne veux pas de sélecteur
    // chez moi », `null` = « je n'ai rien réglé ». Les coercer l'un en l'autre à n'importe
    // quel étage de la chaîne réimpose un sélecteur à un tenant qui l'a explicitement coupé.
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'layers_config', value: { ramps: { allowed: [] } }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.ramps_allowed).toEqual([])
  })

  // ─── Composition du panneau « Couches » (story backlog-couches-composition-admin) ───
  // ⚠️ Même leçon que la curation de rampes ci-dessus : le câblage `PUBLIC_CONFIG_KEYS` est
  // testé par regex sur le source, ce qui prouve que la ligne est ÉCRITE, pas qu'elle
  // TRAVERSE. Et son oubli est un échec MUET : le POST admin réussit, l'écran affiche
  // « Modifications enregistrées », et le visiteur garde le panneau par défaut pour toujours.

  it('une composition en base traverse jusqu\'à la réponse publique, RÉSOLUE', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'layers_config', value: { enabled: false, blocks: ['choropleth'], defaults: { buildings3d: true } }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.layers).toEqual({
      enabled: false,
      blocks: ['choropleth'],
      // ⚠️ Les DEUX défauts sont matérialisés par le résolveur, même absents en base : c'est
      // la différence de contrat avec `sanitizeStoredLayers`, qui préserve l'absence.
      defaults: { buildings3d: true, terrain3d: false },
      relief: null,
    })
  })

  it('la source d\'altitude choisie traverse jusqu\'à la réponse publique (backlog-fonds-libres-8)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ key: 'layers_config', value: { relief: 'mapterhorn' }, updated_at: new Date() }],
    } as any)

    const data = await (await GET()).json()
    expect(data.layers.relief).toBe('mapterhorn')
  })

  it('AC6 — `blocks: []` traverse tel quel, JAMAIS réparé vers le registre complet', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ key: 'layers_config', value: { blocks: [] }, updated_at: new Date() }],
    } as any)

    const data = await (await GET()).json()
    expect(data.layers.blocks).toEqual([])
  })

  it('AC8 (VERROU) — bloc `choropleth` retiré ⇒ `choropleth_default` GATÉ à null', async () => {
    // Sans ce gate : la carte s'auto-active sur le défaut tenant et le visiteur voit un
    // choroplèthe qu'il ne peut NI changer NI éteindre — le panneau qui portait
    // « Désactiver la carte choroplèthe » a disparu. Cul-de-sac d'interface (ADR-04).
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: null }, updated_at: new Date() },
        { key: 'layers_config', value: { blocks: ['basemaps', 'buildings3d'] }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.choropleth_default).toBeNull()
  })

  it('AC8 (contre-épreuve) — bloc `choropleth` présent ⇒ le défaut passe', async () => {
    // Sans cette contre-épreuve, le test ci-dessus resterait vert si le gate rendait
    // TOUJOURS `null` : on prouverait « le défaut n'arrive jamais », pas la normalisation.
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: null }, updated_at: new Date() },
        { key: 'layers_config', value: { blocks: ['choropleth'] }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.choropleth_default).toEqual({ metric: 'species', filtre: null })
  })

  it('AC8 (VERROU 2) — `enabled: false` gate AUSSI, alors que `blocks` contient le bloc', async () => {
    // ⚠️ Le piège : masquer l'encart ne vide PAS `blocks` — l'admin n'a pas eu à le faire,
    // donc le tableau reste à son défaut (5 blocs) et `blocks.includes('choropleth')` est
    // VRAI. Le gate d'origine, écrit sur ce seul tableau, servait donc le défaut tenant à un
    // tenant qui a masqué le panneau ENTIER : carte peinte, zéro affordance pour l'éteindre.
    // Même cul-de-sac qu'ADR-04, atteint par l'autre porte.
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: null }, updated_at: new Date() },
        { key: 'layers_config', value: { enabled: false }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.layers.blocks).toContain('choropleth')   // précondition du piège
    expect(data.choropleth_default).toBeNull()
  })

  it('AC8 (VERROU 3) — enfants ORPHELINS seuls ⇒ pas d\'encart, donc défaut gaté', async () => {
    // `blocks: ['opacity']` est un tableau NON VIDE qui ne rend rien (les enfants vivent
    // dans `ChoroplethControls`, monté par le parent). Sans le filtre d'orphelinat, la card
    // était rendue vide ET le gate laissait passer le défaut.
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: null }, updated_at: new Date() },
        { key: 'layers_config', value: { blocks: ['opacity', 'choropleth_filters'] }, updated_at: new Date() },
      ],
    } as any)

    const data = await (await GET()).json()
    expect(data.choropleth_default).toBeNull()
  })

  it('AC14 (négatif) — l\'état incohérent n\'est JAMAIS réparé en base : aucune écriture', async () => {
    // La valeur stockée est une INTENTION, la valeur résolue un EFFET. Un gate à
    // l'écriture ne protégerait ni de l'ordre des changements, ni des écritures hors UI.
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'choropleth_default', value: { metric: 'species', filtre: null }, updated_at: new Date() },
        { key: 'layers_config', value: { blocks: [] }, updated_at: new Date() },
      ],
    } as any)

    await GET()
    // Que des SELECT : la route ne « corrige » rien. Deux lectures depuis la story
    // `backlog-admin-05` : `admin_config`, puis la table legacy du style, lue en shim parce que
    // la clé `choropleth_style` est absente de cette base.
    expect(mockQuery).toHaveBeenCalledTimes(2)
    for (const [sql] of mockQuery.mock.calls) expect(String(sql)).toMatch(/^\s*SELECT/i)
  })

  it('inclut les headers Cache-Control (CACHE_AGGREGATES)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as any)

    const res = await GET()
    const cacheControl = res.headers.get('Cache-Control')
    // backlog-perf-home-precompute-aggregates 2026-05-07 :
    // CACHE_AGGREGATES élargi `private, max-age=300` → `public, max-age=3600,
    // s-maxage=86400, stale-while-revalidate=604800`.
    // Légitime depuis que les agrégats sont précalculés via VMs nocturnes
    // (data publique, sans PII). Cf. src/lib/cacheHeaders.ts.
    // ⚠️ backlog-fiches-cache-24h-dedup-catalogue 2026-08-27 a porté `CACHE_AGGREGATES` à
    // `max-age=86400` — CETTE ROUTE N'A PAS SUIVI, et l'assertion ci-dessous est ce qui
    // l'empêche de suivre par distraction. Elle ne sert aucun agrégat de VM : quatre valeurs
    // d'`admin_config` résolues, qui changent au clic dans /admin/carte. À 24 h de cache
    // navigateur, le réglage est invisible une journée entière chez l'admin qui vient de le
    // poser — POST 200, toast vert, panneau inchangé. Cf. `CACHE_AGGREGATES_ADMIN`.
    expect(cacheControl).toContain('public')
    expect(cacheControl).toContain('max-age=3600')
    // Garde anti-alignement : `max-age=86400` ici serait le retour exact du bug ci-dessus.
    expect(cacheControl).not.toContain('max-age=86400')
    expect(cacheControl).toContain('s-maxage=86400')
    expect(cacheControl).toContain('stale-while-revalidate=604800')
  })
})
