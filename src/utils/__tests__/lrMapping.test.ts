// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { isValidLRFilterValue, categorieListeRouge, couleurCategorieLR, LABEL_TO_CODE } from '../lrMapping'
import { LR_DASHBOARD_RAMP } from '@/lib/iucnColors'

describe('isValidLRFilterValue', () => {
  const availableLabels = [
    'Préoccupation mineure',
    'Vulnérable',
    'Quasi menacé',
    'En danger',
    'Non évalué',
  ]

  it('accepte un label directement présent', () => {
    expect(isValidLRFilterValue('Préoccupation mineure', availableLabels)).toBe(true)
    expect(isValidLRFilterValue('Vulnérable', availableLabels)).toBe(true)
    expect(isValidLRFilterValue('Non évalué', availableLabels)).toBe(true)
  })

  it('accepte un code court dont le label correspondant est disponible', () => {
    expect(isValidLRFilterValue('LC', availableLabels)).toBe(true)
    expect(isValidLRFilterValue('VU', availableLabels)).toBe(true)
    expect(isValidLRFilterValue('NT', availableLabels)).toBe(true)
    expect(isValidLRFilterValue('EN', availableLabels)).toBe(true)
  })

  it('accepte un code court en minuscules', () => {
    expect(isValidLRFilterValue('lc', availableLabels)).toBe(true)
  })

  it("rejette un code court dont le label correspondant n'est pas disponible", () => {
    // CR (En danger critique) absent de availableLabels
    expect(isValidLRFilterValue('CR', availableLabels)).toBe(false)
    // DD (Données insuffisantes) absent
    expect(isValidLRFilterValue('DD', availableLabels)).toBe(false)
  })

  it('rejette une chaîne arbitraire', () => {
    expect(isValidLRFilterValue('XYZ', availableLabels)).toBe(false)
    expect(isValidLRFilterValue('', availableLabels)).toBe(false)
  })

  it('rejette tout quand availableLabels est vide', () => {
    expect(isValidLRFilterValue('LC', [])).toBe(false)
    expect(isValidLRFilterValue('Non évalué', [])).toBe(false)
  })

  it('accepte les variants UPPERCASE/sans accent des labels via mapping', () => {
    expect(isValidLRFilterValue('LC', ['PREOCCUPATION MINEURE'])).toBe(true)
    expect(isValidLRFilterValue('VU', ['VULNERABLE'])).toBe(true)
    expect(isValidLRFilterValue('CR', ["EN DANGER CRITIQUE D'EXTINCTION"])).toBe(true)
  })
})

// Bug rapporté 2026-09-30 : « Statuts listes rouges » (territoire) rendait DEUX barres NT,
// « Quasi menacé » et « Quasi menacée ». Le libellé brut dépend de la Liste rouge de
// rattachement ; la catégorie se lit sur le CODE, comme sur la fiche (`getIucnCategoryLabel`).
describe('categorieListeRouge', () => {
  it('fond les variantes de genre d\'un même code en une seule catégorie', () => {
    expect(categorieListeRouge({ 'Code Statut': 'NT', 'Label Statut': 'Quasi menacé' }))
      .toBe(categorieListeRouge({ 'Code Statut': 'NT', 'Label Statut': 'Quasi menacée' }))
  })

  it('rend le libellé de la fiche (parité), pas le libellé brut de la ligne', () => {
    expect(categorieListeRouge({ 'Code Statut': 'NT', 'Label Statut': 'Quasi menacé' })).toBe('Quasi menacée')
    expect(categorieListeRouge({ 'Code Statut': 'CR', 'Label Statut': "En danger critique d'extinction" })).toBe('En danger critique')
  })

  it('résout le code depuis le libellé quand le code manque', () => {
    expect(categorieListeRouge({ 'Code Statut': '', 'Label Statut': 'Quasi menacé' })).toBe('Quasi menacée')
  })

  it('range l\'absence de liste rouge et NE sous « Non évalué »', () => {
    expect(categorieListeRouge(undefined)).toBe('Non évalué')
    expect(categorieListeRouge(null)).toBe('Non évalué')
    expect(categorieListeRouge({ 'Code Statut': 'NE', 'Label Statut': 'Non évaluée' })).toBe('Non évalué')
  })

  // Story `backlog-lr-badge-disparues-infobulle` : `CR*` a désormais un libellé de catégorie
  // (« Peut-être disparue »), tenu ICI et non dans `IUCN_CATEGORY_LABELS` (dont la garde AC6
  // exempte `CR*`). L'intitulé source est une phrase, illisible comme nom de barre ou d'option.
  it('nomme `CR*` « Peut-être disparue », jamais la phrase source ni le code seul', () => {
    const phrase = "On ne sait pas si l'espèce n'est pas éteinte ou disparue"
    expect(categorieListeRouge({ 'Code Statut': 'CR*', 'Label Statut': phrase })).toBe('Peut-être disparue')
    expect(categorieListeRouge({ 'Code Statut': '', 'Label Statut': phrase })).toBe('Peut-être disparue')
  })

  it('les disparues ne sont jamais « Non évalué »', () => {
    expect(categorieListeRouge({ 'Code Statut': 'RE', 'Label Statut': 'Disparue au niveau régional' })).toBe('Disparue au niveau régional')
    expect(categorieListeRouge({ 'Code Statut': 'EX', 'Label Statut': 'Eteint' })).toBe('Éteinte au niveau mondial')
    expect(categorieListeRouge({ 'Code Statut': 'EW', 'Label Statut': "Eteint à l'état sauvage" })).toBe("Éteinte à l'état sauvage")
  })
})

