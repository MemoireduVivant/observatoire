// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — **garde d'AC6** (story `backlog-cadre-statuts-b`) : le variant des deux blocs de
 * statuts. Clone assumé d'`EspeceKpiCards.variant.test.tsx`, pour la même raison négative.
 *
 * ⚠️ Ce fichier n'existe que pour UNE raison, et elle est négative : `BlocStatutsEspece` et
 * `BlocRepartitionLr` sont montés par `/espece/[cd_ref]` et `/taxon/[rang]/[id]`, **deux pages
 * de production**, qui ne passent aucune prop `variant`. Basculer le défaut de `'fiche'` à
 * `'cadre'` — ou glisser une valeur « du cadre » dans la table `fiche` — retirerait le titre et
 * la `data-section-key` de deux pages **sans qu'aucun autre test ne rougisse** : les tests
 * existants assertent des libellés de ligne et des effectifs, jamais l'en-tête. Profil « échec
 * silencieux » exact.
 *
 * La mesure est une **comparaison de HTML** plutôt qu'une liste d'attributs attendus : une liste
 * devrait être maintenue à chaque retouche et finirait recopiée depuis l'implémentation
 * (tautologie). Comparer « sans prop » à `variant="fiche"` teste ce que l'AC dit vraiment —
 * *« le défaut EST l'ancien comportement »* — et reste vrai après n'importe quelle évolution de
 * la peinture, tant que les deux chemins restent le même chemin.
 *
 * ⚠️ **Les identifiants `useId()` sont NEUTRALISÉS avant comparaison.** Contrairement aux cartes
 * KPI, ces deux blocs en génèrent un (`aria-labelledby`) : deux `render()` successifs rendent
 * `:r0:` puis `:r1:`, et la comparaison brute échouerait toujours — donc pour une raison qui
 * n'a rien à voir avec l'AC. Une garde qui rougit sur du bruit finit désactivée.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { BlocStatutsEspece } from '../BlocStatutsEspece'
import BlocRepartitionLr from '../BlocRepartitionLr'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { RepartitionLr } from '@/lib/statutsRepartition'
import type { EspeceStatutBdc } from '@/types/fiche-espece'

/**
 * `useId()` produit un identifiant à incrément GLOBAL au fichier de test : jamais deux fois le
 * même, donc deux `render()` successifs du MÊME composant diffèrent toujours par lui.
 *
 * ⚠️ **Les DEUX formats sont couverts, et ce n'est pas de la superstition** : React 18 rend
 * `:r0:`, React 19 rend `_r_0_`. Un motif calé sur le seul format historique rendrait ces
 * gardes ROUGES en permanence sur le React courant — c'est-à-dire désactivées à la première
 * exaspération. Le motif reste par ailleurs le plus étroit possible (cf. le test
 * anti-tautologie plus bas) : trop large, il effacerait ce que la garde doit voir.
 */
const sansIds = (html: string): string => html.replace(/(?::r[0-9a-z]+:|_r_[0-9a-z]+_)/g, 'ID')

