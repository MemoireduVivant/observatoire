// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-retour-fiche-monde-intrinseque` — AC-T1, AC-T2, AC-T3, AC-T4.
 *
 * Trois symptômes vécus par le porteur, trois natures distinctes :
 *   S1  le retour atterrit dans le monde territoire sans y être jamais passé
 *       (repli `?? '/territoires'` en dur, hérité de l'époque à un seul monde)
 *   S2  le bouton dit « territoires » et va vers `/especes`
 *       (libellé et destination dérivés SÉPARÉMENT de la même donnée)
 *   S3  le glissement au fil de la balade (traité dans le fil d'Ariane)
 *
 * ⭐ **Le test qui compte est AC-T2**, pas la table de cas. La table fige les
 * instances connues du bug ; la propriété fige la CLASSE — « le monde désigné par le
 * href EST le monde désigné par le libellé » — et rougira encore le jour où
 * quelqu'un ajoutera une 5ᵉ famille à `parseFromHref` sans toucher au labelizer.
 * C'est ça qu'on achète.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { resolveBack, ACCUEIL_ESPECES, ACCUEIL_TERRITOIRES } from '../backNavigation'
import { parseFromHref } from '../parseFromHref'
import { homeFor } from '../appModeCore'

// ────────────────────────────────────────────────────────────────────────────
// AC-T1 — table de cas unitaires PURS (ni DB, ni DOM, ni `next/navigation`)
// ────────────────────────────────────────────────────────────────────────────

describe('AC-T1 — les cas vécus par le porteur', () => {
  it('⭐ S2 — `?from=/especes` ne dit plus « territoires » (le bug le plus visible)', () => {
    // Avant : label 'Retour aux territoires' AU-DESSUS d'une destination '/especes'.
    // `deriveBackLabel` ne matchait pas `FROM_HOME`, `backHref` si.
    expect(resolveBack('/especes', 'espece')).toEqual({
      href: ACCUEIL_ESPECES,
      label: 'Retour aux espèces',
    })
  })

  it('⭐ S1 — sans provenance, une fiche du monde espèce replie sur `/especes/`', () => {
    // Avant : { '/territoires', 'Retour' } — un monde que le visiteur n'a jamais vu,
    // et le mot « Retour » affirmé sans qu'aucune provenance ait été constatée.
    expect(resolveBack(null, 'espece')).toEqual({
      href: ACCUEIL_ESPECES,
      label: 'Toutes les espèces',
    })
    expect(resolveBack(undefined, 'espece')).toEqual({
      href: ACCUEIL_ESPECES,
      label: 'Toutes les espèces',
    })
  })

  it('S1 — et une fiche du monde territoire replie symétriquement', () => {
    expect(resolveBack(null, 'territoire')).toEqual({
      href: ACCUEIL_TERRITOIRES,
      label: 'Tous les territoires',
    })
  })

  it('AC5 — le libellé NOMME la cible quand l’appelant détient le nom', () => {
    expect(resolveBack('/territoire/com/80001', 'espece', 'Rue')).toEqual({
      href: '/territoire/com/80001',
      label: 'Retour à la commune de Rue',
    })
    // Élision devant voyelle, et catégorie articulée par type de territoire.
    expect(resolveBack('/territoire/epci/200069433', 'espece', 'Abbeville').label).toBe(
      "Retour à l'intercommunalité d'Abbeville",
    )
    expect(resolveBack('/territoire/pnr/PNR01', 'espece', 'Baie de Somme').label).toBe(
      'Retour au parc naturel régional de Baie de Somme',
    )
    // Taxon / espèce : juxtaposition (« la classe Aves »), jamais « de ».
    expect(resolveBack('/taxon/classe/189', 'espece', 'Aves').label).toBe('Retour à la classe Aves')
    expect(resolveBack('/espece/60586', 'espece', 'Merle noir').label).toBe(
      "Retour à l'espèce Merle noir",
    )
  })

  it('AC5 — nom absent ⇒ libellé catégoriel, mais l’href contextuel est CONSERVÉ', () => {
    // ⛔ Ne jamais supprimer le retour contextuel faute de nom : régression pire.
    expect(resolveBack('/territoire/com/80001', 'espece')).toEqual({
      href: '/territoire/com/80001',
      label: 'Retour au territoire',
    })
    // Un nom vide ou blanc ne compte pas pour un nom (on n'écrit pas « Retour à la commune de  »).
    expect(resolveBack('/territoire/com/80001', 'espece', '   ').label).toBe('Retour au territoire')
    expect(resolveBack('/espece/60586', 'espece', null).label).toBe("Retour à l'espèce")
  })

  it('garde-fou — les libellés catégoriels historiques sont INCHANGÉS', () => {
    expect(resolveBack('/espece/60586', 'espece').label).toBe("Retour à l'espèce")
    expect(resolveBack('/taxon/regne/1', 'espece').label).toBe('Retour au règne')
    expect(resolveBack('/taxon/phylum/2', 'espece').label).toBe("Retour à l'embranchement")
    expect(resolveBack('/taxon/classe/189', 'espece').label).toBe('Retour à la classe')
    expect(resolveBack('/taxon/ordre/4', 'espece').label).toBe("Retour à l'ordre")
    expect(resolveBack('/taxon/famille/10000', 'espece').label).toBe('Retour à la famille')
    expect(resolveBack('/territoires', 'territoire').label).toBe('Retour aux territoires')
  })

  it('garde-fou — l’href contextuel des routes dynamiques est rendu TEL QUEL', () => {
    expect(resolveBack('/espece/60586', 'espece').href).toBe('/espece/60586')
    expect(resolveBack('/taxon/classe/189', 'espece').href).toBe('/taxon/classe/189')
    expect(resolveBack('/territoire/com/80021', 'espece').href).toBe('/territoire/com/80021')
  })

  it('une provenance non reconnue retombe sur le monde de la PAGE, jamais sur un libellé faux', () => {
    // `/taxon/genre/999` est refusé par `parseFromHref` (genre non routable) : s'il
    // arrivait quand même ici, le repli intrinsèque est la seule réponse honnête.
    expect(resolveBack('/taxon/genre/999', 'espece')).toEqual({
      href: ACCUEIL_ESPECES,
      label: 'Toutes les espèces',
    })
    expect(resolveBack('https://evil.example/x', 'territoire')).toEqual({
      href: ACCUEIL_TERRITOIRES,
      label: 'Tous les territoires',
    })
  })
})

// ────────────────────────────────────────────────────────────────────────────
// AC-T2 — test de PROPRIÉTÉ : href et label désignent le MÊME monde
// ────────────────────────────────────────────────────────────────────────────

/** Corpus couvrant les 5 familles de `parseFromHref`, validé par elle ci-dessous. */
const CORPUS = [
  '/especes',
  '/especes?classe=Aves&groupe=Oiseaux&repr=radial',
  '/territoires',
  '/espece/60586',
  '/espece/1',
  '/taxon/regne/1',
  '/taxon/phylum/2',
  '/taxon/classe/189',
  '/taxon/ordre/4',
  '/taxon/famille/186141',
  '/territoire/com/80021',
  '/territoire/znieff/220005064',
  '/territoire/ens/ENS80_12',
  '/territoire/pnr/PNR01',
  '/territoire/rnn/RNN042',
  '/territoire/epci/200069433',
  '/territoire/mailles/E058N309',
] as const

/** Monde désigné par une DESTINATION, dérivé du chemin seul. */
function mondeDuHref(href: string): 'espece' | 'territoire' | null {
  if (/^\/especes\/?(\?|$)/.test(href) || /^\/(espece|taxon)\//.test(href)) return 'espece'
  if (/^\/territoires\/?$/.test(href) || /^\/territoire\//.test(href)) return 'territoire'
  return null
}

/**
 * Monde désigné par un LIBELLÉ, dérivé du vocabulaire seul — indépendamment du
 * href. C'est cette indépendance qui rend le test non tautologique : il compare
 * deux dérivations qui n'ont aucun code en commun avec `resolveBack`.
 */
const MOTS_ESPECE = /espèces?\b|règne|embranchement|classe|ordre|famille/i
const MOTS_TERRITOIRE =
  /territoires?\b|commune|ZNIEFF|espace naturel sensible|parc naturel régional|réserve naturelle nationale|intercommunalité|maille/i

function mondeDuLabel(label: string): 'espece' | 'territoire' | null {
  const e = MOTS_ESPECE.test(label)
  const t = MOTS_TERRITOIRE.test(label)
  if (e === t) return null // ni l'un ni l'autre, ou ambigu ⇒ échec explicite
  return e ? 'espece' : 'territoire'
}

describe('⭐⭐ AC-T2 — le monde du href EST le monde du libellé', () => {
  it('le corpus est bien accepté par `parseFromHref` (sinon le test ne mesure rien)', () => {
    CORPUS.forEach((from) => expect(parseFromHref(from), from).toBe(from))
  })

  it('les deux dérivations du monde sont non vacues (auto-contrôle de l’oracle)', () => {
    expect(mondeDuHref('/especes/')).toBe('espece')
    expect(mondeDuHref('/territoire/com/80021')).toBe('territoire')
    expect(mondeDuLabel('Retour aux espèces')).toBe('espece')
    expect(mondeDuLabel('Retour au territoire')).toBe('territoire')
    expect(mondeDuLabel('Bonjour')).toBeNull()
  })

  it('⭐⭐ pour TOUTE provenance acceptée (+ `null`) × les deux routes', () => {
    const provenances: (string | null)[] = [...CORPUS, null]
    const routes = ['espece', 'territoire'] as const

    provenances.forEach((from) => {
      routes.forEach((route) => {
        // Sans nom, puis avec un nom : les deux formes de libellé sont couvertes.
        ;[undefined, 'Rue'].forEach((nom) => {
          const { href, label } = resolveBack(from, route, nom)
          const mh = mondeDuHref(href)
          const ml = mondeDuLabel(label)
          const cas = `from=${from} route=${route} nom=${nom} → ${href} / ${label}`
          expect(mh, cas).not.toBeNull()
          expect(ml, cas).not.toBeNull()
          expect(ml, cas).toBe(mh)
        })
      })
    })
  })

  it('sans provenance, le monde rendu est TOUJOURS celui de la route (repli intrinsèque)', () => {
    expect(mondeDuHref(resolveBack(null, 'espece').href)).toBe('espece')
    expect(mondeDuHref(resolveBack(null, 'territoire').href)).toBe('territoire')
  })
})

// ────────────────────────────────────────────────────────────────────────────
// AC-T3 — gardes STATIQUES (patron `maxZoomCablage2615.test.ts` : source-scan)
// ────────────────────────────────────────────────────────────────────────────

const LIB = path.resolve(__dirname, '..')
const SRC_BACKNAV = fs.readFileSync(path.join(LIB, 'backNavigation.ts'), 'utf8')

/** Lignes de CODE — les commentaires ont le droit de nommer ce qu'ils interdisent. */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l)).join('\n')

describe('AC-T3.1 — le résolveur ne peut pas apprendre le tenant', () => {
  const code = codeDe(SRC_BACKNAV)

  it('⛔ n’importe ni `landingFor` ni `homeFor`', () => {
    // La whitelist d'`appMode.test.ts` couvre déjà `landingFor` — PAS `homeFor`.
    // C'est le trou que le cadrage a failli creuser.
    expect(code).not.toMatch(/\blandingFor\b/)
    expect(code).not.toMatch(/\bhomeFor\b/)
    expect(code).not.toMatch(/from\s+['"]@?\/?.*appMode(Core)?['"]/)
  })

  it('⛔ ne mentionne ni `app_mode` ni `default_world`, et ne fait aucune I/O', () => {
    expect(code).not.toMatch(/app_mode|default_world|admin_config/)
    expect(code).not.toMatch(/\bpool\b|process\.env|\bfetch\(/)
  })
})

describe('AC-T3.3 — l’arité est figée', () => {
  it('⭐ `resolveBack.length === 3` — un 4ᵉ paramètre est inécrivable', () => {
    // Analogue direct de `homeFor.length === 1` : rend le mauvais appel impossible,
    // pas seulement détecté. Un défaut de valeur sur `nom` ferait tomber à 2.
    expect(resolveBack.length).toBe(3)
  })
})

// ────────────────────────────────────────────────────────────────────────────
// AC-T4 — parité de valeur avec `appModeCore`, SANS import croisé
// ────────────────────────────────────────────────────────────────────────────

describe('AC-T4 — couplage par TEST, pas par import (D7)', () => {
  it('les accueils littéraux égalent les cibles canoniques d’`appModeCore`', () => {
    expect(ACCUEIL_ESPECES).toBe(homeFor('espece'))
    expect(ACCUEIL_TERRITOIRES).toBe(homeFor('territoire'))
  })

  it('AC6 — et ils portent le slash final (`trailingSlash: true`, zéro 308)', () => {
    expect(ACCUEIL_ESPECES).toBe('/especes/')
    expect(ACCUEIL_TERRITOIRES).toBe('/territoires/')
  })

  it('AC6 — aucune cible produite par le résolveur ne déclenchera de 308 de racine', () => {
    // Le seul cas où l'on normalise : les racines home, dont la valeur reçue du query
    // param (`/especes`) est non slashée par construction (`FROM_HOME`).
    expect(resolveBack('/especes', 'espece').href).toBe('/especes/')
    expect(resolveBack('/territoires', 'territoire').href).toBe('/territoires/')
  })

  it('accueil Espèce filtré : racine slashée, requête conservée (le retour restaure les filtres)', () => {
    expect(resolveBack('/especes?classe=Aves&repr=radial', 'espece')).toEqual({
      href: '/especes/?classe=Aves&repr=radial',
      label: 'Retour aux espèces',
    })
  })
})
