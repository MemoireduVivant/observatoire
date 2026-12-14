// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès d'une instance privée, côté navigateur (story backlog-acces-instance-privee-1,
 * AC7). Un 401 `site_access_required` ou `site_access_stale` reçu d'une route de données en cours
 * de visite (cookie expiré, mot de passe changé) renvoie vers `/acces?from=<chemin courant>`.
 *
 * ⚠️ Pourquoi ce module observe `fetch` et pas `avecPreviewFetch` : `avecPreviewFetch` ne fait que
 * réécrire une URL, il ne voit jamais la réponse. Le garde s'installe donc sur `window.fetch`, une
 * fois, et seulement quand la barrière est activée (le RootLayout ne rend `GardeAccesSite` que dans
 * ce cas) : barrière désactivée, `fetch` n'est pas touché (D7).
 */
import { sanitizeFrom } from '@/lib/sanitizeFrom'

export const CODES_ACCES_REQUIS = ['site_access_required', 'site_access_stale'] as const

/** URL de la page d'accès, `from` validé par `sanitizeFrom` (anti open-redirect). */
export function urlAcces(cheminCourant: string): string {
  return `/acces?from=${encodeURIComponent(sanitizeFrom(cheminCourant))}`
}

/** La requête vise-t-elle une route de données de cette instance ? (l'admin a sa propre porte) */
export function estRouteDeDonnees(entree: RequestInfo | URL, origine: string): boolean {
  let brute: string
  if (typeof entree === 'string') brute = entree
  else if (entree instanceof URL) brute = entree.href
  else brute = entree.url
  let url: URL
  try {
    url = new URL(brute, origine)
  } catch {
    return false
  }
  if (url.origin !== origine) return false
  return url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/admin')
}

/** Le corps d'un 401 est-il un refus de la barrière ? Ne consomme pas la réponse. */
export async function estRefusBarriere(reponse: Response): Promise<boolean> {
  if (reponse.status !== 401) return false
  try {
    const corps = (await reponse.clone().json()) as { error?: unknown } | null
    return (CODES_ACCES_REQUIS as readonly unknown[]).includes(corps?.error)
  } catch {
    return false
  }
}

interface FenetreMinimale {
  fetch: typeof fetch
  location: Pick<Location, 'origin' | 'pathname' | 'search' | 'assign'>
}

const MARQUE = Symbol.for('obs.gardeAccesSite')

/**
 * Installe le garde sur `fenetre.fetch`. Idempotent. Rend la fonction de désinstallation.
 * La réponse est toujours rendue telle quelle à l'appelant : le garde ne fait que naviguer.
 */
export function installerGardeAcces(fenetre: FenetreMinimale): () => void {
  const actuel = fenetre.fetch as typeof fetch & { [MARQUE]?: true }
  if (actuel[MARQUE]) return () => {}
  const original = fenetre.fetch.bind(fenetre)
  let redirige = false
  const garde = (async (entree: RequestInfo | URL, init?: RequestInit) => {
    const reponse = await original(entree, init)
    if (!redirige && estRouteDeDonnees(entree, fenetre.location.origin) && (await estRefusBarriere(reponse))) {
      // Revérifié APRÈS l'`await` : une page lance ses requêtes en salve, une seule navigation.
      if (redirige) return reponse
      redirige = true
      // preview-lien-exempt: barrière `site_access`, HORS PÉRIMÈTRE ASSUMÉ comme la redirection du RootLayout (BAS-1bis, D9) — `site_access` est retirée du preview à l'aiguillage, et le retour passe par `sanitizeFrom` (anti open-redirect).
      fenetre.location.assign(urlAcces(fenetre.location.pathname + fenetre.location.search))
    }
    return reponse
  }) as typeof fetch & { [MARQUE]?: true }
  garde[MARQUE] = true
  fenetre.fetch = garde
  return () => {
    if (fenetre.fetch === garde) fenetre.fetch = actuel
  }
}
