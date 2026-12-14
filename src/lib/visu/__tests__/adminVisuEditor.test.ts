// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  visuConfigToFicheItems,
  ficheItemsToVisuConfig,
  type VisuEditorItem,
} from '../adminVisuEditor'
import {
  getActivableVisus,
  availableContextsForKey,
  resolveDisponibilite,
} from '../toggleableVisu'
import { ficheAdminEditorOrder, ficheCuratedDefautVisibilite } from '../ficheVisibility'
import { ficheVisuLabel, ficheVisuRegistryLabel, FICHE_PROMOTED_KEYS } from '@/lib/fiches/registry'
// Le schéma d'ÉCRITURE réel — pas une reconstitution : c'est lui que `saveAdminSection` applique.
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

// Story 18-6 : l'éditeur admin liste désormais l'UNION (natives adminControllable ∪ 13 promues),
// plus le seul registre natif. Base de référence des assertions.
const NATIVE_ADMIN_KEYS = getActivableVisus('fiche', 'admin').map((v) => v.key)
const FULL_FICHE_KEYS = [...NATIVE_ADMIN_KEYS, ...FICHE_PROMOTED_KEYS]

/**
 * Fabrique un `VisuEditorItem` aux DÉFAUTS de capability (story 16-4) : tant que
 * `disponibilite`/`visible_by_default` valent leur défaut, `ficheItemsToVisuConfig`
 * n'émet aucun des 2 nouveaux records (rétro-compat A.3) — les assertions de payload
 * `{hidden, order}` historiques restent valides.
 *
 * ⚠️ Le 2ᵉ paramètre est le libellé LISIBLE des call-sites (« Carte », « Phénologie ») :
 * il documente le test, il n'est PAS la valeur produite. Depuis la story
 * backlog-admin-parite-personnaliser-icone-titre, `label` est PERSISTÉ dès qu'il diffère
 * du registre — une fiction de lecture produirait un record `label` parasite dans TOUS les
 * payloads attendus ci-dessous, et transformerait ces tests de payload en tests de libellé.
 * La fabrique force donc le libellé du REGISTRE (l'état « aucun override », qui est celui
 * de la vraie projection `visuConfigToFicheItems`) ; un override explicite se demande via
 * `overrides.label`, spreadé après.
 */
function mk(
  key: string,
  _libelleLisible: string,
  enabled: boolean,
  overrides: Partial<VisuEditorItem> = {},
): VisuEditorItem {
  return {
    key,
    label: ficheVisuRegistryLabel(key),
    enabled,
    availableContexts: availableContextsForKey(key),
    disponibilite: resolveDisponibilite(key, {}),
    visible_by_default: ficheCuratedDefautVisibilite(key),
    ...overrides,
  }
}

