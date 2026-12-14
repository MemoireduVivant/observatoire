// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'

/**
 * La modale de partage RENDUE SUR UNE FICHE (story 14-2b, commit 5).
 *
 * Complément des gardes de `FicheShareContext.test.tsx` (qui vérifient le WORLD) : ici on vérifie
 * ce que l'utilisateur VOIT quand le tronc consomme ce world — un seul onglet, aucun contrôle
 * territoire-only, des pastilles en lecture seule (AC5, AC6).
 *
 * ⚠️ MISE À JOUR 14-3 : l'onglet unique s'appelle désormais « Partager » (fusion, D2) et ce
 * fichier porte l'assertion AC7 — la MORT de la dette D7 vue depuis l'utilisateur : sur une
 * fiche, la modale ne prononce plus jamais le mot « Territoire ».
 */

if (typeof URL.createObjectURL === 'undefined') {
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true })
}

vi.mock('@/utils/mapCapture', () => ({ captureMapImage: vi.fn().mockResolvedValue('data:image/png;base64,map') }))
vi.mock('html-to-image', () => ({ toPng: vi.fn().mockResolvedValue('data:image/png;base64,test') }))
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qrcode-svg">{value}</div>,
}))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') } }))
vi.mock('@/utils/pdfBackground', () => ({
  generatePDFBackground: vi.fn(() => 'data:image/png;base64,bg'),
  imageToDataUrl: vi.fn(async () => 'data:image/png;base64,img'),
}))
vi.mock('../PDFDocument', () => ({
  default: () => <div data-testid="pdf-document" />,
  generatePDFBlob: vi.fn().mockResolvedValue(new Blob(['pdf'])),
}))
vi.mock('next/dynamic', () => ({ default: () => () => <div data-testid="pdf-viewer">PDFViewer</div> }))
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn(() => null),
  EditorContent: () => <div data-testid="tiptap-editor" />,
}))
vi.mock('@tiptap/starter-kit', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('@tiptap/extension-link', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))
// Depuis le défork 14-3, plus AUCUN onglet ne lit ce store (AC12) : ce mock ne sert plus qu'à
// neutraliser l'import statique de `TerritoireShareProvider` par le tronc (auto-enveloppe), qui
// tire `useAppStore` dans le graphe de modules — sans jamais être monté ici, la fiche fournissant
// son propre provider.
vi.mock('@/store/useAppStore', () => {
  const state = { filters: {}, notify: vi.fn() }
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(state))
  ;(impl as unknown as { getState: () => unknown }).getState = () => state
  return { useAppStore: impl }
})
vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
}))
vi.mock('@/utils/exportUtils', () => ({
  exportChartsAsPNG: vi.fn().mockResolvedValue({}),
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))

import ShareExportModal from '../ShareExportModal'
import { FicheShareProvider } from '@/components/share/FicheShareContext'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { ShareTabId } from '@/lib/shareConfig'

function renderFicheModale(filters?: FicheFilterState) {
  return render(
    <FicheStoreProvider {...(filters ? { filters } : {})}>
      <FicheShareProvider affichage={affichageFicheDeTest('espece')}
        canonicalPath="/espece/60585"
        titre="Renard roux"
        rangLabel="Espèce"
        kpi={{ nb_obs: 42, an_min: 2000, an_max: 2024 }}
        isOpen
      >
        <ShareExportModal isOpen onClose={() => {}} type="espece" code="60585" nomZone="Renard roux" initialTab="partager" />
      </FicheShareProvider>
    </FicheStoreProvider>
  )
}

/** Monte la modale fiche directement sur l'onglet « Données » (14-8), en seedant `rows`. */
function renderFicheDonnees(rows: TerritoireBreakdownRow[], initialTab: ShareTabId = 'donnees') {
  return render(
    <FicheStoreProvider rows={rows}>
      <FicheShareProvider affichage={affichageFicheDeTest('espece')}
        canonicalPath="/espece/60585"
        titre="Renard roux"
        rangLabel="Espèce"
        kpi={{ nb_obs: 42, an_min: 2000, an_max: 2024 }}
        isOpen
      >
        <ShareExportModal isOpen onClose={() => {}} type="espece" code="60585" nomZone="Renard roux" initialTab={initialTab} />
      </FicheShareProvider>
    </FicheStoreProvider>
  )
}

const REP_ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2010, mois_obs: 5, nb_obs: 7 },
]

