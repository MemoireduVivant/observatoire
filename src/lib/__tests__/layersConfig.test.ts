// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `layersConfig.ts` (story `backlog-rampes-librairie-et-selecteur`, T5).
 *
 * ⚠️ Tout ce fichier tourne autour d'UNE distinction : `null` (aucune curation) ≠ `[]`
 * (curation vide). La confondre ne casse rien de bruyant — elle couperait juste le
 * sélecteur de palettes de TOUTES les instances vierges, silencieusement. Même piège que
 * `tabs: []` dans `share_config`.
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_LAYERS_CONFIG,
  LAYER_BLOCK_IDS,
  isCouchesPanelVisible,
  isLayerBlockVisible,
  renderableBlocks,
  resolveAllowedRampIds,
  resolveLayersConfig,
  sanitizeStoredLayers,
} from '../layersConfig'
import { gateChoroplethDefault } from '../choroplethDefault'
import { ADMIN_SCHEMAS } from '../adminSchemas'

describe('resolveAllowedRampIds — absence ≠ liste vide', () => {
  it('clé absente ⇒ null (aucune curation ⇒ sélection par défaut en aval)', () => {
    expect(resolveAllowedRampIds(undefined)).toBeNull()
    expect(resolveAllowedRampIds(null)).toBeNull()
    expect(resolveAllowedRampIds({})).toBeNull()
    expect(resolveAllowedRampIds({ ramps: {} })).toBeNull()
  })

  it('le DÉFAUT `{}` résout à null — c\'est ce qui permet de NE PAS le `delete` au merge', () => {
    // Contrairement à `share_config`/`choropleth_default`, la distinction vierge↔configuré
    // vit un cran plus bas (`ramps.allowed`), donc un défaut `{}` ne peut pas la masquer.
    expect(resolveAllowedRampIds(DEFAULT_LAYERS_CONFIG)).toBeNull()
  })

  it('`[]` ⇒ `[]`, JAMAIS null (« je ne veux pas de sélecteur » doit rester exprimable)', () => {
    expect(resolveAllowedRampIds({ ramps: { allowed: [] } })).toEqual([])
  })

  it('liste présente ⇒ rendue telle quelle, sans tri ni filtrage du catalogue', () => {
    // Le filtrage des ids INCONNUS appartient à `resolveVisitorRamps` : ce module ne
    // connaît pas le catalogue, et lui apprendre le créerait un second endroit où trancher.
    expect(resolveAllowedRampIds({ ramps: { allowed: ['viridis', 'zzz'] } })).toEqual(['viridis', 'zzz'])
  })

  it('lecture TOLÉRANTE : une valeur écrite à la main en SQL ne throw jamais', () => {
    const bancal = [
      { ramps: { allowed: 'viridis' } },
      { ramps: { allowed: {} } },
      { ramps: 'viridis' },
      { ramps: null },
    ] as never[]
    for (const v of bancal) {
      expect(() => resolveAllowedRampIds(v)).not.toThrow()
      expect(resolveAllowedRampIds(v)).toBeNull()
    }
  })

  it('les entrées non-string d\'un tableau mixte sont écartées', () => {
    expect(resolveAllowedRampIds({ ramps: { allowed: ['greens', 42, null] } } as never)).toEqual(['greens'])
  })
})

