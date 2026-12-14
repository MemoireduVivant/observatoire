// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `<FichePromotedChartCard>` — garde-fou de l'INVARIANT HAUTEUR (régression 16-11)
 * + dimensionnement responsive dérivé du territoire (story prep-postepic16-2) + CHIP
 * « entonnoir » par carte (story prep-postepic16-5, P7).
 *
 * Contexte : les présentations promues (16-5/16-6) rendent des `Responsive*` Nivo qui
 * exigent un parent de HAUTEUR FIXE mesurable. Une régression avait posé `flex-1 min-h-0`
 * sur le conteneur (flex-basis:0% écrase la hauteur dans un flex-column de hauteur
 * indéfinie) → collapse à ~0px → tous les charts s'affichaient en cartes BLANCHES.
 *
 * Depuis prep-postepic16-2, la hauteur n'est plus un px PLAT (`FICHE_PROMOTED_HEIGHT`) mais
 * un couple responsive `{base, sm}` dérivé du territoire (`fichePromotedHeight`).
 *
 * Depuis prep-postepic16-5, la carte lit le store fiche isolé (`useFicheFilters`) pour poser
 * un chip par carte FILTRABLE → ces tests sont désormais montés sous `<FicheStoreProvider>`
 * (le composant THROW sinon, par construction du store isolé AD1/CS4). Mises à jour de tests
 * FICHE autorisées (vs non-régression territoire).
 *
 * ⚠️ jsdom NE CALCULE PAS le layout flex : ce test ne mesure pas la hauteur rendue (c'est le
 * rôle du E2E `e2e/fiches-especes/chart-non-collapsed.spec.ts`, `offsetHeight > 0`).
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { ReactNode } from 'react'
import FichePromotedChartCard from '../FichePromotedChartCard'
import { fichePromotedHeight } from '@/lib/chartHeights'
import { NON_FILTRE_ARIA } from '@/lib/fiches/ficheDegradeMessages'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'

/** Monte la carte sous un store fiche isolé (filtres/rows injectables pour les cas chip). */
function renderCard(
  ui: ReactNode,
  opts: { filters?: FicheFilterState; rows?: TerritoireBreakdownRow[]; visuConfig?: AdminVisuConfig } = {},
) {
  return render(
    <FicheStoreProvider
      filters={opts.filters ?? { temporal: null, geographic: null, annee: null }}
      rows={opts.rows ?? []}
      // ⚠️ La décoration DOIT passer par le provider : il en est l'écrivain unique et il
      // remet à zéro quand `visuConfig` est absent. Un test qui poserait la décoration
      // directement sur le module serait écrasé par ce reset — et passerait quand même,
      // en observant le défaut au lieu de l'override.
      visuConfig={opts.visuConfig}
    >
      {ui}
    </FicheStoreProvider>,
  )
}

const row = (code_zone: string, nom_zone: string): TerritoireBreakdownRow =>
  ({ code_zone, nom_zone } as TerritoireBreakdownRow)

