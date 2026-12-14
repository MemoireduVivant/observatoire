// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import NextAuth from 'next-auth'
import { authConfig } from '@/auth.config'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { PREVIEW_HEADER, PREVIEW_QUERY_PARAM, sanitizePreviewParam } from '@/lib/previewTransport'
import { isSandboxAdminEnabled, methodeEcrit, SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
// Noyau PUR (aucun `pool`) : la sérialisation revalide chaque origine.
import { serialiserFrameAncestors } from '@/lib/embed/embedConfigCore'
// Noyau PUR : la validité d'une session se juge sans import Node ; l'état, lui, est lu à la demande.
import { rotationExigee, sessionAdminValide, type EtatSessionsAdmin } from '@/lib/sessionAdminCore'
// Noyau PUR de la barrière : les en-têtes des caches partagés et le `Vary` d'une réponse protégée.
import { ENTETES_CACHE_PARTAGE, varyAvecAcces } from '@/lib/siteAccessCore'

// Auth edge-compatible (auth.config.ts — sans pg, bcrypt, ni Node.js crypto). Le middleware
// tourne en runtime Node depuis la story `backlog-embed-sites-autorises` : la config reste
// celle-ci, inchangée.
const { auth } = NextAuth(authConfig)

const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/change-password']

/**
 * Story BAS-0 (AC1) — recopie `?preview=` dans le header `x-preview-config`, exactement
 * comme `x-pathname` juste au-dessus : le motif d'injection est déjà en production, aucune
 * brique nouvelle.
 *
 * ⛔ **Le `delete` n'est PAS une précaution de style, c'est la garde.** Un header entrant
 * est fourni par le client : sans cette ligne, n'importe qui pose `x-preview-config: <b64>`
 * au curl et déforme la configuration servie **sans que l'URL ne le montre**, sur toute
 * instance, pas seulement celle de démonstration. On n'honore donc QUE ce que le middleware
 * a lui-même écrit à partir de la query string.
 *
 * Le paramètre n'est pas décodé ici : `sanitizePreviewParam` ne vérifie que
 * la taille et l'alphabet base64 — assez pour que `Headers.set()` ne lève pas sur un CRLF,
 * pas assez pour dire que la charge est valide. Le verdict appartient à `parsePreviewParam`.
 */
function porterPreview(requestHeaders: Headers, req: NextRequest): void {
  // ⛔ **L'EFFACEMENT EST INCONDITIONNEL, LE PORTAGE NE L'EST PAS.** Les deux lignes qui
  // suivent ont l'air d'appartenir au même geste : elles sont l'inverse l'une de l'autre.
  // Déplacer le `delete` sous le gate rouvrirait la faille que BAS-0 a fermée — n'importe
  // qui pose `x-preview-config` au curl sur un tenant payant, sans que l'URL ne le montre.
  requestHeaders.delete(PREVIEW_HEADER)
  // Story BAS-1 (AC4) — le TRANSPORT, lui, est gaté sur l'instance de démonstration.
  // Jusqu'ici le header était posé partout : inoffensif tant que personne ne le lisait.
  // BAS-1 le fait lire par 19 fichiers, dont `layout.tsx` — sans ce gate, un
  // `https://tenant-payant.fr/territoires?preview=<b64>` servirait logo, textes et thème
  // arbitraires sur n'importe quelle instance en production.
  // Fermer ne coûte RIEN, et c'est mesuré : aucun fichier de `src/**` ne fabrique d'URL
  // `?preview=` (0 producteur), et le paramètre n'est pas utilisé à la main non plus. Le
  // producteur de liens est le livrable de BAS-4, sur l'instance de démonstration.
  // ⚠️ Prix assumé (AC14) : le preview admin historique des 2 pages territoire cesse de
  // fonctionner sans le flag — elles lisent désormais le header, donc elles passent ici.
  if (!isSandboxAdminEnabled()) return
  // ⚠️ `getAll`, pas `get` : un paramètre RÉPÉTÉ (`?preview=a&preview=b`) est refusé en bloc.
  // `get()` rendrait le premier, alors que les deux pages historiques reçoivent de Next un
  // TABLEAU, qu'elles coercent en `"a,b"` et rejettent. Deux vérités sur la même URL — inerte
  // aujourd'hui, mais qui basculerait en silence le jour où BAS-1 câble les surfaces.
  const valeurs = req.nextUrl.searchParams.getAll(PREVIEW_QUERY_PARAM)
  if (valeurs.length !== 1) return
  const preview = sanitizePreviewParam(valeurs[0])
  if (preview) requestHeaders.set(PREVIEW_HEADER, preview)
  // ⛔ **PAS de `Vary: x-preview-config` ici, et ce n'est pas un oubli** (BAS-1, AC8).
  //
  // C'est le geste réflexe au vu de ce qui précède, et il serait INOPÉRANT :
  // `x-preview-config` est un header de REQUÊTE INTERNE, forgé trois lignes plus haut. Le
  // navigateur ne l'envoie jamais — il envoie `?preview=` dans l'URL. Un CDN qui varierait
  // sur ce header varierait sur une valeur qu'il ne voit pas : il n'obtiendrait qu'une seule
  // clé de cache, celle du chemin nu. La seule clé qui discrimine réellement, c'est l'URL, et
  // elle diffère déjà. L'écrire donnerait un faux sentiment de sécurité, ce qui est pire que
  // rien.
  //
  // Ce qui protège réellement du cache partagé, c'est que toutes les routes sont DYNAMIQUES
  // (97 sur 97 au 2026-09-03, le RootLayout appelant `headers()` dans son `generateMetadata`).
  // Ce fait est gardé par un test, pas par ce commentaire : `previewCablage.test.ts`, AC7.
}

/** Plafond d'attente de la base pour le cadrage d'une page `/embed` (AC7). */
const DELAI_CADRAGE_EMBED_MS = 1_000

function estCheminEmbed(pathname: string): boolean {
  return pathname === '/embed' || pathname.startsWith('/embed/')
}

/**
 * Story `backlog-embed-sites-autorises` (AC7) — la valeur de `frame-ancestors` des pages
 * `/embed/*`, lue dans `admin_config['embed_config']`.
 *
 * ⛔ **`import()` dynamique, sur ce chemin seulement.** Un import statique de `@/lib/db` en
 * tête de fichier initialiserait le module pg pour CHAQUE requête, assets compris.
 *
 * ⛔ **Repli fermé sur tout (D6)** : lecteur en erreur, ou silencieux au-delà d'une seconde ⇒
 * `'self'`. La page embed n'attend jamais la base plus d'une seconde à cause du cadrage.
 *
 * ⚠️ Le cache du lecteur, dans ce bundle, n'est pas vidé par l'écriture admin (module séparé de
 * celui des routes) : il expire par TTL, d'où les 30 s de propagation (AC11).
 */
async function cadrageEmbed(): Promise<string> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  try {
    const liste = await Promise.race([
      import('@/lib/embed/embedConfig').then(async (m) => (await m.getEmbedConfig()).frame_ancestors),
      new Promise<readonly unknown[]>((resoudre) => {
        minuteur = setTimeout(() => resoudre([]), DELAI_CADRAGE_EMBED_MS)
      }),
    ])
    return serialiserFrameAncestors(liste)
  } catch {
    return serialiserFrameAncestors([])
  } finally {
    clearTimeout(minuteur)
  }
}

