// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/adminSchemas.ts (Story 10-2)
 *
 * Vérifie :
 * - seoSchema accepte un payload sans espece (compat lignes historiques)
 * - seoSchema accepte un payload avec espece valide
 * - seoSchema rejette un espece malformé (title manquant ou > 500 chars)
 * - les contraintes existantes du bloc seo territoire restent inchangées
 */
import { describe, it, expect } from 'vitest'
import {
  ADMIN_SCHEMAS,
  ficheFeatureOverridesSchema,
  especesFeatureOverridesSchema,
  previewAdminConfigSchema,
} from '../adminSchemas'
import { DEFAULT_SHARE_CONFIG } from '../shareConfig'

const seoSchema = ADMIN_SCHEMAS['seo']

// ─── featuresSchema.fiche + ficheFeatureOverridesSchema (story 19-12, AC10) ───

describe('featuresSchema.fiche — surcharges fiche chart_* (story 19-12)', () => {
  const featuresSchema = ADMIN_SCHEMAS['features']
  const validFeaturesBase = { share: true, download: false, comparison: false }

  it('accepte un payload features SANS fiche (compat instances existantes)', () => {
    expect(featuresSchema.safeParse(validFeaturesBase).success).toBe(true)
  })

  it('accepte un `fiche` partiel (sous-ensemble des 6 chart_*)', () => {
    const r = featuresSchema.safeParse({
      ...validFeaturesBase,
      fiche: { chart_table: false, chart_png_export: true },
    })
    expect(r.success).toBe(true)
  })

  it('AC10 — rejette une clé `csv` parasite dans `fiche`', () => {
    const r = featuresSchema.safeParse({
      ...validFeaturesBase,
      fiche: { csv: true },
    })
    expect(r.success).toBe(false)
  })

  it('ficheFeatureOverridesSchema accepte les 6 clés chart_* booléennes', () => {
    const r = ficheFeatureOverridesSchema.safeParse({
      chart_info: true,
      chart_fullscreen: false,
      chart_table: true,
      chart_data_export: false,
      chart_png_export: true,
      chart_embed: false,
    })
    expect(r.success).toBe(true)
  })

  it('ficheFeatureOverridesSchema (strict) rejette toute clé inconnue', () => {
    expect(ficheFeatureOverridesSchema.safeParse({ csv: true }).success).toBe(false)
    expect(ficheFeatureOverridesSchema.safeParse({ chart_table: 'oui' }).success).toBe(false)
  })
})

// Payload seo territoire minimal valide (compat lignes historiques, sans espece)
const validSeoBase = {
  title: 'Observatoire Exemple',
  subtitle: 'Réseau naturaliste exemple',
  description: 'Observations naturalistes',
  og_title: 'Observatoire Exemple',
  og_description: 'Visualisation naturaliste',
  og_url: '',
  lang: 'fr',
  robots: 'noindex',
}

// ─── seoSchema — compat lignes historiques (sans espece) ──────────────────────

describe('seoSchema — compat lignes historiques sans espece (AC3/AC4 Story 10-2)', () => {
  it('accepte un payload seo sans espece (instances existantes compat)', () => {
    const result = seoSchema.safeParse(validSeoBase)
    expect(result.success).toBe(true)
  })

  it('backlog-admin-33 (AC6, D6) : une ligne sans les champs retirés de l’écran est valide', () => {
    const { og_title: _t, og_description: _d, og_url: _u, lang: _l, ...sansHerites } = validSeoBase
    void _t; void _d; void _u; void _l
    expect(seoSchema.safeParse(sansHerites).success).toBe(true)
  })

  it('backlog-admin-33 (AC6, D6) : une ligne qui les porte encore reste valide, `og_url` toujours vérifiée', () => {
    expect(seoSchema.safeParse({ ...validSeoBase, og_url: 'https://obs.example' }).success).toBe(true)
    expect(seoSchema.safeParse({ ...validSeoBase, og_url: 'javascript:alert(1)' }).success).toBe(false)
  })

  it('accepte citation_author et data_provider optionnels', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      citation_author: 'Réseau naturaliste exemple',
      data_provider: 'GeoNature',
    })
    expect(result.success).toBe(true)
  })
})

