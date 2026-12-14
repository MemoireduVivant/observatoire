// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `CadreTaxonInline`, le « cadre 2 » de l'arbre du vivant en mode Tableau
 * (story 26-12 : AC-12c liste FERMÉE, AC-12g chip sur les DEUX blocs chiffrés,
 * AC-12h les cinq états).
 *
 * ⚠️ Le test qui compte le plus n'est pas celui qui vérifie que les six blocs sont là :
 * c'est celui qui vérifie que **rien d'autre** n'y est. La condition d'arrêt de cette
 * story est une liste fermée, et une liste fermée sans assertion d'ABSENCE n'est qu'une
 * intention — le mode d'échec documenté de l'Epic 18 (scope creep « au fil de l'eau »)
 * s'installe précisément par ajouts individuellement raisonnables.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * RÉVOCATION du 2026-08-06 — story `backlog-cadre-statuts-a-interdiction-levee`.
 *
 * Question à laquelle ce bloc répond sans qu'on ait à ouvrir git : **« pourquoi le cadre
 * accepte-t-il un pourcentage aujourd'hui, alors que 26-12 l'interdisait ? »**
 *
 * ❌ CE QUI TOMBE — deux interdictions, pour deux raisons DIFFÉRENTES :
 *   1. `queryByText(/Sous statut/i)` : elle visait `TaxonStatutsAgregesBar`, **supprimé le
 *      2026-08-06** par `backlog-statuts-s4`. Elle était verte pour la mauvaise raison — elle
 *      ne pouvait plus rougir. Un faux témoin est pire qu'une garde absente : il fait croire
 *      le cadre protégé contre quelque chose dont il ne l'est plus.
 *   2. L'interdiction du caractère `'%'` **nu**, aux deux endroits où elle vivait (AC-12c et
 *      AC-A5). Elle n'est pas révoquée : elle est **reformulée dans le sens qu'elle visait**.
 *
 * ✅ CE QUI EST CONSERVÉ — et c'est l'essentiel :
 *   - **Le motif de D9 intact.** Il n'a pas vieilli d'un jour : le cadre est délibérément
 *     aveugle aux filtres (garde statique de `useTaxonPanelData`, AC-12e/AC-12f) alors que
 *     l'écran qui l'héberge, lui, filtre. Un ratio à dénominateur fixe y est indistinguable
 *     d'un ratio filtré. D9 protège contre **un ratio qu'on croit filtré alors qu'il ne
 *     l'est pas** — jamais contre le caractère `'%'` en tant que tel.
 *   - **Une règle CONDITIONNELLE** à la place (`attendreRatioDenonce`) : un ratio n'est admis
 *     que s'il se dénonce. ⚠️ Elle est plus forte que l'ancienne **sur le cas qu'elle vise**,
 *     PAS en général : son déclencheur reste le caractère `'%'` dans `textContent`, donc un
 *     dénombrement (« 12 sur 341 », qui ment autant que « 3,5 % ») ou un ratio porté par un
 *     attribut (`style="width:32%"`, `aria-label`) lui échappe toujours. Une première rédaction
 *     de ce bloc écrivait « strictement plus forte » : c'était faux, et c'est exactement la
 *     forme d'erreur qu'INV-007 documente — une assertion de parité écrite en prose, donc non
 *     exécutable, qui rassure sans rien tenir. Les limites vivent au-dessus du helper.
 *   - **`Set(sections) === {'especes'}`**, sans exemption. Elle interdit toujours qu'on
 *     déverse une section de fiche entière dans le cadre. Ne pas y toucher « par symétrie ».
 *   - **`canvas` / `.maplibregl-map` / `Données limitées`**, inchangés.
 *   - **AC-A1 (l'ordre de découverte)**, intact : il compare des positions deux à deux, un
 *     bloc inséré ne casse aucune paire existante.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import CadreTaxonInline, { cadreRendContenu, cadreRendListeEspeces } from '../CadreTaxonInline'
import LectureSeulePill from '@/components/fiche-taxon/sections/LectureSeulePill'
import { NON_FILTRE_ARIA, NON_FILTRE_LABEL } from '@/lib/fiches/ficheDegradeMessages'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ActiveNode } from '@/store/slices/types'

/** Source du composant — support de la garde STATIQUE « lecture seule du store » (D5). */
const SOURCE_CADRE = fs.readFileSync(
  path.join(process.cwd(), 'src/components/especes/CadreTaxonInline.tsx'),
  'utf8'
)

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
/** Tenant dont le catalogue ne porte pas les colonnes `cd_ref_*` ⇒ pas d'identité de route. */
const classeSansCdRef: ActiveNode = { rang: 'classe', cdRef: null, nom: 'Aves', nbObs: 5000, nbEspeces: 400 }
const especeNode: ActiveNode = { rang: 'espece', cdRef: 999, nom: 'Mésange charbonnière', espece: rowAves }

const KPI = { nb_obs: 5000, nb_especes: 604, an_min: 1998, an_max: 2025, nb_zones: 87 }

const ESPECES_PAYLOAD = {
  especes: [
    { cd_ref: '999', nom_vern: 'Mésange charbonnière', nom_valide: 'Parus major', group2_inpn: 'Oiseaux', nb_obs: 42, lrCode: 'LC', protege: false, znieff: false },
  ],
  statutsAgreges: { nbTotal: 604, nbLR: 12, parCategorie: { LC: 500 }, nbProtegees: 300, nbZnieff: 40 },
}

const PHOTO = {
  url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
  license: 'cc-by',
  attribution: 'obs',
  author: 'Jean',
  source_url: 'https://www.inaturalist.org/photos/1',
  rang: 0,
}

/**
 * Une espèce fille illustrée — contrat de la route `/enfants-media` (snake_case).
 *
 * ⚠️ Nom VOLONTAIREMENT distinct de celui d'`ESPECES_PAYLOAD` (Mésange charbonnière) : la
 * légende du carrousel d'espèces filles et la liste « Espèces de ce taxon » rendent toutes
 * deux un nom d'espèce. Avec le même nom des deux côtés, tout `getByText` de ce fichier
 * deviendrait ambigu et rougirait sur une collision de fixture, pas sur un défaut.
 */
