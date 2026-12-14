// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4 (backlog-cleanup-url-hardening) — `?preview=` validation Zod.
 *
 * Cible : `previewAdminConfigSchema` dans `src/lib/adminSchemas.ts`.
 * Le Server Component `src/app/territoire/[type]/[code]/page.tsx` consomme ce
 * schéma + une regex base64 pré-décodage pour valider le payload `?preview=`.
 *
 * Au lieu de mocker tout le Server Component (await params/searchParams +
 * getAdminConfigCached + getStatInfoOverrides), on teste directement le schéma
 * — c'est lui qui contient toute la logique de sécurité (refus clés inconnues,
 * blocage __proto__, validation par section).
 */

import { describe, it, expect } from 'vitest'
import { previewAdminConfigSchema } from '../adminSchemas'

describe('previewAdminConfigSchema (AC4 — ?preview= injection guard)', () => {
  it('accepte un payload partiel valide (1 seule section)', () => {
    const result = previewAdminConfigSchema.safeParse({
      seo: {
        title: 'Mon site',
        subtitle: 'Sous-titre',
        description: 'Description',
        og_title: 'OG title',
        og_description: 'OG desc',
        og_url: 'https://example.fr',
        lang: 'fr',
        robots: 'index,follow',
      },
    })
    expect(result.success).toBe(true)
  })

  it('accepte un payload vide (aucune section)', () => {
    const result = previewAdminConfigSchema.safeParse({})
    expect(result.success).toBe(true)
  })

  it('REFUSE une clé inconnue (injection arbitraire)', () => {
    const result = previewAdminConfigSchema.safeParse({
      malicious_key: { evil: 'payload' },
    })
    expect(result.success).toBe(false)
  })

  it('REFUSE __proto__ comme clé top-level (prototype pollution)', () => {
    // JSON.parse autorise __proto__ comme clé propre depuis ES2015 ; le schéma strict bloque.
    const payload = JSON.parse('{"__proto__": {"polluted": true}}')
    const result = previewAdminConfigSchema.safeParse(payload)
    expect(result.success).toBe(false)
  })

  it('REFUSE constructor comme clé top-level', () => {
    const payload = JSON.parse('{"constructor": {"prototype": {}}}')
    const result = previewAdminConfigSchema.safeParse(payload)
    expect(result.success).toBe(false)
  })

  it('REFUSE admin_auth dans le payload (jamais exposé via ?preview=)', () => {
    const result = previewAdminConfigSchema.safeParse({
      admin_auth: { password_hash: 'abc' },
    })
    expect(result.success).toBe(false)
  })

  it('REFUSE une section avec des champs invalides (theme.primary_ramp non-hex)', () => {
    const result = previewAdminConfigSchema.safeParse({
      theme: {
        primary_ramp: ['not-a-hex-color'],
      },
    })
    expect(result.success).toBe(false)
  })

  it('accepte plusieurs sections valides combinées', () => {
    const result = previewAdminConfigSchema.safeParse({
      theme: {
        primary_ramp: ['#2d5016', '#cd853f'],
      },
      features: {
        share: true,
        download: true,
        comparison: false,
        chart_info: true,
        chart_fullscreen: true,
        chart_table: true,
        chart_data_export: true,
        chart_png_export: true,
        chart_embed: true,
        show_incomplete_year: true,
        default_year_start: 2020,
        show_header_kpis: true,
      },
    })
    expect(result.success).toBe(true)
  })
})

/**
 * Story `backlog-bac-a-sable-admin-5-schema` (BAS-5, AC7 / D5) — l'export **dérivé**.
 *
 * ⛔ **Il existe pour empêcher une panne muette de BAS-4.** Le producteur de liens
 * (« copier le lien ») doit sérialiser l'état courant de l'écran admin. S'il sérialise l'objet
 * de configuration ENTIER, le lien porte des clés non prévisualisables, `previewAdminConfigSchema`
 * est `.strict()`, Zod rejette **tout**, `parsePreviewParam` rend `null` — et le bouton fabrique
 * un lien **inerte**, sans erreur, sans log, sans rien. Le réflexe naturel du développeur qui
 * écrira BAS-4 sera alors d'écrire une liste en dur dans le composant : ce serait la
 * **quatrième** liste du dépôt sur le même sujet, et la première à diverger.
 */
