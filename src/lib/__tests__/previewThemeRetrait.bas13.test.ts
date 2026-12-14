// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-13` (partie D, D-D) : « Automatique » et « Rétablir… » voyagent
 * dans le lien. L'écran Couleurs RETIRE le champ du thème qu'il poste ; or la porte fusionne le
 * thème du preview champ par champ sur la base : un champ absent ne peut pas dire « retiré », la
 * valeur stockée survivait. Au preview seulement, `null` le dit.
 *
 * Ce fichier : le schéma (AC10, AC11, AC13), l'encodage (AC9) et le budget (AC14). La fusion est
 * prouvée par `adminConfigEffective.themeRetrait.bas13.test.ts`, le rendu par
 * `layout.preview.bas1.test.tsx`.
 *
 * ⚠️ L'encodage ne pose `null` que pour un champ que la BASE stocke (décision du
 * 2026-10-31) : un `null` par champ absent faisait passer le fixture réel de BAS-12 au-dessus du
 * plafond de son cliquet.
 */
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS, previewAdminConfigSchema } from '@/lib/adminSchemas'
import { CHAMPS_THEME, DEFAULT_THEME } from '@/lib/themeResolve'
import { BUDGET_PARAM_URL, construireChargePreview } from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { entreesMesureesBas9 } from '@/test/configMesureeBas9'

const CHAMPS = Object.keys(CHAMPS_THEME)
const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

describe('schéma : `null` dit « champ retiré », au preview du thème seulement', () => {
  it.each(CHAMPS)('`theme.%s: null` est accepté par le schéma de preview (AC10)', (champ) => {
    expect(previewAdminConfigSchema.safeParse({ theme: { [champ]: null } }).success).toBe(true)
  })

  it.each(CHAMPS)('`theme.%s: null` est refusé à l’écriture (AC11)', (champ) => {
    const theme = champ === 'primary_ramp' ? { primary_ramp: null } : { primary_ramp: ['#112233'], [champ]: null }
    expect(ADMIN_SCHEMAS.theme.safeParse(theme).success).toBe(false)
  })

  it('les valeurs posées restent jugées comme avant : couleur mal formée et tirage hors bornes refusés', () => {
    expect(previewAdminConfigSchema.safeParse({ theme: { accent_color: 'rouge' } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ theme: { arbre_tirage: 100 } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ theme: { accent_color: '#ffe600' } }).success).toBe(true)
  })

  it('`arbre_epingles` garde son `.refine` : un groupe épinglé deux fois est refusé', () => {
    const deuxFois = [
      { cd_ref: 186, couleur: '#aa0000' },
      { cd_ref: 186, couleur: '#00aa00' },
    ]
    expect(previewAdminConfigSchema.safeParse({ theme: { arbre_epingles: deuxFois } }).success).toBe(false)
    expect(previewAdminConfigSchema.safeParse({ theme: { arbre_epingles: deuxFois.slice(0, 1) } }).success).toBe(true)
  })

  it('aucune autre section n’accepte `null` (AC13)', () => {
    for (const cle of Object.keys(previewAdminConfigSchema.shape)) {
      if (cle === 'theme') continue
      expect(previewAdminConfigSchema.safeParse({ [cle]: null }).success, cle).toBe(false)
    }
    // Et le thème lui-même, en bloc, ne vaut pas « retiré ».
    expect(previewAdminConfigSchema.safeParse({ theme: null }).success).toBe(false)
  })
})