const ENFANT = {
  cd_ref: 54468,
  nom: 'Vulcain',
  nom_valide: 'Vanessa atalanta',
  nb_obs: 11195,
  photo: PHOTO,
}

/**
 * Cube statuts servi par `/api/taxons/{rang}/{cd_ref}/statuts/` (story `backlog-cadre-statuts-b`).
 * Deux espèces évaluées + une non évaluée : de quoi faire rendre à `BlocRepartitionLr` un
 * pourcentage RÉEL — c'est-à-dire de quoi faire prendre à `attendreRatioDenonce` sa branche
 * « ratio », restée inatteignable depuis le cadre jusqu'à cette story.
 */
const STATUTS_CUBE = [
  { cd_ref: '999', cd_ref_sp: '999', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2024, nb_obs: 3 }] },
  { cd_ref: '1000', cd_ref_sp: '1000', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2024, nb_obs: 7 }] },
  { cd_ref: '1001', cd_ref_sp: '1001', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false, annees: [{ an_obs: 2023, nb_obs: 1 }] },
]

/**
 * Lignes `v_bdc_status` servies par `/api/especes/{cd_ref}/identite/` (idem).
 * ⚠️ `cd_type_statut` commençant par `LR` : c'est ce que `isLR` reconnaît, donc ce qui rend
 * `construireBlocStatuts` non vide. Un code quelconque rendrait le bloc `null` et le test
 * passerait pour la mauvaise raison.
 */
const IDENTITE_STATUTS = [
  {
    cd_type_statut: 'LRN',
    code_statut: 'VU',
    label_statut: 'Vulnérable',
    cd_sig: 'INSEEC',
    lb_type_statut: 'Liste rouge nationale',
    regroupement_type: 'Liste rouge',
  },
]

/**
 * Routeur `fetch` — six routes touchées par le cadre 2 : `/stats/` + `/especes/` + `/statuts/`
 * (le hook taxon), `/identite/` (le hook espèce depuis `backlog-cadre-statuts-b`), le carrousel
 * et `/description` (la cascade du panneau, 100 % client).
 * `overrides` permet de simuler une panne d'une seule d'entre elles.
 *
 * ⚠️ La route du carrousel DÉPEND DU GRAIN depuis la parité cadre↔fiche
 * (`spec-parite-carrousels-photos-cadre-fiche`) : `/enfants-media` (galerie d'espèces filles)
 * pour un taxon supra, `/media` (photos de l'espèce) pour une espèce. Les deux payloads sont
 * de FORMES DIFFÉRENTES (`{especes, nbEspecesTotal}` vs `{photos}`) — servir l'un pour l'autre
 * rend un carrousel vide, donc un test qui échoue en désignant la mauvaise cause.
 */
