// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story A3 (AC11) — garde STATIQUE du câblage de l'attribution géographique.
 *
 * ## Pourquoi une garde statique, et pas un test de rendu
 *
 * La chaîne va de la base au panneau « i » de la carte :
 *
 *   admin_config['seo'].geo_attribution
 *     → Server Component de page (`attributionGeo(adminConfig.seo)`, valeur RÉSOLUE)
 *     → prop → `setAttributionGeo` → store
 *     → `adminAttributionGeo` lu par la carte
 *     → `customAttribution` de `maplibregl.AttributionControl`
 *
 * Couper n'importe lequel de ces maillons ne casse RIEN DE VISIBLE : la carte s'affiche,
 * les contours sont là, et seule la mention de source disparaît. Aucun test de rendu ne
 * rougit, aucun type ne proteste — et l'obligation d'attribution de l'ODbL n'est plus
 * tenue, sur une instance dont les contours viennent d'OpenStreetMap. C'est le patron
 * exact des gardes de câblage de ce dépôt (`statutsPreferenceCablage`,
 * `sommaireActifCablage`, ex-`sectionsConfigCablage`, `carteTerritoireCablage`) : elles mordent sur un call-site
 * NEUF, là où un test de comportement est aveugle.
 *
 * ## Ce qu'elle NE prouve pas
 *
 * Qu'une carte donnée affiche effectivement la mention à l'écran. Elle prouve que le
 * canal est branché et qu'aucune carte n'a été ajoutée sans se prononcer.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

/**
 * Les fichiers qui montent une carte MapLibre. ⚠️ Liste AUTO-DÉCOUVERTE par le rideau R1
 * ci-dessous, jamais recopiée : une liste surveillée est aveugle au fichier neuf, et
 * c'est précisément le fichier neuf qui oublie le câblage.
 */
const VALVE = /attribution-geo-exempt\s*:\s*\S+/

