// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-15 (AC9, AC10, AC11) : le « Reste à faire » de l'Accueil de l'admin.
 *
 * `resteAFaire` lit les valeurs STOCKÉES des clés publiques, jamais la configuration fusionnée
 * avec les défauts : la fusion remplace un logo absent par celui du produit et une source absente
 * par « GeoNature », et l'Accueil ne verrait plus rien à faire sur une instance vierge.
 */
import { describe, it, expect } from 'vitest'
import { resteAFaire, type ItemResteAFaire } from '../resteAFaire'
import { GENERIC_PRODUCT_NAME } from '../productIdentity'
import { estClePubliqueAdmin } from '../adminConfig'
import { NAV_ITEMS } from '@/components/admin/adminNav'

/** Une instance réglée : rien à faire, quel que soit le mode. */
const REGLEE = {
  logo: { data: 'data:image/png;base64,AAAA', alt: 'Logo', href: '/' },
  seo: { title: 'Observatoire de la biodiversité des Hauts-de-France', data_provider: 'Réseau naturaliste exemple' },
  territories_config: [{ key: 'com', label: 'Communes', enabled: true, order: 0 }],
}

const phrases = (items: ItemResteAFaire[]) => items.map((i) => i.phrase)

describe('AC9 : liste vide sur une instance réglée', () => {
  it.each(['territoire', 'espece', 'dual'] as const)('mode %s : aucun item', (mode) => {
    expect(resteAFaire(REGLEE, { mode })).toEqual([])
  })
})

describe('AC9, item 1 : « Ajouter votre logo »', () => {
  const cas: Array<[string, unknown, boolean]> = [
    ['aucune ligne `logo`', undefined, true],
    ['`logo.data` absent', { alt: 'Logo' }, true],
    ['`logo.data` vide (logo retiré)', { data: '' }, true],
    ['`logo.data` blanc', { data: '   ' }, true],
    ['`logo.data` à null', { data: null }, true],
    ['un logo stocké', { data: 'data:image/png;base64,AAAA' }, false],
  ]
  it.each(cas)('%s → présent : %s', (_nom, logo, present) => {
    const items = resteAFaire({ ...REGLEE, logo }, { mode: 'dual' })
    expect(phrases(items).includes('Ajouter votre logo')).toBe(present)
  })

  it('mène à Identité visuelle', () => {
    const [item] = resteAFaire({ ...REGLEE, logo: undefined }, { mode: 'dual' })
    expect(item).toEqual({ phrase: 'Ajouter votre logo', href: '/admin/identite' })
  })
})

describe('AC9, item 2 : « Donner un titre à votre observatoire »', () => {
  const cas: Array<[string, unknown, boolean]> = [
    ['aucune ligne `seo`', undefined, true],
    ['`seo.title` absent', { data_provider: 'Réseau naturaliste exemple' }, true],
    ['`seo.title` vide', { title: '', data_provider: 'Réseau naturaliste exemple' }, true],
    ['`seo.title` au nom générique du produit', { title: GENERIC_PRODUCT_NAME, data_provider: 'Réseau naturaliste exemple' }, true],
    ['nom générique entouré de blancs', { title: `  ${GENERIC_PRODUCT_NAME} `, data_provider: 'Réseau naturaliste exemple' }, true],
    ['un titre propre', { title: 'Biodiv’HdF', data_provider: 'Réseau naturaliste exemple' }, false],
  ]
  it.each(cas)('%s → présent : %s', (_nom, seo, present) => {
    const items = resteAFaire({ ...REGLEE, seo }, { mode: 'dual' })
    expect(phrases(items).includes('Donner un titre à votre observatoire')).toBe(present)
  })

  it('mène à Identité visuelle', () => {
    const items = resteAFaire({ ...REGLEE, seo: { data_provider: 'Réseau naturaliste exemple' } }, { mode: 'dual' })
    expect(items).toEqual([{ phrase: 'Donner un titre à votre observatoire', href: '/admin/identite' }])
  })
})

describe('AC9, item 3 : « Vérifier la source citée dans vos exports »', () => {
  const cas: Array<[string, unknown, boolean]> = [
    ['aucune ligne `seo` (défaut « GeoNature »)', undefined, true],
    ['`seo.data_provider` absent', { title: 'Biodiv’HdF' }, true],
    // Les exports font `data_provider || 'GeoNature'` : une chaîne vide cite le défaut.
    ['`seo.data_provider` vide', { title: 'Biodiv’HdF', data_provider: '' }, true],
    ['une source stockée', { title: 'Biodiv’HdF', data_provider: 'Réseau naturaliste exemple' }, false],
    // Stockée, même identique au défaut : l'admin l'a choisie, il n'y a rien à vérifier.
    ['« GeoNature » stocké', { title: 'Biodiv’HdF', data_provider: 'GeoNature' }, false],
  ]
  it.each(cas)('%s → présent : %s', (_nom, seo, present) => {
    const items = resteAFaire({ ...REGLEE, seo }, { mode: 'dual' })
    expect(phrases(items).includes('Vérifier la source citée dans vos exports')).toBe(present)
  })

  it('mène à la carte « Crédits et citation » d’Identité visuelle, par son ancre (story backlog-admin-16)', () => {
    const items = resteAFaire({ ...REGLEE, seo: { title: 'Biodiv’HdF' } }, { mode: 'dual' })
    // L'ancre est celle que pose `IdentitePageClient.tsx` (son test la fige aussi).
    expect(items).toEqual([
      { phrase: 'Vérifier la source citée dans vos exports', href: '/admin/identite#credits-et-citation' },
    ])
  })
})

