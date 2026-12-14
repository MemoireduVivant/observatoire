// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès d'une instance privée : NOYAU PUR (story backlog-acces-instance-privee-1, D1).
 *
 * Une seule logique, deux points d'application : le RootLayout (pages) et `withSiteAccess`
 * (route handlers, `src/lib/siteAccess.ts`). Aucun accès à la base ni à l'environnement ici :
 * l'appelant passe l'état de la barrière, les credentials et les secrets. Web Crypto seulement
 * (`crypto.subtle`), donc utilisable en edge comme en Node.
 *
 * ⛔ Depuis le 2026-10-06 (démo complète, observations sensibles sans floutage derrière le mot
 * de passe), cette barrière est le SEUL contrôle entre Internet et des localisations précises
 * d'espèces sensibles. Elle se lit comme un contrôle d'accès aux données, plus comme une « porte
 * commerciale ». Dans le doute, elle ferme (D4).
 */

/** Nom du cookie posé par `/acces`. Inchangé : seul son CONTENU change de format (D9). */
// INV-011 (énoncé canonique: docs/invariants/README.md) @invariant:INV-011
export const SITE_ACCESS_COOKIE = 'obs_access'

/** Durée de vie du cookie humain, portée DANS la signature (D9) et dans `maxAge`. */
export const SITE_ACCESS_COOKIE_DUREE_S = 60 * 60 * 24 * 30

/** Préfixe du format signé. Un cookie de l'ancien format (64 hex nus) est simplement invalide. */
const FORMAT_COOKIE = 'v2'

/** Classe d'accès déclarée par chaque route (D13). */
export type ClasseAcces = 'public' | 'gated' | 'service'

/**
 * Granularité déclarée par chaque route (D13). `fine` = une observation individuelle ou sa
 * géométrie transite. Registre consommé par la couche de diffusion (`backlog-sensibilite-5a`) ;
 * la barrière, elle, traite les deux pareil.
 */
export type Granularite = 'agregee' | 'fine'

/**
 * État de la barrière tel que la base le dit.
 *
 * - `desactivee` : aucune ligne `site_access`, table absente, ou `enabled: false`.
 * - `activee` : `enabled: true` et une `version` entière.
 * - `illisible` : la ligne existe mais sa valeur ne se lit pas (D4 : on ferme).
 * - `inconnu` : la base n'a jamais répondu dans ce processus (aucun dernier état connu).
 *   Les routes de données ferment (elles ne serviraient rien sans base) ; les pages passent,
 *   elles ne portent aucune donnée fine et le contraire enfermerait `/acces` dans une boucle.
 */
export type EtatBarriere =
  | { kind: 'desactivee' }
  | { kind: 'activee'; version: number }
  | { kind: 'illisible' }
  | { kind: 'inconnu' }

/** Credentials lus sur la requête, bruts. */
export interface CredentialsRequete {
  /** Valeur du cookie `obs_access`, ou `null`. */
  cookie: string | null
  /** En-tête `Authorization` brut, ou `null`. */
  authorization: string | null
}

/** Secrets et identité, lus par l'appelant dans l'environnement. */
export interface ContexteBarriere {
  /** `AUTH_SECRET`. Absent : aucun cookie n'est jamais valide (pas de secret de repli). */
  secret: string | undefined
  /** Identité de l'instance, signée dans le cookie (D9). */
  instance: string
  /** `SITE_ACCESS_SERVICE_TOKEN`. Absent : aucun badge n'est jamais valide. */
  serviceToken: string | undefined
  /** Horloge, en millisecondes. */
  maintenant: number
}

/**
 * `site_access_unavailable` : la base n'a jamais répondu dans ce processus, l'état est inconnu.
 * Fermé quand même, mais en 503 : ce n'est pas un problème de credential, et un 401 enverrait le
 * visiteur vers `/acces` alors que rien ne pourrait être servi.
 */
export type CodeRefus = 'site_access_required' | 'site_access_stale' | 'site_access_unavailable'

