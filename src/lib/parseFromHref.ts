// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Valide la valeur du paramètre `?from=` sur la route `/espece/[cd_ref]`.
 *
 * Story 8-1 (architecture §3.5, UX D7). Le composant `<FicheTaxon>` rend un
 * bouton "Retour au territoire X" qui pointe sur cette valeur. Sans contrôle,
 * un attaquant peut forger `?from=https://evil.com` pour exfiltrer le visiteur
 * vers un site tiers — pattern open-redirect classique.
 *
 * Whitelist stricte : path territoire interne `/territoire/{type}/{code}` où
 * `type` est l'un des 7 types supportés et `code` est `[A-Za-z0-9_-]+`. Tout
 * le reste (URL absolue, schéma exotique, query string, fragment, longueur
 * abusive) → `null` → fallback `/territoires` côté composant.
 *
 * Story 9-3 (architecture §3.2) : 2 origines supplémentaires whitelistées pour
 * la navigation espèce→taxon et taxon→taxon du fil d'Ariane cliquable —
 * `/espece/{cd_ref}` et `/taxon/{rang}/{cd_ref}` (rang = whitelist supra D1, pas
 * `genre`/`espece`). Le pattern territoire reste **strictement inchangé**. La
 * borne `\d{1,7}` est cohérente avec `parseCdRef` (max 9 999 999).
 *
 * Fix navigation retour : les deux racines home (paire `AxeSwitch` — `/especes`
 * et `/territoires`) sont aussi des origines internes légitimes. Sans elles, une
 * fiche ouverte depuis `/especes` retombait sur `/territoires` (mauvais axe).
 */
import { MAX_HREF_ACCUEIL_ESPECES, PARAMS_FILTRES_ACCUEIL } from '@/lib/especes/filtresAccueilUrl'

const FROM_HOME = /^\/(especes|territoires)$/
const FROM_TERRITOIRE = /^\/territoire\/(com|znieff|ens|pnr|rnn|epci|mailles)\/[A-Za-z0-9_-]+$/
const FROM_ESPECE = /^\/espece\/\d{1,7}$/
const FROM_TAXON = /^\/taxon\/(regne|phylum|classe|ordre|famille)\/\d{1,7}$/
/**
 * Story `backlog-filtres-especes-1-etat-url` (AC5) : l'accueil Espèce FILTRÉ, pour que le retour
 * d'une fiche restaure les filtres. Chemin fixe, requête dans l'alphabet que produit
 * `URLSearchParams.toString()` (lettres, chiffres, `%XX`, `*-._+`), paires `nom=valeur` séparées
 * par un `&` unique. Aucun `/`, `:`, `#` en clair : rien qui puisse changer de chemin ou d'hôte.
 */
const FROM_ACCUEIL_ESPECES = /^\/especes\?[A-Za-z0-9_]+=[A-Za-z0-9%*._+,-]*(&[A-Za-z0-9_]+=[A-Za-z0-9%*._+,-]*)*$/
/** Noms admis dans la requête de l'accueil filtré : ses filtres et `repr`, rien d'autre (ni `preview`, ni `from`). */
const NOMS_ACCUEIL_ESPECES: ReadonlySet<string> = new Set([...PARAMS_FILTRES_ACCUEIL, 'repr'])
/** Un accueil filtré dépasse vite 200 caractères (plusieurs rangs, lieux) ; il garde une borne. */
const MAX_ACCUEIL_ESPECES = MAX_HREF_ACCUEIL_ESPECES

function estAccueilEspecesFiltre(raw: string): boolean {
  if (raw.length > MAX_ACCUEIL_ESPECES || !FROM_ACCUEIL_ESPECES.test(raw)) return false
  const requete = raw.slice(raw.indexOf('?') + 1)
  return requete.split('&').every((paire) => NOMS_ACCUEIL_ESPECES.has(paire.slice(0, paire.indexOf('='))))
}

export function parseFromHref(raw: string | undefined | null): string | null {
  if (!raw) return null
  if (estAccueilEspecesFiltre(raw)) return raw
  if (raw.length > 200) return null
  return FROM_HOME.test(raw) ||
    FROM_TERRITOIRE.test(raw) ||
    FROM_ESPECE.test(raw) ||
    FROM_TAXON.test(raw)
    ? raw
    : null
}
