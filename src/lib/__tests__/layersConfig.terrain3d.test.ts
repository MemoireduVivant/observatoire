// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — 6ᵉ bloc « Relief 3D » du panneau « Couches »
 * (story `backlog-carte-terrain-3d`, T1/T2).
 *
 * ⚠️ **Ce fichier est aussi le premier test de GÉNÉRALISATION du design `layers_config`**
 * (D1) : un tenant ayant enregistré la clé AVANT cette story doit voir le nouveau toggle
 * apparaître. Si ce test-là échoue, ce n'est pas le terrain qui est en cause — c'est
 * `sanitizeStoredLayers` qui aurait matérialisé les défauts au lieu de préserver l'absence,
 * et on veut le savoir ici plutôt qu'à la 7ᵉ story de composition.
 *
 * ⚠️ Ces branches ne sont **PAS couvrables en E2E** : le serveur Playwright tourne SANS DB,
 * `/api/choropleth-ui` y sert donc toujours les défauts. Même précédent que le shim
 * `share_menu`, `default_world` et `layers_config` — ne pas croire un E2E vert sur ce point.
 * La seule preuve de la branche utile est ici.
 *
 * ⚠️ Ce qu'on N'écrit PAS, volontairement (D2) : aucune assertion sur
 * `LAYER_BLOCK_IDS[1] === 'terrain3d'`. L'ordre du registre n'est **pas** l'ordre d'affichage
 * visiteur (JSX à ordre fixe) — un tel test serait vert et inutile, et surtout il ferait
 * croire au prochain lecteur que déplacer l'entrée déplace le toggle. L'ordre DOM réel est
 * verrouillé par `Sidebar.composition.test.tsx`.
 */
import { describe, it, expect } from 'vitest'
import {
  isCouchesPanelVisible,
  renderableBlocks,
  resolveLayersConfig,
  sanitizeStoredLayers,
  gateTerrainDefault,
  LAYER_BLOCK_IDS,
} from '../layersConfig'
import { ADMIN_SCHEMAS } from '../adminSchemas'

