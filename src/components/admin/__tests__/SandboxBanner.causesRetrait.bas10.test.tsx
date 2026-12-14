// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-10-cles-logiques-portables` (BAS-10) — **T6 / AC9 : le bandeau
 * NOMME ce qu'il retire, et il ne se trompe pas de cause.**
 *
 * ## ⛔ Pourquoi ce test manquait, et ce que son absence coûtait
 *
 * Les tests existants prouvent que les clés sortent de la **charge** ; aucun ne prouvait qu'une
 * **phrase apparaît à l'écran**. BAS-9, BAS-10 et BAS-11 ajoutent chacune une catégorie de
 * message : sans ce garde-fou, les trois peuvent livrer un retrait **silencieux** avec une suite
 * parfaitement verte — c'est-à-dire livrer exactement la panne que tout le lot existe pour tuer.
 *
 * ## ⚠️ Le test est PARAMÉTRIQUE sur les causes, et c'est ce qui le rend mordant
 *
 * `RaisonRetrait` a trois membres, et les trois appellent un geste DIFFÉRENT du visiteur :
 *
 *   `hors-perimetre`         « ne voyage pas »          → limite assumée du produit
 *   `refusee-par-le-schema`  « n'a pas pu être emporté » → refus sur une valeur particulière
 *   `trop-lourde`            « trop lourd pour le lien » → une image plus légère passerait
 *
 * Les confondre envoie le visiteur chercher un bug là où il y a une limite, ou l'inverse. Chaque
 * cas vérifie donc **sa** phrase ET **l'absence des deux autres** : une régression qui fondrait
 * deux causes en une serait sinon invisible.
 *
 * ⛔ **Étendre cette table, jamais la dupliquer** : un quatrième message ajouté demain sans
 * ligne ici est un message que rien ne garde.
 */
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useEffect } from 'react'
import { SandboxBanner } from '../SandboxBanner'
import { SandboxChargeProvider, useSandboxCharge } from '../SandboxChargeProvider'
import {
  LIBELLE_SECTION,
  CLES_LOGIQUES_API,
  RAISONS_RETRAIT,
  traduireCleLogique,
  type RaisonRetrait,
} from '@/lib/previewCharge'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { imageEnLigneIncompressible } from '@/test/donneesIncompressibles'

/**
 * ⛔ **Une image RÉELLEMENT incompressible.** Un `'A'.repeat(20_000)` fond à une trentaine
 * d'octets sous `deflate` et rendrait l'AC vert **sans rien prouver** (BAS-6).
 */
const IMAGE_LOURDE = imageEnLigneIncompressible(344_000)

