// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo` : le champ déclaratif `valeursLatines` du registre
 * et le helper unique `libelleValeurFiltre`.
 *
 * ⛔ Contrat : `value = latin`, `label = français`. Seule la chaîne AFFICHÉE est traduite ;
 * la valeur qui circule (store, URL, lien partagé, SQL, ETag) reste le latin.
 */
import { describe, it, expect } from 'vitest'
import {
  FILTER_REGISTRY,
  ARBRE_FILTER_REGISTRY,
  estAxeValeursLatines,
  libelleValeurFiltre,
  libellesValeursFiltre,
  optionsValeursFiltre,
} from '@/lib/filterConfig'
import { getFilterDisplayValue } from '@/utils/filterHelpers'
import { TAXON_LABELS_FR } from '@/lib/taxonLabelsFr'

const RANGS = ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const

describe('AC1 : `valeursLatines` est posé sur les 5 rangs, et nulle part ailleurs', () => {
  it('les 5 entrées de rang le portent', () => {
    for (const k of RANGS) {
      expect(FILTER_REGISTRY.find((f) => f.key === k)?.valeursLatines, k).toBe(true)
    }
  })

  it('aucune autre entrée ne le porte (group2_inpn compris)', () => {
    const autres = FILTER_REGISTRY.filter((f) => !(RANGS as readonly string[]).includes(f.key))
    expect(autres.map((f) => f.key)).toContain('group2_inpn')
    for (const f of autres) expect(f.valeursLatines, f.key).toBeUndefined()
  })

  it('le registre arbre (sous-ensemble) hérite des mêmes déclarations', () => {
    const latins = ARBRE_FILTER_REGISTRY.filter((f) => f.valeursLatines).map((f) => f.key)
    expect(latins).toEqual([...RANGS])
  })

  it('le prédicat reconnaît la clé de registre ET la clé du store', () => {
    for (const f of FILTER_REGISTRY.filter((d) => d.valeursLatines)) {
      expect(estAxeValeursLatines(f.key)).toBe(true)
      expect(estAxeValeursLatines(f.stateKey as string)).toBe(true)
    }
    expect(estAxeValeursLatines('group2_inpn')).toBe(false)
    expect(estAxeValeursLatines('selectedGroup2')).toBe(false)
    expect(estAxeValeursLatines('selectedMois')).toBe(false)
    expect(estAxeValeursLatines('inconnue')).toBe(false)
  })
})

describe('AC2/AC3 : le libellé résolu, sur les deux vocabulaires de clés', () => {
  it.each([
    ['regne', 'Animalia', 'Animaux'],
    ['phylum', 'Chordata', 'Chordés'],
    ['classe', 'Aves', 'Oiseaux'],
    ['ordre', 'Lepidoptera', 'Papillons'],
    ['famille', 'Ardeidae', 'Ardéidés'],
  ])('%s : %s ⇒ %s', (cle, latin, fr) => {
    expect(libelleValeurFiltre(cle, latin)).toBe(fr)
    const stateKey = FILTER_REGISTRY.find((f) => f.key === cle)!.stateKey as string
    expect(libelleValeurFiltre(stateKey, latin)).toBe(fr)
  })
})

describe('AC8 : un taxon absent du dictionnaire reste en latin, sans marqueur', () => {
  it('famille inconnue ⇒ latin inchangé, octet pour octet', () => {
    const inconnue = 'Zzyzxidae'
    expect(TAXON_LABELS_FR[inconnue]).toBeUndefined()
    expect(libelleValeurFiltre('famille', inconnue)).toBe(inconnue)
    expect(libelleValeurFiltre('selectedFamille', inconnue)).toBe(inconnue)
  })
})

describe('AC9 : group2_inpn n’est JAMAIS réécrit, même si sa valeur est une clé du dictionnaire', () => {
  it('une valeur française reste telle quelle', () => {
    expect(libelleValeurFiltre('group2_inpn', 'Oiseaux')).toBe('Oiseaux')
    expect(libelleValeurFiltre('selectedGroup2', 'Insectes')).toBe('Insectes')
  })

  it('exclusion par DÉCLARATION, pas par absence de clé : « Aves » sous group2 reste « Aves »', () => {
    expect(TAXON_LABELS_FR.Aves).toBe('Oiseaux')
    expect(libelleValeurFiltre('group2_inpn', 'Aves')).toBe('Aves')
    expect(libelleValeurFiltre('selectedGroup2', 'Aves')).toBe('Aves')
  })

  it('les axes non taxonomiques ne sont pas touchés', () => {
    expect(libelleValeurFiltre('selectedRedListCategory', 'Aves')).toBe('Aves')
    expect(libelleValeurFiltre('mois', 'Aves')).toBe('Aves')
  })
})

