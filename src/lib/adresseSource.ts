// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'adresse source d'une requête, telle que la pose le proxy de confiance de l'hébergement, et la
 * clé de limiteur qu'on en tire (story `backlog-revue-demo`, AC3, constats B5-B-02 et B2-A-06).
 *
 * ⛔ Jamais un en-tête que le client peut fournir. Chaque hébergement a le sien :
 * - **Coolify** (Traefik, reconnu à `COOLIFY_RESOURCE_UUID`, que Coolify injecte dans chaque
 *   conteneur) : `X-Real-Ip`. Sans `forwardedHeaders.trustedIPs` (cas d'un serveur Coolify en
 *   service), Traefik efface les `X-Forwarded-*` et `X-Real-Ip` reçus du client et pose les
 *   siens depuis l'adresse de connexion. `X-Nf-Client-Connection-Ip`, lui, traverse Traefik tel que
 *   le client l'a écrit : il n'est jamais lu ici.
 * - **Netlify** : `X-Nf-Client-Connection-Ip`, le seul en-tête d'adresse que Netlify garantit.
 *   Le premier jeton de `X-Forwarded-For`, lui, est écrit par le client.
 * Ailleurs (poste de développement, autre hébergeur), `null` : toutes les requêtes partagent une
 * seule clé, et le limiteur retombe sur le comportement global d'avant.
 */
import { createHmac } from 'crypto'

/** Nom d'en-tête acceptable pour `SOURCE_ADDRESS_HEADER` : un seul jeton, sans espace ni virgule. */
const NOM_ENTETE = /^[a-z0-9-]{1,64}$/

/**
 * En-têtes en liste, que le client commence et que chaque relais complète : leur valeur n'est
 * jamais une adresse unique posée par le relais. Refusés comme réglage.
 */
const ENTETES_EN_LISTE = new Set(['x-forwarded-for', 'forwarded'])

/**
 * Derrière un relais (Cloudflare devant Traefik), l'en-tête de l'hébergement porte l'adresse du
 * relais : tous ses visiteurs partageraient une clé, et trois essais d'un passant fermeraient la
 * connexion à tous. `SOURCE_ADDRESS_HEADER` nomme alors l'en-tête que ce relais pose.
 * Piège : ne la poser que si l'instance n'est joignable que par ce relais. Sinon l'en-tête vient
 * du client, qui choisit sa clé. Réglage illisible ou refusé : aucun.
 */
function enteteDuRelais(env: NodeJS.ProcessEnv): string | null {
  const regle = env.SOURCE_ADDRESS_HEADER?.trim().toLowerCase()
  return regle && NOM_ENTETE.test(regle) && !ENTETES_EN_LISTE.has(regle) ? regle : null
}

function enteteDeLHebergement(env: NodeJS.ProcessEnv): string {
  return env.COOLIFY_RESOURCE_UUID ? 'x-real-ip' : 'x-nf-client-connection-ip'
}

/**
 * Piège : une requête sans l'en-tête du relais est arrivée sans lui, directement à l'hébergement,
 * dont l'en-tête porte alors l'adresse du client. S'arrêter là laisserait cette requête sans
 * source, donc sans borne.
 */
export function adresseSource(entetes: Pick<Headers, 'get'>, env: NodeJS.ProcessEnv = process.env): string | null {
  const relais = enteteDuRelais(env)
  const adresse = (relais ? entetes.get(relais)?.trim() : '') || entetes.get(enteteDeLHebergement(env))?.trim()
  return adresse ? adresse : null
}

/** Développe une adresse IPv6 en huit groupes de quatre chiffres, ou `null` si elle est illisible. */
function groupesIpv6(adresse: string): string[] | null {
  const [tete, queue, ...reste] = adresse.split('::')
  if (reste.length > 0) return null
  const gauche = tete ? tete.split(':') : []
  const droite = queue !== undefined && queue !== '' ? queue.split(':') : []
  const manquants = 8 - gauche.length - droite.length
  if (queue === undefined ? manquants !== 0 : manquants < 1) return null
  const groupes = [...gauche, ...Array(queue === undefined ? 0 : manquants).fill('0'), ...droite]
  return groupes.every((g) => /^[0-9a-f]{1,4}$/i.test(g)) ? groupes.map((g) => g.toLowerCase().padStart(4, '0')) : null
}

/**
 * Forme canonique de l'adresse pour le limiteur. Une adresse IPv6 compte pour son préfixe /64 :
 * un poste en IPv6 dispose d'un /64 entier, et en tirer une adresse neuve à chaque essai
 * contournerait la borne par source. Une IPv4 encapsulée (`::ffff:a.b.c.d`) redevient IPv4.
 */
export function formeCanonique(adresse: string): string {
  const a = adresse.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const encapsulee = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a)
  if (encapsulee) return encapsulee[1]
  if (!a.includes(':')) return a
  const groupes = groupesIpv6(a)
  return groupes ? `${groupes.slice(0, 4).join(':')}::/64` : a
}

/**
 * Clé de la source dans le compteur de connexion : un condensé, jamais l'adresse en clair (le
 * compteur vit dans `admin_config`, lisible par tout compte de base). HMAC sur `AUTH_SECRET` :
 * l'espace des IPv4 est assez petit pour qu'un condensé nu se renverse.
 */
export function cleDeSource(adresse: string | null, secret: string | undefined = process.env.AUTH_SECRET): string {
  if (!adresse) return 'inconnue'
  return createHmac('sha256', secret || 'limiteur-connexion').update(formeCanonique(adresse)).digest('hex').slice(0, 24)
}
