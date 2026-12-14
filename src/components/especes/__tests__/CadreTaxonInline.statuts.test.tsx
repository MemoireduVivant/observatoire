// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — **les statuts dans le cadre 2** (story `backlog-cadre-statuts-b`).
 *
 * Le cadre monte, entre les KPI et la liste d'espèces, les DEUX blocs de statuts déjà livrés
 * pour la fiche : `BlocStatutsEspece` (S3) sur un nœud espèce, `BlocRepartitionLr` (S4) sur un
 * nœud taxon supra. Sans leur titre visible, et — côté taxon seulement — avec la pastille
 * « Non filtré ».
 *
 * ⚠️ **Ce que ce fichier tient et que rien d'autre ne peut tenir.**
 *  1. **L'ASYMÉTRIE de la pastille** (AC3/AC4). Elle est inconditionnelle côté taxon (le bloc
 *     affiche des `%` et son dénominateur, dans un écran qui filtre) et ABSENTE côté espèce
 *     (des faits, sans population de référence). Les deux moitiés sont des tests d'ABSENCE
 *     croisée : chacune rougit si on « harmonise » les branches.
 *  2. **L'absence de titre visible EST l'AC exécutable** du « on ne met pas les gros titres »
 *     (AC1/AC2). Sans elle, une régression qui remonterait l'orchestrateur de fiche passerait
 *     verte — le bloc serait rendu, simplement avec son `<h2>`.
 *  3. **Le nom accessible SURVIT au retrait du titre** (AC5). C'est la seule perte de cette
 *     story qui soit totalement invisible à l'œil : un `role="group"` / `<section>` sans nom
 *     accessible disparaît de la liste des régions au lecteur d'écran, et rien à l'écran ne
 *     change. Les deux assertions vont donc PAR PAIRE — nom présent ∧ heading absent —, jamais
 *     l'une sans l'autre : prises séparément, chacune est satisfaite par la faute de l'autre.
 *
 * ⛔ **Aucun E2E ne double ceci** : le serveur Playwright tourne sans DB, le cadre y rend vide.
 * Même précédent que le shim `share_menu` et `default_world` — **la preuve est unitaire**, et
 * un E2E vert ne dit rien ici.
 */
import React from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import CadreTaxonInline from '../CadreTaxonInline'
import { NON_FILTRE_ARIA } from '@/lib/fiches/ficheDegradeMessages'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ActiveNode } from '@/store/slices/types'

/**
 * Les noms accessibles attendus sont LUS DANS LE REGISTRE, jamais recopiés (AC5 : « dérivé du
 * registre et non littéral »). Un test qui écrirait `'Détail des statuts'` en dur resterait
 * vert si le composant, lui, cessait de dériver — c'est-à-dire sur la faute exacte que l'AC
 * interdit.
 */
const NOM_ESPECE = ficheVisuLabel('fiche.statutsDetail')
const NOM_TAXON = ficheVisuLabel('fiche.repartitionLr')

// ───────────────────────── Fixtures ─────────────────────────

const rowAves: EspeceCatalogue = {
  cd_ref: 999,
  nom_valide: 'Parus major',
  nom_vern: 'Mésange charbonnière',
  group1_inpn: 'Oiseaux',
  group2_inpn: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cd_ref_regne: 100,
  cd_ref_phylum: 200,
  cd_ref_classe: 300,
  cd_ref_ordre: 400,
  cd_ref_famille: 500,
  nb_obs: 1234,
  nb_communes: 50,
  lr_categorie: 'LC',
}
const catalogue: EspeceCatalogue[] = [rowAves]

const classeNode: ActiveNode = { rang: 'classe', cdRef: 300, nom: 'Aves', nbObs: 5000, nbEspeces: 400 }
const autreClasse: ActiveNode = { rang: 'classe', cdRef: 301, nom: 'Insecta', nbObs: 900, nbEspeces: 80 }
const especeNode: ActiveNode = { rang: 'espece', cdRef: 999, nom: 'Mésange charbonnière', espece: rowAves }