function stubFetch(
  overrides: {
    stats?: number
    especes?: number
    photos?: boolean
    statuts?: number
    identite?: number
    cubeVide?: boolean
    sansStatut?: boolean
  } = {}
) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : String(input)
    // ⚠️ `/identite` est testée AVANT `/especes` : son URL (`/api/especes/999/identite/`)
    // CONTIENT `/especes`. Dans l'ordre inverse, le hook espèce recevrait la liste d'espèces
    // d'un taxon en guise de payload d'identité — un stub qui ment, donc un test vert sans
    // valeur. Même piège que `/enfants-media` avant `/media`, et il s'est déjà refermé ici.
    if (url.includes('/identite')) {
      if (overrides.identite) return new Response('boom', { status: overrides.identite })
      return new Response(
        JSON.stringify({ identite: {}, statuts: overrides.sansStatut ? [] : IDENTITE_STATUTS }),
        { status: 200 },
      )
    }
    // ⚠️ `/statuts` NE contient PAS `/stats` (`s-t-a-t-u-t-s` ≠ `s-t-a-t-s`) — on la teste
    // quand même en premier : le jour où l'un des deux fragments bouge, l'ordre est déjà bon.
    if (url.includes('/statuts')) {
      if (overrides.statuts) return new Response('boom', { status: overrides.statuts })
      return new Response(
        JSON.stringify({ especes: overrides.cubeVide ? [] : STATUTS_CUBE }),
        { status: 200 },
      )
    }
    if (url.includes('/description')) {
      // ⚠️ `date_geo_label` est RENSEIGNÉ exprès : sans lui, `formatGeoDate` ne produit rien et
      // le bloc 4 (« Apparu en… ») n'est simplement PAS RENDU — l'énumération ne prouverait alors
      // que cinq blocs sur six, sans rougir. ⚠️ Il s'agit ici de la garantie de PRÉSENCE (les six
      // blocs de 26-12 sont TOUS rendus), qui ne se périme pas : ne pas relire cette ligne comme
      // « la liste est fermée à six », doctrine révoquée le 2026-08-06 (cf. en-tête du fichier et
      // du `describe` AC-12c — la liste est désormais fermée AU CONTRAT).
      return new Response(JSON.stringify({
        description: 'Les oiseaux sont des vertébrés à plumes.',
        source_url: null,
        date_geo_label: 'Jurassique',
        date_geo_ma: 150,
      }), { status: 200 })
    }
    // ⚠️ `/enfants-media` est testé AVANT `/media` : la seconde est un SOUS-FRAGMENT de la
    // première. Dans l'ordre inverse, la galerie d'un taxon recevrait un payload `{photos}`
    // — carrousel vide, test rouge, cause illisible. Même piège que `/stats` avant `/especes`
    // ci-dessous, et il s'est déjà refermé une fois sur ce fichier.
    if (url.includes('/enfants-media')) {
      return new Response(
        JSON.stringify(
          overrides.photos === false
            ? { especes: [], nbEspecesTotal: 0 }
            : { especes: [ENFANT], nbEspecesTotal: 604 },
        ),
        { status: 200 },
      )
    }
    if (url.includes('/media')) {
      return new Response(JSON.stringify({ photos: overrides.photos === false ? [] : [PHOTO] }), { status: 200 })
    }
    // ⚠️ `/stats` est testé AVANT `/especes` : l'URL du mode espèce (`/api/especes/999/stats/`)
    // contient LES DEUX fragments. Dans l'ordre inverse, elle recevrait la liste d'espèces d'un
    // taxon en guise de payload de KPI — un stub qui ment, donc un test vert sans valeur.
    if (url.includes('/stats')) {
      if (overrides.stats) return new Response('boom', { status: overrides.stats })
      // Grain espèce vs grain taxon : deux payloads DISTINCTS (`nb_communes` ≠ `nb_especes`/
      // `nb_zones`) — c'est ce qui permet d'asserter que le bon jeu de cartes KPI est monté.
      const kpi = url.startsWith('/api/especes/')
        ? { nb_obs: 1234, nb_communes: 50, an_min: 2001, an_max: 2024 }
        : KPI
      return new Response(JSON.stringify({ kpi, pheno: [], annuel: [], decouvertes: [], anMois: [], donneesVolumineuses: false }), { status: 200 })
    }
    if (url.includes('/especes')) {
      if (overrides.especes) return new Response('boom', { status: overrides.especes })
      return new Response(JSON.stringify(ESPECES_PAYLOAD), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const urlsOf = (mock: ReturnType<typeof stubFetch>) =>
  mock.mock.calls.map((c) => (typeof c[0] === 'string' ? c[0] : String(c[0])))

// ─────────────────── D9, forme conditionnelle (révocation 2026-08-06) ───────────────────

/**
 * Le remplaçant des deux `expect(container.textContent).not.toContain('%')`.
 *
 * **Énoncé.** Le cadre peut afficher un ratio **à condition de dire qu'il n'est pas filtré**.
 * Un ratio sans cette mention reste interdit ; et réciproquement, la mention sans ratio est
 * interdite elle aussi (elle serait alors le chip de référentiel que AC-A5 a fait retirer,
 * réintroduit sous un autre libellé).
 *
 * ⚠️ **Écrit UNE SEULE FOIS et appelé aux deux sites** (AC-12c et AC-A5). Deux copies
 * divergeraient au premier ajustement, et l'un des deux sites laisserait alors passer ce que
 * l'autre interdit — c'est déjà la forme exacte de la faute d'INV-007 (une règle en plusieurs
 * exemplaires).
 *
 * ⚠️ **La pastille est reconnue par son `aria-label` CANONIQUE, jamais par la chaîne visible.**
 * `NON_FILTRE_ARIA` est importé de `ficheDegradeMessages` — source de vérité — donc un
 * `<span>Non filtré</span>` écrit à la main ne compte PAS : c'est le détournement de libellé que
 * AC-A5 interdit depuis 18-38, et c'est la moitié qui mord. ⚠️ Ce que cet ancrage prouve, très
 * exactement : que la constante canonique a été recopiée, PAS que le composant est
 * `LectureSeulePill`. Un `<span aria-label={NON_FILTRE_ARIA}/>` écrit à la main satisferait la
 * condition — c'est un geste délibéré, pas un accident, et on s'arrête là : le `data-testid` de
 * `LectureSeulePill` est OPTIONNEL et varie par surface (`non-filtre-*`, `especes-non-filtre`),
 * il ne ferait pas un ancrage plus étroit. Ce qui interdit à cette garde d'être tautologique,
 * c'est le `describe` « la garde elle-même mord » plus bas : il monte le VRAI composant.
 *
 * ⚠️ **DEUX LIMITES CONNUES, écrites ici parce qu'un futur lecteur les croirait couvertes.**
 *   1. **Le déclencheur est le caractère `'%'` dans `textContent`, rien d'autre.** Un ratio porté
 *      par un attribut (largeur de barre `style="width:32%"`, `aria-label`) ou un dénombrement
 *      (« 12 sur 341 ») ne le déclenche pas. La règle est donc plus forte que l'ancienne SUR LE
 *      CAS QU'ELLE VISE (un ratio visible non dénoncé), pas sur tous les mensonges de ratio.
 *   2. **La co-localisation n'est PAS vérifiée** : le prédicat compte les `'%'` et les pastilles
 *      dans TOUT le `container`, sans les apparier. Un ratio dans un bloc et une pastille dans un
 *      autre passent. C'est le trou qui grandit avec B (deux blocs) — à resserrer là-bas, où la
 *      notion de « surface » existera, pas ici où elle n'existe pas.
 */
/** Remonte `el` puis ses ancêtres : l'un porte-t-il l'`aria-label` canonique ? */
function portéeParPastilleCanonique(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.getAttribute('aria-label') === NON_FILTRE_ARIA) return true
  }
  return false
}

const occurrencesDe = (foin: string, aiguille: string) => foin.split(aiguille).length - 1

