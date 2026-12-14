// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi } from 'vitest'
import {
  buildFicheShareWorld,
  projectFicheFiltersToShare,
  ficheHasActiveFilters,
  ficheDonneesTabEnabled,
  getBoutonsTeteFiche,
  auMoinsUnBoutonTete,
  type FicheShareWorldInput,
} from '../ficheShareWorld'
import { generateFicheShareLink } from '@/components/fiche-taxon/FicheActionsBar'
import type { FicheFilterState } from '../types'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { FilterState } from '@/types'

/**
 * `buildFicheShareWorld` — builder PUR du `ShareWorld` de la surface fiche (story 14-2b, c3).
 *
 * L'AC4 (parité stricte du lien) se prouve par ORACLE CROISÉ contre `generateFicheShareLink`,
 * la fonction que le bouton « Lien » utilise déjà et que cette story NE MODIFIE PAS. Un golden
 * capturé sur le builder lui-même ne prouverait rien (leçon 14-2a) : il ne ferait que fossiliser
 * ce que le builder fait, y compris s'il diverge du bouton « Lien ».
 */

const EMPTY_FICHE: FicheFilterState = { temporal: null, geographic: null }

/** Oracle AC4 — verbatim le patron du bouton « Lien » (état LIVE brut, sans strip). */
function oracle(
  canonicalPath: string,
  filters: FicheFilterState,
  statsOrder: string[],
  statsDirty: boolean,
): string {
  return generateFicheShareLink(
    canonicalPath,
    filters,
    statsDirty ? statsOrder : undefined,
  )
}

function makeInput(over: Partial<FicheShareWorldInput> = {}): FicheShareWorldInput {
  return {
    canonicalPath: '/espece/60585',
    titre: 'Renard roux',
    rangLabel: 'Espèce',
    filters: EMPTY_FICHE,
    statsOrder: [],
    statsOrderAffiche: [],
    statsDirty: false,
    kpi: { nb_obs: 1234, an_min: 1998, an_max: 2024 },
    shareMode: 'filtered',
    setShareMode: vi.fn(),
    snapshotNow: () => ({ statsOrder: [], statsOrderAffiche: [], filters: {} as FilterState }),
    // `generateFicheShareLink` lit `window.location.origin` : l'oracle et le builder DOIVENT
    // partir du même origin, sinon les URL divergent sur l'hôte pour une raison sans rapport
    // avec la parité qu'on teste.
    origin: window.location.origin,
    ...over,
  }
}

