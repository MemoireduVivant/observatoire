// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/components/layout/AxeSwitch.tsx
 *
 * Story 10-4 (AC6) : navigation pure, état dérivé de `usePathname`.
 * Story backlog-toggle-monde-titre : le listbox WAI-ARIA (D5) a disparu.
 * Story 25-6 : le lien-icône unique devient un SEGMENTED de deux positions
 * nommées en toutes lettres — l'axe courant en `<span aria-current="page">`, la
 * destination en `<Link>`. Repris d'`AxeToggle.test.tsx` (fichier supprimé, D1).
 *
 * ⚠️ Ce fichier est la SEULE preuve de la branche « tenant différencié » (deux
 * titres distincts) : le serveur E2E tourne sans DB ⇒ `getAdminConfig()` rend les
 * défauts ⇒ `seo.espece` est toujours absent ⇒ les E2E ne voient QUE la branche
 * « titres égaux » (donc le qualifieur). Même piège que le shim `share_menu` de
 * `shareConfig.ts` : ne pas croire un E2E vert sur ce point.
 */
import React from 'react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import AxeSwitch from '../AxeSwitch'
import { libelleDestination, libelleAxe } from '@/lib/axeMonde'

// usePathname mocké via une variable mutable réglée par test.
let mockPathname = '/territoires'
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}))

// Le mock EXPOSE `prefetch` en attribut de données au lieu de le jeter : c'est
// l'argument n°2 — présenté comme décisif — du remplacement de la listbox par un
// `<Link>` (les deux accueils sont lourds ; `role="option"` imposait un cold
// navigate). Sans cette exposition, un `prefetch={false}` accidentel passerait
// toute la suite en vert.
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => (
    <a href={href} data-prefetch={String(prefetch)} {...rest}>{children}</a>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mockPathname = '/territoires'
})

/** Le landmark de bascule — SEUL sélecteur autorisé (jamais par texte, AC16). */
const navBascule = () => screen.getByRole('navigation', { name: 'Changer de monde' })
/** Les deux segments, dans l'ordre du DOM (ordre FIXE, indépendant de la page). */
const segments = () => Array.from(navBascule().querySelectorAll('[data-axe]'))

const lireSource = (): string => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return readFileSync(path.resolve(here, '../AxeSwitch.tsx'), 'utf-8')
}

/**
 * Source privée de ses commentaires — forme à utiliser pour TOUT grep de rôle
 * interdit : le module documente volontairement pourquoi ces rôles ont disparu,
 * c'est le CODE qui doit en être exempt, pas la prose.
 */
const sourceSansCommentaires = (): string =>
  lireSource()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

describe('AxeSwitch — navigation pure (AC1)', () => {
  it('n importe pas useAppStore (frontière navigation pure)', () => {
    const src = sourceSansCommentaires()
    expect(src).not.toMatch(/useAppStore/)
    expect(src).not.toMatch(/setFilter|applyFilterEvent/)
  })

  it('n expose PLUS aucun role listbox/option (D5 — une listbox ne navigue pas)', () => {
    const src = sourceSansCommentaires()
    expect(src).not.toMatch(/role="listbox"/)
    expect(src).not.toMatch(/role="option"/)
    // Un `router.push()` impératif reprendrait tout ce que le `<Link>` apporte
    // (cmd+clic, barre d'état, clic droit, prefetch App Router).
    expect(src).not.toMatch(/router\.push/)
  })

  it('le lien active le prefetch App Router (argument décisif de D5)', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs" otherTitle="Obs" />)
    // `prefetch` sans valeur ⇒ `true`. Un `prefetch={false}` ou une suppression
    // rendrait `"false"`/`"undefined"` — et ferait rougir ici, plus nulle part
    // ailleurs dans la suite.
    expect(
      within(navBascule()).getByRole('link').getAttribute('data-prefetch'),
    ).toBe('true')
  })

  it('segmented VISUEL, jamais SÉMANTIQUE : ni group, ni radiogroup (D2)', () => {
    // ⚠️ L'assertion INVERSE de l'ancien test « aucun segmented control ne subsiste » :
    // le vocabulaire visuel de `ScopeSegmented` est repris, sa sémantique
    // `radiogroup`/`radio` (= choix de formulaire) ne l'est SURTOUT pas — un
    // radiogroup qui change d'URL ment sur son affordance ET reperd le prefetch.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    // ⚠️ Source STRIPPÉE, comme le grep listbox juste au-dessus et pour la même
    // raison : l'en-tête du module explique longuement pourquoi ces rôles sont
    // refusés. Sur la source brute, ce test rougirait le jour où quelqu'un ÉTOFFE ce
    // commentaire en écrivant `role="radiogroup"` en toutes lettres — zéro changement
    // de comportement, suite rouge.
    expect(sourceSansCommentaires()).not.toMatch(/role="radiogroup"|role="radio"/)
  })
})

