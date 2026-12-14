// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **T2/T3/T8 : le noyau pur.**
 *
 * Trois propriétés, dont deux transposées telles quelles de BAS-2 parce que le module reprend
 * son idiome (un `let` de portée module publié par un provider, lu sans contexte React) :
 *
 * | AC | Propriété | Ce que coûterait son absence |
 * |---|---|---|
 * | AC8 | la publication est **inerte côté serveur** | un `let` de module a la portée du **process** au SSR : le point de collecte d'un visiteur porterait sur la session du suivant |
 * | AC7 | hors provider, `declarerNonPortable` est un **no-op silencieux** | 13+ écrans mockent `useAdminConfig`, et la couche de données est appelée depuis l'accueil **public** : une exception ferait rougir des suites qui n'ont rien à voir |
 * | D2 | la route est **normalisée** avant lecture | ⛔ le plus discret : le dépôt écrit ses routes avec ET sans barre finale, donc une comparaison stricte aurait reconnu `choropleth-config` (sans marqueur depuis backlog-admin-05) et manqué `stat-info/` — c'est-à-dire livré l'exemplaire signalé du défaut en laissant vivre celui que personne n'avait signalé |
 *
 * ⚠️ **La cohérence des tables est vérifiée ici, pas dans le fichier de garde statique** : ce
 * sont des propriétés de **valeurs**, interrogeables à l'exécution. Une garde textuelle qui les
 * « prouverait » par grep resterait verte au premier déplacement de littéral — motif consigné
 * comme faux dans `docs/admin-config/share-config.md`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  MARQUEURS_NON_PORTABLES,
  MARQUEUR_PAR_ROUTE,
  declarerNonPortable,
  marqueurDeLaRoute,
  publierCollecteNonPortable,
  type MarqueurNonPortable,
} from '@/lib/sandboxNonPortable'
import { LIBELLE_SECTION } from '@/lib/previewCharge'
import { CLES_PREVISUALISABLES } from '@/lib/adminSchemas'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'

beforeEach(() => publierCollecteNonPortable(null))
afterEach(() => vi.unstubAllGlobals())

// ─── D2 — la NORMALISATION de la route ───────────────────────────────────────

