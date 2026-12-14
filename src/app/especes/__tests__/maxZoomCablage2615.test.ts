// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **AC-1, garde STATIQUE du CÂBLAGE : la chaîne serveur → prop → Provider → hook.**
 *
 * ⛔⛔ **CODE REVIEW 2026-08-01 — c'était le seul maillon SANS filet, et c'est le plus cassable.**
 * Mutation exécutée en revue : retirer `maxZooms={maxZooms}` de `page.tsx` **et** le
 * `<MaxZoomProvider>` desktop d'`EspecesPageClient.tsx` laissait la suite **entièrement verte**
 * (544 fichiers, 9 884 tests) — le réglage tenant était mort sur `/especes` et rien ne rougissait.
 * Les trois AC bloquants (D2 composeur, D3 whitelists) mordent bien ; le câblage, lui, n'était
 * couvert que par un commentaire — et *« un commentaire n'est pas un verrou »*.
 *
 * ⭐ **Pourquoi une analyse de source et pas un rendu.** Ce que l'AC promet est une propriété du
 * DÉPÔT (« la valeur lue en base atteint les cinq surfaces, sur les DEUX viewports »), pas d'un
 * rendu particulier : un test de rendu qui monterait `EspecesPageClient` avec un viewport donné
 * serait aveugle à la disparition du provider de l'AUTRE viewport — précisément la faute que la
 * story annonce craindre (« le piège déjà rencontré ici même pour le gate À propos »). Même famille
 * que `plafondZoomRelatif2614.test.ts` et `dbSchema.noHardcodedSchema.test.ts` (INV-003).
 *
 * ⚠️ Et l'E2E n'y peut rien : le serveur Playwright tourne sans base de données (D7) — il rendrait
 * toujours la branche « défauts », donc identique avec le câblage et sans lui.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const ESPECES = path.resolve(__dirname, '..')
const PAGE = fs.readFileSync(path.join(ESPECES, 'page.tsx'), 'utf8')
const CLIENT = fs.readFileSync(path.join(ESPECES, 'EspecesPageClient.tsx'), 'utf8')
const LOADER = fs.readFileSync(path.join(ESPECES, 'EspecesPageClientLoader.tsx'), 'utf8')

/** Lignes de code (les commentaires ont le droit de parler du câblage — c'est même leur travail). */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l))

describe('AC-1 — la SOURCE serveur atteint bien le client', () => {
  it('⭐ `page.tsx` lit la clé admin par le résolveur unique et forwarde le résultat', () => {
    const code = codeDe(PAGE).join('\n')
    // La lecture passe par `readStoredMaxZooms` (AC-2 : un seul call-site lit `{repr}.max_zoom`)…
    expect(code).toMatch(/const\s+maxZooms\s*=\s*readStoredMaxZooms\(\s*config\.representations_config\s*\)/)
    // …et le résultat est réellement passé au client. Sans cette ligne, tout le reste de la chaîne
    // fonctionne, sur un objet vide : réglage inerte, zéro erreur, zéro test rouge.
    expect(code).toMatch(/maxZooms=\{maxZooms\}/)
  })

  it('⛔ la valeur passée est la valeur STOCKÉE, jamais pré-résolue côté serveur', () => {
    // Deux endroits où la règle pourrait diverger, et le second échouerait en silence : le seul juge
    // de ce qu'une valeur vaut est `resolveMaxZoom`, appelé au plus près du rendu (`useMaxZoom`).
    expect(codeDe(PAGE).join('\n')).not.toMatch(/\bresolveMaxZoom\b|\bgetMaxZoom\b/)
  })

  it('le loader client forwarde la prop (sinon elle s’arrête au wrapper `ssr:false`)', () => {
    // Le wrapper `dynamic({ssr:false})` forwarde en BLOC (`{...props}` typé par
    // `ComponentProps<typeof EspecesPageClient>`) : c'est ce spread qui fait passer `maxZooms`. Une
    // énumération de props à la main le remplacerait un jour par une liste — et la nouvelle prop y
    // manquerait sans que rien ne casse.
    const code = codeDe(LOADER).join('\n')
    expect(code).toMatch(/<Client\s+\{\.\.\.props\}/)
    expect(code).toMatch(/React\.ComponentProps<typeof EspecesPageClient>/)
  })
})

