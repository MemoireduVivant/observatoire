// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — une section de fiche n'apparaît que là où elle a quelque chose à montrer (story
 * `backlog-sommaire-7-disponibilite-section-fiche`, AC1 à AC10).
 *
 * ⚠️ L'oracle des clés rendables est calculé ICI depuis `ficheGetAdminOrder` et `ficheKpiEpingle`,
 * jamais depuis `clesRendablesDuContexte` : sinon la batterie comparerait le module à lui-même. La
 * fenêtre de rang de l'oracle est écrite par indices de `TAXON_RANGS_SUPRA`, sans `passesSeuilRang`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  CONTEXTES_FICHE_ROUTABLES,
  clesRendablesDuContexte,
  clesPilotablesDuContexte,
  sectionDisponible,
  clesDesSectionsIndisponibles,
  contextesOuSectionInvisible,
  filtrerGroupesDisponibles,
  type ContexteFiche,
} from '../sectionDisponibilite'
import {
  ficheAdminEditorOrder,
  ficheAnalyticalKeys,
  ficheGetAdminOrder,
  ficheKpiEpingle,
  ficheRenderableDefaultOrder,
  ficheRenderableVisus,
  disponibiliteAuthorizes,
  passesRangThresholdGate,
  passesSeuilRang,
  FICHE_KPI_KEY,
} from '../ficheVisibility'
import { TAXON_RANGS_SUPRA, type RangSeuilSens, type TaxonRangSupra } from '@/lib/taxonRang'
import { EDITORIAL_ORDER } from '@/lib/fiches/registry'
import type { Disponibilite, AdminVisuConfig } from '../toggleableVisu'
import type { KpiPlacement } from '@/lib/kpiPlacement'
import type { Bloc, BlocSectionEspece, BlocSectionTerritoire } from '@/lib/layoutConfig'
import { ordonnerPourAffichage, type GroupeAffiche } from '@/lib/charts/ordonnerPourAffichage'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

// ─── Outils ──────────────────────────────────────────────────────────────────

const rangDe = (ctx: ContexteFiche): TaxonRangSupra | null => (ctx.contexte === 'taxon' ? ctx.rang : null)
const nomDe = (ctx: ContexteFiche) => (ctx.contexte === 'taxon' ? `taxon ${ctx.rang}` : 'espece')
const espece: ContexteFiche = { contexte: 'espece' }
const taxon = (rang: TaxonRangSupra): ContexteFiche => ({ contexte: 'taxon', rang })

let seq = 0
const section = (cles: string[], champs: Partial<BlocSectionEspece> = {}): BlocSectionEspece => ({
  type: 'section',
  id: `sec-test${String(seq++).padStart(4, '0')}`,
  titre: `Section ${seq}`,
  blocs: cles.map((cle) => ({ type: 'stat', cle })),
  ...champs,
})

/** Oracle indépendant : `ficheGetAdminOrder`, moins le KPI s'il est épinglé dans CE contexte. */
function oracleRendables(ctx: ContexteFiche, cfg: AdminVisuConfig = {}, placement: KpiPlacement = 'flux'): Set<string> {
  const rang = rangDe(ctx)
  const cles = new Set(ficheGetAdminOrder(ctx.contexte, cfg, ordreHistoriqueFiche(cfg), rang))
  if (ficheKpiEpingle(placement, cfg, rang)) cles.delete(FICHE_KPI_KEY)
  return cles
}

/** Oracle de la restriction déclarée, par indices (jamais `passesSeuilRang` ni `passesRangWindow`). */
function oracleDeclare(s: BlocSectionEspece, ctx: ContexteFiche): boolean {
  const dispo = s.disponibilite ?? 'both'
  if (dispo !== 'both' && dispo !== ctx.contexte) return false
  const rang = rangDe(ctx)
  if (rang === null || !s.min_rang) return true
  const i = TAXON_RANGS_SUPRA.indexOf(rang)
  const seuil = TAXON_RANGS_SUPRA.indexOf(s.min_rang)
  return s.min_rang_sens === 'bas' ? i >= seuil : i <= seuil
}

const oracleDerive = (s: BlocSectionEspece, rendables: Set<string>) => s.blocs.some((b) => rendables.has(b.cle))

