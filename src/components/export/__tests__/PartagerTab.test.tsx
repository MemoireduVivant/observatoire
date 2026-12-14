// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

/**
 * Onglet « Partager » — le résultat de la fusion (story 14-3, commit 5).
 *
 * DEUX RÔLES, à ne pas confondre :
 *
 * 1. RE-PORTER les invariants qui survivent à `PartageRapideTab.test.tsx`, supprimé avec son
 *    composant (piège n°2 de la story). Supprimer un test avec son composant est correct UNE FOIS
 *    QU'ON A VÉRIFIÉ qu'il ne portait rien d'autre. Ici il portait autre chose :
 *      - AC6 Lot 1 — la citation inclut les filtres actifs quand `shareMode='filtered'`
 *        (convention scientifique actée le 2026-05-01 : une citation pointe la source
 *        précise reproductible). `enrichedUrl` le tient PAR CONSTRUCTION depuis D8 — raison de
 *        plus pour le re-prouver : un invariant tenu par construction et prouvé par rien est un
 *        invariant qu'on casse sans s'en apercevoir ;
 *      - le gating `share_menu` des options (Story 5.13) ;
 *      - « le bouton Copier reste TOUJOURS visible » — la brique de base, cœur du parcours 90 %.
 *
 * 2. PROUVER les AC neufs de 14-3 : AC2 (étage 0), AC4 (recopier), AC5 (isLinkReady),
 *    AC6 (QR = longueur, JAMAIS l'image — le piège n°1), AC10 (contrôles morts + doublons).
 */

vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qrcode-svg">{value}</div>,
}))
vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(
    (_t: string, _c: string, _f?: unknown, _s?: unknown, _m?: unknown, o?: { action?: string }) =>
      o?.action === 'synthese'
        ? 'https://observatoire.example/territoire/com/80021?action=synthese'
        : 'https://observatoire.example/territoire/com/80021'
  ),
}))
vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(createMockStoreState()))
  ;(impl as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  return { useAppStore: impl }
})
vi.mock('@/utils/exportUtils', () => ({
  exportChartsAsPNG: vi.fn().mockResolvedValue({}),
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn(() => ({
    getJSON: () => ({ type: 'doc', content: [] }),
    getText: () => '',
    chain: () => ({ focus: () => ({ setLink: () => ({ run: vi.fn() }) }) }),
    isActive: () => false,
  })),
  EditorContent: () => <div data-testid="tiptap-editor" />,
}))
vi.mock('@tiptap/starter-kit', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('@tiptap/extension-link', () => ({ default: { configure: vi.fn(() => ({})) } }))

import PartagerTab from '../PartagerTab'
import { ShareProvider } from '@/components/share/ShareContext'
import type { ShareWorld, ShareLinkOptions } from '@/components/share/shareWorld'
import type { ShareOptionId } from '@/lib/shareConfig'

// Forme D6 (14-5) : la policy que reçoit le tronc est déjà RÉSOLUE — `options` est un Record
// dont TOUTES les clés existent (`gateOptions` énumère l'univers des ids). `composition` est
// l'ex-clé legacy `share_menu.tabs.lien` : elle gouverne les Étages 1+2 (D2).
const ALL_OPTIONS: Record<ShareOptionId, boolean> = {
  qrcode: true,
  social: true,
  fiche_officielle: true,
  presenter: true,
  integrer: true,
  composition: true,
}

const BASE_URL = 'https://observatoire.example/territoire/com/80021'

function makeWorld(over: Partial<ShareWorld> = {}, tabs?: Partial<ShareWorld['tabsPolicy']>): ShareWorld {
  return {
    surface: 'territoire',
    identity: { nomZone: 'Amiens', typeLabel: 'Communes', typeLabelSingular: 'Commune' },
    shareMode: 'full',
    setShareMode: vi.fn(),
    scopeLabels: { filtered: 'Vue filtrée actuelle', full: 'Territoire entier' },
    contextLine: undefined,
    snapshot: () => ({ filters: {} as never, statsOrder: [], filterSummary: '', hasActiveFilters: false }),
    snapshotNow: () => ({ statsOrder: [], statsOrderAffiche: [], filters: {} as never }),
    serializeLink: vi.fn(({ options }: { options?: ShareLinkOptions }) =>
      options?.action === 'synthese' ? `${BASE_URL}?action=synthese` : BASE_URL
    ),
    activeUrl: BASE_URL,
    stats: {
      activeSpeciesData: null,
      ficheStats: { nbObs: 123, nbEspeces: 42, anneeRecente: 2024, groupeDominant: 'Oiseaux', top5: [] },
      signaStats: { topGroupes: [], phenoMensuelle: [] },
      terrainStats: { topEspecesMois: [], phenoParMois: [], periodePic: '', moisCourant: 1, topGroupesMois: [] },
      periodeMin: 2020,
      periodeMax: 2024,
      fichePeriodeDebut: 2020,
      fichePeriodeFin: 2024,
      activeFicheFilterSummary: '',
    },
    tabsPolicy: {
      tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
      options: ALL_OPTIONS,
      ...tabs,
    },
    speciesData: null,
    communeData: null,
    statsOrder: [],
    statsOrderAffiche: [],
    adminStatsLabels: {},
    filters: {} as never,
    removeFilter: vi.fn(),
    notify: vi.fn(),
    ...over,
  }
}

function renderTab(world: ShareWorld = makeWorld(), props: Partial<React.ComponentProps<typeof PartagerTab>> = {}) {
  return render(
    <ShareProvider world={world}>
      <PartagerTab
        enrichedUrl={BASE_URL}
        tiptapCharCount={0}
        tiptapContent={null}
        onContentChange={vi.fn()}
        shareOptions={{}}
        onShareOptionsChange={vi.fn()}
        siteLabel="Mon Observatoire"
        {...props}
      />
    </ShareProvider>
  )
}

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    writable: true,
    configurable: true,
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Étage 0 : ce qu'on voit à l'ouverture, et RIEN d'autre
// ─────────────────────────────────────────────────────────────────────────────

describe('AC2 — Étage 0 (le réflexe)', () => {
  // 14-9bis — QR + réseaux SORTIS de l'Étage 0 vers le tiroir « QR code et réseaux sociaux ».
  // L'Étage 0 ne garde que le réflexe minimal (URL + Copier + périmètre).
  it('à l’ouverture : URL, Copier et segmented sont visibles ; le QR est REPLIÉ', () => {
    renderTab()
    expect(screen.getByLabelText('Lien de partage')).toBeTruthy()
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeTruthy()
    expect(screen.getByRole('radiogroup')).toBeTruthy()
    expect(screen.getByText('Ce lien ouvrira :')).toBeTruthy()
    // Le QR n'est plus rendu à l'ouverture : il vit derrière le tiroir dédié.
    expect(screen.queryByTestId('qrcode-svg')).toBeNull()
    expect(screen.getByRole('button', { name: /qr code et réseaux/i })).toBeTruthy()
  })

  it('les tiroirs sont présents mais REPLIÉS', () => {
    renderTab()
    for (const label of [/qr code et réseaux/i, /soigner l’aperçu/i, /options avancées/i, /autres façons de partager/i]) {
      const trigger = screen.getByRole('button', { name: label })
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
    }
  })

  it('AUCUN contrôle fin n’est dans le DOM sans action (Tiptap / PIN / expiration / snippet / QR)', () => {
    renderTab()
    expect(screen.queryByTestId('tiptap-editor')).toBeNull()
    expect(screen.queryByPlaceholderText(/PIN à 4 chiffres/i)).toBeNull()
    expect(screen.queryByText(/Expiration du lien/i)).toBeNull()
    expect(document.querySelector('pre')).toBeNull()
    expect(screen.queryByText(/Citation académique/i)).toBeNull()
    // 14-9bis — le QR est désormais un contrôle replié comme les autres.
    expect(screen.queryByTestId('qrcode-svg')).toBeNull()
  })

  it('les réseaux sont REPLIÉS sous « QR code et réseaux sociaux »', () => {
    renderTab()
    expect(screen.queryByText('Partager sur…')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))
    expect(screen.getByText('Partager sur…')).toBeTruthy()
  })

  // §4ter — mail en tête : c'est le canal réellement utilisé, très loin devant les réseaux.
  it('le bouton mail est EN TÊTE des réseaux, et en un seul exemplaire', () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))
    const socials = screen.getAllByRole('button', { name: /^Partager (sur|par)/ })
    expect(socials[0].getAttribute('aria-label')).toBe('Partager par email')
    expect(screen.getAllByRole('button', { name: 'Partager par email' })).toHaveLength(1)
  })

  it('l’URL est tronquée sur 1 ligne, jamais en 6 lignes de break-all (AC9)', () => {
    renderTab(makeWorld(), { enrichedUrl: `${BASE_URL}?meta=${'x'.repeat(400)}` })
    const el = screen.getByLabelText('Lien de partage')
    expect(el.className).toContain('truncate')
    expect(el.getAttribute('title')).toContain('x'.repeat(400))
  })

  // RE-PORTÉ de `PartageRapideTab.test.tsx:108` — l'invariant de la brique de base.
  it('le bouton Copier reste TOUJOURS visible, même toutes options coupées', () => {
    renderTab(makeWorld({}, { options: { qrcode: false, social: false, fiche_officielle: false, presenter: false, integrer: false, composition: false } }))
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeTruthy()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC3 / AC4 — le lien est vivant, et le feedback le dit
// ─────────────────────────────────────────────────────────────────────────────

describe('AC3/AC4 — copie et feedback « Recopier »', () => {
  it('copie l’URL courante et affiche « Copié »', async () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(BASE_URL)
    })
    expect(await screen.findByRole('button', { name: /^copié$/i })).toBeTruthy()
  })

  it('muter une option ⇒ « Lien modifié — recopier » ; recopier ⇒ « Copié »', async () => {
    const { rerender } = renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    expect(await screen.findByRole('button', { name: /^copié$/i })).toBeTruthy()

    // Une option change ⇒ le tronc recalcule `enrichedUrl` ⇒ le lien copié est périmé.
    const world = makeWorld()
    const nextUrl = `${BASE_URL}?view=present`
    rerender(
      <ShareProvider world={world}>
        <PartagerTab
          enrichedUrl={nextUrl}
          tiptapCharCount={0}
          tiptapContent={null}
          onContentChange={vi.fn()}
          shareOptions={{ viewPresent: true }}
          onShareOptionsChange={vi.fn()}
          siteLabel="Mon Observatoire"
        />
      </ShareProvider>
    )
    const restale = screen.getByRole('button', { name: /lien modifié — recopier/i })
    expect(restale).toBeTruthy()
    // Non bloquant (AC4).
    expect(restale).not.toBeDisabled()

    // AC3 — la re-copie prend la valeur À JOUR, pas celle mémorisée.
    fireEvent.click(restale)
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith(nextUrl)
    })
    expect(await screen.findByRole('button', { name: /^copié$/i })).toBeTruthy()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC5 — isLinkReady
// ─────────────────────────────────────────────────────────────────────────────

describe('AC5 — le bouton Copier est gaté par isLinkReady', () => {
  it('monter l’Étage 1 sans upload en cours laisse le bouton actif (`ready = true` immédiat)', async () => {
    // ⚠️ Ce test NE prouve PAS l'AC5 — il ne fait qu'établir la ligne de base « rien ne bloque ».
    // Le gating réel (`isLinkReady=false` ⇒ bouton `disabled`) et le cleanup de démontage sont
    // prouvés par `PartagerTab.linkReady.test.tsx`, qui pilote l'API de lifting state pour de vrai.
    // (Version d'origine : ce test s'appelait « un upload en cours désactive le bouton » et
    // assertait DEUX FOIS `not.toBeDisabled()` sans jamais déclencher d'upload — il aurait survécu
    // à la suppression pure et simple de la prop `disabled`.)
    renderTab()
    expect(screen.getByRole('button', { name: /copier le lien/i })).not.toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /soigner l’aperçu/i }))
    await act(async () => {})
    expect(screen.getByRole('button', { name: /copier le lien/i })).not.toBeDisabled()
  })

  it('un aperçu de plus de 500 caractères désactive la copie et le dit', () => {
    // Garde re-portée de `LienTab.tsx:542` (`disabled={isOverLimit}`), perdue dans le défork.
    // Au-delà de 500, `hasValidMeta` est faux (`ShareExportModal.tsx`) ⇒ le meta n'entre PAS dans
    // le lien : sans cette garde on copiait un lien AMPUTÉ de l'aperçu tout juste rédigé, en
    // silence. Le compteur rouge de l'Étage 1 ne suffit pas — il vit dans un tiroir repliable.
    renderTab(makeWorld(), { tiptapCharCount: 501 })
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeDisabled()
    expect(screen.getByText(/ne sera pas inclus dans le lien/i)).toBeTruthy()
  })

  it('isLinkReady n’apparaît PAS dans le contrat ShareWorld (D4)', () => {
    // Le garde de la divergence assumée vs cadrage §3.1/§3.4 : la seule attente async est un état
    // de FORMULAIRE. L'y remonter forcerait l'adaptateur à connaître l'upload.
    const world = makeWorld()
    expect('isLinkReady' in world).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC6 — LE piège n°1 : le QR dépend de la LONGUEUR, jamais de l'image
// ─────────────────────────────────────────────────────────────────────────────

describe('AC6 / D5 — QR conditionné à la longueur, PAS à l’image', () => {
  /**
   * Le test qui verrouille D5. Le cadrage §3.4 demandait EXPLICITEMENT
   * `hasHeaderImage ? <QrIndisponible> : <Qr>` — sur une prémisse fausse : l'image n'est jamais
   * en base64 dans l'URL. Elle est uploadée (`POST /api/share/image` → UUID) et seul `_imgId`
   * (36 caractères) entre dans `?meta=`. Une image ajoute ~40 caractères, pas 2 Ko.
   */
  // 14-9bis — le QR vit derrière le tiroir « QR code et réseaux sociaux » : on l'ouvre d'abord.
  const openQrTiroir = () => fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))

  it('un `_imgId` dans le meta ⇒ le QR EST rendu', () => {
    const urlAvecImage = `${BASE_URL}?meta=${btoa(JSON.stringify({ _imgId: 'b3f1c2d4-5e6f-7a8b-9c0d-1e2f3a4b5c6d' }))}`
    // ~90 caractères : très loin du seuil. Une image ne peut PAS griser le QR.
    expect(urlAvecImage.length).toBeLessThan(2800)
    renderTab(makeWorld(), { enrichedUrl: urlAvecImage })
    openQrTiroir()
    expect(screen.getByTestId('qrcode-svg')).toBeTruthy()
    expect(screen.queryByText(/QR indisponible/i)).toBeNull()
  })

  it('enrichedUrl.length > 2800 ⇒ motif inline nommé + action de réduction', () => {
    renderTab(makeWorld(), { enrichedUrl: `${BASE_URL}?meta=${'x'.repeat(2900)}` })
    openQrTiroir()
    expect(screen.queryByTestId('qrcode-svg')).toBeNull()
    const motif = screen.getByText(/QR indisponible — lien trop long/i)
    expect(motif).toBeTruthy()
    // « Action de réduction » : le motif dit QUOI FAIRE, il ne constate pas.
    expect(motif.textContent).toMatch(/raccourcissez|désactivez/i)
  })

  it('exactement au seuil (2800) le QR est encore rendu — la garde est stricte', () => {
    const url = BASE_URL + '?x=' + 'y'.repeat(2800 - BASE_URL.length - 3)
    expect(url.length).toBe(2800)
    renderTab(makeWorld(), { enrichedUrl: url })
    openQrTiroir()
    expect(screen.getByTestId('qrcode-svg')).toBeTruthy()
  })

  it('le texte d’aide menteur sur l’image et le QR a disparu (`LienTab.tsx:307`)', () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /soigner l’aperçu/i }))
    expect(screen.queryByText(/QR code sera indisponible si l’image est présente/i)).toBeNull()
    expect(screen.queryByText(/QR code sera indisponible/i)).toBeNull()
    // Remplacé par un énoncé EXACT et vérifiable.
    expect(screen.getByText(/Compressée automatiquement/i)).toBeTruthy()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC10 — dégraissage : 4 contrôles morts + 3 doublons