describe('layers_config — bloc `terrain3d` (story backlog-carte-terrain-3d)', () => {
  it('T1 — instance vierge : `defaults.terrain3d` vaut FALSE (idiome inversé, D3)', () => {
    // ⚠️ Le cœur de D3 : la convention du projet est « absence ⇒ true » (test `=== false`),
    // et elle S'INVERSE ici parce que `terrain3d: false` dans `mapSlice`. Copier l'idiome
    // d'`enabled` allumerait le relief sur TOUTE instance vierge — et sur un tenant sans clé
    // MapTiler, ça donne une carte cassée au chargement. L'erreur est invisible en dev local,
    // où l'on teste en cochant.
    expect(resolveLayersConfig({}).defaults.terrain3d).toBe(false)
    expect(resolveLayersConfig(undefined).defaults.terrain3d).toBe(false)
    // Le voisin ne bouge pas : la story n'a pas le droit de changer le statu quo 3D.
    expect(resolveLayersConfig(undefined).defaults.buildings3d).toBe(false)
  })

  it('T2 — une valeur TRUTHY non booléenne ne vaut pas `true` (pas de coercition)', () => {
    expect(resolveLayersConfig({ defaults: { terrain3d: 'oui' } }).defaults.terrain3d).toBe(false)
    expect(resolveLayersConfig({ defaults: { terrain3d: 1 } }).defaults.terrain3d).toBe(false)
    expect(resolveLayersConfig({ defaults: { terrain3d: true } }).defaults.terrain3d).toBe(true)
  })

  it('T3a — aller-retour : `sanitizeStoredLayers` PRÉSERVE `defaults.terrain3d`', () => {
    // ⚠️ Le piège muet le plus coûteux du lot : sans cette préservation, l'admin coche,
    // enregistre, obtient un toast VERT — et la case revient décochée au rechargement, sans
    // la moindre erreur nulle part.
    expect(sanitizeStoredLayers({ defaults: { terrain3d: true } })).toEqual({
      defaults: { terrain3d: true },
    })
    // Les deux clés cohabitent — la seconde n'écrase pas la première.
    expect(
      sanitizeStoredLayers({ defaults: { buildings3d: true, terrain3d: true } }),
    ).toEqual({ defaults: { buildings3d: true, terrain3d: true } })
  })

  it('T3b — aller-retour : `sanitizeStoredLayers` PRÉSERVE L\'ABSENCE de `terrain3d`', () => {
    // ⚠️ La seconde moitié de T3, et c'est elle le test de généralisation (D1) : matérialiser
    // le défaut figerait la clé en base au premier enregistrement, et un 7ᵉ bloc futur serait
    // invisible à vie pour ce tenant. Deux assertions, pas une.
    const brut = sanitizeStoredLayers({ defaults: { buildings3d: true } })
    expect(brut).toEqual({ defaults: { buildings3d: true } })
    expect('terrain3d' in (brut.defaults ?? {})).toBe(false)

    // Tenant ANTÉRIEUR à la story (clé enregistrée sans `terrain3d` ni le bloc) : le nouveau
    // toggle doit apparaître, pas rester invisible à vie.
    const antérieur = { enabled: true, blocks: ['basemaps', 'buildings3d', 'choropleth'] }
    expect(sanitizeStoredLayers(antérieur).defaults).toBeUndefined()
    expect(resolveLayersConfig(sanitizeStoredLayers(antérieur)).defaults.terrain3d).toBe(false)
  })

  it('T4 — sans clé MapTiler : `suppressed` ferme l\'encart, pas un `&&` au rendu (D4)', () => {
    // ⚠️ Le crochet existe déjà (`basemaps` sous deux fonds de plan). Ré-inliner la condition
    // au rendu laisserait le noyau aveugle : un tenant qui ne garde que `terrain3d`
    // obtiendrait l'encart « Couches » à en-tête dépliable et à contenu VIDE — le pire cas
    // d'a11y de la série, déjà atteint deux fois par deux portes différentes.
    const resolu = resolveLayersConfig({ blocks: ['terrain3d'] })
    expect(renderableBlocks(resolu, ['terrain3d'])).toEqual([])
    expect(isCouchesPanelVisible(resolu, ['terrain3d'])).toBe(false)
    // Sans suppression, le même tenant voit bien son bloc (le contrôle négatif du test).
    expect(isCouchesPanelVisible(resolu)).toBe(true)
  })

  it('T5 — gate à la LECTURE : bloc absent + défaut `true` ⇒ résolu à `false` (D5)', () => {
    // ⚠️ Doctrine `gateChoroplethDefault` : l'état est LÉGAL en base et n'est JAMAIS réparé
    // (aucun gate à l'écriture) — il est neutralisé à la RÉSOLUTION. Sans ce gate, l'admin
    // qui coche « allumé par défaut » sans cocher « visible » sert au visiteur une carte
    // inclinée en relief sans aucun interrupteur pour l'éteindre, et le pitch n'est pas
    // restauré (D9) : cul-de-sac.
    const sansBloc = resolveLayersConfig({ blocks: ['choropleth'], defaults: { terrain3d: true } })
    expect(sansBloc.defaults.terrain3d).toBe(true) // la valeur STOCKÉE n'est pas réparée…
    expect(gateTerrainDefault(sansBloc, false)).toBe(false) // …elle est neutralisée à la lecture

    const avecBloc = resolveLayersConfig({ blocks: ['terrain3d'], defaults: { terrain3d: true } })
    expect(gateTerrainDefault(avecBloc, true)).toBe(true)
  })

  it('T5b — le 2ᵉ paramètre du gate est un BOOLÉEN de visibilité, jamais `blocks`', () => {
    // ⚠️ Même leçon que `gateChoroplethDefault(resolu, choroplethVisible: boolean)` : une
    // signature acceptant un tableau accepterait `layers.blocks` sans broncher — c'est-à-dire
    // précisément la faute que la fonction existe pour empêcher (`enabled: false` laisse
    // `blocks` à son défaut de 6 blocs, l'admin n'ayant pas eu à vider le tableau).
    expect(gateTerrainDefault.length).toBe(2)
    const masque = resolveLayersConfig({ enabled: false, defaults: { terrain3d: true } })
    expect(masque.blocks).toContain('terrain3d') // le tableau MENT ici…
    expect(gateTerrainDefault(masque, isCouchesPanelVisible(masque))).toBe(false) // …le prédicat non
  })

  it('T6 — le registre porte bien le bloc, et les 5 anciens sont intacts', () => {
    // Pas d'assertion sur l'INDEX (D2) — seulement sur l'appartenance et la non-régression.
    expect(LAYER_BLOCK_IDS).toContain('terrain3d')
    for (const id of ['basemaps', 'buildings3d', 'choropleth', 'opacity', 'choropleth_filters']) {
      expect(LAYER_BLOCK_IDS).toContain(id)
    }
    // Un tenant vierge expose les 6 blocs (statu quo étendu, pas de régression de composition).
    expect(resolveLayersConfig(undefined).blocks).toHaveLength(LAYER_BLOCK_IDS.length)
  })
})

