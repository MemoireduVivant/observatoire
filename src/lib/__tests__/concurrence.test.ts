// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-concurrence-bornee-pool` (A4) — le helper `mapAvecConcurrence` (AC6 à AC10).
 *
 * ⛔ **AUCUNE assertion de DURÉE dans ce fichier (AC10).** On assert des **comptes** (appels en
 * vol) et un **ORDRE**. Un test qui mesure un temps sur une machine partagée est un test qui
 * rougira un jour sans qu'aucun code n'ait changé — précédent `28-5.2-G` de `deferred-work.md`.
 * Les promesses de ce fichier se résolvent donc sur des *tours de boucle d'événements*, jamais
 * sur des `setTimeout`.
 */
import { describe, it, expect } from 'vitest'
import { mapAvecConcurrence } from '@/lib/concurrence'
import path from 'node:path'
import { stripComments, masqueChaines } from '@/test/stripComments'

/** Un différé qu'on résout à la main : aucun temps, aucune horloge. */
function differe<T>() {
  let resoudre!: (v: T) => void
  let rejeter!: (e: unknown) => void
  const promesse = new Promise<T>((res, rej) => {
    resoudre = res
    rejeter = rej
  })
  return { promesse, resoudre, rejeter }
}

/** Laisse la boucle d'événements drainer les micro-tâches en attente. */
const tour = () => new Promise((r) => setImmediate(r))

