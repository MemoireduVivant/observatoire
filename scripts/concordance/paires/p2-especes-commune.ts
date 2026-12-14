// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Combien d'espèces sur cette commune ?
/**
 * P2 : la carte d'accueil contre la liste des communes de la page territoire, commune par
 * commune (série indexée par code INSEE).
 *
 * ⚠️ Les deux côtés sont RÉPUTÉS JUSTES (somme à zone unique, gonflement mesuré 0,0 % sur une
 * base réelle). C'est voulu : une paire qui démarre verte est la seule qui prouve que le harnais ne
 * rend pas rouge par défaut (AC18). Trois rouges au premier run ne prouveraient rien sans elle.
 *
 * ⚠️ `/api/territoires/stats` ignore `code` : elle rend toutes les zones du type. La série
 * compare donc TOUTES les communes, pas un échantillon.
 *
 * ÉTAGE CHER (D-C0-5) : l'égalité dépend de ce que les deux VMs agrégées
 * (`home_commune_stats`, `territoire_stats_summary`) contiennent réellement après leur refresh,
 * y compris leur ordre de refresh. Il faudrait inventer ce contenu pour le fixturer, et
 * l'inventer est exactement le bug.
 *
 * Candidate d'extension, hors lot 0 et NOMMÉE pour ne pas être redécouverte : sur une instance
 * en service, `home_global_stats` rend `com` 3 416 espèces, `epci` 3 421, `mailles` 3 420.
 */
import { lireNombre, lireTableau } from '../lectures'
import { serie, type Paire, type Point } from '../types'

const DIRECTE_A_L_ORIGINE =
  'aucun cache serveur ; en-têtes CACHE_AGGREGATES (s-maxage 24 h) sans effet quand la sonde vise ' +
  'le serveur Next lui-même : elle envoie `cache-control: no-cache` pour tout intermédiaire'

const P2: Paire = {
  id: 'P2',
  question: 'Combien d’espèces sur cette commune ?',
  etageCher:
    'L’égalité dépend du contenu réel de deux VMs agrégées après leur refresh : il faudrait l’inventer ' +
    'pour le fixturer, et l’inventer est exactement le bug.',
  // Deux listes de communes : 3 800 sur une base régionale, près de 35 000 sur une base nationale.
  budgetLignes: 100_000,
  prerequis: {
    // Sans `territoire_stats_summary`, la route rend un 500 (exception nommée d'INV-005) ; sans
    // `home_commune_stats`, la carte retombe sur le live, qui reste le code livré : pas un prérequis.
    relations: ['territoire_stats_summary', 'observatoire_commune'],
    territoires: ['com'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [
        {
          nom: 'carte d’accueil, nombre d’espèces par commune (GET /api/communes/stats/, nb_esp)',
          lecture: { mode: 'directe', pourquoi: DIRECTE_A_L_ORIGINE },
        },
      ],
    },
    B: {
      nature: 'route',
      surfaces: [
        {
          nom: 'page territoire, liste des communes (GET /api/territoires/stats/?type=com, nb_esp)',
          lecture: { mode: 'directe', pourquoi: DIRECTE_A_L_ORIGINE },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const carte = await lireTableau(ctx, '/api/communes/stats/')
    const territoire = await lireTableau(ctx, '/api/territoires/stats/?type=com')
    const points = (lignes: Record<string, unknown>[], col: 'insee' | 'code'): Point[] =>
      lignes
        .map((l) => ({ cle: String(l[col]), v: lireNombre(l.nb_esp, 'nb_esp') }))
        .sort((x, y) => x.cle.localeCompare(y.cle))
    return { A: serie(points(carte, 'insee')), B: serie(points(territoire, 'code')) }
  },
}

export default P2
