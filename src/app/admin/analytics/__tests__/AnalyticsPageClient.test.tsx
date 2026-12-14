// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC5/AC6/AC7 (story analytics-3) — l'écran « Fréquentation ».
 *
 * Ce que ces tests protègent : un tenant qui ouvre l'écran ne doit JAMAIS voir une vitrine
 * cassée, une grille de « 0 », un « NaN % », un `undefined`, ni un pourcentage calculé sur
 * trois visiteurs. Aucune de ces fautes ne lève d'exception — elles s'affichent, simplement.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

/**
 * Le mock CAPTURE les props au lieu de les jeter.
 *
 * ⚠️ Sans ça, le câblage `echelleSparkline` → props d'axes est **invisible aux tests** : le
 * composant peut repasser `axisLeft={null}` / `axisBottom={null}` sans qu'aucune assertion ne
 * bronche — la page se rend, `data-testid="sparkline"` est là, la suite est verte, et le
 * graphique redevient la forme muette d'avant. C'est exactement le maillon que ce fichier
 * doit surveiller, parce que le noyau (`sparklineEchelle.test.ts`) prouve le CALCUL, pas
 * le fait qu'on s'en serve.
 */
const propsSparkline: Record<string, unknown>[] = []
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: Record<string, unknown>) => {
    propsSparkline.push(props)
    return <div data-testid="sparkline" />
  },
}))

const mockSave = vi.fn()
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save: mockSave,
    // Story backlog-admin-10 : la barre enregistre par `saveMany`, simulé par des `save` successifs.
    saveMany: saveManyParSave(mockSave),
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    // Story BAS-3 (AC13) — le hook expose désormais si le dernier `save` s'est heurté au refus
    // du bac à sable. Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
  }),
}))

import { saveManyParSave } from '@/test/saveManyParSave'
import { AnalyticsPageClient, type AnalyticsPayload } from '../AnalyticsPageClient'
import { CIBLES_INTERNES_MAX } from '@/lib/analytics/rollup'

const MOIS_DISPO = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07']

const PAYLOAD_PLEIN: AnalyticsPayload = {
  mois: '2026-07',
  erreur: false,
  enCours: true,
  vide: false,
  visites: 1240,
  visitesMoisPrecedent: 1050,
  deltaPct: null, // mois en cours ⇒ masqué en amont
  visitesParJourMoyen: 49,
  pagesExplorees: 3120,
  pctMobile: 63,
  vuesEmbed: 0,
  vedette: { cdRef: 60585, nomVern: 'Chevreuil', nomValide: 'Capreolus capreolus', nbVues: 84 },
  ficheTop: '/especes',
  serie: MOIS_DISPO.map((mois, i) => ({ mois, visites: 100 * (i + 1) })),
  technique: {
    parJour: [{ jour: '2026-07-10', visites: 20, pages: 50 }],
    parDevice: [{ device: 'mobile', visites: 17 }],
    parEventType: [{ eventType: 'page_view', evenements: 65, visiteurs: 30 }],
    topCibles: [{ eventType: 'page_view', target: '/especes', evenements: 12, visiteurs: 6 }],
    // Agrégat B (story analytics-4) — cambouis du `<details>`, jamais de la vitrine.
    parFiltre: [
      { target: 'selectedMois', evenements: 12, visiteurs: 5 },
      { target: 'temporal', evenements: 4, visiteurs: 2 },
    ],
    parStat: [{ target: 'phenologie', evenements: 7, visiteurs: 3 }],
  },
}

const PAYLOAD_VIDE: AnalyticsPayload = {
  ...PAYLOAD_PLEIN,
  vide: true,
  visites: 0,
  visitesMoisPrecedent: null,
  deltaPct: null,
  visitesParJourMoyen: 0,
  pagesExplorees: 0,
  pctMobile: null,
  vuesEmbed: 0,
  vedette: null,
  ficheTop: null,
  serie: MOIS_DISPO.map((mois) => ({ mois, visites: 0 })),
  technique: {
    parJour: [],
    parDevice: [],
    parEventType: [],
    topCibles: [],
    parFiltre: [],
    parStat: [],
  },
}

function brancherFetch(payload: AnalyticsPayload | 'erreur') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('/api/especes/')) {
        return { ok: true, json: async () => ({ photos: [] }) } as Response
      }
      if (payload === 'erreur') return { ok: false, json: async () => ({}) } as Response
      return { ok: true, json: async () => payload } as Response
    }),
  )
}