describe('encodage : un champ que la base stocke et que la capture n’a plus part en `null` (AC9)', () => {
  /** La base : le blanc forcé sur un accent clair. */
  const STOCKE = { ...DEFAULT_THEME, accent_color: '#ffe600', on_accent_text: 'white' as const }
  /** Le thème que poste l'écran Couleurs après « Automatique » : complet, moins le champ retiré. */
  const posteApresAutomatique = () => {
    const { on_accent_text: _retire, ...theme } = STOCKE
    return theme
  }
  const encoder = async (theme: unknown, themeStocke?: unknown) => {
    const charge = await construireChargePreview(new Map([['theme', theme]]), ORIGINE, { themeStocke })
    return { charge, decode: parsePreviewParam(charge.param)?.theme as Record<string, unknown> | undefined }
  }

  it('« Automatique » : le lien porte `on_accent_text: null`, et les champs posés tels quels', async () => {
    const { charge, decode } = await encoder(posteApresAutomatique(), STOCKE)
    expect(charge.retenues).toEqual(['theme'])
    expect(decode?.on_accent_text).toBeNull()
    expect(decode?.accent_color).toBe('#ffe600')
    expect(decode?.primary_ramp).toEqual(DEFAULT_THEME.primary_ramp)
  })

  it('pour chaque champ de `CHAMPS_THEME` stocké et retiré : `null` ; stocké et posé : sa valeur ; jamais stocké : absent', async () => {
    const theme = posteApresAutomatique()
    const { decode } = await encoder(theme, STOCKE)
    for (const champ of CHAMPS) {
      const attendu =
        champ in theme ? (theme as Record<string, unknown>)[champ] : champ in STOCKE ? null : undefined
      expect(decode?.[champ], champ).toEqual(attendu)
    }
  })

  it('sans thème stocké (lecture illisible), aucun retrait ne voyage : le comportement d’avant la story', async () => {
    const theme = posteApresAutomatique()
    const { decode } = await encoder(theme)
    expect(decode).toEqual(theme)
  })

  it('la valeur capturée n’est pas touchée : la sentinelle naît à l’encodage, jamais dans la capture', async () => {
    const theme = posteApresAutomatique()
    const copie = structuredClone(theme)
    await encoder(theme, STOCKE)
    expect(theme).toEqual(copie)
  })
})

describe('budget (AC14) : le cliquet de BAS-12 ne bouge pas', () => {
  it('fixture réel, la base stockant le thème capturé : longueur identique, au caractère près', async () => {
    const entrees = entreesMesureesBas9()
    const sans = await construireChargePreview(entrees, ORIGINE)
    const avec = await construireChargePreview(entrees, ORIGINE, { themeStocke: entrees.get('theme') })
    expect(avec.longueur).toBe(sans.longueur)
    expect(avec.param).toBe(sans.param)
  })

  it('charge maximale : les 15 champs que l’écran peut retirer, tous stockés et tous retirés, tiennent sous le budget', async () => {
    const entrees = new Map(entreesMesureesBas9())
    const capture = entrees.get('theme') as Record<string, unknown>
    const RETIRABLES = {
      field_border_color: '#123456', spinner_color: '#123456', stat_inactive_color: '#123456',
      muted_text_color: '#123456', toc_text_color: '#123456', toc_accent_color: '#123456',
      spinner_style: 'orbe', spinner_orbe_etat: 'respiration', spinner_orbe_taille_fiche: 120, spinner_teinte: 'accent',
      arbre_mode: 'lignee', arbre_largeur: 'large', arbre_tirage: 7, arbre_epingles: [{ cd_ref: 186, couleur: '#aa0000' }],
      on_accent_text: 'white',
    }
    const sans = await construireChargePreview(entrees, ORIGINE)
    const avec = await construireChargePreview(entrees, ORIGINE, { themeStocke: { ...capture, ...RETIRABLES } })
    const decode = parsePreviewParam(avec.param)?.theme as Record<string, unknown>
    for (const champ of Object.keys(RETIRABLES)) expect(decode[champ], champ).toBeNull()
    expect(avec.longueur).toBeLessThan(BUDGET_PARAM_URL)
    // Mesure consignée dans le journal de la story.
    console.info(`BAS-13 / AC14 — fixture réel : ${sans.longueur} sans retrait, ${avec.longueur} avec les 15 retraits`)
  })
})
