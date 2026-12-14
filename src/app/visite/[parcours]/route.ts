// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: ne rend aucune donnée, seulement un cookie de lancement et une redirection vers une page que le RootLayout garde (backlog-visites-1-moteur).
/**
 * `GET /visite/<parcours>/` : le lancement d'une visite guidée. Story `backlog-visites-1-moteur`
 * (D1-6, D1-10).
 *
 * Un gestionnaire de route, pas une page : une page serveur ne peut pas poser de cookie. Il vérifie
 * que l'instance a des visites et que le parcours existe sur elle (liaisons comprises), pose un
 * cookie court `obs_visite=<parcours>`, et répond 307 vers la page de départ, où l'amorce du
 * RootLayout lit le cookie et démarre la visite.
 *
 * ⛔ Jamais un paramètre `?visite=` propagé de lien en lien : c'est la leçon de `?preview=` (six
 * gardes statiques pour le tenir). Le cookie est lu une fois puis supprimé.
 *
 * ⛔ Jamais sous `/admin` : le middleware y exige une session.
 *
 * `Location` RELATIVE : derrière le proxy d'une instance, `request.url` peut porter l'hôte interne
 * du conteneur. Le départ a été validé comme chemin interne par `resoudreChemin` (pas de `//`).
 *
 * **La vue de départ** (story `backlog-visites-4-etat-visiteur`, D4-1) : la page d'où le visiteur
 * a lancé la visite, lue dans l'en-tête `Referer`. De même origine, son chemin et sa requête
 * entrent dans le cookie (`{ parcours, retour }`, encodé) ; la carte de fin et le toast d'abandon
 * proposent alors « Revenir à ma vue de départ ». Venu d'ailleurs (QR code, lien externe), d'une
 * autre visite, ou lancé par le stand (`?src=stand`, « Recommencer ») : pas de vue de départ, le
 * cookie ne porte que l'identifiant. ⚠️ `Referrer-Policy: strict-origin-when-cross-origin`
 * (`next.config.js`) transmet l'adresse complète entre pages de la même origine, et elle seule.
 */
import { lireVisitesInstance } from '@/lib/visites/instance'
import { chargerVisites } from '@/content/visites'
import { resoudreParcours } from '@/lib/visites/liaisons'
import {
  COOKIE_VISITE,
  DUREE_COOKIE_VISITE_S,
  MOTIF_CHEMIN_INTERNE,
  TAILLE_MAX_COOKIE_VISITE,
} from '@/lib/visites/constantes'

export const dynamic = 'force-dynamic'

const ID_PARCOURS = /^[a-z0-9-]{1,64}$/

const ENTETES_COMMUNS = {
  'X-Robots-Tag': 'noindex',
  'Cache-Control': 'no-store',
}

function introuvable(): Response {
  return new Response('Visite introuvable.', {
    status: 404,
    headers: { ...ENTETES_COMMUNS, 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

/** L'hôte public : derrière le proxy, celui que le navigateur a demandé, jamais celui du conteneur. */
function hotePublic(request: Request): string | null {
  const transmis = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const hote = transmis || request.headers.get('host')?.trim()
  if (hote) return hote.toLowerCase()
  try {
    return new URL(request.url).host
  } catch {
    return null
  }
}

/** La vue de départ du visiteur (chemin et requête), ou `null` s'il n'en a pas sur ce site. */
function vueDeDepart(request: Request): string | null {
  if (new URL(request.url).searchParams.get('src') === 'stand') return null
  const referer = request.headers.get('referer')
  if (!referer) return null
  let url: URL
  try {
    url = new URL(referer)
  } catch {
    return null
  }
  if (url.host.toLowerCase() !== hotePublic(request)) return null
  if (url.pathname === '/visite' || url.pathname.startsWith('/visite/')) return null
  const retour = `${url.pathname}${url.search}`
  return MOTIF_CHEMIN_INTERNE.test(retour) ? retour : null
}

/** L'identifiant nu, ou `{ parcours, retour }` encodé s'il tient dans la limite (jamais tronqué). */
function valeurCookie(id: string, retour: string | null): string {
  if (retour) {
    const v = encodeURIComponent(JSON.stringify({ parcours: id, retour }))
    if (v.length <= TAILLE_MAX_COOKIE_VISITE) return v
  }
  return id
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ parcours: string }> },
): Promise<Response> {
  const { parcours: id } = await params
  if (!ID_PARCOURS.test(id)) return introuvable()

  const slug = lireVisitesInstance()
  if (!slug) return introuvable()
  const visites = await chargerVisites(slug)
  const brut = visites?.parcours.find((p) => p.id === id)
  // Story `backlog-visites-13-retours-2026-10-29` (D13-1) : un ancien identifiant redirige, sans
  // cookie, vers l'adresse du parcours ; la requête suit (`?src=stand`).
  const renomme = brut ? undefined : visites?.parcours.find((p) => p.anciensIds?.includes(id))
  if (renomme) {
    return new Response(null, {
      status: 308,
      headers: { ...ENTETES_COMMUNS, Location: `/visite/${renomme.id}/${new URL(request.url).search}` },
    })
  }
  if (!visites || !brut) return introuvable()
  const parcours = resoudreParcours(brut, visites.liaisons)
  if (!parcours) return introuvable()

  return new Response(null, {
    status: 307,
    headers: {
      ...ENTETES_COMMUNS,
      // Un en-tête n'accepte pas le non-ASCII (TypeError, donc 500) : on encode seulement dans ce cas.
      Location: /[^\x00-\x7F]/.test(parcours.depart) ? encodeURI(parcours.depart) : parcours.depart,
      'Set-Cookie': `${COOKIE_VISITE}=${valeurCookie(id, vueDeDepart(request))}; Max-Age=${DUREE_COOKIE_VISITE_S}; Path=/; SameSite=Lax`,
    },
  })
}
