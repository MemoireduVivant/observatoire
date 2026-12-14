// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` : colonnes de Listes rouges du tableau des
 * espèces patrimoniales. Réglage (AC2), en-têtes (AC3), cellules et tri (AC4), export (AC7).
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS, previewAdminConfigSchema } from '../adminSchemas'
import {
  CLE_STAT_COLONNES_LR,
  MAX_COLONNES_LR,
  PAS_SUR_CETTE_LISTE,
  libelleColonneLr,
  nomsLieuxUniquesParSig,
  resolveColonnesLr,
} from '../colonnesLr'

const schema = ADMIN_SCHEMAS['stats_config']

const item = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  label: key,
  enabled: true,
  visible_by_default: true,
  order: 0,
  ...extra,
})

describe('AC2 — `colonnes_lr` dans l’item `listePatrimoniale` de `stats_config`', () => {
  it('accepte une à trois clés de liste, ordonnées', () => {
    const r = schema.safeParse([item(CLE_STAT_COLONNES_LR, { colonnes_lr: ['LRR|INSEER32', 'LRN|TERFXFR'] })])
    expect(r.success).toBe(true)
  })

  it('un item sans le champ reste valide (statu quo)', () => {
    expect(schema.safeParse([item(CLE_STAT_COLONNES_LR), item('phenologie')]).success).toBe(true)
  })

  it('refuse une quatrième colonne', () => {
    const quatre = ['LRR|INSEER32', 'LRN|TERFXFR', 'LRE|EUROPE', 'LRM|WORLD']
    expect(MAX_COLONNES_LR).toBe(3)
    expect(schema.safeParse([item(CLE_STAT_COLONNES_LR, { colonnes_lr: quatre })]).success).toBe(false)
  })

  it('refuse un doublon, casse et espaces compris', () => {
    const r = schema.safeParse([item(CLE_STAT_COLONNES_LR, { colonnes_lr: ['LRN|TERFXFR', ' lrn|terfxfr '] })])
    expect(r.success).toBe(false)
  })

  it('refuse une clé de FILTRE à trois segments', () => {
    expect(schema.safeParse([item(CLE_STAT_COLONNES_LR, { colonnes_lr: ['LRN|TERFXFR|VU'] })]).success).toBe(false)
  })

  it('refuse le champ sur toute autre stat', () => {
    const r = schema.safeParse([item('phenologie', { colonnes_lr: ['LRN|TERFXFR'] })])
    expect(r.success).toBe(false)
  })

  it('re-poster la sortie du schéma passe (assainisseur idempotent)', () => {
    const entree = [item(CLE_STAT_COLONNES_LR, { colonnes_lr: [' lrr|inseer32', 'LRN|TERFXFR'], defaultIconKey: 'Shield' })]
    const premier = schema.parse(entree)
    expect(schema.safeParse(premier).success).toBe(true)
    // Le champ survit à l'assainissement (les champs d'écran, eux, sont retirés).
    expect((premier as { colonnes_lr?: string[] }[])[0].colonnes_lr).toEqual(['lrr|inseer32', 'LRN|TERFXFR'])
  })

  it('AC10 — le preview du bac à sable porte le champ', () => {
    const r = previewAdminConfigSchema.safeParse({
      stats_config: [item(CLE_STAT_COLONNES_LR, { colonnes_lr: ['LRN|TERFXFR'] })],
    })
    expect(r.success).toBe(true)
    const horsStat = previewAdminConfigSchema.safeParse({
      stats_config: [item('phenologie', { colonnes_lr: ['LRN|TERFXFR'] })],
    })
    expect(horsStat.success).toBe(false)
  })
})

describe('AC2 — `resolveColonnesLr`', () => {
  it('sans réglage : []', () => {
    expect(resolveColonnesLr(undefined)).toEqual([])
    expect(resolveColonnesLr([])).toEqual([])
    expect(resolveColonnesLr([item(CLE_STAT_COLONNES_LR)])).toEqual([])
    expect(resolveColonnesLr('n’importe quoi')).toEqual([])
  })

  it('rend la liste ordonnée, rognée, en majuscules', () => {
    const cfg = [item('phenologie'), item(CLE_STAT_COLONNES_LR, { colonnes_lr: [' lrn|terfxfr ', 'LRR|INSEER32'] })]
    expect(resolveColonnesLr(cfg)).toEqual(['LRN|TERFXFR', 'LRR|INSEER32'])
  })

  it('ignore le champ porté par une autre stat, les doublons, les clés malformées, et plafonne à trois', () => {
    const cfg = [
      item('phenologie', { colonnes_lr: ['LRE|EUROPE'] }),
      item(CLE_STAT_COLONNES_LR, {
        colonnes_lr: ['LRN|TERFXFR', 'lrn|terfxfr', 'LRN|TERFXFR|VU', 42, 'LRR|INSEER32', 'LRE|EUROPE', 'LRM|WORLD'],
      }),
    ]
    expect(resolveColonnesLr(cfg)).toEqual(['LRN|TERFXFR', 'LRR|INSEER32', 'LRE|EUROPE'])
  })
})

describe('AC3 — en-têtes des colonnes, sans code', () => {
  const lieux = { TERFXFR: 'France métropolitaine', INSEER32: 'Hauts-de-France' }
  const types = { LRN: 'Liste rouge nationale', LRR: 'Liste rouge régionale', LRE: 'Liste rouge européenne' }

  it('nom de lieu connu : « Liste rouge » suivi du nom, verbatim', () => {
    expect(libelleColonneLr('LRR|INSEER32', lieux, types)).toBe('Liste rouge Hauts-de-France')
    expect(libelleColonneLr('LRN|TERFXFR', lieux, types)).toBe('Liste rouge France métropolitaine')
  })

  it('région sans nom : « Région 32 », jamais INSEER', () => {
    const l = libelleColonneLr('LRR|INSEER22', lieux, types)
    expect(l).toBe('Liste rouge Région 22')
    expect(l).not.toMatch(/INSEE/)
  })

  it('autre liste sans nom : le libellé du type lu en base', () => {
    expect(libelleColonneLr('LRE|EUROPE', lieux, types)).toBe('Liste rouge européenne')
  })

  it('rien en base : « Liste rouge », jamais le code', () => {
    const l = libelleColonneLr('LRX|BE-WAL', {}, {})
    expect(l).toBe('Liste rouge')
    expect(l).not.toMatch(/LRX|BE-WAL/)
  })

  it('`nomsLieuxUniquesParSig` : un code à deux noms n’est pas nommé', () => {
    expect(
      nomsLieuxUniquesParSig([
        { cd_sig: ' insee r32', lb_adm_tr: 'X' },
        { cd_sig: 'TERFXFR', lb_adm_tr: 'France métropolitaine' },
        { cd_sig: 'INSEER22', lb_adm_tr: 'Picardie' },
        { cd_sig: 'INSEER22', lb_adm_tr: 'Nord-Pas-de-Calais-Picardie' },
        { cd_sig: null, lb_adm_tr: 'Rien' },
      ])
    ).toEqual({ 'INSEE R32': 'X', TERFXFR: 'France métropolitaine' })
  })

  it('la cellule sans ligne dit « Pas sur cette liste »', () => {
    expect(PAS_SUR_CETTE_LISTE).toBe('Pas sur cette liste')
  })
})