// ─── seoSchema — avec espece valide ─────────────────────────────────────────

describe('seoSchema — avec espece valide (AC3/AC4 Story 10-2)', () => {
  it('accepte espece avec title + subtitle uniquement (champs requis)', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Catalogue des espèces',
        subtitle: 'Explorer par espèce',
      },
    })
    expect(result.success).toBe(true)
  })

  it('accepte espece avec tous les champs optionnels renseignés', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Catalogue des espèces',
        subtitle: 'Explorer par espèce',
        description: 'Parcourir les 9 500 espèces observées',
        og_title: 'Espèces, Observatoire Exemple',
        og_description: 'Catalogue naturaliste en ligne',
      },
    })
    expect(result.success).toBe(true)
  })

  it('accepte espece sans les champs optionnels (description/og_*)', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Espèces',
        subtitle: 'Par espèce',
        // description, og_title, og_description absents → OK
      },
    })
    expect(result.success).toBe(true)
  })
})

// ─── seoSchema — rejet espece malformé ──────────────────────────────────────

describe('seoSchema — rejet espece malformé (AC3/AC4 Story 10-2)', () => {
  it('rejette espece.title manquant', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        // title absent
        subtitle: 'Par espèce',
      },
    })
    expect(result.success).toBe(false)
  })

  it('rejette espece.subtitle manquant', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Espèces',
        // subtitle absent
      },
    })
    expect(result.success).toBe(false)
  })

  it('rejette espece.title dépassant 500 caractères', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'x'.repeat(501),
        subtitle: 'Par espèce',
      },
    })
    expect(result.success).toBe(false)
  })

  it('rejette espece.subtitle dépassant 500 caractères', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Espèces',
        subtitle: 'y'.repeat(501),
      },
    })
    expect(result.success).toBe(false)
  })

  it('rejette espece.description dépassant 2000 caractères', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Espèces',
        subtitle: 'Par espèce',
        description: 'z'.repeat(2001),
      },
    })
    expect(result.success).toBe(false)
  })

  it('rejette espece.og_title dépassant 500 caractères', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      espece: {
        title: 'Espèces',
        subtitle: 'Par espèce',
        og_title: 'a'.repeat(501),
      },
    })
    expect(result.success).toBe(false)
  })
})

// ─── seoSchema — contraintes territoire inchangées (non-régression) ──────────

describe('seoSchema — contraintes territoire inchangées (AC3 non-régression)', () => {
  it('rejette title > 500 caractères (contrainte territoire inchangée)', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      title: 'x'.repeat(501),
    })
    expect(result.success).toBe(false)
  })

  it('rejette description > 2000 caractères', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      description: 'x'.repeat(2001),
    })
    expect(result.success).toBe(false)
  })

  it('rejette og_url non-http(s) (ex : javascript:alert(1))', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      og_url: 'javascript:alert(1)',
    })
    expect(result.success).toBe(false)
  })

  it('accepte og_url vide (chaîne vide)', () => {
    const result = seoSchema.safeParse({
      ...validSeoBase,
      og_url: '',
    })
    expect(result.success).toBe(true)
  })
})

// ─── region_ref — région de référence du tenant (story prep-postepic10-7) ─────

describe('regionRefSchema (prep-postepic10-7)', () => {
  const schema = ADMIN_SCHEMAS['region_ref']

  it('est enregistré dans ADMIN_SCHEMAS', () => {
    expect(schema).toBeDefined()
  })

  it('accepte une liste de codes cd_sig (Hauts-de-France, ex-Picardie)', () => {
    const res = schema.safeParse({
      cd_sig: ['INSEER22', 'INSEER32', 'INSEED02', 'INSEED60', 'INSEED80'],
    })
    expect(res.success).toBe(true)
  })

  it('accepte une liste vide (défaut neutre — jamais Picardie)', () => {
    expect(schema.safeParse({ cd_sig: [] }).success).toBe(true)
  })

  it('rejette un cd_sig non-tableau', () => {
    expect(schema.safeParse({ cd_sig: 'INSEER22' }).success).toBe(false)
  })

  it('rejette un token trop long (> 32 car, anti-DoS)', () => {
    expect(schema.safeParse({ cd_sig: ['A'.repeat(33)] }).success).toBe(false)
  })
})