describe('AC-1 — le Provider enveloppe TOUS les montages, desktop ET mobile', () => {
  /** Les lignes de code de `EspecesPageClient`, pour un parcours d'imbrication. */
  const lignes = codeDe(CLIENT)

  it('les deux surfaces de montage sont trouvées (sinon la garde ne mesure rien)', () => {
    // Non vacu : si `RepresentationHost` était renommé ou passé par un wrapper, tout le test suivant
    // passerait sur un ensemble vide.
    const hosts = lignes.filter((l) => /<RepresentationHost\b/.test(l)).length
    expect(hosts).toBe(2)
  })

  it('⭐⭐ CHAQUE `<RepresentationHost>` est enveloppé par un `<ZoomBoundsProvider>` ouvert', () => {
    // ⚠️ Compter les providers ne suffirait pas : deux providers posés au même endroit passeraient
    // le compte et laisseraient l'autre viewport nu. On vérifie l'IMBRICATION, pas le nombre.
    let profondeur = 0
    const nus: number[] = []
    lignes.forEach((l, i) => {
      if (/<ZoomBoundsProvider\b/.test(l)) profondeur += 1
      if (/<RepresentationHost\b/.test(l) && profondeur === 0) nus.push(i + 1)
      if (/<\/ZoomBoundsProvider>/.test(l)) profondeur -= 1
    })
    expect(nus).toEqual([])
    // …et tous les providers ouverts sont refermés (sinon la garde ci-dessus se laisse berner par
    // une balise fermante manquante qui garderait `profondeur` positive jusqu'à la fin du fichier).
    expect(profondeur).toBe(0)
  })

  it('⛔ le Provider est alimenté par la PROP, jamais par un littéral local', () => {
    // `values={{}}` ou `values={{ tree: 8 }}` rendrait le réglage tenant inopérant tout en gardant
    // la chaîne « branchée » à l'œil nu.
    const values = [...CLIENT.matchAll(/<ZoomBoundsProvider\s+maxZooms=\{([^}]*)\}/g)].map((m) => m[1].trim())
    expect(values.length).toBe(2)
    expect(values).toEqual(['maxZooms', 'maxZooms'])
  })

  it('⛔ le défaut de prop n’est pas un littéral d’objet inline (identité de contexte instable)', () => {
    // Un `= {}` en position de défaut est recréé à chaque rendu ⇒ nouvelle identité de `value` ⇒
    // les cinq consommateurs re-rendent, sur les deux providers, sans qu'aucune valeur ait changé.
    expect(codeDe(CLIENT).join('\n')).not.toMatch(/maxZooms\s*=\s*\{\s*\}/)
  })
})

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC6 : le recul maximal suit la même chaîne
 * que le plafond**, jusqu'aux DEUX montages. Mêmes fautes muettes : un maillon coupé laisse la page
 * normale, le recul au défaut ×0,75, et toute la suite verte.
 */
describe('AC6 — le recul `min_zoom` atteint les deux providers, desktop ET mobile', () => {
  it('⭐ `page.tsx` lit la valeur STOCKÉE par `readStoredMinZoom` et la forwarde', () => {
    const code = codeDe(PAGE).join('\n')
    expect(code).toMatch(/const\s+minZoom\s*=\s*readStoredMinZoom\(\s*config\.representations_config\s*\)/)
    expect(code).toMatch(/minZoom=\{minZoom\}/)
    // Un seul juge, au plus près du rendu : jamais de résolution côté serveur.
    expect(code).not.toMatch(/\bresolveMinZoom\b/)
  })

  it('`EspecesPageClient` déclare la prop et la reçoit en paramètre', () => {
    const code = codeDe(CLIENT).join('\n')
    expect(code).toMatch(/minZoom\?:\s*number/)
    expect(code).toMatch(/export default function EspecesPageClient\(\{[^)]*\bminZoom\b[^)]*\}/)
  })

  it('⭐⭐ les DEUX `<ZoomBoundsProvider>` reçoivent `minZoom={minZoom}`, jamais un littéral', () => {
    const ouvertures = [...CLIENT.matchAll(/<ZoomBoundsProvider\b([^>]*)>/g)].map((m) => m[1])
    expect(ouvertures.length).toBe(2)
    for (const attrs of ouvertures) {
      expect(attrs).toMatch(/\bminZoom=\{minZoom\}/)
    }
  })

  it('le hook `useMinZoom()` résout par `resolveMinZoom` ce que porte le contexte', () => {
    const CONTEXTE = fs.readFileSync(
      path.resolve(__dirname, '../../../components/dashboards/representations/ZoomBoundsContext.tsx'),
      'utf8'
    )
    const code = codeDe(CONTEXTE).join('\n')
    expect(code).toMatch(/export function useMinZoom\(\): number \{\s*return resolveMinZoom\(useContext\(\w+\)\)/)
  })
})