describe('FichePromotedChartCard — hauteur responsive dérivée + invariant anti-collapse', () => {
  it('pose les variables CSS de hauteur (base+sm) en style inline', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-phenologie')
    const { base, sm } = fichePromotedHeight('phenologie')
    // phenologie ∉ REF territoire → filet {360,360}
    expect(base).toBe(360)
    expect(sm).toBe(360)
    expect(container.style.getPropertyValue('--fh-base')).toBe('360px')
    expect(container.style.getPropertyValue('--fh-sm')).toBe('360px')
  })

  it('la hauteur calendarObs applique l\'override fiche (720/760 : surplus barre de nav 16-3)', () => {
    renderCard(
      <FichePromotedChartCard statKey="calendarObs" title="Calendrier">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-calendarObs')
    const { base, sm } = fichePromotedHeight('calendarObs')
    expect(base).toBe(720)
    expect(sm).toBe(760)
    expect(container.style.getPropertyValue('--fh-base')).toBe('720px')
    expect(container.style.getPropertyValue('--fh-sm')).toBe('760px')
    // gagne le responsive vertical que le px plat perdait
    expect(base).not.toBe(sm)
  })

  it('porte la classe de hauteur responsive CONSTANTE (Tailwind-safe, scannable)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const className = screen.getByTestId('fiche-chart-phenologie').className
    expect(className).toContain('[height:var(--fh-base)]')
    expect(className).toContain('sm:[height:var(--fh-sm)]')
  })

  it('clé inconnue → filet {360,360} (jamais 0 ni absente)', () => {
    renderCard(
      <FichePromotedChartCard statKey="cleInconnue" title="X">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-cleInconnue')
    expect(container.style.getPropertyValue('--fh-base')).toBe('360px')
    expect(container.style.getPropertyValue('--fh-sm')).toBe('360px')
  })

  it('NE réintroduit JAMAIS `flex-1`/`min-h-0` sur le conteneur (cause-racine du collapse)', () => {
    renderCard(
      <FichePromotedChartCard statKey="listesRouges" title="Listes rouges">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-listesRouges')
    expect(container.className).not.toMatch(/\bflex-1\b/)
    expect(container.className).not.toMatch(/\bmin-h-0\b/)
    expect(container.className).toMatch(/\bshrink-0\b/)
  })

  /**
   * Story 28-1.3 — CLIQUET DE CLASSE sur l'en-tête de carte.
   *
   * ⚠️ **Ce que ce cas NE prouve PAS** : que l'en-tête passe réellement à la ligne. jsdom
   * n'applique AUCUN CSS (fait M17 de l'Epic 28) — `flex-wrap` y est une chaîne, pas un
   * comportement. La preuve du remède est ailleurs, et à deux endroits : la mesure locale
   * contre la base réelle (AC3, chiffres dans le journal de la story) et la spec
   * `e2e/mobile/debordement-fiche-espece-28-1-3.spec.ts`.
   *
   * ⚠️ **Pourquoi il existe quand même** : le remède EST une classe, et une classe se retire
   * sans bruit — aucun test ne rougit, aucun type ne bronche, la page se rend, et le
   * débordement de 9 px hors viewport revient. C'est très exactement le précédent nommé par
   * 28-1.2 (« la seule classe visuelle que rien ne gardait »).
   *
   * ⛔ Les deux assertions négatives ne sont pas décoratives : `min-w-0` ANNULE `flex-wrap`
   * (mesuré en 28-1.2/F3) et serait posé « par prudence » ; retirer `shrink-0` du groupe droit
   * déplacerait le débordement À L'INTÉRIEUR du groupe (`whitespace-nowrap` de `InfoPill`),
   * c'est-à-dire hors de la carte, sans que le conteneur passe jamais à la ligne.
   *
   * ⛔ **Les motifs POSITIFS sont ancrés sur les frontières de CLASSE (`(^|\s)…(\s|$)`), jamais
   * sur `\b` — et c'est le seul détail de ce cas qui décide s'il sert à quelque chose.** Relevé
   * en revue adverse le 2026-09-05 : `\b` traite `:` et `-` comme des non-mots, donc
   * `/\bflex-wrap\b/` est VERT sur `sm:flex-wrap`, `max-sm:flex-wrap` et `lg:flex-wrap`.
   * Autrement dit le cliquet acceptait très exactement le remède GATÉ que la story interdit
   * (D3/R1 : le remède est FLUIDE, sans aucun préfixe de gabarit) et que sa propre spec E2E
   * nomme comme la régression à empêcher. Et rien d'autre ne l'aurait vu : la garde G2
   * (`gabaritsCablage.test.ts`) n'interdit que `md:`, `sm:` étant un gabarit LÉGAL du produit,
   * et la spec E2E est verte en CI par construction (F5). Les trois filets laissaient passer la
   * même mutation. Les motifs NÉGATIFS gardent `\b` DÉLIBÉRÉMENT : là, la permissivité joue dans
   * le bon sens (elle attrape aussi `md:min-w-0`).
   *
   * ⚠️ **Mis à jour par backlog-smartphone-12 (AC9), sans rien céder de 28-1.3.** Le `h3` n'est
   * plus enfant direct de l'en-tête : il vit dans une LIGNE DE TITRE avec le contrôle de drill,
   * pour que ce contrôle puisse passer sous le titre sous 640 px (la ligne y devient
   * `display: contents`) sans quitter sa place au-delà. L'en-tête garde ses DEUX enfants (la
   * ligne de titre, le groupe droit) et c'est sur eux que portent les assertions. L'en-tête est
   * désormais repéré par `data-entete-stat`, que la règle de `globals.css` lit aussi.
   */
  it('28-1.3 — l\'en-tête porte `flex-wrap` NU, jamais `min-w-0` ; le groupe droit garde `shrink-0`', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    // L'en-tête est l'ancêtre `data-entete-stat` du `h3` : un attribut, jamais une classe
    // recopiée (que les stories modifient précisément).
    const h3 = screen.getByRole('heading', { name: 'Phénologie' })
    const entete = h3.closest('[data-entete-stat]') as HTMLElement | null
    expect(entete, "le `h3` vit dans l'en-tête `data-entete-stat`").not.toBeNull()
    expect(h3.parentElement!.parentElement, 'le `h3` est dans la ligne de titre, enfant de l\'en-tête').toBe(entete)
    expect(entete!.className, 'la classe du remède doit être NUE (un préfixe de gabarit la gaterait)').toMatch(
      /(^|\s)flex-wrap(\s|$)/,
    )
    expect(entete!.className).not.toMatch(/\bmin-w-0\b/)

    // ⛔ L'interdit de F7 porte sur le `h3`, PAS sur l'en-tête : c'est LÀ que `min-w-0` serait
    // posé « par prudence » (c'est l'enfant qu'on veut empêcher de pousser son conteneur), et
    // c'est là qu'il annulerait le passage à la ligne en ramenant la troncature — sans ellipse
    // déclarée nulle part dans cet en-tête, donc un titre coupé net. L'assertion sur le seul
    // en-tête gardait la classe là où elle est inoffensive et taisait le site qui compte.
    expect(h3.className, '`min-w-0` sur le `h3` ANNULE `flex-wrap` (28-1.2/F3)').not.toMatch(/\bmin-w-0\b/)

    // Le groupe droit est le SECOND enfant de l'en-tête (la ligne de titre est la première) : cet
    // en-tête n'a que deux enfants, et c'est ce qui rend la cause du débordement lisible en une phrase.
    expect(entete!.children.length, "l'en-tête a exactement deux enfants : la ligne de titre et le groupe droit").toBe(2)
    expect(entete!.children[0]).toBe(h3.parentElement)
    const groupe = entete!.children[1] as HTMLElement
    expect(groupe.className, '`shrink-0` doit être NU sur le groupe droit (D2)').toMatch(/(^|\s)shrink-0(\s|$)/)
    expect(groupe.className).not.toMatch(/\bflex-wrap\b/)
  })

  /**
   * Story 28-1.3 — ANTI-TAUTOLOGIE du cliquet ci-dessus : le motif MORD-IL RÉELLEMENT ?
   *
   * Un cliquet de classe ne vaut que par la mutation qu'il refuse. Celui-ci a été écrit une
   * première fois avec `\b`, ce qui le rendait vert sur `max-sm:flex-wrap` — c'est-à-dire sur
   * le remède gaté que toute la story existe pour interdire. Ce cas fige le motif LUI-MÊME,
   * sur les silhouettes réelles, pour que le prochain qui « simplifie » la regex le sache.
   */
  it('28-1.3 — le motif du cliquet refuse un `flex-wrap` GATÉ par un préfixe de gabarit', () => {
    const motifNu = /(^|\s)flex-wrap(\s|$)/
    expect(motifNu.test('flex flex-wrap items-center justify-between gap-2 mb-3')).toBe(true)
    expect(motifNu.test('flex-wrap items-center')).toBe(true)
    expect(motifNu.test('flex items-center flex-wrap')).toBe(true)
    // Les quatre silhouettes qui passaient AVANT correction, et qui gateraient le remède :
    expect(motifNu.test('flex sm:flex-wrap items-center')).toBe(false)
    expect(motifNu.test('flex max-sm:flex-wrap items-center')).toBe(false)
    expect(motifNu.test('flex md:flex-wrap items-center')).toBe(false)
    expect(motifNu.test('flex lg:flex-wrap items-center')).toBe(false)
    // Et le retrait pur et simple du remède reste refusé.
    expect(motifNu.test('flex items-center justify-between gap-2 mb-3')).toBe(false)
    expect(motifNu.test('flex flex-nowrap items-center')).toBe(false)
  })

  /**
   * Story backlog-smartphone-12 (D1, D3, D4, AC4, AC7, AC8). jsdom n'applique aucun CSS : ces cas
   * gardent le CÂBLAGE que lit la règle de `globals.css` (attributs, classes de taille, place du
   * drill). Le rendu (8 px, rangée absente, titre à 18 px) est prouvé par
   * `e2e/mobile/stats-sans-cadre-backlog-smartphone-12.spec.ts`.
   */
  it('smartphone-12 — la carte porte `data-cadre-stat` sur son nœud `.modern-card`, le même', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const carte = screen.getByTestId('fiche-card-phenologie')
    expect(carte.hasAttribute('data-cadre-stat')).toBe(true)
    expect(carte.className).toMatch(/(^|\s)modern-card(\s|$)/)
  })

  it('smartphone-12 — titre en `text-lg` sous 640, `sm:text-xl` au-delà (AC7)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const h3 = screen.getByRole('heading', { name: 'Phénologie' })
    expect(h3.className).toMatch(/(^|\s)text-lg(\s|$)/)
    expect(h3.className).toMatch(/(^|\s)sm:text-xl(\s|$)/)
    expect(h3.className, 'un `text-xl` nu annulerait la taille réduite').not.toMatch(/(^|\s)text-xl(\s|$)/)
  })

  it('smartphone-12 — le contrôle de drill est HORS du `h3`, après le saut de rangée (D4)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie" drillPilule={<button type="button">← Insectes</button>}>
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const h3 = screen.getByRole('heading', { name: 'Phénologie' })
    const drill = screen.getByRole('button', { name: '← Insectes' })
    expect(h3.contains(drill), 'dans le `h3`, il ne pourrait pas passer sous le titre').toBe(false)
    const ligne = h3.parentElement!
    expect(ligne.contains(drill), 'il reste dans la ligne de titre : à côté du titre au-delà de 640').toBe(true)
    const saut = ligne.querySelector('[data-saut-rangee]')!
    expect(saut, 'le saut de rangée suit le `h3`').not.toBeNull()
    expect(saut.compareDocumentPosition(drill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Caché par défaut : seule la règle sous 640 l'affiche, et seulement s'il a un membre.
    expect(saut.className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(saut.getAttribute('aria-hidden')).toBe('true')
  })

  it('smartphone-12 — sans drill, rien ne suit le saut de rangée dans la ligne de titre (AC8)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const saut = screen.getByRole('heading', { name: 'Phénologie' }).parentElement!.querySelector('[data-saut-rangee]')!
    expect(saut.nextElementSibling, 'un frère après le saut ouvrirait la rangée').toBeNull()
    // Sans pastille ni entonnoir, le groupe droit n'a aucun enfant autre que le menu.
    const groupe = saut.closest('[data-entete-stat]')!.querySelector('[data-groupe-stat]')!
    expect(groupe.querySelectorAll(':scope > :not([data-menu-stat])')).toHaveLength(0)
  })

  it('smartphone-12 — le slot `actions` est marqué `data-menu-stat` (exclu des membres de la rangée)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie" actions={<button type="button">Menu</button>}>
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const menu = screen.getByRole('button', { name: 'Menu' }).parentElement!
    expect(menu.hasAttribute('data-menu-stat')).toBe(true)
    expect(menu.parentElement!.hasAttribute('data-groupe-stat')).toBe(true)
    expect(menu.parentElement!.querySelectorAll(':scope > :not([data-menu-stat])')).toHaveLength(0)
  })

  it('rend le titre et les enfants (cadrage nominal)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>contenu-chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.getByRole('heading', { name: 'Phénologie' })).toBeInTheDocument()
    expect(screen.getByText('contenu-chart')).toBeInTheDocument()
  })

  // ── Parité visuelle TERRITOIRE (P2) : icône lucide + text-gradient (A.1/A.9) ──

  it('clé promue connue (phenologie) → icône lucide + span text-gradient (style territoire)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const heading = screen.getByRole('heading', { name: 'Phénologie' })
    // icône lucide rendue (svg, masquée aria) — parité ZoneDashboards.
    expect(heading.querySelector('svg')).toBeInTheDocument()
    // titre raconté via le dégradé territoire (pas un simple text-base).
    const gradient = heading.querySelector('.text-gradient')
    expect(gradient).not.toBeNull()
    expect(gradient).toHaveTextContent('Phénologie')
  })

  it('clé sans icône au registre → titre text-gradient seul, aucun svg dans le titre', () => {
    renderCard(
      <FichePromotedChartCard statKey="cleSansIcone" title="X">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const heading = screen.getByRole('heading', { name: 'X' })
    expect(heading.querySelector('.text-gradient')).not.toBeNull()
    expect(heading.querySelector('svg')).toBeNull()
  })

  // ── Overrides admin de décoration (story backlog-admin-parite-personnaliser-icone-titre)
  //    + garde-fous issus de la revue adversariale ────────────────────────────────────────
  describe('override admin d\'icône — cascade et garde-fous', () => {
    /** Rend `phenologie` et retourne le svg d'icône du titre (ou `null`). */
    const carte = (visuConfig?: AdminVisuConfig, nom = 'Phénologie') => {
      renderCard(
        <FichePromotedChartCard statKey="phenologie" title="Phénologie">
          <div>chart</div>
        </FichePromotedChartCard>,
        { visuConfig },
      )
      return screen.getByRole('heading', { name: nom }).querySelector('svg')
    }

    it('un override VALIDE remplace l\'icône du défaut (classe lucide distincte)', () => {
      const nue = carte()?.getAttribute('class')
      cleanup()
      const overridee = carte({ icone: { phenologie: 'ShieldAlert' } })?.getAttribute('class')
      expect(nue).toBeTruthy()
      expect(overridee).toBeTruthy()
      expect(overridee).not.toBe(nue)
    })

    it('un override NON RÉSOLUBLE retombe sur le défaut au lieu de faire disparaître l\'icône', () => {
      // La LECTURE d'`admin_config` ne passe par aucun Zod : une icône retirée un jour de la
      // whitelist, ou une valeur écrite en psql, arrive telle quelle jusqu'ici.
      const nue = carte()?.getAttribute('class')
      cleanup()
      expect(carte({ icone: { phenologie: 'IconeQuiNExistePas' } })?.getAttribute('class')).toBe(nue)
    })

    it('un override d\'icône NE CHANGE PAS la couleur du défaut', () => {
      // « Cliquer l'icône héritée pour la figer » (D21) est présenté comme neutre : il ne
      // doit donc pas repeindre la carte publique en couleur d'accent.
      const couleurNue = carte()?.getAttribute('color')
      cleanup()
      expect(carte({ icone: { phenologie: 'ShieldAlert' } })?.getAttribute('color')).toBe(couleurNue)
    })

    it('l\'override `titre_alt` coiffe la carte', () => {
      carte({ titre_alt: { phenologie: 'Saisonnalité' } }, 'Saisonnalité')
      expect(screen.getByRole('heading', { name: 'Saisonnalité' })).toBeInTheDocument()
    })
  })
})

