// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur du lien « Code source » : adresse rendue selon la variable `APP_SOURCE_CODE_URL` et la
 * version de `package.json`. Une variable refusée ou une version illisible rend toujours une
 * adresse du dépôt public, jamais l'adresse de l'instance ni une chaîne arbitraire.
 */
import { describe, expect, it } from 'vitest'
import { LONGUEUR_MAX_ADRESSE, resoudreLienCodeSource } from '../lienCodeSourceCore'
import { semverValide } from '../buildInfoCore'
import { GENERIC_PRODUCT_URL, SOURCE_REPOSITORY_URL } from '../productIdentity'

const DEFAUT_020 = 'https://github.com/memoireduvivant/observatoire/tree/v0.2.0'
const RACINE = 'https://github.com/memoireduvivant/observatoire'
const FORGE_GABARIT = 'https://forge.example/org/depot/src/tag/v{version}'

const lien = (valeur: string | undefined, version: unknown) => resoudreLienCodeSource(valeur, version).lien
const refusee = (valeur: string | undefined, version: unknown) =>
  resoudreLienCodeSource(valeur, version).variableRefusee

describe('variable absente : le dépôt public, à l’étiquette de la version servie', () => {
  it.each([[undefined], [''], ['   '], ['\t\n']])('valeur %j', (valeur) => {
    expect(lien(valeur, '0.2.0')).toBe(DEFAUT_020)
    expect(refusee(valeur, '0.2.0')).toBe(false)
  })

  it('une préversion garde son suffixe dans l’étiquette', () => {
    expect(lien(undefined, '0.2.0-rc.1')).toBe(`${RACINE}/tree/v0.2.0-rc.1`)
  })

  it('le défaut est bien l’adresse du dépôt public déclarée avec l’identité du produit', () => {
    expect(SOURCE_REPOSITORY_URL).toBe(RACINE)
  })
})

describe('variable posée et valide', () => {
  it('chaque `{version}` est remplacé par la version servie', () => {
    expect(lien(FORGE_GABARIT, '0.2.0')).toBe('https://forge.example/org/depot/src/tag/v0.2.0')
    expect(lien('https://forge.example/{version}/arbre/v{version}', '1.4.2')).toBe(
      'https://forge.example/1.4.2/arbre/v1.4.2',
    )
    expect(refusee(FORGE_GABARIT, '0.2.0')).toBe(false)
  })

  it('sans `{version}`, l’adresse est rendue telle quelle', () => {
    expect(lien('https://forge.example/org/depot', '0.2.0')).toBe('https://forge.example/org/depot')
    expect(lien('https://forge.example', '0.2.0')).toBe('https://forge.example')
    expect(lien('HTTPS://forge.example/org/depot', '0.2.0')).toBe('HTTPS://forge.example/org/depot')
  })

  it('les espaces qui l’entourent sont coupés', () => {
    expect(lien('  https://forge.example/org/depot \n', '0.2.0')).toBe('https://forge.example/org/depot')
  })
})

describe('variable refusée : le défaut, et le refus est signalé', () => {
  it.each([
    ['http, non chiffré', 'http://forge.example/org/depot'],
    ['javascript:', 'javascript:alert(1)'],
    ['ftp', 'ftp://forge.example/org/depot'],
    ['data:', 'data:text/html,<p>x</p>'],
    ['adresse relative', '/code'],
    ['sans protocole', 'forge.example/x'],
    ['relative au protocole', '//forge.example/x'],
    // `new URL` seule les lit absolues ; le navigateur, sur une page en https, les résout vers l'instance.
    ['https sans barre', 'https:forge.example/x'],
    ['https à une barre', 'https:/forge.example/x'],
    ['https à une barre inverse', 'https:\\forge.example/x'],
    ['avec identifiants', 'https://u:p@forge.example/x'],
    ['avec un nom d’utilisateur seul', 'https://u@forge.example/x'],
    ['illisible', 'https://'],
    ['espace à l’intérieur', 'https://forge.example/org depot'],
    ['saut de ligne à l’intérieur', 'https://forge.example/org\ndepot'],
    ['trop longue', `https://forge.example/${'a'.repeat(LONGUEUR_MAX_ADRESSE)}`],
  ])('%s', (_cas, valeur) => {
    expect(lien(valeur, '0.2.0')).toBe(DEFAUT_020)
    expect(refusee(valeur, '0.2.0')).toBe(true)
  })

  it('une adresse de 2 048 caractères passe, une de 2 049 est refusée', () => {
    const base = 'https://forge.example/'
    const juste = base + 'a'.repeat(LONGUEUR_MAX_ADRESSE - base.length)
    expect(juste).toHaveLength(2048)
    expect(lien(juste, '0.2.0')).toBe(juste)
    expect(refusee(juste + 'a', '0.2.0')).toBe(true)
  })

  it('la longueur se mesure après le remplacement de `{version}`', () => {
    const base = 'https://forge.example/v{version}/'
    const remplie = base + 'a'.repeat(LONGUEUR_MAX_ADRESSE - base.length)
    expect(remplie).toHaveLength(2048)
    // `{version}` (9 caractères) devient `10.20.30` (8) : 2 047 caractères, admise.
    expect(lien(remplie, '10.20.30')).toBe(remplie.replace('{version}', '10.20.30'))
    // `10.20.300` (9 caractères) : 2 048, admise ; `10.20.3000` (10) : 2 049, refusée.
    expect(refusee(remplie, '10.20.300')).toBe(false)
    expect(refusee(remplie, '10.20.3000')).toBe(true)
  })
})

describe('version illisible : jamais d’étiquette inventée', () => {
  it.each([[null], [undefined], ['dev'], ['0.2'], ['v0.2.0'], [' 0.2.0'], [20], [{}]])('version %j', (version) => {
    // Variable absente : la racine du dépôt public, sans étiquette.
    expect(lien(undefined, version)).toBe(RACINE)
    // Variable avec `{version}` : la racine du dépôt public, sans étiquette.
    expect(lien(FORGE_GABARIT, version)).toBe(RACINE)
    expect(refusee(FORGE_GABARIT, version)).toBe(false)
    // Variable sans `{version}` : telle quelle.
    expect(lien('https://forge.example/org/depot', version)).toBe('https://forge.example/org/depot')
    // Variable refusée : la racine aussi, et le refus est signalé.
    expect(lien('javascript:alert(1)', version)).toBe(RACINE)
    expect(refusee('javascript:alert(1)', version)).toBe(true)
  })
})

describe('le lien ne mène jamais à l’instance ni au site du produit par repli', () => {
  it('aucun repli ne rend l’adresse générique du produit', () => {
    const replis = [lien(undefined, '0.2.0'), lien(undefined, null), lien('http://x.example', '0.2.0')]
    for (const r of replis) {
      expect(r.startsWith(GENERIC_PRODUCT_URL)).toBe(false)
      expect(r.startsWith(SOURCE_REPOSITORY_URL)).toBe(true)
    }
  })
})

describe('motif SemVer partagé avec la ligne de version de l’admin', () => {
  it('reconnaît les versions publiées et refuse le reste', () => {
    expect(semverValide('0.2.0')).toBe(true)
    expect(semverValide('0.2.0-rc.1')).toBe(true)
    expect(semverValide('1.0.0+build.5')).toBe(true)
    expect(semverValide('v0.2.0')).toBe(false)
    expect(semverValide('0.2')).toBe(false)
    expect(semverValide(null)).toBe(false)
    expect(semverValide(20)).toBe(false)
  })
})