const STATUTS: EspeceStatutBdc[] = [
  { cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: 'INSEEC', lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge' },
  { cd_type_statut: 'PN', code_statut: 'true', label_statut: 'Protection nationale', cd_sig: 'INSEEC', lb_type_statut: 'Protection nationale', regroupement_type: 'Protection' },
]

const REPARTITION: RepartitionLr = {
  nbPresentes: 3,
  nbEvaluees: 2,
  nbNonEvaluees: 1,
  lignes: [
    { code: 'VU', label: 'Vulnérable', couleur: '#F9E814', nbEspeces: 1, pourcentage: 50 },
    { code: 'LC', label: 'Préoccupation mineure', couleur: '#60C659', nbEspeces: 1, pourcentage: 50 },
  ],
}

const NOM_ESPECE = ficheVisuLabel('fiche.statutsDetail')
const NOM_TAXON = ficheVisuLabel('fiche.repartitionLr')

describe('blocs statuts — le défaut de `variant` est `fiche` (AC6)', () => {
  it('BlocStatutsEspece : « sans prop » rend EXACTEMENT le même HTML que `variant="fiche"`', () => {
    const sansProp = render(<BlocStatutsEspece statuts={STATUTS} />).container.innerHTML
    const explicite = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container.innerHTML
    expect(sansIds(sansProp)).toBe(sansIds(explicite))
  })

  it('BlocRepartitionLr : « sans prop » rend EXACTEMENT le même HTML que `variant="fiche"`', () => {
    const sansProp = render(<BlocRepartitionLr repartition={REPARTITION} />).container.innerHTML
    const explicite = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container.innerHTML
    expect(sansIds(sansProp)).toBe(sansIds(explicite))
  })

  it('`cadre` DIFFÈRE de `fiche` — sinon les deux gardes ci-dessus seraient vertes pour rien', () => {
    // ⚠️ Sans cette assertion, les tests précédents resteraient verts si les deux variants
    // devenaient identiques (table dupliquée par erreur, prop ignorée au rendu…) : ils
    // prouveraient « le défaut vaut fiche » sur un `fiche` qui ne veut plus rien dire.
    const ficheEsp = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container.innerHTML
    const cadreEsp = render(<BlocStatutsEspece statuts={STATUTS} variant="cadre" />).container.innerHTML
    expect(sansIds(cadreEsp)).not.toBe(sansIds(ficheEsp))

    const ficheTax = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container.innerHTML
    const cadreTax = render(<BlocRepartitionLr repartition={REPARTITION} variant="cadre" />).container.innerHTML
    expect(sansIds(cadreTax)).not.toBe(sansIds(ficheTax))
  })

  it('la neutralisation des `useId` MORD encore sur une vraie différence (anti-tautologie)', () => {
    // ⚠️ `sansIds` écrase les identifiants générés. Si son motif était trop large (p. ex.
    // `/:.*:/` ou `/_.*_/`), il effacerait aussi ce que la garde doit voir, et les deux premiers
    // tests deviendraient TOUJOURS verts — une garde qui ne peut plus rougir. On vérifie donc
    // les deux sens : elle absorbe l'identifiant, et rien d'autre.
    expect(sansIds('<div id="_r_0_" class="a">x</div>')).not.toBe(sansIds('<div id="_r_1_" class="b">x</div>'))
    expect(sansIds('<div id="_r_0_">x</div>')).toBe(sansIds('<div id="_r_7_">x</div>'))
    expect(sansIds('<div id=":r0:">x</div>')).toBe(sansIds('<div id=":r7:">x</div>'))
    // …et le format réellement produit ICI est bien l'un des deux (sinon la neutralisation ne
    // neutralise rien, et les gardes rougissent en permanence).
    const rendu = render(<BlocRepartitionLr repartition={REPARTITION} />).container.innerHTML
    expect(rendu).toMatch(/aria-labelledby="(?::r[0-9a-z]+:|_r_[0-9a-z]+_)"/)
  })
})

describe('blocs statuts — ce que `cadre` change, et RIEN de plus', () => {
  it('BlocStatutsEspece : plus de titre visible, mais un nom accessible dérivé du registre (AC5)', () => {
    const { container } = render(<BlocStatutsEspece statuts={STATUTS} variant="cadre" />)
    const racine = container.querySelector('[role="group"]')!

    // ⚠️ **Paire indissociable** : le nom seul serait satisfait par un `<h3>` conservé, l'absence
    // de titre seule par un bloc sans nom du tout — c'est-à-dire un bloc disparu de la liste des
    // régions au lecteur d'écran, sans que rien ne change à l'œil.
    expect(racine.getAttribute('aria-label')).toBe(NOM_ESPECE)
    expect(racine.getAttribute('aria-labelledby')).toBeNull()
    expect(container.querySelector('h1, h2, h3')).toBeNull()

    // ⛔ L'ancre `#statuts-espece` vise la FICHE (la pilule des cards `/especes` y renvoie) :
    // la poser sur `/especes` y laisserait un `id` que rien ne vise et un latch de saut capable
    // de re-scroller l'arbre sur un hash homonyme.
    expect(container.querySelector('#statuts-espece')).toBeNull()

    // …et le contenu, lui, est INTACT — le variant retire un titre, pas de la donnée.
    expect(container.textContent).toContain('Vulnérable')
    expect(container.textContent).toContain('Protection nationale')
  })

  it('BlocRepartitionLr : plus de titre visible, nom accessible dérivé, et PAS de `data-section-key`', () => {
    const { container } = render(<BlocRepartitionLr repartition={REPARTITION} variant="cadre" />)
    const racine = container.querySelector('section')!

    expect(racine.getAttribute('aria-label')).toBe(NOM_TAXON)
    expect(racine.getAttribute('aria-labelledby')).toBeNull()
    expect(container.querySelector('h1, h2, h3')).toBeNull()
    // AC-N3 — sinon l'assertion `Set(sections) === {'especes'}` du cadre (AC-12c) rougirait.
    expect(racine.getAttribute('data-section-key')).toBeNull()

    // Le dénominateur et les pourcentages restent : c'est justement ce qui rend la pastille
    // obligatoire sur cette surface (D9).
    expect(container.textContent).toContain('espèces évaluées sur')
    expect(container.textContent).toContain('%')
  })

  it('`fiche` garde son titre, son ancre et sa clé de section (rendu historique)', () => {
    const esp = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container
    expect(esp.querySelector('h3')?.textContent).toContain(NOM_ESPECE)
    expect(esp.querySelector('#statuts-espece')).not.toBeNull()
    expect(esp.querySelector('[role="group"]')?.getAttribute('aria-label')).toBeNull()

    const tax = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container
    expect(tax.querySelector('h2')?.textContent).toContain(NOM_TAXON)
    expect(tax.querySelector('section')?.getAttribute('data-section-key')).toBe('repartition-lr')
    expect(tax.querySelector('section')?.getAttribute('aria-label')).toBeNull()
  })

  /**
   * ⛔ **La garde d'AC6 ne peut PAS voir une repeinte du variant `fiche`** — relevé en revue
   * adverse (2026-08-06) : basculer `fiche.carte` de `p-6` à `p-4` dans `REPARTITION_VARIANT`
   * sortait **237/237 vert**. C'est structurel, pas un oubli : AC6 compare « sans prop » à
   * `variant="fiche"`, deux exécutions du MÊME code neuf, qui bougent ensemble par construction.
   * Il n'existe aucun snapshot d'avant la story. Les valeurs historiques sont donc FIGÉES ici,
   * en clair — c'est le seul endroit du dépôt où les écrire est légitime.
   */
  it('la peinture et les libellés du variant `fiche` sont les valeurs HISTORIQUES', () => {
    const esp = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container
    expect(esp.querySelector('[role="group"]')?.className).toContain('modern-card p-4')

    const tax = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container
    expect(tax.querySelector('section')?.className).toContain('modern-card p-6')

    // ⛔ **Et les titres eux-mêmes.** Les deux blocs les dérivent désormais du registre
    // (`ficheVisuLabel`) : sans cette assertion, le `<h2>` de `/taxon/[rang]/[id]` pouvait
    // changer de mot en production sans qu'un seul test ne rougisse — tous calculent leur
    // attendu avec la même fonction que le composant (tautologie complète).
    expect(NOM_ESPECE).toBe('Détail des statuts')
    expect(NOM_TAXON).toBe('Répartition Liste rouge')
  })

  it('une valeur HORS UNION ne CRASHE pas : elle retombe sur le rendu historique', () => {
    // ⚠️ `TABLE[variant].xxx` nu lève `TypeError: Cannot read properties of undefined` — le seul
    // chemin de ces composants qui crashe au lieu de dégrader, et ils sont montés par deux pages
    // de production. Appelant JS non typé, prop sérialisée, variant retiré d'un côté seulement :
    // le repli est le rendu historique, jamais un écran blanc. (Correctif déjà payé sur
    // `EspeceKpiCards`, ici hérité de `variantStyles`.)
    const bidon = 'embed' as unknown as 'fiche'
    const horsUnion = render(<BlocStatutsEspece statuts={STATUTS} variant={bidon} />).container.innerHTML
    const fiche = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container.innerHTML
    expect(sansIds(horsUnion)).toBe(sansIds(fiche))

    const horsUnionTax = render(<BlocRepartitionLr repartition={REPARTITION} variant={bidon} />).container.innerHTML
    const ficheTax = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container.innerHTML
    expect(sansIds(horsUnionTax)).toBe(sansIds(ficheTax))
  })

  /**
   * ⛔ **Le cas qui SAUTAIT le repli, et que `'embed'` ne pouvait pas voir** (revue adverse,
   * 2026-08-06). `table[variant] ?? table.fiche` ne rattrape que `null`/`undefined` : pour une
   * clé héritée d'`Object.prototype`, la table rend une valeur TRUTHY et le repli n'a jamais
   * lieu. Le bloc rendait alors une card **sans classe** et **sans titre** — pas un crash, donc
   * pas un test rouge, mais pas non plus le rendu historique que le module promet « pour TOUTE
   * valeur hors union ». Ce sont exactement les chaînes que produit une prop désérialisée.
   */
  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])(
    'une clé héritée du prototype (`%s`) retombe AUSSI sur le rendu historique',
    (cle) => {
      const bidon = cle as unknown as 'fiche'
      const esp = render(<BlocStatutsEspece statuts={STATUTS} variant={bidon} />).container.innerHTML
      const ficheEsp = render(<BlocStatutsEspece statuts={STATUTS} variant="fiche" />).container.innerHTML
      expect(sansIds(esp)).toBe(sansIds(ficheEsp))

      const tax = render(<BlocRepartitionLr repartition={REPARTITION} variant={bidon} />).container.innerHTML
      const ficheTax = render(<BlocRepartitionLr repartition={REPARTITION} variant="fiche" />).container.innerHTML
      expect(sansIds(tax)).toBe(sansIds(ficheTax))
    }
  )
})