function fichiersTs(racine: string): string[] {
  const { readdirSync, statSync } = require('fs') as typeof import('fs')
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__' || nom === 'node_modules') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTs(chemin))
    else if (/\.tsx?$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

describe('A3 / AC11 — la mention de source géographique est BRANCHÉE', () => {
  /**
   * R1 — tout montage d'`AttributionControl` se prononce.
   *
   * ⛔ Une carte neuve qui monte le contrôle sans `customAttribution` n'affiche pas la
   * mention du tenant, et rien ne le dit. La valve existe pour les cartes qui ne
   * dessinent AUCUN contour de territoire — elle exige une raison, parce qu'une valve
   * sans motif est un oubli avec une étiquette rassurante.
   */
  it('R1 — chaque `new maplibregl.AttributionControl(` porte `customAttribution` ou une valve nommée', () => {
    const coupables: string[] = []
    for (const fichier of fichiersTs(SRC)) {
      const contenu = readFileSync(fichier, 'utf8')
      const lignes = contenu.split('\n')
      lignes.forEach((ligne, i) => {
        if (!/new\s+maplibregl\.AttributionControl\s*\(/.test(ligne)) return
        // ⚠️ DEUX fenêtres, et pas une seule, parce que les deux choses ne vivent pas au
        // même endroit : l'option est DANS le montage (qui s'étale sur plusieurs lignes,
        // style Prettier majoritaire ici), la valve est un COMMENTAIRE au-dessus, et sa
        // raison est obligatoire — donc longue. ⚠️ Ne lire qu'une ligne, ou compter les
        // virgules, est l'erreur qui a rendu muette la garde de `statutsPreferenceCablage`
        // (relevé en revue adverse le 2026-08-05).
        const montage = lignes.slice(i, i + 8).join('\n')
        if (/customAttribution/.test(montage)) return
        // ⛔ La valve est cherchée AU-DESSUS seulement : une valve posée après un montage
        // blanchirait le montage SUIVANT, c'est-à-dire un site qu'elle n'a jamais visé.
        const avant = lignes.slice(Math.max(0, i - 10), i).join('\n')
        if (VALVE.test(avant)) return
        coupables.push(`${path.relative(SRC, fichier)}:${i + 1}`)
      })
    }
    expect(
      coupables,
      'Une carte monte AttributionControl sans `customAttribution` : la mention de source ' +
        'du tenant (ODbL sur l\'instance PNR) ne s\'affichera pas, et rien ne le dira. ' +
        'Poser `customAttribution`, ou une valve `attribution-geo-exempt: <raison>` si cette ' +
        `carte ne dessine aucun contour de territoire.\n${coupables.join('\n')}`,
    ).toEqual([])
  })

  /** R2 — les deux cartes qui dessinent des contours LISENT la valeur du store. */
  it('R2 — `Map.tsx` et `ObsMap.tsx` lisent `adminAttributionGeo`', () => {
    for (const fichier of ['components/Map.tsx', 'components/ObsMap.tsx']) {
      expect(lire(fichier), `${fichier} ne lit pas adminAttributionGeo`).toMatch(
        /adminAttributionGeo/,
      )
    }
  })

  /**
   * R3 — la valeur ENTRE dans le store, depuis les deux surfaces publiques.
   *
   * ⚠️ C'est le maillon le plus silencieux : sans lui, `adminAttributionGeo` reste `null`
   * pour toujours, les deux cartes lisent `undefined`, et les rideaux R1 et R2 restent
   * VERTS. Une chaîne branchée aux deux bouts et vide au milieu.
   */
  it('R3 — les deux surfaces publiques appellent `setAttributionGeo`', () => {
    for (const fichier of ['app/HomePageClient.tsx', 'app/territoire/[type]/[code]/TerritoirePageClient.tsx']) {
      expect(lire(fichier), `${fichier} n'alimente pas le store`).toMatch(/setAttributionGeo\s*\(/)
    }
  })

  /**
   * R4 — la valeur est RÉSOLUE côté serveur, par le résolveur, jamais lue à cru.
   *
   * ⛔ `adminConfig.seo.geo_attribution` passé tel quel ferait entrer une chaîne vide ou
   * blanche dans le store : MapLibre afficherait alors une puce de séparation suivie de
   * rien, et le tenant croirait avoir posé sa mention. Le patron est celui de
   * `kpiEpingle` — un PRÉDICAT résolu par le Server Component, pas une valeur brute.
   */
  it('R4 — les pages passent `attributionGeo(...)`, pas la valeur brute', () => {
    for (const fichier of ['app/territoires/page.tsx', 'app/territoire/[type]/[code]/page.tsx']) {
      const contenu = lire(fichier)
      expect(contenu, `${fichier} doit résoudre via attributionGeo()`).toMatch(
        /attributionGeo\s*\(/,
      )
      expect(
        contenu.includes('seo.geo_attribution'),
        `${fichier} lit la valeur BRUTE au lieu du résolveur`,
      ).toBe(false)
    }
  })

  /** R5 — contrôle ANTI-TAUTOLOGIE : le rideau R1 mord sur un montage fabriqué. */
  it('R5 — R1 détecte un montage sans `customAttribution`', () => {
    const fautif = [
      'const c = new maplibregl.AttributionControl({',
      '  compact: true,',
      '})',
    ].join('\n')
    const lignes = fautif.split('\n')
    const detecte = lignes.some((ligne, i) => {
      if (!/new\s+maplibregl\.AttributionControl\s*\(/.test(ligne)) return false
      const montage = lignes.slice(i, i + 8).join('\n')
      const avant = lignes.slice(Math.max(0, i - 10), i).join('\n')
      return !/customAttribution/.test(montage) && !VALVE.test(avant)
    })
    expect(detecte, 'le motif de R1 ne mord pas — il serait muet').toBe(true)
  })
})

/**
 * Story backlog-mobile-8 (D2, D3) : tout montage d'`AttributionControl` arme le repli.
 *
 * ⛔ En mode compact, MapLibre monte l'attribution DÉPLIÉE et ne la replie qu'au premier
 * glisser : une carte neuve qui oublie l'appel garde la mention étalée sur toute la largeur
 * du bas de carte, sous ou sur ses légendes, et rien ne le dit. Le montage reste au site
 * d'appel (c'est là que R1 lit `customAttribution`) : la garde exige donc l'appel DANS LE
 * MÊME FICHIER, découvert comme R1, jamais par une liste recopiée.
 */
const MONTAGE = /new\s+maplibregl\.AttributionControl\s*\(/
const oublieLeRepli = (contenu: string) =>
  MONTAGE.test(contenu) && !/replierAttribution\s*\(/.test(contenu)

describe('backlog-mobile-8 : l’attribution naît repliée (backlog-smartphone-1)', () => {
  it('R6 : chaque fichier qui monte `AttributionControl` appelle `replierAttribution`', () => {
    const montages = fichiersTs(SRC).filter((f) => MONTAGE.test(readFileSync(f, 'utf8')))
    // Témoin de comptage : sans montage découvert, R6 serait verte sur un dépôt vide.
    expect(montages.length, 'aucun montage d’AttributionControl découvert : R6 ne mesure rien').toBeGreaterThan(0)
    const coupables = montages
      .filter((f) => oublieLeRepli(readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f))
    expect(
      coupables,
      'Une carte monte AttributionControl sans armer le repli : la mention resterait dépliée ' +
        'jusqu’au premier glisser. Appeler `replierAttribution(map, { cadre })` juste après ' +
        `\`addControl\`, et appeler son nettoyage au démontage.\n${coupables.join('\n')}`,
    ).toEqual([])
  })

  it('R7 : contrôle ANTI-TAUTOLOGIE : R6 mord sur un montage sans appel, et se tait avec', () => {
    const fautif = [
      'const ctrl = new maplibregl.AttributionControl({ compact: true })',
      "m.addControl(ctrl, 'bottom-right')",
    ].join('\n')
    expect(oublieLeRepli(fautif), 'le motif de R6 ne mord pas, il serait muet').toBe(true)
    expect(oublieLeRepli(`${fautif}\nreturn replierAttribution(m, { cadre })`)).toBe(false)
  })
})

/**
 * Story backlog-smartphone-1 (D1, D8) : le repli ne se décide plus par fond, il vaut partout.
 *
 * ⛔ Amende D-M2 (2026-10-05) par P1-a et P1-b (2026-10-07). Seul l'aperçu de
 * l'écran admin Cartes tient la mention ouverte, pour montrer à l'admin ce qu'il saisit.
 */
const tientOuverte = (contenu: string) => /replierAttribution\s*\([^)]*tenirOuverte\s*:\s*true/.test(contenu)
const APERCU_ADMIN = 'components/admin/ApercuFondCarte.tsx'

describe('backlog-smartphone-1 : seul l’aperçu admin tient la mention ouverte (D8)', () => {
  it('R8 : aucune carte visiteur ne passe `tenirOuverte: true`', () => {
    const coupables = fichiersTs(SRC)
      .filter((f) => tientOuverte(readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f))
      .filter((f) => f !== APERCU_ADMIN)
    expect(
      coupables,
      'Une carte visiteur tient les crédits ouverts : la décision P1 du 2026-10-07 les replie ' +
        `partout. Seul ${APERCU_ADMIN} a le droit de les tenir.\n${coupables.join('\n')}`,
    ).toEqual([])
  })

  it('R9 : contrôle ANTI-TAUTOLOGIE : R8 mord sur `tenirOuverte: true`, et se tait sans', () => {
    expect(tientOuverte('return replierAttribution(m, { tenirOuverte: true })')).toBe(true)
    expect(tientOuverte('return replierAttribution(m, { cadre })')).toBe(false)
  })
})

/**
 * Story backlog-carte-credits-2 (AC5) : aucune attribution n'est construite hors du formateur.
 *
 * ⛔ MapLibre n'assainit l'attribution qu'à moitié : un lien tiers, une image distante ou une
 * feuille `<style>` saisis par l'admin passent au panneau « i » de chaque visiteur. Une
 * `attribution:` ou un `customAttribution:` posé avec une chaîne brute ne casse rien de visible :
 * la carte s'affiche, la mention aussi, et le texte n'est plus échappé.
 *
 * Périmètre : les fichiers qui parlent de MapLibre (les photos d'espèces ont aussi une
 * `attribution`, sans rapport). Un commentaire n'est pas une construction.
 */
const CONSTRUCTION = /\b(customAttribution|attribution)\s*:\s*(.+)$/
const FORMATEUR = /\b(formaterCreditsHtml|formaterAttributionGeoHtml)\s*\(/

const constructionsHorsFormateur = (contenu: string) =>
  contenu.split('\n').flatMap((ligne, i) => {
    const code = ligne.trim()
    if (code.startsWith('*') || code.startsWith('//') || code.startsWith('/*')) return []
    const m = CONSTRUCTION.exec(code)
    if (!m) return []
    // Une annotation de type (`attribution: string`) ne construit rien.
    if (/^(string|undefined|null)\b/.test(m[2])) return []
    return FORMATEUR.test(m[2]) ? [] : [i + 1]
  })

describe('backlog-carte-credits-2 : toute attribution passe par le formateur', () => {
  it('R10 : chaque `attribution:` ou `customAttribution:` des fichiers MapLibre appelle le formateur', () => {
    const fichiers = fichiersTs(SRC).filter((f) => /maplibre/i.test(readFileSync(f, 'utf8')))
    expect(fichiers.length, 'aucun fichier MapLibre découvert : R10 ne mesure rien').toBeGreaterThan(0)
    const coupables = fichiers.flatMap((f) =>
      constructionsHorsFormateur(readFileSync(f, 'utf8')).map((l) => `${path.relative(SRC, f)}:${l}`),
    )
    expect(
      coupables,
      'Une attribution est construite sans le formateur : le texte saisi n’est plus échappé. Passer par ' +
        `\`formaterCreditsHtml\` ou \`formaterAttributionGeoHtml\` (\`lib/carte/creditsCarte.ts\`).\n${coupables.join('\n')}`,
    ).toEqual([])
  })

  it('R11 : contrôle ANTI-TAUTOLOGIE : R10 mord sur une chaîne brute, et se tait avec le formateur', () => {
    expect(constructionsHorsFormateur("  customAttribution: adminAttributionGeo ?? undefined,")).toEqual([1])
    expect(constructionsHorsFormateur("      'raster-tiles': { type: 'raster', attribution: custom.name },")).toEqual([1])
    expect(constructionsHorsFormateur('  customAttribution: formaterAttributionGeoHtml(adminAttributionGeo),')).toEqual([])
    expect(constructionsHorsFormateur("  sources: { s: { attribution: formaterCreditsHtml(credits) } },")).toEqual([])
    expect(constructionsHorsFormateur(' * l’`attribution:` de la source')).toEqual([])
  })
})