describe('AxeSwitch — les DEUX mondes sont nommés en toutes lettres (AC1)', () => {
  it('rend deux segments, dont UN SEUL est un lien', () => {
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Obs Espèces" />)
    expect(segments()).toHaveLength(2)
    // ⚠️ Le contrat le plus cher de la story : si le segment courant devenait un
    // `<Link>` no-op, le mode strict de `switchWorldLink()` ferait tomber 5
    // assertions E2E dans deux specs, sans que rien ne rougisse ici.
    expect(within(navBascule()).getAllByRole('link')).toHaveLength(1)
  })

  it('les deux libellés sont VISIBLES (c est tout l objet de la story)', () => {
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Obs Espèces" />)
    const textes = segments().map(s => s.textContent)
    expect(textes).toContain('Territoire')
    expect(textes).toContain('Espèce')
  })

  it('l ordre des segments est FIXE (Territoire puis Espèce), il ne suit pas la page', () => {
    // Un segmented dont les positions permutent à la navigation déplace la cible
    // sous le doigt de qui vient de cliquer.
    mockPathname = '/territoires'
    const { unmount } = render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const depuisTerritoire = segments().map(s => s.getAttribute('data-axe'))
    unmount()

    mockPathname = '/especes'
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(segments().map(s => s.getAttribute('data-axe'))).toEqual(depuisTerritoire)
    expect(depuisTerritoire).toEqual(['territoire', 'espece'])
  })

  it('chaque segment porte SON PROPRE axe en data-axe, pas la destination', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    // Régression possible du renommage `data-destination` → `data-axe` : recopier
    // la valeur de l'ancien attribut mettrait « espece » sur les deux segments.
    expect(navBascule().querySelector('[aria-current="page"]')).toHaveAttribute('data-axe', 'territoire')
    expect(within(navBascule()).getByRole('link')).toHaveAttribute('data-axe', 'espece')
  })
})

describe('AxeSwitch — axe courant et destination dérivés du pathname (AC2)', () => {
  it('sur /territoires : « Territoire » courant, le lien mène à /especes', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Obs Espèces" />)

    const lien = within(navBascule()).getByRole('link')
    expect(lien).toHaveAttribute('href', '/especes')
    expect(lien).toHaveTextContent('Espèce')
    expect(navBascule().querySelector('[aria-current="page"]')).toHaveTextContent('Territoire')
  })

  it('sur /especes : « Espèce » courant, le lien mène à /territoires', () => {
    mockPathname = '/especes'
    render(<AxeSwitch currentTitle="Obs Espèces" otherTitle="Obs Territoire" />)

    const lien = within(navBascule()).getByRole('link')
    expect(lien).toHaveAttribute('href', '/territoires')
    expect(lien).toHaveTextContent('Territoire')
    expect(navBascule().querySelector('[aria-current="page"]')).toHaveTextContent('Espèce')
  })

  it('l état courant passe par aria-current="page", pas par aria-selected (AC1)', () => {
    // `aria-selected` est réservé aux rôles de SÉLECTION (option, tab, row…) :
    // sur un `<span>` de navigation il est ignoré par les lecteurs d'écran, et
    // l'information « vous êtes ici » disparaît sans que rien ne casse.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(navBascule().querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    expect(navBascule().querySelector('[aria-selected]')).toBeNull()
  })

  it('l icône suit l axe de SON segment (accord href/icône non représentable)', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const [territoire, espece] = segments()
    expect(territoire.querySelector('svg')?.getAttribute('class')).toContain('map-pin')
    expect(espece.querySelector('svg')?.getAttribute('class')).toContain('paw-print')
  })
})

