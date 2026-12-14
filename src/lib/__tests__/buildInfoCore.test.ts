// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-22 (AC1 à AC5, AC9) : le noyau PUR de la version du logiciel.
 *
 * La chaîne de résolution (D9) a un ordre strict, et chaque étape doit pouvoir échouer sans
 * casser la suivante : une variable mal posée, un `build-info.json` corrompu ou un `package.json`
 * illisible font passer à l'étape d'après, jamais afficher une chaîne arbitraire.
 */
import { describe, it, expect, vi } from 'vitest'
import {
  resolveBuildInfo,
  formaterVersion,
  shaValide,
  type LecturesBuildInfo,
} from '../buildInfoCore'

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const SHA_2 = '0123456789abcdef0123456789abcdef01234567'

/** Lectures neutres : rien sur disque, sauf ce que le test surcharge. */
function lectures(sur: Partial<LecturesBuildInfo> = {}): LecturesBuildInfo {
  return {
    buildInfoJson: () => null,
    packageJson: () => null,
    buildIdMtime: () => null,
    ...sur,
  }
}

describe('AC1 / D9 : chaîne de résolution du SHA, ordre strict', () => {
  it('(1) `APP_COMMIT_SHA` gagne sur `build-info.json`', () => {
    const r = resolveBuildInfo(
      { APP_COMMIT_SHA: SHA },
      lectures({ buildInfoJson: () => ({ sha: SHA_2 }), packageJson: () => ({ version: '0.1.0' }) }),
    )
    expect(r.sha).toBe(SHA)
    // D1 : le SemVer n'est pas affiché à côté du SHA.
    expect(r.version).toBeNull()
  })

  it('(2) `build-info.json` quand la variable est absente', () => {
    const r = resolveBuildInfo({}, lectures({ buildInfoJson: () => ({ sha: SHA_2 }) }))
    expect(r.sha).toBe(SHA_2)
  })

  it('(3) SemVer de `package.json` quand aucun SHA n’est résoluble', () => {
    const r = resolveBuildInfo({}, lectures({ packageJson: () => ({ version: '0.1.0' }) }))
    expect(r).toEqual({ sha: null, version: '0.1.0', date: null })
  })

  it('(4) rien : les trois champs sont nuls', () => {
    expect(resolveBuildInfo({}, lectures())).toEqual({ sha: null, version: null, date: null })
  })

  it('ne lit pas `build-info.json` ni `package.json` quand la variable suffit', () => {
    const buildInfoJson = vi.fn(() => ({ sha: SHA_2 }))
    const packageJson = vi.fn(() => ({ version: '0.1.0' }))
    resolveBuildInfo({ APP_COMMIT_SHA: SHA, APP_BUILD_DATE: '2026-10-02T10:00:00Z' }, lectures({ buildInfoJson, packageJson }))
    expect(packageJson).not.toHaveBeenCalled()
  })

  it('un SHA majuscule est normalisé en minuscules', () => {
    expect(resolveBuildInfo({ APP_COMMIT_SHA: SHA.toUpperCase() }, lectures()).sha).toBe(SHA)
  })

  it('un SHA court (7 caractères) est accepté', () => {
    expect(resolveBuildInfo({ APP_COMMIT_SHA: 'a1b2c3d' }, lectures()).sha).toBe('a1b2c3d')
  })

  it('un `build-info.json` illisible (pas un objet, champ d’un autre type) passe à l’étape suivante', () => {
    for (const contenu of [null, 'abc', 42, [], { sha: 42 }, { autre: SHA }]) {
      const r = resolveBuildInfo({}, lectures({ buildInfoJson: () => contenu, packageJson: () => ({ version: '0.1.0' }) }))
      expect(r.sha, JSON.stringify(contenu)).toBeNull()
      expect(r.version).toBe('0.1.0')
    }
  })

  it('un SemVer malformé n’atteint jamais l’interface', () => {
    for (const version of ['', ' ', 'dev', '0.1', 'v0.1.0', '0.1.0\n', '<b>1.0.0</b>', 1, null]) {
      const r = resolveBuildInfo({}, lectures({ packageJson: () => ({ version }) }))
      expect(r.version, JSON.stringify(version)).toBeNull()
    }
  })

  it('un SemVer à pré-version est accepté', () => {
    expect(resolveBuildInfo({}, lectures({ packageJson: () => ({ version: '0.2.0-rc.1' }) })).version).toBe('0.2.0-rc.1')
  })
})

