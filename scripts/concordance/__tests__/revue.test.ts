// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Défauts relevés par la revue adverse du 2026-09-29, chacun verrouillé par le test qui l'aurait
 * attrapé. Tous suivent D-C0-3 : ce qui n'a rien mesuré ne se dit jamais VERT, et une panne ne se
 * dit jamais ROUGE.
 */
import { afterEach, describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { exigerLecture, getHttp } from '../infra'
import { chargerRegistre } from '../registre'
import { lireArguments } from '../run'
import { comparer, scalaire, serie, validerPaire, valeur, type Declaration, type Paire } from '../types'

const AUJOURDHUI = '2026-09-29'

function pairePropre(over: Partial<Paire> = {}): Paire {
  return {
    id: 'PR',
    question: 'Combien de quelque chose ?',
    etageCher: 'propriété de la distribution réelle',
    budgetLignes: 10,
    prerequis: { relations: [] },
    cotes: {
      A: { nature: 'route', surfaces: [{ nom: 'a', lecture: { mode: 'directe', pourquoi: 'test' } }] },
      B: { nature: 'route', surfaces: [{ nom: 'b', lecture: { mode: 'directe', pourquoi: 'test' } }] },
    },
    mesurer: async () => ({ A: scalaire(valeur(1)), B: scalaire(valeur(1)) }),
    ...over,
  }
}

describe('ce qui n’a rien mesuré ne se dit pas vert', () => {
  it('deux séries vides : INDÉTERMINÉ, jamais « 0 point concordant »', () => {
    expect(comparer(serie([]), serie([]), [], AUJOURDHUI).etat).toBe('INDETERMINE')
  })

  it('un registre vide arrête au démarrage au lieu de rendre « tout vert » sur zéro paire', async () => {
    const vide = fs.mkdtempSync(path.join(os.tmpdir(), 'concordance-'))
    await expect(chargerRegistre(vide)).rejects.toThrow(/registre vide/)
  })
})

describe('D-C0-8 : l’expiration mord même sans fraîcheur attestée', () => {
  const decl: Declaration = { cle: 'x', ecart: 2, motif: 'connu', expireLe: '2026-09-28' }

  it('une déclaration expirée sur un point caché contre direct reste ROUGE', () => {
    const a = serie([{ cle: 'x', v: valeur(10), lectureCachee: true }])
    const b = serie([{ cle: 'x', v: valeur(12) }])
    expect(comparer(a, b, [decl], AUJOURDHUI, { fraicheurAttestee: false }).etat).toBe('ROUGE')
  })

  it('la déclaration couvre encore son dernier jour', () => {
    const a = serie([{ cle: 'x', v: valeur(10) }])
    const b = serie([{ cle: 'x', v: valeur(12) }])
    expect(comparer(a, b, [{ ...decl, expireLe: AUJOURDHUI }], AUJOURDHUI).etat).toBe('VERT')
  })

  it('deux déclarations sur un même point sont refusées au démarrage', () => {
    const d: Declaration = { cle: 'x', ecart: 1, motif: 'm', expireLe: '2026-12-31' }
    expect(() => validerPaire(pairePropre({ declarations: [d, { ...d, ecart: 2 }] }))).toThrow(/même point/)
  })
})

describe('AC12 : une seule instruction, et jamais une CTE qui écrit', () => {
  it.each(['SELECT 1; DELETE FROM t', 'select 1 ;  drop table t', 'WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x'])(
    'refuse « %s »',
    (sql) => expect(() => exigerLecture(sql)).toThrow(/refusée/)
  )

  it('accepte un point-virgule final', () => {
    expect(() => exigerLecture('SELECT 1;')).not.toThrow()
  })
})

describe('getHttp : un refus d’accès n’est pas une absence mesurée', () => {
  afterEach(() => vi.unstubAllGlobals())

  const repondre = (status: number, corps = '{}') =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(corps, { status })))

  it.each([401, 403, 429])('un %i est INDÉTERMINÉ (deux refus « concorderaient » comme deux absences)', async (status) => {
    repondre(status)
    await expect(getHttp('http://sonde.invalid/api/x')).rejects.toMatchObject({ name: 'Indetermine' })
  })

  it('un 404 reste une réponse du produit, lue par la paire', async () => {
    repondre(404, '{"error":"absent"}')
    await expect(getHttp('http://sonde.invalid/api/x')).resolves.toEqual({ statut: 404, corps: { error: 'absent' } })
  })
})

describe('arguments stricts : jamais un repli silencieux sur le mode vivant', () => {
  it('lit les deux formes, espace et égal', () => {
    expect(lireArguments(['--rejeu', 'r.json', '--base-url=https://x.fr'])).toMatchObject({
      rejeu: 'r.json',
      serveur: 'https://x.fr',
    })
  })

  it.each([
    [['--rejeu'], /attend une valeur/],
    [['--rejeu', '--json', 'd'], /attend une valeur/],
    [['--rejue', 'r.json'], /inconnu/],
    [['--base-url', 'pas une url'], /invalide/],
    [['--base-url', 'ftp://x.fr'], /http/],
  ])('%j arrête au démarrage', (argv, motif) => {
    expect(() => lireArguments(argv)).toThrow(motif)
  })
})

describe('le lanceur ne se lit jamais comme un ROUGE quand il tombe', () => {
  const run = fs.readFileSync(path.join(__dirname, '..', 'run.ts'), 'utf8')

  it('le client qui tient le verrou porte son propre écouteur d’erreur', () => {
    expect(run).toMatch(/client\.on\(\s*'error'/)
  })

  it('le résultat du déverrouillage est lu : un verrou perdu dégrade en INDÉTERMINÉ', () => {
    expect(run).toMatch(/pg_advisory_unlock\(\$1\) AS ok/)
    expect(run).toMatch(/verrou\.perdu/)
  })

  it('aucun process.exit direct sur le code du verdict : la sortie attend le vidage de stdout', () => {
    expect(run).not.toMatch(/principal\(\)\.then\(\s*\(code\)\s*=>\s*process\.exit/)
    expect(run).toMatch(/process\.stdout\.write\('',/)
  })
})