describe('buildFicheShareWorld — pureté et contrat (AC2)', () => {
  it('expose une surface fiche, sans capacité de retrait de filtre (D4)', () => {
    const w = buildFicheShareWorld(makeInput())
    expect(w.surface).toBe('fiche')
    expect(w.removeFilter).toBeUndefined()
  })

  it('applique la tabsPolicy fiche : Partager + Données (donnees ∈ défauts depuis 14-8), QR + réseaux (D3, AC5)', () => {
    // AU REPOS (aucune config, beta OFF). Depuis 14-8, `donnees` est dans les défauts fiche (pas de
    // flag beta) ⇒ il apparaît. `pdf`/`fiche_synthese` restent masqués (gate beta OFF).
    // Forme D6 (14-5) : `tabs` ordonné + `options` Record résolu.
    const { tabs, options } = buildFicheShareWorld(makeInput()).tabsPolicy
    expect(tabs).toEqual(['partager', 'donnees'])
    expect(options).toEqual({
      qrcode: true, social: true,
      fiche_officielle: false, integrer: false, presenter: false, composition: false,
    })
  })

  // ── D4 — le gate beta côté fiche est PORTEUR, pas décoratif ──

  it('D4 : la composition AUTORISE pdf/fiche_synthese — seul le gate beta les masque', () => {
    // ⚠️ Ce test est ce qui empêche le test « 1 seul onglet » ci-dessus d'être VACUOUS. Avec
    // beta ON, les 3 onglets apparaissent : preuve que `share_config.fiche.tabs` les contient
    // bel et bien, et donc que retirer `gateTabs` du builder les exposerait sur la fiche.
    const { tabs } = buildFicheShareWorld(makeInput({
      adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
    })).tabsPolicy
    // 14-8 : `donnees` (sans flag beta) s'ajoute aux 3 onglets débloqués par le gate beta.
    expect(tabs).toEqual(['partager', 'pdf', 'fiche_synthese', 'donnees'])
  })

  it('D4 : le gate est à SENS UNIQUE — beta n\'allume pas ce que la composition n\'expose pas', () => {
    const { tabs, options } = buildFicheShareWorld(makeInput({
      adminShareConfig: {
        territoire: { tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'], options: { partager: [] } },
        fiche: { tabs: ['partager'], options: { partager: ['qrcode'] } },
      },
      adminBetaFeatures: { pdf: true, fiche_synthese: true, presentation: true },
    })).tabsPolicy
    expect(tabs).toEqual(['partager'])
    // …et la composition territoire ne fuit pas sur la fiche (surfaces étanches).
    expect(tabs).not.toContain('donnees')
    expect(options.presenter).toBe(false)
  })

  it('la fiche est pilotable par surface : un `share_config.fiche` custom est respecté (AC8)', () => {
    const { tabs, options } = buildFicheShareWorld(makeInput({
      adminShareConfig: {
        territoire: { tabs: [], options: { partager: [] } },
        fiche: { tabs: [], options: { partager: ['social'] } },
      },
    })).tabsPolicy
    expect(tabs).toEqual([])
    expect(options.social).toBe(true)
    expect(options.qrcode).toBe(false)
  })

  it('porte l’identité reçue en props (jamais lue d’un store)', () => {
    const w = buildFicheShareWorld(makeInput({ titre: 'Aves', rangLabel: 'Classe' }))
    expect(w.identity).toEqual({ nomZone: 'Aves', typeLabel: 'Classe', typeLabelSingular: 'Classe' })
  })

  it('ne crash pas et neutralise les stats quand le KPI est null (loading — D6)', () => {
    const w = buildFicheShareWorld(makeInput({ kpi: null }))
    expect(w.stats.ficheStats.nbObs).toBe(0)
    expect(w.stats.periodeMin).toBe(0)
    expect(w.stats.periodeMax).toBe(0)
    // terrainStats est NON nullable dans le contrat : neutre structuré obligatoire.
    expect(w.stats.terrainStats.topEspecesMois).toEqual([])
    expect(w.stats.terrainStats.phenoParMois).toEqual([])
    expect(w.stats.activeSpeciesData).toBeNull()
    expect(w.speciesData).toBeNull()
    expect(w.communeData).toBeNull()
  })

  it('coalesce les bornes de période nullables du KPI', () => {
    const w = buildFicheShareWorld(makeInput({ kpi: { nb_obs: 3, an_min: null, an_max: null } }))
    expect(w.stats.periodeMin).toBe(0)
    expect(w.stats.periodeMax).toBe(0)
    expect(w.stats.ficheStats.anneeRecente).toBe(0)
  })

  it('notify est un no-op qui ne jette pas quand la prop est absente (repli D5)', () => {
    const w = buildFicheShareWorld(makeInput())
    expect(() => w.notify({ type: 'success', message: 'x' })).not.toThrow()
  })

  // ── 14-6 / T3 — la dette D5 (échec de copie SILENCIEUX) est corrigée : le world délègue à la
  // prop `notify` injectée par le call-site autorisé (jamais un import de store dans le builder). ──
  it('world.notify délègue à la prop notify quand fournie (dette D5 corrigée, AC6)', () => {
    const spy = vi.fn()
    const w = buildFicheShareWorld(makeInput({ notify: spy }))
    w.notify({ type: 'error', message: 'Échec de la copie' })
    expect(spy).toHaveBeenCalledWith({ type: 'error', message: 'Échec de la copie' })
  })

  // ── 14-6 / T4 — bout-en-bout dans le world : la pastille lieu porte le NOM, l'URL reste sur le CODE. ──
  it('câble resolveLieuLabel dans world.filters SANS polluer le lien (AC7)', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, geographic: ['80004'] },
      resolveLieuLabel: (code) => (code === '80004' ? 'Abbeville' : code),
    }))
    // Pastille (rendue depuis world.filters) : le nom.
    expect(w.filters.lieu).toEqual(['Abbeville'])
    expect(w.snapshot().filters.lieu).toEqual(['Abbeville'])
    // Le résumé lisible (contextLine) porte aussi le nom, jamais le code.
    expect(w.contextLine).toContain('Abbeville')
    // Le LIEN, lui, reste sur le code (l'URL ne doit pas partir avec un libellé).
    expect(w.activeUrl).toContain('80004')
    expect(w.activeUrl).not.toContain('Abbeville')
  })
})