function attendreRatioDenonce(container: HTMLElement): void {
  const texte = container.textContent ?? ''
  const pastilles = Array.from(container.querySelectorAll('[aria-label]')).filter(
    (el) => el.getAttribute('aria-label') === NON_FILTRE_ARIA
  )

  // ⛔ Garde 18-38 — INCONDITIONNELLE, et c'est tout l'objet du correctif de revue du 2026-08-06.
  // Elle vivait sous le `return` de la branche « ratio », donc elle ne s'exécutait QUE dans le cas
  // sans ratio — c'est-à-dire le seul où il n'y a rien à détourner. Mutation mesurée en revue :
  // `'3,5 %'` + vraie pastille + `<span>Non filtré</span>` à la main sortait VERT (21/21), là où
  // l'assertion inconditionnelle d'avant la story rougissait. La garde était donc AFFAIBLIE par
  // le diff qui prétendait la durcir, et morte sur le rendu exact que B produit.
  // On compte les occurrences du libellé PORTÉES par une pastille canonique et on exige que le
  // reste soit nul — insensible au découpage du DOM (`<div>Non <b>filtré</b></div>` est vu).
  const orphelins =
    occurrencesDe(texte, NON_FILTRE_LABEL) -
    pastilles.reduce((n, p) => n + occurrencesDe(p.textContent ?? '', NON_FILTRE_LABEL), 0)
  expect(
    orphelins,
    'le libellé « Non filtré » apparaît sans être porté par une pastille canonique : le libellé ' +
      'du mode dégradé volume est DÉTOURNÉ (18-38 → backlog-pilule-etat-unique).'
  ).toBe(0)

  if (texte.includes('%')) {
    expect(
      pastilles.length,
      'un ratio (« % ») est rendu SANS la pastille « Non filtré » : dans un écran filtrant, ' +
        'un ratio à dénominateur fixe est indistinguable d’un ratio filtré (D9). Monter ' +
        '`LectureSeulePill` sur la surface qui le porte, ou retirer le ratio. ⚠️ Le test ne ' +
        'vérifie PAS que la pastille est sur CETTE surface (cf. limite 2 du docblock) : une ' +
        'pastille posée ailleurs le rendrait vert à tort.'
    ).toBeGreaterThan(0)
    return
  }

  expect(
    pastilles,
    'la pastille « Non filtré » est rendue alors qu’AUCUN ratio ne la justifie : elle ne peut ' +
      'pas servir de chip de référentiel de remplacement (AC-A5 / D4).'
  ).toHaveLength(0)
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

// ────────────── La garde conditionnelle est elle-même sous garde (révocation 2026-08-06) ──────────────
//
// ⚠️ **Sans ce `describe`, la branche « ratio » de `attendreRatioDenonce` n'était parcourue par
// AUCUN test.** Le cadre ne rend aujourd'hui aucun `'%'` : les deux appels prennent la branche
// « sans ratio », et le mécanisme qui fait tout l'intérêt de la révocation — « un ratio est admis
// s'il se dénonce » — n'était vérifié que par des mutations manuelles, jouées une fois puis
// retirées. Or c'est exactement ce contre quoi la tâche T3 de la story met en garde : « un test
// conditionnel écrit à la main a une chance sur deux d'être toujours vrai ». Une preuve qu'on ne
// rejoue pas n'est pas une garde ; celle-ci se rejoue à chaque `npm run test`.
//
// ⚠️ Le VRAI `LectureSeulePill` est monté ici, et c'est délibéré : si l'`aria-label` du composant
// divergeait de `NON_FILTRE_ARIA`, une garde qui ne connaît que la constante resterait verte en
// n'admettant plus jamais aucune pastille réelle. C'est la seule importation de composant du
// fichier, et elle sert à empêcher la tautologie — pas à rendre un bloc du cadre (§Ce qu'on ne
// fait pas ici).

describe('attendreRatioDenonce — la garde elle-même mord', () => {
  const rendu = (n: React.ReactNode): HTMLElement => render(<div>{n}</div>).container

  it('ratio SANS pastille ⇒ rouge (D9, le motif d’origine)', () => {
    expect(() => attendreRatioDenonce(rendu(<span>3,5 %</span>))).toThrow(/ratio/i)
  })

  it('ratio AVEC la vraie pastille ⇒ vert — c’est le cas que la révocation ouvre', () => {
    expect(() =>
      attendreRatioDenonce(rendu(<><span>3,5 %</span><LectureSeulePill /></>))
    ).not.toThrow()
  })

  it('pastille SANS ratio ⇒ rouge (AC-A5 / D4 : pas de chip de référentiel de remplacement)', () => {
    expect(() => attendreRatioDenonce(rendu(<LectureSeulePill />))).toThrow(/AUCUN ratio/)
  })

  it('libellé écrit à la main, sans ratio ⇒ rouge (18-38, détournement)', () => {
    expect(() => attendreRatioDenonce(rendu(<span>Non filtré</span>))).toThrow(/DÉTOURNÉ/)
  })

  // ⛔ LE cas qui a motivé le correctif de revue : il sortait VERT avant, parce que le `return` de
  // la branche « ratio » sautait la garde de libellé. Ne pas le retirer — c'est le seul quadrant
  // des quatre qui n'était pas couvert par les mutations manuelles de T3, et c'est celui que le
  // rendu de B produira.
  it('ratio + vraie pastille + libellé écrit à la main ⇒ rouge : la garde 18-38 ne se désarme pas', () => {
    expect(() =>
      attendreRatioDenonce(
        rendu(<><span>3,5 %</span><LectureSeulePill /><span>Non filtré</span></>)
      )
    ).toThrow(/DÉTOURNÉ/)
  })

  it('libellé porté par la vraie pastille + ratio ⇒ pas un détournement (anti-faux-positif)', () => {
    const container = rendu(<><span>3,5 %</span><LectureSeulePill /></>)
    expect(container.textContent).toContain(NON_FILTRE_LABEL)
    expect(() => attendreRatioDenonce(container)).not.toThrow()
  })
})

// ───────────────────────── AC-12h — les cinq états ─────────────────────────

describe('CadreTaxonInline — les cinq états, aucun ne ment (AC-12h)', () => {
  it('aucun nœud actif ⇒ invite, et AUCUN fetch', () => {
    const mock = stubFetch()
    render(<CadreTaxonInline node={null} catalogue={catalogue} />)
    expect(screen.getByTestId('cadre-taxon-invite')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('une ESPÈCE sélectionnée en zone 5 ⇒ SA fiche, et AUCUNE route taxon appelée', async () => {
    // ⚠️ Ce test disait l'INVERSE en 26-12 (« la MÊME invite ») : le mode espèce de la story
    // `backlog-cadre-2` est précisément la levée de ce refus. On le garde en place plutôt que
    // d'en écrire un neuf ailleurs — c'est le même état, avec la décision opposée.
    const mock = stubFetch()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)

    expect(screen.queryByTestId('cadre-taxon-invite')).toBeNull()
    expect(screen.getByTestId('cadre-taxon-contenu')).toBeInTheDocument()

    // ⛔ Le grain est REDIRIGÉ, pas élargi : jamais un `cd_ref` d'espèce envoyé aux routes de
    // DONNÉES d'un taxon (qui répondraient 404, ou pire : quelque chose).
    // ⚠️ On ne peut PAS asserter « aucune URL `/api/taxons/` » : la cascade de description de
    // `PanneauDescription` interroge la lignée par rang, espèce comprise — comportement partagé,
    // antérieur à cette story, et hors de son périmètre. On vise donc les deux routes que le
    // cadre pilote lui-même.
    // ⚠️ **On attend un état STABLE, pas « au moins une URL »** (correctif de code-review).
    // `waitFor(length > 0)` était satisfait par la PREMIÈRE requête partie (typiquement
    // `/media` ou `/description`) et la boucle s'exécutait dans la foulée : une requête
    // `/api/taxons/*/stats/` émise 5 ms plus tard — la régression même que ce test prétend
    // interdire — n'était jamais inspectée. Le repère « les KPI espèce sont peints » garantit
    // que toute la cascade du cadre est partie.
    await waitFor(() => expect(screen.getByText('Communes')).toBeInTheDocument())
    for (const u of urlsOf(mock)) {
      expect(u).not.toMatch(/^\/api\/taxons\/.*\/(stats|especes|media)/)
    }
  })

  it('taxon supra sans `cdRef` (tenant sans colonnes cd_ref_*) ⇒ nom + À propos vivants, blocs 2/3/6 masqués', async () => {
    const mock = stubFetch()
    render(<CadreTaxonInline node={classeSansCdRef} catalogue={catalogue} />)

    // Blocs 1/4/5 : le panneau est rendu et la cascade de description fonctionne (elle saute
    // les segments sans `cdRef` — ici la classe — et remonte au phylum/règne du catalogue).
    expect(screen.getByLabelText('À propos du taxon')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Aves')).toBeInTheDocument())

    // Blocs 2/3/6 masqués — jamais un `0`, jamais un cadre vide.
    expect(screen.queryByText("Zones d'observation")).toBeNull()
    expect(screen.queryByRole('group', { name: /^(Photos de|Galerie des espèces)/ })).toBeNull()
    expect(document.querySelector('[data-section-key="especes"]')).toBeNull()

    // …et surtout AUCUN appel aux routes qui exigent une identité (stats/especes/media).
    for (const u of urlsOf(mock)) expect(u).toContain('/description')
  })

  it('`loading` ⇒ des squelettes qui RÉSERVENT la hauteur, jamais l’état vide', () => {
    // `fetch` qui ne résout jamais : on observe l'état intermédiaire, pas le final.
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)

    const busy = screen.getAllByRole('status', { busy: true })
    expect(busy.length).toBeGreaterThanOrEqual(2)
    // Anti-reflow : chaque squelette porte une hauteur, il ne s'effondre pas à 0.
    for (const el of busy) {
      expect(el.className).toMatch(/h-\d|aspect-/)
    }
    // Anti-mensonge : surtout pas le message « aucune espèce » pendant le chargement.
    expect(screen.queryByText(/Aucune espèce identifiée/)).toBeNull()
  })

  it('`error` HTTP ⇒ message BORNÉ aux blocs concernés ; les blocs 1/4/5 restent rendus', async () => {
    stubFetch({ stats: 500, especes: 500 })
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)

    await waitFor(() => expect(screen.getByText(/Chiffres momentanément indisponibles/)).toBeInTheDocument())
    expect(screen.getByText(/Liste d’espèces momentanément indisponible/)).toBeInTheDocument()
    // Les blocs 100 % client survivent à la panne des routes — c'est tout l'intérêt de
    // l'option « C » (3 blocs sur 6 ne dépendent d'aucune des deux requêtes).
    expect(screen.getByLabelText('À propos du taxon')).toBeInTheDocument()
    expect(screen.getByText('Aves')).toBeInTheDocument()
  })
})

// ──────────────────── AC-12c — la liste est fermée AU CONTRAT ────────────────────
//
// ⚠️ Le NOMBRE a disparu du titre le 2026-08-06 (`backlog-cadre-statuts-a-interdiction-levee`),
// et ce n'est pas un assouplissement : « fermée à six » se périme au premier bloc légitime et
// transforme chaque ajout en négociation avec un test rouge, alors que « fermée au contrat »
// dit ce qu'on refuse — pas de section de fiche, pas de carte, pas de graphique, pas de ratio
// non dénoncé. Le test d'énumération ci-dessous continue, lui, de vérifier que les six blocs
// livrés par 26-12 sont TOUS rendus : c'est une garantie de PRÉSENCE, elle ne se périme pas.

describe('CadreTaxonInline — fermé au contrat, et RIEN de plus (AC-12c)', () => {
  it('rend les six ancres attendues sur un taxon supra résolu', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)

    // 1 · 4 · 5 — le panneau (nom, « Apparu en… », À propos) : une seule instance.
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    expect(container.querySelectorAll('section[aria-label="À propos du taxon"]')).toHaveLength(1)
    expect(screen.getByText('Aves')).toBeInTheDocument()
    // 4 — « Apparu en… » : bloc À PART ENTIÈRE de la liste fermée, et le seul que l'énumération
    // ne regardait pas. Il vit dans le même composant que 1 et 5, mais rien ne garantit qu'il
    // soit rendu — il dépend de `date_geo_label`, pas de la description.
    expect(screen.getByText(/Apparu(e)? (au|à|en|il y a)/i)).toBeInTheDocument()
    expect(screen.getByText(/Jurassique/i)).toBeInTheDocument()
    // 2 — le carrousel. Sur un taxon supra c'est la GALERIE D'ESPÈCES FILLES, identique à
    // celle de la fiche (parité cadre↔fiche) : `EnfantsPhotoCarousel`, réemployé tel quel.
    await waitFor(() => expect(screen.getByRole('group', { name: /^Galerie des espèces/ })).toBeInTheDocument())
    // 3 — les KPI : « Zones d'observation » n'existe que dans `TaxonKpiCards`.
    expect(screen.getByText("Zones d'observation")).toBeInTheDocument()
    expect(screen.getByText('Espèces présentes')).toBeInTheDocument()
    // 6 — la table d'espèces.
    expect(container.querySelector('[data-section-key="especes"]')).not.toBeNull()
    expect(screen.getByText(/Espèces de ce taxon \(604\)/)).toBeInTheDocument()
  })

  it('n’expose AUCUNE des ancres interdites (section de fiche, carte, canvas, ratio non dénoncé)', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.queryAllByRole('status', { busy: true })).toHaveLength(0), { timeout: 2000 })

    // `data-section-key` est le discriminant des sections de fiche : la SEULE tolérée ici est
    // `especes`. Toute carte (`carte`), tout duo d'enrichissement (`repartition-monde`,
    // `galerie-photos`), tout `donnees-limitees` ou `capsule-savoir` la ferait rougir.
    const sections = Array.from(container.querySelectorAll('[data-section-key]')).map((el) =>
      el.getAttribute('data-section-key')
    )
    expect(new Set(sections)).toEqual(new Set(['especes']))

    // ❌ D9 — motif d'origine : dans un écran filtrant, un ratio à dénominateur fixe est
    // indistinguable d'un ratio filtré, et calculé naïvement il vaudrait 100 %. L'interdiction
    // du caractère `'%'` était la formulation la plus économique de cette protection TANT QUE le
    // cadre n'avait aucun moyen de se dénoncer. Il en a un (`LectureSeulePill`), d'où la forme
    // conditionnelle. ⚠️ Elle ne couvre PAS tout ce que le motif de D9 vise (« 12 sur 341 » lui
    // échappe encore) : les deux limites connues sont écrites au-dessus du helper, pas ici.
    attendreRatioDenonce(container)

    // Aucun canvas, aucune carte MapLibre.
    expect(container.querySelector('canvas')).toBeNull()
    expect(container.querySelector('.maplibregl-map')).toBeNull()
    // ⛔ Une assertion `queryByText(/Sous statut/i)` vivait ICI, et elle a été RETIRÉE le
    // 2026-08-06 par `backlog-cadre-statuts-a-interdiction-levee` — retirée, pas mise en
    // sommeil : il n'en reste aucune trace exécutable, volontairement. Elle visait la phrase « N espèces sous statut Liste rouge sur M présentes » de
    // `TaxonStatutsAgregesBar` — composant SUPPRIMÉ le 2026-08-06 par `backlog-statuts-s4`
    // (« pas de coexistence, pas de refonte de l'ancien »). Elle ne pouvait donc plus rougir :
    // verte pour la mauvaise raison, elle gardait une porte murée. On ne la « répare » pas en
    // visant le libellé de son successeur (`BlocRepartitionLr` : « N espèces ÉVALUÉES sur M
    // présentes ») — ce qui doit tenir n'est pas un libellé, c'est le contrat ci-dessus.
    expect(screen.queryByText(/Données limitées/i)).toBeNull()
  })
})

