// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-retour-fiche-monde-intrinseque` — AC-T2, second volet.
 *
 * ⭐ **Ce fichier est la moitié « qui rougira DEMAIN » du test de propriété.** Le test
 * de propriété d'`backNavigation.test.ts` parcourt un CORPUS écrit à la main : il
 * prouve que les familles connues aujourd'hui sont bien traitées, et resterait vert
 * le jour où quelqu'un ajoute une 5ᵉ famille à `parseFromHref` — le corpus ne la
 * contiendrait pas.
 *
 * C'est exactement comme ça que S2 est né : `FROM_HOME` a été ajouté à la whitelist
 * (story `prep-postepic10-5`, pour réparer le round-trip `?from=/especes`) sans que
 * `deriveBackLabel` l'apprenne. Résultat en production : « Retour aux territoires »
 * au-dessus d'une destination `/especes`. Personne n'a rien vu, aucun test n'a
 * rougi — l'E2E de l'époque avait même documenté l'incohérence comme acceptable.
 *
 * On compare donc les **listes littérales** des deux modules par analyse de source.
 * Une divergence est bloquante, pas silencieuse.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const LIB = path.resolve(__dirname, '..')
const SRC_PARSE = fs.readFileSync(path.join(LIB, 'parseFromHref.ts'), 'utf8')
const SRC_BACKNAV = fs.readFileSync(path.join(LIB, 'backNavigation.ts'), 'utf8')

/** Noms des constantes de whitelist déclarées par `parseFromHref.ts`. */
function famillesDeclarees(): string[] {
  return [...SRC_PARSE.matchAll(/^const\s+(FROM_[A-Z_]+)\s*=/gm)].map((m) => m[1]).sort()
}

/** Alternatives d'un groupe `(a|b|c)` d'une regex nommée de `parseFromHref.ts`. */
function alternativesDe(constante: string, groupe: number): string[] {
  const ligne = SRC_PARSE.match(new RegExp(`^const\\s+${constante}\\s*=\\s*(.+)$`, 'm'))
  expect(ligne, `constante ${constante} introuvable`).not.toBeNull()
  const groupes = [...ligne![1].matchAll(/\(([a-z0-9|]+)\)/g)]
  expect(groupes.length, `groupe ${groupe} absent de ${constante}`).toBeGreaterThan(groupe)
  return groupes[groupe][1].split('|').sort()
}

/** Clés d'un `Record` littéral de `backNavigation.ts`. */
function clesDuRecord(nom: string): string[] {
  const bloc = SRC_BACKNAV.match(new RegExp(`const\\s+${nom}\\s*:[^=]*=\\s*\\{([\\s\\S]*?)\\n\\}`, 'm'))
  expect(bloc, `record ${nom} introuvable dans backNavigation.ts`).not.toBeNull()
  return [...bloc![1].matchAll(/^\s*([a-z0-9]+)\s*:/gm)].map((m) => m[1]).sort()
}

describe('AC-T2 — aucune famille de provenance ne peut être ajoutée en silence', () => {
  it('⭐ `parseFromHref` déclare EXACTEMENT les 5 familles que le labelizer traite', () => {
    // Si ce test rougit, ce n'est pas lui qu'il faut corriger : c'est
    // `cibleContextuelle` de `src/lib/backNavigation.ts` qui doit apprendre la
    // nouvelle famille — sinon elle retombera muettement sur le repli de monde et
    // le visiteur perdra son contexte de retour, sans erreur, sans test rouge.
    // 5ᵉ famille : `FROM_ACCUEIL_ESPECES` (story `backlog-filtres-especes-1-etat-url`), traitée par
    // `cibleContextuelle` (branche `/especes?`).
    expect(famillesDeclarees()).toEqual(['FROM_ACCUEIL_ESPECES', 'FROM_ESPECE', 'FROM_HOME', 'FROM_TAXON', 'FROM_TERRITOIRE'])
  })

  it('⭐ les 7 types de territoire whitelistés ont tous une catégorie articulée', () => {
    // Un 8ᵉ type ajouté à `TERRITOIRE_CONFIG` + `parseFromHref` sans catégorie ici
    // dégraderait le retour de ses fiches en repli de monde, silencieusement.
    expect(clesDuRecord('CATEGORIE_TERRITOIRE')).toEqual(alternativesDe('FROM_TERRITOIRE', 0))
  })

  it('⭐ les 5 rangs supra routables ont tous une catégorie articulée', () => {
    expect(clesDuRecord('CATEGORIE_RANG')).toEqual(alternativesDe('FROM_TAXON', 0))
  })

  it('les extracteurs ne mesurent pas du vide (auto-contrôle)', () => {
    expect(famillesDeclarees()).toHaveLength(5)
    expect(clesDuRecord('CATEGORIE_TERRITOIRE')).toHaveLength(7)
    expect(clesDuRecord('CATEGORIE_RANG')).toHaveLength(5)
    expect(alternativesDe('FROM_HOME', 0)).toEqual(['especes', 'territoires'])
  })
})