/** Fichiers servis sans handler (`public/`, métadonnées) : reconnus à l'extension du dernier segment. */
const FICHIER_PUBLIC = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|txt|xml|json|geojson|webmanifest|woff2?|ttf|otf|md|lottie)$/i

function sousChemin(pathname: string, prefixe: string): boolean {
  return pathname === prefixe || pathname.startsWith(prefixe + '/')
}

/**
 * Vrai si le chemin est une page dont le proxy prend le verdict de barrière. N'en sont pas :
 * `/acces` (il se renverrait vers lui-même), `/embed` (la vue rend « Contenu réservé » elle-même),
 * `/api` (chaque route a son verdict, avant son handler), les fichiers de `public/`.
 */
function estPageGardee(pathname: string): boolean {
  if (['/acces', '/embed', '/api', '/_next'].some((p) => sousChemin(pathname, p))) return false
  return !FICHIER_PUBLIC.test(pathname)
}

/** Une réponse qui dépend du cookie d'accès n'entre dans aucun cache partagé. */
function horsCachePartage(entetes: Headers): void {
  for (const nom of ENTETES_CACHE_PARTAGE) entetes.set(nom, 'no-store')
  entetes.set('Vary', varyAvecAcces(entetes.get('Vary')))
}

/**
 * Verdict de la barrière d'accès pour une page, pris avant tout rendu : rend le renvoi vers
 * `/acces`, ou `laisserPasser`. La mise en page racine prend le même verdict, mais un rendu
 * partiel demandé par le client ne l'exécute pas : elle seule ne ferme rien.
 * Barrière active, le renvoi comme la page autorisée sortent des caches partagés ; désactivée,
 * la réponse passe telle quelle. `import()` dynamique, comme les autres lectures de la base.
 */
// INV-011 (énoncé canonique: docs/invariants/README.md) @invariant:INV-011
async function barrierePage(req: NextRequest, laisserPasser: NextResponse): Promise<Response> {
  const { verdictAcces } = await import('@/lib/siteAccess')
  const verdict = await verdictAcces({ classe: 'gated', surface: 'page', entetes: req.headers })
  if (verdict.kind === 'refuse') {
    const cible = new URL('/acces', req.nextUrl.origin)
    cible.searchParams.set('from', req.nextUrl.pathname)
    const renvoi = NextResponse.redirect(cible)
    renvoi.headers.set('Cache-Control', 'no-store')
    horsCachePartage(renvoi.headers)
    return renvoi
  }
  if (verdict.cachePrive) horsCachePartage(laisserPasser.headers)
  return laisserPasser
}