// ───────────────────────── AC-A1 — l'ORDRE des sections ─────────────────────────

describe('CadreTaxonInline — l’ordre de découverte (AC-A1)', () => {
  it('rend identité → carrousel → « Apparu en… » + description → KPI → liste', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByRole('group', { name: /^Galerie des espèces/ })).toBeInTheDocument())
    await waitFor(() => expect(screen.getByText("Zones d'observation")).toBeInTheDocument())

    // ⚠️ On compare des POSITIONS DE DOCUMENT, pas des index d'enfants : l'ordre visuel du
    // cadre est celui du DOM (aucun `order-*` ici, contrairement aux cartes KPI), donc
    // `compareDocumentPosition` est la mesure exacte de ce que l'AC demande — et elle
    // survit à un ré-emballage de niveau (`<div>` intercalaire) qui casserait un
    // `children[i]`.
    const ordre = [
      screen.getByText('Aves'),                                        // 1 — identité
      screen.getByRole('link', { name: /Voir la fiche complète/ }),    // 1 — lien fiche SOUS le titre
      screen.getByRole('group', { name: /^Galerie des espèces/ }),      // 2 — carrousel
      screen.getByText(/Jurassique/i),                                 // 3 — « Apparu en… »
      screen.getByText(/vertébrés à plumes/i),                         // 3 — description
      screen.getByText("Zones d'observation"),                         // 4 — KPI
      container.querySelector('[data-section-key="especes"]')!,        // 5 — liste
    ]
    for (let i = 0; i < ordre.length - 1; i++) {
      const rel = ordre[i].compareDocumentPosition(ordre[i + 1])
      expect(
        rel & Node.DOCUMENT_POSITION_FOLLOWING,
        `l’élément ${i + 1} doit précéder l’élément ${i + 2} dans le DOM`
      ).toBeTruthy()
    }
  })

  it('ne rend PAS deux fois le lien « Voir la fiche complète » (il a été DÉPLACÉ, pas dupliqué)', async () => {
    stubFetch()
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    expect(screen.getAllByRole('link', { name: /Voir la fiche complète/ })).toHaveLength(1)
  })
})

