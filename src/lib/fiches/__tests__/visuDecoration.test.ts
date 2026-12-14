// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — seam de lecture publique de la décoration fiche
 * (story backlog-admin-parite-personnaliser-icone-titre, T5 / AC17 / AC18).
 *
 * ⚠️ Ce que ces tests protègent tient en une phrase : **sans override, le rendu public est
 * strictement inchangé**. C'est l'assertion la plus importante de la story — le porteur de
 * décoration est un état de module, et un état de module qui « fuit » se manifeste par des
 * titres d'une fiche qui apparaissent sur une autre.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  setFicheVisuDecorations,
  resetFicheVisuDecorations,
  ficheVisuLabelOverride,
  ficheVisuTitreAltOverride,
  ficheVisuIconOverride,
} from '../visuDecoration'
import { ficheVisuLabel, ficheVisuRegistryLabel } from '../registry'

const KEY = 'phenologie'

beforeEach(() => {
  resetFicheVisuDecorations()
})

describe('AC17 — cascade override > défaut > vide', () => {
  it('aucune décoration installée → `ficheVisuLabel` rend EXACTEMENT le registre', () => {
    expect(ficheVisuLabel(KEY)).toBe(ficheVisuRegistryLabel(KEY))
    expect(ficheVisuLabelOverride(KEY)).toBeUndefined()
    expect(ficheVisuTitreAltOverride(KEY)).toBeUndefined()
    expect(ficheVisuIconOverride(KEY)).toBeUndefined()
  })

  it('`visu_config` SANS champ de décoration → rendu inchangé (INV-E)', () => {
    setFicheVisuDecorations({ hidden: { 'fiche.kpi': true } })
    expect(ficheVisuLabel(KEY)).toBe(ficheVisuRegistryLabel(KEY))
    expect(ficheVisuIconOverride(KEY)).toBeUndefined()
  })

  it('override de nom → il gagne sur le registre', () => {
    setFicheVisuDecorations({ label: { [KEY]: 'Saisonnalité' } })
    expect(ficheVisuLabel(KEY)).toBe('Saisonnalité')
  })

  it('override sur UNE clé ne déborde pas sur les autres', () => {
    setFicheVisuDecorations({ label: { [KEY]: 'Saisonnalité' } })
    expect(ficheVisuLabel('listesRouges')).toBe(ficheVisuRegistryLabel('listesRouges'))
  })

  it('valeur BLANCHE ≡ absente (vider le champ revient au défaut, jamais à un titre vide)', () => {
    setFicheVisuDecorations({ label: { [KEY]: '   ' }, titre_alt: { [KEY]: '' }, icone: { [KEY]: ' ' } })
    expect(ficheVisuLabel(KEY)).toBe(ficheVisuRegistryLabel(KEY))
    expect(ficheVisuTitreAltOverride(KEY)).toBeUndefined()
    expect(ficheVisuIconOverride(KEY)).toBeUndefined()
  })

  it('override d’icône rendu à la FORME de `FICHE_STAT_ICON` (insertion en tête de cascade)', () => {
    setFicheVisuDecorations({ icone: { [KEY]: 'Bird' } })
    expect(ficheVisuIconOverride(KEY)).toEqual({ icon: 'Bird' })
    // Pas de `color` : l'admin choisit une icône, jamais sa couleur — la carte retombe sur
    // son accent. Une couleur inventée ici serait un réglage que personne n'a demandé.
    expect(ficheVisuIconOverride(KEY)!.color).toBeUndefined()
  })

  it('`titre_alt` et `label` sont DEUX réglages distincts (miroir du territoire)', () => {
    setFicheVisuDecorations({ label: { [KEY]: 'Nom partout' }, titre_alt: { [KEY]: 'Titre de carte' } })
    expect(ficheVisuLabel(KEY)).toBe('Nom partout')
    expect(ficheVisuTitreAltOverride(KEY)).toBe('Titre de carte')
  })
})

describe('AC18 / rémanence — le porteur ne survit pas au changement de fiche', () => {
  it('un provider SANS `visuConfig` REMET À ZÉRO (pas l’état de la fiche précédente)', () => {
    setFicheVisuDecorations({ label: { [KEY]: 'Saisonnalité' } })
    expect(ficheVisuLabel(KEY)).toBe('Saisonnalité')
    // Navigation client vers une fiche dont la config n'a pas de décoration.
    setFicheVisuDecorations(undefined)
    expect(ficheVisuLabel(KEY)).toBe(ficheVisuRegistryLabel(KEY))
  })

  it('installer une NOUVELLE config remplace intégralement l’ancienne (pas de fusion)', () => {
    setFicheVisuDecorations({ label: { [KEY]: 'A' }, icone: { [KEY]: 'Bird' } })
    setFicheVisuDecorations({ label: { [KEY]: 'B' } })
    expect(ficheVisuLabel(KEY)).toBe('B')
    // Une fusion laisserait `Bird` derrière elle — c'est exactement la fuite à empêcher.
    expect(ficheVisuIconOverride(KEY)).toBeUndefined()
  })
})
