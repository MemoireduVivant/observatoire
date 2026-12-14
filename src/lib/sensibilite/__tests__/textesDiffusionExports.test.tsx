// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-11 (AC12, AC13) : la même égalité, paramétrée par les seize
 * combinaisons de `diffusion_affichage` ; le CSV et les mentions légales hors clé.
 *
 * Story backlog-sensibilite-7 (AC8, AC9) : aucun texte de la diffusion n'est écrit deux fois, et
 * chaque export porte celui de l'écran au caractère près (mention, légende des hachures) ; les
 * exports de données portent `grain_diffusion`, jamais vide (critère négatif 2) ; aucun texte ne
 * porte un mot interdit (critère négatif 3).
 */
import React from 'react'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Page: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  Svg: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Rect: () => <rect />,
  Line: () => <line data-hachure="" />,
  // eslint-disable-next-line @next/next/no-img-element
  Image: () => <img alt="" />,
  StyleSheet: { create: (s: Record<string, unknown>) => s },
}))

import * as textes from '../textesDiffusion'
import { MENTION_DIFFUSION, LEGENDE_NON_LOCALISE, MOTS_INTERDITS_DIFFUSION } from '../textesDiffusion'
import { MentionDiffusion } from '@/components/MentionDiffusion'
import { MentionDiffusionPDF } from '@/components/export/pdfShared'
import PhenoBarsSVG from '@/components/export/charts/PhenoBarsSVG'
import { LegendeNonLocalise } from '@/components/dashboards/hachuresNonLocalise'
import ChartExportCard from '@/components/export/ChartExportCard'
import { createTerritoireChartActionsHost } from '@/lib/chart-actions/createTerritoireChartActionsHost'
import { buildCSVBlob } from '@/utils/dataExport'
import type { SpeciesData } from '@/utils/dataJoiner'
import type { SyntheseInsee } from '@/types'
import { EncartDiffusionTerritoire } from '@/components/EncartDiffusionTerritoire'
import PhenoLine from '@/components/dashboards/PhenoLine'
import { useAppStore } from '@/store/useAppStore'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { useMentionDiffusionExport } from '@/hooks/useDiffusionTerritoire'
import { computeSignaStats, computeTerrainStats } from '@/lib/export/territoireShareStats'
import { stripComments } from '@/test/stripComments'
import type { DiffusionAffichage } from '@/lib/diffusionAffichageCore'

const SRC = path.resolve(__dirname, '..', '..', '..')

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== 'node_modules') fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

describe('aucun texte écrit deux fois', () => {
  it.each([
    ['la mention', MENTION_DIFFUSION],
    ['la légende des hachures', LEGENDE_NON_LOCALISE],
  ])('%s ne vit que dans textesDiffusion.ts', (_n, texte) => {
    const porteurs = fichiers(SRC).filter((f) => readFileSync(f, 'utf8').includes(texte.slice(0, 40)))
    expect(porteurs.map((f) => path.relative(SRC, f))).toEqual(['lib/sensibilite/textesDiffusion.ts'])
  })
})

describe('la mention : l’écran et chaque export, au caractère près', () => {
  it('écran', () => {
    expect(render(<MentionDiffusion visible />).container.textContent).toBe(MENTION_DIFFUSION)
  })
  it('PDF', () => {
    expect(render(<MentionDiffusionPDF visible />).container.textContent).toBe(MENTION_DIFFUSION)
    expect(render(<MentionDiffusionPDF visible={false} />).container.textContent).toBe('')
  })
  it('PNG : la méta de l’hôte, puis la carte d’export', () => {
    const host = createTerritoireChartActionsHost({
      features: null, nomZone: 'Z', periodeDebut: 2000, periodeFin: 2024, orgName: 'O', setRenderMode: () => {},
      mentionDiffusion: true,
    })
    const meta = host.getExportCardMeta('phenologie')
    expect(meta.mentionDiffusion).toBe(MENTION_DIFFUSION)
    const { container } = render(<ChartExportCard meta={meta}>{null}</ChartExportCard>)
    expect(container.querySelector('[data-export-mention-diffusion]')?.textContent).toBe(MENTION_DIFFUSION)
    // Sans observation non précise : aucune mention (critère négatif 8).
    const sans = createTerritoireChartActionsHost({
      features: null, nomZone: 'Z', periodeDebut: 2000, periodeFin: 2024, orgName: 'O', setRenderMode: () => {},
    })
    expect(sans.getExportCardMeta('phenologie').mentionDiffusion).toBeUndefined()
  })
})