function rendre(props: Partial<React.ComponentProps<typeof AnalyticsPageClient>> = {}) {
  return render(
    <AnalyticsPageClient
      initialEnabled
      moisCourant="2026-07"
      moisDisponibles={MOIS_DISPO}
      {...props}
    />,
  )
}

beforeEach(() => {
  mockSave.mockReset()
  mockSave.mockResolvedValue({ updated_at: new Date() })
  propsSparkline.length = 0
  brancherFetch(PAYLOAD_PLEIN)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// ─── Analytics OFF ───────────────────────────────────────────────────────────

describe('AnalyticsPageClient — analytics OFF', () => {
  it('affiche l’interrupteur et une explication, JAMAIS une vitrine', async () => {
    rendre({ initialEnabled: false })

    expect(screen.getByText(/mesure de fréquentation est/i)).toBeInTheDocument()
    expect(screen.getByText(/Mesurer la fréquentation/i)).toBeInTheDocument()
    // Aucune carte de chiffres, aucune sparkline, aucun détail technique.
    expect(screen.queryByText(/Pages explorées/i)).not.toBeInTheDocument()
    expect(screen.queryByTestId('sparkline')).not.toBeInTheDocument()
    expect(screen.queryByText(/Détails techniques/i)).not.toBeInTheDocument()
  })

  it('ne charge RIEN tant que la mesure est désactivée (aucun round-trip)', () => {
    rendre({ initialEnabled: false })
    const calls = vi.mocked(global.fetch).mock.calls
    expect(calls.filter((c) => String(c[0]).includes('/api/admin/analytics'))).toHaveLength(0)
  })

  it('n’affiche aucun « 0 » de vitrine en mode OFF', () => {
    rendre({ initialEnabled: false })
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('backlog-admin-10 (S3-D1) : basculer ne fait QUE modifier le brouillon, aucune écriture', () => {
    rendre({ initialEnabled: false })

    const interrupteur = screen.getByRole('switch', { name: /Mesurer la fréquentation/i })
    fireEvent.click(interrupteur)

    expect(mockSave).not.toHaveBeenCalled()
    expect(interrupteur).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('1 modification non enregistrée')
    // La vitrine ne promet rien avant « Enregistrer ».
    expect(screen.getByText(/mesure de fréquentation est/i)).toBeInTheDocument()
    expect(screen.queryByText(/premières mesures apparaîtront/i)).not.toBeInTheDocument()
  })

  it('« Enregistrer » écrit analytics_config, et l’écran bascule sur le succès', async () => {
    mockSave.mockResolvedValue({ updated_at: new Date('2026-10-03T10:00:00Z') })
    brancherFetch(PAYLOAD_VIDE)
    rendre({ initialEnabled: false })

    fireEvent.click(screen.getByRole('switch', { name: /Mesurer la fréquentation/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(mockSave).toHaveBeenCalledWith('analytics_config', { enabled: true }))
    expect(await screen.findByText(/premières statistiques apparaîtront ici/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument()
  })

  it('story backlog-admin-13c : la carte « Mesure d’audience » porte sa date, et la suit après le succès', async () => {
    mockSave.mockResolvedValue({ updated_at: new Date('2026-10-03T10:00:00Z') })
    brancherFetch(PAYLOAD_VIDE)
    rendre({ initialEnabled: false, initialModifieLe: '01/10/2026 à 09:00' })
    const carte = () => screen.getByRole('heading', { name: 'Mesure d’audience' }).closest('.modern-card') as HTMLElement
    expect(within(carte()).getByText('Modifié le 01/10/2026 à 09:00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: /Mesurer la fréquentation/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    // 10:00 UTC le 3 octobre : 12:00 à Paris (heure d'été), par le formateur unique.
    expect(await screen.findByText('Modifié le 03/10/2026 à 12:00')).toBeInTheDocument()
  })

  it('un échec d’écriture ne bascule PAS l’écran (pas de faux positif), et la barre reste', async () => {
    mockSave.mockResolvedValue(null)
    rendre({ initialEnabled: false })

    fireEvent.click(screen.getByRole('switch', { name: /Mesurer la fréquentation/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(mockSave).toHaveBeenCalled())
    expect(screen.getByText(/mesure de fréquentation est/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
  })

  it('« Prévisualiser » n’existe jamais ici : la page est fermée en bac à sable', () => {
    rendre({ initialEnabled: false })
    fireEvent.click(screen.getByRole('switch', { name: /Mesurer la fréquentation/i }))
    expect(screen.queryByRole('button', { name: 'Prévisualiser' })).not.toBeInTheDocument()
  })
})

// ─── État vide ───────────────────────────────────────────────────────────────

describe('AnalyticsPageClient — état vide (AC6a)', () => {
  beforeEach(() => brancherFetch(PAYLOAD_VIDE))

  it('affiche la carte d’attente chaleureuse', async () => {
    rendre()
    expect(
      await screen.findByText(/premières statistiques apparaîtront ici/i),
    ).toBeInTheDocument()
  })

  it('n’affiche AUCUNE grille de zéros ni « NaN »', async () => {
    const { container } = rendre()
    await screen.findByText(/premières statistiques apparaîtront ici/i)

    expect(screen.queryByText(/Pages explorées/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Espèce vedette/i)).not.toBeInTheDocument()
    expect(container.textContent).not.toContain('NaN')
    expect(container.textContent).not.toContain('undefined')
  })

  it('l’interrupteur reste visible et allumé (l’écran n’est pas cassé)', async () => {
    rendre()
    await screen.findByText(/premières statistiques apparaîtront ici/i)
    expect(screen.getByText(/Mesurer la fréquentation/i)).toBeInTheDocument()
  })
})

// ─── Vitrine ─────────────────────────────────────────────────────────────────

describe('AnalyticsPageClient — vitrine (AC5)', () => {
  it('rend la phrase copiable en tête, avec les deux boutons de copie', async () => {
    rendre()
    expect(await screen.findByText(/votre observatoire a reçu/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Copier$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copier version longue/ })).toBeInTheDocument()
  })

  it('rend les QUATRE cartes, et pas une de plus', async () => {
    const { container } = rendre()
    await screen.findByText(/Pages explorées/i)
    // Portée limitée à la grille : « Visites » est aussi un en-tête de colonne du bloc
    // technique, ce qui rendrait une recherche globale ambiguë.
    const grille = within(container.querySelector('.grid') as HTMLElement)
    expect(grille.getByText('Visites')).toBeInTheDocument()
    expect(grille.getByText('Espèce vedette')).toBeInTheDocument()
    expect(grille.getByText('Pages explorées')).toBeInTheDocument()
    expect(grille.getByText('Sur téléphone')).toBeInTheDocument()
    expect(container.querySelectorAll('.grid > div')).toHaveLength(4)
    // Les métriques explicitement écartées par le cadrage ne doivent pas réapparaître.
    expect(screen.queryByText(/rebond/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/durée de session/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/sources de trafic/i)).not.toBeInTheDocument()
  })

  it('dit « visites », jamais « visiteurs uniques » ni « personnes » (§Décision 4)', async () => {
    const { container } = rendre()
    await screen.findByText(/Pages explorées/i)
    const texte = container.textContent ?? ''
    expect(texte).toContain('Visites')
    expect(texte).not.toMatch(/visiteurs uniques/i)
    expect(texte).not.toMatch(/\bpersonnes\b/i)
  })

  it('mois en cours ⇒ badge « en cours » et AUCUN delta affiché (AC6d)', async () => {
    rendre()
    await screen.findByText(/Pages explorées/i)
    expect(screen.getByText('en cours')).toBeInTheDocument()
    expect(screen.queryByText(/vs juin 2026/i)).not.toBeInTheDocument()
  })

  it('delta publiable ⇒ affiché avec son signe et le mois comparé', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, mois: '2026-06', enCours: false, deltaPct: 18 })
    rendre({ moisCourant: '2026-07' })
    expect(await screen.findByText(/\+18 % vs mai 2026/)).toBeInTheDocument()
  })

  it('delta masqué ⇒ aucun pourcentage de variation (petit échantillon, AC6c)', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, mois: '2026-06', enCours: false, deltaPct: null })
    const { container } = rendre({ moisCourant: '2026-07' })
    await screen.findByText(/Pages explorées/i)
    expect(container.textContent).not.toMatch(/% vs /)
  })

  it('pctMobile null ⇒ « — », jamais « 0 % » (AC6e)', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, pctMobile: null })
    rendre()
    await screen.findByText(/Sur téléphone/i)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByText('0 %')).not.toBeInTheDocument()
  })

  it('vues d’embed > 0 ⇒ micro-ligne dédiée, jamais noyée dans « visites »', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, vuesEmbed: 42 })
    rendre()
    expect(await screen.findByText(/42 vues intégrées sur des sites partenaires/)).toBeInTheDocument()
  })

  it('aucune vue d’embed ⇒ pas de micro-ligne', async () => {
    rendre()
    await screen.findByText(/Pages explorées/i)
    expect(screen.queryByText(/vues intégrées/)).not.toBeInTheDocument()
  })
})