describe('AC9, item 4 : « Proposer au moins un type de territoire »', () => {
  const aucun = [
    { key: 'com', label: 'Communes', enabled: false, order: 0 },
    { key: 'epci', label: 'Intercommunalités', enabled: false, order: 1 },
  ]

  it.each(['territoire', 'dual'] as const)('mode %s, aucun type proposé → présent, mène aux types de territoire', (mode) => {
    expect(resteAFaire({ ...REGLEE, territories_config: aucun }, { mode })).toEqual([
      { phrase: 'Proposer au moins un type de territoire', href: '/admin/territoires' },
    ])
  })

  it('jamais réglé (aucune ligne) : tous les types sont proposés, rien à faire', () => {
    expect(resteAFaire({ ...REGLEE, territories_config: undefined }, { mode: 'dual' })).toEqual([])
  })

  it('un seul type proposé suffit', () => {
    const un = [aucun[0], { ...aucun[1], enabled: true }]
    expect(resteAFaire({ ...REGLEE, territories_config: un }, { mode: 'territoire' })).toEqual([])
  })
})

describe('AC11 : en mode Espèces seul, rien ne renvoie au groupe Territoires', () => {
  it('aucun type de territoire proposé : pas d’item, le monde n’est pas publié', () => {
    const aucun = [{ key: 'com', label: 'Communes', enabled: false, order: 0 }]
    expect(resteAFaire({ ...REGLEE, territories_config: aucun }, { mode: 'espece' })).toEqual([])
  })

  it('instance vierge en mode Espèces : aucun lien vers une page Territoires', () => {
    for (const item of resteAFaire({}, { mode: 'espece' })) {
      expect(item.href.startsWith('/admin/territoires')).toBe(false)
    }
  })
})

describe('AC9 : instance vierge, ordre et forme des items', () => {
  it('les quatre items, dans l’ordre de la story, chaque phrase commençant par un verbe', () => {
    const items = resteAFaire({ territories_config: [{ key: 'com', label: 'Communes', enabled: false, order: 0 }] }, { mode: 'dual' })
    expect(phrases(items)).toEqual([
      'Ajouter votre logo',
      'Donner un titre à votre observatoire',
      'Vérifier la source citée dans vos exports',
      'Proposer au moins un type de territoire',
    ])
    // Le premier mot est un infinitif (règle 1 du guide de rédaction).
    for (const p of phrases(items)) expect(p.split(' ')[0]).toMatch(/(er|ir|re)$/)
  })

  it('chaque lien mène à une page du registre de navigation (l’ancre d’une carte mise à part)', () => {
    const hrefs = new Set<string>(NAV_ITEMS.map((e) => e.href))
    for (const item of resteAFaire({}, { mode: 'dual' })) expect(hrefs.has(item.href.split('#')[0])).toBe(true)
  })
})

describe('AC10 : discrétion, seules les clés publiques sont lues', () => {
  const PIEGE = {
    // Une clé server-only, piégée : si elle était lue, l'objet ou le getter le dirait.
    get admin_auth(): unknown {
      throw new Error('`admin_auth` a été lue')
    },
    login_attempts: { count: 99 },
    site_access: { enabled: true, version: 3 },
    analytics_config: { enabled: false },
  }

  it('une clé non publique piégée n’influe sur rien et n’est jamais lue', () => {
    const avecPiege = Object.defineProperties({ ...REGLEE }, Object.getOwnPropertyDescriptors(PIEGE))
    expect(resteAFaire(avecPiege, { mode: 'dual' })).toEqual([])
  })

  it('chaque clé effectivement lue passe `estClePubliqueAdmin` (sonde par Proxy)', () => {
    const lues = new Set<string>()
    const sonde = new Proxy({ ...REGLEE, login_attempts: { count: 99 } } as Record<string, unknown>, {
      get(cible, cle, recepteur) {
        if (typeof cle === 'string') lues.add(cle)
        return Reflect.get(cible, cle, recepteur)
      },
    })
    for (const mode of ['territoire', 'espece', 'dual'] as const) resteAFaire(sonde, { mode })
    expect(lues.size).toBeGreaterThan(0)
    for (const cle of lues) expect(estClePubliqueAdmin(cle), `clé lue : ${cle}`).toBe(true)
  })

  it('une valeur publique déguisée sous une clé non publique ne compte pas', () => {
    // `logo` caché sous un nom inconnu : l'item « Ajouter votre logo » reste dû.
    const items = resteAFaire({ seo: REGLEE.seo, territories_config: REGLEE.territories_config, logo_prive: REGLEE.logo }, { mode: 'dual' })
    expect(phrases(items)).toEqual(['Ajouter votre logo'])
  })

  it('aucun item ne parle du mot de passe, de l’accès protégé ni de la mesure d’audience', () => {
    const tout = phrases(resteAFaire({}, { mode: 'dual' })).join(' ')
    expect(tout).not.toMatch(/mot de passe|accès|audience|fréquentation/i)
    for (const item of resteAFaire({}, { mode: 'dual' })) {
      expect(['/admin/securite', '/admin/analytics']).not.toContain(item.href)
    }
  })
})