// ─── editorial.popups — pop'ups par surface (story 12-5) ─────────────────────

describe('editorialSchema.popups (12-5)', () => {
  const schema = ADMIN_SCHEMAS['editorial']
  const base = { footer: '', legal: '', welcome: '' }

  it('accepte un editorial legacy sans popups (rétrocompat INV-E)', () => {
    expect(schema.safeParse({ ...base, welcome: 'Coucou' }).success).toBe(true)
  })

  it('accepte une entrée à deux surfaces (référence, pas copie)', () => {
    const res = schema.safeParse({
      ...base,
      popups: [{ content: 'Commun', surfaces: ['territoire', 'espece'] }],
    })
    expect(res.success).toBe(true)
  })

  it('accepte deux entrées mono-surface (2 popups simultanées)', () => {
    const res = schema.safeParse({
      ...base,
      popups: [
        { content: 'Terr', surfaces: ['territoire'] },
        { content: 'Esp', title: 'T', surfaces: ['espece'] },
      ],
    })
    expect(res.success).toBe(true)
  })

  it('rejette surfaces vide', () => {
    expect(
      schema.safeParse({ ...base, popups: [{ content: 'X', surfaces: [] }] }).success,
    ).toBe(false)
  })

  it('rejette une surface inconnue', () => {
    expect(
      schema.safeParse({ ...base, popups: [{ content: 'X', surfaces: ['fiche'] }] }).success,
    ).toBe(false)
  })

  it('rejette des surfaces dupliquées', () => {
    expect(
      schema.safeParse({
        ...base,
        popups: [{ content: 'X', surfaces: ['territoire', 'territoire'] }],
      }).success,
    ).toBe(false)
  })

  it('rejette plus de 10 entrées (anti-DoS)', () => {
    const tooMany = Array.from({ length: 11 }, () => ({ content: 'x', surfaces: ['territoire'] }))
    expect(schema.safeParse({ ...base, popups: tooMany }).success).toBe(false)
  })

  it('rejette un content > 20000 caractères', () => {
    expect(
      schema.safeParse({
        ...base,
        popups: [{ content: 'x'.repeat(20_001), surfaces: ['territoire'] }],
      }).success,
    ).toBe(false)
  })
})

// ─── visu_config — pilotage des visualisations (story 12-2, forme gelée 15-4) ──