// ─────────────────────────────────────────────────────────────────────────────

describe('AC10 — contrôles morts absents dans TOUS les états', () => {
  function openEverything() {
    renderTab()
    for (const label of [/qr code et réseaux/i, /soigner l’aperçu/i, /options avancées/i, /autres façons de partager/i]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
    }
  }

  it('« Action directe » est absent, tiroirs ouverts compris (D7)', () => {
    openEverything()
    expect(screen.queryByText(/Action directe/i)).toBeNull()
    expect(screen.queryByText(/Ouvrir fiche synthèse/i)).toBeNull()
  })

  it('« Email de contact » est absent, tiroirs ouverts compris (D7)', () => {
    openEverything()
    expect(screen.queryByText(/Email de contact/i)).toBeNull()
    expect(screen.queryByPlaceholderText('votre@email.fr')).toBeNull()
  })

  it('« Envoyer par email » est absent (doublon du bouton mail des réseaux)', () => {
    openEverything()
    expect(screen.queryByText(/Envoyer par email/i)).toBeNull()
  })

  it('la carte « Présenter » est morte — le mode présentation est un TOGGLE (D11)', () => {
    openEverything()
    expect(screen.queryByText(/Copier le lien de présentation/i)).toBeNull()
    // Le foyer unique survit, à l'Étage 2.
    expect(screen.getByText('Mode présentation')).toBeTruthy()
  })

  it('le badge est rendu UNE SEULE fois (ex-doublon)', () => {
    openEverything()
    expect(screen.getAllByText(/Intégrer sur un site web/i)).toHaveLength(1)
  })

  it('la citation est rendue UNE SEULE fois (ex-doublon, D8)', () => {
    openEverything()
    expect(screen.getAllByText('Citation académique')).toHaveLength(1)
  })

  it('le QR et les réseaux sont rendus une seule fois (ex-doublons)', () => {
    openEverything()
    expect(screen.getAllByTestId('qrcode-svg')).toHaveLength(1)
    expect(screen.getAllByText('Partager sur…')).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC6 Lot 1 — RE-PORTÉ. L'invariant qui serait mort avec son test.
// ─────────────────────────────────────────────────────────────────────────────

describe('AC6 Lot 1 (re-porté) — la citation inclut les filtres actifs', () => {
  /**
   * Convention scientifique actée le 2026-05-01 : une citation pointe vers la source
   * PRÉCISE et reproductible, donc filtres compris quand `shareMode='filtered'`.
   *
   * L'ancien test le prouvait sur `syntheseUrl`. Depuis D8, la citation cite `enrichedUrl` — le
   * lien qu'on partage — qui porte les filtres PAR CONSTRUCTION. C'est plus robuste… et
   * exactement pour ça que ça doit rester prouvé : un invariant tenu par construction et prouvé
   * par rien se casse au premier refactor qui « simplifie » la source de la citation.
   */
  it('shareMode="filtered" : la citation générée porte les filtres de enrichedUrl', () => {
    const filteredUrl = `${BASE_URL}?selectedMois=Juin%2CJuillet&stats=richesse`
    const onShareOptionsChange = vi.fn()
    renderTab(makeWorld({ shareMode: 'filtered' }), {
      enrichedUrl: filteredUrl,
      onShareOptionsChange,
    })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    fireEvent.click(screen.getByText('Citation académique'))

    const cite = onShareOptionsChange.mock.calls.at(-1)![0].cite as string
    expect(cite).toContain(filteredUrl)
    expect(cite).toContain('selectedMois=Juin%2CJuillet')
  })

  it('shareMode="full" : la citation ne porte AUCUN filtre', () => {
    const onShareOptionsChange = vi.fn()
    renderTab(makeWorld({ shareMode: 'full' }), { enrichedUrl: BASE_URL, onShareOptionsChange })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    fireEvent.click(screen.getByText('Citation académique'))

    const cite = onShareOptionsChange.mock.calls.at(-1)![0].cite as string
    expect(cite).toContain(BASE_URL)
    expect(cite).not.toContain('selectedMois')
  })

  it('la citation cite enrichedUrl et JAMAIS syntheseUrl (D8 — un objet, un endroit)', () => {
    const onShareOptionsChange = vi.fn()
    renderTab(makeWorld(), { onShareOptionsChange })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    fireEvent.click(screen.getByText('Citation académique'))

    const cite = onShareOptionsChange.mock.calls.at(-1)![0].cite as string
    expect(cite).not.toContain('action=synthese')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 5.13 — RE-PORTÉ : gating des options par la config admin
// ─────────────────────────────────────────────────────────────────────────────

describe('share_menu / partage_options (Story 5.13, re-porté)', () => {
  // 14-9bis — QR + réseaux dans le tiroir « QR code et réseaux sociaux » (gate `qrcode || social`).
  it('qrcode = false (social = true) ⇒ tiroir présent, mais pas de QR dedans', () => {
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, qrcode: false } }))
    fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))
    expect(screen.queryByTestId('qrcode-svg')).toBeNull()
  })

  it('social = false (qrcode = true) ⇒ tiroir présent (via QR), mais AUCUN réseau', () => {
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, social: false } }))
    fireEvent.click(screen.getByRole('button', { name: /qr code et réseaux/i }))
    expect(screen.getByTestId('qrcode-svg')).toBeTruthy()
    expect(screen.queryByText('Partager sur…')).toBeNull()
  })

  it('qrcode = false ET social = false ⇒ pas de tiroir « QR code et réseaux »', () => {
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, qrcode: false, social: false } }))
    expect(screen.queryByRole('button', { name: /qr code et réseaux/i })).toBeNull()
  })

  // 14-12 (D6) — le tiroir est gaté par `integrer` SEUL : `fiche_officielle` ne rend plus rien.
  it('integrer = false ⇒ pas de tiroir « Autres façons » (fiche_officielle sans effet)', () => {
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, integrer: false } }))
    expect(screen.queryByRole('button', { name: /autres façons de partager/i })).toBeNull()
  })

  // D2 — les Étages 1+2 sont gouvernés par la clé `lien`, PAS par `partage`.
  it('options.composition = false ⇒ Étages 1+2 masqués (D2 / parité fiche)', () => {
    // 14-5 (D2) : l'ex-clé legacy `share_menu.tabs.lien` est devenue l'option `composition`.
    // La traduction vit dans le shim de `getShareConfig` ; ici on est en aval, déjà résolu.
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, composition: false } }))
    expect(screen.queryByRole('button', { name: /soigner l’aperçu/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /options avancées/i })).toBeNull()
    // L'Étage 0 reste entier : le parcours 90 % ne dépend pas de la clé `lien`.
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeTruthy()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 14-12 — « Autres façons » : plus de « Fiche officielle », copie HTML en un clic
// ─────────────────────────────────────────────────────────────────────────────