const ctxAttendu = (ctx: ContexteFiche) => (ctx.contexte === 'taxon' ? { contexte: 'taxon', rang: ctx.rang } : { contexte: 'espece' })

// ─── AC1 ─────────────────────────────────────────────────────────────────────

describe('CONTEXTES_FICHE_ROUTABLES (AC1)', () => {
  it("l'espèce, puis un contexte taxon par rang de TAXON_RANGS_SUPRA, dans cet ordre", () => {
    expect(CONTEXTES_FICHE_ROUTABLES).toEqual([
      { contexte: 'espece' },
      ...TAXON_RANGS_SUPRA.map((rang) => ({ contexte: 'taxon', rang })),
    ])
    expect(CONTEXTES_FICHE_ROUTABLES).toHaveLength(6)
  })

  it("`genre` n'y figure pas (non routable)", () => {
    expect(CONTEXTES_FICHE_ROUTABLES.map(rangDe)).not.toContain('genre')
  })

  it('la liste est dérivée de la constante, jamais recopiée : aucun littéral de rang dans le module', () => {
    const source = readFileSync(join(__dirname, '..', 'sectionDisponibilite.ts'), 'utf8')
    for (const rang of [...TAXON_RANGS_SUPRA, 'genre']) expect(source).not.toMatch(new RegExp(`['"\`]${rang}['"\`]`))
  })
})

// ─── AC2 et AC2 bis ──────────────────────────────────────────────────────────

describe('clesRendablesDuContexte (AC2)', () => {
  it("égale l'oracle sur les 6 contextes, KPI dans le flux ou épinglé", () => {
    for (const placement of ['flux', 'entete'] as const)
      for (const ctx of CONTEXTES_FICHE_ROUTABLES)
        expect([...clesRendablesDuContexte(ctx, {}, placement)].sort()).toEqual([...oracleRendables(ctx, {}, placement)].sort())
  })

  it('les comptes mesurés : 13, 36, 36, 31, 31, 27 ; les 37 clés du catalogue rendables quelque part', () => {
    expect(CONTEXTES_FICHE_ROUTABLES.map((ctx) => clesRendablesDuContexte(ctx, {}, 'flux').size)).toEqual([13, 36, 36, 31, 31, 27])
    const union = new Set(CONTEXTES_FICHE_ROUTABLES.flatMap((ctx) => [...clesRendablesDuContexte(ctx, {}, 'flux')]))
    expect(ficheAdminEditorOrder([])).toHaveLength(37)
    expect(union.size).toBe(37)
  })

  it('le KPI épinglé sort des rendables, contexte par contexte', () => {
    for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
      expect(clesRendablesDuContexte(ctx, {}, 'flux').has(FICHE_KPI_KEY)).toBe(true)
      expect(clesRendablesDuContexte(ctx, {}, 'entete').has(FICHE_KPI_KEY)).toBe(false)
    }
  })
})

describe('clesPilotablesDuContexte (AC2 bis)', () => {
  it('égale ficheAnalyticalKeys sur les 6 contextes, KPI épinglé ou non ; aucun éditorial', () => {
    for (const kpiEpingle of [false, true])
      for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
        const rang = rangDe(ctx)
        const pilotables = clesPilotablesDuContexte(ctx, {}, [], kpiEpingle)
        expect(pilotables).toEqual(ficheAnalyticalKeys(ctx.contexte, {}, [], rang, kpiEpingle))
        for (const k of EDITORIAL_ORDER) expect(pilotables).not.toContain(k)
      }
  })
})

// ─── AC3 à AC6 : la batterie ─────────────────────────────────────────────────

const catalogue = ficheAdminEditorOrder([])
const sectionsBase: string[][] = [
  ...catalogue.map((k) => [k]),
  ['bumpFamilles', 'areaBumpFamilles'],
  ['groupes', 'evolutionGroupes'],
  [...EDITORIAL_ORDER],
]
const DISPOS: (Disponibilite | undefined)[] = [undefined, 'espece', 'taxon', 'both']
const SEUILS: (TaxonRangSupra | undefined)[] = [undefined, ...TAXON_RANGS_SUPRA]
const SENS: (RangSeuilSens | undefined)[] = [undefined, 'haut', 'bas']