export type Verdict =
  | { kind: 'autorise'; cachePrive: boolean }
  | { kind: 'refuse'; code: CodeRefus }

export type VerdictCookie = 'valide' | 'ancienne_version' | 'perime' | 'invalide'

/** Point d'application : une route de données, ou une page rendue par le RootLayout. */
export type Surface = 'api' | 'page'

// ─── Encodage ────────────────────────────────────────────────────────────────

const encodeur = new TextEncoder()

function versBase64Url(octets: ArrayBuffer): string {
  const tab = new Uint8Array(octets)
  let bin = ''
  for (let i = 0; i < tab.length; i++) bin += String.fromCharCode(tab[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Types de retour `Uint8Array<ArrayBuffer>` (ici et dans `charge`) : ce que les corps construisent
// (`new Uint8Array(n)`, `TextEncoder.encode`) et ce que `crypto.subtle` attend. Depuis les types du
// DOM de TypeScript 5.9, `encode` rend `Uint8Array<ArrayBuffer>` et `BufferSource` vaut
// `ArrayBufferView<ArrayBuffer> | ArrayBuffer` : un `Uint8Array` sans précision ne s'y affecte plus.
function depuisBase64Url(texte: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(texte)) return null
  try {
    const b64 = texte.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (texte.length % 4)) % 4)
    const bin = atob(b64)
    const tab = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) tab[i] = bin.charCodeAt(i)
    return tab
  } catch {
    return null
  }
}

async function cleHmac(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encodeur.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
}

// `Uint8Array<ArrayBuffer>` : voir `depuisBase64Url` (types du DOM de TypeScript 5.9).
function charge(instance: string, version: number, expiration: number): Uint8Array<ArrayBuffer> {
  return encodeur.encode(`obs:access:${FORMAT_COOKIE}|${instance}|${version}|${expiration}`)
}

// ─── Cookie humain (D9) ──────────────────────────────────────────────────────

/**
 * Fabrique la valeur du cookie : `v2.<version>.<expiration s>.<signature>`. La signature couvre
 * l'identité de l'instance, la version du mot de passe et l'expiration : aucune des trois ne se
 * réécrit sans le secret.
 */
export async function signerCookieAcces(p: {
  secret: string
  instance: string
  version: number
  maintenant: number
  dureeS?: number
}): Promise<string> {
  const expiration = Math.floor(p.maintenant / 1000) + (p.dureeS ?? SITE_ACCESS_COOKIE_DUREE_S)
  const sig = await crypto.subtle.sign('HMAC', await cleHmac(p.secret), charge(p.instance, p.version, expiration))
  return `${FORMAT_COOKIE}.${p.version}.${expiration}.${versBase64Url(sig)}`
}

/**
 * Vérifie un cookie. `crypto.subtle.verify` compare à temps constant. La version et
 * l'expiration ne sont crues qu'APRÈS la signature : un cookie forgé reste `invalide`, jamais
 * `ancienne_version`.
 */
export async function verifierCookieAcces(
  valeur: string | null | undefined,
  p: { secret: string | undefined; instance: string; version: number; maintenant: number },
): Promise<VerdictCookie> {
  if (!valeur || !p.secret) return 'invalide'
  const morceaux = valeur.split('.')
  if (morceaux.length !== 4 || morceaux[0] !== FORMAT_COOKIE) return 'invalide'
  const [, versionTexte, expirationTexte, sigTexte] = morceaux
  if (!/^\d{1,9}$/.test(versionTexte) || !/^\d{1,12}$/.test(expirationTexte)) return 'invalide'
  const sig = depuisBase64Url(sigTexte)
  if (!sig || sig.length !== 32) return 'invalide'
  const version = Number(versionTexte)
  const expiration = Number(expirationTexte)
  let signatureOk = false
  try {
    // Sans transtypage : `sig` et `charge(…)` sont typés `Uint8Array<ArrayBuffer>`, un
    // `BufferSource` des types du DOM de TypeScript 5.9 (voir `depuisBase64Url`).
    signatureOk = await crypto.subtle.verify(
      'HMAC',
      await cleHmac(p.secret),
      sig,
      charge(p.instance, version, expiration),
    )
  } catch {
    return 'invalide'
  }
  if (!signatureOk) return 'invalide'
  if (expiration * 1000 <= p.maintenant) return 'perime'
  if (version !== p.version) return 'ancienne_version'
  return 'valide'
}