// ── 14-6 / T2 — gate du bouton « Télécharger » : réutilise le FOYER UNIQUE de composition (pas un
// `includes` dupliqué). Depuis 14-8, défauts fiche = `donnees` présent ⇒ bouton allumé au repos. ──
describe('ficheDonneesTabEnabled — gate du bouton Télécharger (T2, AC3)', () => {
  it('true avec la composition fiche par DÉFAUT (donnees ∈ défauts depuis 14-8)', () => {
    expect(ficheDonneesTabEnabled(null, null)).toBe(true)
    expect(ficheDonneesTabEnabled(undefined, undefined)).toBe(true)
  })

  it('false quand un tenant RETIRE donnees de share_config.fiche.tabs (le gate ferme toujours)', () => {
    expect(ficheDonneesTabEnabled({
      territoire: { tabs: [], options: { partager: [] } },
      fiche: { tabs: ['partager', 'pdf', 'fiche_synthese'], options: { partager: [] } },
    }, null)).toBe(false)
  })

  it('true quand share_config.fiche.tabs inclut donnees', () => {
    expect(ficheDonneesTabEnabled({
      territoire: { tabs: [], options: { partager: [] } },
      fiche: { tabs: ['partager', 'donnees'], options: { partager: [] } },
    }, null)).toBe(true)
  })

  it('sens unique : beta n’allume pas donnees si la composition fiche ne l’expose pas', () => {
    // `donnees` n'a aucun flag beta : sa seule présence dans la composition suffit. Ici la
    // composition territoire l'expose mais PAS la fiche ⇒ false (surfaces étanches).
    expect(ficheDonneesTabEnabled({
      territoire: { tabs: ['donnees'], options: { partager: [] } },
      fiche: { tabs: ['partager'], options: { partager: [] } },
    }, { pdf: true, fiche_synthese: true, presentation: true })).toBe(false)
  })

  it('cohérent avec tabsPolicy.tabs du world (même foyer, aucune dérive)', () => {
    const cfg = {
      territoire: { tabs: [], options: { partager: [] } },
      fiche: { tabs: ['partager', 'donnees'] as const, options: { partager: [] } },
    }
    const w = buildFicheShareWorld(makeInput({ adminShareConfig: cfg }))
    expect(w.tabsPolicy.tabs.includes('donnees')).toBe(ficheDonneesTabEnabled(cfg, null))
  })
})