describe('BAS-11 / D2 — `marqueurDeLaRoute` normalise, et c’est le cœur du module', () => {
  it('reconnaît les DEUX orthographes, avec et sans barre finale', () => {
    // ⛔ Les deux formes ont existé RÉELLEMENT dans `src/lib/data/admin.ts` :
    // `postAdminMutation('/api/admin/stat-info/', …)` et l'ex-
    // `fetch('/api/admin/choropleth-config', { method: 'PUT' })` (retiré par backlog-admin-05).
    expect(marqueurDeLaRoute('/api/admin/stat-info/')).toBe('stat_info_overrides')
    expect(marqueurDeLaRoute('/api/admin/stat-info')).toBe('stat_info_overrides')
  })

  it('✅ story backlog-admin-05 : `/api/admin/choropleth-config` ne désigne PLUS aucun marqueur', () => {
    // Le style de la carte est la clé `choropleth_style`, qui voyage. Plus aucune écriture ne
    // vise la table ; un marqueur restant nommerait au visiteur un réglage qui voyage désormais.
    expect(marqueurDeLaRoute('/api/admin/choropleth-config')).toBeNull()
    expect(marqueurDeLaRoute('/api/admin/choropleth-config/')).toBeNull()
  })

  it('⚠️ l’URL d’APRÈS la 308 de `trailingSlash: true` rend le MÊME marqueur', () => {
    // Fait MESURÉ le 2026-09-12 sur `bas-biodivhdf.memoireduvivant.com` :
    //   PUT /api/admin/choropleth-config  ⇒ 308 → /api/admin/choropleth-config/ ⇒ 403 sandbox
    // L'application écrit une route, le réseau en sert une autre. Le classement se fait sur le
    // littéral de l'appelant, donc ce cas est aujourd'hui sans objet — mais il cesserait de
    // l'être le jour où on classerait sur `res.url`, et ce test dit que la table tiendrait.
    // (Mesuré sur la route du style, sans marqueur depuis backlog-admin-05 ; `stat-info` porte
    // aujourd'hui la propriété.)
    expect(marqueurDeLaRoute('/api/admin/stat-info')).toBe(marqueurDeLaRoute('/api/admin/stat-info/'))
    // …y compris sur une URL ABSOLUE, forme que prend `res.url` après un `fetch`.
    //
    // ⛔ **L'URL est passée TELLE QUELLE, jamais `new URL(...).pathname`** (correctif de revue
    // adverse, 2026-09-12 — les deux couches l'ont relevé séparément). La première écriture de
    // ce cas appliquait `.pathname` avant l'appel : elle passait donc à la fonction l'entrée
    // d'APRÈS la normalisation qu'on prétendait vérifier, et prouvait que `URL.pathname`
    // fonctionne. Le code, lui, rendait `null` sur une URL absolue — c'est-à-dire qu'il
    // démentait le corollaire que ce test existe pour verrouiller, en restant vert.
    expect(
      marqueurDeLaRoute('https://bas-biodivhdf.memoireduvivant.com/api/admin/stat-info/')
    ).toBe('stat_info_overrides')
    // …et la forme sans barre finale, et celle avec query string.
    expect(
      marqueurDeLaRoute('https://bas-biodivhdf.memoireduvivant.com/api/admin/stat-info')
    ).toBe('stat_info_overrides')
    expect(marqueurDeLaRoute('http://localhost:3000/api/admin/stat-info/?world=fiche')).toBe(
      'stat_info_overrides'
    )
    // ⚠️ Un HÔTE qui ressemble à une route ne doit pas être classé : c'est le chemin qui décide.
    expect(marqueurDeLaRoute('https://api.admin.stat-info.example.com/')).toBeNull()
  })

  it('écarte la query string et le fragment', () => {
    expect(marqueurDeLaRoute('/api/admin/stat-info/?world=fiche')).toBe('stat_info_overrides')
    expect(marqueurDeLaRoute('/api/admin/stat-info#x')).toBe('stat_info_overrides')
  })

  it('une route SANS marqueur rend `null` — ce n’est pas une faute (D7)', () => {
    expect(marqueurDeLaRoute('/api/admin/reset/')).toBeNull()
    expect(marqueurDeLaRoute('/api/admin/config/')).toBeNull()
    expect(marqueurDeLaRoute('')).toBeNull()
  })

  it('⛔ un accès nu à la chaîne de prototype ne rend AUCUN marqueur', () => {
    // Même précaution que `libelleDe` : l'argument vient d'un appelant non validé, et un accès
    // nu rendrait la FONCTION native, que le bandeau afficherait telle quelle au visiteur.
    for (const piege of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(marqueurDeLaRoute(piege)).toBeNull()
      expect(marqueurDeLaRoute(`/api/admin/${piege}`)).toBeNull()
    }
  })
})

// ─── AC8 — la publication est INERTE côté serveur ────────────────────────────

describe('BAS-11 / AC8 — ⛔ AC NÉGATIF : la publication est inerte côté serveur', () => {
  it('publier avec `window` indéfini n’écrit PAS le `let` de module', () => {
    const navigateur = vi.fn()
    publierCollecteNonPortable(navigateur)

    const serveur = vi.fn()
    vi.stubGlobal('window', undefined)
    expect(typeof window).toBe('undefined') // le harnais reproduit bien le SSR
    publierCollecteNonPortable(serveur)
    vi.unstubAllGlobals()

    declarerNonPortable('stat_info_overrides')
    expect(
      serveur,
      '⛔ Un `let` de portée module a la portée du PROCESS au SSR, partagé par toutes les ' +
        'requêtes concurrentes : publier côté serveur ferait porter le point de collecte d’un ' +
        'visiteur aux écritures du visiteur suivant (garde transposée de BAS-2/D3).'
    ).not.toHaveBeenCalled()
    // …et la valeur du navigateur n'a pas été ÉCRASÉE par la tentative serveur.
    expect(navigateur).toHaveBeenCalledWith('stat_info_overrides', null)
  })

  it('⚠️ contrôle anti-tautologie : avec `window`, la publication AGIT bien', () => {
    // Sans ce contrôle, l'assertion ci-dessus serait vraie pour la mauvaise raison (une
    // publication qui n'agit jamais).
    const collecte = vi.fn()
    publierCollecteNonPortable(collecte)
    declarerNonPortable('stat_info_overrides')
    expect(collecte).toHaveBeenCalledWith('stat_info_overrides', null)
  })
})

// ─── AC7 — le repli est le SILENCE, pas l'erreur ─────────────────────────────