describe('schéma Zod `layers_config` — rejet BRUYANT à l\'écriture', () => {
  const schema = ADMIN_SCHEMAS.layers_config

  it('est bien enregistré dans ADMIN_SCHEMAS (sinon `saveAdminSection` refuse la clé)', () => {
    expect(schema).toBeDefined()
  })

  it('accepte l\'absence de curation et la curation vide', () => {
    expect(schema.safeParse({}).success).toBe(true)
    expect(schema.safeParse({ ramps: {} }).success).toBe(true)
    // ⚠️ Pas de `.min(1)` : `[]` est un choix légitime (AC7), pas une erreur de saisie.
    expect(schema.safeParse({ ramps: { allowed: [] } }).success).toBe(true)
  })

  it('accepte des ids RÉELS du catalogue', () => {
    expect(schema.safeParse({ ramps: { allowed: ['greens', 'viridis', 'ylgnbu'] } }).success).toBe(true)
  })

  it('REJETTE un id inexistant — le seul moment où on peut le dire à l\'admin', () => {
    // Accepté puis filtré en aval, il aurait fait disparaître une case cochée au
    // rechargement, sans un mot. 400 bruyant > disparition silencieuse.
    expect(schema.safeParse({ ramps: { allowed: ['rampe-fantome'] } }).success).toBe(false)
  })

  it('REJETTE les clés inconnues (racine, `ramps`, `defaults`)', () => {
    // ⚠️ `blocks` était ici jusqu'à `backlog-couches-composition-admin` : le schéma le
    // REJETAIT tant que la story sœur n'était pas passée (« rejeté bruyamment plutôt
    // qu'accepté puis ignoré »). Elle est passée — la clé est désormais légitime, et
    // c'est une clé VRAIMENT inconnue qui tient le rôle de sentinelle.
    expect(schema.safeParse({ cosmetique: true }).success).toBe(false)
    expect(schema.safeParse({ ramps: { allowed: [], autre: 1 } }).success).toBe(false)
    expect(schema.safeParse({ defaults: { buildings3d: true, autre: 1 } }).success).toBe(false)
  })

  it('accepte la composition complète, `blocks: []` et `enabled: false`', () => {
    expect(schema.safeParse({ enabled: false }).success).toBe(true)
    // ⚠️ Pas de `.min(1)` : « je ne veux aucun encart » (AC6) doit rester exprimable.
    expect(schema.safeParse({ blocks: [] }).success).toBe(true)
    expect(
      schema.safeParse({
        enabled: true,
        blocks: [...LAYER_BLOCK_IDS],
        defaults: { buildings3d: true },
        ramps: { allowed: ['viridis'] },
      }).success,
    ).toBe(true)
  })

  it('REJETTE un id de bloc inexistant — même doctrine que les ids de rampe', () => {
    expect(schema.safeParse({ blocks: ['communes'] }).success).toBe(false)
    expect(schema.safeParse({ blocks: ['choropleth', 'bloc-fantome'] }).success).toBe(false)
  })
})