describe('visuConfigToFicheItems — projection config → items éditeur', () => {
  it('config vide → UNION natives adminControllable ∪ 13 promues, toutes enabled (18-6 AC1, P1)', () => {
    const items = visuConfigToFicheItems({})
    const keys = items.map((i) => i.key)
    // toutes les promues FICHE_PLACEMENT figurent (l'admin pilote enfin ce qui s'affiche)
    for (const k of FICHE_PROMOTED_KEYS) expect(keys).toContain(k)
    // toutes les natives adminControllable aussi
    for (const k of NATIVE_ADMIN_KEYS) expect(keys).toContain(k)
    // exactement l'union, sans doublon
    expect(keys.length).toBe(FULL_FICHE_KEYS.length)
    expect(new Set(keys).size).toBe(keys.length)
    expect(items.every((i) => i.enabled)).toBe(true)
    expect(items[0].label).toBe(ficheVisuLabel(items[0].key))
  })

  it('une promue masquée RESTE listée (réactivable) mais enabled=false (18-6 AC1)', () => {
    const items = visuConfigToFicheItems({ hidden: { listesRouges: true } })
    const keys = items.map((i) => i.key)
    expect(keys).toContain('listesRouges') // toujours listée (clé nue promue)
    expect(items.find((i) => i.key === 'listesRouges')!.enabled).toBe(false)
    expect(items.find((i) => i.key === 'phenologie')!.enabled).toBe(true)
    expect([...keys].sort()).toEqual([...FULL_FICHE_KEYS].sort())
  })

  // Story backlog-sommaire-14a (AC7) : l'ordre vient du monde résolu de `layout_config`, l'éditeur
  // ne lit plus `order.fiche`. Ses items suivent l'ordre du catalogue, quel que soit `order`.
  it('`order.fiche` n’est plus lu : les items suivent l’ordre du catalogue', () => {
    const avecOrder = { order: { fiche: ['listesRouges', 'fiche.map'] } } as Parameters<typeof visuConfigToFicheItems>[0]
    expect(visuConfigToFicheItems(avecOrder).map((i) => i.key)).toEqual(ficheAdminEditorOrder([]))
    expect([...visuConfigToFicheItems({}).map((i) => i.key)].sort()).toEqual([...FULL_FICHE_KEYS].sort())
  })

  it('promue : label/capability/disponibilité résolus depuis la source territoire (18-6 AC1)', () => {
    const items = visuConfigToFicheItems({})
    const lr = items.find((i) => i.key === 'listesRouges')!
    expect(lr.label).toBe('Listes rouges') // FICHE_PLACEMENT[key].label (source unique)
    expect(lr.availableContexts).toEqual(['taxon']) // capability StatDefinition
    expect(lr.disponibilite).toBe('taxon')
    const pheno = items.find((i) => i.key === 'phenologie')!
    expect([...pheno.availableContexts].sort()).toEqual(['espece', 'taxon'])
  })

  it('porte la capability + disponibilité résolue + visible_by_default résolu (story 16-4)', () => {
    const items = visuConfigToFicheItems({})
    // fiche.statutsDetail = espèce seule (capability ['espece']) → disponibilité clampée 'espece'
    const statutsDetail = items.find((i) => i.key === 'fiche.statutsDetail')!
    expect(statutsDetail.availableContexts).toEqual(['espece'])
    expect(statutsDetail.disponibilite).toBe('espece')
    // fiche.especes = taxon seul → 'taxon'
    const especes = items.find((i) => i.key === 'fiche.especes')!
    expect(especes.availableContexts).toEqual(['taxon'])
    expect(especes.disponibilite).toBe('taxon')
    // fiche.kpi = bi-contexte → 'both'
    const kpi = items.find((i) => i.key === 'fiche.kpi')!
    expect(kpi.availableContexts).toEqual(['espece', 'taxon'])
    expect(kpi.disponibilite).toBe('both')
  })

  it('disponibilité override in-capability respectée, legacy clampé sans throw', () => {
    // override 'espece' sur fiche.kpi (bi-contexte) → respecté
    const a = visuConfigToFicheItems({ disponibilite: { 'fiche.kpi': 'espece' } })
    expect(a.find((i) => i.key === 'fiche.kpi')!.disponibilite).toBe('espece')
    // legacy hors-capability ('both' sur fiche.especes taxon-only) → clampé 'taxon' (pas de throw)
    const b = visuConfigToFicheItems({ disponibilite: { 'fiche.especes': 'both' } })
    expect(b.find((i) => i.key === 'fiche.especes')!.disponibilite).toBe('taxon')
  })
})