describe('getBoutonsTeteFiche — boutons de l’en-tête des fiches (backlog-fiche-actions-tete-reglables)', () => {
  const TOUS = { telecharger: true, partager: true, lien: true }
  const territoire = { tabs: [], options: { partager: [] } }
  const fiche = (extra: Record<string, unknown>) =>
    ({ territoire, fiche: { tabs: ['partager', 'donnees'], options: { partager: [] }, ...extra } }) as never

  it('AC1 : share_config absent, fiche absente ou champ boutons absent ⇒ les trois', () => {
    expect(getBoutonsTeteFiche(null, null)).toEqual(TOUS)
    expect(getBoutonsTeteFiche(undefined, undefined)).toEqual(TOUS)
    expect(getBoutonsTeteFiche({ territoire } as never, null)).toEqual(TOUS)
    expect(getBoutonsTeteFiche(fiche({}), null)).toEqual(TOUS)
  })

  it('AC1 : share_config écrite en SQL avec une fiche partielle ⇒ défauts, donc les trois', () => {
    expect(getBoutonsTeteFiche({ territoire, fiche: { boutons: [] } } as never, null)).toEqual(TOUS)
  })

  it('AC1 : un champ boutons illisible (SQL brut) ⇒ les trois, jamais un crash', () => {
    expect(getBoutonsTeteFiche(fiche({ boutons: 'lien' }), null)).toEqual(TOUS)
  })

  it('AC2 : boutons [] ⇒ aucun, jamais « réparé » en défauts', () => {
    const b = getBoutonsTeteFiche(fiche({ boutons: [] }), null)
    expect(b).toEqual({ telecharger: false, partager: false, lien: false })
    expect(auMoinsUnBoutonTete(b)).toBe(false)
  })

  it('AC2 : boutons [lien] ⇒ Lien seul', () => {
    const b = getBoutonsTeteFiche(fiche({ boutons: ['lien'] }), null)
    expect(b).toEqual({ telecharger: false, partager: false, lien: true })
    expect(auMoinsUnBoutonTete(b)).toBe(true)
  })

  it('AC3 : Télécharger demandé mais donnees absent de fiche.tabs ⇒ masqué (double condition)', () => {
    const cfg = { territoire, fiche: { tabs: ['partager'], options: { partager: [] }, boutons: ['telecharger', 'lien'] } } as never
    expect(getBoutonsTeteFiche(cfg, null)).toEqual({ telecharger: false, partager: false, lien: true })
    // Les trois retirés par la double condition : aucune case d'actions.
    const seul = { territoire, fiche: { tabs: ['partager'], options: { partager: [] }, boutons: ['telecharger'] } } as never
    expect(auMoinsUnBoutonTete(getBoutonsTeteFiche(seul, null))).toBe(false)
  })

  it('AC3 : les flags beta ne changent jamais Partager ni Lien', () => {
    const allumes = { pdf: true, fiche_synthese: true, presentation: true }
    for (const boutons of [[], ['partager'], ['lien'], ['partager', 'lien']]) {
      const cfg = fiche({ boutons })
      const off = getBoutonsTeteFiche(cfg, null)
      const on = getBoutonsTeteFiche(cfg, allumes)
      expect(on.partager).toBe(off.partager)
      expect(on.lien).toBe(off.lien)
    }
  })
})