// ─── Badge des robots (D8) ───────────────────────────────────────────────────

/** Longueur minimale du badge : en dessous, la variable est traitée comme absente. */
export const SERVICE_TOKEN_LONGUEUR_MIN = 32

/**
 * `Authorization: Bearer <SITE_ACCESS_SERVICE_TOKEN>`. Indépendant de `version` : changer le
 * mot de passe ne casse aucun robot. Comparaison à temps constant sur les empreintes SHA-256
 * (longueur fixe, donc la longueur du badge ne fuit pas non plus).
 */
export async function badgeServiceValide(
  authorization: string | null | undefined,
  attendu: string | undefined,
): Promise<boolean> {
  if (!attendu || attendu.length < SERVICE_TOKEN_LONGUEUR_MIN || !authorization) return false
  const m = /^Bearer\s+(\S+)\s*$/.exec(authorization)
  if (!m) return false
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encodeur.encode(m[1])),
    crypto.subtle.digest('SHA-256', encodeur.encode(attendu)),
  ])
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

// ─── Table de vérité ─────────────────────────────────────────────────────────

/**
 * LA décision, pour les deux points d'application. Table complète dans
 * `src/lib/__tests__/siteAccessCore.test.ts` (AC1).
 *
 * `cachePrive: true` oblige l'appelant à réécrire le cache de la réponse en privé (D6) ;
 * `false` veut dire « en-têtes inchangés, à l'octet près » (D7).
 */
export async function deciderAcces(p: {
  classe: ClasseAcces
  surface: Surface
  etat: EtatBarriere
  credentials: CredentialsRequete
  contexte: ContexteBarriere
}): Promise<Verdict> {
  const { classe, surface, etat, credentials, contexte } = p
  if (classe === 'public') return { kind: 'autorise', cachePrive: false }
  if (etat.kind === 'desactivee') return { kind: 'autorise', cachePrive: false }
  if (etat.kind === 'inconnu') {
    return surface === 'page' ? { kind: 'autorise', cachePrive: false } : { kind: 'refuse', code: 'site_access_unavailable' }
  }
  // D4 : barrière activée et état illisible ⇒ on ferme.
  if (etat.kind !== 'activee') return { kind: 'refuse', code: 'site_access_required' }

  if (await badgeServiceValide(credentials.authorization, contexte.serviceToken)) {
    return { kind: 'autorise', cachePrive: true }
  }
  if (classe === 'service') return { kind: 'refuse', code: 'site_access_required' }

  const cookie = await verifierCookieAcces(credentials.cookie, {
    secret: contexte.secret,
    instance: contexte.instance,
    version: etat.version,
    maintenant: contexte.maintenant,
  })
  if (cookie === 'valide') return { kind: 'autorise', cachePrive: true }
  if (cookie === 'ancienne_version') return { kind: 'refuse', code: 'site_access_stale' }
  return { kind: 'refuse', code: 'site_access_required' }
}

/** La barrière est-elle (présumée) activée ? Sert à `/embed` (D10) et au garde client (AC7). */
export function barriereActive(etat: EtatBarriere): boolean {
  return etat.kind === 'activee' || etat.kind === 'illisible'
}

// ─── Réponses ────────────────────────────────────────────────────────────────

/** En-têtes de toute réponse qui dépend d'un credential. */
export const VARY_ACCES = ['Cookie', 'Authorization'] as const

