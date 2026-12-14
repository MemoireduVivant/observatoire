// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `ficheChartHost` (story 19-1, T3 — ADR-19-01).
 * Vanilla (jamais de hook/useAppStore), capabilities ∩ flags, stubs null, onError undefined.
 */
import { describe, it, expect, afterEach } from 'vitest'
import {
  ficheChartHost,
  ficheChartTarget,
  resolveFichePresentationKind,
  buildFicheExportIdentity,
  ficheContexteTable,
} from '../ficheChartHost'
import { createFicheStore } from '@/store/ficheStore'
import type { ChartActionTarget } from '@/lib/charts/ChartHost'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'

const SUBJECT = { primaire: 'Rana temporaria', secondaire: 'espèce' }

function chartTarget(over: Partial<ChartActionTarget> = {}): ChartActionTarget {
  return { statKey: 'pheno', label: 'Phénologie', kind: 'chart', ...over }
}

describe('ficheChartHost — fil 1 (getFilterSnapshot vanilla)', () => {
  it('lit store.getState().filters AU MOMENT de l\'appel (pas capturé au montage)', () => {
    const store = createFicheStore({ filters: { temporal: null, geographic: null } })
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT)

    // état initial
    expect(host.getFilterSnapshot()).toMatchObject({ temporal: null, geographic: null })

    // mutation du store APRÈS construction du host → le snapshot reflète la nouvelle valeur
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    const snap = host.getFilterSnapshot() as { temporal: number | number[] | null }
    expect(snap.temporal).not.toBeNull()
    expect(([] as number[]).concat(snap.temporal as number[])).toContain(6)
  })
})

describe('ficheChartHost — capabilities = deriveCapabilities ∩ flagFiche', () => {
  it('kind=chart, flags par défaut (DEFAULT_FICHE) ⇒ png/embed OFF retirés, info/fullscreen gardés', () => {
    const store = createFicheStore()
    // features vide → DEFAULT_FICHE : info/fullscreen/table ON, png/embed OFF
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT)
    // dérivé chart = info, fullscreen, png, embed ; ∩ flags → png/embed retirés
    expect(host.capabilities).toEqual(['info', 'fullscreen'])
  })

  it('un flag fiche ON (embed) ré-introduit la capacité dérivée correspondante', () => {
    const store = createFicheStore()
    const features: FicheFlagFeatures = { fiche: { chart_embed: true } }
    const host = ficheChartHost(store, chartTarget(), features, SUBJECT)
    expect(host.capabilities).toContain('embed')
    expect(host.capabilities).toContain('info')
    expect(host.capabilities).toContain('fullscreen')
    expect(host.capabilities).not.toContain('png') // png reste OFF
  })

  it('kind=kpi ⇒ seulement info (et info ON par défaut)', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget({ kind: 'kpi' }), {}, SUBJECT)
    expect(host.capabilities).toEqual(['info'])
  })

  it('un flag global chart_info=false retire info même pour un kpi', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget({ kind: 'kpi' }), { chart_info: false }, SUBJECT)
    expect(host.capabilities).toEqual([])
  })
})

describe('ficheChartHost — stubs honnêtes + onError absent', () => {
  it('buildTableData null sans 6ᵉ arg ; buildEmbedUrl null (19-5) ; resolveInfoText null sans infoText', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT)
    expect(host.buildTableData()).toBeNull()
    expect(host.buildEmbedUrl()).toBeNull()
    // Sans 5ᵉ argument (infoText), resolveInfoText reste null (option Info non rendue).
    expect(host.resolveInfoText()).toBeNull()
  })

  it('buildTableData retourne la tableData injectée en 6ᵉ argument (story 19-3)', () => {
    const store = createFicheStore()
    const td = { headers: ['Mois', 'Observations'], rows: [['Janvier', 3]] as (string | number)[][] }
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT, null, td)
    expect(host.buildTableData()).toEqual(td)
  })

  it('capabilities incluent table quand presentationFamily projetable ∧ flag table ON (DEFAULT_FICHE)', () => {
    const store = createFicheStore()
    // chart + presentationKind projetable (bar) → deriveCapabilities ajoute table ; DEFAULT_FICHE.table=true.
    const host = ficheChartHost(store, chartTarget({ presentationKind: 'bar' }), {}, SUBJECT)
    expect(host.capabilities).toContain('table')
  })

  it('flag fiche chart_table=false retire table même si la famille est projetable', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget({ presentationKind: 'bar' }), { fiche: { chart_table: false } }, SUBJECT)
    expect(host.capabilities).not.toContain('table')
  })

  it('onError est undefined (pas de canal de toast côté fiche)', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT)
    expect(host.onError).toBeUndefined()
  })

  it('getSubjectLabel retourne { primaire, secondaire } du taxon', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT)
    expect(host.getSubjectLabel()).toEqual({ primaire: 'Rana temporaria', secondaire: 'espèce' })
  })
})