describe('projectFicheFiltersToShare — pastilles (AC6, D2)', () => {
  it('projette chaque axe fiche sur sa clé territoire équivalente', () => {
    const p = projectFicheFiltersToShare({
      temporal: [5, 6],
      geographic: ['80021'],
      annee: { min: 2010, max: 2020 },
      selectedAnnees: [2015],
      listeRouge: ['EN'],
      statutReglementaire: ['PN'],
      taxo: ['Aves'],
    })
    expect(p.selectedMois).toEqual([5, 6])
    expect(p.lieu).toEqual(['80021'])
    expect(p.anneeDebut).toBe(2010)
    expect(p.anneeFin).toBe(2020)
    expect(p.selectedAnnee).toEqual([2015])
    expect(p.selectedRedListCategory).toEqual(['EN'])
    expect(p.selectedStatutReglementaire).toEqual(['PN'])
    expect(p.taxo).toEqual(['Aves'])
  })

  it('n’émet AUCUNE pastille pour taxoCol / groupe / excludeIncompleteYear', () => {
    // taxoCol = qualificatif de l'axe taxo (jamais une contrainte autonome) ;
    // groupe/excludeIncompleteYear ne sont PAS sérialisés par serializeFicheShareState
    // ⇒ les afficher promettrait un filtre que le lien ne porte pas.
    const p = projectFicheFiltersToShare({
      ...EMPTY_FICHE,
      taxo: ['Aves'],
      taxoCol: 'ordre',
      groupe: ['Oiseaux'],
      excludeIncompleteYear: true,
    })
    expect(p.taxoCol).toBeUndefined()
    expect(p.groupe).toBeUndefined()
    expect(p.selectedGroup2).toBeNull()
    // `excludeIncompleteYear` existe (clé de FilterState) mais reste INERTE : le tronc
    // l'exclut des pastilles (:852) et `isExcludableFilterKey` l'exclut de hasActiveFilters.
    expect(ficheHasActiveFilters(projectFicheFiltersToShare({ ...EMPTY_FICHE, excludeIncompleteYear: true })))
      .toBe(false)
  })

  it('rend null tout axe vide (jamais de pastille fantôme)', () => {
    const p = projectFicheFiltersToShare({
      temporal: [],
      geographic: [],
      taxo: [],
      listeRouge: [],
      statutReglementaire: [],
      selectedAnnees: [],
      annee: null,
    })
    expect(p.selectedMois).toBeNull()
    expect(p.lieu).toBeNull()
    expect(p.taxo).toBeNull()
    expect(p.selectedRedListCategory).toBeNull()
    expect(p.selectedStatutReglementaire).toBeNull()
    expect(p.selectedAnnee).toBeNull()
    expect(p.anneeDebut).toBeNull()
    expect(p.anneeFin).toBeNull()
    expect(ficheHasActiveFilters(p)).toBe(false)
  })

  it('pose toutes les clés de FilterState (base complète, val=null)', () => {
    const p = projectFicheFiltersToShare(EMPTY_FICHE)
    // Le tronc fait `Object.entries(filters)` : une clé manquante n'est pas une erreur, mais
    // la base complète garantit l'assignabilité à FilterState (D2) sans cast.
    expect(p.selectedGroupe).toBeNull()
    expect(p.selectedEspece).toBeNull()
    expect(p.activeFilters).toEqual([])
  })

  it('ficheHasActiveFilters détecte un axe réellement contraint', () => {
    expect(ficheHasActiveFilters(projectFicheFiltersToShare({ ...EMPTY_FICHE, temporal: 5 }))).toBe(true)
    expect(ficheHasActiveFilters(projectFicheFiltersToShare({ ...EMPTY_FICHE, taxo: ['Aves'] }))).toBe(true)
    expect(ficheHasActiveFilters(projectFicheFiltersToShare(EMPTY_FICHE))).toBe(false)
  })

  // ── 14-6 / T4 — dette pastille « Lieu » : la résolution code → nom se fait À LA PROJECTION,
  // pas dans le helper `formatFilterValue` (qui, lui, reste ignorant du nom des zones). ──
  it('résout le lieu via resolveLieuLabel quand fourni (code → nom, multi)', () => {
    const p = projectFicheFiltersToShare(
      { ...EMPTY_FICHE, geographic: ['80004', '80021'] },
      (code) => ({ '80004': 'Abbeville', '80021': 'Amiens' } as Record<string, string>)[code] ?? code,
    )
    expect(p.lieu).toEqual(['Abbeville', 'Amiens'])
  })

  it('résout un lieu mono (chaîne) et retombe sur le code pour un inconnu', () => {
    expect(projectFicheFiltersToShare({ ...EMPTY_FICHE, geographic: '80004' }, () => 'Abbeville').lieu)
      .toBe('Abbeville')
    // Repli : code non résolu ⇒ le code reste visible (le filtre reste révocable, jamais masqué).
    expect(projectFicheFiltersToShare({ ...EMPTY_FICHE, geographic: ['99999'] }, (c) => c).lieu)
      .toEqual(['99999'])
  })

  it('sans resolveLieuLabel, la pastille lieu reste le code brut (repli)', () => {
    expect(projectFicheFiltersToShare({ ...EMPTY_FICHE, geographic: ['80004'] }).lieu).toEqual(['80004'])
  })
})

describe('snapshot()', () => {
  it('expose hasActiveFilters + un filterSummary libellé en français (AC6)', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, temporal: 5, listeRouge: ['EN'] },
    }))
    const s = w.snapshot()
    expect(s.hasActiveFilters).toBe(true)
    // jamais une clé brute type `listeRouge`
    expect(s.filterSummary).toContain('Mois')
    expect(s.filterSummary).toContain('Liste rouge')
    expect(s.filterSummary).not.toContain('listeRouge')
    expect(s.filterSummary).not.toContain('temporal')
  })

  it('résumé « Taxon » : le nom français de la valeur, jamais le latin quand un nom existe (backlog-noms-fr-4)', () => {
    const s = buildFicheShareWorld(makeInput({ filters: { ...EMPTY_FICHE, taxo: ['Pieridae'] } })).snapshot()
    expect(s.filterSummary).toBe('Taxon : Piéridés')
    // D-N2 : la valeur projetée (pastilles, lien) reste latine.
    expect(s.filters.taxo).toEqual(['Pieridae'])
  })

  it('rend un résumé vide et hasActiveFilters=false sur une fiche fraîche', () => {
    const s = buildFicheShareWorld(makeInput()).snapshot()
    expect(s.hasActiveFilters).toBe(false)
    expect(s.filterSummary).toBe('')
  })

  it('masque activeFicheFilterSummary en mode full', () => {
    const filters: FicheFilterState = { ...EMPTY_FICHE, temporal: 5 }
    expect(buildFicheShareWorld(makeInput({ filters, shareMode: 'filtered' })).stats.activeFicheFilterSummary)
      .not.toBe('')
    expect(buildFicheShareWorld(makeInput({ filters, shareMode: 'full' })).stats.activeFicheFilterSummary)
      .toBe('')
  })

  it('snapshotNow projette (et ne caste pas) l’état frais du store', () => {
    const w = buildFicheShareWorld(makeInput({
      snapshotNow: () => ({
        statsOrder: ['a'],
        statsOrderAffiche: ['a'],
        filters: projectFicheFiltersToShare({ ...EMPTY_FICHE, temporal: 7 }),
      }),
    }))
    const snap = w.snapshotNow()
    expect(snap.statsOrder).toEqual(['a'])
    expect(snap.filters.selectedMois).toBe(7)
  })
})

