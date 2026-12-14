// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-5-ecriture-layout-par-monde` : `layout_config` dans le lien de
 * démonstration.
 *
 * AC8, l'aveu ne ment pas : l'écran poste `layout_config_monde` (un monde, une ou deux feuilles) ;
 * le point de capture le fond dans `layout_config` ENTIÈRE à DEUX niveaux. Un spread de surface
 * effacerait l'autre monde, un spread à un niveau effacerait l'autre feuille du monde : deux liens
 * valides et faux, muets de bout en bout (la faute de `kpi_placement` dans BAS-10).
 *
 * AC12, le budget, mesuré par la CHAÎNE DE PRODUCTION (`construireChargePreview`, compression
 * comprise), patron `previewChargeChoroplethStyle.bas05.test.ts`. Mesures du 2026-10-18, contre
 * `BUDGET_PARAM_URL` (6 000) ; le fixture réel seul (`entreesMesureesBas9`) pèse 4 290 :
 *
 * | charge | `layout_config` seule | avec le fixture réel | avec les clés au défaut |
 * |---|---|---|---|
 * | typique : `proposerLayout` sur les deux mondes, 13 descriptions en français de 120 caractères | 1 552 | **5 764**, rien de plus retiré | 3 070 |
 * | pire cas typique : les mêmes descriptions, incompressibles | 2 804 | 4 492, **le logo retiré** `trop-lourde`, nommé | 4 438 |
 * | sans description | 944 | 5 188 | — |
 * | maximale : 30 sections par monde, 300 caractères incompressibles chacune | 21 098 | layout retiré `trop-lourde`, nommé | layout retiré, lien de 1 546 |
 *
 * ⚠️ **La charge typique tient, mais de peu** : 236 caractères de marge sur le fixture réel (96 % du
 * budget), et en pire cas c'est le logo qui cède sa place, nommé dans l'aveu. La condition d'arrêt
 * de la story (« la charge typique ne tient pas avec le fixture réel ») n'est pas atteinte ; la
 * question des bornes (description à 200 caractères ?) reste ouverte si un lien de
 * démonstration réel perd son logo (Questions ouvertes de la story, n° 3). La maximale ne tient pas,
 * et le dit.
 */
import { describe, it, expect } from 'vitest'
import {
  BUDGET_PARAM_URL,
  LIBELLE_SECTION,
  TRADUCTION_CLE_LOGIQUE,
  construireChargePreview,
  traduireCleLogique,
} from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { entreesAuxDefauts } from '@/test/entreesPrevisualisables'
import { entreesMesureesBas9 } from '@/test/configMesureeBas9'
import { texteIncompressible } from '@/test/donneesIncompressibles'
import { ADMIN_SCHEMAS, CLES_PREVISUALISABLES } from '@/lib/adminSchemas'
import {
  LAYOUT_CONFIG_MONDE_API_KEY,
  LONGUEUR_MAX_DESCRIPTION_SECTION,
  MAX_SECTIONS_PAR_MONDE,
  catalogueDuMonde,
  proposerLayout,
  type BlocSection,
} from '@/lib/layoutConfig'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'
const CLE = LAYOUT_CONFIG_MONDE_API_KEY

/**
 * Mesures datées (en-tête) : l'égalité stricte fait regarder quelqu'un au premier caractère qui bouge.
 * ⚠️ Reprise du 2026-10-19 (story `backlog-sommaire-11a`) : le réel passe de 5 764 à **5 716** (−48)
 * parce que la clé `sections_config` sort de la charge ; la charge du layout seul (1 552) n'en
 * dépend pas. Même code sur le HEAD d'avant la story : 5 764 au caractère près.
 */
const MESURE_TYPIQUE_SEULE = 1_552
const MESURE_TYPIQUE_REELLE = 5_716
const [T1, T2] = catalogueDuMonde('territoire')
const [E1, E2] = catalogueDuMonde('espece')
const stat = (cle: string) => ({ type: 'stat' as const, cle })