describe('AnalyticsPageClient — espèce vedette (AC6b)', () => {
  it('nom vernaculaire présent ⇒ « Français (Latin) » sur la carte (backlog-noms-fr-4, D-N13)', async () => {
    rendre()
    // Le binôme est dans un `<em>` : on cible le paragraphe par son texte complet.
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'Chevreuil (Capreolus capreolus)')).toBeInTheDocument()
  })

  it('nom_vern TaxRef multiple ⇒ le premier nom, jamais la liste brute', async () => {
    brancherFetch({
      ...PAYLOAD_PLEIN,
      vedette: { cdRef: 54417, nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nomValide: 'Gonepteryx rhamni', nbVues: 84 },
    })
    rendre()
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'Citron (Gonepteryx rhamni)')).toBeInTheDocument()
    expect(screen.queryByText(/Limon/)).toBeNull()
  })

  it('vernaculaire absent ⇒ nom scientifique EN ITALIQUE', async () => {
    brancherFetch({
      ...PAYLOAD_PLEIN,
      vedette: { cdRef: 60585, nomVern: null, nomValide: 'Capreolus capreolus', nbVues: 84 },
    })
    const { container } = rendre()
    await screen.findByText(/Espèce vedette/)
    // Le nom apparaît aussi dans la phrase copiable : on cible la CARTE.
    const grille = container.querySelector('.grid') as HTMLElement
    await waitFor(() =>
      expect(within(grille).getByText('Capreolus capreolus').tagName).toBe('EM'),
    )
  })

  it('identité irrésolvable ⇒ état d’attente digne, jamais un cd_ref nu', async () => {
    brancherFetch({
      ...PAYLOAD_PLEIN,
      vedette: { cdRef: 60585, nomVern: null, nomValide: null, nbVues: 84 },
    })
    rendre()
    const carte = (await screen.findByText('Espèce vedette')).closest('div')!
    // ⚠️ **Pas** « aucune fiche consultée » : une fiche l'a bien été, c'est son identité qui
    // n'a pas pu être résolue. Affirmer la non-consultation serait un mensonge d'écran.
    expect(within(carte).getByText(/n’a pas pu être identifiée/i)).toBeInTheDocument()
    expect(within(carte).queryByText(/Aucune fiche espèce/i)).not.toBeInTheDocument()
    expect(within(carte).queryByText('60585')).not.toBeInTheDocument()
  })

  it('aucune vedette ⇒ même état d’attente', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, vedette: null })
    rendre()
    expect(await screen.findByText(/Aucune fiche espèce/i)).toBeInTheDocument()
  })
})