function* batterie(): Generator<BlocSectionEspece> {
  for (const cles of sectionsBase)
    for (const disponibilite of DISPOS)
      for (const min_rang of SEUILS)
        for (const min_rang_sens of SENS) {
          const champs: Partial<BlocSectionEspece> = {}
          if (disponibilite) champs.disponibilite = disponibilite
          if (min_rang) champs.min_rang = min_rang
          if (min_rang_sens) champs.min_rang_sens = min_rang_sens
          yield section(cles, champs)
        }
}

describe('la batterie (AC3, AC5, AC6, AC8)', () => {
  const rendables = new Map(CONTEXTES_FICHE_ROUTABLES.map((ctx) => [ctx, oracleRendables(ctx)]))
  const sections = [...batterie()]

  it('couvre 40 sections × 4 disponibilités × 6 seuils × 3 sens', () => {
    expect(sectionsBase).toHaveLength(40)
    expect(sections).toHaveLength(40 * 4 * 6 * 3)
  })

  it("sectionDisponible = dérivé ET déclaré, égal à l'oracle sur toute la batterie et les 6 contextes", () => {
    for (const s of sections)
      for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
        const r = rendables.get(ctx)!
        expect(sectionDisponible(s, ctx, r), `${s.blocs.map((b) => b.cle)} ${JSON.stringify(s)} ${nomDe(ctx)}`).toBe(
          oracleDerive(s, r) && oracleDeclare(s, ctx),
        )
      }
  })

  it("jamais d'élargissement : sectionDisponible ⇒ dérivé, sur toute la batterie", () => {
    for (const s of sections)
      for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
        const r = rendables.get(ctx)!
        if (sectionDisponible(s, ctx, r)) expect(oracleDerive(s, r)).toBe(true)
      }
  })

  it('contextesOuSectionInvisible : les contextes où la section manque, avec leur cause, et le complément', () => {
    for (const s of sections) {
      const invisibles = contextesOuSectionInvisible(s, {}, 'flux')
      const attendus = CONTEXTES_FICHE_ROUTABLES.filter((ctx) => !sectionDisponible(s, ctx, rendables.get(ctx)!)).map((ctx) => ({
        ctx: ctxAttendu(ctx),
        cause: oracleDerive(s, rendables.get(ctx)!) ? 'declare' : 'derive',
      }))
      expect(invisibles).toEqual(attendus)
      const visibles = CONTEXTES_FICHE_ROUTABLES.filter((ctx) => sectionDisponible(s, ctx, rendables.get(ctx)!))
      expect(invisibles.length + visibles.length).toBe(6)
    }
  })

  it('clesDesSectionsIndisponibles : seulement des membres de sections indisponibles', () => {
    const lot = sections.slice(0, 400)
    for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
      const r = rendables.get(ctx)!
      for (const s of lot) {
        const retirees = clesDesSectionsIndisponibles([s], ctx, r)
        expect([...retirees].sort()).toEqual(sectionDisponible(s, ctx, r) ? [] : [...new Set(s.blocs.map((b) => b.cle))].sort())
      }
    }
  })
})

// ─── Cas nommés ──────────────────────────────────────────────────────────────