describe('AxeSwitch — Label in Name, WCAG 2.5.3 (AC4, D4)', () => {
  it('tenant qui DIFFÉRENCIE : le nom accessible commence par le texte visible', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Catalogue espèces" />)
    const lien = within(navBascule()).getByRole('link')
    expect(lien).toHaveAccessibleName('Espèce — Catalogue espèces')
    // ⚠️ Le fait qui MORD : un `aria-label` qui ne contient pas le texte visible
    // casse la commande vocale (« clique sur Espèce » ne trouve plus la cible).
    // ⚠️ Le `expect(…).not.toBe('')` n'est PAS de la ceinture-bretelles : sans lui
    // l'assertion suivante est vacuellement vraie sur la régression même qu'elle
    // décrit — `"n'importe quoi".startsWith("")` vaut `true`, donc un retour à
    // l'icône muette (texte visible vide) la laisserait VERTE.
    const texteVisible = lien.textContent!.trim()
    expect(texteVisible).not.toBe('')
    expect(lien.getAttribute('aria-label')!.startsWith(texteVisible)).toBe(true)
  })

  it('tenant qui ne différencie PAS : AUCUN aria-label, le nom est le texte visible', () => {
    // « Espèce — Par espèce » serait la redondance annoncée deux fois que D7
    // proscrit depuis l'origine : ici on ne pose simplement pas l'attribut.
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Mon Observatoire" otherTitle="Mon Observatoire" />)
    const lien = within(navBascule()).getByRole('link')
    expect(lien).not.toHaveAttribute('aria-label')
    expect(lien).toHaveAccessibleName('Espèce')
  })

  it('titre d en face VIDE : pas d aria-label non plus (jamais de libellé vide)', () => {
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs" otherTitle="" />)
    expect(within(navBascule()).getByRole('link')).not.toHaveAttribute('aria-label')
  })

  it('titre d en face = le LIBELLÉ VISIBLE : pas d aria-label (« Espèce — Espèce »)', () => {
    // ⚠️ La SECONDE collision, celle que D7 ne pouvait pas voir : D7 ne connaissait
    // que le qualifieur parce qu'il ÉTAIT l'étiquette entière du lien. Depuis 25-6 le
    // préfixe est le libellé VISIBLE — un tenant qui titre sobrement son second monde
    // « Espèce » produit « Espèce — Espèce », la même redondance annoncée deux fois,
    // par l'autre porte. Ne comparer qu'au qualifieur la laissait passer en silence.
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Territoire" otherTitle="Espèce" />)
    const lien = within(navBascule()).getByRole('link')
    expect(lien).not.toHaveAttribute('aria-label')
    expect(lien).toHaveAccessibleName('Espèce')
  })

  it('titre d en face en ESPACES : traité comme vide, pas comme un monde différencié', () => {
    // `otherTitle` truthy mais blanc produisait « Espèce —    » : un nom accessible
    // qui se termine sur du vide, et une différenciation annoncée qui n'existe pas.
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs" otherTitle="   " />)
    expect(within(navBascule()).getByRole('link')).not.toHaveAttribute('aria-label')
  })

  it('le segment COURANT n est pas étiqueté : il n est pas une cible d activation', () => {
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Catalogue espèces" />)
    expect(navBascule().querySelector('[aria-current="page"]')).not.toHaveAttribute('aria-label')
  })

  it('D7 — titres DISTINCTS : le libellé de destination est le titre de l’autre monde', () => {
    expect(libelleDestination('Obs Territoire', 'Catalogue espèces', 'espece')).toBe(
      'Catalogue espèces',
    )
  })

  it('D7 — titres ÉGAUX : bascule sur le qualifieur (comparaison de chaînes, pas le booléen admin)', () => {
    // Couvre GRATUITEMENT le tenant qui a coché « Différencier » puis saisi deux
    // fois le même texte — un test sur le booléen admin l'aurait manqué.
    expect(libelleDestination('Mon Observatoire', 'Mon Observatoire', 'espece')).toBe('Par espèce')
    expect(libelleDestination('Idem', 'Idem', 'territoire')).toBe('Par territoire')
  })

  it('D7 — titre d’en face vide : qualifieur (jamais de libellé vide)', () => {
    expect(libelleDestination('Obs', '', 'territoire')).toBe('Par territoire')
    // Un titre réduit à des espaces est TRUTHY : sans rognage il passait pour un
    // monde différencié et produisait un libellé blanc.
    expect(libelleDestination('Obs', '   ', 'territoire')).toBe('Par territoire')
    expect(libelleDestination('Obs', ' Obs ', 'territoire')).toBe('Par territoire')
  })

  it('libelleAxe rend la pastille, PAS le qualifieur de phrase (D4)', () => {
    // Deux besoins, deux fonctions : « Par espèce » se lit bien dans « Explorer Par
    // espèce » et mal sur une pastille de segmented.
    expect(libelleAxe('espece')).toBe('Espèce')
    expect(libelleAxe('territoire')).toBe('Territoire')
  })
})