/** Deux espèces évaluées + une non évaluée ⇒ des pourcentages RÉELS dans `BlocRepartitionLr`. */
const STATUTS_CUBE = [
  { cd_ref: '999', cd_ref_sp: '999', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2024, nb_obs: 3 }] },
  { cd_ref: '1000', cd_ref_sp: '1000', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2024, nb_obs: 7 }] },
  { cd_ref: '1001', cd_ref_sp: '1001', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false, annees: [{ an_obs: 2023, nb_obs: 1 }] },
]

/**
 * ⚠️ `cd_type_statut` en `LR…` : c'est ce que reconnaît `isLR`, donc ce qui rend
 * `construireBlocStatuts` NON vide. Un code quelconque rendrait le bloc `null` et les tests
 * de présence passeraient pour la mauvaise raison.
 */
const IDENTITE_STATUTS = [
  { cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: 'INSEEC', lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge' },
  { cd_type_statut: 'PN', code_statut: 'true', label_statut: 'Protection nationale', cd_sig: 'INSEEC', lb_type_statut: 'Protection nationale', regroupement_type: 'Protection' },
]

const KPI_TAXON = { nb_obs: 5000, nb_especes: 604, an_min: 1998, an_max: 2025, nb_zones: 87 }
const KPI_ESPECE = { nb_obs: 1234, nb_communes: 50, an_min: 2001, an_max: 2024 }

const ESPECES_PAYLOAD = {
  especes: [
    { cd_ref: '999', nom_vern: 'Mésange charbonnière', nom_valide: 'Parus major', group2_inpn: 'Oiseaux', nb_obs: 42, lrCode: 'LC', protege: false, znieff: false },
  ],
  statutsAgreges: { nbTotal: 604, nbLR: 12, parCategorie: { LC: 500 }, nbProtegees: 300, nbZnieff: 40 },
}

interface Options {
  /** Cube servi vide — l'instance mdv sans `taxonomie.v_bdc_status` (AC11, INV-005). */
  cubeVide?: boolean
  /** Espèce sans aucune ligne de statut — le cas MAJORITAIRE : 72,5 % du catalogue d'une base réelle. */
  sansStatut?: boolean
  /** Panne HTTP de la seule route de statuts (taxon comme espèce). */
  statutsHttp?: number
}

/**
 * ⚠️ **L'ORDRE DES TESTS D'URL EST LA MOITIÉ DU STUB**, et deux pièges se sont déjà refermés
 * sur le fichier voisin :
 *   - `/api/especes/{cd}/identite/` **contient** `/especes` ⇒ testé AVANT lui, sinon le hook
 *     espèce reçoit une liste d'espèces de taxon en guise d'identité ;
 *   - `/api/especes/{cd}/stats/` contient `/especes` ET `/stats` ⇒ `/stats` avant `/especes`.
 * Un stub qui ment produit un test vert sans valeur, ou rouge en désignant la mauvaise cause.
 */
function stubFetch(o: Options = {}) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    void init
    const url = typeof input === 'string' ? input : String(input)
    if (url.includes('/identite')) {
      if (o.statutsHttp) return new Response('boom', { status: o.statutsHttp })
      return new Response(JSON.stringify({ identite: {}, statuts: o.sansStatut ? [] : IDENTITE_STATUTS }), { status: 200 })
    }
    if (url.includes('/statuts')) {
      if (o.statutsHttp) return new Response('boom', { status: o.statutsHttp })
      return new Response(JSON.stringify({ especes: o.cubeVide ? [] : STATUTS_CUBE }), { status: 200 })
    }
    if (url.includes('/description')) {
      return new Response(JSON.stringify({ description: 'Les oiseaux sont des vertébrés à plumes.', source_url: null, date_geo_label: 'Jurassique', date_geo_ma: 150 }), { status: 200 })
    }
    if (url.includes('/enfants-media')) return new Response(JSON.stringify({ especes: [], nbEspecesTotal: 0 }), { status: 200 })
    if (url.includes('/media')) return new Response(JSON.stringify({ photos: [] }), { status: 200 })
    if (url.includes('/stats')) {
      const kpi = url.startsWith('/api/especes/') ? KPI_ESPECE : KPI_TAXON
      return new Response(JSON.stringify({ kpi, pheno: [], annuel: [], decouvertes: [], anMois: [], donneesVolumineuses: false }), { status: 200 })
    }
    if (url.includes('/especes')) return new Response(JSON.stringify(ESPECES_PAYLOAD), { status: 200 })
    return new Response('not found', { status: 404 })
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

/** La pastille « Non filtré », reconnue par son `aria-label` CANONIQUE (jamais par le texte). */
const pastillesDe = (el: HTMLElement): Element[] =>
  Array.from(el.querySelectorAll('[aria-label]')).filter((n) => n.getAttribute('aria-label') === NON_FILTRE_ARIA)

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

// ───────────────────── AC1/AC2 — présence, emplacement, pas de titre ─────────────────────

describe('cadre 2 · statuts — nœud TAXON SUPRA (AC2)', () => {
  it('rend `BlocRepartitionLr`, sans son `<h2>`, AVEC la pastille « Non filtré »', async () => {
    stubFetch()
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)

    // Présence : par le NOM ACCESSIBLE, qui n'existe que si l'`aria-label` du variant est posé.
    const bloc = await screen.findByRole('region', { name: NOM_TAXON })

    // ⛔ …et AUCUN titre visible. **Cette assertion et la précédente vont par paire** : le nom
    // seul serait satisfait par un `<h2>` conservé (`aria-labelledby`), l'absence de titre seule
    // par un bloc sans nom du tout. C'est l'AC exécutable du « sans les gros titres ».
    expect(screen.queryByRole('heading', { name: NOM_TAXON })).toBeNull()

    // AC2/AC3 — la pastille est là, et c'est la VRAIE (libellé canonique de `ficheDegradeMessages`).
    expect(pastillesDe(bloc)).toHaveLength(1)
    expect(screen.getByTestId('cadre-statuts-non-filtre')).toBeInTheDocument()

    // Le bloc dit bien ce que S4 lui fait dire : le DÉNOMINATEUR est dans l'objet (deux espèces
    // évaluées sur trois présentes), et il rend des pourcentages — c'est ce qui rend la pastille
    // obligatoire ici et interdite côté espèce.
    // ⚠️ Sur `textContent` et non un `getByText` : la phrase est fragmentée par ses `<strong>`,
    // et un matcher large y trouve aussi la ligne « Non évaluées » du bas de tableau.
    expect(bloc.textContent).toContain('espèces évaluées sur')
    expect(bloc.textContent).toContain('%')
  })

  it('AC-N3 — aucune `data-section-key` n’est injectée dans le cadre', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await screen.findByRole('region', { name: NOM_TAXON })

    // ⚠️ `BlocRepartitionLr` PORTE `data-section-key="repartition-lr"` sur la fiche : c'est la
    // clé conditionnée par le variant. Sans ce conditionnement, l'assertion
    // `Set(sections) === {'especes'}` d'AC-12c rougirait — c'est-à-dire précisément la
    // négociation avec un test rouge que la story A existe pour éviter.
    expect(container.querySelector('[data-section-key="repartition-lr"]')).toBeNull()
    const cles = Array.from(container.querySelectorAll('[data-section-key]')).map((el) => el.getAttribute('data-section-key'))
    expect(new Set(cles)).toEqual(new Set(['especes']))
  })

  it('AC11 — cube vide (instance mdv sans `v_bdc_status`) ⇒ aucun bloc, AUCUNE erreur visible', async () => {
    stubFetch({ cubeVide: true })
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText("Zones d'observation")).toBeInTheDocument())

    // La route répond 200 + `STATUTS_CUBE_VIDE` (fallback gracieux `PG_UNDEFINED`, INV-005) :
    // le bloc se retire de lui-même, le cadre rend ses autres blocs comme avant.
    expect(screen.queryByRole('region', { name: NOM_TAXON })).toBeNull()
    expect(screen.queryByText(/Statuts momentanément indisponibles/)).toBeNull()
    expect(screen.getByLabelText('À propos du taxon')).toBeInTheDocument()
    // …et aucune carte fantôme : pas de squelette resté en place sous un bloc absent.
    expect(screen.queryAllByRole('status', { busy: true })).toHaveLength(0)
  })
})