describe('visuConfigSchema (12-2)', () => {
  const schema = ADMIN_SCHEMAS['visu_config']

  it('est enregistré dans ADMIN_SCHEMAS', () => {
    expect(schema).toBeDefined()
  })

  it('accepte un objet vide (INV-E : config absente = tout visible)', () => {
    expect(schema.safeParse({}).success).toBe(true)
  })

  it('accepte hidden (Record plat) + order par contexte', () => {
    const res = schema.safeParse({
      hidden: { 'fiche.kpi': true, 'especes-par-groupe': false },
      order: { fiche: ['fiche.pheno', 'fiche.kpi'], territoire: ['especes-par-groupe'] },
    })
    expect(res.success).toBe(true)
  })

  it('rejette une valeur hidden non-booléenne', () => {
    expect(schema.safeParse({ hidden: { 'fiche.kpi': 'oui' } }).success).toBe(false)
  })

  it('rejette une clé de contexte inconnue dans order (.strict())', () => {
    expect(schema.safeParse({ order: { fantome: ['x'] } }).success).toBe(false)
  })

  it('rejette une clé top-level inconnue (.strict())', () => {
    expect(schema.safeParse({ hidden: {}, autre: 1 }).success).toBe(false)
  })

  it('rejette une clé trop longue (> 128 car, anti-DoS)', () => {
    expect(schema.safeParse({ hidden: { ['k'.repeat(129)]: true } }).success).toBe(false)
  })

  it('rejette une liste order trop longue (> 200 entrées, anti-DoS)', () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => `k${i}`)
    expect(schema.safeParse({ order: { fiche: tooMany } }).success).toBe(false)
  })

  // ─── Extension 16-4 : visible_by_default + disponibilite + validation capability ──

  it('accepte le legacy {hidden, order} seul (rétro-compat A.3 — pas de nouveaux records)', () => {
    expect(schema.safeParse({ hidden: { 'fiche.kpi': true }, order: { fiche: ['fiche.kpi'] } }).success).toBe(true)
  })

  it('accepte {visible_by_default, disponibilite} valides (in-capability)', () => {
    const res = schema.safeParse({
      visible_by_default: { 'fiche.kpi': false },
      disponibilite: { 'fiche.kpi': 'both', 'fiche.especes': 'taxon', 'fiche.statutsDetail': 'espece' },
    })
    expect(res.success).toBe(true)
  })

  it('rejette une disponibilite hors-enum', () => {
    expect(schema.safeParse({ disponibilite: { 'fiche.kpi': 'les-deux' } }).success).toBe(false)
  })

  it('rejette une disponibilite HORS-CAPABILITY (16-4 AC7) : "both" sur stat taxon-only', () => {
    expect(schema.safeParse({ disponibilite: { 'fiche.especes': 'both' } }).success).toBe(false)
    // mais "taxon" sur la même stat passe
    expect(schema.safeParse({ disponibilite: { 'fiche.especes': 'taxon' } }).success).toBe(true)
  })

  it('rejette "espece" sur une stat taxon-only et "taxon" sur une stat espèce-only', () => {
    expect(schema.safeParse({ disponibilite: { 'fiche.especes': 'espece' } }).success).toBe(false)
    expect(schema.safeParse({ disponibilite: { 'fiche.statutsDetail': 'taxon' } }).success).toBe(false)
  })

  /**
   * Retrait de `fiche.statutLr` (2026-08-06) — l'ÉCRITURE reste STRICTE sur une clé retirée du
   * registre : sa capability est `[]`, donc `disponibilite`/`visible_by_default` la rejettent.
   *
   * ⚠️ Ce n'est PAS un mode de panne pour un tenant qui la porte encore : l'écran admin ne la
   * ré-émet jamais (le writer l'élague, cf. `adminVisuEditor.test.ts`). Seul un POST écrit à la
   * main pourrait la présenter — et il échoue en 400 BRUYANT plutôt que d'écrire une clé morte.
   * On fige les deux moitiés de ce contrat : rejet ici, élagage là-bas.
   */
  it('⛔ une clé de visu RETIRÉE du registre est rejetée (capability vide)', () => {
    expect(schema.safeParse({ disponibilite: { 'fiche.statutLr': 'espece' } }).success).toBe(false)
    expect(schema.safeParse({ visible_by_default: { 'fiche.statutLr': 'none' } }).success).toBe(false)
    // `hidden` et `order`, eux, restent PERMISSIFS (`visuKey` = string libre) : c'est ce qui
    // rend la clé morte inerte plutôt que fatale sur un tenant en retard de nettoyage.
    expect(schema.safeParse({ hidden: { 'fiche.statutLr': true } }).success).toBe(true)
    expect(schema.safeParse({ order: { fiche: ['fiche.statutLr'] } }).success).toBe(true)
  })

  it('rejette toute disponibilite sur une stat hors-capability totale (capability [])', () => {
    // story 18-55 : `pieGroupes` n'est plus écartée — `treeTaxo` reste la stat de capability vide.
    expect(schema.safeParse({ disponibilite: { treeTaxo: 'taxon' } }).success).toBe(false)
  })

  it('rejette visible_by_default sur une stat hors-capability (capability vide)', () => {
    expect(schema.safeParse({ visible_by_default: { treeTaxo: true } }).success).toBe(false)
    // mais visible_by_default sur une stat fiche (capability non-vide) passe
    expect(schema.safeParse({ visible_by_default: { 'fiche.kpi': true } }).success).toBe(true)
  })

  // ─── Extension 18-22 : visible_by_default PAR CONTEXTE (union boolean | enum) ──

  it('18-22 — accepte la forme enum DefautVisibilite in-capability', () => {
    expect(schema.safeParse({ visible_by_default: { radialBarPheno: 'both' } }).success).toBe(true)
    expect(schema.safeParse({ visible_by_default: { radialBarPheno: 'espece' } }).success).toBe(true)
    expect(schema.safeParse({ visible_by_default: { listesRouges: 'taxon' } }).success).toBe(true)
    expect(schema.safeParse({ visible_by_default: { radialBarPheno: 'none' } }).success).toBe(true)
  })

  it('18-22 — rétro-compat : la forme legacy booléenne reste acceptée', () => {
    expect(schema.safeParse({ visible_by_default: { 'fiche.kpi': true } }).success).toBe(true)
    expect(schema.safeParse({ visible_by_default: { 'fiche.kpi': false } }).success).toBe(true)
  })

  it('18-22 — rejette une valeur enum hors-liste', () => {
    expect(schema.safeParse({ visible_by_default: { 'fiche.kpi': 'parfois' } }).success).toBe(false)
  })

  it('18-22 — rejette un enum HORS-CAPABILITY ("espece"/"both" sur stat taxon-only)', () => {
    expect(schema.safeParse({ visible_by_default: { listesRouges: 'espece' } }).success).toBe(false)
    expect(schema.safeParse({ visible_by_default: { listesRouges: 'both' } }).success).toBe(false)
    // "taxon" sur la même stat passe
    expect(schema.safeParse({ visible_by_default: { listesRouges: 'taxon' } }).success).toBe(true)
  })

  it('18-22 — "none" accepté tant que la capability est non-vide ; rejeté si capability totale []', () => {
    expect(schema.safeParse({ visible_by_default: { 'fiche.statutsDetail': 'none' } }).success).toBe(true)
    expect(schema.safeParse({ visible_by_default: { treeTaxo: 'none' } }).success).toBe(false)
  })

  it('.strict() rejette toujours une clé top-level inconnue avec les nouveaux records', () => {
    expect(schema.safeParse({ disponibilite: { 'fiche.kpi': 'both' }, autre: 1 }).success).toBe(false)
  })

  // ─── Extension seuil de rang (story backlog-fiche-admin-seuil-rang-visu, T2/AC7) ──
  it('accepte {min_rang, min_rang_sens} valides (bump schéma volontaire)', () => {
    expect(
      schema.safeParse({
        min_rang: { phenologie: 'ordre', 'fiche.map': 'classe' },
        min_rang_sens: { phenologie: 'bas' },
      }).success,
    ).toBe(true)
  })

  it('rejette un min_rang hors-enum (rang inconnu / genre exclu)', () => {
    expect(schema.safeParse({ min_rang: { phenologie: 'genre' } }).success).toBe(false)
    expect(schema.safeParse({ min_rang: { phenologie: 'espece' } }).success).toBe(false)
  })

  it('rejette un min_rang_sens hors-enum', () => {
    expect(schema.safeParse({ min_rang_sens: { phenologie: 'milieu' } }).success).toBe(false)
  })

  it('rétro-compat : un visu_config sans min_rang/min_rang_sens reste valide (AC7)', () => {
    expect(schema.safeParse({ hidden: { 'fiche.kpi': true } }).success).toBe(true)
  })

  // ── Décoration (story backlog-admin-parite-personnaliser-icone-titre, AC14) ──

  it('AC14 — accepte les 3 records de décoration icone / titre_alt / label', () => {
    const res = schema.safeParse({
      icone: { phenologie: 'Bird' },
      titre_alt: { phenologie: 'Quand les voir' },
      label: { phenologie: 'Saisonnalité' },
    })
    expect(res.success).toBe(true)
  })

  it('AC14 — rejette une icône HORS whitelist (le sélecteur est la source unique)', () => {
    expect(schema.safeParse({ icone: { phenologie: 'Skull' } }).success).toBe(false)
  })

  it('AC14 — rejette un titre > 120 caractères (même borne que le monde territoire)', () => {
    const long = 'x'.repeat(121)
    expect(schema.safeParse({ titre_alt: { phenologie: long } }).success).toBe(false)
    expect(schema.safeParse({ label: { phenologie: long } }).success).toBe(false)
    expect(schema.safeParse({ titre_alt: { phenologie: 'x'.repeat(120) } }).success).toBe(true)
  })

  it('D18 — rétro-compat : un visu_config SANS aucun champ de décoration reste valide', () => {
    // Le mode de panne que ce test verrouille n'est pas cosmétique : `.strict()` fait
    // rejeter la lecture ENTIÈRE d'un `visu_config` inconnu. Une instance en retard de code
    // ne perdrait pas l'icône, elle perdrait toute sa config de visibilité fiche.
    expect(schema.safeParse({ hidden: { 'fiche.kpi': true }, min_rang: { phenologie: 'ordre' } }).success).toBe(true)
  })
})

