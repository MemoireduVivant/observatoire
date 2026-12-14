// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de `check-tenant.ts` — story 22-6 (Epic 22).
 *
 * ⚠️ FIXTURES NON-PROPRES OBLIGATOIRES (Task 7). Leçon coûteuse de 22-5 : une fixture
 * propre ne prouve RIEN sur une base réelle. Chaque contrôle est donc éprouvé sur son
 * état sale : table présente mais VIDE, table absente (`42P01`), couverture à `0`,
 * `HEALTH_EXPECTED_VMS` vide / syntaxiquement invalide, `admin_config` absente,
 * `MAX(an_obs)` `null`.
 *
 * ⚠️ `now` est INJECTÉ partout (fraîcheur, ANALYZE) : un test de fraîcheur qui lit
 * l'horloge système pourrit tout seul au changement d'année — exactement la panne
 * silencieuse que le contrôle 3 est censé détecter.
 */
import { describe, it, expect } from 'vitest'
import {
  ANALYZE_WARN_DAYS,
  COVERAGE_WARN_THRESHOLD,
  ENRICHMENT_TABLES,
  PHOTOS_NC_PHRASE,
  SEUIL_ARBITRAIRE_NOTE,
  TERRITOIRE_VM,
  buildCdRefOrphelinsSql,
  exitCodeFor,
  formatSection,
  parseExpectedVms,
  verdictAdminConfig,
  verdictCdRef,
  verdictEnrichment,
  verdictFreshness,
  verdictHealthVms,
} from '../check-tenant'

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle 1 — enrichissement présent ET non vide
// ─────────────────────────────────────────────────────────────────────────────

