// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **recopie du preview sur un href.**
 *
 * BAS-0 a posé le tuyau (`?preview=` → header `x-preview-config`), BAS-1 l'a branché aux 19
 * surfaces qui rendent l'observatoire. Il manquait le geste qui rend le tout utilisable : sans
 * lui, **le paramètre meurt à la requête suivante** et le décor que le prospect vient de régler
 * disparaît au premier clic. Ce n'est pas un défaut du transport, c'est la conséquence assumée
 * du choix « header, jamais cookie » (BAS-0, décision 1), qui renvoyait explicitement ici.
 *
 * ⛔ **MODULE PUR ET ISOMORPHE.** Il est importé par du code client (`<LienInterne>`), donc :
 * aucun import hors `previewTransport.ts` — le seul module serveur-adjacent qu'il ait le droit
 * de toucher, parce qu'il porte **zéro import** par construction (contrainte edge de BAS-0).
 * Importer quoi que ce soit de `src/lib/admin*` ferait entrer `pool` dans le bundle client.
 *
 * ## La règle qui porte tout : quand le preview est absent, le href sort BYTE-IDENTIQUE
 *
 * C'est le seul contrat qui garantisse zéro régression sur 100 % des visiteurs de tous les
 * tenants. Il est vérifié caractère pour caractère par l'AC9, sur des composants réels.
 */
import { PREVIEW_QUERY_PARAM } from '@/lib/previewTransport'

/** Schéma d'URL (`mailto:`, `tel:`, `data:`, `blob:`, `https:`…) en tête de chaîne. */
const SCHEMA_RE = /^[a-zA-Z][a-zA-Z0-9+.\-]*:/

/**
 * Refuse d'ajouter le preview à un href, avec une victime par ligne (D3).
 *
 * ⛔ **Le refus du doublon n'est pas de l'hygiène d'URL, c'est la fonction elle-même.** Le
 * middleware lit `searchParams.getAll(PREVIEW_QUERY_PARAM)` et **refuse en bloc** si
 * `valeurs.length !== 1`. Un lien qui ajoute un second `preview=` ne produit donc pas « un
 * preview un peu bizarre » : il produit **zéro preview**, sur la page d'arrivée et sur toutes
 * les suivantes. Rien ne casse, rien ne se plaint, le décor retombe à la configuration de la
 * base — c'est le piège le plus cher de cette story.
 */
function refuse(href: string, query: string): boolean {
  // ⛔ Hors-site : le décor du prospect fuirait vers un site tiers, en clair, dans la query
  // string ET dans le `Referer` du tiers. Trois formes, pas une — le dépôt a déjà payé cette
  // leçon sur `sanitizeFrom.ts` (story `backlog-security-acces-open-redirect`) et son en-tête
  // l'écrit : Firefox/WebKit normalisent `/\host` en `//host`, et le parseur URL du WHATWG
  // **strippe** `\t`/`\n`/`\r` du `Location` AVANT de naviguer. Ne tester que `//` laisse donc
  // passer `/\evil.tld` et `/\t//evil.tld`, qui sont des navigations hors-site à l'arrivée.
  const nu = href.replace(/[\t\n\r]/g, '')
  if (nu.startsWith('//') || /^\/[\\]/.test(nu) || SCHEMA_RE.test(nu)) return true
  // Fragment pur : un `?preview=` sur une ancre RECHARGE la page au lieu d'y sauter.
  if (nu.startsWith('#')) return true
  // ⛔ L'écran admin lit la configuration RÉELLE (BAS-1, G2 ; BAS-0, décision 5). Le middleware
  // efface d'ailleurs le header sur cette branche : un preview y serait de toute façon inerte,
  // mais visible dans l'URL, donc mensonger. Prédicat aligné sur `isAdminRoute` du middleware
  // (`startsWith`, pas d'égalité de segment) : deux prédicats divergents, c'est deux vérités.
  if (nu.startsWith('/admin') || nu.startsWith('/api/admin')) return true
  // Doublon — voir l'encadré ci-dessus. `URLSearchParams` compare le NOM du paramètre, donc
  // `?previewer=1` n'est pas un doublon (un `includes('preview=')` s'y serait trompé).
  if (query && new URLSearchParams(query).has(PREVIEW_QUERY_PARAM)) return true
  return false
}

/**
 * Rend `href` porteur du preview courant, ou `href` **inchangé** si l'un des refus de D3
 * s'applique — ou si `preview` est absent.
 *
 * ⛔ **Encodage par `encodeURIComponent`, JAMAIS une concaténation nue** (D4). La charge est du
 * base64 **standard** : son alphabet contient `+`, `/` et `=`, et dans une query string lue en
 * `application/x-www-form-urlencoded`, **`+` signifie ESPACE**. `sanitizePreviewParam` répare la
 * casse à la lecture (BAS-0 l'a livré après une panne muette mesurée en revue adverse), mais un
 * producteur qui s'appuie sur la réparation de son consommateur est un producteur qui ment : le
 * jour où la lecture change de main (un `fetch` de BAS-2, un CDN, un client tiers), la chaîne
 * n'est plus réparée et le lien devient inerte.
 *
 * ⚠️ Le découpage est **manuel** (`indexOf`), pas `new URL(...)` : passer par `URL` normalise le
 * chemin et ré-encode la query existante, ce qui ferait perdre la byte-identité promise ci-dessus.
 */
export function avecPreview(href: string, preview: string | null | undefined): string {
  if (!href || typeof preview !== 'string' || preview.length === 0) return href

  const iHash = href.indexOf('#')
  const fragment = iHash === -1 ? '' : href.slice(iHash)
  const sansFragment = iHash === -1 ? href : href.slice(0, iHash)
  const iQuery = sansFragment.indexOf('?')
  const chemin = iQuery === -1 ? sansFragment : sansFragment.slice(0, iQuery)
  const query = iQuery === -1 ? '' : sansFragment.slice(iQuery + 1)

  if (refuse(href, query)) return href

  // Recomposition manuelle : chemin + `?` + query existante (+ `&`) + paramètre + fragment.
  // ⚠️ Le paramètre est ajouté **après** la query existante et **avant** le fragment : un
  // `#ancre` qui précéderait la query donnerait une URL que le navigateur ne parse plus.
  const prefixe = query ? `${chemin}?${query}&` : `${chemin}?`
  return `${prefixe}${PREVIEW_QUERY_PARAM}=${encodeURIComponent(preview)}${fragment}`
}
