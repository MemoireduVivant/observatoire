// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-06-enregistrement-atomique`, AC13 : un seul module de messages, une constante
 * par cause, et aucune cause connue qui retombe sur le filet.
 */
import { describe, it, expect } from 'vitest'
import * as messages from '../adminMessagesEcriture'
import {
  MESSAGE_FILET_ENREGISTREMENT,
  MESSAGE_SESSION_EXPIREE,
  messageConflitVersion,
  messageEchecEcriture,
  messageTableAbsente,
} from '../adminMessagesEcriture'

describe('messages d’écriture admin', () => {
  it('une cause connue ne retombe jamais sur le filet', () => {
    const causes: [string, string][] = [
      ['session expirée', messageEchecEcriture(401, { error: 'Non autorisé' })],
      ['champ refusé', messageEchecEcriture(422, { error: 'x', cle: 'theme', champ: 'accent_color', raison: 'Couleur invalide' })],
      ['refus rédigé sans clé', messageEchecEcriture(422, { error: 'Image trop lourde pour `logo.data`' })],
    ]
    for (const [nom, message] of causes) expect(message, nom).not.toBe(MESSAGE_FILET_ENREGISTREMENT)
    expect(causes[0][1]).toBe(MESSAGE_SESSION_EXPIREE)
    expect(causes[0][1]).toMatch(/toujours affichés/)
  })

  it('tout le reste prend le filet, jamais `undefined`', () => {
    for (const [statut, corps] of [
      [500, { error: 'Erreur de sauvegarde' }],
      [400, { error: 'Unknown section key' }],
      [403, { error: 'CSRF check failed' }],
      [422, null],
      [422, {}],
      [422, { error: '' }],
      [502, null],
    ] as const) {
      expect(messageEchecEcriture(statut, corps)).toBe(MESSAGE_FILET_ENREGISTREMENT)
    }
  })

  it('le filet demande l’heure exacte ; la table absente nomme table, schéma et script', () => {
    expect(MESSAGE_FILET_ENREGISTREMENT).toMatch(/heure exacte/)
    const m = messageTableAbsente('choropleth_config', 'mdv', 'scripts/create_web_choropleth_config.sql')
    expect(m).toMatch(/choropleth_config/)
    expect(m).toMatch(/schéma mdv/)
    expect(m).toMatch(/rien ne se réparera en réessayant/)
  })

  it('aucun tiret cadratin dans un texte d’écran (typographie française)', () => {
    const textes = [
      ...Object.values(messages).filter((v): v is string => typeof v === 'string'),
      messages.messageRefusValeur({ cle: 'theme', champ: 'accent_color', raison: 'Couleur invalide.' }),
      messages.messageTableAbsente('choropleth_config', 'web', 'scripts/x.sql'),
      messages.messageConflitVersion(['le panneau « Couches »']),
      messages.messageConflitVersion([]),
    ]
    expect(textes.length).toBeGreaterThanOrEqual(5)
    for (const t of textes) expect(t).not.toMatch(/—/)
    // La raison qui finit par un point n'en produit pas deux.
    expect(textes.join(' ')).not.toMatch(/\.\./)
  })

  it('story backlog-admin-14b (AC9b) : le conflit nomme les réglages et demande de recharger', () => {
    expect(messageConflitVersion(['le panneau « Couches »', 'les couleurs'])).toBe(
      'Ces réglages ont été modifiés ailleurs depuis l’ouverture de la page : le panneau « Couches », les couleurs. Rechargez la page pour voir la version actuelle.'
    )
    // Sans libellé (clés inconnues filtrées en amont), la phrase reste entière, sans « :  . ».
    expect(messageConflitVersion([])).toBe(
      'Ces réglages ont été modifiés ailleurs depuis l’ouverture de la page. Rechargez la page pour voir la version actuelle.'
    )
  })
})

// Story backlog-sommaire-14a (AC12) : mot pour mot, la garde de rédaction ne lit pas `src/lib/**`.
describe('le 409 `layout_illisible`', () => {
  const corps = (champ?: string) => ({ error: 'layout_illisible', cle: 'layout_config_monde', raison: 'x', inconnus: ['version'], ...(champ ? { champ } : {}) })

  it('nomme les sections du monde refusé', () => {
    expect(messageEchecEcriture(409, corps('mondes.espece'))).toBe(
      'Les sections des fiches espèce et taxon contiennent des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
    )
    expect(messageEchecEcriture(409, corps('mondes.territoire'))).toBe(
      'Les sections des pages territoire contiennent des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
    )
  })

  it('un refus de la ligne entière (sans monde nommé) dit le rangement des graphiques', () => {
    expect(messageEchecEcriture(409, corps())).toBe(
      'Le rangement des graphiques contient des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
    )
  })

  it('un autre 409 reste au filet', () => {
    expect(messageEchecEcriture(409, { error: 'autre' })).toBe(MESSAGE_FILET_ENREGISTREMENT)
  })
})