describe('cas nommés (AC3, AC4, AC6, AC8)', () => {
  it('dérivé seul : [bumpFamilles, areaBumpFamilles] manque sur la fiche espèce et la fiche famille', () => {
    expect(contextesOuSectionInvisible(section(['bumpFamilles', 'areaBumpFamilles']), {}, 'flux')).toEqual([
      { ctx: { contexte: 'espece' }, cause: 'derive' },
      { ctx: { contexte: 'taxon', rang: 'famille' }, cause: 'derive' },
    ])
  })

  it('dérivé seul : [groupes, evolutionGroupes] manque sur espèce, classe, ordre et famille', () => {
    expect(contextesOuSectionInvisible(section(['groupes', 'evolutionGroupes']), {}, 'flux')).toEqual([
      { ctx: { contexte: 'espece' }, cause: 'derive' },
      { ctx: { contexte: 'taxon', rang: 'classe' }, cause: 'derive' },
      { ctx: { contexte: 'taxon', rang: 'ordre' }, cause: 'derive' },
      { ctx: { contexte: 'taxon', rang: 'famille' }, cause: 'derive' },
    ])
  })

  it("disponibilité déclarée `taxon` : retire l'espèce, cause déclarée", () => {
    expect(contextesOuSectionInvisible(section(['phenologie'], { disponibilite: 'taxon' }), {}, 'flux')).toEqual([
      { ctx: { contexte: 'espece' }, cause: 'declare' },
    ])
  })

  it("min_rang `ordre` sens `haut` retire la famille ; sens `bas` retire règne, embranchement et classe", () => {
    const haut = section(['phenologie'], { min_rang: 'ordre', min_rang_sens: 'haut' })
    expect(contextesOuSectionInvisible(haut, {}, 'flux')).toEqual([{ ctx: { contexte: 'taxon', rang: 'famille' }, cause: 'declare' }])
    const sansSens = section(['phenologie'], { min_rang: 'ordre' })
    expect(contextesOuSectionInvisible(sansSens, {}, 'flux')).toEqual(contextesOuSectionInvisible(haut, {}, 'flux'))
    const bas = section(['phenologie'], { min_rang: 'ordre', min_rang_sens: 'bas' })
    expect(contextesOuSectionInvisible(bas, {}, 'flux')).toEqual([
      { ctx: { contexte: 'taxon', rang: 'regne' }, cause: 'declare' },
      { ctx: { contexte: 'taxon', rang: 'phylum' }, cause: 'declare' },
      { ctx: { contexte: 'taxon', rang: 'classe' }, cause: 'declare' },
    ])
  })

  it("un seuil déclaré est sans effet sur la fiche espèce", () => {
    for (const min_rang of TAXON_RANGS_SUPRA)
      for (const min_rang_sens of ['haut', 'bas'] as const)
        expect(sectionDisponible(section(['phenologie'], { min_rang, min_rang_sens }), espece, oracleRendables(espece))).toBe(true)
  })

  it('le KPI épinglé vide une section [fiche.kpi] sur toutes les fiches', () => {
    const s = section([FICHE_KPI_KEY])
    expect(contextesOuSectionInvisible(s, {}, 'flux')).toEqual([])
    expect(contextesOuSectionInvisible(s, {}, 'entete')).toEqual(
      CONTEXTES_FICHE_ROUTABLES.map((ctx) => ({ ctx: ctxAttendu(ctx), cause: 'derive' })),
    )
  })

  it("une stat masquée par l'admin vide sa section", () => {
    const s = section(['phenologie'])
    expect(contextesOuSectionInvisible(s, {}, 'flux')).toEqual([])
    expect(contextesOuSectionInvisible(s, { hidden: { phenologie: true } }, 'flux')).toEqual(
      CONTEXTES_FICHE_ROUTABLES.map((ctx) => ({ ctx: ctxAttendu(ctx), cause: 'derive' })),
    )
  })

  it('un min_rang permissif ne fait pas apparaître une section dont la stat est hors de sa fenêtre', () => {
    // `bumpFamilles` n'est pas rendable sur la fiche famille (défaut du registre) : la section, même
    // déclarée « dès la famille », n'y apparaît pas.
    const s = section(['bumpFamilles'], { disponibilite: 'both', min_rang: 'famille', min_rang_sens: 'bas' })
    expect(sectionDisponible(s, taxon('famille'), oracleRendables(taxon('famille')))).toBe(false)
  })
})

// ─── Trois tests discriminants ───────────────────────────────────────────────