describe('ficheChartHost — resolveInfoText servi (story 19-2, AC19)', () => {
  it('retourne le texte fourni en 5ᵉ argument', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT, 'Méthode du graphique.')
    expect(host.resolveInfoText()).toBe('Méthode du graphique.')
  })

  it('infoText null ⇒ resolveInfoText null (option Info non rendue)', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT, null)
    expect(host.resolveInfoText()).toBeNull()
  })

  it('le 5ᵉ argument ne change NI capabilities NI les stubs table/embed', () => {
    const store = createFicheStore()
    const host = ficheChartHost(store, chartTarget(), {}, SUBJECT, 'texte')
    expect(host.capabilities).toEqual(['info', 'fullscreen'])
    expect(host.buildTableData()).toBeNull()
    expect(host.buildEmbedUrl()).toBeNull()
  })
})

describe('ficheChartTarget — projection key → ChartActionTarget (story 19-2/19-3)', () => {
  it('clé PROMUE territoire : kind via STATS_REGISTRY, label via ficheVisuLabel, presentationKind RÉSOLU (19-3)', () => {
    const target = ficheChartTarget('phenologie')
    expect(target).toEqual({
      statKey: 'phenologie',
      label: 'Phénologie',
      kind: 'chart',
      presentationKind: 'line', // PhenoLine → 'line' (story 19-3)
    })
  })

  it('clé FICHE-NATIVE analytique : kind via FICHE_VISU_REGISTRY + presentationKind explicite', () => {
    const target = ficheChartTarget('fiche.accumulationObs')
    expect(target.kind).toBe('chart')
    expect(target.presentationKind).toBe('line')
  })

  it('clé FICHE-NATIVE sans famille (fiche.kpi) : presentationKind undefined (pas de table)', () => {
    const target = ficheChartTarget('fiche.kpi')
    expect(target.kind).toBe('kpi')
    expect(target.label).toBe('Chiffres clés')
    expect(target.presentationKind).toBeUndefined()
  })

  it('aucun capabilitiesOverride dans la projection', () => {
    expect('capabilitiesOverride' in ficheChartTarget('phenologie')).toBe(false)
  })
})

describe('resolveFichePresentationKind — résolveur famille (story 19-3, AC8)', () => {
  it('clé promue via component (sankeyGroupesStatuts → sankey)', () => {
    expect(resolveFichePresentationKind('sankeyGroupesStatuts')).toBe('sankey')
  })
  it('clé promue waffleStatuts → waffle ; treemapTaxo → treemap ; statutsReglementaires → treemap', () => {
    expect(resolveFichePresentationKind('waffleStatuts')).toBe('waffle')
    expect(resolveFichePresentationKind('treemapTaxo')).toBe('treemap')
    expect(resolveFichePresentationKind('statutsReglementaires')).toBe('treemap')
  })
  it('clé fiche-native explicite (fiche.accumulationObs → line)', () => {
    expect(resolveFichePresentationKind('fiche.accumulationObs')).toBe('line')
  })
  it('clé sans famille (fiche.statutsDetail / fiche.map / inconnue) ⇒ undefined', () => {
    expect(resolveFichePresentationKind('fiche.statutsDetail')).toBeUndefined()
    expect(resolveFichePresentationKind('fiche.map')).toBeUndefined()
    expect(resolveFichePresentationKind('cle-inexistante')).toBeUndefined()
  })
})