/** Le point de capture, réimplémenté (patron `previewChargeClesLogiques.bas10.test.ts`). */
function capturer(accumulateur: Map<string, unknown>, cleLogique: string, fragment: unknown, complet: unknown) {
  const traduction = traduireCleLogique(cleLogique, fragment, complet)
  const suivant = new Map(accumulateur)
  if (!traduction) {
    suivant.set(cleLogique, fragment)
    return suivant
  }
  suivant.set(traduction.cle, traduction.fusionner(suivant.get(traduction.cle)))
  return suivant
}

/** L'état de l'écran : la ligne stockée assainie, LES DEUX mondes. */
const ECRAN = {
  version: 1,
  mondes: {
    territoire: { blocs: [stat(T1)], presentation: { ordre: 'admin' } },
    espece: { blocs: [stat(E1)], presentation: { titres: 'page' } },
  },
} as const

describe('AC7 — la clé entière est prévisualisable, la clé logique traduite', () => {
  it('`layout_config` est dans le schéma de preview, même objet que l’écriture', () => {
    expect(CLES_PREVISUALISABLES).toContain('layout_config')
    expect(TRADUCTION_CLE_LOGIQUE[CLE]?.cle).toBe('layout_config')
  })

  it('les deux libellés sont le même texte', () => {
    expect(LIBELLE_SECTION[CLE]).toBe(LIBELLE_SECTION.layout_config)
  })
})

describe('AC8 — l’aveu ne ment pas : la fusion a deux niveaux', () => {
  it('poster le monde Espèces laisse `mondes.territoire` INTACT', async () => {
    const entrees = capturer(new Map(), CLE, { mondes: { espece: { blocs: [stat(E2)] } } }, ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).toEqual(['layout_config'])
    expect(charge.retirees).toEqual([])
    expect(parsePreviewParam(charge.param)).toEqual({
      layout_config: {
        version: 1,
        mondes: {
          territoire: { blocs: [stat(T1)], presentation: { ordre: 'admin' } },
          espece: { blocs: [stat(E2)], presentation: { titres: 'page' } },
        },
      },
    })
  })

  it.each([
    ['Territoires puis Espèces', ['territoire', 'espece']],
    ['Espèces puis Territoires', ['espece', 'territoire']],
  ])('%s : l’accumulateur empile, jamais ne remplace', (_ordre, mondes) => {
    const fragments: Record<string, unknown> = {
      territoire: { mondes: { territoire: { blocs: [stat(T2)] } } },
      espece: { mondes: { espece: { blocs: [stat(E2)] } } },
    }
    let entrees = new Map<string, unknown>()
    for (const m of mondes) entrees = capturer(entrees, CLE, fragments[m], ECRAN)
    expect(entrees.get('layout_config')).toEqual({
      version: 1,
      mondes: {
        territoire: { blocs: [stat(T2)], presentation: { ordre: 'admin' } },
        espece: { blocs: [stat(E2)], presentation: { titres: 'page' } },
      },
    })
  })

  it('une `presentation` seule ne fait pas disparaître les `blocs` déjà accumulés', () => {
    let entrees = capturer(new Map(), CLE, { mondes: { espece: { blocs: [stat(E2)] } } }, ECRAN)
    entrees = capturer(entrees, CLE, { mondes: { espece: { presentation: { titres: 'sommaire' } } } }, ECRAN)
    expect((entrees.get('layout_config') as typeof ECRAN).mondes.espece).toEqual({
      blocs: [stat(E2)],
      presentation: { titres: 'sommaire' },
    })
  })

  it('une base sans `version` (ligne absente, écran à `{}`) reçoit la version 1', () => {
    const entrees = capturer(new Map(), CLE, { mondes: { espece: { blocs: [stat(E1)] } } }, {})
    expect(entrees.get('layout_config')).toEqual({ version: 1, mondes: { espece: { blocs: [stat(E1)] } } })
  })

  it('une base en `version: 2` ressort retirée et NOMMÉE, jamais rabattue en v1', async () => {
    const base = { version: 2, mondes: { territoire: { blocs: [stat(T1)] } } }
    const entrees = capturer(new Map(), CLE, { mondes: { espece: { blocs: [stat(E1)] } } }, base)
    expect((entrees.get('layout_config') as { version: unknown }).version).toBe(2)
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).toEqual([])
    expect(charge.retirees).toEqual([
      { cle: 'layout_config', libelle: LIBELLE_SECTION.layout_config, raison: 'refusee-par-le-schema' },
    ])
  })

  it('⚠️ la fusion et un spread à UN niveau divergent : c’est la divergence qu’on mesure', () => {
    const fragment = { mondes: { espece: { presentation: { titres: 'sommaire' } } } }
    const traduite = traduireCleLogique(CLE, fragment, ECRAN)!.fusionner(undefined) as typeof ECRAN
    const unNiveau = { ...ECRAN, mondes: { ...ECRAN.mondes, ...fragment.mondes } }
    expect(traduite.mondes.espece.blocs).toEqual([stat(E1)])
    expect((unNiveau.mondes.espece as { blocs?: unknown }).blocs).toBeUndefined()
  })
})