describe('14-12 — Autres façons de partager', () => {
  const openAutresFacons = () => fireEvent.click(screen.getByRole('button', { name: /autres façons de partager/i }))

  // AC1 — la carte « Fiche officielle » ne rend plus rien, `fiche_officielle` ON ou OFF.
  it.each([true, false])('« Copier le lien fiche » est absent (fiche_officielle = %s)', (fiche) => {
    renderTab(makeWorld({}, { options: { ...ALL_OPTIONS, fiche_officielle: fiche } }))
    openAutresFacons()
    expect(screen.queryByRole('button', { name: /copier le lien fiche/i })).toBeNull()
    expect(screen.queryByText(/Fiche officielle/i)).toBeNull()
    // Le bloc « Intégrer » reste, lui.
    expect(screen.getByText(/Intégrer sur un site web/i)).toBeTruthy()
  })

  // AC2 — bouton primaire « Copier le code HTML » présent, AVANT le dépliable « Voir le code ».
  it('rend « Copier le code HTML » AU-DESSUS du dépliable « Voir le code »', () => {
    renderTab()
    openAutresFacons()
    const copyBtn = screen.getByRole('button', { name: /copier le code html/i })
    const voirCode = screen.getByRole('button', { name: /voir le code/i })
    expect(copyBtn).toBeTruthy()
    // Ordre DOM (jsdom ne calcule pas le layout — on prouve la position par l'ordre du document).
    expect(copyBtn.compareDocumentPosition(voirCode) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // AC2 — le clic copie le MÊME HTML que celui du `<pre>`, via onCopyText, et affiche « Code copié ! ».
  it('un clic sur « Copier le code HTML » appelle onCopyText avec le snippet et affiche le feedback', async () => {
    renderTab()
    openAutresFacons()
    // Le snippet affiché dans « Voir le code » = la string copiée.
    fireEvent.click(screen.getByRole('button', { name: /voir le code/i }))
    const snippet = document.querySelector('pre')!.textContent!
    expect(snippet).toContain('<a href=')

    fireEvent.click(screen.getByRole('button', { name: /copier le code html/i }))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(snippet)
    })
    expect(await screen.findByRole('button', { name: /code copié !/i })).toBeTruthy()
  })

  // AC2/D2 — le bouton de copie INTERNE au dépliable (« Copier le snippet ») est retiré.
  it('le dépliable « Voir le code » ne contient plus de bouton « Copier le snippet »', () => {
    renderTab()
    openAutresFacons()
    fireEvent.click(screen.getByRole('button', { name: /voir le code/i }))
    expect(screen.queryByRole('button', { name: /copier le snippet/i })).toBeNull()
    // Un seul bouton de copie dans tout l'étage.
    expect(screen.getAllByRole('button', { name: /copier le code html/i })).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC7 — les libellés viennent du world
// ─────────────────────────────────────────────────────────────────────────────

describe('AC7 — le segmented consomme world.scopeLabels', () => {
  it('rend les libellés du world, pas des constantes', () => {
    renderTab(makeWorld({ scopeLabels: { filtered: 'Vue filtrée', full: 'Fiche complète' } }))
    expect(screen.getByRole('radio', { name: /vue filtrée/i })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /fiche complète/i })).toBeTruthy()
    expect(screen.queryByText(/territoire entier/i)).toBeNull()
  })

  it('contextLine est rendue quand des filtres sont actifs, et jamais en mode full', () => {
    const world = makeWorld({
      shareMode: 'filtered',
      contextLine: 'Le lien ouvrira ce territoire avec : Groupe : Oiseaux',
      snapshot: () => ({ filters: {} as never, statsOrder: [], filterSummary: 'Groupe : Oiseaux', hasActiveFilters: true }),
    })
    const { rerender } = renderTab(world)
    expect(screen.getByText(/Le lien ouvrira ce territoire avec/)).toBeTruthy()

    rerender(
      <ShareProvider world={{ ...world, shareMode: 'full' }}>
        <PartagerTab
          enrichedUrl={BASE_URL}
          tiptapCharCount={0}
          tiptapContent={null}
          onContentChange={vi.fn()}
          shareOptions={{}}
          onShareOptionsChange={vi.fn()}
          siteLabel="Mon Observatoire"
        />
      </ShareProvider>
    )
    expect(screen.queryByText(/Le lien ouvrira ce territoire avec/)).toBeNull()
  })

  it('sans filtre actif : « vue filtrée » est inerte (§4ter — pas de faux choix)', () => {
    renderTab()
    expect(screen.getByRole('radio', { name: /vue filtrée actuelle/i })).toBeDisabled()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Étage 1 — invariants re-portés de l'ex-onglet « Lien & Réseaux »
// ─────────────────────────────────────────────────────────────────────────────

describe('Étage 1 — éditeur enrichi (invariants re-portés de LienTab)', () => {
  it('l’éditeur Tiptap et le compteur 0/500 sont rendus une fois le tiroir ouvert', () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /soigner l’aperçu/i }))
    expect(screen.getByTestId('tiptap-editor')).toBeTruthy()
    expect(screen.getByText('0 / 500 caractères')).toBeTruthy()
  })

  it('le compteur passe au rouge au-delà de 500 caractères', () => {
    renderTab(makeWorld(), { tiptapCharCount: 501 })
    fireEvent.click(screen.getByRole('button', { name: /soigner l’aperçu/i }))
    expect(screen.getByText('501 / 500 caractères').className).toContain('text-red-400')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Étage 2 — le mode présentation, foyer unique (D11)
// ─────────────────────────────────────────────────────────────────────────────

describe('Étage 2 — mode présentation (foyer unique, D11)', () => {
  it('le toggle « Mode présentation » écrit shareOptions.viewPresent', () => {
    const onShareOptionsChange = vi.fn()
    renderTab(makeWorld(), { onShareOptionsChange })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    fireEvent.click(screen.getByText('Mode présentation'))
    expect(onShareOptionsChange).toHaveBeenCalledWith(expect.objectContaining({ viewPresent: true }))
  })

  it('le toggle « Vue figée » écrit shareOptions.lock', () => {
    const onShareOptionsChange = vi.fn()
    renderTab(makeWorld(), { onShareOptionsChange })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    fireEvent.click(screen.getByText('Vue figée (filtres désactivés)'))
    expect(onShareOptionsChange).toHaveBeenCalledWith(expect.objectContaining({ lock: true }))
  })

  // Story backlog-cliquables-2 (AC2) : l'ancien `<label onClick>` sans input n'était ni
  // focalisable ni annoncé. Un `<button>` natif reçoit le focus au Tab et bascule à Espace et
  // Entrée (prouvé au vrai clavier par `e2e/preview/partage-modale-14-3.spec.ts`).
  it('les options avancées sont de vrais interrupteurs : `<button type="button" role="switch">`', () => {
    renderTab(makeWorld(), { shareOptions: { lock: true } })
    fireEvent.click(screen.getByRole('button', { name: /options avancées/i }))
    const figee = screen.getByRole('switch', { name: 'Vue figée (filtres désactivés)' })
    expect(figee.tagName).toBe('BUTTON')
    expect(figee.getAttribute('type')).toBe('button')
    expect(figee.getAttribute('aria-checked')).toBe('true')
    expect(figee.className).toContain('focus-visible:outline-[var(--color-accent)]')
    expect(screen.getByRole('switch', { name: 'Citation académique' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('switch', { name: /Mode présentation/ })).toBeTruthy()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 14-9 — GARDE DE CLASSES (cliquet, PAS une preuve de comportement)
// ─────────────────────────────────────────────────────────────────────────────

describe('14-9 — garde layout scroll (cliquet, Contrat §1)', () => {
  /**
   * ⚠️ jsdom ne calcule AUCUN layout : ce test ne prouve NI AC1 (arrondis) NI AC2 (scroll) NI AC4
   * (pas d'ascenseur X) — il asserte seulement la PRÉSENCE des classes utilitaires qui portent le
   * fix. But unique : empêcher une story future de les retirer en croyant nettoyer (c'est
   * exactement ce genre de retrait silencieux qui a régressé la modale entre 14-3 et 14-9). La
   * preuve de comportement vit dans `e2e/preview/partage-scroll-14-9.spec.ts` (vrai Chromium, layout réel).
   */
  it('la racine du corps porte min-h-0 + overflow-y-auto + overflow-x-hidden + min-w-0', () => {
    renderTab()
    const body = screen.getByTestId('partager-body')
    // D1 — le porteur du overflow-y doit pouvoir rétrécir sous son contenu, sinon jamais de scroll.
    expect(body.className).toContain('min-h-0')
    expect(body.className).toContain('overflow-y-auto')
    // D2 — ferme la porte de sortie de la fuite horizontale (axe X laissé `visible` par y-auto).
    expect(body.className).toContain('overflow-x-hidden')
    // D3 — enfant flex-row : autorise le rétrécissement sous la largeur intrinsèque (URL, snippet).
    expect(body.className).toContain('min-w-0')
  })

  it('l’Étage 0 sticky ne porte plus de marge négative -mx-1 (D4 — fuite X éliminée à la source)', () => {
    renderTab()
    const body = screen.getByTestId('partager-body')
    const sticky = body.querySelector('.sticky') as HTMLElement | null
    expect(sticky).not.toBeNull()
    expect(sticky!.className).toContain('sticky')
    // La marge négative (source mécanique n°1 du débord X) est éliminée, pas masquée sous D2.
    expect(sticky!.className).not.toContain('-mx-1')
  })

  it('backlog-smartphone-3 (D5, P8-1) — en feuille, l’Étage 0 n’est plus collant ni flouté, son enveloppe reste', () => {
    renderTab(makeWorld(), { enFeuille: true })
    const body = screen.getByTestId('partager-body')
    const etage0 = body.firstElementChild as HTMLElement
    expect(etage0.contains(screen.getByRole('button', { name: /Copier le lien/ }))).toBe(true)
    expect(etage0.className).not.toContain('sticky')
    expect(etage0.className).not.toContain('backdrop-blur')
    expect(etage0.className).toContain('rounded-xl')
    expect(etage0.className).toContain('bg-white/40')
    expect(body.querySelector('.sticky')).toBeNull()
  })

  it('backlog-smartphone-3 (D4) — en feuille, `partager-body` ne défile plus et coupe X par `clip`', () => {
    renderTab(makeWorld(), { enFeuille: true })
    const cls = screen.getByTestId('partager-body').className
    expect(cls).not.toMatch(/overflow-y-(auto|scroll)/)
    expect(cls).not.toContain('min-h-0')
    // `hidden` ferait de ce nœud un conteneur de défilement (Y passerait à `auto`).
    expect(cls).not.toContain('overflow-x-hidden')
    expect(cls).toContain('overflow-x-clip')
  })
})