describe('buildFicheExportIdentity — identité d\'export PNG (story 19-4, AC11-14)', () => {
  const savedBaseUrl = process.env.NEXT_PUBLIC_BASE_URL
  afterEach(() => {
    if (savedBaseUrl === undefined) delete process.env.NEXT_PUBLIC_BASE_URL
    else process.env.NEXT_PUBLIC_BASE_URL = savedBaseUrl
  })

  it('espèce : ficheUrl = base + /espece/{cd_ref}, nbObs, période min/max, orgName dérivé', () => {
    process.env.NEXT_PUBLIC_BASE_URL = 'https://aura.exemple.org'
    const id = buildFicheExportIdentity({
      nomScientifique: 'Lutra lutra',
      nomVernaculaire: 'Loutre',
      nbObs: 800,
      annees: [2008, 2024, 2015],
      path: '/espece/60630',
      orgName: 'Observatoire AuRA',
      currentYear: 2026,
    })
    expect(id.ficheUrl).toBe('https://aura.exemple.org/espece/60630')
    expect(id.nbObs).toBe(800)
    expect(id.periodeDebut).toBe(2008)
    expect(id.periodeFin).toBe(2024)
    expect(id.orgName).toBe('Observatoire AuRA')
    expect(id.nomVernaculaire).toBe('Loutre')
  })

  it('taxon : path /taxon/{rang}/{cd_ref} préservé ; vernaculaire null ⇒ undefined', () => {
    process.env.NEXT_PUBLIC_BASE_URL = 'https://aura.exemple.org'
    const id = buildFicheExportIdentity({
      nomScientifique: 'Mammalia',
      nomVernaculaire: null,
      nbObs: 12000,
      annees: [2024],
      path: '/taxon/classe/40804',
      orgName: 'Observatoire AuRA',
      currentYear: 2026,
    })
    expect(id.ficheUrl).toBe('https://aura.exemple.org/taxon/classe/40804')
    expect(id.nomVernaculaire).toBeUndefined()
    // période simple (un seul millésime) : début == fin.
    expect(id.periodeDebut).toBe(2024)
    expect(id.periodeFin).toBe(2024)
  })

  it('orgName absent ⇒ fallback GENERIC_PRODUCT_NAME (jamais une marque de tenant)', () => {
    const id = buildFicheExportIdentity({
      nomScientifique: 'Lutra lutra',
      nbObs: 1,
      annees: [],
      path: '/espece/60630',
      orgName: null,
      currentYear: 2026,
    })
    expect(id.orgName).toBe('Mon Observatoire')
    // aucune année ⇒ fallback currentYear pour début ET fin.
    expect(id.periodeDebut).toBe(2026)
    expect(id.periodeFin).toBe(2026)
  })

  it('base URL absente ⇒ fallback GENERIC_PRODUCT_URL', () => {
    delete process.env.NEXT_PUBLIC_BASE_URL
    const id = buildFicheExportIdentity({
      nomScientifique: 'Lutra lutra',
      nbObs: 1,
      annees: [2020, 2021],
      path: '/espece/60630',
      currentYear: 2026,
    })
    expect(id.ficheUrl).toBe('https://memoireduvivant.com/espece/60630')
  })
})

describe('ficheContexteTable (story backlog-vue-tableau-1, D1-4)', () => {
  it('clé promue projetée ⇒ contexte du descripteur (mesure, dimension)', () => {
    expect(ficheContexteTable('phenologie')).toEqual({ mesure: 'nb_obs' })
    expect(ficheContexteTable('listesRouges')).toEqual({ mesure: 'nb_especes', dimension: 'Catégorie UICN' })
    expect(ficheContexteTable('effortRichesse')).toEqual({ mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'] })
  })

  it('clé native projetée ⇒ contexte de son entrée', () => {
    expect(ficheContexteTable('fiche.accumulationObs')).toEqual({ mesure: 'nb_obs' })
  })

  it('descripteur non projeté ou clé inconnue ⇒ undefined', () => {
    expect(ficheContexteTable('fiche.map')).toBeUndefined()
    expect(ficheContexteTable('fiche.especes')).toBeUndefined()
    expect(ficheContexteTable('cleInconnue')).toBeUndefined()
  })
})