// ─── AC12 : le budget ────────────────────────────────────────────────────────

/** Des descriptions de section plausibles, coupées à 120 caractères. */
const PHRASES = [
  'Les oiseaux nicheurs du territoire, leur répartition par commune et leur évolution sur les vingt dernières années.',
  'Statuts de protection et listes rouges : les espèces menacées observées ici, régionales comme nationales.',
  'Quand observe-t-on le plus ? Le calendrier des observations, mois par mois, toutes années confondues.',
  'La carte des observations par maille, et les zones où les données manquent encore pour conclure.',
  'Les grands groupes du vivant présents, des insectes aux mammifères, rangés par nombre d’espèces.',
  'Qui observe et comment : les protocoles, les sources des données et la part des observations validées.',
  'Les espèces exotiques envahissantes repérées sur le territoire, et leur progression depuis leur arrivée.',
]

type Description = (i: number, graine: number) => string
const enFrancais: Description = (i, graine) => PHRASES[(i + graine) % PHRASES.length].slice(0, 120)
const incompressible: Description = (i, graine) => texteIncompressible(120, graine + i)

/** Chaque section d'un monde proposé reçoit une description. */
function avecDescriptions(blocs: unknown[], description: Description, graine: number): unknown[] {
  let i = 0
  return blocs.map((b) => ((b as BlocSection).type === 'section' ? { ...(b as BlocSection), description: description(i++, graine) } : b))
}

function idsSequentiels() {
  let n = 0
  return () => `sec-${String(n++).padStart(8, '0')}`
}

/**
 * `proposerLayout` sur les deux mondes, une description de 120 caractères sur CHAQUE section proposée
 * (6 côté territoire, 7 côté espèce, 13 en tout) : plus lourd que les 7 descriptions de l'AC.
 */
function layoutTypique(description: Description = enFrancais) {
  const territoire = proposerLayout('territoire', catalogueDuMonde('territoire'), idsSequentiels())
  const espece = proposerLayout('espece', catalogueDuMonde('espece'), idsSequentiels())
  return {
    version: 1,
    mondes: {
      territoire: { blocs: avecDescriptions(territoire.blocs, description, 0x51) },
      espece: { blocs: avecDescriptions(espece.blocs, description, 0x77) },
    },
  }
}

