// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-9 — **le bandeau qui dit le poids AVANT de le heurter.**
 *
 * ⛔ Le bandeau n'était pas muet, et c'est un point de fait vérifié avec l'utilisateur : il
 * affichait déjà « Aucun lien pour l'instant : 995 276 caractères sur 6 000 au maximum. » Il le
 * disait **trop tard, et il n'offrait aucune issue**. Ces tests couvrent les deux moitiés du
 * remède : la **troisième cause** de retrait (le poids), nommée sans se confondre avec les deux
 * autres, et la **jauge permanente** avec la section qui la remplit.
 */
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useEffect } from 'react'
import { SandboxBanner } from '../SandboxBanner'
import { SandboxChargeProvider, useSandboxCharge } from '../SandboxChargeProvider'
import { BUDGET_PARAM_URL, LIBELLE_SECTION } from '@/lib/previewCharge'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { imageEnLigneIncompressible, texteIncompressible } from '@/test/donneesIncompressibles'
import { entreesMesureesBas9 } from '@/test/configMesureeBas9'
import { clesPortables } from '@/test/entreesPrevisualisables'

const IMAGE_LOURDE = imageEnLigneIncompressible(344_000)

function Amorce({ entrees }: { entrees: [string, unknown][] }) {
  const { enregistrer } = useSandboxCharge()
  useEffect(() => {
    entrees.forEach(([cle, valeur]) => enregistrer(cle, valeur))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/**
 * ⚠️ **Plus de tours que pour BAS-4** : la cascade de retrait enchaîne plusieurs compressions (la
 * charge entière, puis chaque section seule pour désigner la plus lourde). Un seul tick attraperait
 * un état intermédiaire — c'est-à-dire un bandeau parfaitement honnête qui n'a encore rien à dire.
 */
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

const boutonVoir = () => screen.getByRole('button', { name: /voir le résultat|fenêtre bloquée/i })
const boutonCopier = () => screen.getByRole('button', { name: /copier le lien|lien copié|copie impossible/i })

const editorialLourd = {
  legal: '',
  footer: '',
  welcome: 'Bienvenue dans l’observatoire.',
  welcome_title: 'Bienvenue',
  welcome_image: IMAGE_LOURDE,
  popups: [{ content: 'Un mot', surfaces: ['territoire'], image: IMAGE_LOURDE }],
}

describe('BAS-9 / AC4 — le poids a sa PROPRE phrase', () => {
  it('les champs image amputés sont nommés sous « Trop lourd pour le lien »', async () => {
    await rendre([
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['editorial', editorialLourd],
    ])
    const phrase = screen.getByText(/Trop lourd pour le lien/)
    expect(phrase.textContent).toContain(LIBELLE_SECTION['editorial.welcome_image'])
    expect(phrase.textContent).toContain(LIBELLE_SECTION['editorial.popups'])
  })

  it('⛔ aucun identifiant technique n’atteint le visiteur', async () => {
    const { container } = await rendre([['editorial', editorialLourd]])
    const texte = container.textContent ?? ''
    expect(texte).not.toContain('welcome_image')
    expect(texte).not.toContain('popups')
    expect(texte).not.toContain('editorial')
  })

  it('et le lien EXISTE : les deux actions sont actives', async () => {
    await rendre([
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['editorial', editorialLourd],
    ])
    expect(boutonVoir()).toBeEnabled()
    expect(boutonCopier()).toBeEnabled()
  })
})

describe('BAS-9 / AC5 — ⛔ AC NÉGATIF : les trois causes ne se mélangent pas dans un même rendu', () => {
  it('chaque cause a sa phrase, et le poids n’emprunte NI l’une NI l’autre', async () => {
    const { container } = await rendre([
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      ['analytics_config', { enabled: true }], // hors périmètre par décision (perimetre_regnes voyage depuis backlog-admin-04b)
      ['seo', { title: 'x' }], // refusée par le schéma
      ['logo', { ...DEFAULT_ADMIN_CONFIG.logo, data: IMAGE_LOURDE, href: '/' }], // trop lourde
    ])

    const horsPerimetre = screen.getByText(/Ne voyage pas dans le lien/)
    const refusee = screen.getByText(/N’a pas pu être emporté/)
    const poids = screen.getByText(/Trop lourd pour le lien/)

    expect(horsPerimetre.textContent).toContain(LIBELLE_SECTION.analytics_config)
    expect(refusee.textContent).toContain(LIBELLE_SECTION.seo)
    expect(poids.textContent).toContain(LIBELLE_SECTION.logo)

    // ⛔ Le cœur de l'AC négatif : le logo n'apparaît sous AUCUNE des deux autres phrases. Les
    // confondre enverrait le visiteur chercher un bug là où une image plus légère passerait.
    expect(horsPerimetre.textContent).not.toContain(LIBELLE_SECTION.logo)
    expect(refusee.textContent).not.toContain(LIBELLE_SECTION.logo)
    expect(poids.textContent).not.toContain(LIBELLE_SECTION.analytics_config)
    expect(poids.textContent).not.toContain(LIBELLE_SECTION.seo)

    // Les trois phrases sont bien TROIS nœuds distincts, pas une concaténation heureuse.
    expect(new Set([horsPerimetre, refusee, poids]).size).toBe(3)
    expect(container.textContent).toContain('Ce lien emporte 1 réglage')
  })
})

describe('BAS-9 / AC9 — la jauge est là DÈS QU’UNE CHARGE EXISTE', () => {
  it('un réglage minuscule affiche déjà « N / 6 000 caractères »', async () => {
    await rendre([['theme', DEFAULT_ADMIN_CONFIG.theme]])
    expect(
      screen.getByText(new RegExp(`Ce lien emporte 1 réglage · \\d+ / ${BUDGET_PARAM_URL} caractères`))
    ).toBeInTheDocument()
  })

  it('⛔ sous le seuil d’alerte, la section la plus lourde n’est PAS nommée (bruit inutile)', async () => {
    await rendre([['theme', DEFAULT_ADMIN_CONFIG.theme]])
    expect(screen.queryByText(/Le plus lourd/)).not.toBeInTheDocument()
  })
})

describe('BAS-9 / AC10 — au-delà du seuil, la section la plus lourde est NOMMÉE', () => {
  it('le bandeau désigne la clé qui remplit la jauge, avant qu’elle ne pose problème', async () => {
    await rendre([
      ['theme', DEFAULT_ADMIN_CONFIG.theme],
      [
        'filters_config',
        [{ key: 'k', label: texteIncompressible(4_200, 7), enabled: true, order: 1 }],
      ],
    ])
    const phrase = screen.getByText(/Le plus lourd/)
    expect(phrase.textContent).toContain(LIBELLE_SECTION.filters_config)
    expect(phrase.textContent).toMatch(/\d+ caractères/)
    // ⛔ Et le lien marche : ce n'est pas un avertissement d'échec, c'est une lecture de jauge.
    expect(boutonVoir()).toBeEnabled()
  })
})

describe('BAS-9 / AC7 — le refus TOTAL reste rendu quand rien n’est retirable', () => {
  it('une section non amputable qui dépasse seule ⇒ actions désactivées, section nommée', async () => {
    // `editorial.welcome` est requis : ni amputation, ni image à retirer. C'est le visiteur qui
    // colle 500 Ko de texte — le seul cas où le refus total subsiste.
    await rendre([
      ['editorial', { legal: '', footer: '', welcome: texteIncompressible(19_000, 11) }],
    ])
    expect(boutonVoir()).toBeDisabled()
    expect(boutonCopier()).toBeDisabled()
    expect(
      screen.getByText(new RegExp(`Lien trop long.*retirer ${LIBELLE_SECTION.editorial}`))
    ).toBeInTheDocument()
    expect(screen.getByText(/Aucun lien pour l’instant/)).toBeInTheDocument()
    // ⛔ L'aveu contradictoire que la revue de BAS-4 avait tué ne revient pas.
    expect(screen.queryByText(/Ce lien emporte/)).not.toBeInTheDocument()
  })
})

describe('BAS-9 / AC14 — la configuration réelle du 2026-09-12, vue du bandeau', () => {
  /**
   * ⚠️ **RÉÉCRIT le 2026-09-12 par la revue adverse** : sur cette configuration l'amputation
   * suffit (4 220 caractères, 70 % du budget), donc le logo **survit** et le bandeau emporte
   * TOUTES les clés portables. L'assertion d'origine attendait « 24 réglages » et nommait le logo
   * dans l'aveu de poids — elle était verte parce que l'étape 2 était inconditionnelle,
   * c'est-à-dire pour la faute et non pour la promesse.
   *
   * ⛔ **Le compte est DÉRIVÉ, plus gravé** (2026-09-14). Il valait « 25 réglages » en dur et il
   * est devenu faux à la première clé prévisualisable suivante (`sections_config`), alors que ce
   * que ce cas veut dire n'a pas bougé : *le bandeau annonce le bon nombre, et ce qui manque est
   * avoué au niveau du CHAMP, pas de la clé*. Un littéral rougit aussi sur l'ajout LÉGITIME d'une
   * clé, donc il finit relevé sans réflexion — ce que le cliquet de BAS-12 existe pour empêcher.
   */
  it('le prospect repart avec un lien, et il LIT ce qui manque', async () => {
    await rendre([...entreesMesureesBas9()])
    expect(boutonCopier(), 'c’est tout l’objet de la story').toBeEnabled()
    expect(
      screen.getByText(new RegExp(`Ce lien emporte ${clesPortables().length} réglages ·`)),
    ).toBeInTheDocument()
    const poids = screen.getByText(/Trop lourd pour le lien/)
    expect(poids.textContent).toContain(LIBELLE_SECTION['editorial.welcome_image'])
    expect(poids.textContent).toContain(LIBELLE_SECTION['editorial.popups'])
    // ⛔ Et le logo n'est PAS avoué comme trop lourd : il est dans le lien.
    expect(poids.textContent).not.toContain(LIBELLE_SECTION.logo)
    expect(screen.queryByText(/Aucun lien pour l’instant/)).not.toBeInTheDocument()
  })
})

/**
 * ## Les correctifs de la revue adverse du 2026-09-12, vus du bandeau
 */
describe('BAS-9 / revue — le bandeau ne se trompe jamais de cause', () => {
  /**
   * ⛔ Quand TOUT est parti pour cause de poids, `retenues` est vide et le bandeau annonçait
   * « Aucun réglage à emporter pour l'instant. » — juste au-dessus de « Trop lourd pour le lien :
   * le logo. » Les deux phrases se contredisaient, et la première disait au visiteur qu'il
   * n'avait rien réglé alors qu'il venait de poser une image de 336 Ko.
   */
  it('tout est parti pour le poids ⇒ il le DIT, il ne prétend pas que rien n’a été réglé', async () => {
    await rendre([['logo', { ...DEFAULT_ADMIN_CONFIG.logo, data: IMAGE_LOURDE }]])
    expect(screen.getByText(/Aucun de vos réglages ne peut être emporté/)).toBeInTheDocument()
    expect(screen.queryByText(/Aucun réglage à emporter pour l’instant/)).not.toBeInTheDocument()
    expect(screen.getByText(/Trop lourd pour le lien/).textContent).toContain(LIBELLE_SECTION.logo)
  })

  /**
   * ⛔ Le bandeau rendait ensemble « Trop lourd pour le lien : le logo. » et « Aucun lien pour
   * l'instant » : le visiteur apprenait que son logo avait été retiré **d'un lien qui n'existe
   * pas**. C'est l'aveu contradictoire que la revue de BAS-4 avait supprimé pour `retenues`,
   * revenu par la porte des `retirees`.
   */
  it('sur le refus total, aucune phrase de retrait pour POIDS n’est rendue', async () => {
    await rendre([
      [
        'editorial',
        {
          legal: '',
          footer: '',
          welcome: texteIncompressible(19_000, 61),
          welcome_title: 'Titre',
        },
      ],
      ['logo', { ...DEFAULT_ADMIN_CONFIG.logo, data: IMAGE_LOURDE }],
    ])
    expect(screen.getByText(/Aucun lien pour l’instant/)).toBeInTheDocument()
    expect(screen.queryByText(/Trop lourd pour le lien/)).not.toBeInTheDocument()
    expect(screen.getByText(/Lien trop long pour être ouvert/)).toBeInTheDocument()
  })

  /**
   * ⚠️ « Le plus lourd DE CE QUI VOYAGE » : après une cascade, la boucle s'arrête dans la bande
   * (75 % · 85 %], donc cette phrase et « Trop lourd pour le lien » sont rendues côte à côte et
   * signifient l'inverse l'une de l'autre — une section gardée, une section jetée.
   */
  it('la jauge détaillée dit qu’elle nomme ce qui VOYAGE, pas ce qui a été jeté', async () => {
    await rendre([['filters_config', [{ key: 'k', label: texteIncompressible(4_400, 62), enabled: true, order: 1 }]]])
    const plusLourd = screen.getByText(/Le plus lourd de ce qui voyage/)
    expect(plusLourd.textContent).toContain(LIBELLE_SECTION.filters_config)
  })
})