describe('resolveLayersConfig — le repli est le STATU QUO, jamais OFF ni permissif', () => {
  it('clé absente / vide ⇒ statu quo strict (AC1)', () => {
    for (const v of [undefined, null, {}, DEFAULT_LAYERS_CONFIG]) {
      const r = resolveLayersConfig(v)
      expect(r.enabled).toBe(true)
      expect(r.blocks).toEqual([...LAYER_BLOCK_IDS])
      // ⚠️ `false` — vérifié `show3D: false` dans mapSlice.ts. Une instance vierge ne
      // doit PAS voir apparaître les bâtiments 3D (ADR-03).
      expect(r.defaults.buildings3d).toBe(false)
    }
  })

  it('`blocks: []` ⇒ zéro bloc, JAMAIS réparé vers le défaut (AC6)', () => {
    // Corollaire assumé du deep-merge : un tableau écrit REMPLACE le défaut — c'est la
    // seule façon de pouvoir jamais retirer un bloc. Le « réparer » ici rendrait
    // « je ne veux pas de ce panneau » inexprimable.
    expect(resolveLayersConfig({ blocks: [] }).blocks).toEqual([])
    expect(isCouchesPanelVisible(resolveLayersConfig({ blocks: [] }))).toBe(false)
  })

  it('l\'ordre stocké est CONSERVÉ tel quel (mais jamais lu au rendu)', () => {
    // ⚠️ Ce test dit exactement ce qu'il prouve : le résolveur ne re-trie pas. Il ne prouve
    // PAS que la sidebar affiche dans cet ordre — elle ne le fait pas, son JSX est à ordre
    // fixe (cf. `LayersConfig.blocks`). Le titre précédent (« source de l'ordre
    // d'affichage ») promettait une garantie que ce corps ne peut pas tenir : une identité
    // de tableau ne rougira jamais sur une régression de rendu.
    expect(resolveLayersConfig({ blocks: ['choropleth', 'basemaps'] }).blocks)
      .toEqual(['choropleth', 'basemaps'])
  })

  it('les ids de blocs INCONNUS sont écartés, sans throw ni bloc fantôme', () => {
    expect(resolveLayersConfig({ blocks: ['basemaps', 'zzz', 'communes'] } as never).blocks)
      .toEqual(['basemaps'])
  })

  it('`enabled` : idiome `=== false` (absence ⇒ true) ; toute valeur illisible ⇒ true', () => {
    expect(resolveLayersConfig({ enabled: false }).enabled).toBe(false)
    expect(resolveLayersConfig({ enabled: true }).enabled).toBe(true)
    // Une valeur écrite à la main en SQL ne doit pas éteindre le panneau d'un tenant.
    for (const v of ['false', 0, null] as never[]) {
      expect(resolveLayersConfig({ enabled: v }).enabled).toBe(true)
    }
  })

  it('`defaults.buildings3d` : la convention S\'INVERSE — idiome `=== true`', () => {
    // Le défaut de CETTE clé est `false`. Un `!== false` copié de `enabled` allumerait
    // la 3D sur toute instance vierge — exactement le mode d'échec que T7 signale.
    expect(resolveLayersConfig({ defaults: { buildings3d: true } }).defaults.buildings3d).toBe(true)
    expect(resolveLayersConfig({ defaults: {} }).defaults.buildings3d).toBe(false)
    for (const v of ['true', 1, null] as never[]) {
      expect(resolveLayersConfig({ defaults: { buildings3d: v } }).defaults.buildings3d).toBe(false)
    }
  })

  it('lecture TOLÉRANTE : une valeur bancale en base ne throw jamais', () => {
    for (const v of ['couches', 42, [], { blocks: 'choropleth' }] as never[]) {
      expect(() => resolveLayersConfig(v)).not.toThrow()
      expect(resolveLayersConfig(v).blocks).toEqual([...LAYER_BLOCK_IDS])
    }
  })

  it('le repli EN DUR est gelé — un consommateur ne peut pas corrompre le défaut', () => {
    // ⚠️ L'attendu est FIGÉ AVANT la mutation, et surtout pas `[...LAYER_BLOCK_IDS]` évalué
    // après : si le résolveur retournait la constante partagée (la régression visée), le
    // `push` corromprait AUSSI la constante, les deux côtés bougeraient ensemble, et le test
    // resterait vert exactement dans le cas qu'il est censé attraper.
    const attendu = [...LAYER_BLOCK_IDS]
    const r = resolveLayersConfig({})
    r.blocks.push('basemaps')
    expect(resolveLayersConfig({}).blocks).toEqual(attendu)
    expect([...LAYER_BLOCK_IDS]).toEqual(attendu)
  })
})

describe('isCouchesPanelVisible — ADR-06 : présence = quelque chose à montrer', () => {
  it('`enabled: true` + zéro bloc ⇒ AUCUN encart (pas une card vide)', () => {
    // Un en-tête d'accordéon `aria-expanded` qui déplie un panneau vide est le pire cas
    // d'accessibilité de la série.
    expect(isCouchesPanelVisible(resolveLayersConfig({ enabled: true, blocks: [] }))).toBe(false)
  })

  it('`enabled: false` ⇒ aucun encart, même avec tous les blocs (AC2)', () => {
    expect(isCouchesPanelVisible(resolveLayersConfig({ enabled: false }))).toBe(false)
  })

  it('statu quo ⇒ visible', () => {
    expect(isCouchesPanelVisible(resolveLayersConfig(undefined))).toBe(true)
  })

  it('enfants ORPHELINS seuls ⇒ AUCUN encart (tableau non vide, contenu vide)', () => {
    // `opacity` et `choropleth_filters` vivent DANS `ChoroplethControls` : sans le parent,
    // personne ne les monte. L'état est atteignable en deux clics dans /admin/carte (les
    // enfants sont grisés mais restent COCHÉS quand on décoche le parent) — sans le filtre,
    // la card était rendue avec pour seul contenu le toggle « Communes », soit exactement la
    // card à en-tête dépliable et à contenu vide qu'ADR-06 interdit.
    expect(isCouchesPanelVisible(resolveLayersConfig({ blocks: ['opacity'] }))).toBe(false)
    expect(isCouchesPanelVisible(resolveLayersConfig({ blocks: ['opacity', 'choropleth_filters'] })))
      .toBe(false)
  })

  it('enfants + parent ⇒ visible (contre-épreuve : le filtre ne mord QUE sur l\'orphelinat)', () => {
    expect(isCouchesPanelVisible(resolveLayersConfig({ blocks: ['choropleth', 'opacity'] }))).toBe(true)
  })
})