// ─── Parité JUMELLE des bornes de décoration entre les 2 mondes (AC21, D14) ──

describe('décoration — bornes IDENTIQUES entre stats_config et visu_config (D14)', () => {
  const territoire = ADMIN_SCHEMAS['stats_config']
  const fiche = ADMIN_SCHEMAS['visu_config']

  /** Un item territoire minimal valide, décoré par `deco`. */
  const terr = (deco: Record<string, unknown>) => [
    { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true, order: 0, ...deco },
  ]

  // Table-driven : les deux mondes portent ces valeurs dans des FORMES différentes
  // (tableau d'items vs records plats), mais doivent les valider avec les MÊMES bornes.
  // C'est ce test qui rend visible une divergence introduite d'un seul côté — la fusion
  // des schémas ayant été refusée (D12), c'est ici que la parité se prouve.
  const CAS: { nom: string; valeur: unknown; attendu: boolean }[] = [
    { nom: 'icône de la whitelist', valeur: { icone: 'Bird' }, attendu: true },
    { nom: 'icône hors whitelist', valeur: { icone: 'Skull' }, attendu: false },
    { nom: 'titre à la borne (120)', valeur: { titre_alt: 'x'.repeat(120) }, attendu: true },
    { nom: 'titre au-delà (121)', valeur: { titre_alt: 'x'.repeat(121) }, attendu: false },
  ]

  for (const cas of CAS) {
    it(`${cas.nom} → même verdict (${cas.attendu}) dans les DEUX mondes`, () => {
      const [[champ, valeur]] = Object.entries(cas.valeur as Record<string, unknown>)
      expect(territoire.safeParse(terr({ [champ]: valeur })).success).toBe(cas.attendu)
      expect(fiche.safeParse({ [champ]: { phenologie: valeur } }).success).toBe(cas.attendu)
    })
  }
})