describe('CLES_PREVISUALISABLES (BAS-5 / AC7) — la liste que BAS-4 doit consommer', () => {
  it('est DÉRIVÉE du schéma, jamais recopiée', async () => {
    const { CLES_PREVISUALISABLES, previewAdminConfigSchema: schema } = await import('../adminSchemas')
    // Égalité stricte, ordre compris : une liste recopiée dériverait au premier ajout de clé.
    expect(CLES_PREVISUALISABLES).toEqual(Object.keys(schema.shape))
  })

  it('n’est pas vide (contrôle anti-vide : une liste vide passerait toutes les autres assertions)', async () => {
    const { CLES_PREVISUALISABLES } = await import('../adminSchemas')
    expect(CLES_PREVISUALISABLES.length).toBeGreaterThanOrEqual(26)
  })

  it('⛔ ne contient AUCUNE des 4 clés exclues (assertion de NON-FUITE, pas une redite)', async () => {
    const { CLES_PREVISUALISABLES } = await import('../adminSchemas')
    // Ces quatre-là ne doivent jamais voyager dans une URL. Le test précédent prouve que la liste
    // SUIT le schéma ; celui-ci prouve que le SCHÉMA lui-même n'a pas dérivé — deux questions
    // distinctes, et la seconde est celle qui a un coût de sécurité (`admin_auth`) ou de
    // vérité (`provenance`, une fausse provenance circulerait sous l'URL du tenant).
    // ⚠️ `app_mode` et `default_world` en sont SORTIES le 2026-10-02 (story backlog-admin-04a),
    // puis `perimetre_regnes` (story backlog-admin-04b) : voir le test
    // suivant, qui affirme désormais leur présence.
    const EXCLUES = [
      'admin_auth',
      'fiche_config',
      'analytics_config',
      'provenance',
    ]
    const fuites = EXCLUES.filter((cle) => (CLES_PREVISUALISABLES as string[]).includes(cle))
    expect(
      fuites,
      'Ces clés sont exclues du preview et se retrouveraient pourtant dans un lien partagé :\n  ' +
        fuites.join('\n  ') +
        '\n→ voir la docstring de `previewAdminConfigSchema` pour la raison de chacune.'
    ).toEqual([])
  })

  it('backlog-admin-04a — `app_mode` et `default_world` y figurent (exclusions levées le 2026-10-02)', async () => {
    const { CLES_PREVISUALISABLES } = await import('../adminSchemas')
    expect(CLES_PREVISUALISABLES).toContain('app_mode')
    expect(CLES_PREVISUALISABLES).toContain('default_world')
  })

  it('backlog-admin-04b — `perimetre_regnes` y figure (même décision, exclusion levée par 04b)', async () => {
    const { CLES_PREVISUALISABLES } = await import('../adminSchemas')
    expect(CLES_PREVISUALISABLES).toContain('perimetre_regnes')
  })

  it('⚠️ `site_access` y figure BIEN — et ce n’est pas une fuite', async () => {
    const { CLES_PREVISUALISABLES } = await import('../adminSchemas')
    // Cette liste répond à « que la charge peut-elle PORTER sans être rejetée ? », pas à
    // « qu'est-ce qui a un effet ? ». `site_access` est acceptée par le schéma puis RETIRÉE à
    // l'aiguillage (`CLES_JAMAIS_PREVISUALISABLES`) : l'en retirer ICI ferait fabriquer par
    // BAS-4 des liens que `.strict()` rejetterait en bloc si la clé y traînait par ailleurs.
    // Le fait qu'elle n'ait aucun effet est prouvé ailleurs, par comportement
    // (`admin-config-portees.test.ts`, portée `preview: false`).
    expect(CLES_PREVISUALISABLES).toContain('site_access')
  })
})

/**
 * Story BAS-5 — les 5 « substituts de démonstration » ouverts au preview.
 *
 * ⚠️ **La sonde comportementale de `admin-config-portees.test.ts` ne peut PAS couvrir ça** :
 * sa charge générique est `DEFAULT_ADMIN_CONFIG[cle]`, et pour trois de ces cinq clés le défaut
 * est l'objet **VIDE** (`layers_config`, `statuts_config`, `kpi_placement`). Elle prouve donc
 * l'appartenance au schéma, sans toucher un seul sous-champ. Un resserrement futur d'un
 * sous-schéma tuerait les liens de démonstration **sans faire rougir cette sonde-là** (rejet en
 * bloc, muet). Relevé en revue adverse le 2026-09-04.
 */