describe('ficheItemsToVisuConfig — payload exact attendu par le POST', () => {
  it('toggle d\'une visu → hidden ciblé, aucun `order` écrit, activées absentes du hidden', () => {
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true),
      mk('fiche.pheno', 'Phénologie', false),
      mk('fiche.map', 'Carte', true),
    ]
    const payload = ficheItemsToVisuConfig(items)
    expect(payload).toEqual({ hidden: { 'fiche.pheno': true } })
  })

  it('aucune visu masquée → pas de clé `hidden` dans le payload (record vide omis)', () => {
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true),
      mk('fiche.pheno', 'Phénologie', true),
    ]
    const payload = ficheItemsToVisuConfig(items)
    expect(payload.hidden).toBeUndefined()
    expect(payload).toEqual({})
  })

  it('aux défauts → aucun record disponibilite / visible_by_default émis (pas de bruit JSONB)', () => {
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true),
      mk('fiche.especes', 'Espèces', true),
    ]
    const payload = ficheItemsToVisuConfig(items)
    expect(payload.disponibilite).toBeUndefined()
    expect(payload.visible_by_default).toBeUndefined()
  })

  it('disponibilité ≠ default + visible_by_default ≠ default → records émis ciblés (enum par contexte 18-22)', () => {
    const items: VisuEditorItem[] = [
      // fiche.kpi bi-contexte : default 'both' → on restreint à 'espece'
      mk('fiche.kpi', 'Chiffres clés', true, { disponibilite: 'espece' }),
      // radialBarPheno curé taxon-only ('taxon') → l'admin l'élargit à 'both' (= AC7 espèce)
      mk('radialBarPheno', 'Phénologie cadran', true, { visible_by_default: 'both' }),
    ]
    const payload = ficheItemsToVisuConfig(items)
    expect(payload.disponibilite).toEqual({ 'fiche.kpi': 'espece' })
    expect(payload.visible_by_default).toEqual({ radialBarPheno: 'both' })
  })

  it('18-22 — défaut affiché = curation PAR CONTEXTE (radialBarPheno = taxon, pas le true context-free)', () => {
    const items = visuConfigToFicheItems({})
    expect(items.find((i) => i.key === 'radialBarPheno')!.visible_by_default).toBe('taxon')
    expect(items.find((i) => i.key === 'calendarObs')!.visible_by_default).toBe('espece')
    expect(items.find((i) => i.key === 'fiche.kpi')!.visible_by_default).toBe('both')
    // au défaut → AUCUN record visible_by_default émis (round-trip propre)
    expect(ficheItemsToVisuConfig(items).visible_by_default).toBeUndefined()
  })

  it('18-22 — override legacy booléen relu en enum clampé (rétro-compat dure)', () => {
    // true legacy → 'both', clampé à la capability ; radialBarPheno = [espece,taxon] → 'both'
    const a = visuConfigToFicheItems({ visible_by_default: { radialBarPheno: true } })
    expect(a.find((i) => i.key === 'radialBarPheno')!.visible_by_default).toBe('both')
    // override 'espece' sur radialBarPheno (in-capability) → respecté tel quel
    const b = visuConfigToFicheItems({ visible_by_default: { radialBarPheno: 'espece' } })
    expect(b.find((i) => i.key === 'radialBarPheno')!.visible_by_default).toBe('espece')
    // legacy 'both' sur listesRouges (taxon-only) → clampé 'taxon'
    const c = visuConfigToFicheItems({ visible_by_default: { listesRouges: 'both' } })
    expect(c.find((i) => i.key === 'listesRouges')!.visible_by_default).toBe('taxon')
  })

  it('INV-C : écriture fiche, les clés hidden nues PRÉSERVÉES, `order` jamais recopié (story 14a)', () => {
    const prev = {
      hidden: { 'especes-par-groupe': true, 'fiche.kpi': true },
      order: { territoire: ['especes-par-groupe', 'pheno-mois'], fiche: ['fiche.kpi'] },
    }
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true), // on réactive fiche.kpi
      mk('fiche.pheno', 'Phénologie', false),
    ]
    const payload = ficheItemsToVisuConfig(items, prev)
    // `order` disparaît, `order.territoire` compris : l'adaptateur n'en est plus lecteur (story 14a).
    expect('order' in payload).toBe(false)
    expect(payload.hidden!['especes-par-groupe']).toBe(true)
    // branche fiche mise à jour : kpi réactivée (absente du hidden), pheno masquée
    expect(payload.hidden!['fiche.kpi']).toBeUndefined()
    expect(payload.hidden!['fiche.pheno']).toBe(true)
  })

  it('INV-C — disponibilite/visible_by_default territoire préservés, fiche n\'efface jamais une clé territoire', () => {
    const prev = {
      disponibilite: { 'une-stat-territoire': 'both' as const },
      visible_by_default: { 'une-stat-territoire': false },
    }
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true, { disponibilite: 'espece' }),
    ]
    const payload = ficheItemsToVisuConfig(items, prev)
    // clés territoire préservées telles quelles
    expect(payload.disponibilite!['une-stat-territoire']).toBe('both')
    expect(payload.visible_by_default!['une-stat-territoire']).toBe(false)
    // clé fiche ≠ default émise
    expect(payload.disponibilite!['fiche.kpi']).toBe('espece')
  })

  it('élagage clés fiche.* mortes : fiche.enQuelquesMots supprimée du registre (16-10) n\'est pas reconduite dans hidden', () => {
    const prev = {
      hidden: {
        'especes-par-groupe': true,         // clé territoire — PRÉSERVÉE
        'fiche.enQuelquesMots': true,        // clé fiche.* morte — ÉLAGÉE
      },
    }
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true),
    ]
    const payload = ficheItemsToVisuConfig(items, prev)
    expect(payload.hidden!['especes-par-groupe']).toBe(true)    // territoire intact
    expect(payload.hidden!['fiche.enQuelquesMots']).toBeUndefined() // morte élagée
  })

  it('18-6 : masquer une PROMUE pose hidden[clé nue], préserve le territoire, n’écrit aucun `order`', () => {
    // La promue est une clé NUE (même espace que territoire), mais gérée comme fiche dès qu'elle
    // est dans les items (membership) → pas élaguée par keepTerritoire ; le territoire reste intact.
    const prev = {
      hidden: { 'especes-par-groupe': true },
      order: { territoire: ['especes-par-groupe'] },
    }
    const items: VisuEditorItem[] = [
      mk('fiche.kpi', 'Chiffres clés', true),
      mk('listesRouges', 'Listes rouges', false), // promue masquée
      mk('phenologie', 'Phénologie', true),
    ]
    const payload = ficheItemsToVisuConfig(items, prev)
    expect(payload.hidden!['listesRouges']).toBe(true) // promue masquée (clé nue)
    expect(payload.hidden!['especes-par-groupe']).toBe(true) // branche territoire préservée
    expect('order' in payload).toBe(false)
  })

  it('round-trip : items → config → items est stable', () => {
    const cfg = { hidden: { 'fiche.statutsDetail': true }, order: { fiche: ['fiche.map', 'fiche.kpi'] } }
    const items = visuConfigToFicheItems(cfg)
    const rebuilt = ficheItemsToVisuConfig(items)
    const items2 = visuConfigToFicheItems(rebuilt)
    expect(items2.map((i) => ({ key: i.key, enabled: i.enabled }))).toEqual(
      items.map((i) => ({ key: i.key, enabled: i.enabled })),
    )
  })

  /**
   * Retrait de `fiche.statutLr` (2026-08-06) — **le seul mode de panne réel du retrait d'une
   * surface, et il est différé** : le tenant qui avait réglé la visu garde sa clé en base bien
   * après le déploiement du code qui la supprime.
   *
   * ⚠️ `visible_by_default` et `disponibilite` sont les deux SEULS records de `visu_config` qui
   * passent par un `superRefine` contre `availableContextsForKey` — lequel rend `[]` pour une clé
   * absente du registre. Ré-émis tels quels, ils feraient rejeter le POST en **400**, et pas
   * seulement pour la ligne fautive : c'est TOUT l'enregistrement de `/admin/visualisations` qui
   * échouerait, sur une valeur que l'admin n'a pas saisie, avec un message ne désignant aucun
   * champ de l'écran. Même figure que `seedFromRaw` / `max_zoom` (26-15).
   *
   * Le writer élague donc toute clé `fiche.*` hors éditeur (`keepTerritoire`) — mécanisme posé
   * lors de la suppression de `fiche.enQuelquesMots` en 16-10. Ce test l'exerce sur la clé
   * RÉELLEMENT retirée : un mécanisme prouvé sur une autre clé ne prouve rien pour celle-ci
   * (il suffirait d'un `startsWith` modifié pour que les deux divergent).
   *
   * ⛔ Ne pas remplacer `fiche.statutLr` ici par une clé vivante : ce test a besoin d'une clé
   * MORTE, et c'est la seule propriété qu'on lui demande.
   */
  it('⛔ élague une clé `fiche.*` RETIRÉE du registre, dans les quatre records', () => {
    const RETIREE = 'fiche.statutLr'
    const prev = {
      hidden: { [RETIREE]: true, 'especes-par-groupe': true },
      order: { fiche: [RETIREE, 'fiche.kpi'], territoire: ['especes-par-groupe'] },
      visible_by_default: { [RETIREE]: 'espece' as const },
      disponibilite: { [RETIREE]: 'espece' as const },
    }
    // L'éditeur ne la LISTE plus : elle n'est plus dans le registre.
    expect(visuConfigToFicheItems(prev).map((i) => i.key)).not.toContain(RETIREE)

    const payload = ficheItemsToVisuConfig(visuConfigToFicheItems(prev), prev)
    expect(payload.hidden?.[RETIREE]).toBeUndefined()
    expect(payload.visible_by_default?.[RETIREE]).toBeUndefined()
    expect(payload.disponibilite?.[RETIREE]).toBeUndefined()
    expect('order' in payload).toBe(false)
    // La branche territoire, elle, est PRÉSERVÉE : l'élagage vise `fiche.*`, pas tout inconnu.
    expect(payload.hidden!['especes-par-groupe']).toBe(true)

    // ⚠️ **La MOITIÉ qui compte, et elle était manquante** (relevé en revue adverse) : prouver
    // les quatre absences ne dit rien de ce que le tenant vit. Ce qu'il faut tenir, c'est que
    // l'enregistrement PASSE — le writer et le schéma sont deux fichiers distincts, et c'est
    // leur JONCTION qui décide si l'admin obtient un toast vert ou un 400 sur une valeur qu'il
    // n'a jamais saisie. Un élagage correct câblé à un schéma qui refuse quand même laisserait
    // l'écran mort, avec neuf tests verts au-dessus.
    expect(ADMIN_SCHEMAS['visu_config'].safeParse(payload).success).toBe(true)
  })
})