/** La charge maximale permise par les bornes de la story 4 : 30 sections, 300 caractères chacune. */
function layoutMaximal() {
  const monde = (m: 'territoire' | 'espece', graine: number) => {
    const cles = catalogueDuMonde(m)
    return {
      blocs: Array.from({ length: MAX_SECTIONS_PAR_MONDE }, (_, i) => ({
        type: 'section',
        id: `sec-${m.slice(0, 3)}${String(i).padStart(6, '0')}`,
        titre: `Section ${i + 1}`,
        description: texteIncompressible(LONGUEUR_MAX_DESCRIPTION_SECTION, graine + i),
        blocs: cles[i] ? [stat(cles[i])] : [],
      })),
    }
  }
  return { version: 1, mondes: { territoire: monde('territoire', 0x100), espece: monde('espece', 0x200) } }
}

describe('AC12 — le layout tient-il dans le lien ?', () => {
  it('les deux fixtures sont acceptés par le schéma (sinon on mesurerait autre chose)', () => {
    const typique = layoutTypique()
    expect(ADMIN_SCHEMAS.layout_config.safeParse(typique).success).toBe(true)
    const sections = (m: { blocs: unknown[] }) => m.blocs.filter((b) => (b as BlocSection).type === 'section').length
    // Les sept sections de lecture de `sections.ts`, moins celles que le catalogue du monde ne peuple pas.
    expect([sections(typique.mondes.territoire), sections(typique.mondes.espece)]).toEqual([6, 7])
    expect(ADMIN_SCHEMAS.layout_config.safeParse(layoutMaximal()).success).toBe(true)
  })

  /** Les deux images d'`editorial` que le fixture réel ampute déjà SANS layout (BAS-9). */
  const AMPUTEES_SANS_LAYOUT = ['editorial.welcome_image', 'editorial.popups']

  it('charge typique, fixture RÉEL : retenue, rien de plus n’est retiré, sous le budget', async () => {
    const entrees = entreesMesureesBas9()
    entrees.set('layout_config', layoutTypique())
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).toContain('layout_config')
    expect(charge.retirees.map((r) => r.cle)).toEqual(AMPUTEES_SANS_LAYOUT)
    expect(charge.tropLourde).toBeNull()
    expect(charge.longueur, `typique sur le fixture réel : ${charge.longueur} / ${BUDGET_PARAM_URL}`).toBe(MESURE_TYPIQUE_REELLE)
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL)
  })

  it('charge typique, clés au défaut : retenue, aucun retrait', async () => {
    const entrees = entreesAuxDefauts()
    entrees.set('layout_config', layoutTypique())
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).toContain('layout_config')
    expect(charge.retirees).toEqual([])
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL)
  })

  it('⚠️ pire cas, descriptions incompressibles : le layout reste, le LOGO cède et l’aveu le nomme', async () => {
    const entrees = entreesMesureesBas9()
    entrees.set('layout_config', layoutTypique(incompressible))
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).toContain('layout_config')
    expect(charge.retirees).toContainEqual({ cle: 'logo', libelle: LIBELLE_SECTION.logo, raison: 'trop-lourde' })
    expect(charge.longueur).toBeLessThanOrEqual(BUDGET_PARAM_URL)
  })

  it('la charge typique seule pèse ce que l’en-tête consigne', async () => {
    const seule = await construireChargePreview(new Map([['layout_config', layoutTypique()]]), ORIGINE)
    expect(seule.longueur).toBe(MESURE_TYPIQUE_SEULE)
  })

  it('charge maximale : elle ne tient pas, et l’aveu la NOMME `trop-lourde`', async () => {
    const entrees = entreesAuxDefauts()
    entrees.set('layout_config', layoutMaximal())
    const charge = await construireChargePreview(entrees, ORIGINE)
    expect(charge.retenues).not.toContain('layout_config')
    expect(charge.retirees).toContainEqual({
      cle: 'layout_config',
      libelle: LIBELLE_SECTION.layout_config,
      raison: 'trop-lourde',
    })
    expect(charge.longueur).toBeLessThanOrEqual(BUDGET_PARAM_URL)
  })
})