/** Plafond d'attente de la base pour valider une session de l'admin. */
const DELAI_ETAT_SESSIONS_MS = 1_000

/**
 * Juge la session contre l'état lu en base (version des sessions, empreinte du haché opérateur,
 * heure de connexion, mot de passe à changer). Lecteur en erreur, ou muet au-delà d'une
 * seconde : refus. `import()` dynamique : seul le trafic de l'admin porteur d'une session
 * charge le module pg.
 */
async function jugerSession(session: unknown): Promise<'valide' | 'rotation' | 'refusee'> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  try {
    const etatSessions = await Promise.race([
      import('@/lib/sessionAdminEtat').then((m) => m.lireEtatSessionsAdmin()),
      new Promise<EtatSessionsAdmin>((resoudre) => {
        minuteur = setTimeout(() => resoudre({ kind: 'illisible' }), DELAI_ETAT_SESSIONS_MS)
      }),
    ])
    if (!sessionAdminValide(session, etatSessions)) return 'refusee'
    return rotationExigee(session, etatSessions) ? 'rotation' : 'valide'
  } catch {
    return 'refusee'
  } finally {
    clearTimeout(minuteur)
  }
}

// ── Auth middleware pour les routes admin ──
const authMiddleware = auth((req) => {
  const { pathname } = req.nextUrl

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-pathname', pathname)
  // BAS-0 — les routes admin ne PORTENT pas de preview (AC1 borne l'injection au chemin
  // non-admin : l'écran admin lit la config live, il n'a pas à être prévisualisé). Mais on
  // retire quand même un header forgé, sinon la porte reste ouverte pour BAS-3.
  requestHeaders.delete(PREVIEW_HEADER)
  const response = NextResponse.next({ request: { headers: requestHeaders } })

  const isPublicPath = PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))
  if (isPublicPath) return response

  // Story BAS-3 (D12, AC14) — `/api/admin` EXACT, sans slash final. `isAdminRoute` (middleware
  // principal) teste `startsWith('/api/admin')` quand ce test-ci testait `startsWith('/api/admin/')` :
  // le chemin exact tombait donc sur la redirection HTML destinée aux PAGES, au lieu du 401.
  // Inoffensif tant qu'aucune politique par méthode ne portait sur ce préfixe ; incohérent dès
  // que BAS-3 en écrit une.
  const isApiRoute = pathname === '/api/admin' || pathname.startsWith('/api/admin/')

  // Une session révoquée, sans `user`, ou que la base ne permet pas de valider est traitée comme
  // une absence de session : même refus, et même lecture ouverte au passant du bac à sable.
  const sansSession = (): Response | Promise<Response> => {
    // ── Story BAS-3 — LE BAC À SABLE AGIT ICI, et nulle part ailleurs dans ce fichier ──
    //
    // ⛔ **La décision est DANS `authMiddleware`, pas dans le middleware principal** (D8).
    // BAS-0 avait figé un `void isSandboxAdminEnabled()` en tête de la branche admin ; ce
    // n'est pas la bonne place, parce que `req.auth` n'y est pas connu. Or c'est exactement
    // la distinction qui compte : « visiteur anonyme sur l'instance de démonstration » n'est
    // PAS « exploitant connecté ». Décider en amont obligerait à relire la session deux fois.
    //
    // ⛔ **APRÈS `isPublicPath`, jamais avant (D7, AC4).** Le formulaire de connexion est
    // lui-même une Server Action, c'est-à-dire un POST vers `/admin/login`. Un refus écrit
    // « toute méthode non-GET sous /admin » VERROUILLERAIT DÉFINITIVEMENT la connexion
    // administrateur de l'instance de démonstration — exploitant compris — et le symptôme
    // serait un formulaire qui ne répond rien.
    //
    // ⛔ **AUCUNE garde `NODE_ENV` ici, et ce n'est pas un oubli** (décision 4 de BAS-0,
    // AC11). L'idiome du dépôt, hérité des `BETA_*`, est de rendre un override inerte en
    // production. Ici ce serait une erreur : **l'instance de démonstration TOURNE en
    // production**. La garde rendrait le bac à sable inerte exactement là où il doit vivre.
    //
    // ⚠️ Ce que le passant obtient est une LECTURE, et rien d'autre : les 403 en écriture
    // partent d'ici (première porte) **et** des 5 routes qui écrivent (troisième porte,
    // `refusEcritureSandbox`). Le middleware ne voit pas les Server Actions par leur nom,
    // seulement par leur méthode — d'où le refus par méthode plutôt que par chemin.
    if (isSandboxAdminEnabled()) {
      if (methodeEcrit(req.method)) return NextResponse.json({ error: SANDBOX_LECTURE_SEULE }, { status: 403 })
      // Le passant reçoit le verdict de la barrière du site. Une route de l'admin le prend
      // elle-même (`refusLectureAdmin`) ; une page le reçoit ici, avant son rendu.
      if (isApiRoute) return response
      return barrierePage(req, response)
    }

    if (isApiRoute) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
    }
    const loginUrl = new URL('/admin/login', req.nextUrl.origin)
    return NextResponse.redirect(loginUrl)
  }

  // Sans session, ou avec un objet sans `user` : refus direct, la base n'est pas lue.
  if (!req.auth?.user) return sansSession()

  // Mot de passe à changer (lu en base, jamais dans le jeton) : seul `/admin/change-password`,
  // chemin public plus haut, reste ouvert. Routes et actions serveur comprises, pas seulement
  // l'écran que la mise en page de l'admin redirige.
  return jugerSession(req.auth).then((verdict) => {
    if (verdict === 'valide') return response
    if (verdict === 'refusee') return sansSession()
    if (isApiRoute) return NextResponse.json({ error: 'Mot de passe à changer' }, { status: 403 })
    return NextResponse.redirect(new URL('/admin/change-password', req.nextUrl.origin))
  })
})