// ─── shareConfigSchema (story 14-5) ──────────────────────────────────────────

describe('shareConfigSchema — composition par surface (story 14-5)', () => {
  const schema = ADMIN_SCHEMAS['share_config']

  const valid = {
    territoire: {
      tabs: ['partager', 'pdf'],
      options: { partager: ['qrcode', 'composition'] },
    },
    fiche: {
      tabs: ['partager'],
      options: { partager: ['social'] },
    },
  }

  it('est enregistré dans ADMIN_SCHEMAS (AC2)', () => {
    expect(schema).toBeDefined()
  })

  it('valide le schéma cible', () => {
    expect(schema.safeParse(valid).success).toBe(true)
  })

  it('valide le DÉFAUT servi par adminConfig (le défaut ne peut pas être invalide)', () => {
    expect(schema.safeParse(DEFAULT_SHARE_CONFIG).success).toBe(true)
  })

  it('accepte des tableaux VIDES — c\'est le seul moyen de tout couper', () => {
    const r = schema.safeParse({
      territoire: { tabs: [], options: { partager: [] } },
      fiche: { tabs: [], options: { partager: [] } },
    })
    expect(r.success).toBe(true)
  })

  it('rejette un id d\'onglet inconnu', () => {
    expect(schema.safeParse({
      ...valid,
      territoire: { ...valid.territoire, tabs: ['partager', 'presentation'] },
    }).success).toBe(false)
  })

  it('rejette le vocabulaire LEGACY (`partage`/`fiche`) — les deux vocabulaires ont fusionné (D7)', () => {
    expect(schema.safeParse({
      ...valid,
      territoire: { ...valid.territoire, tabs: ['partage'] },
    }).success).toBe(false)
    expect(schema.safeParse({
      ...valid,
      territoire: { ...valid.territoire, tabs: ['fiche'] },
    }).success).toBe(false)
  })

  it('rejette une option inconnue', () => {
    expect(schema.safeParse({
      ...valid,
      fiche: { ...valid.fiche, options: { partager: ['qrcode', 'inexistant'] } },
    }).success).toBe(false)
  })

  it('rejette un booléen à la place d\'un tableau (la forme legacy ne passe pas)', () => {
    expect(schema.safeParse({
      territoire: { tabs: { partage: true }, options: { partager: [] } },
      fiche: valid.fiche,
    }).success).toBe(false)
  })

  it('DÉDUPLIQUE les doublons en conservant la 1ʳᵉ occurrence (donc l\'ordre voulu)', () => {
    // La sémantique est celle d'un ENSEMBLE : un doublon n'est pas une faute de l'admin,
    // c'est un no-op. La dédup préserve l'ordre, qui est porteur de sens (AC7).
    const r = schema.safeParse({
      territoire: {
        tabs: ['donnees', 'partager', 'donnees'],
        options: { partager: ['social', 'qrcode', 'social'] },
      },
      fiche: valid.fiche,
    })
    expect(r.success).toBe(true)
    expect((r as { data: typeof valid }).data.territoire.tabs).toEqual(['donnees', 'partager'])
    expect((r as { data: typeof valid }).data.territoire.options.partager).toEqual(['social', 'qrcode'])
  })

  it('rejette une surface manquante (le writer poste toujours les deux)', () => {
    expect(schema.safeParse({ territoire: valid.territoire }).success).toBe(false)
  })

  it('est accepté par previewAdminConfigSchema, qui est `.strict()` (AC2)', () => {
    // Sans l'enregistrement dans ce schéma-là, un `?preview=` portant `share_config` serait
    // rejeté EN BLOC (`.strict()` refuse toute clé non listée), pas seulement ignoré.
    expect(previewAdminConfigSchema.safeParse({ share_config: valid }).success).toBe(true)
  })

  // ─── fiche.boutons (story backlog-fiche-actions-tete-reglables, AC4) ───
  it('fiche.boutons : absent accepté (une share_config écrite avant le champ reste valide)', () => {
    const r = schema.safeParse(valid)
    expect(r.success).toBe(true)
    expect((r as { data: { fiche: { boutons?: unknown } } }).data.fiche.boutons).toBeUndefined()
  })

  it('fiche.boutons : ids connus et tableau vide acceptés', () => {
    expect(schema.safeParse({ ...valid, fiche: { ...valid.fiche, boutons: ['telecharger', 'partager', 'lien'] } }).success).toBe(true)
    const vide = schema.safeParse({ ...valid, fiche: { ...valid.fiche, boutons: [] } })
    expect(vide.success).toBe(true)
    expect((vide as { data: { fiche: { boutons?: unknown } } }).data.fiche.boutons).toEqual([])
  })

  it('fiche.boutons : un id inconnu est rejeté (pdf, comparer)', () => {
    for (const id of ['pdf', 'comparer']) {
      expect(schema.safeParse({ ...valid, fiche: { ...valid.fiche, boutons: ['lien', id] } }).success).toBe(false)
    }
  })

  it('fiche.boutons : les doublons sont dédupliqués', () => {
    const r = schema.safeParse({ ...valid, fiche: { ...valid.fiche, boutons: ['lien', 'partager', 'lien'] } })
    expect(r.success).toBe(true)
    expect((r as { data: { fiche: { boutons?: unknown } } }).data.fiche.boutons).toEqual(['lien', 'partager'])
  })

  it('fiche.boutons : accepté par previewAdminConfigSchema (`.strict()`)', () => {
    expect(previewAdminConfigSchema.safeParse({
      share_config: { ...valid, fiche: { ...valid.fiche, boutons: ['lien'] } },
    }).success).toBe(true)
  })
})