function Amorce({ entrees }: { entrees: [string, unknown][] }) {
  const { enregistrer } = useSandboxCharge()
  useEffect(() => {
    entrees.forEach(([cle, valeur]) => enregistrer(cle, valeur))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/** ⚠️ Plusieurs tours : la cascade de retrait enchaîne une compression par section retirée. */
const rendre = async (entrees: [string, unknown][]) => {
  const rendu = render(
    <SandboxChargeProvider>
      <Amorce entrees={entrees} />
      <SandboxBanner />
    </SandboxChargeProvider>
  )
  for (let tour = 0; tour < 20; tour += 1) {
    await act(async () => {
      await new Promise((resoudre) => setTimeout(resoudre, 5))
    })
  }
  return rendu
}

/**
 * Les trois phrases du bandeau, indexées par la cause qu'elles décrivent.
 *
 * ⛔ **`Record<RaisonRetrait, …>`, jamais `Record<string, …>`** : c'est ce qui fait qu'une
 * quatrième cause ne compile pas tant qu'elle n'a pas sa phrase ici.
 */
const PHRASE: Record<RaisonRetrait, RegExp> = {
  'hors-perimetre': /Ne voyage pas dans le lien\s*:/i,
  'refusee-par-le-schema': /N’a pas pu être emporté\s*:/i,
  'trop-lourde': /Trop lourd pour le lien\s*:/i,
}

/**
 * Un cas par cause. ⚠️ Chaque jeu d'entrées ne doit produire **qu'une** cause : c'est ce qui
 * rend l'assertion négative (« pas les phrases des autres ») exerçable.
 */
const CAS: { raison: RaisonRetrait; entrees: [string, unknown][]; libelle: string }[] = [
  {
    raison: 'hors-perimetre',
    // `analytics_config` : hors périmètre par décision (un lien ne doit pas allumer la mesure
    // d'audience). `app_mode` jouait ce rôle avant backlog-admin-04a, puis `perimetre_regnes`
    // avant backlog-admin-04b, qui les ont rendus portables.
    entrees: [
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['analytics_config', { enabled: true }],
    ],
    libelle: LIBELLE_SECTION.analytics_config,
  },
  {
    raison: 'refusee-par-le-schema',
    // `'zzz'` n'est pas un membre de l'enum : le schéma refuse CETTE valeur, pas la clé.
    entrees: [
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['kpi_placement', { fiche: 'zzz' }],
    ],
    libelle: LIBELLE_SECTION.kpi_placement,
  },
  {
    raison: 'trop-lourde',
    // `logo.data` est REQUIS, donc non amputable : c'est la CLÉ qui part, et le lien survit.
    entrees: [
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['logo', { ...DEFAULT_ADMIN_CONFIG.logo, data: IMAGE_LOURDE }],
    ],
    libelle: LIBELLE_SECTION.logo,
  },
]

describe('BAS-10 / AC9 — le bandeau NOMME chaque cause de retrait, et seulement la sienne', () => {
  it.each(CAS)('$raison : sa phrase apparaît, en langage produit', async ({ raison, entrees, libelle }) => {
    await rendre(entrees)
    const bandeau = screen.getByRole('status')

    expect(bandeau.textContent).toMatch(PHRASE[raison])
    // ⛔ Le NOM PRODUIT, jamais l'identifiant technique : un visiteur n'a pas à connaître le schéma.
    expect(bandeau.textContent).toContain(libelle)
    expect(libelle).not.toContain('_')
  })

  it.each(CAS)('$raison : ⛔ les DEUX autres phrases sont absentes', async ({ raison, entrees }) => {
    await rendre(entrees)
    const bandeau = screen.getByRole('status')

    for (const [autre, motif] of Object.entries(PHRASE)) {
      if (autre === raison) continue
      expect(
        bandeau.textContent,
        `« ${autre} » ne doit pas être annoncé quand la cause est « ${raison} » : les trois ` +
          'causes appellent un geste DIFFÉRENT du visiteur, et les confondre l’envoie chercher ' +
          'un bug là où il y a une limite assumée — ou l’inverse.'
      ).not.toMatch(motif)
    }
  })

  it('⚠️ contrôle anti-tautologie : la table couvre TOUTE la cause, pas un échantillon', () => {
    // ⛔ **La référence est la constante RUNTIME du producteur, jamais une table locale** (revue
    // adverse du 2026-09-12). La version d'origine comparait `CAS` à `PHRASE` — deux littéraux
    // écrits à la main dans CE fichier — et affirmait en commentaire « si un quatrième arrive, ce
    // test le rappelle ». C'était faux : le type `RaisonRetrait` n'était référencé à aucun moment
    // de l'exécution, donc une quatrième cause ajoutée au producteur, avec sa phrase au bandeau,
    // laissait ce contrôle vert et le message non gardé.
    const attendues = [...RAISONS_RETRAIT].sort()
    expect(Object.keys(PHRASE).sort()).toEqual(attendues)
    expect(CAS.map((c) => c.raison).sort()).toEqual(attendues)
  })

  it('⚠️ contrôle anti-vide : sans retrait, AUCUNE des trois phrases n’est rendue', async () => {
    await rendre([['theme', DEFAULT_ADMIN_CONFIG.theme]])
    const bandeau = screen.getByRole('status')
    for (const motif of Object.values(PHRASE)) expect(bandeau.textContent).not.toMatch(motif)
    expect(bandeau.textContent).toMatch(/Ce lien emporte 1 réglage/)
  })
})

describe('BAS-10 / AC12 — les trois clés logiques DISPARAISSENT de l’aveu « ne voyage pas »', () => {
  it('un réglage du monde Espèces voyage, et le bandeau n’a plus rien à en dire', async () => {
    // Le point de capture, reproduit : la clé logique est traduite AVANT d'entrer dans la charge.
    const traduction = traduireCleLogique(
      'features_especes',
      { show_apropos_especes: false },
      { ...DEFAULT_ADMIN_CONFIG.features, share: true, download: true, comparison: true }
    )
    expect(traduction).not.toBeNull()

    await rendre([[traduction!.cle, traduction!.fusionner(undefined)]])
    const bandeau = screen.getByRole('status')

    expect(bandeau.textContent).not.toMatch(PHRASE['hors-perimetre'])
    expect(bandeau.textContent).toMatch(/Ce lien emporte 1 réglage/)
    // ⛔ Et le nom des clés LOGIQUES n'apparaît nulle part : elles ne sont plus un retrait.
    for (const logique of CLES_LOGIQUES_API) {
      // ⚠️ **On affirme d'abord que le libellé EXISTE** (revue adverse du 2026-09-12) : sans
      // cela, une entrée manquante de `LIBELLE_SECTION` rendait `undefined`, et
      // `String.includes(undefined)` comparait la sous-chaîne littérale « undefined » — une
      // assertion négative qui passe en ne prouvant rien.
      expect(LIBELLE_SECTION[logique]).toBeTypeOf('string')
      expect(bandeau.textContent).not.toContain(LIBELLE_SECTION[logique])
    }
  })
})

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **T7/AC14 : la table est
 * ÉTENDUE aux marqueurs, jamais dupliquée.** (Deux marqueurs à l'origine ; `choropleth_config` est
 * sorti avec la story `backlog-admin-05`, le style de la carte voyage désormais.)
 *
 * ⛔ **Un describe à part, et non deux lignes de plus dans `CAS`** : le contrôle anti-tautologie
 * ci-dessus exige que `CAS` porte **exactement une** entrée par membre de `RAISONS_RETRAIT`.
 * Deux cas `hors-perimetre` de plus le feraient rougir — et le désarmer pour faire entrer BAS-11
 * retirerait précisément la garde qui empêche une quatrième cause d'arriver sans phrase.
 *
 * ⚠️ Ce que ce bloc ajoute et que `previewChargeMarqueurs.bas11.test.ts` ne peut pas prouver :
 * qu'une **phrase apparaît à l'écran**. Les tests du producteur prouvent que le marqueur sort de
 * la charge ; aucun ne prouve que le visiteur en est informé — c'est-à-dire que la story livre
 * autre chose qu'un retrait silencieux, avec une suite parfaitement verte.
 */
const MARQUEURS_AU_BANDEAU = [
  { marqueur: 'stat_info_overrides' as const, ecran: '/admin/statistiques · contenu du ℹ️' },
]

describe('BAS-11 / AC14 — les marqueurs sont NOMMÉS sous « Ne voyage pas dans le lien »', () => {
  it.each(MARQUEURS_AU_BANDEAU)(
    '$marqueur ($ecran) : nommé en langage produit, à côté des réglages emportés',
    async ({ marqueur }) => {
      // Le geste réel : une clé capturée, un marqueur. Le lien EXISTE, et l'aveu vient en plus.
      await rendre([
        ['theme', DEFAULT_ADMIN_CONFIG.theme],
        [marqueur, null],
      ])
      const bandeau = screen.getByRole('status')

      expect(bandeau.textContent).toMatch(PHRASE['hors-perimetre'])
      expect(bandeau.textContent).toContain(LIBELLE_SECTION[marqueur])
      // ⛔ Le NOM PRODUIT, jamais le nom de la table : le visiteur n'a pas à connaître le schéma.
      expect(bandeau.textContent).not.toContain(marqueur)
      // ⛔ AC3 à l'écran : le décompte ne bouge pas d'un aveu.
      expect(bandeau.textContent).toMatch(/Ce lien emporte 1 réglage/)
    }
  )

  it.each(MARQUEURS_AU_BANDEAU)(
    '$marqueur : ⛔ les DEUX autres phrases sont absentes',
    async ({ marqueur }) => {
      await rendre([
        ['theme', DEFAULT_ADMIN_CONFIG.theme],
        [marqueur, null],
      ])
      const bandeau = screen.getByRole('status')
      for (const raison of ['refusee-par-le-schema', 'trop-lourde'] as const) {
        expect(
          bandeau.textContent,
          `« ${raison} » ne doit pas être annoncé pour un marqueur : ce réglage vit dans une ` +
            'TABLE distincte d’`admin_config`, ce n’est ni un refus du schéma sur une valeur, ' +
            'ni un problème de poids. Les trois causes appellent un geste DIFFÉRENT du visiteur.'
        ).not.toMatch(PHRASE[raison])
      }
    }
  )

  it('AC5 — un geste dont RIEN ne voyage : aucun lien, et la cause est la bonne', async () => {
    // Le cas du visiteur qui ne règle QUE des textes d'information : il n'a rien à emporter,
    // mais il a bien réglé quelque chose. ⛔ « modifiez un réglage » lui affirmerait le contraire.
    await rendre([['stat_info_overrides', null]])
    const bandeau = screen.getByRole('status')

    expect(bandeau.textContent).toMatch(/Aucun de vos réglages ne peut être emporté dans un lien/)
    expect(bandeau.textContent).not.toMatch(/Aucun réglage à emporter pour l’instant/)
    expect(bandeau.textContent).toContain(LIBELLE_SECTION.stat_info_overrides)

    // Les deux boutons sont désactivés, et leur `title` porte la TROISIÈME branche de
    // `raisonInactif` — celle que BAS-4 avait écrite pour ce cas exact sans qu'un geste du
    // produit puisse l'atteindre.
    const boutons = screen.getAllByRole('button')
    expect(boutons.length).toBe(2)
    for (const bouton of boutons) {
      expect(bouton).toBeDisabled()
      expect(bouton.getAttribute('title')).toBe(
        'ce que vous avez réglé ne peut pas voyager dans un lien'
      )
    }
  })
})
