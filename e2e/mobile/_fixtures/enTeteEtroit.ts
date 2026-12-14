// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Mesures de l'EN-TÊTE ÉTROIT des deux accueils — story `backlog-mobile-1-accueils-deux-cadres`.
 *
 * Depuis cette story, l'en-tête étroit est UNE `.modern-card` (`AxeBanner variant="mobile"`) à
 * lignes de hauteur fixe : ligne 1 logo + titre, ligne 2 bascule + compteurs + déclencheur du
 * tiroir, ligne 3 (espèce) fil + « i » + représentation + partage. La rangée KPI de 28-4.3a
 * n'est plus une card : c'est la LIGNE 2, atteinte depuis le bouton du tiroir.
 *
 * ⛔ Ancrage : le bouton du tiroir, par son ancre de visite `data-tour` — jamais une classe
 * Tailwind (c'est ce que l'Epic 28 déplace de story en story), jamais le texte « Observations »
 * (présent aussi dans la branche large, montée simultanément : F9 de 28-4.3a).
 * ⚠️ Story backlog-bandeau-7 (D7-2) : l'ancrage était l'`aria-controls` du bouton. Le bouton est
 * devenu celui du menu de la page, qui ne pose `aria-controls` que menu OUVERT (le dialogue
 * n'existe pas avant) : le repère est désormais l'ancre de visite, unique par accueil et absente
 * de la branche large (garde `visitesAncresCablage`).
 */
import type { Page } from '@playwright/test'

/** Les deux tiroirs, par accueil : l'`id` que référence l'`aria-controls` du déclencheur. */
export const TIROIR = {
  territoire: 'mobile-menu-panel',
  espece: 'especes-mobile-drawer',
} as const

export type Accueil = keyof typeof TIROIR

/** Le déclencheur du menu, par accueil : son ancre de visite, posée sur le bouton seul. */
export const DECLENCHEUR = {
  territoire: '[data-tour="accueil.tiroir"]',
  espece: '[data-tour="especes.tiroir"]',
} as const satisfies Record<Accueil, string>

export interface BoiteTexte {
  readonly texte: string
  readonly scrollWidth: number
  readonly clientWidth: number
  readonly largeurTexte: number
  readonly largeurBoite: number
}

export interface GeometrieLigne2 {
  /** Nombre de déclencheurs trouvés : 1 attendu (0 = contrat perdu, 2 = branche large l'a gagné). */
  readonly nbReperes: number
  /** Enfants VISIBLES de la ligne (largeur > 1 px) : bascule, compteurs (moyen), slot du tiroir. */
  readonly nbVisibles: number
  /** Enfants visibles qui sortent de la ligne en hauteur (une ligne qui « passe à la ligne »). */
  readonly horsLigne: number
  readonly hauteurLigne: number
  /** Le bloc des compteurs occupe-t-il de la place à l'écran ? `sr-only` en petit (D4). */
  readonly kpiVisibles: boolean
  /** Padding calculé de la card de l'en-tête : `p-0` aux deux gabarits étroits. */
  readonly paddingCard: string
  /** Hauteur du slot du héros (frère suivant du bloc d'en-tête). */
  readonly hauteurHeros: number | null
  /** Libellés PEINTS : pastilles de la bascule, libellé du déclencheur, et les KPI s'ils sont visibles. */
  readonly libelles: readonly BoiteTexte[]
  /** Valeurs KPI PEINTES (vide en petit, où elles sont `sr-only`). */
  readonly valeurs: readonly BoiteTexte[]
  /** `min-w-0` dans le bloc des compteurs : interdit (28-1.1, D4). */
  readonly minW0Kpi: number
  /** Bord droit de la ligne moins bord droit du slot du tiroir : ~0 attendu. */
  readonly ecartMenuADroite: number
  readonly largeurLigne: number
}

export async function geometrieLigne2(page: Page, accueil: Accueil): Promise<GeometrieLigne2 | null> {
  return page.evaluate(selecteur => {
    const boutons = document.querySelectorAll(selecteur)
    const vide = (nbReperes: number) =>
      ({
        nbReperes,
        nbVisibles: 0,
        horsLigne: 0,
        hauteurLigne: 0,
        kpiVisibles: false,
        paddingCard: '',
        hauteurHeros: null,
        libelles: [],
        valeurs: [],
        minW0Kpi: 0,
        ecartMenuADroite: 0,
        largeurLigne: 0,
      }) as const
    // ⛔ On COMPTE les repères, on n'encode pas une sentinelle (revue adverse du 2026-09-05).
    if (boutons.length !== 1) return vide(boutons.length)
    const slot = (boutons[0] as HTMLElement).parentElement
    const ligne = slot?.parentElement
    const card = ligne?.closest('.modern-card') as HTMLElement | null
    if (!slot || !ligne || !card) return null
    const lr = ligne.getBoundingClientRect()
    const visibles = Array.from(ligne.children).filter(e => e.getBoundingClientRect().width > 1)
    const horsLigne = visibles.filter(e => {
      const r = e.getBoundingClientRect()
      return r.top < lr.top - 1 || r.bottom > lr.bottom + 1
    }).length
    const valeursDom = Array.from(ligne.querySelectorAll('[data-kpi-valeur]')) as HTMLElement[]
    const blocKpi = valeursDom[0]?.parentElement?.parentElement ?? null
    const kpiVisibles = blocKpi ? blocKpi.getBoundingClientRect().width > 1 : false
    const boite = (el: Element) => {
      const plage = document.createRange()
      plage.selectNodeContents(el)
      const h = el as HTMLElement
      return {
        texte: (h.textContent ?? '').trim(),
        scrollWidth: h.scrollWidth,
        clientWidth: h.clientWidth,
        largeurTexte: Math.round(plage.getBoundingClientRect().width * 100) / 100,
        largeurBoite: Math.round(h.getBoundingClientRect().width * 100) / 100,
      }
    }
    const libelles = [
      ...Array.from(ligne.querySelectorAll('[data-axe]')),
      ...Array.from(slot.querySelectorAll('.data-label-unified')),
      ...(kpiVisibles && blocKpi ? Array.from(blocKpi.querySelectorAll('.data-label-unified')) : []),
    ]
    const enTete = card.parentElement
    const heros = enTete?.nextElementSibling as HTMLElement | null
    return {
      nbReperes: 1,
      nbVisibles: visibles.length,
      horsLigne,
      hauteurLigne: Math.round(lr.height * 100) / 100,
      kpiVisibles,
      paddingCard: getComputedStyle(card).paddingLeft,
      hauteurHeros: heros ? Math.round(heros.getBoundingClientRect().height * 100) / 100 : null,
      libelles: libelles.map(boite),
      valeurs: kpiVisibles ? valeursDom.map(boite) : [],
      minW0Kpi: blocKpi
        ? [blocKpi, ...Array.from(blocKpi.querySelectorAll('*'))].filter(n => n.classList.contains('min-w-0')).length
        : 0,
      ecartMenuADroite: Math.round(lr.right - slot.getBoundingClientRect().right),
      largeurLigne: Math.round(lr.width),
    }
  }, DECLENCHEUR[accueil])
}

/**
 * Hauteur RÉELLEMENT VISIBLE d'un nœud : sa boîte intersectée avec chaque ancêtre clippant,
 * puis avec le viewport (patron de `budget-hauteur-accueils-28-4-3a.spec.ts`). Sert aussi de
 * filtre de visibilité : un nœud sous un ancêtre `sr-only` (1 × 1 px, `overflow: hidden`)
 * garde son propre rectangle, mais sa hauteur visible tombe à ≤ 1 px.
 */
export const SOURCE_HAUTEUR_VISIBLE = `
  (el) => {
    let haut = el.getBoundingClientRect().top
    let bas = el.getBoundingClientRect().bottom
    let p = el.parentElement
    while (p) {
      const cs = getComputedStyle(p)
      if (cs.overflowY !== 'visible' || cs.overflow !== 'visible') {
        const r = p.getBoundingClientRect()
        haut = Math.max(haut, r.top)
        bas = Math.min(bas, r.bottom)
      }
      p = p.parentElement
    }
    haut = Math.max(haut, 0)
    bas = Math.min(bas, window.innerHeight)
    return Math.max(0, Math.round((bas - haut) * 100) / 100)
  }
`