/**
 * Corps et en-têtes d'un refus d'API (D5). Jamais de 307, jamais mis en cache (piège 2).
 *
 * ⚠️ Le 503 `site_access_unavailable` ne porte PAS `no-store`, et ce n'est pas un oubli. Un 503 n'est
 * jamais mis en cache sans directive explicite (RFC 9111 : il n'est pas cacheable par heuristique),
 * donc l'en-tête n'y protège rien. Et il coûte : Chromium ne déclare jamais terminée une réponse
 * `no-store` dont la page ne lit pas le corps (mesuré le 2026-10-06, `networkidle` jamais atteint
 * sur une fiche taxon sans base). Le 503 se lit alors comme le 500 que la page recevait avant.
 * Les en-têtes des caches partagés, eux, y sont : le navigateur ne les lit pas.
 */
export function reponseRefusAcces(code: CodeRefus): Response {
  const indisponible = code === 'site_access_unavailable'
  return new Response(JSON.stringify({ error: code }), {
    status: indisponible ? 503 : 401,
    headers: {
      'Content-Type': 'application/json',
      ...(indisponible ? {} : { 'Cache-Control': 'no-store' }),
      ...Object.fromEntries(ENTETES_CACHE_PARTAGE.map((nom) => [nom, 'no-store'])),
      Vary: VARY_ACCES.join(', '),
    },
  })
}

/**
 * En-têtes lus par les seuls caches partagés (la norme, Cloudflare, Netlify) : pour le cache qui
 * les reconnaît, ils priment sur `Cache-Control`. Posés à `no-store` sur toute réponse qui dépend
 * d'un credential. Piège : les retirer ne suffit pas, un cache réglé pour passer outre
 * `Cache-Control` garderait la réponse. Un navigateur les ignore.
 */
export const ENTETES_CACHE_PARTAGE = [
  'CDN-Cache-Control',
  'Cloudflare-CDN-Cache-Control',
  'Netlify-CDN-Cache-Control',
] as const

/** `Cache-Control` réécrit en privé : `public` et `s-maxage` retirés, `max-age` conservé. */
export function cacheControlPrive(valeur: string | null): string {
  const directives = (valeur ?? '')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean)
  const gardees = directives.filter((d) => {
    const nom = d.split('=')[0].trim().toLowerCase()
    return nom !== 'public' && nom !== 's-maxage' && nom !== 'proxy-revalidate'
  })
  const noms = gardees.map((d) => d.split('=')[0].trim().toLowerCase())
  if (noms.includes('no-store')) return gardees.join(', ')
  if (!noms.includes('private')) gardees.unshift('private')
  return gardees.join(', ')
}

/** Fusionne `Cookie, Authorization` dans `Vary` sans doublon. */
export function varyAvecAcces(valeur: string | null): string {
  const presents = (valeur ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
  if (presents.includes('*')) return '*'
  const bas = new Set(presents.map((v) => v.toLowerCase()))
  for (const v of VARY_ACCES) if (!bas.has(v.toLowerCase())) presents.push(v)
  return presents.join(', ')
}

/** Réécrit en place les en-têtes d'une réponse autorisée derrière la barrière (D6). */
export function rendrePrive(entetes: Headers): void {
  entetes.set('Cache-Control', cacheControlPrive(entetes.get('Cache-Control')))
  for (const nom of ENTETES_CACHE_PARTAGE) entetes.set(nom, 'no-store')
  entetes.set('Vary', varyAvecAcces(entetes.get('Vary')))
}

/** Lit la valeur du cookie `obs_access` dans un en-tête `Cookie` brut. */
export function lireCookieAcces(enteteCookie: string | null | undefined): string | null {
  if (!enteteCookie) return null
  for (const morceau of enteteCookie.split(';')) {
    const i = morceau.indexOf('=')
    if (i < 0) continue
    if (morceau.slice(0, i).trim() === SITE_ACCESS_COOKIE) {
      const v = morceau.slice(i + 1).trim()
      try {
        return decodeURIComponent(v)
      } catch {
        return v
      }
    }
  }
  return null
}