// ───────────────── AC-A5 — la pilule de référentiel a été RETIRÉE (D4) ─────────────────

describe('CadreTaxonInline — plus aucune pilule de référentiel (AC-A5)', () => {
  it('ne rend AUCUN chip « Toutes zones · toutes périodes », et rien de relatif à la place', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText("Zones d'observation")).toBeInTheDocument())

    // Le test qui compte ici est un test d'ABSENCE : la pilule était rendue DEUX fois
    // (KPI + liste) en 26-12, ces deux instances doivent disparaître ensemble. On vise le
    // testid ET le libellé — le premier meurt avec le composant, le second attraperait une
    // réintroduction « à la main » ailleurs dans le cadre.
    expect(screen.queryAllByTestId('cadre-referentiel-chip')).toHaveLength(0)
    expect(container.textContent).not.toContain('Toutes zones')
    expect(screen.queryAllByRole('note')).toHaveLength(0)

    // ⛔ L'ancien libellé du mode dégradé volume n'est toujours PAS détourné (18-38 →
    // backlog-pilule-etat-unique : « Filtres indisponibles » a été absorbé par « Non filtré »).
    // Conservé tant que le composant grisé survit — sa suppression est différée.
    expect(container.textContent).not.toContain('Filtres indisponibles')

    // ❌ AC-A5, seconde moitié — MOTIF D'ORIGINE DISTINCT de celui d'AC-12c, d'où le second
    // appel : ici on ne garde pas une liste de blocs, on garde le RETRAIT de la pilule de
    // référentiel (D4). La question est « rien de RELATIF ne vient compenser ce retrait ».
    //
    // ⚠️ Ce seul appel remplace DEUX assertions inconditionnelles du 26-12 — celle qui
    // interdisait le caractère `'%'` et celle qui interdisait le libellé « Non filtré ». La
    // seconde n'était PAS au périmètre écrit de `backlog-cadre-statuts-a-interdiction-levee` :
    // elle y a été rattachée en cours de story, et il le fallait. Laisser la seconde intacte
    // aurait rendu la première INOPÉRANTE ici : « si % alors Non
    // filtré » ∧ « jamais Non filtré » = « jamais % », c'est-à-dire l'ancienne règle sous un
    // habillage conditionnel — le test toujours-vrai, le pire des deux mondes (il a l'air d'une
    // garde neuve et n'en est pas une). `attendreRatioDenonce` tient les deux sens à la fois :
    // pas de ratio non dénoncé, ET pas de mention « Non filtré » qui n'aurait aucun ratio à
    // dénoncer — cette seconde moitié EST la garde anti-chip-de-remplacement d'AC-A5.
    attendreRatioDenonce(container)
  })
})

