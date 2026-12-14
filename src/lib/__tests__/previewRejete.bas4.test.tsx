// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **T5 / AC8 : l'aveu d'un lien mort.**
 *
 * ⚠️ **Le défaut fermé ici est vivant et parfaitement muet** : aujourd'hui
 * `/territoires?preview=AAAA` rend un site **visuellement normal**, décore chaque lien interne,
 * **coupe le préchargement pour toute la session** (BAS-1bis, D10), et ne dit **rien**. Le
 * visiteur croit voir sa configuration ; il voit celle de la base.
 *
 * Le signal est le **REJET CONSTATÉ**, jamais un numéro de version dans la charge (D7) : il
 * couvre tous les modes d'échec du lot (clé inconnue ⇒ `.strict()` rejette EN BLOC, section
 * incomplète, `%` littéral, base64 tronqué), là où la version n'en couvrirait qu'un.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())
import { PREVIEW_HEADER } from '@/lib/previewTransport'

const enTetes = vi.hoisted(() => ({ valeur: null as string | null }))

vi.mock('next/headers', () => ({
  headers: async () => new Map([[PREVIEW_HEADER, enTetes.valeur]]) as unknown as Headers,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

// `headers()` est mocké par une `Map` : `get` y a la bonne signature, ce qui suffit au prédicat.
async function rejete(header: string | null): Promise<boolean> {
  enTetes.valeur = header
  const { previewCourantRejete } = await import('@/lib/adminConfigEffective')
  return previewCourantRejete()
}

beforeEach(() => {
  vi.resetModules()
})

const b64 = (o: unknown) => Buffer.from(encodeURIComponent(JSON.stringify(o))).toString('base64')

describe('BAS-4 / AC8 — le prédicat « preview présent ET rejeté »', () => {
  // ⚠️ UN cas par `it` : `previewCourantRejete` est enveloppé dans `cache()` React et
  // `beforeEach(vi.resetModules)` ne joue qu'ENTRE les tests. Deux appels dans le même test
  // pouvaient rendre la valeur mémoïsée du premier — et comme les deux attendus étaient
  // identiques, la seconde assertion ne prouvait rien (relevé en revue adverse, 2026-09-04).
  it('aucun header ⇒ FAUX (le cas de 100 % des visiteurs de tous les tenants)', async () => {
    expect(await rejete(null)).toBe(false)
  })

  it('un header VIDE ⇒ faux, et sans passer par `parsePreviewParam`', async () => {
    expect(await rejete('')).toBe(false)
  })

  it('un preview VALIDE ⇒ faux : rien à avouer, la configuration du visiteur est bien servie', async () => {
    expect(await rejete(b64({ theme: { primary_ramp: ['#123456'] } }))).toBe(false)
  })

  it('⛔ une CLÉ INCONNUE ⇒ vrai : `.strict()` rejette EN BLOC, pas seulement la clé', async () => {
    expect(await rejete(b64({ theme: {}, cle_de_demain: {} }))).toBe(true)
  })

  it('⛔ un `%` LITTÉRAL non encodé ⇒ vrai (le producteur d’avant BAS-4, ou un client tiers)', async () => {
    // `parsePreviewParam` fait `decodeURIComponent` sur le JSON décodé : « 50 % des espèces »
    // lève `URIError` et tombe dans le `catch`. C'est la panne que D5 ferme côté producteur —
    // et que ce bandeau AVOUE quand elle arrive quand même.
    const sansEncodage = Buffer.from(JSON.stringify({ editorial: { footer: '50 % oui' } })).toString('base64')
    expect(await rejete(sansEncodage)).toBe(true)
  })

  it('⛔ un base64 TRONQUÉ ⇒ vrai (le copier-coller raté, cas le plus fréquent)', async () => {
    const complet = b64({ theme: { primary_ramp: ['#123456'], accent_color: '#abcdef' } })
    expect(await rejete(complet.slice(0, complet.length - 8))).toBe(true)
  })

  it('une charge VIDE reste valide ⇒ faux (ce n’est pas un rejet, c’est un no-op)', async () => {
    expect(await rejete(b64({}))).toBe(false)
  })

  it('⛔ une charge VIDÉE PAR L’AIGUILLAGE ⇒ vrai — le rejet n’est pas que l’échec du parse', async () => {
    // `site_access` est délibérément ACCEPTÉE par `previewAdminConfigSchema` (le schéma est
    // `.strict()` : l'en retirer ferait rejeter en bloc tout lien historique la portant) et
    // toujours RETIRÉE par `retirerClesInterdites` — elle ouvrirait un observatoire protégé par
    // mot de passe. Un lien ne portant qu'elle parse donc parfaitement et n'a AUCUN effet.
    // Le prédicat d'origine (`parsePreviewParam(brut) === null`) rendait `false` : le visiteur
    // voyait un site normal, ses liens décorés, son préchargement coupé pour toute la session,
    // et rien ne lui était dit. Même mode d'échec muet, autre porte (revue adverse 2026-09-04).
    expect(await rejete(b64({ site_access: { enabled: true, hash: 'x', version: 1 } }))).toBe(true)
  })
})

/**
 * ⛔ **La rédaction du bandeau PUBLIC n'était gardée par RIEN** (relevé en revue adverse le
 * 2026-09-04), alors que celle du bandeau ADMIN a ses deux tests depuis BAS-3. L'asymétrie
 * n'était pas motivée : une réécriture y remettant « la démonstration complète reste
 * disponible » laissait la suite verte, le build vert, et rendait au visiteur une promesse que
 * BAS-0 a nommément interdite.
 */
describe('BAS-4 / AC8 — la rédaction VERBATIM du bandeau public', () => {
  it('le texte n’a pas bougé, et il n’affirme aucune cause CERTAINE', async () => {
    const { render, screen } = await import('@testing-library/react')
    const { PreviewRejeteBanner } = await import('@/components/PreviewRejeteBanner')
    render(<PreviewRejeteBanner />)
    expect(
      screen.getByText(/Ce lien de configuration n’a pas pu être appliqué\./)
    ).toBeInTheDocument()
    expect(screen.getByText(/La page s’affiche avec la configuration de l’observatoire\./)).toBeInTheDocument()
    // ⛔ « peut-être », jamais une affirmation : le code sait qu'un preview était là et qu'il a
    // été rejeté, il ne sait pas POURQUOI. Un aveu qui se trompe de cause coûte un diagnostic.
    expect(screen.getByText(/Il a peut-être été tronqué/)).toBeInTheDocument()
  })

  it('⛔ aucune promesse chiffrée ni exhaustive (interdits de BAS-0)', async () => {
    const { render } = await import('@testing-library/react')
    const { PreviewRejeteBanner } = await import('@/components/PreviewRejeteBanner')
    const { container } = render(<PreviewRejeteBanner />)
    const texte = (container.textContent ?? '').toLowerCase()
    for (const interdit of [
      'tous les réglages sont disponibles',
      'démonstration complète',
      'les 32 paramètres',
      'lien permanent',
    ]) {
      expect(texte).not.toContain(interdit)
    }
  })

  it('⛔ aucun import de `lucide-react` : le prerender de `/especes` en dépend', async () => {
    // Ce composant est rendu par le `RootLayout`, donc dans l'arbre de CHAQUE page — y compris
    // les 13 que Next prérend. Un import de `lucide-react` y fait échouer le prerender avec un
    // `TypeError: Cannot read properties of undefined (reading 'call')` du runtime webpack, qui
    // ne nomme ni le module ni la cause (mesuré le 2026-09-04). L'icône est un SVG inline.
    const fs = await import('node:fs')
    const path = await import('node:path')
    const { stripComments } = await import('@/test/stripComments')
    // ⚠️ Commentaires DÉCOUPÉS : la JSDoc du composant NOMME l'import interdit pour expliquer
    // pourquoi il l'est. Un grep brut y verrait la faute qu'il doit empêcher — c'est la leçon
    // d'INV-003, dont le découpage aveugle a caché 89 lignes de code réel pendant des mois.
    const src = stripComments(
      fs.readFileSync(path.resolve(__dirname, '..', '..', 'components/PreviewRejeteBanner.tsx'), 'utf8')
    )
    expect(src).not.toMatch(/from\s+'lucide-react'/)
    // Anti-tautologie : le motif verrait bien un import réel.
    expect(stripComments("import { X } from 'lucide-react'")).toMatch(/from\s+'lucide-react'/)
  })
})