describe('schéma d\'écriture — le risque de régression le plus LARGE du lot', () => {
  const schema = ADMIN_SCHEMAS.layers_config

  it('T7 — `defaults.terrain3d` est ACCEPTÉ à l\'écriture (sinon toute la page casse)', () => {
    // ⚠️ Ce test ne protège pas « le réglage du relief » : `defaults` est `.strict()`, donc si
    // la clé n'y est pas déclarée, le POST est rejeté en **400 pour TOUTE la page** —
    // composition, fonds de plan, choroplèthe compris. Panne bruyante mais à cause ILLISIBLE :
    // toast rouge générique, aucun champ désigné, et un admin qui conclut que l'admin est cassé.
    expect(schema.safeParse({ defaults: { terrain3d: true } }).success).toBe(true)
    expect(schema.safeParse({ defaults: { buildings3d: false, terrain3d: true } }).success).toBe(true)
    expect(schema.safeParse({ blocks: ['terrain3d'] }).success).toBe(true)
  })

  it('T8 — une valeur non booléenne reste REJETÉE (400 bruyant, pas de coercition)', () => {
    expect(schema.safeParse({ defaults: { terrain3d: 'oui' } }).success).toBe(false)
    expect(schema.safeParse({ defaults: { terrain3d: 1 } }).success).toBe(false)
    // Et une clé inconnue de `defaults` reste rejetée : `.strict()` n'a pas été relâché en
    // passant. L'assouplir « pour ne plus avoir ce problème » transformerait une panne
    // bruyante en réglage muet qui n'a jamais d'effet.
    expect(schema.safeParse({ defaults: { terrain4d: true } }).success).toBe(false)
  })

  it('T9 — ALLER-RETOUR COMPLET : ce que l\'écran relit est re-postable', () => {
    // ⚠️ La boucle réelle de l'écran admin : lire du JSONB arbitraire → `sanitizeStoredLayers`
    // → re-poster. Si le sanitiseur laissait passer une forme que le schéma refuse, l'écran
    // s'afficherait normalement et **plus aucun enregistrement ne passerait**, sans cause
    // lisible — le précédent `{"0":"c","1":"o",…}`, à l'identique.
    for (const brut of [
      { defaults: { terrain3d: true } },
      { defaults: { terrain3d: 'oui' } },
      { blocks: ['terrain3d', 'inconnu'], defaults: { terrain3d: false, futur: 1 } },
      { enabled: false, defaults: {} },
    ]) {
      expect(
        schema.safeParse(sanitizeStoredLayers(brut)).success,
        JSON.stringify(brut),
      ).toBe(true)
    }
  })
})
