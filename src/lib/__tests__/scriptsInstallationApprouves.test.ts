// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde : toute dépendance qui porte un script d'installation est nommée dans `allowScripts` de
 * `package.json`, approuvée (`true`) ou refusée (`false`), sans version. npm 11 exécute encore un
 * script non approuvé en avertissant ; le jour où il les bloquera, un script oublié se taira sans
 * que l'installation ni la construction échouent. Une entrée épinglée (`paquet@1.2.3`) tomberait
 * à la montée suivante du paquet. Le verrou marque ces paquets par `hasInstallScript`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const RACINE = resolve(__dirname, '../../..')

type Verrou = { packages: Record<string, { hasInstallScript?: boolean }> }
type Paquet = { allowScripts?: Record<string, unknown> }

/** Nom du paquet depuis son chemin dans le verrou : `node_modules/a/node_modules/@b/c` donne `@b/c`. */
function nomDepuisChemin(chemin: string): string {
  return chemin.slice(chemin.lastIndexOf('node_modules/') + 'node_modules/'.length)
}

/** Ce qui manque ou déborde dans `allowScripts`, au regard du verrou. */
function ecarts(verrou: Verrou, paquet: Paquet) {
  const declares = paquet.allowScripts ?? {}
  const aScript = new Set(
    Object.entries(verrou.packages)
      // La racine (chemin vide) est le projet lui-même : son `postinstall` n'a pas à être approuvé.
      .filter(([chemin, p]) => chemin !== '' && p.hasInstallScript === true)
      .map(([chemin]) => nomDepuisChemin(chemin)),
  )
  return {
    nonNommes: [...aScript].filter((nom) => !Object.hasOwn(declares, nom)).sort(),
    // `@` après le premier caractère : une version ou une plage, jamais le préfixe d'un scope.
    avecVersion: Object.keys(declares).filter((cle) => cle.indexOf('@', 1) !== -1).sort(),
    nonBooleens: Object.entries(declares)
      .filter(([, valeur]) => typeof valeur !== 'boolean')
      .map(([cle]) => cle)
      .sort(),
  }
}

const lireJson = <T,>(fichier: string): T => JSON.parse(readFileSync(resolve(RACINE, fichier), 'utf8')) as T

describe('scripts d’installation : chaque paquet à script est approuvé ou refusé par son nom', () => {
  const verrou = lireJson<Verrou>('package-lock.json')
  const paquet = lireJson<Paquet>('package.json')

  it('le verrou du dépôt porte au moins un paquet à script (sinon la garde ne verrait rien)', () => {
    const avecScript = Object.entries(verrou.packages).filter(([c, p]) => c !== '' && p.hasInstallScript)
    expect(avecScript.length).toBeGreaterThan(0)
  })

  it('aucun paquet à script hors de `allowScripts`, aucune entrée épinglée, aucune valeur autre que vrai ou faux', () => {
    expect(ecarts(verrou, paquet)).toEqual({ nonNommes: [], avecVersion: [], nonBooleens: [] })
  })

  it('rougit quand un paquet du verrou gagne un script', () => {
    const copie: Verrou = structuredClone(verrou)
    copie.packages['node_modules/paquet-qui-gagne-un-script'] = { hasInstallScript: true }
    copie.packages['node_modules/a/node_modules/@portee/imbrique'] = { hasInstallScript: true }
    expect(ecarts(copie, paquet).nonNommes).toEqual(
      expect.arrayContaining(['@portee/imbrique', 'paquet-qui-gagne-un-script']),
    )
  })

  it('rougit sur une entrée épinglée ou qui n’est pas un booléen, et lit un scope comme un nom', () => {
    const copie: Paquet = { allowScripts: { esbuild: true, 'esbuild@0.28.2': true, '@portee/nom': 'oui' } }
    const r = ecarts({ packages: {} }, copie)
    expect(r.avecVersion).toEqual(['esbuild@0.28.2'])
    expect(r.nonBooleens).toEqual(['@portee/nom'])
  })
})
