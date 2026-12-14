// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de rendu du bloc « Détail des statuts » (story `backlog-statuts-s3`).
 *
 * ⚠️ La composition (ordre, regroupement, conflits, millésime) est testée à la source, dans
 * `src/lib/__tests__/statutsBloc.test.ts` — ce fichier ne la rejoue pas. Il vérifie ce que
 * SEUL le rendu peut trahir : ce qui apparaît à l'écran, ce qui n'y apparaît pas, et
 * l'accessibilité de ce qui est coloré.
 *
 * Lignes RÉELLES d'une base en service, relevées le 2026-08-05.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BlocStatutsEspece } from '../sections/BlocStatutsEspece'
import { ANCRE_STATUTS_ESPECE } from '@/lib/ficheRoutes'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import { contrastRatio } from '@/utils/colors'

/** jsdom rend les couleurs en `rgb(r, g, b)` — on repasse en hex pour mesurer le contraste. */
function enHex(css: string): string {
  const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!m) return css
  return `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('')}`
}

const REGION = ['INSEER32']

const LRN_NT: EspeceStatutBdc = {
  cd_type_statut: 'LRN',
  code_statut: 'NT',
  label_statut: 'Quasi menacée',
  cd_sig: 'TERFXFR',
  lb_type_statut: 'Liste rouge nationale',
  regroupement_type: 'Liste rouge',
  rq_statut: 'pr. D1 - Nicheur',
  cd_doc: '165208',
  full_citation:
    'UICN Comité français. 2016. <em>La Liste rouge des espèces menacées en France.</em> 31 pp.',
  doc_url: 'https://inpn.mnhn.fr/docs-web/docs/download/165208',
}

const LRM_LC: EspeceStatutBdc = {
  cd_type_statut: 'LRM',
  code_statut: 'LC',
  label_statut: 'Préoccupation mineure',
  cd_sig: 'WORLD',
  lb_type_statut: 'Liste rouge mondiale',
  regroupement_type: 'Liste rouge',
  rq_statut: null,
  cd_doc: '434630',
  full_citation: 'IUCN. 2023. <em>The IUCN Red List</em>. https://www.iucnredlist.org.',
  doc_url: null,
}

const BERN: EspeceStatutBdc = {
  cd_type_statut: 'BERN',
  code_statut: 'IBE3',
  label_statut:
    "Convention relative à la conservation de la vie sauvage et du milieu naturel de l'Europe (Convention de Berne) : Annexe III",
  cd_sig: 'TERFXFR',
  lb_type_statut: 'Convention de Berne',
  regroupement_type: 'Conventions internationales',
  rq_statut: "Toutes les espèces non incluses dans l'Annexe II à l'exception de : Columba palumbus",
  cd_doc: '741',
  full_citation: "Convention de Berne, signée le 19 septembre 1979",
  doc_url: 'http://conventions.coe.int/Treaty/fr/Treaties/Html/104.htm',
  niveau_admin: 'Territoire',
}

const zdet = (cdSig: string): EspeceStatutBdc => ({
  cd_type_statut: 'ZDET',
  code_statut: 'true',
  label_statut: 'Déterminante ZNIEFF',
  cd_sig: cdSig,
  lb_type_statut: 'ZNIEFF Déterminantes',
  regroupement_type: 'ZNIEFF',
  rq_statut: null,
  cd_doc: '394259',
  full_citation:
    'Lebrun, J. 2018. Mise à jour des listes d’espèces déterminantes à l’inventaire ZNIEFF. CEN Picardie.',
  doc_url: null,
  niveau_admin: 'Département',
})

const SENSIBILITE: EspeceStatutBdc = {
  cd_type_statut: 'SENSNAT',
  code_statut: '2',
  label_statut: 'Sensible, diffusion à la maille 10 km',
  cd_sig: 'TERFXFR',
  lb_type_statut: 'Sensibilité nationale',
  regroupement_type: 'SENSIBILITE',
  rq_statut: null,
  cd_doc: '999',
  full_citation: 'INPN. 2024. Référentiel de sensibilité.',
  doc_url: 'https://inpn.mnhn.fr/sensibilite',
}