// ── Chip « entonnoir » par carte (story prep-postepic16-5, P7) ──
describe('FichePromotedChartCard — chip entonnoir par carte (P7)', () => {
  const ROWS = [row('80001', 'Abbeville'), row('80002', 'Amiens')]

  it('carte filtrable + filtre lieu actif ⇒ chip avec compteur 1', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: null }, rows: ROWS },
    )
    // ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) — le libellé ne porte
    // PLUS de préfixe verbe : les deux (« Filtré · » / « Mis en évidence · ») ont été retirés du
    // rendu. La nature de la réaction reste calculée dans le TYPE, elle n'est plus dite.
    expect(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')).not.toBeNull()
    // le nom de territoire est résolu depuis rows
    expect(screen.getByText('Abbeville')).toBeInTheDocument()
  })

  it('lieu + année actifs ⇒ compteur 2', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: { min: 2000, max: null } }, rows: ROWS },
    )
    // le badge porte le compteur (2 lignes : Lieu + Année)
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('clic × du lieu ⇒ vide le SEUL axe géographique (l’année reste)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: { min: 2000, max: null } }, rows: ROWS },
    )
    fireEvent.click(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')!)
    // le lieu disparaît, l’année subsiste → compteur retombe à 1 + plus de bouton Lieu
    expect(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Supprimer le filtre Période"]')).not.toBeNull()
  })

  it('clic × de l’année ⇒ vide l’axe année (le lieu reste)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: { min: 2000, max: 2010 } }, rows: ROWS },
    )
    fireEvent.click(container.querySelector('button[aria-label="Supprimer le filtre Période"]')!)
    expect(container.querySelector('button[aria-label="Supprimer le filtre Période"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')).not.toBeNull()
  })

  it('parité display-only : carte hors table (fiche.statutsDetail) ⇒ AUCUN chip même filtres actifs', () => {
    // story 18-15 — `waffleStatuts` n'est PLUS display-only ; story 18-54 — `funnelFraicheur` n'est PLUS
    // hors table ; story 18-59 — `calendarObs` n'est PLUS hors table (données réactives, chip 'parity').
    // RESTE hors FICHE_STAT_AXIS_NATURE : `fiche.statutsDetail` (liste intrinsèque) ⇒ `<FicheChipBadge>`
    // rend `null`. (`fiche.statutLr` tenait ce rôle jusqu'à son retrait le 2026-08-06.)
    const { container } = renderCard(
      <FichePromotedChartCard statKey="fiche.statutsDetail" title="Détail des statuts">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: [3], geographic: '80001', annee: { min: 2000, max: 2010 } }, rows: ROWS },
    )
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  it('story 18-59 : calendarObs (données réactives) ⇒ chip sur temporal/annee, PAS sur le lieu', () => {
    // Le calendrier rejoint FICHE_STAT_AXIS_NATURE (temporal/annee/anneeSelect/groupe/LR/réglo en `F`) :
    // un filtre mois OU année pose un chip retirable ; le LIEU n'affecte PAS le calendrier (cd_ref/rang-scopé).
    const { container } = renderCard(
      <FichePromotedChartCard statKey="calendarObs" title="Calendrier des observations">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: [3], geographic: '80001', annee: { min: 2000, max: 2010 } }, rows: ROWS },
    )
    // Mois + année réactifs ⇒ chips présents ; lieu non déclaré ⇒ pas de chip Lieu.
    expect(container.querySelector('button[aria-label="Supprimer le filtre Mois"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Supprimer le filtre Période"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')).toBeNull()
  })

  // ── story 18-15 §D — cube STATIQUE drillable : coexistChipWithHint RÉTABLIT le chip de drill ──
  it('story 18-15 : sankey/bump (unfilteredHint + coexistChipWithHint) ⇒ chip de drill rétabli', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="sankeyGroupesStatuts" title="Sankey" unfilteredHint coexistChipWithHint>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: null, annee: null, listeRouge: 'VU' }, rows: ROWS },
    )
    // le badge du drill listeRouge (surlignage) apparaît, retirable sur place.
    expect(container.querySelector('button[aria-label="Supprimer le filtre Liste rouge"]')).not.toBeNull()
  })

  it('story 18-15 : sans coexistChipWithHint, unfilteredHint SUPPRIME le chip (pas de chip menteur)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Waffle" unfilteredHint>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: null, annee: null, listeRouge: 'VU' }, rows: ROWS },
    )
    // carte non re-dérivée ⇒ pas de chip menteur (honnêteté maintenue).
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  // ── story backlog-pilule-etat-unique — RÉÉCRITURE de l'AC6 de 18-34, pas un patch ─────────
  //
  // ⚠️ L'AC6 de 18-34 est CONTREDIT, pas raffiné : il posait « pilule GRISÉE prioritaire sur le
  // chip ». La pilule grisée n'existe plus (D6) et `grainSkipped` NE PEINT PLUS RIEN (D3) — il ne
  // gate que le chip. Ce qui reste vrai de 18-34, et qui est testé ici, c'est la NEUTRALISATION
  // du chip : jamais de chip actif-mais-inerte sur une carte qui ne peut pas re-dériver.
  it('grainSkipped ⇒ chip SUPPRIMÉ, et AUCUNE pilule peinte par ce seul drapeau (D3)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="observationsAnnuelles" title="Observations annuelles" grainSkipped>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: null }, rows: ROWS },
    )
    // malgré un axe actif (lieu), AUCUN chip menteur n'est rendu en mode dégradé.
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
    // `grainSkipped` a perdu son rôle d'AFFICHAGE : seule `etatPilule` peint.
    expect(screen.queryByTestId('non-filtre-observationsAnnuelles')).toBeNull()
  })

  it('grainSkipped + coexistChipWithHint ⇒ le chip de drill n\'est PAS rétabli (18-34 conservé)', () => {
    renderCard(
      <FichePromotedChartCard statKey="richesseAnnuelle" title="Richesse annuelle" grainSkipped unfilteredHint coexistChipWithHint>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: null }, rows: ROWS },
    )
    expect(screen.queryByRole('button', { name: /^Supprimer le filtre/ })).toBeNull()
  })

  it('etatPilule + grainSkipped ⇒ EXACTEMENT UNE pilule d\'état, jamais deux (AC2/D4)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard
        statKey="richesseAnnuelle"
        title="Richesse annuelle"
        etatPilule="nonFiltre"
        grainSkipped
        unfilteredHint
        coexistChipWithHint
      >
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: null }, rows: ROWS },
    )
    // Le cas EXACT qui produisait la double pilule avant cette story (`readOnlyReason` +
    // `grainSkipped` simultanés) : une seule pilule survit, et le chip reste supprimé.
    expect(screen.getAllByTestId(/^non-filtre-/)).toHaveLength(1)
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  it('story 18-15 : heatmapGroupe ⇒ chip « Groupe » (axe groupe, de nature surlignage)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="heatmapGroupe" title="Saisonnalité par groupe">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: null, annee: null, groupe: ['Oiseaux'] }, rows: ROWS },
    )
    expect(container.querySelector('button[aria-label="Supprimer le filtre Groupe"]')).not.toBeNull()
    expect(screen.getByText('Oiseaux')).toBeInTheDocument()
  })

  it('story 18-4 : listesRouges RE-DÉRIVÉE ⇒ chip « Liste rouge » sur filtre grain-ligne actif', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="listesRouges" title="Listes rouges">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: null, annee: null, listeRouge: 'VU' }, rows: ROWS },
    )
    // le chip apparaît (axe listeRouge déclaré affectant 18-4, nature filtre) avec le libellé LR
    // humain, casse minuscule unifiée sur les deux mondes (D1/AC2). Aucun préfixe verbe (D6).
    expect(container.querySelector('button[aria-label="Supprimer le filtre Liste rouge"]')).not.toBeNull()
    // `backlog-statuts-s2`, AC5 — le chip dit sa portée. « Vulnérable » seul serait un chip qui
    // ment dès qu'un tenant expose plusieurs Listes Rouges.
    expect(screen.getByText('Vulnérable · toutes portées')).toBeInTheDocument()
  })

  it('non filtrable (matière absente) ⇒ AUCUN chip même si un filtre est posé (pas de re-dérivation)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie" filterable={false}>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: { min: 2000, max: null } }, rows: ROWS },
    )
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  it('story 18-8 : mois actif sur carte phéno ⇒ chip « Mois » (axe surligné, retirable)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: [6], geographic: null, annee: null }, rows: ROWS },
    )
    // INVERSION 18-4 : le mois (surlignage) est désormais EXPOSÉ et retirable sur place.
    expect(container.querySelector('button[aria-label="Supprimer le filtre Mois"]')).not.toBeNull()
    expect(screen.getByText('Juin')).toBeInTheDocument()
  })

  it('story 18-8 : compteur = SOMME filtre + surlignage (lieu + mois sur phéno ⇒ 2)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: [6], geographic: '80001', annee: null }, rows: ROWS },
    )
    // 1 filtre re-dérivant (Lieu) + 1 surlignage (Mois) ⇒ la pastille affiche 2.
    expect(screen.getByText('2')).toBeInTheDocument()
  })
})