describe('AC4 — parité stricte du lien (oracle croisé contre generateFicheShareLink)', () => {
  const CASES: Array<{ nom: string; filters: FicheFilterState; statsOrder: string[]; statsDirty: boolean; path: string }> = [
    {
      nom: 'état vide (fiche fraîche)',
      filters: EMPTY_FICHE,
      statsOrder: [], statsDirty: false,
      path: '/espece/60585',
    },
    {
      nom: 'mois + liste rouge',
      filters: { ...EMPTY_FICHE, temporal: [5, 6], listeRouge: ['EN', 'VU'] },
      statsOrder: [], statsDirty: false,
      path: '/espece/60585',
    },
    {
      nom: 'stats dirty (?stats= encodé)',
      filters: { ...EMPTY_FICHE, temporal: 5 },
      statsOrder: ['kpi', 'phenoMois'], statsDirty: true,
      path: '/taxon/famille/186141',
    },
    {
      nom: 'tous axes + plage année, sur fiche taxon supra',
      filters: {
        temporal: 3,
        geographic: ['80021', '80022'],
        annee: { min: 2010, max: 2020 },
        selectedAnnees: [2015, 2016],
        taxo: ['Aves'],
        listeRouge: ['EN'],
        statutReglementaire: ['PN'],
      },
      statsOrder: ['kpi'], statsDirty: true,
      path: '/taxon/classe/212',
    },
    {
      nom: 'année de début par défaut admin seule (encodée comme un filtre normal)',
      filters: { ...EMPTY_FICHE, annee: { min: 2015, max: null } },
      statsOrder: [], statsDirty: false,
      path: '/espece/60585',
    },
    {
      nom: 'statsOrder présent mais NON dirty (ordre seed non encodé)',
      filters: EMPTY_FICHE,
      statsOrder: ['kpi', 'phenoMois'], statsDirty: false,
      path: '/espece/60585',
    },
  ]

  it.each(CASES)('byte-identique au bouton « Lien » — $nom', ({ filters, statsOrder, statsDirty, path }) => {
    const w = buildFicheShareWorld(makeInput({
      canonicalPath: path, filters, statsOrder, statsDirty,
      shareMode: 'filtered',
    }))
    const attendu = oracle(path, filters, statsOrder, statsDirty)
    expect(w.serializeLink({ mode: 'quick' })).toBe(attendu)
    expect(w.activeUrl).toBe(attendu)
  })

  it('état vide ⇒ URL canonique NUE (aucun « ? », AC-7.1)', () => {
    const w = buildFicheShareWorld(makeInput())
    expect(w.activeUrl).toBe(`${window.location.origin}/espece/60585`)
    expect(w.activeUrl).not.toContain('?')
  })

  it('année de début par défaut admin ⇒ PRÉSENTE dans le lien ET les pastilles (parité territoire)', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, annee: { min: 2015, max: null } },
    }))
    expect(w.activeUrl).toContain('annee_min=2015')
    // Même source pour le lien et les pastilles : la modale affiche « Depuis l'année : 2015 »
    // exactement comme le lien le porte (aucun strip, comme côté territoire).
    expect(w.filters.anneeDebut).toBe(2015)
    expect(w.snapshot().hasActiveFilters).toBe(true)
    expect(w.snapshot().filterSummary).toContain('2015')
  })

  it('une année saisie (min seul) est encodée', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, annee: { min: 2018, max: null } },
    }))
    expect(w.activeUrl).toContain('annee_min=2018')
    expect(w.filters.anneeDebut).toBe(2018)
  })

  it('shareMode « full » ⇒ URL nue même avec des filtres actifs', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, temporal: [5, 6], listeRouge: ['EN'] },
      statsOrder: ['kpi'], statsDirty: true,
      shareMode: 'full',
    }))
    expect(w.activeUrl).toBe(`${window.location.origin}/espece/60585`)
    expect(w.serializeLink({ mode: 'quick' })).toBe(`${window.location.origin}/espece/60585`)
  })

  // 14-3 (D11) : l'ex-test « les modes present/data retombent sur quick » a disparu avec les modes
  // (`ShareLinkMode = 'quick'`). Rien à re-porter : il décrivait un repli, pas une capacité fiche.

  // AC7 / D3 — LE test de la mort de la dette D7 : le tronc rendait « Territoire filtré/entier »
  // en dur, y compris sur une fiche. Le libellé est désormais une donnée du world.
  it('expose des scopeLabels FICHE — aucun libellé « Territoire » (dette D7, AC7)', () => {
    const w = buildFicheShareWorld(makeInput({ filters: EMPTY_FICHE }))
    expect(w.scopeLabels).toEqual({ filtered: 'Vue filtrée', full: 'Fiche complète' })
    expect(w.scopeLabels.filtered).not.toMatch(/territoire/i)
    expect(w.scopeLabels.full).not.toMatch(/territoire/i)
  })

  it('contextLine : présent si filtre actif, undefined sinon (§4ter)', () => {
    const sans = buildFicheShareWorld(makeInput({ filters: EMPTY_FICHE }))
    expect(sans.contextLine).toBeUndefined()
    const avec = buildFicheShareWorld(makeInput({ filters: { ...EMPTY_FICHE, temporal: 5 } }))
    expect(avec.contextLine).toContain('Le lien ouvrira')
    expect(avec.contextLine).not.toMatch(/territoire/i)
  })

  it('ignore meta/options — parseFicheShareState ne les restaure pas', () => {
    const w = buildFicheShareWorld(makeInput({ filters: { ...EMPTY_FICHE, temporal: 5 } }))
    const nu = w.serializeLink({ mode: 'quick' })
    const orne = w.serializeLink({
      mode: 'quick',
      meta: { titre: 'x' },
      options: { viewPresent: true, lock: true, expiresMs: 1893456000000, pinHash: 'abcd', cite: 'x' },
    })
    expect(orne).toBe(nu)
    expect(orne).not.toContain('view=')
    expect(orne).not.toContain('pin=')
    expect(orne).not.toContain('expires=')
  })

  it('origin vide (SSR) ⇒ activeUrl vide (parité ShareContext:159)', () => {
    const w = buildFicheShareWorld(makeInput({ origin: '' }))
    expect(w.activeUrl).toBe('')
  })
})