describe('AC2 : un SHA vide ou malformé passe à l’étape suivante', () => {
  it.each([
    ['vide', ''],
    ['espaces', '   '],
    ['non hexadécimal', 'zz'],
    ['trop court', 'a1b2c3'],
    ['64 caractères', 'a'.repeat(64)],
    ['saut de ligne non nettoyé', `${SHA}\n`],
    ['espace en tête', ` ${SHA}`],
    ['balise', '<script>'],
  ])('%s ⇒ ignoré', (_cas, valeur) => {
    expect(shaValide(valeur)).toBe(false)
    const r = resolveBuildInfo(
      { APP_COMMIT_SHA: valeur },
      lectures({ buildInfoJson: () => ({ sha: SHA_2 }) }),
    )
    expect(r.sha).toBe(SHA_2)
  })

  it('un SHA malformé dans `build-info.json` passe au SemVer', () => {
    const r = resolveBuildInfo(
      {},
      lectures({ buildInfoJson: () => ({ sha: 'zz' }), packageJson: () => ({ version: '0.1.0' }) }),
    )
    expect(r).toMatchObject({ sha: null, version: '0.1.0' })
  })
})

describe('AC3 : la date, trois sources dans l’ordre, jamais inventée', () => {
  const mtime = new Date('2026-09-30T08:00:00.000Z')

  it('`APP_BUILD_DATE` d’abord', () => {
    const r = resolveBuildInfo(
      { APP_BUILD_DATE: '2026-10-02T10:00:00Z' },
      lectures({ buildInfoJson: () => ({ date: '2026-10-01T10:00:00Z' }), buildIdMtime: () => mtime }),
    )
    expect(r.date).toBe('2026-10-02T10:00:00.000Z')
  })

  it('puis la date de `build-info.json`', () => {
    const r = resolveBuildInfo(
      {},
      lectures({ buildInfoJson: () => ({ date: '2026-10-01T10:00:00Z' }), buildIdMtime: () => mtime }),
    )
    expect(r.date).toBe('2026-10-01T10:00:00.000Z')
  })

  it('puis le mtime de `BUILD_ID`', () => {
    expect(resolveBuildInfo({}, lectures({ buildIdMtime: () => mtime })).date).toBe('2026-09-30T08:00:00.000Z')
  })

  it('une date invalide passe à la source suivante', () => {
    for (const invalide of ['', '  ', 'hier', '2026-13-45', '02/10/2026', '1759400000']) {
      const r = resolveBuildInfo(
        { APP_BUILD_DATE: invalide },
        lectures({ buildInfoJson: () => ({ date: invalide }), buildIdMtime: () => mtime }),
      )
      expect(r.date, invalide).toBe('2026-09-30T08:00:00.000Z')
    }
  })

  it('un mtime invalide ne rend aucune date', () => {
    expect(resolveBuildInfo({}, lectures({ buildIdMtime: () => new Date(Number.NaN) })).date).toBeNull()
  })

  it('aucune source, aucune date', () => {
    expect(resolveBuildInfo({ APP_COMMIT_SHA: SHA }, lectures()).date).toBeNull()
  })

  it('la date est résolue aussi dans le cas SemVer', () => {
    const r = resolveBuildInfo({}, lectures({ packageJson: () => ({ version: '0.1.0' }), buildIdMtime: () => mtime }))
    expect(r).toEqual({ sha: null, version: '0.1.0', date: '2026-09-30T08:00:00.000Z' })
  })
})