describe('seuil de rang — round-trip min_rang/min_rang_sens (story seuil-rang, T5/T6)', () => {
  // `phenologie` est taxon-capable (le contrôle de rang n'a de sens que là).
  const TAXON_KEY = 'phenologie'

  it('visuConfigToFicheItems projette min_rang + min_rang_sens (défaut sens "haut")', () => {
    const items = visuConfigToFicheItems({ min_rang: { [TAXON_KEY]: 'ordre' } })
    const item = items.find((i) => i.key === TAXON_KEY)!
    expect(item.minRang).toBe('ordre')
    expect(item.minRangSens).toBe('haut')
  })

  it('visuConfigToFicheItems projette le sens "bas" quand posé', () => {
    const items = visuConfigToFicheItems({
      min_rang: { [TAXON_KEY]: 'ordre' },
      min_rang_sens: { [TAXON_KEY]: 'bas' },
    })
    expect(items.find((i) => i.key === TAXON_KEY)!.minRangSens).toBe('bas')
  })

  it('ficheItemsToVisuConfig persiste min_rang quand un seuil est posé', () => {
    const items = visuConfigToFicheItems({}).map((i) =>
      i.key === TAXON_KEY ? { ...i, minRang: 'ordre' as const } : i,
    )
    expect(ficheItemsToVisuConfig(items).min_rang?.[TAXON_KEY]).toBe('ordre')
  })

  it('item SANS seuil → AUCUNE clé min_rang/min_rang_sens émise (omission, pas de {} parasite)', () => {
    const cfg = ficheItemsToVisuConfig(visuConfigToFicheItems({})) // tous minRang undefined (zéro seed)
    expect(cfg.min_rang).toBeUndefined()
    expect(cfg.min_rang_sens).toBeUndefined()
  })

  it('sens "haut" → min_rang_sens OMIS (défaut système, pas de bruit JSONB)', () => {
    const items = visuConfigToFicheItems({}).map((i) =>
      i.key === TAXON_KEY ? { ...i, minRang: 'ordre' as const, minRangSens: 'haut' as const } : i,
    )
    const cfg = ficheItemsToVisuConfig(items)
    expect(cfg.min_rang?.[TAXON_KEY]).toBe('ordre')
    expect(cfg.min_rang_sens).toBeUndefined()
  })

  it('sens "bas" + seuil → min_rang_sens persiste', () => {
    const items = visuConfigToFicheItems({}).map((i) =>
      i.key === TAXON_KEY ? { ...i, minRang: 'ordre' as const, minRangSens: 'bas' as const } : i,
    )
    expect(ficheItemsToVisuConfig(items).min_rang_sens?.[TAXON_KEY]).toBe('bas')
  })

  it('round-trip config → items → config préserve seuil + sens', () => {
    const original = {
      min_rang: { [TAXON_KEY]: 'classe' as const },
      min_rang_sens: { [TAXON_KEY]: 'bas' as const },
    }
    const rebuilt = ficheItemsToVisuConfig(visuConfigToFicheItems(original))
    expect(rebuilt.min_rang?.[TAXON_KEY]).toBe('classe')
    expect(rebuilt.min_rang_sens?.[TAXON_KEY]).toBe('bas')
  })

  it('branche territoire préservée (INV-C) : une clé nue min_rang du prev survit au save', () => {
    const prev = { min_rang: { territoireStat: 'ordre' as const } }
    const cfg = ficheItemsToVisuConfig(visuConfigToFicheItems({}), prev)
    expect(cfg.min_rang?.territoireStat).toBe('ordre')
  })
})