describe('AnalyticsPageClient — sparkline et détails techniques', () => {
  it('rend la sparkline avec une description textuelle équivalente (a11y)', async () => {
    rendre()
    expect(await screen.findByTestId('sparkline')).toBeInTheDocument()
    const description = screen.getAllByText(/Visites par mois :/)
    expect(description.length).toBeGreaterThan(0)
    expect(description[0].textContent).toContain('juillet 2026')
  })

  it('gradue les DEUX axes — la courbe ne doit plus être une forme muette', async () => {
    rendre()
    await screen.findByTestId('sparkline')
    const props = propsSparkline.at(-1)!

    // Le défaut d'origine, mot pour mot : les deux axes à `null`. Une courbe sans échelle
    // montre une tendance sans jamais dire ni quand ni combien.
    expect(props.axisLeft).not.toBeNull()
    expect(props.axisBottom).not.toBeNull()
    expect(props.enableGridY).toBe(true)
    expect(props.enablePoints).toBe(true)

    // Les graduations viennent bien du noyau pur, et le domaine est borné au maximum RÉEL
    // (série de test : 100…600) — jamais arrondi vers le haut à une valeur « ronde ».
    expect(props.gridYValues).toEqual([0, 300, 600])
    expect((props.axisLeft as { tickValues: number[] }).tickValues).toEqual([0, 300, 600])
    expect(props.yScale).toMatchObject({ min: 0, max: 600 })

    // ⚠️ `nice: false` EXPLICITE, et ce n'est pas de la coquetterie de prop. `@nivo/scales`
    // applique `.nice()` par défaut APRÈS le `.domain()` : sans ce flag, `max: 394` — le
    // chiffre KPI réel de cet écran — rend un domaine `[0, 400]`, et le sommet cesse d'être
    // le chiffre du mois. Le piège est que cette assertion-ci ne pouvait PAS le voir : `600`
    // (fixture) comme `13` (matrice d'I/O) sont deux valeurs que `.nice()` laisse intactes.
    // On teste donc le flag, faute de pouvoir observer le domaine derrière un mock.
    expect(props.yScale).toMatchObject({ nice: false })
  })

  it('nomme les six mois sur l’axe X, en libellés courts et uniques', async () => {
    rendre()
    await screen.findByTestId('sparkline')
    const serie = (propsSparkline.at(-1)!.data as { data: { x: string }[] }[])[0]
    const libelles = serie.data.map((p) => p.x)

    // `formatMoisFr` rendrait « février 2026 » ×6 : illisible sur la largeur d'une card.
    expect(libelles).toEqual(['févr. 26', 'mars', 'avr.', 'mai', 'juin', 'juil.'])
    expect(new Set(libelles).size).toBe(libelles.length)
  })

  it('rend un <details> natif replié pour le cambouis (pas d’accordéon maison)', async () => {
    const { container } = rendre()
    await screen.findByText(/Détails techniques/i)
    const details = container.querySelector('details')
    expect(details).not.toBeNull()
    expect(details!.open).toBe(false)
    expect(details!.querySelector('summary')?.textContent).toContain('Détails techniques')
  })

  it('le détail est visible pour TOUT admin (pas de gate opérateur)', async () => {
    rendre()
    expect(await screen.findByText(/Par type d’événement/)).toBeInTheDocument()
  })

  // ── Agrégat B (story analytics-4) ────────────────────────────────────────
  it('affiche les deux tables d’interactions internes quand les listes sont peuplées', async () => {
    rendre()
    expect(await screen.findByText(/Filtres les plus utilisés/)).toBeInTheDocument()
    expect(screen.getByText(/Visualisations les plus activées/)).toBeInTheDocument()
    // La CLÉ est affichée telle quelle (vocabulaire fermé du code) — jamais une valeur de filtre.
    expect(screen.getByText('selectedMois')).toBeInTheDocument()
    expect(screen.getByText('temporal')).toBeInTheDocument()
    expect(screen.getByText('phenologie')).toBeInTheDocument()
  })

  it('ne casse RIEN quand les deux listes sont vides (instance sans event B)', async () => {
    // ⚠️ **Ce test utilisait `PAYLOAD_VIDE` et ne pouvait PAS rougir** (trouvé en revue) :
    // `PAYLOAD_VIDE` porte `vide: true`, et `DetailsTechniques` n'est rendu que sous
    // `!data.vide` ⇒ ni le `<details>`, ni les deux tables B n'existaient dans le DOM. Le
    // scénario réel de l'AC est une instance qui a des VISITES mais aucun event B (le cas de
    // toutes les instances au premier chargement post-déploiement) : `vide: false` +
    // `parFiltre: []` / `parStat: []`.
    brancherFetch({
      ...PAYLOAD_PLEIN,
      technique: { ...PAYLOAD_PLEIN.technique, parFiltre: [], parStat: [] },
    })
    const { container } = rendre()

    // Les titres RESTENT (la question « qu'est-ce qui sert ? » a une réponse : « rien encore »),
    // et le corps tombe sur l'état « Aucune donnée. » de `TableTechnique`.
    expect(await screen.findByText(/Filtres les plus utilisés/)).toBeInTheDocument()
    expect(screen.getByText(/Visualisations les plus activées/)).toBeInTheDocument()
    expect(screen.getAllByText(/Aucune donnée\./).length).toBeGreaterThanOrEqual(2)
    expect(container.textContent).not.toContain('NaN')
    expect(container.textContent).not.toContain('undefined')
  })

  it('n’annonce PAS de troncature sur une instance normale', async () => {
    // Le pendant du plafond : la mention ne doit apparaître QUE sur une cardinalité anormale,
    // sinon elle devient du bruit permanent et cesse d'être lue.
    rendre()
    await screen.findByText(/Filtres les plus utilisés/)
    expect(screen.queryByText(/liste tronquée/i)).not.toBeInTheDocument()
  })

  it('ANNONCE la troncature quand le plafond est atteint (jamais de plafond silencieux)', async () => {
    brancherFetch({
      ...PAYLOAD_PLEIN,
      technique: {
        ...PAYLOAD_PLEIN.technique,
        parFiltre: Array.from({ length: CIBLES_INTERNES_MAX }, (_, i) => ({
          target: `k${i}`,
          evenements: 1,
          visiteurs: 1,
        })),
      },
    })
    rendre()
    expect(await screen.findByText(/liste tronquée aux .* premières cibles/i)).toBeInTheDocument()
  })

  it('explique COMMENT lire les deux tables (tri, désactivation, absence)', async () => {
    // Les trois pièges de lecture, chacun capable de faire retirer la mauvaise fonctionnalité :
    // le tri porte sur « Visites » alors que la 1ʳᵉ colonne chiffrée est « Activations » ; une
    // désactivation compte comme une activation ; une clé jamais activée est ABSENTE (elle
    // n'est pas en fond de liste).
    const { container } = rendre()
    await screen.findByText(/Filtres les plus utilisés/)
    // Lecture sur le `textContent` du `<details>` : la phrase porte des `<strong>`/`<em>`, donc
    // aucun nœud texte unique ne la contient en entier.
    const texte = container.querySelector('details')!.textContent ?? ''
    expect(texte).toMatch(/Interactions dans l['’]interface/)
    expect(texte).toMatch(/pilotage produit/i)
    expect(texte).toMatch(/visiteurs distincts/i)
    expect(texte).toMatch(/refermer/i)
    expect(texte).toMatch(/absente/i)
  })

  it('les interactions internes ne remontent JAMAIS dans la vitrine (4 cartes intactes)', async () => {
    // ⛔ Un `filter_apply` n'est pas une visite. Aucune 5ᵉ carte, aucun enrichissement de la
    // phrase copiable : la règle du cadrage (« si ça ne peut pas entrer dans la phrase
    // copiable, ça ne mérite pas une carte ») est ce que ce test protège.
    const { container } = rendre()
    await screen.findByText(/Pages explorées/i)

    const details = container.querySelector('details')!
    const horsDetails = container.textContent!.split(details.textContent!).join('')

    // ⚠️ Assertions POSITIVES d'abord : sans elles, ce test passait à vide dès que la structure
    // du DOM changeait (`parentElement` du `<details>` cessant d'être le frère des cartes, ou
    // `replace()` ne retirant que la première occurrence ⇒ `horsDetails` vide ⇒ trois
    // `not.toContain` triviaux). On prouve d'abord qu'on regarde bien la vitrine.
    expect(horsDetails).toContain('Pages explorées')
    expect(horsDetails).toContain('Visites')
    expect(container.querySelectorAll('.grid > div')).toHaveLength(4) // toujours 4 cartes

    expect(horsDetails).not.toContain('selectedMois')
    expect(horsDetails).not.toContain('phenologie')
    expect(horsDetails).not.toMatch(/Filtres les plus utilisés|Visualisations les plus activées/)
  })
})

describe('AnalyticsPageClient — sélecteur de mois', () => {
  it('propose les 6 derniers mois, du plus récent au plus ancien', async () => {
    rendre()
    await screen.findByText(/Pages explorées/i)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options[0]).toBe('juillet 2026')
    expect(options).toHaveLength(6)
    expect(options[5]).toBe('février 2026')
  })

  it('changer de mois relance le chargement avec le bon paramètre', async () => {
    rendre()
    await screen.findByText(/Pages explorées/i)

    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '2026-05' } })

    await waitFor(() => {
      const appels = vi
        .mocked(global.fetch)
        .mock.calls.map((c) => String(c[0]))
        .filter((u) => u.includes('/api/admin/analytics'))
      expect(appels.some((u) => u.includes('mois=2026-05'))).toBe(true)
    })
  })
})

