// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * B7 — AC05 / AC08 / AC12 : ce que l'annonce émet, et surtout ce qu'elle n'émet PAS.
 *
 * ⛔ **Les trois fautes que ce fichier attrape sont toutes MUETTES** : la page reste
 * normale, la suite reste verte, et le seul symptôme est un octet de plus ou une
 * milliseconde de moins.
 *
 *   1. un `crossOrigin` posé « comme sur les polices de Next » ⇒ le mode de la requête
 *      change, la correspondance avec le `fetch` du hook est cassée, **second
 *      téléchargement** ;
 *   2. une annonce émise **sous preview** ⇒ la réponse y est `no-store`, donc non
 *      réutilisable : **deux** téléchargements au lieu d'un, systématiquement, sur le seul
 *      chemin où l'on démontre le produit à un prospect ;
 *   3. une URL qui n'est pas celle du hook ⇒ même double téléchargement, 544 Ko sur
 *      `territoires/`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ronde1Urls } from '../ronde1Urls'

const preload = vi.fn()
const requetePorteUnPreview = vi.fn(async () => false)

vi.mock('react-dom', () => ({ preload: (...a: unknown[]) => preload(...a) }))
vi.mock('@/lib/adminConfigEffective', () => ({
  requetePorteUnPreview: () => requetePorteUnPreview(),
}))

const { annoncerRonde1Espece, annoncerRonde1Taxon } = await import('../annoncerRonde1')

beforeEach(() => {
  preload.mockClear()
  requetePorteUnPreview.mockClear()
  requetePorteUnPreview.mockResolvedValue(false)
})

describe('B7 / AC05 — l’annonce émet les 3 URL de la ronde 1, et rien d’autre', () => {
  it('ESPÈCE : 3 annonces, exactement les URL du producteur', async () => {
    await annoncerRonde1Espece(4619)
    expect(preload.mock.calls.map((c) => c[0])).toEqual([...ronde1Urls('espece', null, 4619)])
  })

  it('TAXON : 3 annonces, exactement les URL du producteur', async () => {
    await annoncerRonde1Taxon('phylum', 186320)
    expect(preload.mock.calls.map((c) => c[0])).toEqual([...ronde1Urls('taxon', 'phylum', 186320)])
  })

  it('aucune route LAZY n’est annoncée (refus motivé, D3)', async () => {
    // ⛔ `statuts`, `structure` et `journalier` sont déclenchées par des drapeaux que
    // l'Explorable calcule CÔTÉ CLIENT. Les annoncer serait parier sur un état que le
    // serveur ne connaît pas, donc payer des octets sur un lien bridé pour une réponse que
    // personne ne lira. Ce n'est pas un report, c'est un refus.
    await annoncerRonde1Taxon('phylum', 186320)
    await annoncerRonde1Espece(4619)
    const urls = preload.mock.calls.map((c) => String(c[0]))
    for (const lazy of ['/statuts/', '/structure/', '/journalier/', '/observations-filtrables/']) {
      expect(urls.some((u) => u.includes(lazy)), `route lazy annoncée : ${lazy}`).toBe(false)
    }
  })
})

describe('B7 / AC12 (requalifié par la mesure) — les options d’annonce sont figées', () => {
  it('les options sont EXACTEMENT { as: "fetch", crossOrigin: "anonymous" }', async () => {
    await annoncerRonde1Espece(4619)
    await annoncerRonde1Taxon('famille', 1)
    expect(preload).toHaveBeenCalledTimes(6)
    for (const [, options] of preload.mock.calls) {
      // ⛔ **AC12 disait « aucun `crossOrigin` », et la MESURE l'a réfuté** (2026-09-20) :
      // sans l'attribut, Chrome refuse d'apparier le preload au `fetch` — « the request
      // credentials mode does not match » — et compte **2 entrées** au HAR pour chacune des
      // 6 URL. L'attribut aligne le mode de créances sur celui de `fetch()` (`same-origin`)
      // et ramène à **1**. Voir le ⛔ n°2 de `annoncerRonde1.ts`.
      //
      // ⛔ Égalité STRICTE de l'objet d'options, jamais un simple test sur `crossOrigin` :
      // ce dernier resterait vert sur un `fetchPriority: 'high'` ajouté un jour « pour aller
      // plus vite », qui est précisément ce que l'AC négatif de la story interdit (une
      // priorité haute sur une réponse de 544 Ko retarde le JavaScript dont dépend la
      // peinture). Il resterait vert aussi sur un `use-credentials`, qui remet le mode en
      // `include` et rouvre la panne ci-dessus.
      expect(options).toEqual({ as: 'fetch', crossOrigin: 'anonymous' })
    }
  })
})

describe('B7 / AC08 — sous `?preview=`, l’annonce s’abstient TOTALEMENT', () => {
  it('ESPÈCE : zéro annonce', async () => {
    requetePorteUnPreview.mockResolvedValue(true)
    await annoncerRonde1Espece(4619)
    expect(preload).not.toHaveBeenCalled()
  })

  it('TAXON : zéro annonce', async () => {
    requetePorteUnPreview.mockResolvedValue(true)
    await annoncerRonde1Taxon('phylum', 186320)
    expect(preload).not.toHaveBeenCalled()
  })

  it('l’abstention est TOTALE, pas partielle — `territoires/` non plus', async () => {
    // ⚠️ `territoires/` ne pose PAS le gate de preview (elle ne lit aucune clé
    // prévisualisable) et reste donc en `max-age=86400` sous preview. La tentation est d'en
    // faire une exception « puisqu'elle, au moins, est réutilisable ». ⛔ Ce serait le pire
    // des deux mondes : un comportement hétérogène d'une route à l'autre de la MÊME page,
    // c'est-à-dire un double téléchargement sur deux URL et pas sur la troisième — le genre
    // de défaut qu'on ne diagnostique pas, parce qu'il a l'air de marcher.
    requetePorteUnPreview.mockResolvedValue(true)
    await annoncerRonde1Espece(4619)
    await annoncerRonde1Taxon('phylum', 186320)
    expect(preload).toHaveBeenCalledTimes(0)
  })

  it('le prédicat est CONSULTÉ à chaque appel, jamais mémorisé au chargement du module', async () => {
    // ⛔ Un `const enPreview = await requetePorteUnPreview()` hissé en tête de module serait
    // lu UNE fois par processus : le premier visiteur déciderait pour tous les suivants.
    // C'est la faute que `PreviewProvider` a déjà payée côté client (portée de module au
    // SSR), et elle est ici de la même famille.
    await annoncerRonde1Espece(4619)
    await annoncerRonde1Espece(4619)
    expect(requetePorteUnPreview).toHaveBeenCalledTimes(2)
  })
})