// ───────────────────── Lot B — le mode espèce (AC-B1…B7) ─────────────────────

describe('cadreRendContenu / cadreRendListeEspeces — les deux prédicats (D2)', () => {
  it('`cadreRendContenu` est vrai pour un supra ET pour une espèce, faux au repos', () => {
    // ⚠️ La moitié « espèce » est celle qui MORD : c'est elle qui décide, à l'autre bout, du
    // retrait du doublon sidebar dans `EspecesPageClient` (AC-B7). Un prédicat resté supra-only
    // laisserait DEUX « À propos du taxon » visibles, sans rien casser côté cadre.
    expect(cadreRendContenu(classeNode)).toBe(true)
    expect(cadreRendContenu(especeNode)).toBe(true)
    expect(cadreRendContenu(null)).toBe(false)
  })

  it('`cadreRendListeEspeces` est faux pour une espèce — le SEUL prédicat neuf', () => {
    expect(cadreRendListeEspeces(classeNode)).toBe(true)
    expect(cadreRendListeEspeces(especeNode)).toBe(false)
    expect(cadreRendListeEspeces(null)).toBe(false)
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : le carrousel photo du cadre nomme une espèce par son
 * nom français (`nomFrancaisEspece`, D-N4), plus par son latin (« Photos de Gonepteryx rhamni ») ;
 * un taxon supra par le sien. Le nœud actif garde la valeur latine (D-N2).
 */
describe('CadreTaxonInline — nom du carrousel photo (backlog-noms-fr)', () => {
  it('espèce : « Photos de Citron », jamais le latin ni la liste brute', async () => {
    stubFetch()
    const citron = { ...rowAves, cd_ref: 54383, nom_valide: 'Gonepteryx rhamni', nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)' }
    const node: ActiveNode = { rang: 'espece', cdRef: 54383, nom: 'Gonepteryx rhamni', espece: citron }
    render(<CadreTaxonInline node={node} catalogue={[citron]} />)
    await waitFor(() => expect(screen.getByRole('group', { name: 'Photos de Citron' })).toBeInTheDocument())
    expect(screen.queryByRole('group', { name: /Gonepteryx|Limon/ })).toBeNull()
  })
})

describe('CadreTaxonInline — mode espèce (AC-B1/B2/B3)', () => {
  it('rend l’identité, le carrousel, la description et les KPI ESPÈCE', async () => {
    stubFetch()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)

    // Identité : `PanneauDescription` sait déjà rendre une espèce (vern = titre, sci = surtitre).
    expect(screen.getByLabelText('À propos du taxon')).toBeInTheDocument()
    expect(screen.getByText('Mésange charbonnière')).toBeInTheDocument()
    expect(screen.getByText('Parus major')).toBeInTheDocument()

    await waitFor(() => expect(screen.getByRole('group', { name: /^Photos de/ })).toBeInTheDocument())
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())

    // ⚠️ Le composant SŒUR : « Dernière observation » et « Communes » n'existent QUE dans
    // `EspeceKpiCards` ; « Espèces présentes » et « Zones d'observation » QUE dans
    // `TaxonKpiCards`. Asserter les deux sens est ce qui prouve que c'est bien le bon jeu de
    // cartes — un test qui ne regarderait que la présence de 4 chiffres serait aveugle à
    // l'inversion.
    await waitFor(() => expect(screen.getByText('Dernière observation')).toBeInTheDocument())
    expect(screen.getByText('Communes')).toBeInTheDocument()
    expect(screen.queryByText('Espèces présentes')).toBeNull()
    expect(screen.queryByText("Zones d'observation")).toBeNull()
  })

  it('AC-B2 — la liste d’espèces descendantes n’est PAS rendue, et RIEN ne la remplace', async () => {
    stubFetch()
    const { container } = render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())

    expect(container.querySelector('[data-section-key="especes"]')).toBeNull()
    // « Rien ne la remplace » : ni compteur à zéro, ni état vide, ni liste des espèces sœurs.
    expect(screen.queryByText(/Espèces de ce taxon/)).toBeNull()
    expect(screen.queryByText(/Aucune espèce/)).toBeNull()
  })

  it('AC-B3 — le lien « Voir la fiche complète » pointe vers /espece/{cd_ref}?from=/especes', () => {
    stubFetch()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)
    const lien = screen.getByRole('link', { name: /Voir la fiche complète/ })
    expect(lien.getAttribute('href')).toBe('/espece/999?from=%2Fespeces')
  })

  it('n’appelle QUE les routes espèce, sans aucune query string', async () => {
    const mock = stubFetch()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText('Communes')).toBeInTheDocument())

    const urls = urlsOf(mock)
    expect(urls).toContain('/api/especes/999/stats/')
    expect(urls).toContain('/api/especes/999/media/')
    // Story `backlog-cadre-statuts-b` — second `fetch`, JAMAIS un élargissement de `/stats` :
    // celle-ci sert aussi la fiche, qui reçoit déjà ces lignes par `/identite`.
    expect(urls).toContain('/api/especes/999/identite/')
    // ⛔ Aucun filtre de l'écran ne part avec elles : les routes sont ABSOLUES (clause 3).
    for (const u of urls) expect(u).not.toContain('?')
  })
})