describe('BAS-11 / AC7 — ⛔ AC NÉGATIF : hors provider, un no-op silencieux', () => {
  it('déclarer sans provider ne lève rien et n’avertit pas', () => {
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rougir = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => declarerNonPortable('stat_info_overrides')).not.toThrow()
    expect(avertir).not.toHaveBeenCalled()
    expect(rougir).not.toHaveBeenCalled()
    avertir.mockRestore()
    rougir.mockRestore()
  })

  it('`null` traverse sans rien faire — l’appelant n’a pas à se brancher', () => {
    const collecte = vi.fn()
    publierCollecteNonPortable(collecte)
    expect(() => declarerNonPortable(null)).not.toThrow()
    expect(collecte).not.toHaveBeenCalled()
  })
})

// ─── D4/D5 — cohérence des tables : nommé, hors périmètre, atteignable ───────

describe('BAS-11 / D4 — tout marqueur est NOMMÉ en langage produit', () => {
  it.each([...MARQUEURS_NON_PORTABLES])('%s a un libellé, et il ne trahit pas le schéma', (m) => {
    const libelle = (LIBELLE_SECTION as Record<string, string>)[m]
    // ⛔ On affirme d'abord que le libellé EXISTE : sans cela, `undefined` passerait les deux
    // assertions suivantes en ne prouvant rien (piège relevé en revue adverse de BAS-10).
    expect(libelle).toBeTypeOf('string')
    expect(libelle.length).toBeGreaterThan(3)
    // Jamais l'identifiant technique : le visiteur n'a pas à connaître la structure du schéma.
    expect(libelle).not.toContain('_')
    expect(libelle).not.toContain(m)
  })

  it('⚠️ le style de la carte, devenu une clé, a un libellé DISTINCT de ses voisins de section', () => {
    // Story backlog-admin-05 : `/admin/carte` poste `choropleth_style`, `choropleth_ui` et
    // `layers_config` dans le MÊME clic. Deux libellés identiques feraient lire « Ce lien emporte
    // 3 réglages » suivi de deux fois le même nom. L'ex-marqueur `choropleth_config` (« les
    // palettes de couleurs de la carte ») a quitté la table de libellés avec son marqueur.
    expect(LIBELLE_SECTION.choropleth_style).toBe('les couleurs de la carte')
    expect(LIBELLE_SECTION.choropleth_style).not.toBe(LIBELLE_SECTION.choropleth_ui)
    expect(LIBELLE_SECTION.choropleth_style).not.toBe(LIBELLE_SECTION.choropleth_default)
    expect(LIBELLE_SECTION.choropleth_style).not.toBe(LIBELLE_SECTION.layers_config)
    expect(MARQUEURS_NON_PORTABLES as readonly string[]).not.toContain('choropleth_config')
    expect(Object.keys(LIBELLE_SECTION)).not.toContain('choropleth_config')
  })
})

describe('BAS-11 / D5 — un marqueur N’EST PAS une section de configuration', () => {
  it.each([...MARQUEURS_NON_PORTABLES])('%s n’est ni prévisualisable, ni une clé admin_config', (m) => {
    // ⛔ C'est ce qui fait tomber le marqueur dans la branche « hors périmètre » PAR
    // CONSTRUCTION, sans branche dédiée : `CLES_PREVISUALISABLES` est DÉRIVÉE du schéma, et un
    // nom de table ne peut pas y entrer. Le jour où l'un le deviendrait, le marqueur cesserait
    // d'être un aveu pour devenir une section fantôme — et ce test rougirait.
    expect(CLES_PREVISUALISABLES as readonly string[]).not.toContain(m)
    expect(Object.keys(DEFAULT_ADMIN_CONFIG)).not.toContain(m)
  })
})

describe('BAS-11 — contrôle anti-mort : aucun marqueur DÉCLARÉ sans route qui le pose', () => {
  it('chaque marqueur figure dans `MARQUEUR_PAR_ROUTE`', () => {
    // ⛔ Un marqueur déclaré, nommé au bandeau, et qu'aucune route ne désigne serait un aveu
    // MORT : il ne peut jamais s'afficher. Le contrôle inverse est tenu par le TYPE
    // (`satisfies Record<string, MarqueurNonPortable>` : une route ne peut pas désigner autre
    // chose qu'un marqueur déclaré).
    const routes = new Set<MarqueurNonPortable>(Object.values(MARQUEUR_PAR_ROUTE))
    expect([...routes].sort()).toEqual([...MARQUEURS_NON_PORTABLES].sort())
  })

  it('⚠️ contrôle anti-vide : le dépôt en déclare bien un (deux jusqu’à backlog-admin-05)', () => {
    expect(MARQUEURS_NON_PORTABLES.length).toBe(1)
  })
})