describe('AnalyticsPageClient — presse-papiers', () => {
  it('n’annonce « Copié » qu’APRÈS confirmation', async () => {
    const ecrire = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: ecrire },
      configurable: true,
    })
    rendre()
    await screen.findByText(/Pages explorées/i)

    fireEvent.click(screen.getByRole('button', { name: /^Copier$/ }))

    expect(ecrire).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Copié')).toBeInTheDocument()
  })

  it('presse-papiers indisponible ⇒ message d’échec, JAMAIS « Copié »', async () => {
    // `navigator.clipboard` est `undefined` hors contexte sécurisé : l'accès lève.
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    rendre()
    await screen.findByText(/Pages explorées/i)

    fireEvent.click(screen.getByRole('button', { name: /^Copier$/ }))

    expect(await screen.findByText(/Copie impossible/)).toBeInTheDocument()
    expect(screen.queryByText('Copié')).not.toBeInTheDocument()
  })

  it('l’état de copie est ANNONCÉ (aria-live), pas seulement coloré', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    })
    const { container } = rendre()
    await screen.findByText(/Pages explorées/i)

    fireEvent.click(screen.getByRole('button', { name: /^Copier$/ }))

    const live = container.querySelector('[aria-live="polite"]')
    expect(live).not.toBeNull()
    await waitFor(() => expect(container.textContent).toContain('Copié'))
  })
})