describe('A4 / AC6 — le module est PUR', () => {
  it('n’importe ni `pool`, ni `process.env`', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    // ⚠️ Sur la source STRIPPÉE : le module NOMME `pool` et `process.env` dans son bandeau pour
    // dire qu'il ne les touche pas. Une garde qui lirait le texte brut rougirait sur la phrase
    // qui énonce la règle — et serait désarmée par lassitude au premier commentaire honnête.
    const source = stripComments(
      fs.readFileSync(path.resolve(__dirname, '..', 'concurrence.ts'), 'utf8'),
    )
    expect(source).not.toMatch(/from\s+['"]@\/lib\/db['"]/)
    expect(source).not.toMatch(/from\s+['"]pg['"]/)
    expect(source).not.toMatch(/process\s*\.\s*env/)
    // Contrôle anti-tautologie : la garde verrait bien la faute si elle y était.
    expect(stripComments("import pool from '@/lib/db'")).toMatch(/from\s+['"]@\/lib\/db['"]/)
  })
})

describe('A4 / AC7 — l’ORDRE des résultats est celui des entrées', () => {
  it('⚠️ le premier élément est le DERNIER à se résoudre, et il reste premier', async () => {
    const portes = [differe<string>(), differe<string>(), differe<string>()]
    const p = mapAvecConcurrence([0, 1, 2], 3, (i) => portes[i].promesse)
    // Résolution dans l'ordre INVERSE de l'entrée.
    portes[2].resoudre('c')
    portes[1].resoudre('b')
    portes[0].resoudre('a')
    expect(await p).toEqual(['a', 'b', 'c'])
  })

  it('l’ordre tient aussi quand la file est plus longue que la limite', async () => {
    const ordreArrivee: number[] = []
    const out = await mapAvecConcurrence([0, 1, 2, 3, 4, 5, 6], 4, async (i) => {
      // Nombre de tours décroissant : les derniers indices finissent les premiers.
      for (let k = 0; k < 7 - i; k++) await tour()
      ordreArrivee.push(i)
      return `v${i}`
    })
    expect(out).toEqual(['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6'])
    // ⚠️ Preuve que le test n'est pas tautologique : l'ordre d'ARRIVÉE n'était pas celui-là.
    expect(ordreArrivee).not.toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('une liste vide rend un tableau vide, sans appeler `fn`', async () => {
    let appels = 0
    expect(
      await mapAvecConcurrence([], 4, async () => {
        appels++
        return 1
      }),
    ).toEqual([])
    expect(appels).toBe(0)
  })
})

describe('A4 / AC8 — jamais plus de `limite` appels EN VOL', () => {
  it('⛔ 7 éléments, limite 4 → maximum observé = 4, et les 7 sont bien exécutés', async () => {
    let enVol = 0
    let maxEnVol = 0
    let total = 0
    const portes = Array.from({ length: 7 }, () => differe<number>())

    const p = mapAvecConcurrence([0, 1, 2, 3, 4, 5, 6], 4, async (i) => {
      total++
      enVol++
      maxEnVol = Math.max(maxEnVol, enVol)
      try {
        return await portes[i].promesse
      } finally {
        enVol--
      }
    })

    await tour()
    // Les 4 premiers sont partis, les 3 suivants attendent une place.
    expect(maxEnVol).toBe(4)
    expect(total).toBe(4)

    portes[0].resoudre(0)
    await tour()
    expect(total).toBe(5) // une place libérée → un seul appel de plus

    portes[1].resoudre(1)
    portes[2].resoudre(2)
    portes[3].resoudre(3)
    await tour()
    expect(total).toBe(7)

    portes[4].resoudre(4)
    portes[5].resoudre(5)
    portes[6].resoudre(6)
    expect(await p).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(maxEnVol).toBe(4)
  })

  it('une limite SUPÉRIEURE au nombre d’éléments ne crée pas d’ouvrier inutile', async () => {
    let enVol = 0
    let maxEnVol = 0
    await mapAvecConcurrence([0, 1], 10, async () => {
      enVol++
      maxEnVol = Math.max(maxEnVol, enVol)
      await tour()
      enVol--
      return 1
    })
    expect(maxEnVol).toBe(2)
  })

  it('⛔ une limite ILLISIBLE replie sur 1 — jamais sur « aucune borne »', async () => {
    for (const limite of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      let enVol = 0
      let maxEnVol = 0
      const out = await mapAvecConcurrence([0, 1, 2, 3, 4, 5, 6], limite, async (i) => {
        enVol++
        maxEnVol = Math.max(maxEnVol, enVol)
        await tour()
        enVol--
        return i
      })
      // ⚠️ `Infinity` est le cas qui compte : `Math.trunc(Infinity)` reste `Infinity`, et une
      // borne naïve `Math.min(limite, n)` l'aurait laissé passer à 7 — c'est-à-dire la salve
      // que ce module existe pour empêcher, rendue par le module lui-même.
      expect(maxEnVol, `limite=${limite}`).toBe(1)
      // ⛔ Et le résultat reste COMPLET et ORDONNÉ : un repli qui rendrait un tableau à trous
      // serait pire que la faute d'origine.
      expect(out, `limite=${limite}`).toEqual([0, 1, 2, 3, 4, 5, 6])
    }
  })
})

describe('A4 / AC9 — la première erreur est PROPAGÉE, comme `Promise.all`', () => {
  it('l’erreur remonte telle quelle, identité comprise', async () => {
    const boum = Object.assign(new Error('boum'), { code: '42P02' })
    await expect(
      mapAvecConcurrence([0, 1, 2], 2, async (i) => {
        if (i === 1) throw boum
        return i
      }),
    ).rejects.toBe(boum)
  })

  it('⛔ après un échec, AUCUN nouvel appel n’est démarré', async () => {
    const demarres: number[] = []
    const portes = Array.from({ length: 7 }, () => differe<number>())
    const p = mapAvecConcurrence([0, 1, 2, 3, 4, 5, 6], 4, async (i) => {
      demarres.push(i)
      return portes[i].promesse
    })
    await tour()
    expect(demarres).toEqual([0, 1, 2, 3])

    portes[0].rejeter(new Error('panne de base'))
    await expect(p).rejects.toThrow('panne de base')

    // Les trois ouvriers survivants terminent leur appel en cours puis s'arrêtent : aucun des
    // indices 4, 5, 6 n'est parti. ⛔ Sans ce verrou, une panne de base enverrait quand même
    // les six requêtes suivantes, alors que l'appelant a déjà son rejet.
    portes[1].resoudre(1)
    portes[2].resoudre(2)
    portes[3].resoudre(3)
    await tour()
    expect(demarres).toEqual([0, 1, 2, 3])
  })

  it('⚠️ un rejet TARDIF d’un ouvrier survivant ne devient pas un `unhandledRejection`', async () => {
    const vus: unknown[] = []
    const capte = (e: unknown) => vus.push(e)
    process.on('unhandledRejection', capte)
    try {
      const portes = Array.from({ length: 4 }, () => differe<number>())
      const p = mapAvecConcurrence([0, 1, 2, 3], 4, (i) => portes[i].promesse)
      portes[0].rejeter(new Error('premier'))
      await expect(p).rejects.toThrow('premier')
      portes[1].rejeter(new Error('tardif'))
      portes[2].resoudre(2)
      portes[3].resoudre(3)
      await tour()
      await tour()
      expect(vus).toEqual([])
    } finally {
      process.off('unhandledRejection', capte)
    }
  })
})

describe('A4 / AC10 — ⛔ aucun test de cette story n’assert de DURÉE', () => {
  /**
   * ⚠️ **Deux défauts corrigés en revue de code, et le premier contredisait l'AC6 ci-dessus.**
   *
   * 1. La garde lisait sa propre source en **brut**, alors qu'AC6 écrit six lignes plus haut
   *    pourquoi il ne faut pas : le prochain commentaire honnête du fichier (« on n'utilise jamais
   *    `setTimeout(` ici ») l'aurait rendue rouge sans qu'aucun comportement n'ait changé — et une
   *    garde qui rougit à tort finit désarmée, pas corrigée.
   * 2. Elle ne couvrait que `__filename`, alors que `territoiresService.repliCrossVm.test.ts`
   *    revendique le même AC dans son bandeau (« aucun temps, aucune horloge (AC10) ») sans
   *    qu'aucune assertion ne le garantisse : un `setTimeout(…, 50)` y passait.
   *
   * Précédent `28-5.2-G` de `deferred-work.md` : un test qui assert une durée mesure le runner.
   */
  const FICHIERS_AC10 = [
    __filename,
    path.resolve(__dirname, '..', 'fiches', '__tests__', 'territoiresService.repliCrossVm.test.ts'),
  ]

  it('aucun `setTimeout`, aucun `Date.now`, aucun `performance.now` dans le CODE', async () => {
    const fs = await import('node:fs')
    for (const f of FICHIERS_AC10) {
      // `setImmediate` est admis : il cède la boucle d'événements, il ne mesure rien.
      // ⛔ **Commentaires ET chaînes écartés.** Le titre de ce test, et l'échantillon
      // anti-tautologie deux lignes plus bas, contiennent littéralement le motif interdit : une
      // garde qui lirait les chaînes se déclarerait fautive elle-même. Même raison qu'AC6, un cran
      // plus loin — on cherche du CODE, pas de la prose ni du matériel de preuve.
      const source = masqueChaines(stripComments(fs.readFileSync(f, 'utf8')))
      expect(source, f).not.toMatch(/setTimeout\s*\(/)
      expect(source, f).not.toMatch(/Date\s*\.\s*now\s*\(/)
      expect(source, f).not.toMatch(/performance\s*\.\s*now\s*\(/)
    }
    // Contrôle anti-tautologie : la garde verrait bien la faute si elle y était.
    // ⚠️ Le contenu n'a aucune quote : le masquage y est l'identité, donc la garde verrait bien
    // la faute si elle était écrite en CODE.
    expect(masqueChaines(stripComments('await new Promise((r) => setTimeout(r, 50))'))).toMatch(
      /setTimeout\s*\(/,
    )
  })
})