// ── Suppression du chip sur carte non re-dérivée (story prep-postepic16-6 ; étiquette retirée 2026-06-21) ──
describe('FichePromotedChartCard — unfilteredHint supprime le chip « entonnoir »', () => {
  it('unfilteredHint + filtrable + filtre actif ⇒ AUCUN chip (la carte ne re-dérive pas)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="calendarObs" title="Calendrier" unfilteredHint>
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: [6], geographic: '80001', annee: null }, rows: [row('80001', 'Abbeville')] },
    )
    // un chip mentirait sur un cross-filtre inopérant ⇒ supprimé.
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  it('sans unfilteredHint + filtre actif ⇒ chip PRÉSENT (carte re-dérivée normale)', () => {
    const { container } = renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
      { filters: { temporal: null, geographic: '80001', annee: null }, rows: [row('80001', 'Abbeville')] },
    )
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).not.toBeNull()
  })
})

/** La pilule elle-même (`InfoPill`), sous le conteneur porteur du `data-testid`. */
function pilule(conteneur: HTMLElement): HTMLElement {
  const el = conteneur.querySelector('[aria-label]')
  if (!el) throw new Error('conteneur de pilule sans InfoPill à l\'intérieur')
  return el as HTMLElement
}

// ── Pilule d'état UNIQUE « Non filtré » (story backlog-pilule-etat-unique, AC6/AC7/AC8) ──
//
// ⚠️ Le libellé survivant est « Non filtré », PAS « Lecture seule » (D1). Un clic mort
// s'auto-corrige en une seconde ; un CHIFFRE NON FILTRÉ LU COMME FILTRÉ produit une conclusion
// fausse — un naturaliste recopie un nombre d'espèces dans un rapport. Le libellé porte donc le
// message SORTANT (l'état de la donnée), pas l'entrant (l'interaction perdue).
describe('FichePromotedChartCard — pilule d\'état unique (etatPilule)', () => {
  it('etatPilule="nonFiltre" ⇒ pilule « Non filtré », a11y porteuse même libellé masqué < sm (AC6)', () => {
    renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Waffle" filterable={false} etatPilule="nonFiltre">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    // ⚠️ Ancrage par testid + comparaison d'ATTRIBUT BRUT : `getByLabelText` normalise les
    // espaces, or le seuil « 60 000 » est formaté fr-FR avec une espace insécable étroite —
    // la query et le DOM ne seraient jamais égaux, et l'assertion mentirait dans les deux sens.
    const badge = pilule(screen.getByTestId('non-filtre-waffleStatuts'))
    expect(badge.getAttribute('aria-label')).toBe(NON_FILTRE_ARIA)
    expect(badge).toHaveTextContent('Non filtré')
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // ⚠️ LA CONSÉQUENCE D'ABORD, LE SEUIL ENSUITE : la 1ʳᵉ phrase dit ce qui est faux dans ce que
    // l'utilisateur lit, la 2ᵈᵉ prouve qu'il y a une RÈGLE et non une panne. L'ordre n'est pas
    // cosmétique — l'inverser remet le message d'infrastructure devant le message de lecture.
    const titre = badge.getAttribute('title') ?? ''
    // `60.?000` et pas `'60 000'` : le séparateur fr-FR est une espace insécable étroite.
    const posSeuil = titre.search(/60.?000/)
    const posConsequence = titre.indexOf('ne tient pas compte des filtres actifs')
    // ⚠️ Les DEUX présences sont assertées AVANT l'ordre — sans ça, la suppression pure et simple
    // de la phrase de conséquence rendrait `indexOf` = -1, donc « avant le seuil », donc VERTE :
    // le test aurait laissé disparaître en silence la phrase qui porte tout le sens de la story.
    expect(posSeuil).toBeGreaterThan(-1)
    expect(posConsequence).toBeGreaterThan(-1)
    expect(posConsequence).toBeLessThan(posSeuil)
  })

  it('AC7 — style accent unique : ni gris, ni `cursor-not-allowed` (D6)', () => {
    renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Waffle" etatPilule="nonFiltre">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const badge = pilule(screen.getByTestId('non-filtre-waffleStatuts'))
    expect(badge.className).not.toMatch(/cursor-not-allowed/)
    expect(badge.className).not.toMatch(/text-gray-400|border-gray-300/)
    expect(badge.getAttribute('style') ?? '').toMatch(/--color-accent/)
  })

  it('etatPilule=null (défaut) ⇒ AUCUNE pilule d\'état', () => {
    renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Waffle">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.queryByTestId('non-filtre-waffleStatuts')).toBeNull()
    // ⚠️ On assère l'absence du LIBELLÉ COURANT, pas de l'ancien : `/lecture seule/i` était
    // devenu tautologique (plus aucun composant de `src/**` n'émet cet `aria-label`), donc vert
    // pour toujours et sans sujet. Une assertion d'absence n'a de valeur que si le motif visé est
    // celui que le code produirait en cas de régression.
    expect(screen.queryByLabelText(NON_FILTRE_ARIA)).not.toBeInTheDocument()
  })

  it('la pilule reste CONCISE : pas de re-copie du paragraphe de la notice globale (AC3 18-16)', () => {
    renderCard(
      <FichePromotedChartCard statKey="bumpStatutsLR" title="Bump" filterable={false} etatPilule="nonFiltre" unfilteredHint coexistChipWithHint>
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(pilule(screen.getByTestId('non-filtre-bumpStatutsLR')).getAttribute('aria-label')).toBe(
      NON_FILTRE_ARIA,
    )
    expect(screen.queryByText(/croisement par lieu ou par mois/i)).not.toBeInTheDocument()
  })
})

describe('FichePromotedChartCard — pastille « année partielle » (story 18-29, P16/AC6)', () => {
  it('T11 — partialYear=<année> ⇒ pastille InfoPill « {année} : année partielle » rendue', () => {
    renderCard(
      <FichePromotedChartCard statKey="observationsAnnuelles" title="Observations annuelles" partialYear={2026}>
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    // Le libellé visible (masqué < sm mais présent dans le DOM) ET le title portent l'année.
    expect(screen.getByText('2026 : année partielle')).toBeInTheDocument()
    expect(screen.getByTitle('Inclut 2026 (année en cours, données partielles)')).toBeInTheDocument()
  })

  it('T11bis — partialYear=null ⇒ pas de pastille (cas flag décoché / rep hors axe année)', () => {
    renderCard(
      <FichePromotedChartCard statKey="observationsAnnuelles" title="Observations annuelles" partialYear={null}>
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.queryByText(/année partielle/i)).not.toBeInTheDocument()
  })

  it('T11ter — prop absente ⇒ pas de pastille (défaut)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.queryByText(/année partielle/i)).not.toBeInTheDocument()
  })
})

describe('FichePromotedChartCard — slot `actions` (story 19-2, AC16-18)', () => {
  it('rend le slot `actions` (ReactNode opaque) dans l\'en-tête', () => {
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        actions={<button data-testid="slot-actions">menu</button>}
      >
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.getByTestId('slot-actions')).toBeInTheDocument()
  })

  it('sans slot `actions`, le rendu est inchangé (aucun marqueur)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.queryByTestId('slot-actions')).not.toBeInTheDocument()
    // le conteneur de chart reste présent (slot dans l'en-tête, hors zone chart)
    expect(screen.getByTestId('fiche-chart-phenologie')).toBeInTheDocument()
  })

  it('INVARIANT HAUTEUR préservé avec un slot `actions` (vars `--fh-*` posées, slot hors zone chart)', () => {
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        actions={<span data-testid="slot-actions">…</span>}
      >
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-phenologie')
    expect(container.style.getPropertyValue('--fh-base')).toBe('360px')
    expect(container.style.getPropertyValue('--fh-sm')).toBe('360px')
    // le slot n'est PAS dans le conteneur de chart (il vit dans l'en-tête `shrink-0`)
    expect(container.querySelector('[data-testid="slot-actions"]')).toBeNull()
  })
})

