// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-5-ecriture-layout-par-monde` : ce que l'écriture par monde de
 * `layout_config` décide sans la base.
 *
 * - AC1 : la clé logique est une constante du noyau, jamais un littéral recopié.
 * - AC2 : le fragment est construit PAR MONDE depuis les schémas `.strict()` de la story 4. Le
 *   raffinement (catalogue, doublons) est celui du schéma complet : un doublon et une clé hors
 *   catalogue sont refusés par les deux, au même chemin.
 * - AC4 bis : `refusEcrasement`, le verdict pur qu'appelle `verifier` sous le verrou du lot.
 * - AC6 : la garde de dépôt contre toute écriture ENTIÈRE de la clé depuis un écran.
 *
 * Le SQL émis, le lot et la route sont prouvés dans `src/app/api/__tests__/admin-config-layout-monde.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import {
  CHEMINS_LAYOUT_CONFIG_MONDE,
  FEUILLES_MONDE_LAYOUT,
  LAYOUT_CONFIG_MONDE_API_KEY,
  catalogueDuMonde,
  refusEcrasement,
  resolveLayoutConfig,
  retirerInconnus,
} from '@/lib/layoutConfig'
import { layoutConfigFragmentSchema, layoutConfigSchema } from '@/lib/adminSchemas'

const [T1, T2] = catalogueDuMonde('territoire')
const [E1, E2] = catalogueDuMonde('espece')
const HISTORIQUE = { stats_config: undefined, visu_config: undefined }

const stat = (cle: string) => ({ type: 'stat' as const, cle })
const section = (id: string, titre: string, cles: string[]) => ({ type: 'section' as const, id, titre, blocs: cles.map(stat) })

/** Le chemin du premier refus Zod, joint par des points. */
const cheminRefus = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.success ? null : r.error!.issues[0].path.map(String).join('.')

describe('AC1 — la clé logique', () => {
  it('le nom vient du noyau', () => {
    expect(LAYOUT_CONFIG_MONDE_API_KEY).toBe('layout_config_monde')
  })

  it('les portées et les feuilles sont des listes fermées du noyau', () => {
    expect(CHEMINS_LAYOUT_CONFIG_MONDE).toEqual({ territoire: ['mondes', 'territoire'], espece: ['mondes', 'espece'] })
    expect(FEUILLES_MONDE_LAYOUT).toEqual(['blocs', 'presentation'])
  })
})

describe('AC2 — le fragment, construit par monde', () => {
  it('accepte une feuille seule d’un monde seul', () => {
    expect(layoutConfigFragmentSchema.safeParse({ mondes: { espece: { presentation: { titres: 'page' } } } }).success).toBe(true)
    expect(layoutConfigFragmentSchema.safeParse({ mondes: { territoire: { blocs: [stat(T1)] } } }).success).toBe(true)
  })

  it('refuse une `version` dans le fragment', () => {
    const r = layoutConfigFragmentSchema.safeParse({ version: 1, mondes: { espece: { blocs: [stat(E1)] } } })
    expect(r.success).toBe(false)
  })

  it('refuse un monde que le code ne nomme pas, et une clé inconnue dans un monde', () => {
    expect(layoutConfigFragmentSchema.safeParse({ mondes: { carte: { blocs: [] } } }).success).toBe(false)
    expect(layoutConfigFragmentSchema.safeParse({ mondes: { espece: { ordre: [] } } }).success).toBe(false)
  })

  it('refuse un fragment sans `mondes`', () => {
    expect(layoutConfigFragmentSchema.safeParse({}).success).toBe(false)
  })

  it.each([
    ['un doublon', { blocs: [stat(T1), section('sec-abcdef', 'Faune', [T1])] }, 'mondes.territoire.blocs.1.blocs.0.cle'],
    ['une clé hors catalogue', { blocs: [stat(T2), stat('cle_qui_n_existe_pas')] }, 'mondes.territoire.blocs.1.cle'],
  ])('%s est refusé par le fragment ET par le schéma complet, au même chemin', (_cas, monde, chemin) => {
    const fragment = layoutConfigFragmentSchema.safeParse({ mondes: { territoire: monde } })
    const complet = layoutConfigSchema.safeParse({ version: 1, mondes: { territoire: monde } })
    expect(cheminRefus(fragment)).toBe(chemin)
    expect(cheminRefus(complet)).toBe(chemin)
  })

  it('D-S12 : `presentation.ordre` sous `espece` est refusé et nommé', () => {
    const r = layoutConfigFragmentSchema.safeParse({ mondes: { espece: { presentation: { ordre: 'admin' } } } })
    expect(cheminRefus(r)).toBe('mondes.espece.presentation')
    expect(r.success ? [] : r.error.issues[0]).toMatchObject({ code: 'unrecognized_keys', keys: ['ordre'] })
  })

  it('un payload mixte (un monde valide, l’autre refusé) est refusé en entier', () => {
    const r = layoutConfigFragmentSchema.safeParse({
      mondes: { territoire: { blocs: [stat(T1)] }, espece: { blocs: [{ type: 'carrousel' }] } },
    })
    expect(r.success).toBe(false)
  })
})

describe('AC4 bis — refusEcrasement, le verdict pur', () => {
  const ecritEspece = { mondes: { espece: { blocs: [stat(E1)] } } }
  const ecritTerritoire = { mondes: { territoire: { blocs: [stat(T1)] } } }
  const territoireIllisible = { version: 1, mondes: { territoire: { blocs: [{ type: 'carrousel' }] }, espece: { blocs: [stat(E2)] } } }

  it.each([
    ['ligne absente', null],
    ['valeur scalaire (réparée par le repli `{}`)', 'scalaire'],
    ['objet vide', {}],
    ['`mondes` scalaire (dérivé par le résolveur)', { version: 1, mondes: 3 }],
    ['monde scalaire (dérivé par le résolveur)', { version: 1, mondes: { espece: 'x' } }],
    ['l’autre monde réglé', { version: 1, mondes: { territoire: { blocs: [stat(T1)] } } }],
  ])('%s : aucun refus', (_cas, stocke) => {
    expect(refusEcrasement(stocke, ecritEspece)).toBeNull()
  })

  it('une `version` inconnue refuse toute écriture, sans champ, et nomme `version`', () => {
    const r = refusEcrasement({ version: 2, mondes: {} }, ecritEspece)
    expect(r).toMatchObject({ inconnus: ['version'] })
    expect(r).not.toHaveProperty('champ')
  })

  it('`mondes` sans `version` (R4-2) refuse toute écriture, sans champ', () => {
    const r = refusEcrasement({ mondes: { territoire: { blocs: [stat(T1)] } } }, ecritEspece)
    expect(r).not.toBeNull()
    expect(r).not.toHaveProperty('champ')
  })

  it('un monde écrit illisible est refusé, nommé, avec ses chemins inconnus', () => {
    expect(refusEcrasement(territoireIllisible, ecritTerritoire)).toEqual({
      raison: expect.any(String),
      champ: 'mondes.territoire',
      inconnus: ['mondes.territoire.blocs[0]'],
    })
  })

  it('un monde illisible que le fragment n’écrit pas ne bloque rien', () => {
    expect(refusEcrasement(territoireIllisible, ecritEspece)).toBeNull()
  })

  it('R4-17 : une clé inconnue dans `presentation` rend le monde illisible, une disposition hors liste aussi', () => {
    const stocke = { version: 1, mondes: { espece: { presentation: { disposition: 'mosaique', couleur_fond: 'x' } } } }
    expect(refusEcrasement(stocke, ecritEspece)?.inconnus.sort()).toEqual(
      ['mondes.espece.presentation.couleur_fond', 'mondes.espece.presentation.disposition'].sort()
    )
  })

  it('`ecraserIllisible` lève le refus d’un monde, jamais celui de la ligne', () => {
    expect(refusEcrasement(territoireIllisible, ecritTerritoire, { ecraserIllisible: true })).toBeNull()
    expect(refusEcrasement({ version: 2, mondes: {} }, ecritEspece, { ecraserIllisible: true })).not.toBeNull()
    expect(refusEcrasement({ mondes: {} }, ecritEspece, { ecraserIllisible: true })).not.toBeNull()
  })

  it('R5-15 : le monde remplacé par la sortie de `retirerInconnus` n’est plus illisible', () => {
    // Le writer, avec le drapeau, repart de `{}` pour le monde écrit puis pose les deux feuilles : le
    // monde relu est exactement le fragment. Le cas d'un inconnu logé dans `presentation`, et d'un
    // inconnu à la racine du monde que la pose des deux feuilles seules laisserait en place.
    const stocke = {
      version: 1,
      mondes: {
        espece: { blocs: [stat(E1)], presentation: { disposition: 'mosaique', titres: 'page' }, carrousel: true },
        territoire: { blocs: [stat(T1)] },
      },
    }
    expect(resolveLayoutConfig('espece', stocke, HISTORIQUE).origine).toBe('illisible')
    const monde = retirerInconnus('espece', stocke)
    expect(layoutConfigFragmentSchema.safeParse({ mondes: { espece: monde } }).success).toBe(true)
    const relu = { ...stocke, mondes: { ...stocke.mondes, espece: monde } }
    expect(resolveLayoutConfig('espece', relu, HISTORIQUE).origine).not.toBe('illisible')
    expect(relu.mondes.territoire).toBe(stocke.mondes.territoire)
  })
})

/**
 * **Garde statique de DÉPÔT : aucun écran n'écrit la clé ENTIÈRE** (AC6, R5-7).
 *
 * `layout_config` reste écrivable entière (opérateur, seed), mais deux écrans en écrivent chacun un
 * monde : celui qui posterait la clé entière effacerait l'autre monde, toast vert. La seule porte
 * des écrans est la clé logique `layout_config_monde`. `charger('layout_config'` est mordu aussi :
 * le `versLot` par défaut du brouillon poste `{ key: cle }` avec la clé qu'on lui a donnée.
 * Valve bornée à la ligne : `layout-config-write-exempt: <raison>`.
 */
describe('AC6 — garde de dépôt : aucune écriture NON path-scopée de `layout_config`', () => {
  const RACINE = path.resolve(__dirname, '../..')
  const VALVE = 'layout-config-write-exempt:'

  /** Le guillemet fermant après `layout_config` : le motif ne mord pas `'layout_config_monde'`. */
  const MOTIFS = [
    /\b(?:save|saveAdminSection|charger)\(\s*['"`]layout_config['"`]/,
    /\{\s*key:\s*['"`]layout_config['"`]\s*,\s*data\b/,
  ]
  const fautive = (ligne: string) => MOTIFS.some((m) => m.test(ligne))

  const fichiers: string[] = []
  const balayer = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '__tests__') continue
        balayer(p)
      } else if (/\.(ts|tsx)$/.test(e.name)) {
        fichiers.push(p)
      }
    }
  }
  balayer(RACINE)

  it('aucun fichier de `src/**` n’écrit la clé ENTIÈRE', () => {
    const fautifs = fichiers.filter((f) => {
      const brut = fs.readFileSync(f, 'utf8')
      const lignesBrutes = brut.split('\n')
      return stripComments(brut)
        .split('\n')
        .some((ligne, i) => fautive(ligne) && !lignesBrutes[i]?.includes(VALVE))
    })
    expect(fautifs.map((f) => path.relative(RACINE, f))).toEqual([])
  })

  it('⛔ contrôle anti-tautologie : le motif mord sur la faute, jamais sur la clé logique', () => {
    const fautes = [
      "await save('layout_config', layout)",
      'saveAdminSection("layout_config", valeur)',
      "brouillon.charger('layout_config', valeur)",
      "changes.push({ key: 'layout_config', data: layout })",
    ]
    const licites = [
      'await save(LAYOUT_CONFIG_MONDE_API_KEY, fragment)',
      "await save('layout_config_monde', fragment)",
      "brouillon.charger('layout_config_monde.espece', valeur)",
      "changes.push({ key: 'layout_config_monde', data: fragment })",
      "const lu = config['layout_config']",
    ]
    expect(fautes.filter((l) => !fautive(l))).toEqual([])
    expect(licites.filter(fautive)).toEqual([])
  })
})
