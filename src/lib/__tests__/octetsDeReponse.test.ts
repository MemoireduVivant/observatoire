// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * `octetsDeReponse` : un tampon d'octets servi tel quel par `new Response(…)`, typé
 * `Uint8Array<ArrayBuffer>` après vérification, jamais copié. Environnement `node` : c'est celui
 * des routes qui l'appellent (la `Response` de Node, undici).
 */
import { describe, it, expect } from 'vitest'
import { octetsDeReponse } from '@/lib/octetsDeReponse'

describe('octetsDeReponse', () => {
  it('rend le même objet : aucune copie', () => {
    const octets = new Uint8Array([1, 2, 3])
    expect(octetsDeReponse(octets)).toBe(octets)
  })

  it('une vue à décalage non nul passe, et Response en sert exactement les octets de la vue', async () => {
    const tampon = new ArrayBuffer(32)
    const plein = new Uint8Array(tampon)
    for (let i = 0; i < plein.length; i++) plein[i] = i
    const vue = new Uint8Array(tampon, 8, 16)
    expect(vue.byteOffset).toBeGreaterThan(0)

    const servie = octetsDeReponse(vue)
    expect(servie).toBe(vue)
    const corps = new Uint8Array(await new Response(servie).arrayBuffer())
    expect(Array.from(corps)).toEqual(Array.from({ length: 16 }, (_, i) => i + 8))
  })

  it('un Buffer de Node passe, et Response en sert le texte, pas le tampon qui le porte', async () => {
    const octets = Buffer.from('GeoPackage')
    // Le cas à prouver : un petit `Buffer` est une vue dans la réserve partagée de Node, un tampon
    // plus grand que lui. Si Node cessait de le faire, ce test le dirait au lieu de passer à vide.
    expect(octets.buffer.byteLength).toBeGreaterThan(octets.byteLength)
    expect(octetsDeReponse(octets)).toBe(octets)
    expect(await new Response(octetsDeReponse(octets)).text()).toBe('GeoPackage')
  })

  it('un Uint8Array posé sur un SharedArrayBuffer lève', () => {
    const partage = new Uint8Array(new SharedArrayBuffer(8))
    expect(() => octetsDeReponse(partage)).toThrow(/SharedArrayBuffer/)
  })
})
