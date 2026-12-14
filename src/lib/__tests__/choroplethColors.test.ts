// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/choroplethColors.ts (Story 7-15)
 *
 * Vérifie la cohérence du module central couleurs choroplèthe :
 * - Endpoints (`color_start`/`color_end`) de `DEFAULT_CHOROPLETH_CONFIG`
 *   dérivent correctement des extrémités de `CHOROPLETH_RAMPS`
 * - Contrat 5 couleurs par rampe (attendu par `quantileBreaks(values, 5)`)
 * - Format hex valide pour toutes les couleurs
 */
import { describe, it, expect } from 'vitest'
import {
  CHOROPLETH_RAMPS,
  DEFAULT_CHOROPLETH_CONFIG,
  resampleRamp,
  deriveEndpoints,
  styleFromRow,
  choroplethClasses,
} from '../choroplethColors'

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i

describe('CHOROPLETH_RAMPS', () => {
  it('expose au minimum les métriques obs et species', () => {
    // arrayContaining : tolère l'ajout futur de métriques sans casser le test.
    expect(Object.keys(CHOROPLETH_RAMPS)).toEqual(expect.arrayContaining(['obs', 'species']))
  })

  it('chaque rampe a exactement 5 couleurs (contrat quantileBreaks)', () => {
    expect(CHOROPLETH_RAMPS.obs).toHaveLength(5)
    expect(CHOROPLETH_RAMPS.species).toHaveLength(5)
  })

  it('toutes les couleurs sont au format hexadécimal #rrggbb', () => {
    for (const ramp of Object.values(CHOROPLETH_RAMPS)) {
      for (const color of ramp) {
        expect(color).toMatch(HEX_COLOR_RE)
      }
    }
  })

  it('rampe obs : valeurs ColorBrewer Greens attendues', () => {
    // Assertions littérales : un changement accidentel des valeurs hex est
    // détecté (contrairement à une comparaison contre la rampe elle-même, qui
    // serait tautologique).
    expect(CHOROPLETH_RAMPS.obs).toEqual(['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'])
  })

  it('rampe species : valeurs ColorBrewer Blues attendues', () => {
    expect(CHOROPLETH_RAMPS.species).toEqual(['#eff3ff', '#bdd7e7', '#6baed6', '#2171b5', '#084594'])
  })
})

describe('DEFAULT_CHOROPLETH_CONFIG', () => {
  it('contient une entrée pour obs et une pour species', () => {
    const metrics = DEFAULT_CHOROPLETH_CONFIG.map(c => c.metric)
    expect(metrics).toEqual(expect.arrayContaining(['obs', 'species']))
  })

  it('obs : color_start = #edf8e9 et color_end = #006d2c (endpoints ColorBrewer Greens)', () => {
    // Assertions littérales : détecte un changement asymétrique des endpoints
    // (si quelqu'un modifie `color_start` sans modifier la rampe source).
    const obs = DEFAULT_CHOROPLETH_CONFIG.find(c => c.metric === 'obs')!
    expect(obs.color_start).toBe('#edf8e9')
    expect(obs.color_end).toBe('#006d2c')
  })

  it('species : color_start = #eff3ff et color_end = #084594 (endpoints ColorBrewer Blues)', () => {
    const sp = DEFAULT_CHOROPLETH_CONFIG.find(c => c.metric === 'species')!
    expect(sp.color_start).toBe('#eff3ff')
    expect(sp.color_end).toBe('#084594')
  })

  it('endpoints cohérents avec les extrémités des rampes (double contrat)', () => {
    // Garantit que la convention "endpoints dérivés des rampes" reste valide
    // même si on ajoute une métrique : les 2 assertions littérales ci-dessus
    // bloquent les régressions de valeurs, celle-ci bloque la désynchronisation
    // rampe ↔ config.
    for (const cfg of DEFAULT_CHOROPLETH_CONFIG) {
      const ramp = CHOROPLETH_RAMPS[cfg.metric]
      expect(cfg.color_start).toBe(ramp[0])
      expect(cfg.color_end).toBe(ramp[ramp.length - 1])
    }
  })

  // `max_filter_level` a quitté la config de rampe (story backlog-choropleth-b) : la policy
  // de filtre vit dans admin_config['choropleth_ui'].allowed_ranks (resolveAllowedRanks).
  it('ne porte plus de champ max_filter_level (déplacé vers allowed_ranks)', () => {
    for (const cfg of DEFAULT_CHOROPLETH_CONFIG) {
      expect(cfg).not.toHaveProperty('max_filter_level')
    }
  })

  // ─── Story backlog-choropleth-e — champs de style enrichis (E2/E4/E5) ───────
  it('porte la rampe complète (5 stops), fill_opacity=1 et contours null (défaut = statu quo)', () => {
    for (const cfg of DEFAULT_CHOROPLETH_CONFIG) {
      // E2 : `ramp` est la source de vérité (5 stops = la rampe ColorBrewer entière).
      expect(cfg.ramp).toEqual(CHOROPLETH_RAMPS[cfg.metric])
      // E4 : opacité par défaut = 1 (rendu par défaut inchangé, AC7).
      expect(cfg.fill_opacity).toBe(1)
      // E5 : contours null = repli sur le contour global theme.polygon_color_{ton} (AC7).
      expect(cfg.outline_color_light).toBeNull()
      expect(cfg.outline_color_dark).toBeNull()
      // E2 : color_start/end restent dérivés legacy des extrémités de `ramp`.
      expect(cfg.color_start).toBe(cfg.ramp[0])
      expect(cfg.color_end).toBe(cfg.ramp[cfg.ramp.length - 1])
    }
  })
})

