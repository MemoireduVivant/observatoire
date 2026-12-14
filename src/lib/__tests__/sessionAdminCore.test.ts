// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Table de vérité de la validité d'une session de l'admin : une session ne vaut que si elle porte
 * un `user`, la marque courante de l'identifiant qui l'a émise (numéro de version des sessions
 * pour l'admin, empreinte du haché pour l'opérateur) et une heure de connexion de moins de douze
 * heures. État illisible : refus.
 */
import { describe, it, expect } from 'vitest'
import { DUREE_SESSION_ADMIN_S, rotationExigee, sessionAdminValide, type EtatSessionsAdmin } from '../sessionAdminCore'

const CONNECTE_A = Math.floor(Date.now() / 1000)

const lu = (versionSessions: number, empreinteOperateur: string | null = null): EtatSessionsAdmin => ({
  kind: 'lu',
  versionSessions,
  empreinteOperateur,
})
const ILLISIBLE: EtatSessionsAdmin = { kind: 'illisible' }

const admin = (versionSessions?: unknown, connecteA: unknown = CONNECTE_A) => ({ user: { name: 'Admin', versionSessions, connecteA } })
const operateur = (empreinteOperateur?: unknown, connecteA: unknown = CONNECTE_A) => ({
  user: { name: 'Opérateur', isOperator: true, empreinteOperateur, connecteA },
})

describe('session absente ou sans user', () => {
  it.each([null, undefined, {}, { user: null }, { user: undefined }, { expires: '2099-01-01' }])(
    'refuse %j, quel que soit l’état',
    (session) => {
      expect(sessionAdminValide(session, lu(0))).toBe(false)
      expect(sessionAdminValide(session, lu(3, 'abc'))).toBe(false)
    },
  )

  it('refuse une valeur qui n’est pas un objet', () => {
    expect(sessionAdminValide('session', lu(0))).toBe(false)
    expect(sessionAdminValide(1, lu(0))).toBe(false)
  })
})

describe('session admin', () => {
  it('vaut quand sa version est celle de l’état', () => {
    expect(sessionAdminValide(admin(0), lu(0))).toBe(true)
    expect(sessionAdminValide(admin(4), lu(4))).toBe(true)
  })

  it('est refusée après un changement de mot de passe (version de l’état augmentée)', () => {
    expect(sessionAdminValide(admin(4), lu(5))).toBe(false)
  })

  it('est refusée si elle porte une version plus récente que l’état', () => {
    expect(sessionAdminValide(admin(6), lu(5))).toBe(false)
  })

  it('est refusée sans version : un jeton émis avant ce contrôle ne vaut plus', () => {
    expect(sessionAdminValide(admin(), lu(0))).toBe(false)
    expect(sessionAdminValide(admin(null), lu(0))).toBe(false)
  })

  it.each(['0', 1.5, NaN, -1, true])('est refusée avec une version qui n’est pas un entier positif ou nul : %j', (v) => {
    expect(sessionAdminValide(admin(v), lu(0))).toBe(false)
    expect(sessionAdminValide(admin(v), lu(1))).toBe(false)
  })

  it('ne vaut pas par l’empreinte opérateur : sans drapeau opérateur, seule la version compte', () => {
    const session = { user: { name: 'Admin', empreinteOperateur: 'abc', connecteA: CONNECTE_A } }
    expect(sessionAdminValide(session, lu(0, 'abc'))).toBe(false)
  })
})

describe('session opérateur', () => {
  it('vaut quand son empreinte est celle du haché courant', () => {
    expect(sessionAdminValide(operateur('abc'), lu(0, 'abc'))).toBe(true)
  })

  it('ne dépend pas de la version des sessions admin', () => {
    expect(sessionAdminValide(operateur('abc'), lu(7, 'abc'))).toBe(true)
  })

  it('est refusée après un changement du haché opérateur', () => {
    expect(sessionAdminValide(operateur('abc'), lu(0, 'def'))).toBe(false)
  })

  it('est refusée quand le haché opérateur n’est plus configuré', () => {
    expect(sessionAdminValide(operateur('abc'), lu(0, null))).toBe(false)
  })

  it.each([undefined, null, '', 12])('est refusée sans empreinte exploitable : %j', (e) => {
    expect(sessionAdminValide(operateur(e), lu(0, 'abc'))).toBe(false)
    expect(sessionAdminValide(operateur(e), lu(0, null))).toBe(false)
    expect(sessionAdminValide(operateur(e), lu(0, ''))).toBe(false)
  })

  it('ne vaut pas par la version : une session opérateur sans empreinte est refusée même à version égale', () => {
    const session = { user: { isOperator: true, versionSessions: 0, connecteA: CONNECTE_A } }
    expect(sessionAdminValide(session, lu(0, 'abc'))).toBe(false)
  })
})

describe('état illisible', () => {
  it('refuse toute session, admin comme opérateur', () => {
    expect(sessionAdminValide(admin(0), ILLISIBLE)).toBe(false)
    expect(sessionAdminValide(operateur('abc'), ILLISIBLE)).toBe(false)
  })
})

describe('heure de connexion : douze heures au plus, même pour une session active', () => {
  const connexion = 1_800_000_000
  const apres = (secondes: number) => (connexion + secondes) * 1000

  it('vaut jusqu’à douze heures après la connexion, admin comme opérateur', () => {
    expect(sessionAdminValide(admin(0, connexion), lu(0), apres(DUREE_SESSION_ADMIN_S))).toBe(true)
    expect(sessionAdminValide(operateur('abc', connexion), lu(0, 'abc'), apres(DUREE_SESSION_ADMIN_S))).toBe(true)
  })

  it('est refusée une seconde au-delà, admin comme opérateur', () => {
    expect(sessionAdminValide(admin(0, connexion), lu(0), apres(DUREE_SESSION_ADMIN_S + 1))).toBe(false)
    expect(sessionAdminValide(operateur('abc', connexion), lu(0, 'abc'), apres(DUREE_SESSION_ADMIN_S + 1))).toBe(false)
  })

  it('tolère une minute d’avance d’horloge, pas davantage', () => {
    expect(sessionAdminValide(admin(0, connexion + 60), lu(0), apres(0))).toBe(true)
    expect(sessionAdminValide(admin(0, connexion + 61), lu(0), apres(0))).toBe(false)
  })

  it.each([undefined, null, '1800000000', NaN, Infinity])('est refusée sans heure de connexion exploitable : %j', (c) => {
    expect(sessionAdminValide(admin(0, c), lu(0), apres(1))).toBe(false)
    expect(sessionAdminValide(operateur('abc', c), lu(0, 'abc'), apres(1))).toBe(false)
  })
})

describe('rotation exigée', () => {
  const aChanger: EtatSessionsAdmin = { kind: 'lu', versionSessions: 0, empreinteOperateur: 'abc', rotationExigee: true }

  it('vaut pour l’admin quand l’état le demande', () => {
    expect(rotationExigee(admin(0), aChanger)).toBe(true)
  })

  it('ne vaut jamais pour l’opérateur', () => {
    expect(rotationExigee(operateur('abc'), aChanger)).toBe(false)
  })

  it('ne vaut pas sans demande de l’état, ni sur un état illisible', () => {
    expect(rotationExigee(admin(0), lu(0))).toBe(false)
    expect(rotationExigee(admin(0), { ...aChanger, rotationExigee: false })).toBe(false)
    expect(rotationExigee(admin(0), ILLISIBLE)).toBe(false)
  })
})
