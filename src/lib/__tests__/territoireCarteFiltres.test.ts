// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **la traduction des filtres du
 * territoire en query de carte de mailles** (D6).
 *
 * ⛔ **Ce que ce fichier protège est une PARITÉ, et sa rupture serait muette** : la carte de
 * points filtre en mémoire, la carte de mailles doit filtrer au serveur, et les deux doivent
 * retenir la même chose. Un axe oublié ne casse rien — il fait simplement peindre à la carte de
 * mailles plus que ce que le filtre retient, pendant que tous les compteurs de la page, eux,
 * filtrent correctement.
 */
import { describe, it, expect } from 'vitest'
import {
  serializeTerritoireMaillesFiltres,
  cdRefsVisibles,
  aUnFiltreEspece,
} from '@/lib/territoireCarteFiltres'
import type { FilterState } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'

const VIDE: FilterState = {
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedEspece: null,
  selectedMois: null,
  selectedAnnee: null,
  selectedDate: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  activeFilters: [],
} as unknown as FilterState

function q(filters: Partial<FilterState>, species?: Map<string, SpeciesData> | null) {
  return new URLSearchParams(
    serializeTerritoireMaillesFiltres('epci', '200070993', { ...VIDE, ...filters }, species ?? null),
  )
}

describe('Le socle — type et code, toujours', () => {
  it('sans aucun filtre, la query ne porte que la zone', () => {
    const p = q({})
    expect(p.get('type')).toBe('epci')
    expect(p.get('code')).toBe('200070993')
    expect([...p.keys()].sort()).toEqual(['code', 'type'])
  })
})

describe('⛔ `selectedDate` — le piège des PAIRES, et il aurait été muet', () => {
  it('sérialise des paires `YYYY-MM`, jamais un produit d’années × mois', () => {
    // ⛔ Deux dates cliquées en janvier 2020 et juin 2021. Traduites en `annees=2020,2021` +
    // `mois=1,6`, elles deviendraient **quatre** combinaisons — dont janvier 2021 et juin 2020,
    // que le visiteur n'a pas choisis. La carte aurait peint plus que le filtre ne retient, sans
    // qu'un seul compteur de la page ne bouge.
    const p = q({ selectedDate: ['2020-01-15', '2021-06-03'] })
    expect(p.get('dates')).toBe('2020-01,2021-06')
    expect(p.get('annees')).toBeNull()
    expect(p.get('mois')).toBeNull()
  })

  it('accepte une date scalaire comme un tableau', () => {
    expect(q({ selectedDate: '2020-01-15' }).get('dates')).toBe('2020-01')
  })

  it('déduplique — deux jours du même mois valent une paire', () => {
    const p = q({ selectedDate: ['2020-01-15', '2020-01-28'] })
    expect(p.get('dates')).toBe('2020-01')
  })

  it('ignore une date illisible, sans la réparer', () => {
    expect(q({ selectedDate: ['pas-une-date'] }).get('dates')).toBeNull()
  })
})

describe('Les axes temporels', () => {
  it('traduit les mois nommés en numéros', () => {
    // ⚠️ Le type déclaré de `selectedMois` est numérique, mais le produit y met AUSSI des noms
    // français : `convertMonthNamesToNumbers` les accepte explicitement, et c'est ce que les
    // graphiques émettent (`FilterBar`, `PhenoMois`). Le `as` dit cette réalité plutôt que de
    // tester un cas qui n'arrive pas.
    expect(q({ selectedMois: ['Janvier', 'Juin'] as unknown as number[] }).get('mois')).toBe('1,6')
  })

  it('traduit les bornes d’années', () => {
    const p = q({ anneeDebut: 2010, anneeFin: 2020 })
    expect(p.get('annee_min')).toBe('2010')
    expect(p.get('annee_max')).toBe('2020')
  })

  it('⛔ `excludeIncompleteYear` devient une BORNE HAUTE — un filtre que le visiteur ne voit pas', () => {
    // Il est posé par une case à cocher globale, pas par un clic sur un graphique : son absence
    // sur la carte de mailles ne se remarquerait que par un écart de comptes avec le reste de la
    // page. `ObsMap` exclut `p.a >= currentYear` ; la borne haute est donc l'année précédente.
    const p = q({ excludeIncompleteYear: true })
    expect(Number(p.get('annee_max'))).toBe(new Date().getFullYear() - 1)
  })

  it('l’année incomplète n’ÉLARGIT jamais une borne déjà posée', () => {
    const futur = new Date().getFullYear() + 5
    const p = q({ excludeIncompleteYear: true, anneeFin: futur })
    expect(Number(p.get('annee_max'))).toBe(new Date().getFullYear() - 1)
  })

  it('traduit le set d’années cliquées', () => {
    expect(q({ selectedAnnee: [2015, 2018] }).get('annees')).toBe('2015,2018')
  })
})