describe('BlocStatutsEspece', () => {
  /**
   * AC7 — 72 % des taxons observés (6 908 sur ~9 550) n'ont AUCUN statut. Rendre une card à
   * titre et à vide serait le pire cas d'a11y de la série (doctrine projet).
   */
  it('AC7 — aucun statut ⇒ AUCUN bloc, pas même un titre', () => {
    const { container } = render(<BlocStatutsEspece statuts={[]} regionRef={REGION} />)
    expect(container).toBeEmptyDOMElement()
  })

  /**
   * ⚠️ Le cas qui a failli passer : le tableau n'est pas vide, mais aucune de ses lignes
   * n'est rendable. Un garde `statuts.length > 0` seul aurait monté une card vide.
   */
  it('AC7/AC8 — que des lignes SENSIBILITE ⇒ toujours aucun bloc', () => {
    const { container } = render(
      <BlocStatutsEspece statuts={[SENSIBILITE]} regionRef={REGION} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('AC8 — SENSIBILITE n’apparaît jamais, même parmi d’autres statuts', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT, SENSIBILITE]} regionRef={REGION} />)
    expect(screen.queryByText(/Sensib/i)).toBeNull()
    expect(screen.queryByText(/maille 10 km/i)).toBeNull()
  })

  it('rend chaque famille avec son libellé et ses lignes', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT, BERN, zdet('INSEED80')]} regionRef={REGION} />)
    expect(screen.getByText('Liste rouge')).toBeInTheDocument()
    expect(screen.getByText('Conventions internationales')).toBeInTheDocument()
    expect(screen.getByText('ZNIEFF')).toBeInTheDocument()
  })

  /**
   * ⛔ AC négatif — aucune pastille de couleur sans son libellé textuel : la palette
   * UICN met du rouge et du vert côte à côte, illisible en daltonisme. Le code est un
   * SUPPLÉMENT au texte, jamais son remplaçant.
   */
  it('AC négatif — le code coloré est toujours accompagné de son libellé en toutes lettres', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT, LRM_LC]} regionRef={REGION} />)
    expect(screen.getByText('NT')).toBeInTheDocument()
    expect(screen.getByText('Quasi menacée')).toBeInTheDocument()
    expect(screen.getByText('LC')).toBeInTheDocument()
    expect(screen.getByText('Préoccupation mineure')).toBeInTheDocument()
  })

  /** AC2 — ⛔ jamais « Liste Rouge » au singulier sur une ligne : chacune nomme sa portée. */
  it('AC2 — chaque ligne de Liste rouge nomme sa portée', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT, LRM_LC]} regionRef={REGION} />)
    expect(screen.getByText('Nationale')).toBeInTheDocument()
    expect(screen.getByText('Mondiale')).toBeInTheDocument()
  })

  /** AC3 — la population s'affiche pour LRN/LRR… */
  it('AC3 — la population évaluée s’affiche sur une Liste rouge nationale', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT]} regionRef={REGION} />)
    expect(screen.getByText('pr. D1 - Nicheur')).toBeInTheDocument()
  })

  /**
   * … ⚠️ et NULLE PART ailleurs : le `rq_statut` de la Convention de Berne est une liste
   * d'espèces exclues de 250 caractères, qui déborderait de la colonne des populations.
   */
  it('AC3 — le rq_statut d’une convention n’est jamais affiché comme une population', () => {
    render(<BlocStatutsEspece statuts={[BERN]} regionRef={REGION} />)
    expect(screen.queryByText(/Columba palumbus/)).toBeNull()
  })

  /** AC4/D2 — millésime là où il est lisible, silence ailleurs. */
  it('AC4 — le millésime d’une Liste rouge s’affiche', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT]} regionRef={REGION} />)
    expect(screen.getByText('2016')).toBeInTheDocument()
  })

  it('D2 — aucun millésime sur une convention (sa citation porte plusieurs dates)', () => {
    render(<BlocStatutsEspece statuts={[BERN]} regionRef={REGION} />)
    expect(screen.queryByText('1979')).toBeNull()
  })

  /** AC5 — la source est un lien quand elle existe… */
  it('AC5 — la source est un lien externe sûr', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT]} regionRef={REGION} />)
    const lien = screen.getByRole('link', { name: /source/i })
    expect(lien).toHaveAttribute('href', 'https://inpn.mnhn.fr/docs-web/docs/download/165208')
    // `noopener` obligatoire avec `target="_blank"` : sans lui la page ouverte accède à
    // `window.opener` et peut rediriger l'onglet d'origine (reverse tabnabbing).
    expect(lien).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  /** … ⚠️ et ZNIEFF n'en a AUCUNE : 0 doc_url et 0 URL en citation sur 6 247 lignes. */
  it('AC5 — aucun lien inventé pour ZNIEFF, qui n’a pas de source en base', () => {
    render(<BlocStatutsEspece statuts={[zdet('INSEED80')]} regionRef={REGION} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  /**
   * Fait #1 du jalon — 6 663 lignes portent le littéral `true` en `code_statut` (toute la
   * famille ZNIEFF + tout Plan national). Le rendu naïf affichait « true » en pastille.
   */
  it('le littéral « true » n’apparaît JAMAIS à l’écran', () => {
    render(<BlocStatutsEspece statuts={[zdet('INSEED80')]} regionRef={REGION} />)
    expect(screen.queryByText('true')).toBeNull()
    expect(screen.getByText(/Mise à jour des listes/)).toBeInTheDocument()
  })

  /**
   * Fait #3 du jalon — 3 départements produisaient 3 lignes rigoureusement identiques.
   * ⛔ Ce n'est pas l'écrasement qu'AC6 interdit : rien de ce qui est affiché ne diffère.
   */
  it('les emprises multiples sont comptées, pas répétées', () => {
    render(
      <BlocStatutsEspece
        statuts={[zdet('INSEED02'), zdet('INSEED60'), zdet('INSEED80')]}
        regionRef={REGION}
      />
    )
    expect(screen.getAllByText(/Mise à jour des listes/)).toHaveLength(1)
    expect(screen.getByText(/3 départements/)).toBeInTheDocument()
  })

  /** D4 — 89 taxons portent deux évaluations divergentes de même portée. */
  it('D4 — deux évaluations divergentes sont affichées ET signalées', () => {
    const CR: EspeceStatutBdc = {
      ...LRN_NT,
      code_statut: 'CR',
      label_statut: 'En danger critique',
      rq_statut: null,
    }
    const LC: EspeceStatutBdc = { ...CR, code_statut: 'LC', label_statut: 'Préoccupation mineure' }
    render(<BlocStatutsEspece statuts={[CR, LC]} regionRef={REGION} />)
    expect(screen.getByText('CR')).toBeInTheDocument()
    expect(screen.getByText('LC')).toBeInTheDocument()
    expect(screen.getAllByText(/2 évaluations à la source/)).toHaveLength(2)
  })

  /**
   * ⛔ AC négatif — aucune troncature à l'ellipse d'un intitulé juridique : une citation
   * coupée est une citation fausse. Le raccourcissement passe par `fragmentCourt` (S1), qui
   * CHOISIT un champ existant au lieu de couper du texte.
   */
  it('AC négatif — aucun « … » nulle part dans le rendu', () => {
    const { container } = render(
      <BlocStatutsEspece statuts={[BERN, LRN_NT, zdet('INSEED80')]} regionRef={REGION} />
    )
    expect(container.textContent).not.toContain('…')
  })

  it('l’intitulé juridique entier reste accessible en infobulle', () => {
    render(<BlocStatutsEspece statuts={[BERN]} regionRef={REGION} />)
    expect(screen.getByTitle(/Convention relative à la conservation/)).toBeInTheDocument()
  })

  /** Le bloc est un groupe nommé : un lecteur d'écran annonce ce qu'il survole. */
  it('le bloc est un groupe accessible et nommé', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT]} regionRef={REGION} />)
    expect(screen.getByRole('group', { name: 'Détail des statuts' })).toBeInTheDocument()
  })

  /**
   * Le titre est VISIBLE, pas seulement annoncé. Ce bloc a vécu avec un `aria-label` seul : le
   * nom existait pour les lecteurs d'écran et pour personne d'autre — seul encart de la fiche
   * dans ce cas, au milieu de cartes toutes titrées. Le test vise le RÔLE `heading` (et non un
   * `getByText`) parce que c'est la promotion en titre qui manquait, pas la chaîne de caractères :
   * un `<span>` portant le même mot repasserait un test de texte sans rien réparer.
   */
  it('le bloc porte un titre visible, au même rang que les autres cartes de la fiche', () => {
    render(<BlocStatutsEspece statuts={[LRN_NT]} regionRef={REGION} />)
    const titre = screen.getByRole('heading', { level: 3, name: 'Détail des statuts' })
    expect(titre).toBeInTheDocument()
    // Et c'est LUI qui nomme le groupe — pas un second libellé tenu en parallèle.
    expect(screen.getByRole('group', { name: 'Détail des statuts' })).toHaveAttribute(
      'aria-labelledby',
      titre.id
    )
  })

  /**
   * ⚠️ **Le défaut NEUTRE de la région est structurel** (S1, prep-postepic10-7) : sans
   * `regionRef`, aucune LRR n'est « courante ». Une valeur par défaut Picardie ferait
   * mentir toutes les autres instances.
   */
  /**
   * ⚠️ **Et elle reste DISTINGUABLE d'une LRR de la région courante.** La première version
   * retournait la chaîne `'Régionale'` dans les deux cas dès que `niveau_admin` valait
   * « Région » : deux LRR de régions différentes s'affichaient à l'identique avec des codes
   * différents — le symptôme même que D3 dit corriger. Ce test figeait alors le libellé
   * ambigu au lieu de garder la distinction. Le cas est **le défaut du produit** : un tenant
   * sans `region_ref` réglé n'a QUE des `regionale-autre`.
   */
  it('sans regionRef, une LRR reste rendue sans être déclarée région courante', () => {
    const LRR: EspeceStatutBdc = {
      ...LRN_NT,
      cd_type_statut: 'LRR',
      cd_sig: 'INSEER32',
      lb_type_statut: 'Liste rouge régionale',
      niveau_admin: 'Région',
      rq_statut: null,
    }
    render(<BlocStatutsEspece statuts={[LRR]} />)
    expect(screen.getByText('Régionale (autre région)')).toBeInTheDocument()
    // La région courante, elle, ne porte PAS le qualificatif.
    render(<BlocStatutsEspece statuts={[LRR]} regionRef={['INSEER32']} />)
    expect(screen.getByText('Régionale')).toBeInTheDocument()
  })
})