describe('cadre 2 · statuts — nœud ESPÈCE (AC1/AC4)', () => {
  it('rend `BlocStatutsEspece`, sans son `<h3>`, et SANS aucune pastille', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)

    const bloc = await screen.findByRole('group', { name: NOM_ESPECE })
    expect(screen.queryByRole('heading', { name: NOM_ESPECE })).toBeNull()
    expect(within(bloc).getByText('Vulnérable')).toBeInTheDocument()

    // ⛔ **AC4 — asymétrie VOULUE.** Les lignes de ce bloc sont des FAITS sur un taxon (un statut
    // LRN 2016 est un statut LRN 2016), sans dénominateur ni population de référence : les
    // filtres ne les changeraient pas. Une pastille « Non filtré » y avertirait contre un
    // risque inexistant. Ne pas « harmoniser » avec la branche taxon.
    expect(pastillesDe(bloc)).toHaveLength(0)
    expect(screen.queryByTestId('cadre-statuts-non-filtre')).toBeNull()
    expect(pastillesDe(container)).toHaveLength(0)
  })

  /**
   * ⛔ **AC7 par l'EFFET, et pas seulement par le câblage** (correctif de revue adverse).
   * `cadreStatutsCablage.test.ts` prouve qu'un TEXTE est écrit — `statutsConfig={statutsConfig}`
   * de bout en bout. Il ne prouve pas que le bloc en FAIT quelque chose : un paramètre renommé,
   * oublié dans le `useMemo`, ou écrasé par un `?? undefined` laisserait toutes les gardes
   * statiques vertes pendant que le tenant qui masque une famille depuis `/admin` continuerait
   * de la voir dans le cadre — le scénario exact, mot pour mot, que ces gardes déclarent fermer.
   * Une garde statique prouve qu'un texte est écrit ; elle ne prouve jamais qu'il agit.
   */
  it('AC7 — une famille masquée par l’admin disparaît DU CADRE, pas seulement de la fiche', async () => {
    stubFetch()
    render(
      <CadreTaxonInline
        node={especeNode}
        catalogue={catalogue}
        statutsConfig={{
          carte: { pilule: true, listePreferee: null },
          fiche: { listesMasquees: [], famillesMasquees: ['Liste rouge'] },
        }}
      />
    )

    const bloc = await screen.findByRole('group', { name: NOM_ESPECE })
    // La famille masquée s'en va…
    expect(within(bloc).queryByText('Vulnérable')).toBeNull()
    // …et **elle seule** : le reste du bloc est intact (sinon le test passerait aussi sur un
    // composant qui ignore la donnée et rend vide, c'est-à-dire sur une autre faute).
    // (`getAllByText` : la ligne porte le libellé deux fois — le nom court et la colonne
    // détaillée —, un `getByText` y échouerait sur « found multiple elements ».)
    expect(within(bloc).getAllByText('Protection nationale').length).toBeGreaterThan(0)
  })

  it('espèce SANS aucun statut ⇒ aucun bloc, et AUCUN squelette résiduel', async () => {
    // Le cas MAJORITAIRE par la porte de l'arbre (tri alphabétique par défaut) : 72,5 % des
    // 9 549 espèces du catalogue d'une base réelle ne portent aucune ligne. Une carte fantôme s'y verrait
    // trois fois sur quatre — même famille que la card « Couches » vide.
    stubFetch({ sansStatut: true })
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText('Communes')).toBeInTheDocument())

    expect(screen.queryByRole('group', { name: NOM_ESPECE })).toBeNull()
    expect(screen.queryAllByRole('status', { busy: true })).toHaveLength(0)
    expect(screen.queryByText(/Statuts momentanément indisponibles/)).toBeNull()
  })
})