describe('Les espèces — et l’axe qu’il ne faut SURTOUT pas traduire', () => {
  const species = new Map<string, SpeciesData>([
    ['100', { cdRef: '100', classe: 'Aves', groupe: 'Oiseaux' } as unknown as SpeciesData],
    ['200', { cdRef: '200', classe: 'Mammalia', groupe: 'Mammifères' } as unknown as SpeciesData],
  ])

  it('sans filtre d’espèce, AUCUN `cd_refs` — donc aucune clause SQL', () => {
    // ⚠️ Mesuré : une clause `ANY(2 736 valeurs)` qui n'exclut personne coûte 3 015 528 buffers
    // contre 1 387 182, soit + 117 % pour rien. L'absence de filtre doit rester l'absence de
    // clause, et non « toutes les espèces ».
    expect(q({}, species).get('cd_refs')).toBeNull()
    expect(aUnFiltreEspece(VIDE)).toBe(false)
  })

  it('un filtre taxonomique produit le set retenu', () => {
    const p = q({ selectedClasse: 'Aves' }, species)
    expect(p.get('cd_refs')).toBe('100')
  })

  it('⛔ `selectedGroupe` est IGNORÉ — c’est une mise en évidence, pas un masquage', () => {
    // La carte de points passe les autres groupes en opacité réduite ; elle ne les retire pas.
    // Le traduire en `cd_refs` RETIRERAIT de la carte ce que le produit se contente d'estomper.
    expect(aUnFiltreEspece({ ...VIDE, selectedGroupe: 'Oiseaux' })).toBe(false)
    expect(q({ selectedGroupe: 'Oiseaux' }, species).get('cd_refs')).toBeNull()
  })

  it('un filtre qui ne retient AUCUNE espèce rend un set vide, pas une absence', () => {
    // ⛔ Le « faux réactif » de 18-37 : replier vers la carte pleine ferait croire au visiteur que
    // son filtre n'a rien retiré, alors qu'il a tout retiré.
    const p = q({ selectedClasse: 'Insecta' }, species)
    expect(p.get('cd_refs')).toBe('')
    expect(p.has('cd_refs')).toBe(true)
  })

  it('sans `speciesData`, aucun `cd_refs` — on ne devine pas', () => {
    expect(cdRefsVisibles({ ...VIDE, selectedClasse: 'Aves' }, null)).toBeUndefined()
  })
})

describe('Parité — les axes MASQUANTS sont ceux de `matchesSpeciesFilters`', () => {
  it.each([
    'selectedRegne',
    'selectedPhylum',
    'selectedClasse',
    'selectedGroup2',
    'selectedOrdre',
    'selectedFamille',
    'selectedEspece',
    'selectedRedListCategory',
    'selectedStatutReglementaire',
  ])('%s déclenche le canal `cd_refs`', (axe) => {
    // ⚠️ Cette liste doit rester le miroir exact de ce que `matchesSpeciesFilters` teste, moins
    // `selectedGroupe`. Un axe ajouté là et oublié ici ferait diverger les deux cartes en silence.
    expect(aUnFiltreEspece({ ...VIDE, [axe]: 'quelque-chose' } as FilterState)).toBe(true)
  })

  it('un tableau VIDE ne compte pas comme un filtre', () => {
    expect(aUnFiltreEspece({ ...VIDE, selectedClasse: [] } as unknown as FilterState)).toBe(false)
  })
})