/**
 * Ce que SEUL le rendu peut trahir — et que la revue adverse du 2026-08-05 a trouvé.
 */
describe('BlocStatutsEspece — régressions de revue adverse', () => {
  /**
   * ⚠️ Le composant écrivait « 2 » **en dur** alors que le module compte les codes réellement
   * divergents. Le seul chiffre que ce bloc affirme, et il pouvait être faux.
   */
  it('le nombre d’évaluations divergentes est celui de la source, pas un littéral', () => {
    const base: EspeceStatutBdc = { ...LRN_NT, cd_type_statut: 'LRR', cd_sig: 'INSEER32', rq_statut: null }
    render(
      <BlocStatutsEspece
        statuts={[base, { ...base, code_statut: 'CR' }, { ...base, code_statut: 'VU' }]}
        regionRef={REGION}
      />
    )
    expect(screen.getAllByText('3 évaluations à la source').length).toBeGreaterThan(0)
    expect(screen.queryByText('2 évaluations à la source')).not.toBeInTheDocument()
  })

  /**
   * ⚠️ **La teinte UICN ne sert JAMAIS de couleur de texte sur fond blanc.** C'est le cas
   * MAJORITAIRE (une seule ligne par famille porte la pastille pleine), et les ratios sont
   * mesurés et consignés ailleurs dans le projet comme une dette : `VU` #F9E814 donne
   * **1,27:1**, `LC` 2,02:1 — très en dessous du 4,5:1 exigé pour du petit texte.
   */
  it('une pastille NON pleine n’écrit pas son code dans la teinte UICN', () => {
    const vuNational: EspeceStatutBdc = { ...LRN_NT, code_statut: 'VU', label_statut: 'Vulnérable' }
    const crRegional: EspeceStatutBdc = {
      ...LRN_NT,
      cd_type_statut: 'LRR',
      cd_sig: 'INSEER32',
      code_statut: 'CR',
      label_statut: 'En danger critique',
      rq_statut: null,
    }
    render(<BlocStatutsEspece statuts={[vuNational, crRegional]} regionRef={REGION} />)
    // `CR` est la plus grave ⇒ pastille pleine. `VU` ne l'est pas ⇒ texte sombre, teinte en bordure.
    const vu = screen.getByText('VU')
    // ⚠️ Assertion sur le CONTRASTE mesuré, pas sur la chaîne de couleur : jsdom normalise en
    // `rgb()`, et un test qui compare des littéraux passerait à côté du seul fait qui compte.
    expect(contrastRatio(enHex(vu.style.color), '#ffffff')).toBeGreaterThanOrEqual(4.5)
    // La teinte UICN n'a pas disparu pour autant : elle porte la bordure.
    expect(enHex(vu.style.borderColor)).toBe('#f9e814')
    // Et la pastille PLEINE, elle, reste lisible sur son propre fond.
    const cr = screen.getByText('CR')
    expect(contrastRatio(enHex(cr.style.color), enHex(cr.style.backgroundColor))).toBeGreaterThanOrEqual(4.5)
  })

  /**
   * ⚠️ `niveau_admin` vaut « Ancienne région » sur une base réelle — une valeur RÉELLE de la base.
   * N'accorder que le dernier mot donnait « 2 ancienne régions ».
   */
  it('un niveau administratif à deux mots s’accorde en entier', () => {
    const zdet = (cdSig: string): EspeceStatutBdc => ({
      cd_type_statut: 'ZDET',
      code_statut: 'true',
      label_statut: 'Déterminante ZNIEFF',
      cd_sig: cdSig,
      lb_type_statut: 'ZNIEFF Déterminantes',
      regroupement_type: 'ZNIEFF',
      rq_statut: null,
      cd_doc: '394259',
      full_citation: 'Lebrun, J. 2018. Listes ZNIEFF.',
      doc_url: null,
      niveau_admin: 'Ancienne région',
    })
    render(<BlocStatutsEspece statuts={[zdet('22'), zdet('32')]} regionRef={REGION} />)
    expect(screen.getByText(/2 anciennes régions/)).toBeInTheDocument()
  })
})

