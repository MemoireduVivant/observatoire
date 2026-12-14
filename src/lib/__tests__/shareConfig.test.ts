// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/shareConfig.ts (Story 14-5, AC4/AC5)
 *
 * ⚠️ **Le fichier le plus important de la story.** Le shim de compat `share_menu` est la
 * branche qui protège 100 % des instances actuellement en prod (elles n'ont QUE cette clé),
 * et **aucun E2E ne l'exerce** : le serveur E2E tourne sans DB, donc tous les E2E de la
 * modale s'exécutent sur la branche « défauts » de la cascade. La seule preuve de
 * non-régression prod est ici, en unitaire.
 *
 * ANCRE-TEST @invariant:INV-002 · @inv-mutation
 * Mutation de contrôle : faire tomber le cas « share_config sans clé `fiche` » sur le shim
 * `share_menu` (territoire-only) au lieu des défauts fiche ⇒ ces tests rougissent.
 */
import { describe, it, expect } from 'vitest'
import {
  getShareConfig,
  DEFAULT_SHARE_CONFIG,
  SHARE_TAB_IDS,
  SHARE_OPTION_IDS,
  FICHE_BOUTON_IDS,
  type ShareConfig,
} from '../shareConfig'
import type { AdminConfig } from '../adminConfig'

type LegacyShareMenu = AdminConfig['share_menu']

/** L'état legacy « tout-ON » — celui de `DEFAULT_ADMIN_CONFIG.share_menu` et de feu `SHARE_MENU_FALLBACK`. */
const LEGACY_ALL_ON: LegacyShareMenu = {
  tabs: { partage: true, lien: true, pdf: true, fiche: true, donnees: true },
  partage_options: { qrcode: true, social: true, fiche_officielle: true, presenter: true, integrer: true },
}

const legacy = (over: {
  tabs?: Partial<LegacyShareMenu['tabs']>
  partage_options?: Partial<LegacyShareMenu['partage_options']>
} = {}): LegacyShareMenu => ({
  tabs: { ...LEGACY_ALL_ON.tabs, ...over.tabs },
  partage_options: { ...LEGACY_ALL_ON.partage_options, ...over.partage_options },
})

const CIBLE: ShareConfig = {
  territoire: { tabs: ['donnees', 'partager'], options: { partager: ['social'] } },
  fiche: { tabs: ['partager', 'pdf'], options: { partager: ['qrcode'] } },
}

// ─── Étape 1 — `share_config` présent ────────────────────────────────────────

describe('getShareConfig — étape 1 : `share_config` présent (la cible)', () => {
  it('rend la surface demandée telle quelle', () => {
    expect(getShareConfig('territoire', { share_config: CIBLE })).toEqual(CIBLE.territoire)
    expect(getShareConfig('fiche', { share_config: CIBLE })).toEqual(CIBLE.fiche)
  })

  it('préserve l\'ORDRE écrit par l\'admin (source de l\'ordre d\'affichage, AC7)', () => {
    // `share_menu` ne pouvait pas exprimer ça : un objet de booléens n'a pas d'ordre.
    expect(getShareConfig('territoire', { share_config: CIBLE }).tabs).toEqual(['donnees', 'partager'])
  })

  it('IGNORE `share_menu` dès que `share_config` est là — la clé legacy devient morte', () => {
    const r = getShareConfig('territoire', { share_config: CIBLE, share_menu: LEGACY_ALL_ON })
    expect(r).toEqual(CIBLE.territoire)
  })

  it('rend un tableau vide tel quel (zéro onglet) — jamais « réparé » en défauts', () => {
    const vide: ShareConfig = {
      territoire: { tabs: [], options: { partager: [] } },
      fiche: { tabs: [], options: { partager: [] } },
    }
    expect(getShareConfig('territoire', { share_config: vide, share_menu: LEGACY_ALL_ON }).tabs).toEqual([])
  })
})

// ─── Étape 2 — le shim de compat (table de parité) ───────────────────────────

describe('getShareConfig — étape 2 : shim `share_menu` → territoire (AC5, parité prod)', () => {
  it('legacy tout-ON rend EXACTEMENT le défaut territoire (parité verbatim)', () => {
    // Le cas de TOUTES les instances qui n'ont jamais touché à l'écran admin.
    expect(getShareConfig('territoire', { share_menu: LEGACY_ALL_ON }))
      .toEqual(DEFAULT_SHARE_CONFIG.territoire)
  })

  it.each([
    ['pdf', { tabs: { pdf: false } }, 'pdf'],
    ['fiche → fiche_synthese (renommage D7)', { tabs: { fiche: false } }, 'fiche_synthese'],
    ['donnees', { tabs: { donnees: false } }, 'donnees'],
  ] as const)('tabs.%s = false retire l\'onglet correspondant', (_libelle, over, tabRetire) => {
    const r = getShareConfig('territoire', { share_menu: legacy(over) })
    expect(r.tabs).not.toContain(tabRetire)
    // Les autres onglets survivent — on retire UN onglet, pas la barre.
    expect(r.tabs).toContain('partager')
  })

  it.each([
    ['qrcode'],
    ['social'],
    ['fiche_officielle'],
    ['integrer'],
    ['presenter'],
  ] as const)('partage_options.%s = false retire l\'option homonyme', (opt) => {
    const r = getShareConfig('territoire', { share_menu: legacy({ partage_options: { [opt]: false } }) })
    expect(r.options.partager).not.toContain(opt)
    expect(r.options.partager.length).toBe(DEFAULT_SHARE_CONFIG.territoire.options.partager.length - 1)
  })

  // ── Le fail-open `partage || lien` (14-3 D2), absorbé depuis ShareExportModal ──

  it('partage=false MAIS lien=true ⇒ « Partager » RESTE (fail-open absorbé)', () => {
    // Régression que le shim existe pour éviter : « Lien & Réseaux » a fusionné dans
    // « Partager » (14-3), un tenant qui n'avait coupé QUE `partage` doit continuer de voir
    // l'onglet fusionné. Ce OU vivait dans `ShareExportModal.tsx:94` ; il descend ici.
    const r = getShareConfig('territoire', { share_menu: legacy({ tabs: { partage: false } }) })
    expect(r.tabs).toContain('partager')
  })

  it('lien=false MAIS partage=true ⇒ « Partager » RESTE', () => {
    const r = getShareConfig('territoire', { share_menu: legacy({ tabs: { lien: false } }) })
    expect(r.tabs).toContain('partager')
  })

  it('partage=false ET lien=false ⇒ « Partager » DISPARAÎT (seul cas)', () => {
    const r = getShareConfig('territoire', { share_menu: legacy({ tabs: { partage: false, lien: false } }) })
    expect(r.tabs).not.toContain('partager')
  })

  // ── `lien` → `composition` (D2) ──

  it('tabs.lien = true ⇒ l\'option `composition` est autorisée (Étages 1+2 allumés)', () => {
    const r = getShareConfig('territoire', { share_menu: legacy({ tabs: { lien: true } }) })
    expect(r.options.partager).toContain('composition')
  })

  it('tabs.lien = false ⇒ `composition` retirée — l\'éditeur enrichi NE revient PAS par surprise', () => {
    // Le piège de la story : `lien` n'est mentionné nulle part dans le §8bis. L'omettre du
    // shim rallumerait les Étages 1+2 chez tout tenant qui avait coupé « Lien & Réseaux ».
    // Régression SILENCIEUSE : rien ne casse, l'éditeur réapparaît juste.
    const r = getShareConfig('territoire', { share_menu: legacy({ tabs: { lien: false } }) })
    expect(r.options.partager).not.toContain('composition')
    // ...et `partager` reste, lui, grâce au fail-open.
    expect(r.tabs).toContain('partager')
  })

  it('legacy tout-OFF rend zéro onglet et zéro option', () => {
    const allOff: LegacyShareMenu = {
      tabs: { partage: false, lien: false, pdf: false, fiche: false, donnees: false },
      partage_options: { qrcode: false, social: false, fiche_officielle: false, presenter: false, integrer: false },
    }
    expect(getShareConfig('territoire', { share_menu: allOff })).toEqual({
      tabs: [],
      options: { partager: [] },
    })
  })

  it('le shim produit l\'ordre du défaut territoire (le legacy n\'a pas d\'ordre à préserver)', () => {
    expect(getShareConfig('territoire', { share_menu: LEGACY_ALL_ON }).tabs)
      .toEqual(DEFAULT_SHARE_CONFIG.territoire.tabs)
  })

  it('n\'émet que des ids connus (aucune clé legacy ne fuit dans le vocabulaire cible)', () => {
    const r = getShareConfig('territoire', { share_menu: LEGACY_ALL_ON })
    for (const t of r.tabs) expect(SHARE_TAB_IDS).toContain(t)
    for (const o of r.options.partager) expect(SHARE_OPTION_IDS).toContain(o)
  })
})

// ─── Le shim est TERRITOIRE-ONLY ─────────────────────────────────────────────

describe('getShareConfig — le shim ne traverse JAMAIS vers la fiche', () => {
  it('`share_menu` seul ⇒ la FICHE rend ses défauts, pas le shim', () => {
    // Traduire une clé territoire-only pour une fiche lui donnerait « Intégrer » / « Fiche
    // officielle » / « Mode présentation » — des options qu'elle n'a jamais eues (§4ter).
    expect(getShareConfig('fiche', { share_menu: LEGACY_ALL_ON })).toEqual(DEFAULT_SHARE_CONFIG.fiche)
  })

  it('`share_menu` seul ⇒ la fiche n\'hérite d\'AUCUNE option territoire-only', () => {
    const r = getShareConfig('fiche', { share_menu: LEGACY_ALL_ON })
    expect(r.options.partager).not.toContain('fiche_officielle')
    expect(r.options.partager).not.toContain('integrer')
    expect(r.options.partager).not.toContain('presenter')
    expect(r.options.partager).not.toContain('composition')
  })

  it('`share_menu` coupé côté territoire ne coupe RIEN côté fiche (surfaces étanches)', () => {
    const coupe = legacy({ tabs: { partage: false, lien: false, pdf: false, fiche: false } })
    expect(getShareConfig('fiche', { share_menu: coupe })).toEqual(DEFAULT_SHARE_CONFIG.fiche)
  })

  it('`share_config` SANS la clé `fiche` ⇒ défauts fiche (étape 3), jamais le shim (étape 2)', () => {
    // Cas d'une valeur partielle écrite par voie SQL directe : le type promet les 2 surfaces,
    // le runtime ne peut pas s'y fier.
    const partiel = { territoire: CIBLE.territoire } as unknown as ShareConfig
    const r = getShareConfig('fiche', { share_config: partiel, share_menu: LEGACY_ALL_ON })
    expect(r).toEqual(DEFAULT_SHARE_CONFIG.fiche)
  })

  it('`share_config` SANS la clé `territoire` ⇒ le shim reprend la main pour le territoire', () => {
    const partiel = { fiche: CIBLE.fiche } as unknown as ShareConfig
    const r = getShareConfig('territoire', {
      share_config: partiel,
      share_menu: legacy({ tabs: { donnees: false } }),
    })
    expect(r.tabs).not.toContain('donnees')
  })
})

// ─── Étape 3 — les défauts ───────────────────────────────────────────────────

describe('getShareConfig — étape 3 : défauts (instance vierge, aucune écriture DB)', () => {
  it('aucune des deux clés ⇒ défauts, sur les deux surfaces', () => {
    expect(getShareConfig('territoire', {})).toEqual(DEFAULT_SHARE_CONFIG.territoire)
    expect(getShareConfig('fiche', {})).toEqual(DEFAULT_SHARE_CONFIG.fiche)
  })

  it('`null` est traité comme absent (DB indisponible / clé non seedée)', () => {
    expect(getShareConfig('territoire', { share_config: null, share_menu: null }))
      .toEqual(DEFAULT_SHARE_CONFIG.territoire)
    expect(getShareConfig('fiche', { share_config: null, share_menu: null }))
      .toEqual(DEFAULT_SHARE_CONFIG.fiche)
  })

  it('le défaut de composition est fail-OPEN — l\'inverse du défaut beta, et c\'est voulu', () => {
    // Composition : « quels onglets cette surface expose-t-elle ? » ⇒ tout, tant que rien
    // n'est dit. Cycle de vie (`beta_features`) : « est-ce mûr ? » ⇒ rien, tant que rien
    // n'est dit. Les deux fallbacks divergent EXPRÈS (14-4 D7).
    expect(getShareConfig('territoire', {}).tabs.length).toBeGreaterThan(0)
  })

  it('est PURE — n\'altère jamais l\'entrée', () => {
    const menu = legacy()
    const avant = JSON.stringify(menu)
    const r = getShareConfig('territoire', { share_menu: menu })
    r.tabs.push('donnees') // le caller mute son résultat (le shim rend un tableau neuf)…
    expect(JSON.stringify(menu)).toBe(avant) // …l'entrée est intacte
    expect(DEFAULT_SHARE_CONFIG.territoire.tabs).toEqual(['partager', 'pdf', 'fiche_synthese', 'donnees'])
  })

  it('les défauts sont GELÉS — muter la policy reçue en étape 3 lève, au lieu de corrompre', () => {
    // L'étape 3 rend l'objet PARTAGÉ `DEFAULT_SHARE_CONFIG[surface]`. Sans gel, un
    // `policy.tabs.push(…)` chez un consommateur corromprait le défaut de tout le process —
    // et silencieusement (le suivant lirait un défaut altéré, sans que rien ne casse).
    const policy = getShareConfig('fiche', {})
    expect(() => policy.tabs.push('partager')).toThrow(TypeError)
    expect(DEFAULT_SHARE_CONFIG.fiche.tabs).toEqual(['partager', 'pdf', 'fiche_synthese', 'donnees'])
  })
})

// ─── Gardes défensives — écritures SQL PARTIELLES (hors Zod) ──────────────────

describe('getShareConfig — surface/legacy PARTIELS (SQL brut) : cascade au lieu de crash', () => {
  it('une surface `share_config` sans `options` est traitée comme absente (pas de crash aval)', () => {
    // Sans garde, `gateOptions(composition.options.partager)` déréférencerait `undefined` et
    // abattrait toute la modale. On descend dans la cascade (ici défauts) — dégradation propre.
    const partiel = { territoire: { tabs: ['partager'] } } as unknown as ShareConfig
    expect(getShareConfig('territoire', { share_config: partiel }))
      .toEqual(DEFAULT_SHARE_CONFIG.territoire)
  })

  it('une surface `share_config` sans `tabs` est traitée comme absente, mais laisse le shim jouer', () => {
    // La surface partielle est ignorée → l'étape 2 (shim territoire) prend la main si dispo.
    const partiel = { territoire: { options: { partager: [] } } } as unknown as ShareConfig
    const r = getShareConfig('territoire', { share_config: partiel, share_menu: legacy({ tabs: { donnees: false } }) })
    expect(r.tabs).not.toContain('donnees') // vient bien du shim, pas de la surface partielle
    expect(r.tabs).toContain('partager')
  })

  it('un `share_menu` legacy sans `partage_options` ne fait PAS crasher le shim → défauts', () => {
    const menuPartiel = { tabs: { partage: true } } as unknown as LegacyShareMenu
    expect(getShareConfig('territoire', { share_menu: menuPartiel }))
      .toEqual(DEFAULT_SHARE_CONFIG.territoire)
  })
})

describe('share_config.fiche.boutons (backlog-fiche-actions-tete-reglables, AC5)', () => {
  it('le défaut fiche ne porte PAS de boutons : absent = les trois, sans alourdir le lien `?preview=`', () => {
    // Le défaut « les trois » vit dans le résolveur (`getBoutonsTeteFiche`), pas dans la charge
    // servie : cliquet BAS-12 (`previewChargeBudget.bas12.test.ts`).
    expect(DEFAULT_SHARE_CONFIG.fiche.boutons).toBeUndefined()
    expect(FICHE_BOUTON_IDS).toEqual(['telecharger', 'partager', 'lien'])
  })

  it('une surface fiche SANS boutons reste complète : rendue telle quelle, pas les défauts', () => {
    const cfg: ShareConfig = {
      territoire: { tabs: ['partager'], options: { partager: [] } },
      fiche: { tabs: ['partager'], options: { partager: ['qrcode'] } },
    }
    const fiche = getShareConfig('fiche', { share_config: cfg })
    expect(fiche).toBe(cfg.fiche)
    expect(fiche.boutons).toBeUndefined()
  })
})