describe('tests discriminants (AC8)', () => {
  it('une section d’éditoriaux seuls est disponible (elle tomberait avec ficheRenderableVisus)', () => {
    const s = section([...EDITORIAL_ORDER])
    expect(contextesOuSectionInvisible(s, {}, 'flux')).toEqual([])
    for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
      const analytiques = new Set(ficheRenderableVisus(ctx.contexte, {}, [], rangDe(ctx)))
      expect(EDITORIAL_ORDER.some((k) => analytiques.has(k))).toBe(false)
    }
  })

  it('une stat rendable mais éteinte par défaut rend sa section disponible (rendable ≠ visible)', () => {
    const ctx = taxon('regne')
    const visibles = new Set(ficheRenderableDefaultOrder('taxon', {}, [], 'regne'))
    const eteinte = [...oracleRendables(ctx)].find((k) => !visibles.has(k) && !(EDITORIAL_ORDER as readonly string[]).includes(k))
    expect(eteinte).toBeDefined()
    expect(sectionDisponible(section([eteinte!]), ctx, clesRendablesDuContexte(ctx, {}, 'flux'))).toBe(true)
  })

  it('`taxon` + [fiche.statutsDetail] : nulle part, cause déclarée sur l’espèce, dérivée sur les 5 fiches taxon', () => {
    expect(contextesOuSectionInvisible(section(['fiche.statutsDetail'], { disponibilite: 'taxon' }), {}, 'flux')).toEqual([
      { ctx: { contexte: 'espece' }, cause: 'declare' },
      ...TAXON_RANGS_SUPRA.map((rang) => ({ ctx: { contexte: 'taxon', rang }, cause: 'derive' })),
    ])
  })
})

// ─── AC7 : le monde territoire, branche défensive ────────────────────────────

describe('section sans champ déclaré (AC7)', () => {
  it('une section territoire ne dépend que du dérivé', () => {
    const s: BlocSectionTerritoire = { type: 'section', id: 'sec-territoire1', titre: 'T', blocs: [{ type: 'stat', cle: 'groupes' }] }
    for (const ctx of CONTEXTES_FICHE_ROUTABLES) {
      const r = oracleRendables(ctx)
      expect(sectionDisponible(s, ctx, r)).toBe(r.has('groupes'))
    }
  })
})

// ─── AC5 et AC10 : composition chez l'hôte ───────────────────────────────────

describe('une section indisponible emporte ses graphiques (AC5, AC10)', () => {
  const largeur = () => 'full' as const
  const restreinte = section(['fiche.statutsDetail'], { disponibilite: 'taxon' })
  const blocs: Bloc[] = [{ type: 'stat', cle: 'phenologie' }, restreinte, { type: 'stat', cle: 'calendarObs' }]
  const statsOrder = ['phenologie', 'fiche.statutsDetail', 'calendarObs']
  const rendables = clesRendablesDuContexte(espece, {}, 'flux')

  it('mode page : le groupe de la section disparaît, la stat avec lui ; pilotables filtrés par l’hôte', () => {
    const groupes = filtrerGroupesDisponibles(ordonnerPourAffichage(statsOrder, blocs, { titres: 'page', ordre: 'admin' }, largeur), espece, rendables)
    expect(groupes.flatMap((g) => g.cles)).not.toContain('fiche.statutsDetail')
    expect(groupes.map((g) => g.section)).not.toContain(restreinte)
    const retirees = clesDesSectionsIndisponibles(blocs, espece, rendables)
    const pilotables = clesPilotablesDuContexte(espece, {}, [], false).filter((k) => !retirees.has(k))
    expect(pilotables).not.toContain('fiche.statutsDetail')
    expect(pilotables).toContain('phenologie')
  })

  it('mode sommaire : le groupe unique survit, l’hôte retire les clés avant l’appariement', () => {
    const retirees = clesDesSectionsIndisponibles(blocs, espece, rendables)
    const groupes = filtrerGroupesDisponibles(
      ordonnerPourAffichage(statsOrder.filter((k) => !retirees.has(k)), blocs, { titres: 'sommaire', ordre: 'admin' }, largeur),
      espece,
      rendables,
    )
    expect(groupes).toHaveLength(1)
    expect(groupes[0].cles).toEqual(['phenologie', 'calendarObs'])
  })

  it('sortie de la section, la stat retrouve sa propre disponibilité', () => {
    const sortie: Bloc[] = [{ type: 'stat', cle: 'fiche.statutsDetail' }, section(['phenologie'], { disponibilite: 'taxon' })]
    const retirees = clesDesSectionsIndisponibles(sortie, espece, rendables)
    expect(retirees.has('fiche.statutsDetail')).toBe(false)
    const groupes = filtrerGroupesDisponibles(ordonnerPourAffichage(statsOrder, sortie, { titres: 'page', ordre: 'admin' }, largeur), espece, rendables)
    expect(groupes.flatMap((g) => g.cles)).toContain('fiche.statutsDetail')
    expect(clesPilotablesDuContexte(espece, {}, [], false).filter((k) => !retirees.has(k))).toContain('fiche.statutsDetail')
  })

  it('sur une fiche taxon, la même section est absente faute de stat rendable (dérivé)', () => {
    const r = clesRendablesDuContexte(taxon('ordre'), {}, 'flux')
    expect(clesDesSectionsIndisponibles(blocs, taxon('ordre'), r).has('fiche.statutsDetail')).toBe(true)
  })
})