// ─── betaFeaturesSchema (story 14-4) ─────────────────────────────────────────

describe('betaFeaturesSchema — features en beta (story 14-4)', () => {
  const schema = ADMIN_SCHEMAS['beta_features']

  it('est enregistré dans ADMIN_SCHEMAS', () => {
    expect(schema).toBeDefined()
  })

  it('accepte un payload vide (INV-E — instance vierge, aucun flag posé)', () => {
    expect(schema.safeParse({}).success).toBe(true)
  })

  it('accepte un payload PARTIEL (compat : version antérieure sans les flags ajoutés depuis)', () => {
    expect(schema.safeParse({ pdf: true }).success).toBe(true)
  })

  it('accepte les 3 flags booléens', () => {
    const r = schema.safeParse({ pdf: true, fiche_synthese: false, presentation: true })
    expect(r.success).toBe(true)
  })

  it('rejette un flag non-booléen (une string "true" n\'est jamais coercée)', () => {
    expect(schema.safeParse({ pdf: 'true' }).success).toBe(false)
  })

  it('rejette un flag numérique', () => {
    expect(schema.safeParse({ presentation: 1 }).success).toBe(false)
  })
})

// ─── featuresSchema.show_apropos_especes (backlog-apropos-especes-optionnel, T1) ───
//
// Sans cette entrée de schéma, le type compile mais le POST admin est rejeté (payload
// invalide côté `saveAdminSection`) : le champ n'atteint jamais la base et le toggle ne
// fait rien. C'est l'étape qu'on saute.