describe('libellesValeursFiltre : scalaire et tableau', () => {
  it('traduit chaque membre d’un tableau, conserve l’ordre', () => {
    expect(libellesValeursFiltre('selectedClasse', ['Aves', 'Zzyzxia', 'Mammalia'])).toEqual([
      'Oiseaux',
      'Zzyzxia',
      'Mammifères',
    ])
  })
  it('traduit un scalaire', () => {
    expect(libellesValeursFiltre('selectedClasse', 'Aves')).toBe('Oiseaux')
  })
  it('laisse passer null/undefined sans les inventer', () => {
    expect(libellesValeursFiltre('selectedClasse', null)).toBeNull()
    expect(libellesValeursFiltre('selectedClasse', undefined)).toBeUndefined()
  })
})

describe('R3, le MIROIR : la `value` n’est JAMAIS traduite', () => {
  it('optionsValeursFiltre : `value` = entrée brute, `label` = libellé résolu', () => {
    const opts = optionsValeursFiltre('classe', ['Aves', 'Mammalia', 'Zzyzxia'])
    for (const o of opts) {
      expect(['Aves', 'Mammalia', 'Zzyzxia']).toContain(o.value)
      expect(o.label).toBe(libelleValeurFiltre('classe', o.value))
    }
    expect(opts.find((o) => o.value === 'Aves')?.label).toBe('Oiseaux')
    // Aucune valeur française n'a remplacé une valeur latine.
    expect(opts.map((o) => o.value)).not.toContain('Oiseaux')
  })

  it('le menu est trié sur ce que le visiteur LIT, pas sur le latin', () => {
    // Latin : Aves < Mammalia < Reptilia ; français : Mammifères < Oiseaux < Reptiles.
    const opts = optionsValeursFiltre('selectedClasse', ['Aves', 'Mammalia', 'Reptilia'])
    expect(opts.map((o) => o.label)).toEqual(['Mammifères', 'Oiseaux', 'Reptiles'])
    expect(opts.map((o) => o.value)).toEqual(['Mammalia', 'Aves', 'Reptilia'])
  })

  it('un axe non latin garde l’ordre reçu (aucune réécriture, aucun re-tri)', () => {
    const recu = ['Oiseaux', 'Amphibiens', 'Insectes']
    const opts = optionsValeursFiltre('group2_inpn', recu)
    expect(opts).toEqual(recu.map((v) => ({ value: v, label: v })))
  })

  it('un rang supra porte ses alias, cherchables par l’écran de choix, sur les deux vocabulaires de clés', () => {
    for (const cle of ['famille', 'selectedFamille']) {
      expect(optionsValeursFiltre(cle, ['Paridae'])).toEqual([{ value: 'Paridae', label: 'Mésanges', alias: ['Paridés'] }])
    }
    expect(optionsValeursFiltre('famille', ['Turdidae'])).toEqual([{ value: 'Turdidae', label: 'Turdidés' }])
  })
})

describe('getFilterDisplayValue : le foyer de rendu des chips applique le registre quand on lui passe la clé', () => {
  it('rang, tableau ⇒ libellés français', () => {
    expect(getFilterDisplayValue(['Aves', 'Mammalia'], undefined, 'selectedClasse')).toBe('Oiseaux, Mammifères')
  })
  it('rang, scalaire ⇒ libellé français', () => {
    expect(getFilterDisplayValue('Aves', undefined, 'selectedClasse')).toBe('Oiseaux')
  })
  it('group2 ⇒ inchangé', () => {
    expect(getFilterDisplayValue(['Aves'], undefined, 'selectedGroup2')).toBe('Aves')
  })
  it('sans clé ⇒ comportement historique (valeur brute)', () => {
    expect(getFilterDisplayValue(['Aves'])).toBe('Aves')
  })
})

describe('Revue adverse : cas limites des libellés', () => {
  it('une valeur héritée du prototype (`__proto__`, `constructor`) sort telle quelle, jamais un objet', () => {
    for (const v of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(libelleValeurFiltre('selectedFamille', v)).toBe(v)
      expect(getFilterDisplayValue(v, undefined, 'selectedFamille')).toBe(v)
    }
  })

  it('deux latins au même libellé : le menu les distingue par le latin, les autres options restent nues', () => {
    const opts = optionsValeursFiltre('classe', ['Actinopteri', 'Aves', 'Actinopterygii'])
    expect(opts).toEqual([
      { value: 'Actinopteri', label: 'Actinoptérygiens (Actinopteri)' },
      { value: 'Actinopterygii', label: 'Actinoptérygiens (Actinopterygii)' },
      { value: 'Aves', label: 'Oiseaux' },
    ])
  })

  it('un seul latin au libellé partagé par le dictionnaire : aucune parenthèse', () => {
    expect(optionsValeursFiltre('classe', ['Actinopterygii'])).toEqual([
      { value: 'Actinopterygii', label: 'Actinoptérygiens' },
    ])
  })

  it('deux valeurs non traduites identiques ne reçoivent pas de parenthèse redondante', () => {
    const opts = optionsValeursFiltre('famille', ['Zzyzxidae', 'Zzyzxidae'])
    for (const o of opts) expect(o.label).toBe('Zzyzxidae')
  })
})