describe('les hachures : légende de l’écran et du PDF', () => {
  it('écran et PDF portent la même légende', () => {
    expect(render(<LegendeNonLocalise periodes={['Janvier']} />).container.textContent).toContain(LEGENDE_NON_LOCALISE)
    const pdf = render(<PhenoBarsSVG data={[{ mois: 1, nbObs: 4, nonLocalise: true }, { mois: 2, nbObs: 3 }]} />)
    expect(pdf.container.textContent).toContain(LEGENDE_NON_LOCALISE)
    expect(pdf.container.querySelectorAll('[data-hachure]').length).toBeGreaterThan(0)
  })
  it('PDF sans mois non localisé : ni hachure ni légende (le rendu d’avant)', () => {
    const pdf = render(<PhenoBarsSVG data={[{ mois: 1, nbObs: 4 }]} />)
    expect(pdf.container.textContent).not.toContain(LEGENDE_NON_LOCALISE)
    expect(pdf.container.querySelectorAll('[data-hachure]').length).toBe(0)
  })
})

describe('critère négatif 2 : grain_diffusion dans l’export CSV, jamais vide', () => {
  it('une colonne de plus, et rien d’autre ne change (AC10)', async () => {
    const obs = (nb: number, dil?: number, grain?: string): SyntheseInsee => ({
      'Insee (Synthese!Insee)': 'Z', 'An Obs': 2024, 'Mois Obs': 5, 'Cd Ref': '1', 'Nb Obs': nb,
      ...(dil === undefined ? {} : { 'Nb Obs Diluees': dil, 'Nb Obs Signalees': dil, 'Grain Dilue': grain ?? null }),
    })
    const sp = (cd: string, o: SyntheseInsee[]) =>
      ({ cdRef: cd, nomValide: cd, nomComplet: cd, nomVern: '', groupe: '', group2: '', regne: '', classe: '', ordre: '', famille: '', statuts: [], observations: o }) as unknown as SpeciesData
    const blob = buildCSVBlob(new Map([['A', sp('A', [obs(3)])], ['B', sp('B', [obs(2, 2, 'maille5')])], ['C', sp('C', [obs(4, 1, 'commune')])]]), 'Z', 'com', 2000, 2024)
    const texte = await new Promise<string>((ok) => {
      const r = new FileReader()
      r.onload = () => ok(String(r.result))
      r.readAsText(blob)
    })
    const lignes = texte.split('\n')
    const entete = lignes[1].split(',')
    const i = entete.indexOf('grain_diffusion')
    expect(i).toBe(entete.indexOf('ordre') + 1)
    const valeurs = lignes.slice(2).map((l) => l.split(',')[i])
    expect(valeurs).toEqual(['precis', 'maille5', 'mixte'])
  })
})

describe('critère négatif 3 : aucun mot interdit, aucun tiret cadratin', () => {
  it('dans chaque texte exporté par textesDiffusion.ts', () => {
    const valeurs: string[] = []
    for (const v of Object.values(textes)) {
      if (typeof v === 'string') valeurs.push(v)
      else if (Array.isArray(v)) valeurs.push(...v.filter((x): x is string => typeof x === 'string'))
      else if (typeof v === 'function' && v.length === 1) valeurs.push(String((v as (n: unknown) => unknown)(2)), String((v as (n: unknown) => unknown)(1)))
      else if (v && typeof v === 'object' && !(v instanceof RegExp)) valeurs.push(...Object.values(v).map(String))
    }
    expect(valeurs.length).toBeGreaterThan(15)
    for (const t of valeurs) {
      expect(t, t).not.toMatch(MOTS_INTERDITS_DIFFUSION)
      expect(t, t).not.toMatch(/—/)
    }
  })
})