describe('CadreTaxonInline — le chemin de retour (AC-B4/B5, D5)', () => {
  it('rend « ← {parent} » — l’ASCENDANCE, jamais « Retour »', async () => {
    stubFetch()
    const onPinTaxon = vi.fn()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} onPinTaxon={onPinTaxon} />)

    const nav = screen.getByTestId('cadre-fil-ariane')
    // Le parent immédiat d'une espèce = sa FAMILLE (dernier segment supra de la lignée).
    const bouton = within(nav).getByRole('button')
    // ⚠️ Le libellé VISIBLE est traduit (`translateTaxonLabel` : Paridae → Mésanges, 18-43) ; le
    // nom latin reste dans le `title`. Asserter les deux évite un test qui passerait aussi bien
    // avec un libellé non traduit — l'écran, lui, est en français partout ailleurs.
    expect(bouton.textContent).toContain('Mésanges')
    expect(bouton.getAttribute('title')).toContain('Paridae')
    // ⛔ Jamais un libellé d'historique : ce n'est pas d'où l'on vient, c'est un cran au-dessus.
    expect(nav.textContent).not.toMatch(/Retour/i)
  })

  it('AC-B5 — cliquer le parent appelle `onPinTaxon`, et le cadre n’écrit JAMAIS le store', async () => {
    stubFetch()
    const onPinTaxon = vi.fn()
    render(<CadreTaxonInline node={especeNode} catalogue={catalogue} onPinTaxon={onPinTaxon} />)

    fireEvent.click(within(screen.getByTestId('cadre-fil-ariane')).getByRole('button'))
    expect(onPinTaxon).toHaveBeenCalledWith({ rang: 'famille', cdRef: 500, nom: 'Paridae' })
    // ⚠️ Lecture seule : la page écrit le store, le cadre le lit. Un `setActiveNode` direct ici
    // recréerait l'état parallèle interdit par prep-postepic10-9 — et il n'y a AUCUN import du
    // store dans ce fichier, ce que la ligne suivante vérifie littéralement (garde statique :
    // un test comportemental serait aveugle à un import ajouté dans une branche non exercée).
    expect(SOURCE_CADRE).not.toMatch(/useAppStore|setActiveNode/)
  })

  it('AC-B4 — ascendance indisponible ⇒ AUCUN fil d’Ariane, le reste du cadre rend normalement', async () => {
    stubFetch()
    // Espèce dont la ligne de catalogue ne porte AUCUN rang supra (tenant sans ces colonnes).
    const orpheline: ActiveNode = {
      rang: 'espece',
      cdRef: 999,
      nom: 'Mésange charbonnière',
      espece: { ...rowAves, regne: null, phylum: null, classe: null, ordre: null, famille: null } as EspeceCatalogue,
    }
    render(<CadreTaxonInline node={orpheline} catalogue={catalogue} onPinTaxon={vi.fn()} />)

    expect(screen.queryByTestId('cadre-fil-ariane')).toBeNull()
    // Aucun repli inventé — et surtout pas de cadre amputé : le reste vit.
    expect(screen.getByLabelText('À propos du taxon')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Communes')).toBeInTheDocument())
  })

  it('AC-B5 — parent SANS `cd_ref` ⇒ on remonte à l’ancêtre navigable, jamais un retour qui ampute le cadre', async () => {
    stubFetch()
    const onPinTaxon = vi.fn()
    // ⚠️ **Correctif de code-review.** `EspeceCatalogue.cd_ref_{rang}` est `number | null`
    // LIGNE PAR LIGNE — ce n'est pas le seul cas tenant « catalogue sans les colonnes » d'AC-B4,
    // c'est une condition ORDINAIRE. Le fil d'Ariane sélectionnait le dernier segment supra sans
    // regarder son `cdRef` : cliquer « ← Mésanges » posait alors `activeNode.cdRef = null`, donc
    // un cadre AMPUTÉ (ni KPI, ni carrousel, ni liste) sans le moindre signal — et une divergence
    // muette avec le MÊME taxon atteint depuis l'arbre, qui résout son `cd_ref` autrement.
    const familleSansCdRef: ActiveNode = {
      rang: 'espece',
      cdRef: 999,
      nom: 'Mésange charbonnière',
      espece: { ...rowAves, cd_ref_famille: null } as EspeceCatalogue,
    }
    render(<CadreTaxonInline node={familleSansCdRef} catalogue={catalogue} onPinTaxon={onPinTaxon} />)

    const bouton = within(screen.getByTestId('cadre-fil-ariane')).getByRole('button')
    // L'ordre (cd_ref 400) plutôt que la famille (cd_ref null) : un cran plus haut, mais NAVIGABLE.
    // Libellé VISIBLE traduit (18-43), latin dans le `title` — même règle que le test du haut.
    expect(bouton.textContent).toContain('Passereaux')
    expect(bouton.getAttribute('title')).toContain('Passeriformes')
    fireEvent.click(bouton)
    expect(onPinTaxon).toHaveBeenCalledWith({ rang: 'ordre', cdRef: 400, nom: 'Passeriformes' })
    // ⛔ Et JAMAIS un `cdRef: null` — c'est toute la question.
    for (const [sel] of onPinTaxon.mock.calls) expect(sel.cdRef).not.toBeNull()
  })
})

// ───────────────────────── Fetch : ce qui part, et rien d'autre ─────────────────────────

describe('CadreTaxonInline — les URLs appelées (AC-12f)', () => {
  it('appelle stats/ + especes/ + media, sans AUCUNE query string', async () => {
    const mock = stubFetch()
    render(<CadreTaxonInline node={classeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText("Zones d'observation")).toBeInTheDocument())

    const urls = urlsOf(mock)
    expect(urls).toContain('/api/taxons/classe/300/stats/')
    expect(urls).toContain('/api/taxons/classe/300/especes/')
    expect(urls).toContain('/api/taxons/classe/300/enfants-media/')
    // Story `backlog-cadre-statuts-b`, AC8 — l'URL du cube est NUE. La route accepte des
    // paramètres géo/temporels (17-7) : c'est l'absence de query string qui garde le SQL sur
    // le chemin FROID VM-first (~70 ms sur Aves contre 739 ms en live), et c'est ce que la
    // pastille « Non filtré » du bloc PROMET au visiteur.
    expect(urls).toContain('/api/taxons/classe/300/statuts/')
    // Les routes taxon sont ABSOLUES : aucun filtre de l'écran ne part avec elles.
    for (const u of urls) expect(u).not.toContain('?')
  })
})
