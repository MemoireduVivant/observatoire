// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-10-cles-logiques-portables` (BAS-10) — **la traduction des
 * trois clés d'API LOGIQUES en sections portables.**
 *
 * Couvre AC1 (panneau « À propos »), AC2 (toggles `chart_*` de la fiche), AC3 (place du bandeau
 * de chiffres), **AC4** (⛔ la fusion PRÉSERVE ce que le fragment ne porte pas — l'AC le plus
 * important du lot), AC6 (la valeur complète vient de l'écran, jamais d'un résolveur), AC7 (une
 * section fusionnée refusée est retirée ET nommée) et AC11 (deux écrans qui postent `features`).
 *
 * ## ⛔ Pourquoi AC4 existe, et pourquoi il porte tout le reste
 *
 * Le payload d'une clé logique est un **fragment**, jamais la clé : l'écriture réelle est un
 * `jsonb_set` PATH-SCOPÉ côté serveur. Le merge du preview, lui, est **shallow au niveau de la
 * clé**. Injecter le fragment tel quel sous la vraie clé — le geste « naturel » — produit donc
 * un lien **valide, accepté par le schéma, sans erreur ni log**, et une démonstration qui montre
 * l'inverse du réglage : `{ features: { fiche: … } }` efface le partage, le téléchargement et la
 * comparaison ; `{ kpi_placement: { fiche: 'entete' } }` efface `kpi_placement.territoire`.
 *
 * Les trois premiers AC passeraient avec cette injection naïve. C'est AC4 qui la tue, et la
 * sonde de mutation (a) ci-dessous vérifie qu'il la tue vraiment.
 */
import { describe, it, expect } from 'vitest'
import {
  construireChargePreview,
  traduireCleLogique,
  TRADUCTION_CLE_LOGIQUE,
  CLES_LOGIQUES_API,
  LIBELLE_SECTION,
} from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'

const ORIGINE = 'https://demo.memoireduvivant.org'

/**
 * L'objet `features` COMPLET que l'écran `/admin/fonctionnalites?monde=especes` porte dans son
 * `useState` (`ficheFeatures`, initialisé à `{ ...DEFAULT_FEATURES, ...data.config.features }`).
 *
 * ⚠️ Il porte les trois champs REQUIS du schéma (`share`, `download`, `comparison`) — c'est ce
 * qui rend la fusion possible sans rien reconstituer, et c'est précisément ce que le fragment
 * posté ne porte pas.
 */
const FEATURES_ECRAN = {
  ...DEFAULT_ADMIN_CONFIG.features,
  share: true,
  download: true,
  comparison: true,
  fiche: { chart_info: false, chart_table: true },
}

/** Ce que l'écran `/admin/statistiques` porte dans `kpiPlacementPersiste` : LES DEUX surfaces. */
const KPI_ECRAN = { fiche: 'flux', territoire: 'entete' } as const

/**
 * Le point de capture, **RÉIMPLÉMENTÉ** : on traduit, puis on empile sur ce que l'accumulateur
 * porte déjà (`base`), comme `useAdminConfig.save` le fait via le troisième argument
 * d'`enregistrer`.
 *
 * ⛔ **Ce n'est PAS le câblage réel, et il ne faut pas lire ce fichier comme s'il l'était**
 * (revue adverse du 2026-09-12) : appliquer la faute naïve dans `useAdminConfig` —
 * `enregistrerDansCharge(traduction.cle, data)` — laissait ces 16 tests **entièrement verts**,
 * AC4 compris. Les AC de ce fichier prouvent la FONCTION PURE ; le câblage est prouvé, et
 * rougit, dans `src/hooks/__tests__/useAdminConfig.clesLogiques.bas10.test.tsx`.
 */
function capturer(
  accumulateur: Map<string, unknown>,
  cleLogique: string,
  fragment: unknown,
  complet: unknown
): Map<string, unknown> {
  const traduction = traduireCleLogique(cleLogique, fragment, complet)
  const suivant = new Map(accumulateur)
  if (!traduction) {
    suivant.set(cleLogique, fragment)
    return suivant
  }
  suivant.set(traduction.cle, traduction.fusionner(suivant.get(traduction.cle)))
  return suivant
}