/**
 * Aucune réponse de l'admin n'entre dans un cache, du navigateur ou partagé : laissé-passer,
 * refus et redirection compris. Posé ici parce qu'une page de l'admin n'a pas de handler à
 * envelopper. En-têtes figés (réponse d'un tiers) : la réponse est recopiée.
 */
function sansCache(reponse: Response): Response {
  const poser = (entetes: Headers): void => {
    entetes.set('Cache-Control', 'private, no-store')
    for (const nom of ENTETES_CACHE_PARTAGE) entetes.set(nom, 'no-store')
  }
  try {
    poser(reponse.headers)
    return reponse
  } catch {
    const entetes = new Headers(reponse.headers)
    poser(entetes)
    return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes })
  }
}

// ── Middleware principal ──
export default function proxy(req: NextRequest, event: unknown) {
  const { pathname } = req.nextUrl

  // ── Routes admin : déléguer au middleware auth ──
  const isAdminRoute = pathname.startsWith('/admin') || pathname.startsWith('/api/admin')
  if (isAdminRoute) {
    // Story BAS-3 (D8) — le `void isSandboxAdminEnabled()` que BAS-0 avait figé ICI a été
    // DÉPLACÉ dans `authMiddleware`, sur la branche `!req.auth`. Ce n'était pas la bonne
    // place : `req.auth` n'y est pas connu, donc on ne peut pas y distinguer « visiteur
    // anonyme sur l'instance de démonstration » d'« exploitant connecté » — la seule
    // distinction qui compte (D3). Le flag est toujours lu dans le proxy, une ligne plus bas dans
    // la pile d'appel ; la garde AC5 de BAS-0 a suivi la décision, elle n'a pas été retirée.
    return Promise.resolve((authMiddleware as Function)(req, event)).then((reponse: unknown) =>
      reponse instanceof Response ? sansCache(reponse) : reponse,
    )
  }

  // ── Autres routes : injecter x-pathname / x-preview-config et passer ──
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-pathname', pathname)
  porterPreview(requestHeaders, req)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  // Story `backlog-embed-sites-autorises` — une DÉCORATION de la réponse ci-dessus, rien de plus.
  // ⛔ Seul endroit où un `frame-ancestors` est émis : aucun en-tête statique ne doit le doubler
  // (`next.config.js`, `netlify.toml`), un navigateur appliquant toutes les CSP reçues.
  if (estCheminEmbed(pathname)) {
    return cadrageEmbed().then((csp) => {
      response.headers.set('Content-Security-Policy', csp)
      return response
    })
  }
  if (!estPageGardee(pathname)) return response
  return barrierePage(req, response)
}

export const config = {
  // Aucune clé `runtime` : un proxy tourne toujours sous Node, et la clé, même à `'nodejs'`, fait
  // échouer la construction. La branche `/embed` y lit `embed_config` en pg ; NextAuth
  // (`auth.config`, compatible edge) y tourne tel quel.
  // Couvre toutes les pages et API
  // Exclut fichiers statiques Next.js et favicon
  // Préfixes ancrés sur une frontière de segment : `/_next/staticX` ou `/favicon.icoX` ne sont pas
  // des fichiers statiques, ils se rendent comme des pages et passent donc par le proxy.
  matcher: ['/((?!_next/static/|_next/image(?:/|$)|favicon\\.ico$).*)'],
}
