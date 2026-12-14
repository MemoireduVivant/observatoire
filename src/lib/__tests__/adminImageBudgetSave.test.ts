// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — branchement du plafond d'images dans `saveAdminSection`
 * (story `backlog-images-admin-config`, T7/AC7/AC8 · D6).
 *
 * ⛔ Pourquoi un fichier à part : ces cas décrivent la PORTE D'ÉCRITURE, pas la règle. La
 * règle pure est dans `adminImageBudget.test.ts`. Ici on prouve les trois choses qui ne se
 * déduisent pas de la règle :
 *   1. la porte est bien branchée (un refus n'écrit RIEN en base) ;
 *   2. le chemin nominal ne coûte AUCUNE requête supplémentaire (la valeur stockée n'est lue
 *      que sur le chemin du refus) ;
 *   3. le droit d'antériorité lit bien la valeur stockée AVANT de trancher (AC8).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { saveAdminSection } from '../adminConfig'
import { PLAFOND_CHAMP_IMAGE_CARACTERES } from '../adminImageBudget'

const mockQuery = vi.mocked(pool.query)

function image(caracteres: number, graine = 'A'): string {
  const prefixe = 'data:image/jpeg;base64,'
  return prefixe + graine.repeat(Math.max(1, caracteres - prefixe.length))
}

const LOGO_BASE = { alt: 'Observatoire', href: '/' }

beforeEach(() => {
  mockQuery.mockReset()
})

/** Réponse de l'UPSERT. */
function upsertOk() {
  return { rows: [{ updated_at: new Date('2026-09-13T10:00:00Z') }] } as never
}

/** Réponse du SELECT de la valeur stockée. */
function valeurStockee(value: unknown) {
  return { rows: [{ value }] } as never
}

describe('saveAdminSection — plafond d’images (AC7)', () => {
  it('refuse une image entrante hors plafond et n’écrit RIEN en base', async () => {
    // Aucune valeur stockée pour cette clé ⇒ le SELECT du droit d'antériorité rend 0 ligne.
    mockQuery.mockResolvedValueOnce(valeurStockee(undefined))

    const res = await saveAdminSection('logo', {
      ...LOGO_BASE,
      data: image(PLAFOND_CHAMP_IMAGE_CARACTERES + 500),
    })

    expect(res.success).toBe(false)
    expect((res as { error: string }).error).toContain('logo.data')
    // ⛔ Aucun INSERT/UPDATE : seule la lecture du droit d'antériorité a eu lieu.
    const requetes = mockQuery.mock.calls.map((c) => String(c[0]))
    expect(requetes.some((q) => /INSERT INTO/i.test(q))).toBe(false)
  })

  it('⚠️ le chemin NOMINAL ne coûte aucune requête de plus (une seule : l’UPSERT)', async () => {
    // Le premier passage du plafond est PUR. Lire la valeur stockée à chaque écriture
    // ajouterait un aller-retour DB sur un pool `max: 5` pour rien, à chaque sauvegarde
    // d'écran admin — dont les 9 écrans sans image.
    mockQuery.mockResolvedValueOnce(upsertOk())
    const res = await saveAdminSection('logo', { ...LOGO_BASE, data: image(50_000) })
    expect(res.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(String(mockQuery.mock.calls[0][0])).toMatch(/INSERT INTO/i)
  })

  it('une charge sans aucune image ne déclenche pas la lecture d’antériorité', async () => {
    mockQuery.mockResolvedValueOnce(upsertOk())
    const res = await saveAdminSection('seo', {
      title: 'T',
      subtitle: 'S',
      description: '',
      og_title: '',
      og_description: '',
      og_url: '',
      lang: 'fr',
      robots: 'noindex',
    })
    expect(res.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('saveAdminSection — droit d’antériorité (AC8)', () => {
  it('⛔ re-poster une image héritée hors plafond ENREGISTRE (le mode de panne est fermé)', async () => {
    const heritee = image(PLAFOND_CHAMP_IMAGE_CARACTERES + 5_000, 'H')
    // 1) SELECT du droit d'antériorité → la même image est déjà en base…
    mockQuery.mockResolvedValueOnce(valeurStockee({ ...LOGO_BASE, data: heritee }))
    // 2) …donc l'UPSERT a lieu.
    mockQuery.mockResolvedValueOnce(upsertOk())

    const res = await saveAdminSection('logo', {
      ...LOGO_BASE,
      alt: 'texte alternatif corrigé',
      data: heritee,
    })

    expect(res.success).toBe(true)
    const requetes = mockQuery.mock.calls.map((c) => String(c[0]))
    // ⚠️ Les DEUX assertions sont nécessaires : sans la première, ce cas resterait vert
    // même si la garde n'existait pas du tout (l'UPSERT a lieu dans les deux mondes).
    // La lecture d'antériorité est la PREUVE que le refus a bien été levé, pas contourné.
    expect(requetes.some((q) => /SELECT value FROM/i.test(q))).toBe(true)
    expect(requetes.filter((q) => /INSERT INTO/i.test(q))).toHaveLength(1)
  })

  it('une NOUVELLE image hors plafond reste refusée même si une héritée existe', async () => {
    mockQuery.mockResolvedValueOnce(
      valeurStockee({ ...LOGO_BASE, data: image(PLAFOND_CHAMP_IMAGE_CARACTERES + 5_000, 'H') }),
    )
    const res = await saveAdminSection('logo', {
      ...LOGO_BASE,
      data: image(PLAFOND_CHAMP_IMAGE_CARACTERES + 5_000, 'N'),
    })
    expect(res.success).toBe(false)
  })

  it('⚠️ un échec de lecture d’antériorité ne bloque pas : il retombe sur le refus initial', async () => {
    // `fail-loud` assumé ici : le plafond est une garde d'ÉCRITURE, son repli est le REFUS
    // (jamais l'acceptation d'une image hors plafond sur un hoquet DB).
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const res = await saveAdminSection('logo', {
      ...LOGO_BASE,
      data: image(PLAFOND_CHAMP_IMAGE_CARACTERES + 500),
    })
    expect(res.success).toBe(false)
    expect((res as { error: string }).error).toContain('logo.data')
  })
})