describe('AnalyticsPageClient — erreur de chargement', () => {
  it('affiche un message sobre, jamais une page cassée ni des zéros', async () => {
    brancherFetch('erreur')
    const { container } = rendre()
    expect(await screen.findByText(/n’ont pas pu être chargés|n'ont pas pu être chargés/)).toBeInTheDocument()
    expect(container.textContent).not.toContain('NaN')
    expect(screen.queryByText('Pages explorées')).not.toBeInTheDocument()
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// Correctifs de revue de code (2026-07-25).
// ═══════════════════════════════════════════════════════════════════════════════

describe('AnalyticsPageClient — correctifs de revue', () => {
  it('moyenne < 1 ⇒ « moins d’une par jour », jamais « ≈ 0 par jour »', async () => {
    // `Math.round` rend 0 dès 0,49 : « 10 Visites » suivi de « ≈ 0 par jour » est un zéro dans
    // une vitrine qui promet de n'en jamais montrer — et c'est le cas de TOUT tenant qui démarre.
    brancherFetch({ ...PAYLOAD_PLEIN, visites: 10, visitesParJourMoyen: 0 })
    rendre()
    expect(await screen.findByText(/moins d['’]une par jour/i)).toBeInTheDocument()
    expect(screen.queryByText(/≈ 0 par jour/)).not.toBeInTheDocument()
  })

  it('delta nul ⇒ « stable », jamais « +0 % » (la phrase dit déjà « stable »)', async () => {
    brancherFetch({ ...PAYLOAD_PLEIN, enCours: false, deltaPct: 0 })
    rendre()
    expect(await screen.findByText(/stable vs/i)).toBeInTheDocument()
    expect(screen.queryByText(/\+0 %/)).not.toBeInTheDocument()
  })

  it('la micro-ligne embed est sous « Pages explorées » (même unité), pas sous « Visites »', async () => {
    // `vuesEmbed` est un nb_events, « Visites » un nb_visitors : le mot « dont » y affirmerait
    // une inclusion entre deux grandeurs différentes — et l'embed peut DÉPASSER les visites.
    brancherFetch({ ...PAYLOAD_PLEIN, visites: 1, vuesEmbed: 5 })
    rendre()
    const ligne = await screen.findByText(/vues intégrées sur des sites partenaires/i)
    const carte = ligne.closest('div')!
    expect(within(carte).getByText('Pages explorées')).toBeInTheDocument()
    expect(within(carte).queryByText('Visites')).not.toBeInTheDocument()
  })

  it('erreur serveur (200 mais lecture ratée) ⇒ message d’erreur, PAS « vos premières statistiques »', async () => {
    // Sans ce drapeau, un timeout de pool sur un tenant qui a un an d'historique afficherait
    // « Vos premières statistiques apparaîtront ici » : un mensonge produit par une panne.
    brancherFetch({ ...PAYLOAD_VIDE, erreur: true })
    rendre()
    expect(await screen.findByText(/n['’]ont pas pu être chargés/i)).toBeInTheDocument()
    expect(screen.queryByText(/premières statistiques/i)).not.toBeInTheDocument()
  })
})