describe('AxeSwitch — a11y : focus, cible tactile, décoration (AC7)', () => {
  it('le segment COURANT n est PAS focusable (pas un lien, pas un tabIndex)', () => {
    // ADR-25-01 : « reste de la nav pure ». Ni `<Link>` no-op (qui casserait le mode
    // strict E2E), ni `<button disabled>` (qui promettrait une action).
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const courant = navBascule().querySelector('[aria-current="page"]')!
    expect(courant.tagName).toBe('SPAN')
    expect(courant).not.toHaveAttribute('tabindex')
    expect(courant.querySelector('a')).toBeNull()
  })

  it('la cible tactile tient WCAG 2.5.8 (AA, 24 px) sur LES DEUX segments', () => {
    // ⚠️ `min-h-9` (36 px) et non `min-h-11` (44 px) : arbitrage de hauteur d'en-tête
    // documenté sur `PASTILLE`. WCAG **2.5.5 Enhanced (AAA, 44 px) est CÉDÉ** ; la
    // conformité restante est **2.5.8 Minimum (AA, 24×24)**, tenue avec de la marge.
    // Le seuil est ici la seule chose qui compte : 36 ≥ 24.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    for (const segment of segments()) {
      expect(segment.className).toContain('min-h-9')
      // Négatif de non-retour : `min-h-11` reviendrait sans bruit et regagnerait 38 px
      // de bandeau — invisible en jsdom, qui ne calcule aucune hauteur.
      expect(segment.className).not.toContain('min-h-11')
    }
  })

  it('le segment courant reste distinguable en CONTRASTE FORCÉ (Windows HCM)', () => {
    // ⚠️ En `forced-colors: active`, `background-color` ET `color` sont écrasés par le
    // système : les deux pastilles deviennent identiques et « vous êtes ici » ne
    // repose plus que sur `aria-current` — invisible pour un utilisateur HCM VOYANT.
    // L'outline survit à la substitution. Régression parfaitement silencieuse sinon.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(navBascule().querySelector('[aria-current="page"]')!.className).toContain(
      'forced-colors:outline',
    )
  })

  it('le lien a un anneau de focus visible (idiome partagé du projet)', () => {
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(within(navBascule()).getByRole('link').className).toContain(
      'focus-visible:ring-2',
    )
  })

  it('les icônes sont décoratives (aria-hidden), elles n entrent pas dans le nom accessible', () => {
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const svgs = navBascule().querySelectorAll('svg')
    expect(svgs).toHaveLength(2)
    for (const svg of svgs) {
      expect(svg).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('le landmark garde son étiquette EXACTE (helper E2E + landmark-unique)', () => {
    // Le helper `e2e/helpers/switch-world.ts` cible ce nom : le changer ici casse
    // 5 assertions E2E dans deux specs, et rien en unitaire hors ce test.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(screen.getByRole('navigation', { name: 'Changer de monde' })).toBeInTheDocument()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-7 (D1) — le rail s'empile VERTICALEMENT. Le défaut remonté par la revue
// du porteur : un rail horizontal d'environ 220 px MORDAIT le titre du bandeau.
//
// ⚠️ Le défaut était invisible à ces tests ET au navigateur automatisé : les deux
// accueils enveloppent tout dans un `overflow-hidden`, qui clippe sans jamais faire
// varier `scrollWidth`. C'est pourquoi ce bloc teste les MOYENS (les classes qui
// produisent l'empilement et l'égalité de largeur) et non un effet de layout que
// jsdom ne calcule pas. Le contrôle visuel reste l'oracle — mais il n'a pas de
// mémoire, et ces assertions si.
// ─────────────────────────────────────────────────────────────────────────────

describe('AxeSwitch — rail empilé, pastilles de largeur égale (25-7 / AC1)', () => {
  /** Le rail encastré — le parent commun des deux segments. */
  const rail = () => segments()[0].parentElement as HTMLElement

  it('le rail est en colonne EN LARGE (`lg:flex-col`), en ligne sous `lg`, et ne porte PLUS `flex-wrap`', () => {
    // ⚠️ Mise à jour CONSCIENTE — story backlog-mobile-1-accueils-deux-cadres, décision M1 du
    // porteur (2026-09-30) : sous `lg`, le rail est en LIGNE, sur la ligne 2 de l'en-tête étroit
    // des accueils. C'est le revirement daté de 25-7 / D1 pour la seule branche étroite ; le rail
    // reste empilé en large, où « on n'a pas la place » reste vrai. Un seul markup, CSS seul.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const tokens = rail().className.split(/\s+/)
    expect(tokens).toContain('lg:flex-col')
    expect(tokens).toContain('flex-row')
    expect(tokens, 'un `flex-col` nu empilerait aussi le rail étroit').not.toContain('flex-col')
    // ⚠️ `flex-wrap` n'a aucun sens en colonne : l'y laisser ne casserait rien
    // visuellement mais documenterait un filet WCAG 1.4.10 disparu — un piège pour
    // le prochain développeur, exactement ce que D1 interdit.
    expect(rail().className).not.toContain('flex-wrap')
  })

  it('`items-stretch` est ce qui égalise les largeurs — pas une mesure, pas un `w-full`', () => {
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(rail().className).toContain('items-stretch')
    // Sous `items-stretch`, un `w-full` sur les enfants est redondant : le poser
    // signalerait que l'auteur n'a pas compris d'où vient l'égalité, et masquerait sa
    // disparition le jour où `items-stretch` sauterait.
    for (const segment of segments()) {
      expect(segment.className).not.toMatch(/\bw-full\b/)
    }
  })

  it('les deux pastilles portent des classes de GABARIT identiques', () => {
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const [a, b] = segments()
    // On compare le gabarit, pas la peau : la pastille courante a un fond plein, ce
    // qui est l'objet même du segmented (ADR-25-01). Ce qui doit être identique,
    // c'est la boîte.
    for (const token of ['flex', 'items-center', 'justify-center', 'gap-1.5', 'px-3', 'min-h-9', 'rounded-full']) {
      expect(a.className).toContain(token)
      expect(b.className).toContain(token)
    }
  })

  it('`justify-center` centre le contenu de chaque pastille sur l\'axe médian du rail', () => {
    // Second revirement du porteur (2026-10-11) : le calage à gauche du 2026-10-06 alignait
    // les icônes en colonne mais laissait « Espèce », plus court, décentré sous « Territoire ».
    // Centrés, les deux contenus partagent le même axe vertical : c'est l'harmonie voulue.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    for (const segment of segments()) {
      expect(segment.className).toContain('justify-center')
      expect(segment.className).not.toContain('justify-start')
    }
  })

  it('la pastille du monde courant porte son icône et son libellé en blanc', () => {
    // Demande du porteur (2026-10-06) : blanc fixe, et non l'encre `--color-on-accent`
    // dérivée du contraste, qui donnait du noir sur l'accent orangé.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const courant = segments().find(s => s.getAttribute('aria-current') === 'page')!
    expect(courant.className.split(/\s+/)).toContain('text-white')
    expect(courant.className).not.toContain('text-(--color-on-accent)')
  })

  it('le rail EMPILÉ n’est plus une pilule (`lg:rounded-2xl`) ; en ligne, il l’est (D1, backlog-mobile-1)', () => {
    // Un rail vertical de ~78 px avec un rayon « pilule » donne des flancs en
    // demi-cercles de 39 px. En ligne (sous `lg`, 40 px de haut), la pilule redevient la
    // forme du rail — mise à jour consciente, story backlog-mobile-1 (M1).
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const tokens = rail().className.split(/\s+/)
    expect(tokens).toContain('lg:rounded-2xl')
    expect(tokens).toContain('rounded-full')
    expect(tokens, 'un `rounded-2xl` nu vaudrait aussi pour le rail en ligne').not.toContain('rounded-2xl')
    for (const segment of segments()) {
      expect(segment.className).toContain('rounded-full')
    }
  })

  it('NÉGATIF — aucune largeur en dur, aucun attribut `style`, aucune mesure JS', () => {
    // L'égalité de largeur doit venir du CSS seul (AC1). Une mesure JS
    // (`getBoundingClientRect` + `useState`) donnerait le même rendu, un flash au
    // premier paint, et une dette de re-mesure au changement de police.
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Catalogue espèces" />)
    for (const segment of segments()) {
      expect(segment).not.toHaveAttribute('style')
      expect(segment.className).not.toMatch(/\b(w|min-w|max-w)-\[/)
    }
    expect(navBascule()).not.toHaveAttribute('style')
    const src = sourceSansCommentaires()
    expect(src).not.toMatch(/getBoundingClientRect|offsetWidth|useLayoutEffect|useRef/)
  })

  it('le contrat de 25-6 est INTACT : un seul lien, un seul aria-current, prefetch conservé', () => {
    // ⚠️ AC1 est autant un négatif de NON-RÉGRESSION qu'un positif : D1 ne devait
    // toucher que le sens d'empilement et le rayon. Ce test est le résumé exécutable
    // de ce qui ne devait PAS bouger.
    mockPathname = '/territoires'
    render(<AxeSwitch currentTitle="Obs Territoire" otherTitle="Catalogue espèces" />)
    expect(within(navBascule()).getAllByRole('link')).toHaveLength(1)
    expect(navBascule().querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    expect(navBascule().querySelector('[aria-current="page"]')!.tagName).toBe('SPAN')
    expect(within(navBascule()).getByRole('link').getAttribute('data-prefetch')).toBe('true')
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    for (const segment of segments()) {
      expect(segment.className).toContain('min-h-9')
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Hauteur du bandeau d'accueil — le rail EMPILÉ de 25-7 avait fait passer la card
// d'en-tête de 134 px à 172 px sur les DEUX mondes (mesuré au navigateur, 1512 px :
// contenu utile 62 px dicté par le logo, contre 100 px dictés par le rail).
//
// ⚠️ Cette régression est structurellement INVISIBLE à ces tests : jsdom ne calcule
// aucune hauteur, `getBoundingClientRect` y rend des zéros. On teste donc les TROIS
// LEVIERS qui, ensemble, ramènent la contribution du rail à 62 px — et rien d'autre
// ne les retient. Retirer un seul des trois rend les 38 px sans qu'aucune suite ne
// rougisse ; l'oracle est le navigateur, mais lui n'a pas de mémoire.
//
//   1. `min-h-9`   sur les pastilles   → 2×36 = 72 px          (cf. bloc a11y ci-dessus)
//   2. `p-0.5` + `gap-0.5` sur le rail → +2+2+2 = 78 px au total
//   3. `-my-2`     sur le `<nav>`      → contribution 78−16 = 62 px
// ─────────────────────────────────────────────────────────────────────────────

describe('AxeSwitch — hauteur de bandeau restaurée (134 px, parité avec l’avant-25-7)', () => {
  const rail = () => segments()[0].parentElement as HTMLElement

  it('le `<nav>` porte la marge négative qui lui fait mordre le padding d’`AxeBanner` — EN LARGE', () => {
    // C'est la « marge plus petite que le reste » : le rail garde 4 px de marge
    // propre là où le titre et le logo en ont 12 (`p-3`). Sans ce `-my-2`, la card
    // reprend 16 px.
    // ⚠️ `lg:-my-2` depuis backlog-mobile-1 (mise à jour consciente, M1) : sous `lg`, le rail
    // est en ligne (40 px) dans une ligne d'en-tête qui porte sa hauteur (`h-11`) ; une marge
    // négative l'y ferait déborder, et il n'y a plus de padding à mordre.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    const tokens = navBascule().className.split(/\s+/)
    expect(tokens).toContain('lg:-my-2')
    expect(tokens, 'un `-my-2` nu déborderait de la ligne 2 de l’en-tête étroit').not.toContain('-my-2')
  })

  it('le rail est SERRÉ (`p-0.5`/`gap-0.5`) et n’est jamais revenu à `p-1`/`gap-1`', () => {
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(rail().className).toContain('p-0.5')
    expect(rail().className).toContain('gap-0.5')
    // ⚠️ Négatifs sur des tokens EXACTS (`\b…\b`) : `toContain('p-1')` matcherait
    // `p-1.5` comme `p-0.5`… non — mais `gap-1` est bel et bien un préfixe de
    // `gap-1.5`, et un `toContain` naïf passerait au vert sur le mauvais rail.
    expect(rail().className).not.toMatch(/(^|\s)p-1(\s|$)/)
    expect(rail().className).not.toMatch(/(^|\s)gap-1(\s|$)/)
  })

  it('NÉGATIF — aucun `p-0` : le rail encastré doit rester VISIBLE derrière les pastilles', () => {
    // À `p-0` les pastilles recouvrent le rail : le fond `bg-white/50` de D2 est
    // toujours là, simplement masqué — la seule perte est visuelle, donc muette.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect(rail().className).not.toMatch(/(^|\s)p-0(\s|$)/)
  })
})

describe('AxeSwitch — vestige `shadow-inner` (à ne PAS corriger au passage)', () => {
  it('le rail porte toujours `shadow-inner`, jumeau de celui de ScopeSegmented', () => {
    // ⚠️ Classe Tailwind v3 qui n'émet AUCUN CSS en v4 (renommée `inset-shadow-*`).
    // Conservée sciemment : c'est le rendu SANS creux qui a été validé au contrôle
    // visuel, et la corriger ici seule ferait diverger ce rail de son jumeau. Dette
    // consignée, à traiter sur les deux call-sites d'un coup — pas en passant.
    render(<AxeSwitch currentTitle="A" otherTitle="B" />)
    expect((segments()[0].parentElement as HTMLElement).className).toContain('shadow-inner')
  })
})