describe('ShareExportModal sur une fiche (14-2b — AC5/AC6)', () => {
  describe('tabsPolicy (AC5 + 14-8)', () => {
    it('affiche « Partager » ET « Données » (donnees ∈ défauts fiche depuis 14-8), pas les onglets beta/legacy', () => {
      renderFicheModale()
      expect(screen.getByRole('button', { name: 'Partager' })).toBeTruthy()
      // 14-8 : « Données » est désormais dans la composition fiche par défaut (pas de flag beta).
      expect(screen.getByRole('button', { name: 'Données' })).toBeTruthy()
      // PDF / Fiche synthèse restent gatés beta OFF ; les onglets legacy n'existent plus (14-3).
      for (const absent of ['Lien & Réseaux', 'Partage rapide', 'PDF', 'Fiche synthèse']) {
        expect(screen.queryByRole('button', { name: absent }), `onglet « ${absent} » ne doit pas être rendu`).toBeNull()
      }
    })

    it('ne rend AUCUN bloc territoire-only de « Autres façons de partager »', () => {
      renderFicheModale()
      // Le tiroir entier est gouverné par `fiche_officielle || integrer` — tous deux false côté
      // fiche. Ces blocs fabriquent des URL/citations territoire (`syntheseUrl`, snippet badge)
      // qui n'auraient aucun sens sur une fiche.
      expect(screen.queryByText(/Autres façons de partager/i)).toBeNull()
      expect(screen.queryByText(/Fiche officielle/i)).toBeNull()
      expect(screen.queryByText(/Présenter/i)).toBeNull()
      expect(screen.queryByText(/Intégrer/i)).toBeNull()
    })

    // §5 + D2 (14-3) : `tabsPolicy.lien: false` côté fiche ⇒ les Étages 1+2 sont masqués. L'image
    // d'en-tête et la vue figée « ne portent pas » sur une fiche — et surtout, le lien mentirait :
    // `parseFicheShareState` ne restaure ni `?meta=`, ni `?expires=`, ni `?pin=`.
    it('ne rend pas les Étages 1+2 (gouvernés par la clé `lien`, false côté fiche)', () => {
      renderFicheModale()
      expect(screen.queryByText(/Soigner l’aperçu/i)).toBeNull()
      expect(screen.queryByText(/Options avancées/i)).toBeNull()
      expect(screen.queryByTestId('tiptap-editor')).toBeNull()
    })

    it('rend bien le QR code sur l’URL de la FICHE (jamais une URL territoire)', () => {
      renderFicheModale()
      // 14-9bis — QR sorti de l'Étage 0 vers le tiroir « QR code et réseaux sociaux » : on l'ouvre.
      fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))
      const qr = screen.queryByTestId('qrcode-svg')
      expect(qr).toBeTruthy()
      expect(qr!.textContent).toContain('/espece/60585')
      expect(qr!.textContent).not.toContain('/territoire/')
    })
  })

  /**
   * AC7 — LA dette D7 de 14-2b, vue depuis l'utilisateur.
   *
   * Le tronc rendait « Territoire filtré »/« Territoire entier » EN DUR (`:824`/`:835`) : sur une
   * fiche espèce, l'utilisateur lisait « Territoire entier » pour partager un renard. Le grep
   * world-agnostic de 14-2a ne l'a jamais vu, parce que le couplage était TEXTUEL et non
   * structurel — hors `tabsPolicy`, hors imports. C'est la leçon que D3 fossilise ici.
   */
  describe('libellés par surface — la dette D7 est morte (AC7 / D3)', () => {
    it('le segmented affiche « Vue filtrée » / « Fiche complète »', () => {
      renderFicheModale()
      expect(screen.getByRole('radio', { name: /vue filtrée/i })).toBeTruthy()
      expect(screen.getByRole('radio', { name: /fiche complète/i })).toBeTruthy()
    })

    it('AUCUN libellé « Territoire » n’est rendu par la modale sur une fiche', () => {
      renderFicheModale()
      expect(screen.queryByText(/territoire/i)).toBeNull()
    })

    it('reste vrai avec des filtres actifs (contextLine incluse)', () => {
      renderFicheModale({ temporal: 5, geographic: null, listeRouge: ['EN'] })
      expect(screen.queryByText(/territoire/i)).toBeNull()
    })
  })

  describe('pastilles de filtres (AC6)', () => {
    const FILTRES: FicheFilterState = { temporal: 5, geographic: null, listeRouge: ['EN'] }

    it('affiche des libellés français, jamais une clé brute', () => {
      renderFicheModale(FILTRES)
      const zone = screen.getByText('Filtres :').parentElement!
      expect(within(zone).getByText(/Mois/)).toBeTruthy()
      expect(within(zone).getByText(/Liste rouge/)).toBeTruthy()
      expect(zone.textContent).toContain('Mai')
      expect(zone.textContent).not.toContain('temporal')
      expect(zone.textContent).not.toContain('listeRouge')
    })

    it('ne rend AUCUNE croix de retrait (lecture seule, D4)', () => {
      renderFicheModale(FILTRES)
      // Le world fiche n'expose pas `removeFilter` ⇒ le tronc ne doit pas rendre de bouton mort.
      expect(screen.queryByRole('button', { name: /Retirer le filtre/i })).toBeNull()
    })

    it('n’affiche aucune pastille fantôme (taxoCol / groupe / axe vide)', () => {
      renderFicheModale({
        temporal: null,
        geographic: [],
        taxo: ['Pieridae'],
        taxoCol: 'ordre',
        groupe: ['Oiseaux'],
      })
      const zone = screen.getByText('Filtres :').parentElement!
      expect(within(zone).getByText(/Taxon/)).toBeTruthy()
      // backlog-noms-fr-4 : la pastille lit le nom français de la valeur latine (D-N2 : le lien la garde).
      expect(zone.textContent).toContain('Piéridés')
      // `taxoCol` est un qualificatif ; `groupe` n'est pas sérialisé dans le lien.
      expect(zone.textContent).not.toContain('taxoCol')
      expect(zone.textContent).not.toContain('ordre')
      expect(zone.textContent).not.toContain('Oiseaux')
      // `geographic: []` = axe non contraint ⇒ pas de pastille « Lieu » vide.
      expect(within(zone).queryByText(/Lieu/)).toBeNull()
    })

    it('n’affiche pas la zone de filtres sur une fiche fraîche', () => {
      renderFicheModale()
      expect(screen.queryByText('Filtres :')).toBeNull()
    })
  })

  /**
   * Onglet « Données » fiche-aware (story 14-8, AC4/AC6). Sur une fiche, l'onglet rend UNE seule
   * carte « CSV agrégé (répartition par territoire) » — jamais les 4 cartes territoire.
   */
  describe('onglet Données fiche-aware (14-8)', () => {
    it('rend UNE carte « CSV agrégé », active quand `rows` est chargé (jamais XLSX/GPKG/ZIP)', () => {
      renderFicheDonnees(REP_ROWS)
      expect(screen.getByText(/CSV agrégé \(répartition par territoire\)/i)).toBeTruthy()
      const btn = screen.getByRole('button', { name: /Télécharger le CSV/i })
      expect((btn as HTMLButtonElement).disabled).toBe(false)
      // Aucune carte territoire (XLSX / GPKG / dossier ZIP) sur une fiche.
      expect(screen.queryByRole('button', { name: /XLSX/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /GPKG/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /dossier complet/i })).toBeNull()
    })

    it('AC6 : `rows` vide ⇒ carte DÉSACTIVÉE avec libellé honnête (jamais un CSV vide muet)', () => {
      renderFicheDonnees([])
      const btn = screen.getByRole('button', { name: /Télécharger le CSV/i })
      expect((btn as HTMLButtonElement).disabled).toBe(true)
      expect(screen.getByText(/Répartition indisponible/i)).toBeTruthy()
    })
  })
})
