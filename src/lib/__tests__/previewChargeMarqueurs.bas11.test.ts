// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **T5/T8 : un marqueur est un
 * AVEU, il ne pèse rien et il ne compte pour rien.**
 *
 * ## Les trois AC négatifs de la story, au niveau du producteur
 *
 * | AC | Propriété | Ce que coûterait son absence |
 * |---|---|---|
 * | AC3 | le décompte « Ce lien emporte N réglages » **n'augmente pas** d'un marqueur | ⛔ le pire : le bandeau annoncerait « 3 réglages » pour un lien qui en porte 2, c'est-à-dire la **vérité partielle** que la story répare, aggravée d'un chiffre faux |
 * | AC4 | le marqueur n'entre pas dans la charge **encodée** | une clé hors `AdminConfig` fait rejeter le lien **EN BLOC** (`previewAdminConfigSchema` est `.strict()`) : l'aveu tuerait le lien qu'il accompagne |
 * | AC5 | une charge **uniquement** de marqueurs ne produit **aucun** lien, et le bandeau dit la bonne cause | « modifiez un réglage » affirmerait au visiteur qu'il n'a rien fait alors qu'il vient de régler une rampe |
 *
 * ⚠️ **Le scénario d'origine était le geste RÉEL de `/admin/carte`** : deux clés `admin_config`
 * capturées (`choropleth_ui`, `layers_config`) et une table refusée (`choropleth_config`), sous
 * un seul bouton : le décompte « 2 » du retour terrain.
 *
 * ✅ **La story `backlog-admin-05` l'a RÉSOLU** : le style est devenu la clé `choropleth_style`, et
 * le même bouton emporte désormais TROIS réglages, sans aveu (premier `describe`). Les propriétés
 * du marqueur restent prouvées sur le seul qui subsiste, `stat_info_overrides` (geste de
 * `/admin/statistiques` : `stats_config` capturée, les textes d'information refusés).
 */
import { describe, it, expect } from 'vitest'
import { construireChargePreview, LIBELLE_SECTION, estSectionPortable } from '@/lib/previewCharge'
import { MARQUEURS_NON_PORTABLES } from '@/lib/sandboxNonPortable'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

const entrees = (o: Record<string, unknown>) => new Map(Object.entries(o))

/**
 * Le geste « Style de la carte » depuis la story `backlog-admin-05` : trois écritures, TROIS
 * clés `admin_config`, toutes capturables. Le style part compact (identifiant de rampe).
 */
const GESTE_STYLE_DE_LA_CARTE = {
  choropleth_style: {
    obs: { ramp_id: 'viridis', fill_opacity: 0.8, outline_color_light: null, outline_color_dark: null },
    species: { ramp: ['#111111', '#222222', '#333333'], fill_opacity: 1, outline_color_light: null, outline_color_dark: null },
  },
  choropleth_ui: DEFAULT_ADMIN_CONFIG.choropleth_ui,
  layers_config: DEFAULT_ADMIN_CONFIG.layers_config,
}

/** Le geste de `/admin/statistiques` : une clé capturée, une table refusée (le marqueur). */
const GESTE_STATISTIQUES = {
  stat_info_overrides: null,
  stats_config: DEFAULT_ADMIN_CONFIG.stats_config,
}

describe('backlog-admin-05 / AC7 : « Style de la carte » : 3 réglages emportés, AUCUN aveu', () => {
  it('le style voyage : il est compté, et rien n’est nommé « ne voyage pas »', async () => {
    const charge = await construireChargePreview(entrees(GESTE_STYLE_DE_LA_CARTE), ORIGINE)
    expect(charge.retenues.sort()).toEqual(['choropleth_style', 'choropleth_ui', 'layers_config'])
    expect(charge.retirees).toEqual([])
    const decode = parsePreviewParam(charge.param) as Record<string, unknown>
    expect(decode.choropleth_style).toEqual(GESTE_STYLE_DE_LA_CARTE.choropleth_style)
  })
})

describe('BAS-11 / AC1 — le bandeau nomme le réglage jeté, EN PLUS de ce qu’il emporte', () => {
  it('AC2 : « les textes d’information des statistiques » sont nommés, à côté du réglage emporté', async () => {
    const charge = await construireChargePreview(entrees(GESTE_STATISTIQUES), ORIGINE)
    expect(charge.retenues).toEqual(['stats_config'])
    // ⛔ La cause est « hors périmètre », et c'est EXACTEMENT elle : ce réglage vit dans une
    // table distincte d'`admin_config`. Pas de quatrième catégorie de message (D4).
    expect(charge.retirees).toEqual([
      {
        cle: 'stat_info_overrides',
        libelle: LIBELLE_SECTION.stat_info_overrides,
        raison: 'hors-perimetre',
      },
    ])
    // …et le lien existe : l'aveu n'a rien cassé.
    expect(charge.param).not.toBeNull()
    expect(charge.url).toContain(ORIGINE)
  })
})

describe('BAS-11 / AC3 — ⛔ AC NÉGATIF : le décompte n’augmente PAS d’un marqueur', () => {
  it('sur le geste d’AC2 il vaut exactement 1', async () => {
    const charge = await construireChargePreview(entrees(GESTE_STATISTIQUES), ORIGINE)
    expect(
      charge.retenues.length,
      '⛔ Le marqueur a été compté dans `retenues` : le bandeau annoncerait « Ce lien emporte 2 ' +
        'réglages » pour un lien qui en porte 1. C’est la vérité partielle du retour terrain, ' +
        'aggravée d’un chiffre faux.'
    ).toBe(1)
  })

  it('le décompte est IDENTIQUE avec et sans le marqueur — il ne coûte rien', async () => {
    const { stat_info_overrides: _, ...sansMarqueur } = GESTE_STATISTIQUES
    const avec = await construireChargePreview(entrees(GESTE_STATISTIQUES), ORIGINE)
    const sans = await construireChargePreview(entrees(sansMarqueur), ORIGINE)
    expect(avec.retenues.sort()).toEqual(sans.retenues.sort())
    // ⛔ Et il ne pèse RIEN : la jauge « N / 6 000 caractères » est au caractère près la même.
    expect(avec.longueur).toBe(sans.longueur)
    expect(avec.param).toBe(sans.param)
  })
})

describe('BAS-11 / AC4 — ⛔ AC NÉGATIF : un marqueur n’entre pas dans la charge encodée', () => {
  it('le lien décodé ne contient pas `stat_info_overrides`', async () => {
    const charge = await construireChargePreview(
      entrees({ ...GESTE_STYLE_DE_LA_CARTE, ...GESTE_STATISTIQUES }),
      ORIGINE
    )
    const decode = parsePreviewParam(charge.param) as Record<string, unknown>
    expect(decode).not.toBeNull()
    for (const marqueur of MARQUEURS_NON_PORTABLES) {
      expect(
        Object.keys(decode),
        `⛔ « ${marqueur} » est dans la charge : le schéma du preview est \`.strict()\`, donc ` +
          'une clé hors `AdminConfig` ne perd pas sa clé — elle REJETTE LE LIEN ENTIER, sans ' +
          'une ligne de log. L’aveu tuerait le lien qu’il accompagne.'
      ).not.toContain(marqueur)
    }
    expect(Object.keys(decode).sort()).toEqual(['choropleth_style', 'choropleth_ui', 'layers_config', 'stats_config'])
  })

  it('⚠️ et la raison de fond : aucun marqueur n’est une section portable', () => {
    // C'est ce qui fait tomber le marqueur dans la branche « hors périmètre » PAR CONSTRUCTION,
    // sans branche dédiée (D5).
    for (const marqueur of MARQUEURS_NON_PORTABLES) {
      expect(estSectionPortable(marqueur)).toBe(false)
    }
  })
})

describe('BAS-11 / AC5 — une charge de marqueurs SEULS : aucun lien, et la bonne cause', () => {
  it('aucun lien, le réglage nommé, et le décompte à zéro', async () => {
    const charge = await construireChargePreview(entrees({ stat_info_overrides: null }), ORIGINE)
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    expect(charge.retenues).toEqual([])
    expect(charge.retirees.map((r) => r.cle).sort()).toEqual([...MARQUEURS_NON_PORTABLES].sort())
    // ⛔ Pas « trop lourd » : ce n'est pas un refus de budget, c'est un périmètre.
    expect(charge.tropLourde).toBeNull()
    expect(charge.retirees.every((r) => r.raison === 'hors-perimetre')).toBe(true)
  })

  it('⛔ la TROISIÈME branche de `raisonInactif` est celle qui s’applique, pas « modifiez un réglage »', async () => {
    // Le prédicat du bandeau, reproduit : `retirees.length > 0` ⇒ « ce que vous avez réglé ne
    // peut pas voyager dans un lien ». Écrite en BAS-4 pour ce cas exact, elle n'avait jusqu'ici
    // aucun moyen d'être atteinte par un geste. La phrase rendue est vérifiée à l'écran par
    // `SandboxBanner.causesRetrait.bas10.test.tsx` (AC14).
    const charge = await construireChargePreview(entrees({ stat_info_overrides: null }), ORIGINE)
    expect(charge.retirees.length).toBeGreaterThan(0)
    expect(charge.retenues.length).toBe(0)
    expect(charge.tropLourde).toBeNull()
  })
})