describe('verdictEnrichment — le seul échec 100 % muet du produit', () => {
  const base = { table: 'taxon_media', present: true, rows: 9000, covered: 9000, catalogue: 9549 }

  it('table ABSENTE (42P01) → ✖', () => {
    const v = verdictEnrichment({ ...base, present: false, rows: null, covered: null })
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/absente/i)
  })

  it('table PRÉSENTE mais VIDE (0 ligne) → ✖ — le cas que le fallback gracieux rend invisible', () => {
    const v = verdictEnrichment({ ...base, rows: 0, covered: 0 })
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/vide/i)
  })

  it('couverture à 0 alors que la table a des lignes → ✖ (aucun cd_ref du catalogue couvert)', () => {
    // Cas réel : seed lancé sur une AUTRE instance / un autre catalogue.
    const v = verdictEnrichment({ ...base, rows: 1200, covered: 0 })
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/0 %/)
  })

  it('couverture sous le seuil → ⚠ ET la sortie déclare le seuil ARBITRAIRE', () => {
    const v = verdictEnrichment({ ...base, covered: 1000, catalogue: 9549 })
    expect(v.level).toBe('warn')
    expect(v.detail).toContain(SEUIL_ARBITRAIRE_NOTE)
  })

  it('couverture au-dessus du seuil → ✔', () => {
    const v = verdictEnrichment({ ...base, covered: 9000, catalogue: 9549 })
    expect(v.level).toBe('ok')
  })

  it('exactement au seuil → ✔ (le seuil n’est pas un piège de bord)', () => {
    const v = verdictEnrichment({ ...base, covered: 50, catalogue: 100 })
    expect(COVERAGE_WARN_THRESHOLD).toBe(0.5)
    expect(v.level).toBe('ok')
  })

  it('catalogue ABSENT ou vide → ⚠ « non mesurable », jamais un faux ✔ ni un faux 0 %', () => {
    const absent = verdictEnrichment({ ...base, catalogue: null, covered: null })
    expect(absent.level).toBe('warn')
    expect(absent.detail).toMatch(/non mesurable/i)

    const vide = verdictEnrichment({ ...base, catalogue: 0, covered: 0 })
    expect(vide.level).toBe('warn')
    expect(vide.detail).toMatch(/non mesurable/i)
  })

  it('table présente mais ILLISIBLE (droits, erreur) → ✖, pas un ✔ par défaut', () => {
    const v = verdictEnrichment({ ...base, rows: null, covered: null })
    expect(v.level).toBe('fail')
  })

  it('les 3 tables d’enrichissement du produit sont couvertes', () => {
    expect([...ENRICHMENT_TABLES]).toEqual(['taxon_media', 'taxon_repartition', 'taxon_descriptions'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle 2 — HEALTH_EXPECTED_VMS ↔ réalité
// ─────────────────────────────────────────────────────────────────────────────

describe('parseExpectedVms — miroir EXACT de getExpectedVms (health/route.ts)', () => {
  it('absent → les 7 VMs historiques, marqué « défaut »', () => {
    const r = parseExpectedVms(undefined)
    expect(r.defaulted).toBe(true)
    expect(r.keys).toHaveLength(7)
  })

  it('chaîne VIDE → défaut 7 VMs (et pas « zéro VM attendue »)', () => {
    expect(parseExpectedVms('   ').keys).toHaveLength(7)
    expect(parseExpectedVms('').defaulted).toBe(true)
  })

  it('CSV Couesnon → exactement com/epci/mailles', () => {
    const r = parseExpectedVms('com,epci,mailles')
    expect(r.keys).toEqual(['com', 'epci', 'mailles'])
    expect(r.defaulted).toBe(false)
  })

  it('CSV syntaxiquement invalide (aucune clé connue) → repli sur les 7, comme la route', () => {
    const r = parseExpectedVms('foo,bar')
    expect(r.keys).toHaveLength(7)
    expect(r.defaulted).toBe(true)
  })

  it('espaces et clés inconnues mêlées → filtre sans planter', () => {
    expect(parseExpectedVms(' com , nope , mailles ').keys).toEqual(['com', 'mailles'])
  })
})

describe('verdictHealthVms — divergence dans LES DEUX sens', () => {
  const toutes = Object.values(TERRITOIRE_VM)

  it('VM attendue ABSENTE → ✖ + mention explicite du restart-loop Coolify', () => {
    const v = verdictHealthVms(['com', 'epci', 'mailles'], ['observatoire_commune'])
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/restart/i)
    expect(v.detail).toMatch(/observatoire_epci/)
  })

  it('VM présente NON DÉCLARÉE → ⚠ (non surveillée), pas ✖', () => {
    const v = verdictHealthVms(['com'], ['observatoire_commune', 'observatoire_epci'])
    expect(v.level).toBe('warn')
    expect(v.detail).toMatch(/observatoire_epci/)
  })

  it('cohérence parfaite → ✔', () => {
    expect(verdictHealthVms(['com', 'epci'], ['observatoire_commune', 'observatoire_epci']).level).toBe('ok')
  })

  it('le ✔ compte les matviews RÉELLEMENT vues, pas le nombre de clés recopié', () => {
    // pnr + rnn = 2 clés pour 1 matview. Un « 2 attendues, 2 présentes » recopié serait une
    // tautologie déguisée en mesure — le défaut que 22-5 a corrigé six fois.
    const v = verdictHealthVms(['pnr', 'rnn'], ['observatoire_protection'])
    expect(v.level).toBe('ok')
    expect(v.detail).toMatch(/2 clé\(s\) attendue\(s\) → 1 matview/)
  })

  it('les VMs AGRÉGATS ne sont JAMAIS signalées non déclarées (moitié 2 d’INV-005)', () => {
    // Les ajouter à HEALTH_EXPECTED_VMS ferait boucler Coolify : leur absence de la
    // liste est VOULUE. Ce script ne doit pas contredire INV-005 depuis l'extérieur.
    const v = verdictHealthVms(['com'], [
      'observatoire_commune',
      'observatoire_taxon_rangs',
      'home_commune_stats',
      'observatoire_taxon_especes',
      'observatoire_espece_temporel',
      'observatoire_taxon_temporel_distinct',
      'calendrier_densite',
      'taxref_species_map',
      'home_global_stats',
      'territoire_stats_summary',
      'geom_simplified',
      'observatoire_especes_catalogue',
    ])
    expect(v.level).toBe('ok')
  })

  it('observatoire_protection est PARTAGÉE pnr/rnn : déclarer pnr seul ne la rend pas « non déclarée »', () => {
    const v = verdictHealthVms(['pnr'], ['observatoire_protection'])
    expect(v.level).toBe('ok')
  })

  it('observatoire_protection présente et NI pnr NI rnn déclarés → ⚠', () => {
    const v = verdictHealthVms(['com'], ['observatoire_commune', 'observatoire_protection'])
    expect(v.level).toBe('warn')
    expect(v.detail).toMatch(/observatoire_protection/)
  })

  it('aucune matview du tout → ✖ sur toutes les attendues', () => {
    const v = verdictHealthVms(['com', 'epci', 'mailles'], [])
    expect(v.level).toBe('fail')
  })

  it('absence ET non-déclarée en même temps → ✖ prime (le ✖ ne peut pas être noyé par un ⚠)', () => {
    const v = verdictHealthVms(['com', 'epci'], ['observatoire_epci', 'observatoire_mailles'])
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/observatoire_commune/)
    expect(v.detail).toMatch(/observatoire_mailles/)
  })

  it('la table de mapping couvre les 7 clés territoire', () => {
    expect(Object.keys(TERRITOIRE_VM)).toHaveLength(7)
    expect(new Set(toutes).size).toBe(6) // pnr + rnn partagent observatoire_protection
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle 3 — fraîcheur
// ─────────────────────────────────────────────────────────────────────────────

describe('verdictFreshness — une VM périmée ment avec aplomb', () => {
  const now = new Date('2026-07-21T10:00:00Z')
  const recent = new Date('2026-07-01T10:00:00Z')

  it('an_obs courant + ANALYZE récent → ✔', () => {
    const v = verdictFreshness({ vm: 'observatoire_commune', maxAnObs: 2026, lastAnalyze: recent }, now)
    expect(v.level).toBe('ok')
  })

  it('MAX(an_obs) NULL (VM vide) → ⚠ « indéterminé », jamais un ✔ ni un 0', () => {
    const v = verdictFreshness({ vm: 'observatoire_epci', maxAnObs: null, lastAnalyze: recent }, now)
    expect(v.level).toBe('warn')
    expect(v.detail).toMatch(/indéterminé/i)
  })

  it('MAX(an_obs) = année − 1 → ✔ (tolérance d’un an, une base se met à jour en différé)', () => {
    expect(verdictFreshness({ vm: 'v', maxAnObs: 2025, lastAnalyze: recent }, now).level).toBe('ok')
  })

  it('MAX(an_obs) = année − 2 → ⚠', () => {
    const v = verdictFreshness({ vm: 'v', maxAnObs: 2024, lastAnalyze: recent }, now)
    expect(v.level).toBe('warn')
    expect(v.detail).toMatch(/2024/)
  })

  it('aucun ANALYZE enregistré → ⚠', () => {
    const v = verdictFreshness({ vm: 'v', maxAnObs: 2026, lastAnalyze: null }, now)
    expect(v.level).toBe('warn')
    expect(v.detail).toMatch(/ANALYZE/)
  })

  it('ANALYZE au-delà du TTL → ⚠ avec le nombre de jours', () => {
    const vieux = new Date('2026-01-01T10:00:00Z') // ~201 j
    const v = verdictFreshness({ vm: 'v', maxAnObs: 2026, lastAnalyze: vieux }, now)
    expect(v.level).toBe('warn')
    expect(ANALYZE_WARN_DAYS).toBe(90)
    expect(v.detail).toMatch(/20[01]\s?j/)
  })

  it('la fraîcheur ne produit JAMAIS de ✖ (elle informe, elle ne bloque pas)', () => {
    const pire = verdictFreshness({ vm: 'v', maxAnObs: null, lastAnalyze: null }, now)
    expect(pire.level).toBe('warn')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle 4 — admin_config
// ─────────────────────────────────────────────────────────────────────────────

describe('verdictAdminConfig — le risque est JURIDIQUE, pas technique', () => {
  it('table admin_config ABSENTE (42P01) → ✖ unique (instance non bootstrapée)', () => {
    const vs = verdictAdminConfig({ tableState: 'absent', enrichmentConfig: null, territoriesConfig: null })
    expect(vs).toHaveLength(1)
    expect(vs[0].level).toBe('fail')
    expect(vs[0].detail).toMatch(/absente/i)
  })

  it('table admin_config ILLISIBLE → ✖ qui dit « non exécuté », JAMAIS « absente »', () => {
    // Une erreur de droits ou un timeout ne prouve pas qu'une instance n'est pas bootstrapée.
    // Rendre « absente » ici serait mentir dans le sens alarmiste, et faire échouer (exit 1)
    // un bootstrap sain sur un hoquet de connexion.
    const vs = verdictAdminConfig({ tableState: 'unreadable', enrichmentConfig: null, territoriesConfig: null })
    expect(vs).toHaveLength(1)
    expect(vs[0].level).toBe('fail')
    expect(vs[0].detail).toMatch(/illisible/i)
    expect(vs[0].detail).not.toMatch(/non bootstrapée/i)
  })

  it('photos_nc_allowed ABSENT → ⚠ avec la phrase EXACTE de la story', () => {
    const vs = verdictAdminConfig({ tableState: 'present', enrichmentConfig: null, territoriesConfig: [{ key: 'com' }] })
    const nc = vs.find((v) => v.label.includes('photos_nc_allowed'))!
    expect(nc.level).toBe('warn')
    expect(nc.detail).toContain(PHOTOS_NC_PHRASE)
  })

  it('photos_nc_allowed null → ⚠ (null ⇒ true, cf. getPhotosNcAllowed)', () => {
    const vs = verdictAdminConfig({
      tableState: 'present',
      enrichmentConfig: { photos_nc_allowed: null },
      territoriesConfig: [{ key: 'com' }],
    })
    expect(vs.find((v) => v.label.includes('photos_nc_allowed'))!.level).toBe('warn')
  })

  it('photos_nc_allowed = true EXPLICITE → ⚠ aussi (l’anomalie est contextuelle, pas syntaxique)', () => {
    const vs = verdictAdminConfig({
      tableState: 'present',
      enrichmentConfig: { photos_nc_allowed: true },
      territoriesConfig: [{ key: 'com' }],
    })
    expect(vs.find((v) => v.label.includes('photos_nc_allowed'))!.level).toBe('warn')
  })

  it('photos_nc_allowed = false → ✔ (instance revendue, licences commerciales seules)', () => {
    const vs = verdictAdminConfig({
      tableState: 'present',
      enrichmentConfig: { photos_nc_allowed: false },
      territoriesConfig: [{ key: 'com' }],
    })
    expect(vs.find((v) => v.label.includes('photos_nc_allowed'))!.level).toBe('ok')
  })

  it('territories_config absent / vide / non-tableau → ⚠, jamais ✖', () => {
    for (const tc of [null, [], {} as unknown, 'nope' as unknown]) {
      const vs = verdictAdminConfig({ tableState: 'present', enrichmentConfig: { photos_nc_allowed: false }, territoriesConfig: tc })
      expect(vs.find((v) => v.label.includes('territories_config'))!.level).toBe('warn')
    }
  })

  it('territories_config renseigné → ✔ + compte des types activés', () => {
    const vs = verdictAdminConfig({
      tableState: 'present',
      enrichmentConfig: { photos_nc_allowed: false },
      territoriesConfig: [{ key: 'com', enabled: true }, { key: 'znieff', enabled: false }],
    })
    const tc = vs.find((v) => v.label.includes('territories_config'))!
    expect(tc.level).toBe('ok')
    expect(tc.detail).toMatch(/1\s*\/\s*2/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Sortie et code de sortie
// ─────────────────────────────────────────────────────────────────────────────

describe('exitCodeFor — ✖ échoue, ⚠ informe', () => {
  const v = (level: 'ok' | 'warn' | 'fail') => ({ level, label: 'x', detail: 'y' }) as const

  it('aucun verdict → 0 (rien à reprocher, pas d’échec inventé)', () => {
    expect(exitCodeFor([])).toBe(0)
  })
  it('que des ✔ → 0', () => {
    expect(exitCodeFor([v('ok'), v('ok')])).toBe(0)
  })
  it('des ⚠ sans ✖ → 0 (un ⚠ informe, il ne fait pas échouer un bootstrap)', () => {
    expect(exitCodeFor([v('ok'), v('warn'), v('warn')])).toBe(0)
  })
  it('un seul ✖ → 1', () => {
    expect(exitCodeFor([v('ok'), v('warn'), v('fail')])).toBe(1)
  })
})

describe('formatSection — sortie TEXTE, verdict en tête, chiffre systématique', () => {
  it('rend un sigil par verdict et n’émet AUCUN JSON', () => {
    const out = formatSection('Contrôle 1 — enrichissement', [
      { level: 'ok', label: 'taxon_media', detail: '9 000 lignes, couverture 94 %' },
      { level: 'fail', label: 'taxon_repartition', detail: 'ABSENTE (42P01)' },
    ])
    expect(out).toContain('✔')
    expect(out).toContain('✖')
    expect(out).toContain('taxon_repartition')
    expect(() => JSON.parse(out)).toThrow()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle 5 — cohérence cd_ref des tables d'enrichissement (story backlog-instances-gbif-6,
// AC11). Précédent : taxon_facts livré avec 8 cd_ref faux sur 30, parce que devinés.
// ─────────────────────────────────────────────────────────────────────────────

describe('buildCdRefOrphelinsSql — cd_ref qui ne sont pas un taxon valide TaxRef', () => {
  const sql = buildCdRefOrphelinsSql('web.taxon_descriptions')

  it('compte les cd_ref DISTINCTS de toute la table (supra comprises : aucun filtre de rang)', () => {
    expect(sql).toMatch(/SELECT COUNT\(DISTINCT x\.cd_ref\) AS n\s+FROM web\.taxon_descriptions x/)
    expect(sql).not.toContain('rang')
  })

  it('orphelin = absent de taxonomie.taxref OU pointant sur un non-valide (cd_nom <> cd_ref)', () => {
    expect(sql).toContain('NOT EXISTS')
    expect(sql).toContain('FROM taxonomie.taxref t')
    expect(sql).toContain('t.cd_nom = x.cd_ref')
    expect(sql).toContain('t.cd_nom = t.cd_ref')
  })

  it('la table suit le schéma passé (multi-tenant)', () => {
    expect(buildCdRefOrphelinsSql('mdv.taxon_media')).toContain('FROM mdv.taxon_media x')
  })
})

describe('verdictCdRef', () => {
  it('0 orphelin → ✔', () => {
    expect(verdictCdRef('taxon_media', 0).level).toBe('ok')
  })
  it('> 0 → ✖ (un cd_ref faux sert la photo d’un autre taxon, sans message)', () => {
    const v = verdictCdRef('taxon_media', 3)
    expect(v.level).toBe('fail')
    expect(v.detail).toContain('3')
  })
  it('illisible (null) → ✖ non mesuré, jamais assimilé à 0', () => {
    const v = verdictCdRef('taxon_media', null)
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/NON MESUR/)
  })
  it('taxonomie.taxref absente → ✖ non mesuré, jamais « table absente » (revue A6)', () => {
    const v = verdictCdRef('taxon_media', 'taxref-absente')
    expect(v.level).toBe('fail')
    expect(v.detail).toMatch(/NON MESUR/)
    expect(v.detail).toContain('taxonomie.taxref')
  })
  it('table absente → ⚠ rien à vérifier (l’absence est déjà un ✖ du contrôle 1)', () => {
    const v = verdictCdRef('taxon_media', 'absente')
    expect(v.level).toBe('warn')
    expect(v.detail).toContain('contrôle 1')
  })
})

describe('parseExpectedVms : types de la base (story backlog-territoires-5, D5-7)', () => {
  it('`zonage:<id_type>` attendu, sur la VM générique ; non préfixé ou mal formé : ignoré', () => {
    expect(parseExpectedVms('com,zonage:m5').keys).toEqual(['com', 'm5'])
    expect(parseExpectedVms('m5,zonage:M5,zonage:').keys).toHaveLength(7)
    expect(parseExpectedVms('zonage:com,mailles').keys).toEqual(['mailles'])
  })

  it('verdict : un type de la base attendu sans VM générique est une absence bloquante', () => {
    const v = verdictHealthVms(['com', 'm5'], ['observatoire_commune'])
    expect(v.level).toBe('fail')
    expect(v.detail).toContain('m5 → observatoire_zonage')
    expect(verdictHealthVms(['com', 'm5'], ['observatoire_commune', 'observatoire_zonage']).level).toBe('ok')
  })
})