describe('périodes fiche corrigées par les filtres année', () => {
  it('honore la borne basse d’une plage', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, annee: { min: 2010, max: 2015 } },
    }))
    expect(w.stats.fichePeriodeDebut).toBe(2010)
    expect(w.stats.fichePeriodeFin).toBe(2015)
  })

  it('honore un set d’années cliquées quand aucune plage n’est posée', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, selectedAnnees: [2012, 2019, 2016] },
    }))
    expect(w.stats.fichePeriodeDebut).toBe(2012)
    expect(w.stats.fichePeriodeFin).toBe(2019)
  })

  it('retombe sur la période KPI en mode full', () => {
    const w = buildFicheShareWorld(makeInput({
      filters: { ...EMPTY_FICHE, annee: { min: 2010, max: 2015 } },
      shareMode: 'full',
    }))
    expect(w.stats.fichePeriodeDebut).toBe(1998)
    expect(w.stats.fichePeriodeFin).toBe(2024)
  })
})

describe('buildFicheShareWorld — threading ficheRepartition (story 14-8, AC3)', () => {
  const ROWS: TerritoireBreakdownRow[] = [
    { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2010, mois_obs: 5, nb_obs: 7 },
  ]

  it('peuple `ficheRepartition` quand `repartitionRows` est fourni (rows + filters bruts + identité)', () => {
    const filters: FicheFilterState = { ...EMPTY_FICHE, geographic: '80004' }
    const w = buildFicheShareWorld(makeInput({ repartitionRows: ROWS, filters, titre: 'Renard roux' }))
    expect(w.ficheRepartition).toBeDefined()
    expect(w.ficheRepartition!.rows).toBe(ROWS)
    // `filters` transporté BRUT (le builder CSV applique `filterRows` lui-même).
    expect(w.ficheRepartition!.filters).toEqual(filters)
    // Identité : cd_ref = dernier segment du chemin canonique, nom = titre.
    expect(w.ficheRepartition!.identity).toEqual({ cdRef: '60585', nomTaxon: 'Renard roux' })
  })

  it('dérive le cd_ref d\'un chemin taxon supra (dernier segment)', () => {
    const w = buildFicheShareWorld(makeInput({
      canonicalPath: '/taxon/famille/186141',
      titre: 'Corvidés',
      repartitionRows: ROWS,
    }))
    expect(w.ficheRepartition!.identity).toEqual({ cdRef: '186141', nomTaxon: 'Corvidés' })
  })

  it('transmet le taxon à nommer au CSV (backlog-noms-fr-4, D-N12), sans toucher nomTaxon', () => {
    const taxon = { rang: 'famille' as const, latin: 'Corvidae' }
    const w = buildFicheShareWorld(makeInput({ canonicalPath: '/taxon/famille/186141', titre: 'Corvidae', repartitionRows: ROWS, taxon }))
    expect(w.ficheRepartition!.identity).toEqual({ cdRef: '186141', nomTaxon: 'Corvidae', taxon })
  })

  it('fiche supra : le titre affiché est français, `nom_taxon` et le fichier gardent le latin (backlog-noms-fr-4, AC5)', () => {
    const w = buildFicheShareWorld(makeInput({
      canonicalPath: '/taxon/classe/185961', titre: 'Oiseaux', nomTaxonExport: 'Aves', repartitionRows: ROWS,
      taxon: { rang: 'classe', latin: 'Aves' },
    }))
    expect(w.identity.nomZone).toBe('Oiseaux')
    expect(w.ficheRepartition!.identity).toEqual({ cdRef: '185961', nomTaxon: 'Aves', taxon: { rang: 'classe', latin: 'Aves' } })
  })

  it('accepte `repartitionRows: []` (matière non chargée / tooLarge) — champ présent, rows vide', () => {
    const w = buildFicheShareWorld(makeInput({ repartitionRows: [] }))
    expect(w.ficheRepartition).toBeDefined()
    expect(w.ficheRepartition!.rows).toEqual([])
  })

  it('laisse `ficheRepartition` undefined quand `repartitionRows` est absent (legacy)', () => {
    const w = buildFicheShareWorld(makeInput())
    expect(w.ficheRepartition).toBeUndefined()
  })
})