describe('renderableBlocks / isLayerBlockVisible — le prédicat de gate', () => {
  it('renderableBlocks écarte les enfants orphelins, garde tout le reste', () => {
    expect(renderableBlocks(resolveLayersConfig({ blocks: ['basemaps', 'opacity'] })))
      .toEqual(['basemaps'])
    expect(renderableBlocks(resolveLayersConfig({ blocks: ['choropleth', 'opacity'] })))
      .toEqual(['choropleth', 'opacity'])
  })

  it('VERROU — `enabled: false` masque le bloc, même si `blocks` le contient encore', () => {
    // ⚠️ Le piège de la story : l'admin n'a PAS à vider `blocks` pour masquer l'encart, donc
    // `enabled: false` laisse les 5 blocs par défaut en place. Tout gate écrit sur
    // `blocks.includes(...)` seul servait le défaut choroplèthe — et le signal URL d'un lien
    // partagé — à un tenant qui a masqué le panneau ENTIER : carte peinte, zéro affordance.
    const masque = resolveLayersConfig({ enabled: false })
    expect(masque.blocks).toContain('choropleth')          // précondition du piège
    expect(isLayerBlockVisible(masque, 'choropleth')).toBe(false)
  })

  it('statu quo ⇒ les 5 blocs sont visibles', () => {
    const statuQuo = resolveLayersConfig(undefined)
    for (const id of LAYER_BLOCK_IDS) expect(isLayerBlockVisible(statuQuo, id)).toBe(true)
  })

  it('un bloc absent de `blocks` n\'est pas visible', () => {
    expect(isLayerBlockVisible(resolveLayersConfig({ blocks: ['basemaps'] }), 'choropleth')).toBe(false)
  })
})

describe('gateChoroplethDefault — normalisation à la LECTURE (ADR-04 / AC8)', () => {
  const def = { metric: 'species', filtre: null } as never

  it('bloc `choropleth` VISIBLE ⇒ le défaut passe tel quel', () => {
    expect(gateChoroplethDefault(def, true)).toBe(def)
  })

  it('bloc `choropleth` NON visible ⇒ null, donc AUCUNE auto-activation (AC8)', () => {
    // Sans ce gate : la carte s'auto-active et le visiteur voit un choroplèthe qu'il ne
    // peut ni changer ni éteindre — le panneau qui portait « Désactiver la carte
    // choroplèthe » a disparu. Cul-de-sac d'interface.
    expect(gateChoroplethDefault(def, false)).toBeNull()
  })

  it('un défaut déjà nul reste nul (le gate n\'invente jamais rien)', () => {
    expect(gateChoroplethDefault(null, true)).toBeNull()
  })

  it('AC14 (négatif) — le gate ne MUTE pas la valeur reçue : rien n\'est « réparé »', () => {
    // La valeur stockée est une INTENTION, la valeur résolue un EFFET. Un gate à
    // l'écriture ne protégerait ni de l'ordre des changements ni des écritures hors UI.
    const stored = { metric: 'species', filtre: null } as never
    gateChoroplethDefault(stored, false)
    expect(stored).toEqual({ metric: 'species', filtre: null })
  })

  it('le SECOND paramètre est un booléen de VISIBILITÉ, jamais le tableau `blocks`', () => {
    // ⚠️ Verrou de SIGNATURE (2ᵉ revue adverse). L'ancienne forme `(resolu, blocks)`
    // acceptait `layers.blocks` sans broncher — or ce tableau reste à son défaut de 5 blocs
    // quand `enabled: false` (l'admin n'a pas eu à le vider pour masquer l'encart), donc le
    // défaut repassait à un tenant qui a masqué tout le panneau : carte peinte, zéro
    // affordance. Un tableau non vide est désormais `true` par coercition seulement si on le
    // force — le type l'interdit, et ce test le dit à qui lirait le type de travers.
    expect(gateChoroplethDefault.length).toBe(2)
    // La seule source légitime de ce booléen, et le seul appelant de production, est
    // `isLayerBlockVisible(layers, 'choropleth')` — jamais `blocks.includes('choropleth')`.
    const masqueMaisBlocksIntact = resolveLayersConfig({ enabled: false })
    expect(masqueMaisBlocksIntact.blocks).toContain('choropleth') // le piège, en une ligne
    expect(gateChoroplethDefault(def, isLayerBlockVisible(masqueMaisBlocksIntact, 'choropleth'))).toBeNull()
  })
})