describe('AC5 / D10 : affichage selon le cas', () => {
  it('SHA connu et date : `Version a1b2c3d · 2 oct. 2026`, SHA complet en titre', () => {
    const v = formaterVersion({ sha: SHA, version: null, date: '2026-10-02T10:00:00.000Z' }, 'obs.example.org')
    expect(v).toEqual({
      libelle: 'Version a1b2c3d · 2 oct. 2026',
      titre: SHA,
      aCopier: `a1b2c3d (${SHA}) · 2026-10-02 · obs.example.org`,
    })
  })

  it('SHA connu sans date : `Version a1b2c3d`', () => {
    const v = formaterVersion({ sha: SHA, version: null, date: null }, 'obs.example.org')
    expect(v?.libelle).toBe('Version a1b2c3d')
    expect(v?.aCopier).toBe(`a1b2c3d (${SHA}) · obs.example.org`)
  })

  it('SemVer et date : `Version 0.1.0 · 2 oct. 2026` (Q-22)', () => {
    const v = formaterVersion({ sha: null, version: '0.1.0', date: '2026-10-02T10:00:00.000Z' }, 'obs.example.org')
    expect(v).toEqual({
      libelle: 'Version 0.1.0 · 2 oct. 2026',
      titre: null,
      aCopier: '0.1.0 · 2026-10-02 · obs.example.org',
    })
  })

  it('SemVer sans date : `Version 0.1.0`', () => {
    expect(formaterVersion({ sha: null, version: '0.1.0', date: null }, null)).toEqual({
      libelle: 'Version 0.1.0',
      titre: null,
      aCopier: '0.1.0',
    })
  })

  it('rien de résoluble : aucune ligne', () => {
    expect(formaterVersion({ sha: null, version: null, date: '2026-10-02T10:00:00.000Z' }, 'obs.example.org')).toBeNull()
  })

  it('fuseau Europe/Paris autour de minuit UTC', () => {
    // 1er octobre 23 h 30 UTC = 2 octobre 1 h 30 à Paris (heure d'été).
    const v = formaterVersion({ sha: SHA, version: null, date: '2026-10-01T23:30:00.000Z' }, null)
    expect(v?.libelle).toBe('Version a1b2c3d · 2 oct. 2026')
    expect(v?.aCopier).toBe(`a1b2c3d (${SHA}) · 2026-10-02`)
    // 2 octobre 21 h 59 UTC = 2 octobre 23 h 59 à Paris.
    expect(formaterVersion({ sha: SHA, version: null, date: '2026-10-02T21:59:00.000Z' }, null)?.libelle)
      .toBe('Version a1b2c3d · 2 oct. 2026')
    // 2 octobre 22 h 00 UTC = 3 octobre minuit à Paris.
    expect(formaterVersion({ sha: SHA, version: null, date: '2026-10-02T22:00:00.000Z' }, null)?.libelle)
      .toBe('Version a1b2c3d · 3 oct. 2026')
  })

  it('aucun cas ne rend `dev`, `undefined`, `null` ni une chaîne vide', () => {
    const cas = [
      { sha: SHA, version: null, date: null },
      { sha: SHA, version: null, date: '2026-10-02T10:00:00.000Z' },
      { sha: null, version: '0.1.0', date: null },
      { sha: null, version: '0.1.0', date: '2026-10-02T10:00:00.000Z' },
    ]
    for (const info of cas) {
      for (const hote of [null, '', 'obs.example.org']) {
        const v = formaterVersion(info, hote)
        expect(v).not.toBeNull()
        for (const texte of [v!.libelle, v!.aCopier]) {
          expect(texte).not.toMatch(/\bdev\b|undefined|null|· ·|· $|^ ·/)
          expect(texte.trim()).not.toBe('')
        }
      }
    }
  })
})

describe('AC9 : l’hôte de la chaîne copiée', () => {
  it('garde un hôte avec port', () => {
    expect(formaterVersion({ sha: null, version: '0.1.0', date: null }, 'localhost:3000')?.aCopier).toBe('0.1.0 · localhost:3000')
  })

  it('écarte un en-tête `host` malformé plutôt que de le recopier', () => {
    for (const hote of ['  ', 'a b', 'evil.example/<script>', 'x'.repeat(300)]) {
      expect(formaterVersion({ sha: null, version: '0.1.0', date: null }, hote)?.aCopier, hote).toBe('0.1.0')
    }
  })
})