// ─── Story backlog-sensibilite-11 : l'image reproduit l'écran, pour chaque réglage ─────────────

const ZONE = 'Z11'
const obsZ = (cd: string, mois: number, nb: number, dil: number, grain: string | null): SyntheseInsee => ({
  'Insee (Synthese!Insee)': ZONE, 'An Obs': 2024, 'Mois Obs': mois, 'Cd Ref': cd, 'Cd Ref Sp': cd,
  'Nb Obs': nb, 'Nb Obs Diluees': dil, 'Nb Obs Signalees': dil, 'Grain Dilue': grain,
})
// Janvier : tout dilué (mois tramé) ; avril : précis.
const FEED_Z = [obsZ('1', 1, 4, 4, 'maille10'), obsZ('4', 4, 4, 0, null)]
// La phénologie que lisent les documents PDF, sur les mêmes mois : janvier tout dilué.
const phenoZ = (o: SyntheseInsee) => ({ 'Insee (Synthese!Insee)': ZONE, 'CD REF (pheno!mois!insee)': o['Cd Ref'], 'Mois Obs': o['Mois Obs'], 'Nb Donnees': o['Nb Obs'], 'Nb Donnees Diluees': o['Nb Obs Diluees'] })
const PHENO_Z = FEED_Z.map(phenoZ)
const especeZ = (cd: string, o: SyntheseInsee[]) =>
  ({ cdRef: cd, nomValide: cd, nomComplet: cd, nomVern: '', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'O', famille: 'F', lrParListe: {}, statuts: [], patrimoniale: false, observations: o, phenologie: o.map(phenoZ) }) as unknown as SpeciesData
const ESPECES_Z = new Map([['1', especeZ('1', [FEED_Z[0]])], ['4', especeZ('4', [FEED_Z[1]])]])

const COMBINAISONS: DiffusionAffichage[] = Array.from({ length: 16 }, (_, i) => ({
  encart: !!(i & 1), hachures: !!(i & 2), pilules: !!(i & 4), compteursCarte: !!(i & 8),
}))
const nom = (a: DiffusionAffichage) => Object.entries(a).map(([k, v]) => `${k}=${v ? 'oui' : 'non'}`).join(' ')

/** Le PNG d'un graphique de la page : l'hôte de `ZoneDashboards`, nourri par le même hook. */
function MetaPng() {
  const mentionDiffusion = useMentionDiffusionExport(ZONE)
  const host = createTerritoireChartActionsHost({
    features: null, nomZone: 'Z', periodeDebut: 2000, periodeFin: 2024, orgName: 'O', setRenderMode: () => {}, mentionDiffusion,
  })
  return <ChartExportCard meta={host.getExportCardMeta('phenologie')}>{null}</ChartExportCard>
}