/**
 * Le saut au fragment (story `backlog-statuts-s5`, AC3) — **testé par le COMPORTEMENT**.
 *
 * ⚠️ **Pourquoi ce bloc existe.** La garde d'ancre (`src/lib/__tests__/ancreStatutsFiche.test.ts`)
 * lit le TEXTE SOURCE du composant : elle prouve que les bons jetons sont écrits, jamais qu'ils
 * s'exécutent dans le bon ordre. Elle était verte pendant que le latch se consommait AVANT que la
 * cible existe — la fonctionnalité entière était un no-op sur le chemin normal (données
 * asynchrones ⇒ premier commit à `familles` vide ⇒ `ref` nul). Un scan de source ne peut pas voir
 * un ordre d'instructions ; ce test-ci le peut, et c'est lui qui aurait mordu.
 */
describe('BlocStatutsEspece — le saut au fragment (S5, AC3)', () => {
  const AVEC_STATUTS = [LRN_NT, LRM_LC]

  function poserHash(hash: string) {
    window.history.replaceState(null, '', `/espece/92${hash}`)
  }

  it('saute quand le fragment le désigne, et une seule fois', () => {
    poserHash(`#${ANCRE_STATUTS_ESPECE}`)
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    const vue = render(<BlocStatutsEspece statuts={AVEC_STATUTS} regionRef={REGION} />)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    // Un re-rendu (changement de filtre de la fiche) ne relance PAS le saut : le lecteur perdrait
    // son repère à chaque interaction.
    vue.rerender(<BlocStatutsEspece statuts={[...AVEC_STATUTS]} regionRef={REGION} />)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('ne saute pas quand aucun fragment ne le désigne', () => {
    poserHash('')
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(<BlocStatutsEspece statuts={AVEC_STATUTS} regionRef={REGION} />)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  /**
   * ⛔ **Le cas qui a échappé à toutes les autres gardes.** La fiche charge ses statuts en
   * asynchrone : le premier commit a `statuts: []`, donc `familles: []`, donc `return null` — et
   * l'effet tourne QUAND MÊME (les hooks passent avant la sortie anticipée). Si le latch s'y
   * consomme, le saut ne se fera plus jamais, et l'utilisateur atterrit en haut de la fiche en
   * croyant que la pilule est inerte.
   */
  it('survit au premier rendu à vide — le latch ne se consomme pas sur un bloc absent', () => {
    poserHash(`#${ANCRE_STATUTS_ESPECE}`)
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    const vue = render(<BlocStatutsEspece statuts={[]} regionRef={REGION} />)
    expect(scrollIntoView).not.toHaveBeenCalled()

    vue.rerender(<BlocStatutsEspece statuts={AVEC_STATUTS} regionRef={REGION} />)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  /**
   * ⚠️ La préférence est lue DANS l'effet, pas via `usePrefersReducedMotion` : ce hook rend
   * `false` au premier rendu, et ce saut n'a lieu qu'à ce premier rendu — la branche « animation
   * réduite » était inatteignable, et `behavior: 'smooth'` l'emporte sur le
   * `scroll-behavior: auto !important` que `globals.css` pose sous `prefers-reduced-motion`.
   */
  it('honore « réduire les animations » — la branche était inatteignable', () => {
    poserHash(`#${ANCRE_STATUTS_ESPECE}`)
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    Object.defineProperty(window, 'matchMedia', { value: matchMedia, writable: true })

    render(<BlocStatutsEspece statuts={AVEC_STATUTS} regionRef={REGION} />)
    expect(scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'auto' })
    )
  })
})