// ── Conteneur relatif + ref + slot `overlay` de zone graphe (story 19-7, AC1-10/16) ──
describe('FichePromotedChartCard — conteneur relatif + ref + slot overlay (story 19-7)', () => {
  it('AC1/AC3 : la zone graphe porte `relative` (ancêtre d\'un overlay `absolute inset-0`) SANS `z-10`', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-phenologie')
    expect(container.className).toMatch(/\brelative\b/)
    // ⚠️ PAS de `z-10` sur la zone graphe : la vue tableau (19-3) rend `ChartDataTable`
    // (`absolute inset-0 z-10`) depuis l'EN-TÊTE (sœur ANTÉRIEURE dans le DOM). Un `z-10` sur la
    // zone graphe (POSTÉRIEURE dans le DOM, z égal) la peindrait par-dessus le tableau (départage
    // par ordre DOM → graphe gagne → tableau masqué = régression 19-3). `relative` seul suffit.
    expect(container.className).not.toMatch(/\bz-10\b/)
  })

  it('AC1 : l\'en-tête (titre `<h3>`) n\'est PAS sous un ancêtre `relative` introduit par la story', () => {
    // Le relatif ne ceint que le graphe : le titre vit dans une SŒUR (hors zone graphe), donc
    // un overlay plein-cadre ne recouvrira jamais le titre (régression visuelle évitée).
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const heading = screen.getByRole('heading', { name: 'Phénologie' })
    const chartZone = screen.getByTestId('fiche-chart-phenologie')
    // le titre n'est pas un descendant de la zone graphe relative.
    expect(chartZone.contains(heading)).toBe(false)
  })

  it('AC4 : `chartZoneRef` fourni pointe le nœud de la zone graphe (celui qui contient les children)', () => {
    let captured: HTMLDivElement | null = null
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        chartZoneRef={(el) => { captured = el }}
      >
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const chartZone = screen.getByTestId('fiche-chart-phenologie')
    expect(captured).toBe(chartZone)
    // le nœud ciblé contient bien le graphe live (les children).
    expect(captured!.querySelector('[data-testid="child-probe"]')).not.toBeNull()
  })

  it('AC5 : sans `chartZoneRef`, le rendu est strictement inchangé (la zone graphe reste présente)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.getByTestId('fiche-chart-phenologie')).toBeInTheDocument()
  })

  it('AC6/AC8 : un `overlay` fourni est rendu DANS la zone graphe, APRÈS les children', () => {
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        overlay={<div data-testid="overlay-probe" className="absolute inset-0">table</div>}
      >
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const chartZone = screen.getByTestId('fiche-chart-phenologie')
    const overlayEl = screen.getByTestId('overlay-probe')
    const childEl = screen.getByTestId('child-probe')
    // overlay rendu DANS le conteneur relatif (ancêtre requis par `absolute inset-0`).
    expect(chartZone.contains(overlayEl)).toBe(true)
    // ordre DOM : children PUIS overlay (parité territoire {enhancedElement} puis ChartDataTable).
    expect(childEl.compareDocumentPosition(overlayEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('AC6 : `overlay` absent ⇒ aucun overlay rendu (cartes sans overlay strictement inchangées)', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    expect(screen.queryByTestId('overlay-probe')).not.toBeInTheDocument()
  })

  it('AC9/AC10 : `relative` n\'introduit NI `flex-1` NI `min-h-0` ; `--fh-*` + `shrink-0` intacts', () => {
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        overlay={<div data-testid="overlay-probe" />}
        chartZoneRef={() => {}}
      >
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const container = screen.getByTestId('fiche-chart-phenologie')
    expect(container.className).not.toMatch(/\bflex-1\b/)
    expect(container.className).not.toMatch(/\bmin-h-0\b/)
    expect(container.className).toMatch(/\bshrink-0\b/)
    // classe de hauteur `--fh-*` intacte + variables posées (invariant 16-11).
    expect(container.className).toContain('[height:var(--fh-base)]')
    expect(container.className).toContain('sm:[height:var(--fh-sm)]')
    expect(container.style.getPropertyValue('--fh-base')).toBe('360px')
    expect(container.style.getPropertyValue('--fh-sm')).toBe('360px')
  })
})

/**
 * Story 28-2.2 — le conteneur à défilement au site de rendu des fiches (règle R4).
 *
 * ⚠️ **Ce que jsdom rend ici, et pourquoi les assertions sont ce qu'elles sont.** L'effet de
 * `MobileScrollContainer` appelle `mesurer()` **directement**, avant même de construire son
 * `ResizeObserver` : en jsdom, où `clientWidth` vaut 0, `0 < minWidth` est donc TOUJOURS vrai
 * et une clé à palier se rend **en mode défilant**. C'est ce qui rend ces assertions lisibles
 * — et c'est aussi pourquoi l'assertion-témoin d'AC3 porte sur une clé `'fluide'` : sur elle,
 * le composant sort avant tout effet (`if (!minWidth) return <>{children}</>`), donc le DOM
 * est byte-identique à celui d'avant la story. Sans ce témoin, « le conteneur s'active »
 * serait compatible avec « il s'active partout, tout le temps », qui est le bug d'en face
 * (rétro Epic 25, B2).
 */
describe('FichePromotedChartCard — conteneur à défilement mobile (story 28-2.2)', () => {
  /** La piste interne : le `div` qui porte le `min-width` du palier. */
  const piste = (zone: HTMLElement) => zone.querySelector<HTMLElement>('[style*="min-width"]')

  it('AC1 — une clé à palier enveloppe les children dans un scroller, DANS la zone graphe', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-phenologie')
    const scroller = zone.querySelector('.overflow-x-auto')
    expect(scroller, 'le scroller doit vivre DANS `chartZoneRef`, jamais autour').not.toBeNull()
    expect(zone.contains(scroller!)).toBe(true)
    // Le palier vient du RÉSOLVEUR (`FICHE_MOBILE_MIN_WIDTH.phenologie = 450`), pas du
    // registre territoire — où `phenologie` n'a AUCUN `mobileMinWidth`. C'est le témoin
    // comportemental de D1 : un `STATS_REGISTRY.find(...)?.mobileMinWidth` rendrait
    // `undefined` ici, et cette assertion serait la seule à le dire.
    expect(piste(zone)?.style.minWidth).toBe('450px')
    expect(scroller!.contains(screen.getByTestId('child-probe'))).toBe(true)
  })

  it('AC1 — `{overlay}` reste FRÈRE du conteneur et enfant de la zone graphe, jamais dedans', () => {
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        overlay={<div data-testid="overlay-probe" className="absolute inset-0">table</div>}
      >
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-phenologie')
    const scroller = zone.querySelector('.overflow-x-auto')!
    const overlayEl = screen.getByTestId('overlay-probe')
    // ⛔ Dans le scroller, l'overlay se positionnerait contre LUI (le conteneur rend sa propre
    // racine `relative`) et DÉFILERAIT avec le graphique. Rien ne casserait, rien ne serait
    // visible — jusqu'à ce qu'on ouvre la vue tableau sur une carte défilante.
    expect(scroller.contains(overlayEl)).toBe(false)
    expect(zone.contains(overlayEl)).toBe(true)
    // Ordre DOM préservé : children (dans le scroller) PUIS overlay.
    const childEl = screen.getByTestId('child-probe')
    expect(childEl.compareDocumentPosition(overlayEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('AC1 — `chartZoneRef` pointe toujours le nœud qui CONTIENT les children (capture PNG 19-10)', () => {
    let captured: HTMLDivElement | null = null
    renderCard(
      <FichePromotedChartCard
        statKey="phenologie"
        title="Phénologie"
        chartZoneRef={(el) => { captured = el }}
      >
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    expect(captured).toBe(screen.getByTestId('fiche-chart-phenologie'))
    // Le nœud de capture reste AU-DESSUS du scroller — topologie identique au territoire
    // (`ZoneDashboards.tsx`, où `chartRef` contient déjà `MobileScrollContainer`).
    expect(captured!.querySelector('[data-testid="child-probe"]')).not.toBeNull()
  })

  it('AC2 — invariant hauteur 16-11 intact sur une clé à PALIER', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-phenologie')
    expect(zone.className).toContain('[height:var(--fh-base)]')
    expect(zone.className).toMatch(/\bshrink-0\b/)
    expect(zone.className).toMatch(/\brelative\b/)
    expect(zone.className).not.toMatch(/\bflex-1\b/)
    expect(zone.className).not.toMatch(/\bmin-h-0\b/)
    // ⛔ Les trois `div` du conteneur sont `h-full` : la chaîne de hauteur tient. Un `flex-1`
    // ou un `min-h-0` posé sur l'un d'eux rendrait les `Responsive*` Nivo dans 0 px — cartes
    // BLANCHES, exactement la régression 16-11, une couche plus bas.
    for (const el of Array.from(zone.querySelectorAll('div'))) {
      expect(el.className, `intercalaire ${el.className}`).not.toMatch(/\bflex-1\b/)
      expect(el.className, `intercalaire ${el.className}`).not.toMatch(/\bmin-h-0\b/)
    }
  })

  // ⛔ **Le CLIQUET de l'invariant 16-11, et il manquait.** Le test ci-dessus n'assertait que
  // des ABSENCES (`flex-1`, `min-h-0`) ; la PRÉSENCE de `h-full` sur la chaîne, affirmée par le
  // commentaire de `FichePromotedChartCard` (« les quatre `div` du conteneur sont `h-full`, la
  // chaîne tient »), n'était gardée par rien. Mesuré en revue adverse le 2026-09-06 : retirer
  // `h-full` du scroller de `MobileScrollContainer` laisse **96 tests verts** sur les trois
  // fichiers du périmètre. Le scroller passe alors en `height:auto`, la piste `h-full` résout
  // 100 % de `auto` ⇒ 0 px, et les `Responsive*` Nivo se rendent dans 0 px : **cartes BLANCHES**
  // sur les 29 graphiques de fiche — mot pour mot la régression 16-11, une couche plus bas.
  // ⛔ Le filet historique ne la voit PAS : `e2e/fiches-especes/chart-non-collapsed.spec.ts`
  // mesure la `boundingBox()` du nœud EXTERNE `fiche-chart-<key>`, qui garde sa hauteur
  // `--fh-base` quoi qu'il arrive aux div intercalés.
  // ⚠️ On remonte du CHILD vers la zone plutôt que de balayer `querySelectorAll('div')` : le
  // balayage inclurait le `<div>` de l'enfant de test, qui n'a aucune raison d'être `h-full`.
  it('AC2 — chaque `div` INTERCALAIRE porte `h-full` : la chaîne de hauteur est gardée, pas seulement affirmée', () => {
    renderCard(
      <FichePromotedChartCard statKey="phenologie" title="Phénologie">
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-phenologie')
    const child = screen.getByTestId('child-probe')

    const chemin: HTMLElement[] = []
    for (let n = child.parentElement; n && n !== zone; n = n.parentElement) chemin.push(n)

    // Boîte mesurée `h-full` · racine `relative h-full` · scroller · piste à `min-width`.
    // ⚠️ Quatre depuis backlog-smartphone-12 (T2) : la boîte mesurée est l'enveloppe que
    // l'élargissement au bord de l'écran ne change pas (sinon le défilement oscille). Elle porte
    // `h-full`, la chaîne de hauteur tient : c'est ce que la boucle ci-dessous vérifie.
    expect(
      chemin.length,
      'le conteneur intercale exactement quatre `div` entre la zone graphe et le graphique ; ' +
        "un cinquième niveau n'est pas interdit, mais il doit être ajouté ICI en connaissance " +
        'de la chaîne de hauteur.',
    ).toBe(4)

    for (const el of chemin) {
      expect(
        el.className,
        `intercalaire sans \`h-full\` (« ${el.className} ») : la chaîne de hauteur est rompue ` +
          '⇒ les `Responsive*` Nivo se rendent dans 0 px ⇒ cartes BLANCHES (régression 16-11).',
      ).toMatch(/\bh-full\b/)
    }
  })

  it('AC2 — invariant hauteur 16-11 intact sur une clé `fluide`', () => {
    renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Statuts">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-waffleStatuts')
    expect(zone.className).toContain('[height:var(--fh-base)]')
    expect(zone.className).toMatch(/\bshrink-0\b/)
    expect(zone.className).not.toMatch(/\bflex-1\b/)
    expect(zone.className).not.toMatch(/\bmin-h-0\b/)
  })

  it('AC3 — TÉMOIN : une clé `fluide` rend un DOM strictement inchangé (aucun nœud intercalé)', () => {
    renderCard(
      <FichePromotedChartCard statKey="waffleStatuts" title="Statuts">
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-waffleStatuts')
    expect(zone.querySelector('.overflow-x-auto'), 'aucun scroller sur une clé fluide').toBeNull()
    expect(piste(zone), 'aucun `min-width` inline sur une clé fluide').toBeNull()
    // ⛔ **Enfant DIRECT** : `ficheStatMobileMinWidth('waffleStatuts')` rend `undefined`, donc
    // `MobileScrollContainer` rend `<>{children}</>` — aucun `div`, aucune classe. Si un jour
    // le résolveur rendait la chaîne `'fluide'` (truthy) au lieu de `undefined`, elle
    // atterrirait telle quelle en `min-width` inline et CE test serait le seul à le dire.
    expect(screen.getByTestId('child-probe').parentElement).toBe(zone)
  })

  it('AC3 — TÉMOIN : une clé INCONNUE du registre ne fabrique aucun conteneur', () => {
    renderCard(
      <FichePromotedChartCard statKey="cle.inexistante" title="Inconnue">
        <div data-testid="child-probe">chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-cle.inexistante')
    expect(zone.querySelector('.overflow-x-auto')).toBeNull()
    expect(screen.getByTestId('child-probe').parentElement).toBe(zone)
  })

  it('AC1 — le palier d\'une clé PROMUE est hérité du territoire (calendarObs ⇒ 700)', () => {
    // La seconde branche de la cascade de 28-2.1 : `calendarObs` n'est PAS dans
    // `FICHE_MOBILE_MIN_WIDTH`, son 700 vient de `STATS_REGISTRY`. Les deux branches sont
    // donc exercées par ce fichier — comme elles le sont à l'écran, sur la même page.
    renderCard(
      <FichePromotedChartCard statKey="calendarObs" title="Calendrier">
        <div>chart</div>
      </FichePromotedChartCard>,
    )
    const zone = screen.getByTestId('fiche-chart-calendarObs')
    expect(piste(zone)?.style.minWidth).toBe('700px')
  })
})
