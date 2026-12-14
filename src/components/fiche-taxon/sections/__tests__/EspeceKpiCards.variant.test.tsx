// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — **garde d'AC-A4** (story `backlog-cadre-2`, T11) : le variant des cartes KPI.
 *
 * ⚠️ Ce fichier n'existe que pour UNE raison, et elle est négative : `EspeceKpiCards` et
 * `TaxonKpiCards` sont montés par `/espece/[cd_ref]` et `/taxon/[rang]/[id]`, **deux pages de
 * production**, qui ne passent aucune prop `variant`. Basculer le défaut de `'fiche'` à
 * `'cadre'` — ou glisser une classe « du cadre » dans la table `fiche` — les repeindrait
 * toutes les deux **sans qu'aucun autre test ne rougisse** : les tests existants assertent des
 * libellés et des valeurs, jamais des classes. C'est exactement le profil « échec silencieux ».
 *
 * La mesure choisie est une **comparaison de HTML** plutôt qu'une liste de classes attendues :
 * une liste devrait être maintenue à chaque retouche de style et finirait par être recopiée
 * depuis l'implémentation (tautologie). Comparer « sans prop » à `variant="fiche"` teste ce que
 * l'AC dit vraiment — *« le défaut EST l'ancien comportement »* — et reste vrai après n'importe
 * quelle évolution de la peinture, tant que les deux chemins restent le même chemin.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import EspeceKpiCards, { TaxonKpiCards } from '../EspeceKpiCards'

const ESPECE_KPI = { nb_obs: 14800, nb_communes: 360, an_min: 1998, an_max: 2025 }
const TAXON_KPI = { nb_obs: 14800, nb_especes: 604, an_min: 1998, an_max: 2025, nb_zones: 87 }