// ───────────────────────── AC1/AC2 — l'emplacement exact ─────────────────────────

describe('cadre 2 · statuts — l’emplacement (« sous les KPI »)', () => {
  it('taxon : le bloc suit les KPI et précède la liste d’espèces', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    const bloc = await screen.findByRole('region', { name: NOM_TAXON })
    await waitFor(() => expect(screen.getByText("Zones d'observation")).toBeInTheDocument())

    // ⚠️ `compareDocumentPosition` et non des index d'enfants : l'ordre visuel du cadre EST
    // celui du DOM, et la mesure survit à un ré-emballage de niveau (`<div>` intercalaire).
    const ordre = [
      screen.getByText("Zones d'observation"),                   // 4 — KPI
      bloc,                                                      // 5 — statuts
      container.querySelector('[data-section-key="especes"]')!,  // 6 — liste
    ]
    for (let i = 0; i < ordre.length - 1; i++) {
      expect(
        ordre[i].compareDocumentPosition(ordre[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
        `l’élément ${i + 1} doit précéder l’élément ${i + 2} dans le DOM`
      ).toBeTruthy()
    }
  })

  it('espèce : le bloc suit les KPI (pas de liste d’espèces à une feuille, AC-B2)', async () => {
    stubFetch()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)
    const bloc = await screen.findByRole('group', { name: NOM_ESPECE })
    await waitFor(() => expect(screen.getByText('Communes')).toBeInTheDocument())

    const kpi = screen.getByText('Communes')
    expect(kpi.compareDocumentPosition(bloc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// ───────────────────── AC9/AC10 — abort et bornage de l'erreur ─────────────────────

describe('cadre 2 · statuts — abort et erreur bornée', () => {
  it('AC10 — panne de la route de statuts : message BORNÉ, les KPI restent affichés', async () => {
    stubFetch({ statutsHttp: 500 })
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)

    await waitFor(() => expect(screen.getByText(/Statuts momentanément indisponibles/)).toBeInTheDocument())
    // ⚠️ C'est tout l'objet du drapeau d'erreur PAR ROUTE (AC-12h) : un drapeau unique aurait
    // fait afficher « Chiffres momentanément indisponibles » AU-DESSUS de chiffres intacts.
    expect(screen.getByText("Zones d'observation")).toBeInTheDocument()
    expect(screen.queryByText(/Chiffres momentanément indisponibles/)).toBeNull()
    expect(screen.getByText(/Espèces de ce taxon/)).toBeInTheDocument()
  })

  it('AC9 — changer de nœud EN VOL annule les requêtes du nœud précédent', async () => {
    const mock = stubFetch()
    const { rerender } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await screen.findByRole('region', { name: NOM_TAXON })

    const avant = mock.mock.calls.length
    rerender(<CadreTaxonInline node={autreClasse} catalogue={catalogue} />)

    // Le MÊME `AbortController` que ses voisins : le cleanup d'effet du hook abort les trois
    // routes ensemble. Sans ça, un cube arrivé en retard peindrait les statuts d'`Aves` sous le
    // titre `Insecta` — un état qui décrit un autre taxon que son titre est un mensonge, pas un
    // délai (même doctrine que le reset synchrone d'identité).
    // ⛔ **Filtré sur les TROIS routes de `useTaxonPanelData`, jamais sur tous les appels du
    // cadre** (correctif de revue adverse). Le préfixe contient aussi `/description`, `/media`
    // et `/enfants-media`, servis par d'AUTRES hooks avec leurs propres contrôleurs et leurs
    // propres politiques de cache : rien ne les oblige à annuler au changement de nœud. Le jour
    // où l'un d'eux gagne une déduplication qui ne réémet pas d'abort, ce test rougirait en
    // désignant la story des statuts, qui n'y est pour rien.
    const ROUTES_DU_HOOK = ['/stats/', '/especes/', '/statuts/']
    const signauxPrecedents = mock.mock.calls
      .slice(0, avant)
      .filter((c) => ROUTES_DU_HOOK.some((r) => String(c[0]).endsWith(r)))
      .map((c) => (c[1] as RequestInit | undefined)?.signal)
      .filter((s): s is AbortSignal => s != null)
    expect(signauxPrecedents).toHaveLength(ROUTES_DU_HOOK.length)
    for (const s of signauxPrecedents) expect(s.aborted).toBe(true)

    // Et la nouvelle identité repart avec des signaux VIVANTS (anti-tautologie : sans ça,
    // l'assertion ci-dessus serait verte sur un hook qui n'émettrait plus rien du tout).
    const url = `/api/taxons/classe/301/statuts/`
    await waitFor(() => expect(mock.mock.calls.map((c) => String(c[0]))).toContain(url))
  })
})