// ─── Décoration icône / titre / nom (story backlog-admin-parite-personnaliser-icone-titre) ──

describe('décoration fiche — round-trip icone/titre_alt/label (AC14, AC15, AC19)', () => {
  const KEY = 'phenologie' // clé promue, présente dans les deux mondes

  it('visuConfigToFicheItems projette les overrides de décoration tels quels', () => {
    const items = visuConfigToFicheItems({
      icone: { [KEY]: 'Bird' },
      titre_alt: { [KEY]: 'Quand les voir' },
      label: { [KEY]: 'Saisonnalité' },
    })
    const it0 = items.find((i) => i.key === KEY)!
    expect(it0.icone).toBe('Bird')
    expect(it0.titre_alt).toBe('Quand les voir')
    expect(it0.label).toBe('Saisonnalité')
  })

  it('sans override, `label` vaut le défaut REGISTRE (l’éditeur montre le nom réel, pas un champ vide)', () => {
    const it0 = visuConfigToFicheItems({}).find((i) => i.key === KEY)!
    expect(it0.label).toBe(ficheVisuRegistryLabel(KEY))
    expect(it0.icone).toBeUndefined()
    expect(it0.titre_alt).toBeUndefined()
  })

  it('AC19 (F-dette-1 close) — un `label` ≠ registre est PERSISTÉ', () => {
    const items = visuConfigToFicheItems({}).map((i) =>
      i.key === KEY ? { ...i, label: 'Saisonnalité' } : i,
    )
    expect(ficheItemsToVisuConfig(items).label?.[KEY]).toBe('Saisonnalité')
  })

  it('un `label` ÉGAL au registre n’est PAS persisté (sinon le premier save fige tout le registre en base)', () => {
    const cfg = ficheItemsToVisuConfig(visuConfigToFicheItems({}))
    expect(cfg.label).toBeUndefined()
    expect(cfg.icone).toBeUndefined()
    expect(cfg.titre_alt).toBeUndefined()
  })

  it('icône + titre persistés, puis EFFACÉS en vidant le champ (retour au défaut, D21)', () => {
    const posed = ficheItemsToVisuConfig(
      visuConfigToFicheItems({}).map((i) =>
        i.key === KEY ? { ...i, icone: 'Bird', titre_alt: 'Quand les voir' } : i,
      ),
    )
    expect(posed.icone?.[KEY]).toBe('Bird')
    expect(posed.titre_alt?.[KEY]).toBe('Quand les voir')

    // L'admin vide les deux champs et ré-enregistre : les clés DISPARAISSENT du JSONB.
    // Sans le `delete` explicite du writer, une clé écrite une fois serait ineffaçable.
    const cleared = ficheItemsToVisuConfig(
      visuConfigToFicheItems(posed).map((i) =>
        i.key === KEY ? { ...i, icone: '', titre_alt: '   ' } : i,
      ),
      posed,
    )
    expect(cleared.icone).toBeUndefined()
    expect(cleared.titre_alt).toBeUndefined()
  })

  it('AC15 — aller-retour IDEMPOTENT : config → items → config est byte-identique', () => {
    const original = {
      hidden: { 'fiche.pheno': true },
      icone: { [KEY]: 'Bird' },
      titre_alt: { [KEY]: 'Quand les voir' },
      label: { [KEY]: 'Saisonnalité' },
    }
    const once = ficheItemsToVisuConfig(visuConfigToFicheItems(original), original)
    const twice = ficheItemsToVisuConfig(visuConfigToFicheItems(once), once)
    expect(twice).toEqual(once)
    expect(once.icone).toEqual({ [KEY]: 'Bird' })
    expect(once.titre_alt).toEqual({ [KEY]: 'Quand les voir' })
    expect(once.label).toEqual({ [KEY]: 'Saisonnalité' })
  })

  it('INV-C — la décoration TERRITOIRE du prev survit à une écriture fiche', () => {
    const prev = {
      icone: { territoireStat: 'Gauge' },
      titre_alt: { territoireStat: 'Titre territoire' },
      label: { territoireStat: 'Nom territoire' },
    }
    const cfg = ficheItemsToVisuConfig(visuConfigToFicheItems({}), prev)
    expect(cfg.icone?.territoireStat).toBe('Gauge')
    expect(cfg.titre_alt?.territoireStat).toBe('Titre territoire')
    expect(cfg.label?.territoireStat).toBe('Nom territoire')
  })
})