describe('`suppressed` — la SECONDE porte de la card vide (ADR-06, 2ᵉ revue adverse)', () => {
  // ⚠️ L'orphelinat n'est pas la seule raison pour laquelle un bloc autorisé ne rend rien.
  // `basemaps` a une condition EXTERNE à cette clé (« au moins deux fonds de plan », AC11) que
  // ce noyau pur ne peut pas connaître. Avant, elle était ré-inlinée en `&&` au rendu de la
  // Sidebar : `isCouchesPanelVisible` répondait donc `true` pour un tenant à un seul fond ne
  // gardant que `['basemaps']`, et l'encart était rendu avec un en-tête `aria-expanded`
  // dépliant un panneau vide — la card qu'ADR-06 interdit, atteinte par une autre porte.
  it('un bloc supprimé par l\'appelant n\'est plus RENDABLE', () => {
    const r = resolveLayersConfig({ blocks: ['basemaps'] })
    expect(renderableBlocks(r)).toEqual(['basemaps'])
    expect(renderableBlocks(r, ['basemaps'])).toEqual([])
  })

  it('`[\'basemaps\']` + un seul fond ⇒ AUCUN encart (le cas de la card vide)', () => {
    const r = resolveLayersConfig({ blocks: ['basemaps'] })
    expect(isCouchesPanelVisible(r)).toBe(true) // contre-épreuve : deux fonds ⇒ l'encart tient
    expect(isCouchesPanelVisible(r, ['basemaps'])).toBe(false)
    expect(isLayerBlockVisible(r, 'basemaps', ['basemaps'])).toBe(false)
  })

  it('la suppression n\'emporte QUE le bloc visé (contre-épreuve)', () => {
    const r = resolveLayersConfig({ blocks: ['basemaps', 'buildings3d'] })
    expect(renderableBlocks(r, ['basemaps'])).toEqual(['buildings3d'])
    expect(isCouchesPanelVisible(r, ['basemaps'])).toBe(true)
  })

  it('le paramètre est OPTIONNEL et son absence ne change rien (route publique, tests existants)', () => {
    const r = resolveLayersConfig(undefined)
    expect(renderableBlocks(r, [])).toEqual(renderableBlocks(r))
    expect(isCouchesPanelVisible(r, [])).toBe(isCouchesPanelVisible(r))
  })
})