describe('featuresSchema.show_apropos_especes — panneau « À propos » de /especes', () => {
  const featuresSchema = ADMIN_SCHEMAS['features']
  const base = { share: true, download: false, comparison: false }

  it('accepte un payload SANS le champ (compat instances existantes)', () => {
    expect(featuresSchema.safeParse(base).success).toBe(true)
  })

  it('accepte et CONSERVE `false` (le champ n\'est pas strippé au parse)', () => {
    const r = featuresSchema.safeParse({ ...base, show_apropos_especes: false })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toMatchObject({ show_apropos_especes: false })
  })

  it('accepte et CONSERVE `true`', () => {
    const r = featuresSchema.safeParse({ ...base, show_apropos_especes: true })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toMatchObject({ show_apropos_especes: true })
  })

  it('rejette une valeur non booléenne', () => {
    expect(featuresSchema.safeParse({ ...base, show_apropos_especes: 'oui' }).success).toBe(false)
  })
})

// ─── especesFeatureOverridesSchema (backlog-apropos-especes-optionnel) ────────
//
// Ce schéma n'est pas qu'une validation de payload : ses clés sont INTERPOLÉES dans le path
// `jsonb_set` de `saveEspecesFeatureFlags`. Le `.strict()` est donc ce qui garantit qu'aucune
// entrée utilisateur arbitraire n'atteint le SQL — d'où le test de rejet ci-dessous, qui
// n'est pas un doublon du typage.

describe('especesFeatureOverridesSchema — composition du monde Espèces', () => {
  it('accepte `show_apropos_especes` booléen', () => {
    expect(especesFeatureOverridesSchema.safeParse({ show_apropos_especes: false }).success).toBe(true)
    expect(especesFeatureOverridesSchema.safeParse({ show_apropos_especes: true }).success).toBe(true)
  })

  it('REJETTE toute clé étrangère — le path SQL est construit depuis ces clés', () => {
    expect(especesFeatureOverridesSchema.safeParse({ show_header_kpis: false }).success).toBe(false)
    expect(especesFeatureOverridesSchema.safeParse({ share: true }).success).toBe(false)
    // Tentative d'évasion de path : doit être rejetée par `.strict()`, pas assainie.
    expect(
      especesFeatureOverridesSchema.safeParse({ 'a,b': true } as Record<string, boolean>).success,
    ).toBe(false)
  })

  it('rejette une valeur non booléenne', () => {
    expect(especesFeatureOverridesSchema.safeParse({ show_apropos_especes: 'oui' }).success).toBe(false)
    expect(especesFeatureOverridesSchema.safeParse({ show_apropos_especes: null }).success).toBe(false)
  })
})

// Story backlog-sommaire-14a (AC7) : l'écran n'écrit plus `order`, le schéma doit l'accepter absent.
describe('`stats_config[].order` est optionnel et déprécié', () => {
  const item = { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true }

  it('un item sans `order` passe ; un `order` historique reste lisible', () => {
    expect(ADMIN_SCHEMAS['stats_config'].safeParse([item]).success).toBe(true)
    expect(ADMIN_SCHEMAS['stats_config'].safeParse([{ ...item, order: 3 }]).success).toBe(true)
  })

  it('un `visu_config` sans `order` passe', () => {
    expect(ADMIN_SCHEMAS['visu_config'].safeParse({ hidden: { 'fiche.kpi': true } }).success).toBe(true)
  })
})