describe('filtrerGroupesDisponibles (AC10)', () => {
  const g = (id: string, s: BlocSectionEspece | null, cles: string[]): GroupeAffiche<string> =>
    Object.freeze({
      id,
      section: s,
      items: Object.freeze(cles.map((cle) => Object.freeze({ type: 'stat' as const, cle }))),
      cles: Object.freeze([...cles]),
      membres: Object.freeze([...cles]),
    })
  const absente = section(['groupes'])
  const presente = section(['phenologie'])
  const vide = section([])
  const groupes = Object.freeze([g('racine:a', null, ['calendarObs']), g(absente.id, absente, []), g(presente.id, presente, ['phenologie']), g('racine:fin', null, [])])
  const rendables = clesRendablesDuContexte(espece, {}, 'flux')

  it('garde les groupes de racine toujours, une section si et seulement si elle est disponible, dans l’ordre, par identité', () => {
    const sortie = filtrerGroupesDisponibles(groupes, espece, rendables)
    expect(sortie.map((x) => x.id)).toEqual(['racine:a', presente.id, 'racine:fin'])
    expect(sortie[0]).toBe(groupes[0])
    expect(sortie[1]).toBe(groupes[2])
    expect(sortie[2]).toBe(groupes[3])
    expect(groupes).toHaveLength(4)
  })

  it('une section sans bloc est absente (le dérivé est faux)', () => {
    expect(filtrerGroupesDisponibles([g(vide.id, vide, [])], espece, rendables)).toEqual([])
  })

  it('sur le monde territoire (ctx absent), rend les groupes tels quels', () => {
    expect(filtrerGroupesDisponibles(groupes, undefined, rendables)).toBe(groupes)
    expect(clesDesSectionsIndisponibles([absente], undefined, rendables).size).toBe(0)
  })
})

// ─── AC4 : le même évaluateur que les stats ──────────────────────────────────

describe('passesSeuilRang et disponibiliteAuthorizes (AC4)', () => {
  it('rang null (espèce) ou hors whitelist : vrai', () => {
    expect(passesSeuilRang(null, 'regne', 'haut')).toBe(true)
    expect(passesSeuilRang('genre' as TaxonRangSupra, 'regne', 'haut')).toBe(true)
  })

  it('seuil absent ou illisible : vrai (fail-open du seuil)', () => {
    expect(passesSeuilRang('famille', undefined, 'haut')).toBe(true)
    expect(passesSeuilRang('famille', 'zz', 'haut')).toBe(true)
  })

  it('sens illisible lu `haut` : la restriction tient', () => {
    expect(passesSeuilRang('famille', 'ordre', 'zz')).toBe(false)
    expect(passesSeuilRang('famille', 'ordre', undefined)).toBe(false)
    expect(passesSeuilRang('famille', 'ordre', 'bas')).toBe(true)
    expect(passesRangThresholdGate('x', 'famille', { min_rang: { x: 'ordre' }, min_rang_sens: { x: 'zz' as RangSeuilSens } })).toBe(false)
  })

  it('disponibiliteAuthorizes : `both` ou égal au contexte', () => {
    expect(disponibiliteAuthorizes('both', 'espece')).toBe(true)
    expect(disponibiliteAuthorizes('taxon', 'taxon')).toBe(true)
    expect(disponibiliteAuthorizes('taxon', 'espece')).toBe(false)
  })
})
