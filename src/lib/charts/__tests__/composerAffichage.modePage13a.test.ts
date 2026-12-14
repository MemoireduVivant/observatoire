// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le mode page dans le noyau (story `backlog-sommaire-13a-titres-dans-la-page-rendu`) : le seul
 * booléen d'activation (AC1), les libellés des groupes affichés (AC12) et la couverture des pilules
 * (AC11). Module pur, sans React.
 */
import { describe, expect, it } from 'vitest'
import { composerAffichage, modePageDe, pilulesDuGroupe, type GroupeCompose } from '../composerAffichage'
import { libellesDesGroupes } from '../libellesGroupes'
import { catalogueDuMonde, resolveLayoutConfig, type Bloc } from '@/lib/layoutConfig'
import { largeurTerritoire } from '@/lib/statsRegistry/largeurs'

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, titre: string, cles: string[], extra: Record<string, unknown> = {}): Bloc =>
  ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })), ...extra }) as Bloc

const composer = (blocs: Bloc[], titres: 'page' | 'sommaire', statsOrder: string[] = []) =>
  composerAffichage<string>({ statsOrder, blocs, mode: { titres, ordre: 'admin' }, getWidth: () => 'full' })

// ─── AC1 : un seul booléen ───────────────────────────────────────────────────

describe('AC1, le booléen du mode page', () => {
  it('vrai en mode page avec une section, même vide', () => {
    expect(modePageDe([section('sec-aaaaaa', 'A', [])], 'page')).toBe(true)
    expect(composer([stat('groupes'), section('sec-aaaaaa', 'A', [])], 'page').modePage).toBe(true)
  })

  it('faux sans section, ou en mode sommaire', () => {
    expect(modePageDe([stat('groupes')], 'page')).toBe(false)
    expect(modePageDe([], 'page')).toBe(false)
    expect(modePageDe([section('sec-aaaaaa', 'A', ['groupes'])], 'sommaire')).toBe(false)
    expect(composer([section('sec-aaaaaa', 'A', ['groupes'])], 'sommaire', ['groupes']).modePage).toBe(false)
  })

  it('le booléen et le découpage du noyau disent la même chose', () => {
    const avec = composer([stat('groupes'), section('sec-aaaaaa', 'A', ['phenologie'])], 'page', ['groupes', 'phenologie'])
    expect(avec.modePage).toBe(true)
    expect(avec.groupes.map((g) => g.id)).toEqual(['racine:groupes', 'sec-aaaaaa'])
    const sans = composer([stat('groupes'), stat('phenologie')], 'page', ['groupes', 'phenologie'])
    expect(sans.modePage).toBe(false)
    expect(sans.groupes).toHaveLength(1)
  })

  it('fiche, toutes les sections indisponibles : le mode reste « page », seuls les groupes sans titre restent', () => {
    // `fiche.especes` n'est rendable qu'en contexte taxon : la section n'a aucun membre rendable en espèce.
    const blocs = [stat('phenologie'), section('sec-aaaaaa', 'Espèces', ['fiche.especes'], { disponibilite: 'taxon' })]
    const { modePage, groupes } = composerAffichage<string>({
      statsOrder: ['phenologie'],
      blocs,
      mode: { titres: 'page', ordre: 'admin' },
      getWidth: () => 'full',
      disponibilite: { ctx: { contexte: 'espece' }, rendables: new Set(['phenologie']) },
    })
    expect(modePage).toBe(true)
    expect(groupes.every((g) => g.section === null)).toBe(true)
    expect(groupes.map((g) => g.id)).toEqual(['racine:phenologie'])
  })
})

// ─── AC12 : libellés des groupes affichés ────────────────────────────────────

const g = (id: string, titre: string | null): Pick<GroupeCompose<string>, 'id' | 'section'> => ({
  id,
  section: titre === null ? null : ({ type: 'section', id, titre, blocs: [] } as never),
})

describe('AC12, libellés des groupes', () => {
  it('section : nom de la rangée et du bouton, titre visible', () => {
    const [l] = libellesDesGroupes([g('sec-aaaaaa', 'Flore')])
    expect(l).toEqual({
      titre: 'Flore',
      titreMasque: null,
      nomRangee: 'Statistiques de la section Flore',
      nomToutEffacer: 'Tout effacer les statistiques de la section Flore',
    })
  })

  it('groupe sans titre en tête de page : nommé par la section suivante, aucun titre masqué', () => {
    const [racine] = libellesDesGroupes([g('racine:groupes', null), g('sec-aaaaaa', 'Flore')])
    expect(racine).toEqual({
      titre: null,
      titreMasque: null,
      nomRangee: 'Autres statistiques, avant la section Flore',
      nomToutEffacer: 'Tout effacer les autres statistiques, avant la section Flore',
    })
  })

  it('groupe sans titre qui suit une section : titre masqué « Autres statistiques » ; en fin de page', () => {
    const [, , fin] = libellesDesGroupes([g('racine:groupes', null), g('sec-aaaaaa', 'Flore'), g('racine:phenologie', null)])
    expect(fin).toEqual({
      titre: null,
      titreMasque: 'Autres statistiques',
      nomRangee: 'Autres statistiques, en fin de page',
      nomToutEffacer: 'Tout effacer les autres statistiques, en fin de page',
    })
  })

  it('les noms sont distincts sur toute la page, même deux groupes sans titre en fin de page', () => {
    const libelles = libellesDesGroupes([
      g('racine:groupes', null),
      g('sec-aaaaaa', 'Flore'),
      g('racine:phenologie', null),
      g('racine:fin', null),
    ])
    const noms = libelles.flatMap((l) => [l.nomRangee, l.nomToutEffacer])
    expect(new Set(noms).size).toBe(noms.length)
    // Le nom accessible commence par le texte visible (WCAG 2.5.3) ; aucun « graphique ».
    for (const l of libelles) expect(l.nomToutEffacer.startsWith('Tout effacer')).toBe(true)
    expect(noms.some((n) => /graphique/i.test(n))).toBe(false)
  })
})

// ─── AC11 : couverture des pilules ───────────────────────────────────────────

describe('AC11, chaque clé pilotable a exactement une pilule dans la page', () => {
  it('territoire, layout à sections résolu (stats ajoutées comprises), rien d’allumé', () => {
    const stocke = {
      version: 1,
      mondes: {
        territoire: {
          blocs: [
            { type: 'stat', cle: 'kpiCards' },
            { type: 'section', id: 'sec-aaaaaa', titre: 'Taxonomie', blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'topEspeces' }] },
            { type: 'section', id: 'sec-bbbbbb', titre: 'Vide', blocs: [] },
            { type: 'stat', cle: 'phenologie' },
          ],
          presentation: { titres: 'page' },
        },
      },
    }
    const { blocs } = resolveLayoutConfig('territoire', stocke, { stats_config: undefined, visu_config: undefined })
    const catalogue = new Set<string>(catalogueDuMonde('territoire'))
    const { groupes } = composerAffichage<string>({ statsOrder: [], blocs, mode: { titres: 'page', ordre: 'admin' }, getWidth: largeurTerritoire as never })
    const pilules = groupes.flatMap((gr) => pilulesDuGroupe(gr.membres, catalogue))
    expect(new Set(pilules).size).toBe(pilules.length)
    expect(new Set(pilules)).toEqual(catalogue)
  })
})