describe('périmètre de la fiche espèce (story backlog-fiche-espece-perimetre-sous-especes, AC16)', () => {
  const AVEC: FicheFilterState = { ...EMPTY_FICHE, perimetreEspece: 'avec_sous_especes' }

  it('lien « Vue filtrée » : porte `sse=1` ; « Fiche complète » : URL nue', () => {
    const filtre = buildFicheShareWorld(makeInput({ filters: AVEC, shareMode: 'filtered' }))
    expect(filtre.serializeLink({ mode: 'quick' })).toContain('sse=1')
    const complet = buildFicheShareWorld(makeInput({ filters: AVEC, shareMode: 'full' }))
    expect(complet.serializeLink({ mode: 'quick' })).toBe(`${window.location.origin}/espece/60585`)
  })

  it('compte comme un filtre actif, libellé « Périmètre » accordé au nombre de sous-espèces', () => {
    const s = buildFicheShareWorld(makeInput({ filters: AVEC, nbSousEspeces: 1 })).snapshot()
    expect(s.hasActiveFilters).toBe(true)
    expect(s.filterSummary).toContain('Périmètre : Avec sa sous-espèce')
    expect(s.filterSummary).not.toContain('perimetreEspece')
  })

  it('« Espèce seule » : ni pastille ni filtre actif', () => {
    const projete = projectFicheFiltersToShare({ ...EMPTY_FICHE, perimetreEspece: 'seule' })
    expect(projete.perimetreEspece).toBeNull()
    expect(ficheHasActiveFilters(projete)).toBe(false)
  })
})