describe('story 11, AC12 : chaque export porte exactement les signaux de l’écran', () => {
  // Exception du 2026-10-23 : la mention a quitté l'encart à l'écran ; les exports la gardent sous `encart`.
  const lire = (rel: string) => stripComments(readFileSync(path.join(SRC, rel), 'utf8'))

  it.each(COMBINAISONS.map((a) => [nom(a), a] as const))('%s', (_n, a) => {
    act(() => {
      useAppStore.setState({
        communeData: new Map([[ZONE, { nom: 'Z', observations: FEED_Z, phenologie: PHENO_Z, totalObs: 0, totalEsp: 0 }]]) as never,
        speciesData: ESPECES_Z,
        filters: { ...useAppStore.getState().filters, anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, selectedDiffusion: null, selectedMois: null },
      })
    })
    const { container } = render(
      <DiffusionAffichageProvider value={a}>
        <div data-surface="ecran">
          <EncartDiffusionTerritoire codeZone={ZONE} />
          <PhenoLine codeZone={ZONE} />
        </div>
        <div data-surface="png"><MetaPng /></div>
      </DiffusionAffichageProvider>,
    )
    const ecran = container.querySelector('[data-surface="ecran"]')!
    const png = container.querySelector('[data-surface="png"]')!
    // L'encart ne porte plus la mention (retirée le 2026-10-23, trop de place dans le bandeau
    // latéral) : les exports, qui sortent de la page, la gardent sous le signal de l'encart.
    expect(ecran.textContent!.includes(MENTION_DIFFUSION)).toBe(false)
    const mentionEcran = ecran.querySelector('[data-testid="encart-diffusion"]') !== null
    const legendeEcran = ecran.textContent!.includes(LEGENDE_NON_LOCALISE)
    expect(mentionEcran).toBe(a.encart)
    expect(legendeEcran).toBe(a.hachures)

    // PNG : la mention suit l'encart.
    expect(png.querySelector('[data-export-mention-diffusion]') !== null).toBe(mentionEcran)

    // PDF : la phénologie des documents (signalétique, terrain) suit l'écran, trame et légende.
    for (const pheno of [
      computeSignaStats(ESPECES_Z, useAppStore.getState().filters, { hachures: a.hachures }).phenoMensuelle,
      computeTerrainStats(useAppStore.getState().communeData, ESPECES_Z, 1, { hachures: a.hachures }).phenoParMois,
    ]) {
      const { container: pdf, unmount } = render(<PhenoBarsSVG data={pheno} />)
      expect(pdf.textContent!.includes(LEGENDE_NON_LOCALISE)).toBe(legendeEcran)
      expect(pdf.querySelectorAll('[data-hachure]').length > 0).toBe(legendeEcran)
      unmount()
    }
    // PDF : la mention des quatre documents suit l'encart (même condition).
    const { container: pdfMention, unmount } = render(<MentionDiffusionPDF visible={mentionEcran} />)
    expect(pdfMention.textContent === MENTION_DIFFUSION).toBe(mentionEcran)
    unmount()
    expect(screen.queryAllByTestId('encart-diffusion')).toHaveLength(a.encart ? 1 : 0)

    // Le modal des PDF et l'intégration calculent leur mention sous le même signal (rendus trop
    // lourds pour jsdom : garde statique de la condition).
    expect(lire('components/export/ShareExportModal.tsx')).toMatch(/return encartVisible && zone \? sommeDiluees\(zone\.observations\) > 0 : false/)
    expect(lire('app/embed/[type]/[code]/[statKey]/EmbedChartClient.tsx')).toMatch(/const mentionDiffusion = useMentionDiffusionExport\(code\)/)
    expect(lire('components/share/ShareContext.tsx')).toMatch(/computeSignaStats\(activeSpeciesData, filters, \{ hachures \}\)/)
    expect(lire('components/share/ShareContext.tsx')).toMatch(/computeTerrainStats\(communeData, activeSpeciesData, undefined, \{ hachures \}\)/)
  })
})

describe('story 11, AC13 : ce que la clé ne touche pas', () => {
  const lire = (rel: string) => stripComments(readFileSync(path.join(SRC, rel), 'utf8'))

  it('la colonne grain_diffusion du CSV ne dépend d’aucun signal : l’export ne lit pas la clé', () => {
    for (const f of ['utils/dataExport.ts', 'utils/exportUtils.ts', 'lib/export/territoireShareStats.ts']) {
      expect(lire(f), f).not.toMatch(/useDiffusionAffichage|diffusion_affichage|encartDiffusionVisible|pilulesDiffusionVisible/)
    }
  })

  it('la section « Diffusion des observations » des mentions légales est toujours rendue, hors clé', () => {
    const page = lire('app/mentions-legales/page.tsx')
    expect(page).toMatch(/TITRE_EXPLICATION_DIFFUSION/)
    expect(page).not.toMatch(/diffusion_affichage|useDiffusionAffichage|resolveDiffusionAffichage/)
  })
})