describe('KPI cards — le défaut de `variant` est `fiche` (AC-A4)', () => {
  it('EspeceKpiCards : « sans prop » rend EXACTEMENT le même HTML que `variant="fiche"`', () => {
    const sansProp = render(<EspeceKpiCards values={ESPECE_KPI} />).container.innerHTML
    const explicite = render(<EspeceKpiCards values={ESPECE_KPI} variant="fiche" />).container.innerHTML
    expect(sansProp).toBe(explicite)
  })

  it('TaxonKpiCards : « sans prop » rend EXACTEMENT le même HTML que `variant="fiche"`', () => {
    const sansProp = render(<TaxonKpiCards values={TAXON_KPI} />).container.innerHTML
    const explicite = render(<TaxonKpiCards values={TAXON_KPI} variant="fiche" />).container.innerHTML
    expect(sansProp).toBe(explicite)
  })

  it('`cadre` DIFFÈRE de `fiche` — sinon la garde ci-dessus serait verte pour rien', () => {
    // ⚠️ Sans cette assertion, les deux tests précédents resteraient verts si les deux variants
    // devenaient identiques (table dupliquée par erreur, prop ignorée dans le rendu…) : ils
    // prouveraient « le défaut vaut fiche » sur un `fiche` qui ne veut plus rien dire.
    const fiche = render(<TaxonKpiCards values={TAXON_KPI} variant="fiche" />).container.innerHTML
    const cadre = render(<TaxonKpiCards values={TAXON_KPI} variant="cadre" />).container.innerHTML
    expect(cadre).not.toBe(fiche)
  })

  it('`fiche` n’emporte AUCUNE classe propre au cadre (media query, jamais container query)', () => {
    const { container } = render(<TaxonKpiCards values={TAXON_KPI} />)
    const rangee = container.querySelector('.modern-card')!.lastElementChild!
    // Deux cartes par rangée, puis quatre au gabarit `large` — une MEDIA query, parce que la
    // fiche routée occupe la largeur de la page.
    // ⚠️ Le seuil est `lg:` (1024px) depuis la story 28-1.4 (décision D7) et non plus `md:`
    // (768px), qui était un quatrième gabarit clandestin. Ce qui est verrouillé ici n'a pas
    // changé d'un pouce : c'est une media query, jamais une container query — le sujet
    // d'AC-A4. Mettre à jour le littéral, jamais le remplacer par `@2xl:`.
    // ⚠️ Littéral mis à jour par `backlog-mobile-5-kpi-fiches` (D4) : la rangée `'fiche'` est un
    // `flex flex-wrap` dont chaque carte prend le quart en `lg:`, plus une grille `lg:grid-cols-4`.
    const carte = rangee.firstElementChild!
    expect(carte.className).toContain('lg:basis-[calc(25%-0.5625rem)]')
    expect(rangee.className + ' ' + carte.className).not.toContain('@2xl:')
    // Et aucun `order-*` : en `fiche`, l'ordre visuel EST l'ordre du DOM.
    // ⚠️ **Classe par classe, jamais `innerHTML.includes('order-')`** (correctif de code-review) :
    // `'border-gray-300'.includes('order-')` vaut `true`. Le test n'était vert que parce
    // qu'aucune carte KPI ne porte de `border-*` — le jour où l'une en gagne une, il échouerait
    // avec un message parlant d'`order-*`, soit un faux positif coûteux à diagnostiquer.
    // ⚠️ `classList` et non `className` : sur un `<svg>` (les icônes lucide), `className` est un
    // `SVGAnimatedString`, pas une chaîne — `.split` y lève un TypeError.
    const classes = [...container.querySelectorAll('*')].flatMap((el) => [...el.classList])
    expect(classes.filter((c) => c.startsWith('order-'))).toEqual([])
  })

  it('`cadre` passe en container query et garde la VALEUR au-dessus du libellé (AC-A3 révisé)', () => {
    const { container } = render(<TaxonKpiCards values={TAXON_KPI} variant="cadre" />)
    const grille = container.querySelector('.grid')!
    // ⚠️ `@2xl:` et non `md:` : le cadre 2 est un conteneur imbriqué, sa largeur n'a aucun
    // rapport avec celle du viewport (AC-A3 exige explicitement une container query).
    expect(grille.className).toContain('@2xl:grid-cols-4')
    expect(grille.className).not.toContain('md:grid-cols-4')
    // ⚠️ **Révision produit 2026-07-30** : l'inversion `order-*` livrée par `backlog-cadre-2`
    // est ANNULÉE — le chiffre repasse AU-DESSUS de son libellé, comme sur la fiche. Donc plus
    // aucun `order-*` NULLE PART : l'ordre visuel EST redevenu l'ordre du DOM dans les DEUX
    // variants. Cette assertion est le pendant exact de celle du test `fiche` ci-dessus ; sans
    // elle, un `order-2` réintroduit « pour recentrer » repasserait inaperçu.
    const classes = [...container.querySelectorAll('*')].flatMap((el) => [...el.classList])
    expect(classes.filter((c) => c.startsWith('order-'))).toEqual([])
    const carte = grille.firstElementChild!
    const valeur = carte.children[0]
    const libelle = carte.children[1]
    // ⚠️ `formatNumberFull` sépare les milliers par une ESPACE FINE INSÉCABLE (U+202F), pas une
    // espace ordinaire : on normalise plutôt que de recopier un caractère invisible.
    expect(valeur.textContent!.replace(/\s/g, ' ')).toBe('14 800')
    expect(libelle.textContent).toContain('Observations totales')
  })

  it('`cadre` aligne les cartes EN HAUT — la seule chose qui met les 4 chiffres au même niveau', () => {
    // ⚠️ Assertion de classe, faute de mieux : jsdom ne calcule aucun layout, l'altitude réelle
    // des chiffres n'y est pas observable. Elle vaut quand même d'être écrite — le décalage
    // qu'elle prévient est né d'un `justify-center` qui recentrait chaque carte sur SA propre
    // hauteur de contenu (1 ligne de libellé pour « Communes », 2 + sous-libellé pour
    // « Dernière observation »), et il est revenu deux fois.
    const { container } = render(<TaxonKpiCards values={TAXON_KPI} variant="cadre" />)
    const carte = container.querySelector('.grid')!.firstElementChild!
    expect(carte.className).toContain('justify-start')
    expect(carte.className).not.toContain('justify-center')
  })

  it('`cadre` ne rend AUCUNE icône, `fiche` en rend quatre de 16 px', () => {
    // ⚠️ Décision PO 30/07/2026 : les icônes sont retirées du cadre 2 (« elles ne sont pas
    // utiles ») et **du cadre 2 seulement** — la demande ne portait pas sur les fiches routées.
    // Les deux moitiés sont assertées ENSEMBLE, à dessein : le retrait passant par la table de
    // variants, un `icon: null` glissé du mauvais côté viderait les rangées de deux pages de
    // production, et une comparaison fiche↔fiche resterait verte puisque les deux chemins
    // bougeraient de concert. C'est le mode d'échec qu'AC-A4 nomme, appliqué aux icônes.
    const cadre = render(<TaxonKpiCards values={TAXON_KPI} variant="cadre" />).container
    expect(cadre.querySelectorAll('svg')).toHaveLength(0)

    const fiche = render(<TaxonKpiCards values={TAXON_KPI} />).container
    const icones = [...fiche.querySelectorAll('svg')]
    expect(icones).toHaveLength(4)
    // Taille pilotée PAR VARIANT, jamais écrite en dur au call-site : les 8 call-sites des deux
    // composants la lisent dans la même table. `16` depuis `backlog-mobile-5-kpi-fiches` (D3),
    // la hauteur de ligne du libellé ; c'était `14` avant.
    expect(icones.map((i) => i.getAttribute('width'))).toEqual(['16', '16', '16', '16'])
  })
})