// Story `backlog-lr-badge-disparues-infobulle` (AC5) : un filtre `RE` posé par lien partagé, ou
// par un clic de Sankey/Bump (qui émettent le code), survivait mal au nettoyage de `FilterBar` :
// `LR_CODE_SET` ignorait les quatre codes, et `LABEL_TO_CODE` leurs libellés.
describe('isValidLRFilterValue : disparues (AC5)', () => {
  const labels = [
    'Disparue au niveau régional',
    'Éteinte au niveau mondial',
    "Éteinte à l'état sauvage",
    'Peut-être disparue',
    'En danger',
  ]

  it.each(['RE', 'EX', 'EW', 'CR*'])('accepte le code %s quand sa catégorie est disponible', (code) => {
    expect(isValidLRFilterValue(code, labels)).toBe(true)
  })

  it('rejette le code quand sa catégorie n’est pas disponible', () => {
    expect(isValidLRFilterValue('RE', ['En danger'])).toBe(false)
    expect(isValidLRFilterValue('CR*', ['En danger critique'])).toBe(false)
  })

  it('résout les libellés BRUTS de la base (genre, accents) vers leur code', () => {
    expect(LABEL_TO_CODE['DISPARUE AU NIVEAU RÉGIONAL']).toBe('RE')
    expect(LABEL_TO_CODE['ETEINT']).toBe('EX')
    expect(LABEL_TO_CODE['ETEINTE AU NIVEAU MONDIAL']).toBe('EX')
    expect(LABEL_TO_CODE["ETEINT À L'ÉTAT SAUVAGE"]).toBe('EW')
    expect(LABEL_TO_CODE['PEUT-ÊTRE DISPARUE']).toBe('CR*')
  })

  // La phrase est le libellé de `CR*` en base (68 lignes sur une base réelle, mesuré le 2026-10-07),
  // jamais celui de `DD` : la mapper sur `DD` rangeait une espèce peut-être disparue parmi les
  // données insuffisantes, dans le sens qui rassure.
  it('la phrase source de `CR*` se résout en `CR*`, plus en `DD`', () => {
    expect(LABEL_TO_CODE["ON NE SAIT PAS SI L'ESPÈCE N'EST PAS ÉTEINTE OU DISPARUE"]).toBe('CR*')
  })
})

describe('couleurCategorieLR', () => {
  it('lit la couleur LR d\'un code court', () => {
    expect(couleurCategorieLR('VU')).toBe(LR_DASHBOARD_RAMP.VU)
  })

  it('lit la couleur LR d\'un libellé affiché, variantes de genre comprises', () => {
    expect(couleurCategorieLR('Préoccupation mineure')).toBe(LR_DASHBOARD_RAMP.LC)
    expect(couleurCategorieLR('Quasi menacée')).toBe(LR_DASHBOARD_RAMP.NT)
    expect(couleurCategorieLR('Quasi menacé')).toBe(LR_DASHBOARD_RAMP.NT)
    expect(couleurCategorieLR('Non applicable')).toBe(LR_DASHBOARD_RAMP.NA)
    expect(couleurCategorieLR('Non évalué')).toBe(LR_DASHBOARD_RAMP['Non évalué'])
  })

  it('peint les disparues avec la rampe, par code comme par libellé, jamais en gris « Non évalué »', () => {
    expect(couleurCategorieLR('RE')).toBe(LR_DASHBOARD_RAMP.RE)
    expect(couleurCategorieLR('Disparue au niveau régional')).toBe(LR_DASHBOARD_RAMP.RE)
    expect(couleurCategorieLR('Éteinte au niveau mondial')).toBe(LR_DASHBOARD_RAMP.EX)
    expect(couleurCategorieLR("Éteinte à l'état sauvage")).toBe(LR_DASHBOARD_RAMP.EW)
    expect(couleurCategorieLR('Peut-être disparue')).toBe(LR_DASHBOARD_RAMP['CR*'])
    for (const c of ['RE', 'EX', 'EW', 'CR*']) {
      expect(couleurCategorieLR(c)).not.toBe(LR_DASHBOARD_RAMP['Non évalué'])
    }
  })

  it('replie sur le gris « Non évalué » pour une catégorie inconnue', () => {
    expect(couleurCategorieLR('Catégorie inconnue')).toBe(LR_DASHBOARD_RAMP['Non évalué'])
  })
})
