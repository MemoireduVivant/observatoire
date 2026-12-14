// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **LE GESTE, de bout en bout :
 * un clic, trois écritures, et le bandeau qui dit la vérité entière.**
 *
 * ✅ **Story `backlog-admin-05` (AC7) : la vérité a changé, et ce fichier la suit.** Le style de la
 * carte est devenu la clé `choropleth_style` : les TROIS écritures du bouton vont dans
 * `admin_config`, toutes capturées. Le bandeau annonce « 3 réglages » et n'avoue plus rien ; « les
 * palettes de couleurs de la carte » ne sont plus nommées comme non portables, parce qu'elles
 * voyagent. Ce qui suit l'ancienne version est gardé pour l'histoire du retour terrain.
 *
 * ## ⛔ Pourquoi ce fichier existe, et ce qu'il remplace
 *
 * La story demandait (T9) une vérification **en navigateur** sur `bas-biodivhdf`. Elle n'a pas
 * pu être faite : cette branche n'y est **pas déployée**. Le précédent de BAS-10 est le même, et
 * il a été traité en exerçant la chaîne réelle hors navigateur.
 *
 * ⚠️ **Ce test n'est pas un substitut cosmétique : c'est le seul maillon qu'aucun autre fichier
 * ne couvre.** Les tests du producteur prouvent que le marqueur sort de la charge ; ceux de la
 * couche de données, qu'il est posé au refus ; celui du bandeau, que la phrase s'affiche. Aucun
 * ne prouve que **le geste de l'écran réel** (story backlog-admin-13c : la barre) déclenche les trois
 * écritures, et qu'elles soient toutes capturées. C'est-à-dire précisément le fait que le retour
 * terrain du 2026-09-12 a signalé : *« Style de la carte ne fonctionne pas »*.
 *
 * ## ⚠️ Ce qui est RÉEL ici, et ce qui est simulé
 *
 * Réels : l'écran `/admin/carte`, `useAdminConfig`, `@/lib/data/admin`, l'accumulateur, le
 * producteur de liens et le bandeau. **Un seul** point est simulé — `fetch`, qui rend le
 * `403 sandbox_lecture_seule` que l'instance de démonstration rend réellement (vérifié par
 * `curl` le 2026-09-12 : `POST /api/admin/stat-info/` ⇒ 403), et la route publique
 * `/api/choropleth-ui/`, qui sert à l'écran le style de la table legacy tant que la clé est absente.
 *
 * Trois enfants lourds sont stubés, comme le fait déjà `carte-panneau-couches.test.tsx` : ils
 * n'ont aucune part au geste, et leur montage réel n'achèterait que du temps.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import { LIBELLE_SECTION } from '@/lib/previewCharge'

vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="stub-taxo-search" />,
}))
// Story backlog-admin-13c : des témoins CLIQUABLES, puisque la barre ne poste que ce qui a été
// modifié : le geste touche le style, un niveau de filtre et les palettes.
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({
  default: ({ label, value, onChange }: { label: string; value: object; onChange: (v: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ ...value, fill_opacity: 0.5 })}>{`opacité 0,5 : ${label}`}</button>
  ),
}))
vi.mock('@/components/admin/RampCurationEditor', () => ({
  default: ({ onChange }: { onChange: (v: string[] | null) => void }) => (
    <button type="button" data-testid="stub-ramp-curation" onClick={() => onChange(['magma'])}>
      choisir magma
    </button>
  ),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
// Story backlog-admin-14a : le style de la carte a quitté `/admin/carte` pour « Carte d'accueil ».
import { CarteAccueilPanel as CartePage } from '../CarteAccueilPanel'
import { SandboxChargeProvider } from '@/components/admin/SandboxChargeProvider'
import { SandboxBanner } from '@/components/admin/SandboxBanner'
import { publierCollecteNonPortable } from '@/lib/sandboxNonPortable'

const reponse = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }) as unknown as Response

/**
 * Le serveur de l'instance de démonstration, réduit à son contrat : il SERT la configuration et
 * REFUSE toute écriture.
 *
 * ⚠️ La configuration ne porte pas `choropleth_style` (instance non migrée, celle de la
 * démonstration aujourd'hui) : l'écran lit alors le style servi par `/api/choropleth-ui/`, ici
 * absent, donc les défauts.
 */
const serveurBacASable = vi.fn(async (url: string, init?: RequestInit) => {
  const methode = init?.method ?? 'GET'
  if (methode === 'GET') {
    if (String(url).startsWith('/api/choropleth-ui/')) return reponse(200, {})
    return reponse(200, { config: {}, updatedAt: {} })
  }
  return reponse(403, { error: SANDBOX_LECTURE_SEULE })
})

/** ⚠️ Plusieurs tours : la construction du lien enchaîne des compressions asynchrones. */
const laisserRespirer = async () => {
  for (let tour = 0; tour < 20; tour += 1) {
    await act(async () => {
      await new Promise((resoudre) => setTimeout(resoudre, 5))
    })
  }
}

const monter = async () => {
  const rendu = render(
    <SandboxChargeProvider sandbox>
      <SandboxBanner />
      <CartePage />
    </SandboxChargeProvider>
  )
  await waitFor(() => expect(screen.getByText('Style de la carte')).toBeInTheDocument())
  await laisserRespirer()
  return rendu
}

/** Le bandeau du bac à sable : la région d'annonce qui parle de réglages (la barre parle de modifications). */
const bandeau = () =>
  screen.getAllByRole('status').find((e) => /réglage/.test(e.textContent ?? '')) as HTMLElement

/** Le geste : un réglage sur chacune des trois cartes du style, puis « Enregistrer » de la barre. */
const gesteTroisCartes = () => {
  fireEvent.click(screen.getAllByRole('button', { name: /^opacité 0,5/ })[0])
  fireEvent.click(screen.getByRole('checkbox', { name: 'Espèce' }))
  fireEvent.click(screen.getByTestId('stub-ramp-curation'))
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
}

beforeEach(() => {
  publierCollecteNonPortable(null)
  serveurBacASable.mockClear()
  vi.stubGlobal('fetch', serveurBacASable)
})

describe('backlog-admin-05 / AC7 : « Style de la carte » : 3 réglages emportés, AUCUN aveu', () => {
  it('« Enregistrer » emporte le style avec les deux autres réglages', async () => {
    await monter()

    gesteTroisCartes()
    await laisserRespirer()

    // ⛔ Le décompte compte le STYLE : 2 réglages et un aveu jusqu'à la story backlog-admin-05,
    // 3 réglages depuis, parce que la rampe voyage enfin.
    expect(bandeau().textContent).toMatch(/Ce lien emporte 3 réglages/)

    // ⛔ Et plus aucun aveu : « les palettes de couleurs de la carte » ne sont plus nommées comme
    // non portables, puisqu'elles voyagent (AC7).
    expect(bandeau().textContent).not.toMatch(/Ne voyage pas dans le lien/i)
    expect(bandeau().textContent).not.toContain('les palettes de couleurs de la carte')
    expect(bandeau().textContent).not.toContain('choropleth')

    // …et le lien EXISTE, les deux boutons sont actifs.
    for (const bouton of ['Voir le résultat', 'Copier le lien']) {
      expect(screen.getByRole('button', { name: new RegExp(bouton, 'i') })).toBeEnabled()
    }
  })

  it('⚠️ les TROIS écritures du geste sont bien parties (sinon le test prouverait autre chose)', async () => {
    await monter()
    serveurBacASable.mockClear()

    gesteTroisCartes()
    await laisserRespirer()

    const ecritures = serveurBacASable.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET')
    const cibles = ecritures.map(([url, init]) => `${init!.method} ${url}`)
    // UN `POST /api/admin/config/batch/` (story backlog-admin-06, AC11) portant les trois clés,
    // toutes capturées par `useAdminConfig` : `choropleth_style`, `choropleth_ui`,
    // `layers_config`. ⛔ Plus aucun `PUT /api/admin/choropleth-config/` : le bouton n'écrit plus
    // dans la table (story backlog-admin-05, AC6).
    //
    // ⛔ **Le CHIFFRE EXACT, jamais `toBeGreaterThanOrEqual(1)`** (correctif de revue adverse,
    // 2026-09-12) : il rougira aussi bien si une écriture disparaît que si une quatrième apparaît
    // sans que personne l'ait décidé.
    expect(cibles).toEqual(['POST /api/admin/config/batch/'])
    expect(cibles.filter((c) => c.includes('choropleth-config'))).toEqual([])
    const cles = (JSON.parse(String(ecritures[0][1]!.body)).changes as { key: string }[]).map((c) => c.key).sort()
    expect(cles).toEqual(['choropleth_style', 'choropleth_ui', 'layers_config'])
  })

  it('AC15 — ⛔ AC NÉGATIF : le toast neutre est INCHANGÉ, aucun toast rouge n’apparaît', async () => {
    await monter()

    gesteTroisCartes()
    await laisserRespirer()

    // Le refus du bac à sable N'EST PAS UNE PANNE : l'écran le dit, en vert. C'est
    // `toastEchec` (BAS-3, AC13) qui teste `dernierRefusSandbox() || estRefusSandbox(e)`, et
    // BAS-11 ne doit pas y toucher — une démonstration qui rougit à chaque clic est l'inverse
    // de ce que le lot promet.
    // ⛔ **UNE fois, plus deux** (story backlog-admin-06, AC12). La phrase était rendue deux fois
    // (le toast LOCAL de la section et celui du hook). Story backlog-admin-13c : plus de toast
    // local, seul celui de la barre parle. Le chiffre exact rougira si la redondance revient.
    expect(screen.getAllByText(MESSAGE_REFUS_SANDBOX)).toHaveLength(1)
    expect(screen.queryByText(/Erreur lors de l’enregistrement/i)).toBeNull()
    expect(screen.queryByText(/Erreur lors de l'enregistrement/i)).toBeNull()
    // …et surtout pas le toast de succès : l'écran n'affirme pas avoir enregistré.
    expect(screen.queryByText('Rampes enregistrées')).toBeNull()
  })
})

describe('BAS-11 — contrôle anti-tautologie : sans clic, le bandeau n’avoue RIEN', () => {
  it('au montage, aucun aveu et aucun réglage emporté', async () => {
    await monter()
    expect(bandeau().textContent).toMatch(/Aucun réglage à emporter pour l’instant/)
    expect(bandeau().textContent).not.toMatch(/Ne voyage pas dans le lien/i)
    expect(bandeau().textContent).not.toContain(LIBELLE_SECTION.choropleth_style)
  })
})