describe('BAS-5 — les charges de démonstration RÉELLES des 5 clés ouvertes', () => {
  const CHARGES: Record<string, unknown> = {
    // Les 3 clés à effet SSR immédiat : ce sont EXACTEMENT les charges de la revue navigateur.
    kpi_placement: { fiche: 'entete', territoire: 'entete' },
    statuts_config: { fiche: { familles_masquees: ['Réglementation', 'Directives'] } },
    representations_config: { available: ['tree'], default: 'tree' },
    // Les 2 clés à effet différé BAS-2 (lues par le seul `/api/choropleth-ui`).
    layers_config: { enabled: true, blocks: ['basemaps', 'choropleth'], ramps: { allowed: ['viridis'] } },
    choropleth_default: { metric: 'obs', filtre: null },
  }

  it.each(Object.entries(CHARGES))('%s : une charge de démonstration réelle est acceptée', (cle, charge) => {
    const r = previewAdminConfigSchema.safeParse({ [cle]: charge })
    expect(
      r.success,
      `La charge de démonstration de \`${cle}\` est refusée : \`.strict()\` rejette EN BLOC, ` +
        'donc TOUT lien la portant devient inerte, sans erreur ni log. ' +
        (r.success ? '' : JSON.stringify(r.error.issues))
    ).toBe(true)
  })

  it('⛔ la sortie d’un RÉSOLVEUR n’est PAS une charge valide (piège n°1 de BAS-4)', async () => {
    const { resolveStatutsConfig } = await import('../statutsConfig')
    const { resolveKpiPlacement } = await import('../kpiPlacement')
    const { getRepresentationsConfig } = await import('../representationsCatalog')

    // Deux résolveurs tuent le lien EN BLOC : leur forme n'est pas celle du schéma d'écriture.
    expect(
      previewAdminConfigSchema.safeParse({ statuts_config: resolveStatutsConfig({}) }).success,
      '`resolveStatutsConfig` rend du camelCase (`listePreferee`) ; le schéma attend ' +
        '`liste_preferee`. Si ce test rougit, les deux formes se sont rapprochées : mettre à ' +
        'jour la docstring de `previewAdminConfigSchema`, qui prescrit la valeur STOCKÉE.'
    ).toBe(false)
    expect(
      previewAdminConfigSchema.safeParse({ kpi_placement: resolveKpiPlacement('fiche', {}) }).success
    ).toBe(false)

    // Le troisième est PIRE : accepté, donc silencieux, et amputé de ce que l'admin a réglé.
    const repr = previewAdminConfigSchema.safeParse({
      representations_config: getRepresentationsConfig(undefined),
    })
    expect(repr.success).toBe(true)
    expect(
      Object.keys((repr.data as { representations_config: object }).representations_config),
      '`getRepresentationsConfig` ne rend que `{available, default}` : un lien construit ' +
        'depuis lui PERD la profondeur de la Couronne et les 5 plafonds de zoom, et démontre ' +
        'donc le contraire de ce que l’admin vient de régler. Lien valide, démonstration fausse.'
    ).toEqual(['available', 'default'])
  })
})

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC9 : le recul maximal voyage avec
 * `?preview=`** sans code neuf, parce que le schéma de preview réutilise
 * `representationsConfigSchema`. La sortie du parse est vérifiée, pas seulement `success` : une
 * propriété stripée passerait la validation et n'atteindrait jamais la page.
 */
describe('AC9 : `representations_config.min_zoom` dans une charge de preview', () => {
  it('⭐ `min_zoom: 0.5` est accepté et SURVIT au parse', async () => {
    const { readStoredMinZoom } = await import('@/lib/especes/zoomLimits')
    const parsed = previewAdminConfigSchema.safeParse({
      representations_config: { available: ['tree'], default: 'tree', min_zoom: 0.5 },
    })
    expect(parsed.success).toBe(true)
    expect(readStoredMinZoom(parsed.data?.representations_config)).toBe(0.5)
  })

  it('`min_zoom: 0.6` est refusé, comme à l’écriture', () => {
    const parsed = previewAdminConfigSchema.safeParse({
      representations_config: { available: ['tree'], default: 'tree', min_zoom: 0.6 },
    })
    expect(parsed.success).toBe(false)
  })
})