describe('sanitizeStoredLayers — ce qui est RE-POSTÉ tel quel par l\'écran admin', () => {
  // ⚠️ Deux modes d'échec MUETS, opposés, que cette fonction sépare :
  //  - un `?? {}` transportait du JSONB arbitraire dans le payload ⇒ `.strict()` rejette en
  //    400, l'écran s'affiche normalement et plus AUCUN enregistrement ne passe ;
  //  - un `resolveLayersConfig` aurait matérialisé les défauts ⇒ `blocks` figé en base au
  //    premier enregistrement, et un 6ᵉ bloc futur invisible à vie pour ce tenant.
  it('valeur illisible ⇒ objet VIDE, jamais des clés indexées', () => {
    for (const v of ['couches', 42, [], null, undefined, true]) {
      expect(sanitizeStoredLayers(v)).toEqual({})
    }
  })

  it('l\'ABSENCE d\'un champ SURVIT — rien n\'est matérialisé', () => {
    expect(sanitizeStoredLayers({})).toEqual({})
    expect(sanitizeStoredLayers({ ramps: { allowed: ['viridis'] } })).toEqual({
      ramps: { allowed: ['viridis'] },
    })
    // Le piège en une assertion : `blocks` n'apparaît PAS alors que le résolveur, lui, rendrait
    // TOUT le registre.
    // ⚠️ Longueur DÉRIVÉE de `LAYER_BLOCK_IDS`, plus codée en dur (elle valait `5`) : ce test
    // porte sur « rien n'est matérialisé », pas sur le cardinal du registre. Le figer obligeait
    // à le rééditer à chaque bloc ajouté — ce qui est précisément l'occasion de le « réparer »
    // dans le mauvais sens, sous la pression d'un rouge sans rapport avec son objet.
    expect(sanitizeStoredLayers({ enabled: false })).toEqual({ enabled: false })
    expect(resolveLayersConfig({ enabled: false }).blocks).toHaveLength(LAYER_BLOCK_IDS.length)
  })

  it('les champs présents et bien typés sont conservés ; les ids inconnus écartés', () => {
    expect(
      sanitizeStoredLayers({
        enabled: true,
        blocks: ['choropleth', 'cosmetique', 42],
        defaults: { buildings3d: true },
        ramps: { allowed: ['viridis', 7] },
      } as never),
    ).toEqual({
      enabled: true,
      blocks: ['choropleth'],
      defaults: { buildings3d: true },
      ramps: { allowed: ['viridis'] },
    })
  })

  it('les clés INCONNUES ne sont pas transportées (c\'est elles qui produisaient le 400)', () => {
    const out = sanitizeStoredLayers({ enabled: true, futur_champ: { x: 1 } } as never)
    expect(Object.keys(out)).toEqual(['enabled'])
  })

  it('un champ au mauvais TYPE est écarté, pas coercé', () => {
    expect(sanitizeStoredLayers({ enabled: 'oui', blocks: 'basemaps', defaults: 3 } as never)).toEqual({})
    expect(sanitizeStoredLayers({ defaults: { buildings3d: 'oui' } } as never)).toEqual({})
  })

  it('la sortie passe le schéma Zod `.strict()` de la route admin', () => {
    // C'est LE point : ce que cette fonction rend est re-posté, donc doit être acceptable.
    const schema = ADMIN_SCHEMAS['layers_config']
    for (const v of ['couches', 42, {}, { enabled: false }, { blocks: ['x'] }, { futur: 1 }]) {
      expect(schema.safeParse(sanitizeStoredLayers(v)).success, JSON.stringify(v)).toBe(true)
    }
  })
})

describe('whitelists admin — l\'oubli de LECTURE est un échec MUET', () => {
  it('`layers_config` est dans ALLOWED_API_KEYS (écriture) ET PUBLIC_CONFIG_KEYS (lecture)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    // ⚠️ Deux whitelists désynchronisables. Celle d'ÉCRITURE échoue bruyamment (400) ;
    // celle de LECTURE échoue en SILENCE — le POST réussit, `updated_at` avance, et
    // `getAdminConfig()` rend le défaut pour toujours. On vérifie donc les DEUX, sans
    // jamais tester leur ÉGALITÉ (elles divergent légitimement dans les deux sens).
    // Story backlog-admin-06 : la whitelist d'écriture a quitté la route pour le noyau partagé.
    const route = readFileSync(join(process.cwd(), 'src/lib/adminConfigEcriture.ts'), 'utf8')
    const cfg = readFileSync(join(process.cwd(), 'src/lib/adminConfig.ts'), 'utf8')
    expect(route).toMatch(/^\s*'layers_config',/m)
    expect(cfg).toMatch(/^\s*'layers_config',/m)
  })

  it('AC13 (négatif) — `layers_config` est une clé de TABLE ADMIN, jamais une VM (INV-005)', async () => {
    // ⚠️ L'y faire entrer ferait boucler Coolify en restart toutes les 90 s sur un tenant
    // payant : la « VM » serait absente par construction ⇒ 'error' permanent ⇒ 503.
    // La clé n'étant pas un type de territoire, elle est structurellement inéligible au
    // scoring — mais on le VÉRIFIE plutôt que de le supposer, et on vérifie surtout que
    // personne ne l'a nommée dans la route de santé.
    const { TERRITOIRE_ORDER } = await import('../territoireConfig')
    expect(TERRITOIRE_ORDER as readonly string[]).not.toContain('layers_config')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const health = readFileSync(join(process.cwd(), 'src/app/api/health/route.ts'), 'utf8')
    expect(health).not.toContain('layers_config')
  })
})