// ─── resampleRamp (Story backlog-choropleth-e, E2/AC2) ────────────────────────
describe('resampleRamp', () => {
  const RAMP5 = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff']

  it('N=1 (classe unique) → la couleur la plus FONCÉE (contraste max vs gris absence)', () => {
    // Divergence VOULUE vs generateColorRamp (qui rendrait ramp[0]).
    //
    // ⚠️ La plus foncée est CALCULÉE, plus prise pour `ramp[last]` (revue de code). Ce test
    // ASSERTAIT `#ffffff` — du BLANC — sous un intitulé qui promet « la plus FONCÉE » : il
    // documentait le raccourci au lieu de la propriété. Le raccourci tenait tant que le
    // produit ne connaissait que des ColorBrewer clair→foncé ; la librairie de rampes
    // visiteur a mis au catalogue des rampes qui FINISSENT CLAIR (viridis #fde725 — et elle
    // est dans les 7 défauts —, magma, inferno, cubehelix #ffffff sur le gris d'absence
    // #e8e8e8). Le cas n'est pas théorique : `choroplethClasses` tombe sur N=1 dès qu'un
    // filtre taxonomique étroit ramène toutes les communes à une observation.
    expect(resampleRamp(RAMP5, 1)).toEqual(['#000000'])
  })

  it('N=1 sur une rampe qui FINIT CLAIR (viridis) → le stop foncé, pas le dernier', () => {
    // Le cas que le raccourci `ramp[last]` peignait en jaune quasi-blanc sur le gris d'absence.
    const viridis = ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725']
    expect(resampleRamp(viridis, 1)).toEqual(['#440154'])
  })

  it('N=1 sur les rampes tenant du produit → INCHANGÉ (le dernier stop EST le plus foncé)', () => {
    // Le pendant du test ci-dessus : la correction ne devait rien changer au rendu existant.
    for (const ramp of Object.values(CHOROPLETH_RAMPS)) {
      expect(resampleRamp([...ramp], 1)).toEqual([ramp[ramp.length - 1]])
    }
  })

  it('N=2 (dégénéré) → les 2 extrémités de la rampe', () => {
    expect(resampleRamp(RAMP5, 2)).toEqual(['#000000', '#ffffff'])
  })

  it('N=5 depuis une rampe 5 stops → identité (chaque stop exactement)', () => {
    expect(resampleRamp(RAMP5, 5)).toEqual(RAMP5)
  })

  it('N=7 depuis une rampe 5 stops → 7 couleurs, extrémités préservées, tout hex', () => {
    const out = resampleRamp(RAMP5, 7)
    expect(out).toHaveLength(7)
    expect(out[0]).toBe('#000000')
    expect(out[6]).toBe('#ffffff')
    for (const c of out) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('rampe vide ou N≤0 → tableau vide (jamais de crash)', () => {
    expect(resampleRamp([], 5)).toEqual([])
    expect(resampleRamp(RAMP5, 0)).toEqual([])
  })
})

// ─── deriveEndpoints (Story backlog-choropleth-e, E2) ─────────────────────────
describe('deriveEndpoints', () => {
  it('color_start = ramp[0], color_end = ramp[last]', () => {
    expect(deriveEndpoints(['#aaaaaa', '#bbbbbb', '#cccccc'])).toEqual({
      color_start: '#aaaaaa',
      color_end: '#cccccc',
    })
  })

  it('rampe à 2 stops → extrémités = les 2 stops', () => {
    expect(deriveEndpoints(['#111111', '#222222'])).toEqual({
      color_start: '#111111',
      color_end: '#222222',
    })
  })
})

// ─── styleFromRow (Story backlog-choropleth-e, AC2/AC7 — lecture tolérante) ────
describe('styleFromRow', () => {
  it('ligne LEGACY (sans ramp/fill_opacity/contours) → 2-stops, opacité 1, contours null (jamais du null sur ramp)', () => {
    const style = styleFromRow({ color_start: '#edf8e9', color_end: '#006d2c' })
    expect(style.ramp).toEqual(['#edf8e9', '#006d2c'])
    expect(style.color_start).toBe('#edf8e9')
    expect(style.color_end).toBe('#006d2c')
    expect(style.fill_opacity).toBe(1)
    expect(style.outline_color_light).toBeNull()
    expect(style.outline_color_dark).toBeNull()
  })

  it('ligne enrichie complète → passthrough, endpoints re-dérivés de la rampe', () => {
    const style = styleFromRow({
      color_start: '#zzignored' as string, // volontairement incohérent : doit être ÉCRASÉ par la rampe
      color_end: '#zzignored' as string,
      ramp: ['#111111', '#333333', '#555555'],
      fill_opacity: 0.6,
      outline_color_light: '#123456',
      outline_color_dark: '#abcdef',
    })
    expect(style.ramp).toEqual(['#111111', '#333333', '#555555'])
    expect(style.color_start).toBe('#111111')
    expect(style.color_end).toBe('#555555')
    expect(style.fill_opacity).toBe(0.6)
    expect(style.outline_color_light).toBe('#123456')
    expect(style.outline_color_dark).toBe('#abcdef')
  })

  it('ramp dégénérée (< 2 stops) → repli 2-stops sur color_start/end', () => {
    const style = styleFromRow({ color_start: '#aaaaaa', color_end: '#bbbbbb', ramp: ['#ffffff'] })
    expect(style.ramp).toEqual(['#aaaaaa', '#bbbbbb'])
  })
})

/**
 * `choroplethClasses` — calcul de RÉFÉRENCE des classes peintes (revue de code de la
 * story backlog-couches-panneau-cosmetique).
 *
 * ⚠️ L'assertion qui COMPTE est celle du jeu « beaucoup de communes à 1 » : c'est le cas
 * où le nombre de classes DÉCROCHE de `ramp.length`, donc celui où une légende qui
 * peindrait la rampe brute montrerait des couleurs absentes de la carte. Le cas nominal
 * (5 classes) serait resté vert sur le code fautif.
 */
describe('choroplethClasses — les classes suivent les DONNÉES, pas la longueur de la rampe', () => {
  const RAMP = [...CHOROPLETH_RAMPS.obs]

  it('données étalées ⇒ 5 classes (cas nominal : la rampe est servie telle quelle)', () => {
    const valeurs = [2, 5, 9, 14, 22, 37, 60, 95, 150, 240]
    const { breaks, colors } = choroplethClasses(valeurs, RAMP, 2)
    expect(breaks).toHaveLength(4)
    expect(colors).toHaveLength(5)
    expect(colors).toEqual(RAMP)
  })

  it('la plupart des zones à 1 ⇒ la carte peint 2 classes, PAS les 5 stops', () => {
    // Cas courant sur « espèces » et sous filtre taxonomique : les quantiles valent 1,
    // le `step` de la carte les absorbe déjà, et il ne reste qu'une bande + le seuil 1.
    const valeurs = [1, 1, 1, 1, 1, 1, 1, 1, 50, 100]
    const { breaks, colors } = choroplethClasses(valeurs, RAMP, 2)
    expect(breaks).toEqual([]) // tous ≤ 1 ⇒ filtrés
    expect(colors).toHaveLength(2)
    // …et le stop du MILIEU de la rampe n'est peint nulle part : une légende qui
    // l'afficherait mentirait sur la carte. C'est exactement le bug d'origine, en discret.
    expect(colors).not.toContain(RAMP[2])
  })

  it('les zéros ne comptent pas (ils sont peints en gris d\'absence, hors rampe)', () => {
    const avecZeros = choroplethClasses([0, 0, 2, 5, 9, 14, 22, 37, 60, 95, 150, 240], RAMP, 2)
    const sansZeros = choroplethClasses([2, 5, 9, 14, 22, 37, 60, 95, 150, 240], RAMP, 2)
    expect(avecZeros).toEqual(sansZeros)
  })

  it('`minClasses` ne diverge QUE sur le cas classe-unique (carte 1 ↔ légendes 2)', () => {
    const uneSeuleClasse = [1, 1, 1, 1]
    expect(choroplethClasses(uneSeuleClasse, RAMP, 1).colors).toHaveLength(1)
    expect(choroplethClasses(uneSeuleClasse, RAMP, 2).colors).toHaveLength(2)
    // Partout ailleurs, carte et légende doivent donner EXACTEMENT la même chose —
    // sinon la légende recommencerait à mentir sur ce que la carte peint.
    const normal = [2, 5, 9, 14, 22, 37, 60, 95]
    expect(choroplethClasses(normal, RAMP, 1)).toEqual(choroplethClasses(normal, RAMP, 2))
  })

  it('aucune valeur positive ⇒ pas de throw, `minClasses` couleurs', () => {
    expect(choroplethClasses([], RAMP, 2).colors).toHaveLength(2)
    expect(choroplethClasses([0, 0], RAMP, 1).colors).toHaveLength(1)
  })
})