describe('BAS-10 / AC1–AC3 — les trois réglages entrent dans la charge sous leur VRAIE clé', () => {
  it('AC1 · le panneau « À propos » voyage sous `features`, complet', async () => {
    const entrees = capturer(new Map(), 'features_especes', { show_apropos_especes: false }, FEATURES_ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual(['features'])
    expect(charge.retirees).toEqual([])
    const lu = parsePreviewParam(charge.param) as { features: Record<string, unknown> }
    expect(lu.features.show_apropos_especes).toBe(false)
  })

  it('AC2 · un toggle « Actions pages espèce » voyage sous `features`, avec sa surcharge `fiche.*`', async () => {
    const entrees = capturer(new Map(), 'features_fiche', { chart_info: false, chart_table: true }, FEATURES_ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual(['features'])
    const lu = parsePreviewParam(charge.param) as unknown as { features: { fiche: Record<string, unknown> } }
    expect(lu.features.fiche).toMatchObject({ chart_info: false, chart_table: true })
  })

  it('AC3 · la place du bandeau voyage sous `kpi_placement`, avec LES DEUX champs', async () => {
    const entrees = capturer(new Map(), 'kpi_placement_surface', { fiche: 'entete' }, KPI_ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual(['kpi_placement'])
    expect(parsePreviewParam(charge.param)).toEqual({
      kpi_placement: { fiche: 'entete', territoire: 'entete' },
    })
  })

  it('AC12 · aucune des trois n’apparaît plus dans les retraits « hors périmètre »', async () => {
    let entrees = new Map<string, unknown>()
    entrees = capturer(entrees, 'features_especes', { show_apropos_especes: false }, FEATURES_ECRAN)
    entrees = capturer(entrees, 'features_fiche', { chart_info: false }, FEATURES_ECRAN)
    entrees = capturer(entrees, 'kpi_placement_surface', { fiche: 'entete' }, KPI_ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retirees).toEqual([])
    for (const logique of CLES_LOGIQUES_API) {
      expect(charge.retenues).not.toContain(logique)
    }
  })
})

describe('BAS-10 / AC4 — ⛔ la fusion PRÉSERVE ce que le fragment ne porte pas', () => {
  it('`features_especes` ne touche ni `share`, ni `download`, ni `comparison`, ni `fiche`', () => {
    const entrees = capturer(new Map(), 'features_especes', { show_apropos_especes: false }, FEATURES_ECRAN)
    const features = entrees.get('features') as Record<string, unknown>

    expect(features.share).toBe(true)
    expect(features.download).toBe(true)
    expect(features.comparison).toBe(true)
    expect(features.fiche).toEqual({ chart_info: false, chart_table: true })
  })

  it('`features_fiche` préserve les surcharges `fiche.*` que l’écran n’a pas touchées — et les feuilles racine', () => {
    // ⛔ Le cas que D2 nomme : un spread naïf `{ ...complet, fiche: fragment }` serait juste
    // PAR ACCIDENT aujourd'hui (l'écran poste `ficheFeatures.fiche` en entier) et faux le jour
    // où le payload deviendra un delta. La fusion est donc PROFONDE, même quand elle paraît
    // redondante — et c'est ce cas-ci qui le prouve, en postant un delta.
    const complet = { ...FEATURES_ECRAN, fiche: { chart_info: false, chart_png_export: false } }
    const entrees = capturer(new Map(), 'features_fiche', { chart_table: true }, complet)
    const features = entrees.get('features') as Record<string, unknown>

    expect(features.fiche).toEqual({
      chart_info: false,
      chart_png_export: false, // ⛔ la surcharge que le delta ne portait pas
      chart_table: true,
    })
    expect(features.share).toBe(true)
    expect(features.download).toBe(true)
    expect(features.comparison).toBe(true)
  })

  it('`kpi_placement_surface` sur `fiche` laisse `territoire` INTACT', () => {
    const entrees = capturer(new Map(), 'kpi_placement_surface', { fiche: 'entete' }, KPI_ECRAN)
    expect(entrees.get('kpi_placement')).toEqual({ fiche: 'entete', territoire: 'entete' })
  })

  it.each([
    ['features_especes', { show_apropos_especes: false }, FEATURES_ECRAN, 'share'],
    ['features_fiche', { chart_table: true }, FEATURES_ECRAN, 'share'],
    ['kpi_placement_surface', { fiche: 'entete' }, KPI_ECRAN, 'territoire'],
  ])(
    '⚠️ %s — la fusion et l’injection NAÏVE divergent, et c’est la divergence qu’on mesure',
    (cleLogique, fragment, complet, champPerdu) => {
      // ⚠️ **Ce test remplace la « sonde de mutation (a) » d'origine, qui ne pouvait pas rougir**
      // (revue adverse du 2026-09-12) : elle construisait une `Map` à partir d'un littéral puis
      // vérifiait que ce littéral ne contenait pas les clés qu'on ne lui avait jamais données.
      // Aucune fonction de production n'était exercée ; `TRADUCTION_CLE_LOGIQUE` pouvait être
      // remplacée par l'injection naïve sans qu'elle bronche.
      //
      // ⛔ Ici on EXÉCUTE la traduction réelle et on la compare au geste fautif sur la même
      // entrée : le champ que le fragment ne porte pas survit d'un côté, disparaît de l'autre.
      // ⚠️ La sonde qui MORD sur le câblage vit dans `useAdminConfig.clesLogiques.bas10.test.tsx`
      // (bloc AC4) : ce fichier-ci passe par un helper local, donc il ne peut pas la porter.
      const traduite = traduireCleLogique(cleLogique, fragment, complet)!.fusionner(undefined) as Record<
        string,
        unknown
      >
      const injectionNaive = fragment as Record<string, unknown>

      expect(traduite[champPerdu]).toBeDefined()
      expect(injectionNaive[champPerdu]).toBeUndefined()
      expect(traduite).not.toEqual(injectionNaive)
    }
  )
})

describe('BAS-10 / AC6 — la valeur complète vient de l’ÉTAT DE L’ÉCRAN, jamais d’un résolveur', () => {
  it('⚠️ sonde de mutation (b) — une forme de résolveur ne peut PAS entrer dans la charge', async () => {
    // `resolveKpiPlacement(surface, stored)` rend une **chaîne** (`'flux'`), pas un objet : c'est
    // la faute que BAS-5 a payée, et elle est muette si la fusion normalise en silence.
    //
    // ⚠️ **Depuis le durcissement du 2026-09-12, elle est refusée un cran PLUS TÔT** : la garde de
    // forme de `traduireCleLogique` écarte tout `complet` non-objet, donc la clé n'est même pas
    // traduite et retombe sur le repli documenté — retirée « hors périmètre » sous son nom
    // logique. Auparavant la fusion produisait `{0:'f',1:'l',…}`, refusé par le `.strict()` :
    // même issue pour le visiteur (aucun lien faux, un retrait NOMMÉ), meilleure cause.
    const sortieDeResolveur = 'flux'
    expect(traduireCleLogique('kpi_placement_surface', { fiche: 'entete' }, sortieDeResolveur)).toBeNull()

    const entrees = capturer(new Map(), 'kpi_placement_surface', { fiche: 'entete' }, sortieDeResolveur)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual([])
    // ⛔ Ce qui compte et qui ne change pas : rien de faux n'entre, et le retrait est AVOUÉ.
    expect(charge.retirees.find((r) => r.cle === 'kpi_placement_surface')?.raison).toBe('hors-perimetre')
    expect(charge.retirees.find((r) => r.cle === 'kpi_placement')).toBeUndefined()
  })

  it.each([
    ['null', null],
    ['un tableau', []],
    ['un nombre', 0],
  ])(
    '⛔ %s ne traduit pas non plus — la garde est de FORME, jamais `=== undefined`',
    (_libelle, complet) => {
      // ⚠️ Le cas le plus coûteux est `kpi_placement` : les deux champs du schéma étant
      // `.optional()`, un fragment nu (`{ fiche: 'entete' }`) serait ACCEPTÉ, retenu, sans
      // retrait — et `territoire` aurait disparu du lien. Lien valide, démonstration fausse,
      // muette de bout en bout (mesuré en revue adverse le 2026-09-12).
      expect(traduireCleLogique('kpi_placement_surface', { fiche: 'entete' }, complet)).toBeNull()
      expect(traduireCleLogique('features_especes', { show_apropos_especes: false }, complet)).toBeNull()
    }
  )

  it('⛔ `fusionner` ne voit PAS une mutation postérieure de l’état de l’écran', () => {
    // ⚠️ **La fenêtre que la copie du provider ne couvre pas** (revue adverse du 2026-09-12).
    // Celle-ci s'exécute dans le setter fonctionnel de React, donc au rendu SUIVANT ; la copie
    // d'origine (BAS-4) était synchrone. Entre le `await save(...)` et ce rendu, la continuation
    // de l'écran tourne : un écran qui mute son objet de state en place y ferait entrer sa
    // mutation dans le lien, et le bandeau annoncerait un réglage pour un autre.
    // ⛔ C'est ici que ça se teste, et non à travers le hook : `act()` draine les microtasks et
    // referme la fenêtre avant qu'un test de rendu ne puisse l'observer — un tel test resterait
    // vert sans le figeage, donc ne prouverait rien.
    const etatEcran = { share: true, download: true, comparison: true, fiche: { chart_info: false } }
    const fragment = { chart_table: true }
    const traduction = traduireCleLogique('features_fiche', fragment, etatEcran)!

    etatEcran.share = false
    etatEcran.fiche.chart_info = true
    fragment.chart_table = false

    const fusionnee = traduction.fusionner(undefined) as {
      share: boolean
      fiche: { chart_info: boolean; chart_table: boolean }
    }
    expect(fusionnee.share).toBe(true)
    expect(fusionnee.fiche.chart_info).toBe(false)
    expect(fusionnee.fiche.chart_table).toBe(true)
  })

  it('une forme de résolveur `features` amputée est refusée, elle aussi — jamais « réparée »', async () => {
    // `resolveLayersConfig` / `getRepresentationsConfig` produisent des formes ACCEPTÉES mais
    // AMPUTÉES : lien valide, démonstration fausse. Ici la forme amputée perd les champs requis
    // et le schéma la refuse — on ne substitue AUCUN défaut (doctrine D1 de BAS-4).
    const amputee = { quick_copy: true }
    const entrees = capturer(new Map(), 'features_especes', { show_apropos_especes: false }, amputee)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual([])
    expect(charge.retirees.find((r) => r.cle === 'features')?.raison).toBe('refusee-par-le-schema')
  })
})

describe('BAS-10 / AC7 — une section fusionnée refusée est RETIRÉE et NOMMÉE', () => {
  it('elle est nommée en langage produit, et le reste du lien survit', async () => {
    let entrees = new Map<string, unknown>([['theme', DEFAULT_ADMIN_CONFIG.theme]])
    entrees = capturer(entrees, 'kpi_placement_surface', { fiche: 'zzz' }, KPI_ECRAN)
    const charge = await construireChargePreview(entrees, ORIGINE)

    expect(charge.retenues).toEqual(['theme'])
    const retiree = charge.retirees.find((r) => r.cle === 'kpi_placement')
    expect(retiree?.raison).toBe('refusee-par-le-schema')
    expect(retiree?.libelle).toBe(LIBELLE_SECTION.kpi_placement)
    expect(retiree?.libelle).not.toContain('_')
    // Le lien survit : c'est tout l'intérêt de la validation section par section.
    expect(parsePreviewParam(charge.param)).toEqual({ theme: DEFAULT_ADMIN_CONFIG.theme })
  })
})

describe('BAS-10 / AC11 — deux écritures de `features` dans la même session', () => {
  it('les deux clés logiques du MÊME clic (`features_fiche` puis `features_especes`) s’empilent', () => {
    // ⚠️ C'est le cas RÉEL et le plus fréquent : `handleSaveEspeces` poste les deux, à la suite,
    // dans le même geste. Sans empilement il serait juste par accident (les deux partent du même
    // `ficheFeatures`) ; avec, il est juste par construction.
    let entrees = new Map<string, unknown>()
    entrees = capturer(entrees, 'features_fiche', { chart_info: false }, FEATURES_ECRAN)
    entrees = capturer(entrees, 'features_especes', { show_apropos_especes: false }, FEATURES_ECRAN)

    const features = entrees.get('features') as Record<string, unknown>
    expect(features.show_apropos_especes).toBe(false)
    expect(features.fiche).toMatchObject({ chart_info: false })
    expect(entrees.size).toBe(1) // une seule entrée `features`, pas deux
  })

  it('l’onglet Territoires puis l’onglet Espèces : la charge porte les DEUX réglages', () => {
    // L'onglet Territoires poste la clé RÉELLE `features`, complète (`save('features', features)`).
    const entrees = new Map<string, unknown>([
      ['features', { ...FEATURES_ECRAN, share: false }],
    ])
    const apres = capturer(entrees, 'features_especes', { show_apropos_especes: false }, FEATURES_ECRAN)

    const features = apres.get('features') as Record<string, unknown>
    expect(features.share).toBe(false) // ⛔ le réglage de l'onglet Territoires SURVIT
    expect(features.show_apropos_especes).toBe(false)
  })
})

describe('BAS-10 / repli — une clé logique SANS valeur complète garde le comportement d’avant', () => {
  it('elle n’est pas traduite, donc retirée et nommée comme hors périmètre (BAS-4 / AC5)', async () => {
    const traduction = traduireCleLogique('features_especes', { show_apropos_especes: false }, undefined)
    expect(traduction).toBeNull()

    const charge = await construireChargePreview(
      new Map<string, unknown>([
        ['theme', DEFAULT_ADMIN_CONFIG.theme],
        ['features_especes', { show_apropos_especes: false }],
      ]),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.find((r) => r.cle === 'features_especes')?.raison).toBe('hors-perimetre')
  })

  it('une clé qui n’est pas logique n’est jamais traduite', () => {
    expect(traduireCleLogique('theme', {}, DEFAULT_ADMIN_CONFIG.theme)).toBeNull()
    expect(traduireCleLogique('features', {}, FEATURES_ECRAN)).toBeNull()
  })

  it('les trois clés logiques du dépôt sont traduites (aucune n’est laissée à la valve)', () => {
    for (const logique of CLES_LOGIQUES_API) {
      expect(TRADUCTION_CLE_LOGIQUE[logique]).not.toBeNull()
    }
  })
})
