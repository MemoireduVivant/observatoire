// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1/AC7 (story analytics-3) — grammaire partagée de `target`/`meta`.
 *
 * Ce module est la SOURCE UNIQUE de la grammaire : il est consommé par l'émetteur client
 * (`AnalyticsPageView`, qui le ré-exporte) ET par l'ingestion (`POST /api/track`). Les cas
 * ci-dessous sont donc à la fois le contrat du client et celui du serveur.
 *
 * ⚠️ Ce fichier et `noPiiInTrackPayload.test.ts` (ancre INV-006) bougent ENSEMBLE : la
 * garde statique décrit ce que le CODE a le droit d'émettre, ce module ce que le SERVEUR a
 * le droit d'accepter. Les laisser diverger, c'est laisser entrer par `curl` ce que le
 * dépôt n'a pas le droit d'écrire.
 */
import { describe, it, expect } from 'vitest'
import {
  MAX_TARGET_LENGTH,
  MAX_META_VALUE_LENGTH,
  META_KEY_ALLOWED,
  isTrackablePath,
  normalizeTrackedPath,
  isAcceptableTarget,
  sanitizeMeta,
} from '../targetGrammar'

describe('normalizeTrackedPath — parité stricte avec le comportement livré en analytics-2', () => {
  it('accepte une route réelle et coupe le slash final (trailingSlash: true)', () => {
    expect(normalizeTrackedPath('/especes')).toBe('/especes')
    expect(normalizeTrackedPath('/especes/')).toBe('/especes')
    expect(normalizeTrackedPath('/territoire/com/80001')).toBe('/territoire/com/80001')
  })

  it('conserve la racine telle quelle', () => {
    expect(normalizeTrackedPath('/')).toBe('/')
  })

  it('refuse les préfixes exclus (véracité de la vitrine)', () => {
    expect(normalizeTrackedPath('/admin')).toBeNull()
    expect(normalizeTrackedPath('/admin/analytics')).toBeNull()
    expect(normalizeTrackedPath('/acces')).toBeNull()
    expect(normalizeTrackedPath('/api/track')).toBeNull()
  })

  it("n'exclut PAS un chemin qui commence par les mêmes lettres", () => {
    expect(isTrackablePath('/administration')).toBe(true)
    expect(normalizeTrackedPath('/administration')).toBe('/administration')
  })

  it('refuse le junk de bot (HTML, espace, query) et les pavés', () => {
    expect(normalizeTrackedPath('/"><img src=x>')).toBeNull()
    expect(normalizeTrackedPath('/foo bar')).toBeNull()
    expect(normalizeTrackedPath('/especes?q=jean.dupont@x.fr')).toBeNull()
    expect(normalizeTrackedPath('/' + 'a'.repeat(MAX_TARGET_LENGTH))).toBeNull()
  })

  it('refuse null / undefined / chaîne vide', () => {
    expect(normalizeTrackedPath(null)).toBeNull()
    expect(normalizeTrackedPath(undefined)).toBeNull()
    expect(normalizeTrackedPath('')).toBeNull()
  })
})

describe('isAcceptableTarget — validation d’INGESTION, par type d’event', () => {
  it('page_view : un chemin normalisable est accepté', () => {
    expect(isAcceptableTarget('page_view', '/especes')).toBe(true)
    expect(isAcceptableTarget('page_view', '/territoire/com/80001')).toBe(true)
  })

  it('page_view : un chemin exclu ou hors grammaire est REFUSÉ', () => {
    expect(isAcceptableTarget('page_view', '/admin/analytics')).toBe(false)
    expect(isAcceptableTarget('page_view', '/wp-login.php?a=<script>')).toBe(false)
    expect(isAcceptableTarget('page_view', 'jean.dupont@example.fr')).toBe(false)
  })

  it('fiche_view / share_click / filter_apply / stat_toggle : un token accepté, JAMAIS un chemin', () => {
    expect(isAcceptableTarget('fiche_view', '60585')).toBe(true)
    expect(isAcceptableTarget('share_click', 'qrcode')).toBe(true)
    expect(isAcceptableTarget('filter_apply', 'redlist:VU')).toBe(true)
    expect(isAcceptableTarget('stat_toggle', 'pheno_mois')).toBe(true)
    // Un chemin n'est pas un token : `/` est hors de la grammaire des 4 autres types.
    expect(isAcceptableTarget('fiche_view', '/especes/60585')).toBe(false)
  })

  it('refuse tout ce qui porte un espace, du HTML ou une adresse (PII par curl)', () => {
    expect(isAcceptableTarget('share_click', 'jean dupont')).toBe(false)
    expect(isAcceptableTarget('share_click', '<img src=x>')).toBe(false)
    expect(isAcceptableTarget('share_click', 'jean.dupont@x.fr')).toBe(false)
    expect(isAcceptableTarget('share_click', 'https://exemple.fr/a?meta=coucou')).toBe(false)
  })

  it(`refuse au-delà de ${MAX_TARGET_LENGTH} caractères, pour TOUS les types`, () => {
    const pave = 'a'.repeat(MAX_TARGET_LENGTH + 1)
    expect(isAcceptableTarget('share_click', pave)).toBe(false)
    expect(isAcceptableTarget('page_view', '/' + pave)).toBe(false)
  })

  it('refuse la chaîne vide (un target présent mais vide n’est pas un vocabulaire)', () => {
    expect(isAcceptableTarget('share_click', '')).toBe(false)
    expect(isAcceptableTarget('page_view', '')).toBe(false)
  })

  it('ABSENCE de target ⇒ accepté : il n’y a rien à valider, l’event reste légitime', () => {
    // `page_view` sans target existe depuis analytics-1 (test (b ter) de track.route.test.ts).
    // Une grammaire qui refuserait l'absence transformerait une garde en perte de données.
    expect(isAcceptableTarget('page_view', null)).toBe(true)
    expect(isAcceptableTarget('share_click', null)).toBe(true)
  })
})

describe('sanitizeMeta — whitelist de CLÉS, valeurs scalaires bornées', () => {
  it('conserve les clés whitelistées', () => {
    expect(META_KEY_ALLOWED).toContain('rang')
    expect(sanitizeMeta({ rang: 'classe' })).toEqual({ rang: 'classe' })
  })

  it('RETIRE les clés inconnues sans rejeter l’event (event amputé > event perdu)', () => {
    expect(sanitizeMeta({ rang: 'classe', apercu: 'texte rédigé par un utilisateur' })).toEqual({
      rang: 'classe',
    })
  })

  it('rend null quand il ne reste rien après nettoyage', () => {
    expect(sanitizeMeta({ url: 'https://exemple.fr/?meta=coucou' })).toBeNull()
    expect(sanitizeMeta({})).toBeNull()
  })

  it('rend null sur un meta absent, non-objet ou tableau', () => {
    expect(sanitizeMeta(null)).toBeNull()
    expect(sanitizeMeta(undefined)).toBeNull()
    expect(sanitizeMeta('rang=classe')).toBeNull()
    expect(sanitizeMeta(['rang'])).toBeNull()
  })

  it(`tronque une valeur de plus de ${MAX_META_VALUE_LENGTH} caractères`, () => {
    const long = 'x'.repeat(MAX_META_VALUE_LENGTH + 40)
    const out = sanitizeMeta({ rang: long })
    expect(out).not.toBeNull()
    expect((out as Record<string, unknown>).rang).toHaveLength(MAX_META_VALUE_LENGTH)
  })

  it('retire une valeur non scalaire même sous une clé whitelistée (objet/tableau imbriqué)', () => {
    expect(sanitizeMeta({ rang: { nested: 'objet' } })).toBeNull()
    expect(sanitizeMeta({ rang: ['classe'] })).toBeNull()
  })

  it('conserve les scalaires non-string tels quels', () => {
    expect(sanitizeMeta({ rang: 42 })).toEqual({ rang: 42 })
    expect(sanitizeMeta({ rang: false })).toEqual({ rang: false })
  })
})

// ─── Story analytics-4 — les clés RÉELLES des 4 vocabulaires passent l'ingestion ──────────

/**
 * ⚠️ **La faute la plus silencieuse de la story analytics-4.** Une clé de filtre ou de visu
 * refusée par `isAcceptableTarget` est jetée à l'ingestion en **204 silencieux** : la visu
 * paraît « jamais ouverte » alors qu'elle l'est, et le pilotage produit décide de la retirer.
 * Rien ne casse, rien ne log, aucun test comportemental ne rougit.
 *
 * Ces tests ne SUPPOSENT donc pas que `SAFE_TOKEN` accepte les clés : ils le **prouvent sur
 * les registres importés**, jamais sur une liste recopiée (elle dériverait au premier ajout
 * de visu, et son échec serait précisément muet).
 */
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY } from '@/lib/fiches/registry'
import { useAppStore } from '@/store/useAppStore'
import type { FilterState } from '@/types'
import type { FicheFilterEvent } from '@/types/fiche'

/**
 * Clés d'axe du store TERRITOIRE. Pas de liste runtime dans le dépôt ⇒ l'exhaustivité est
 * tenue par le TYPE (`Record<keyof FilterState, true>`) : ajouter une clé à `FilterState`
 * sans l'ajouter ici est une **erreur de compilation**, pas une dérive muette.
 */
const CLES_FILTRE_TERRITOIRE: Record<keyof FilterState, true> = {
  selectedGroupe: true,
  selectedGroup2: true,
  selectedMois: true,
  selectedRegne: true,
  selectedPhylum: true,
  selectedClasse: true,
  selectedOrdre: true,
  selectedFamille: true,
  selectedAnnee: true,
  selectedRedListCategory: true,
  selectedStatutReglementaire: true,
  selectedLrPortee: true,
  selectedLrRegion: true,
  selectedTriEspeces: true,
  selectedObservationEspeces: true,
  selectedRaccourcisEspeces: true,
  selectedEspece: true,
  selectedDate: true,
  // Story backlog-sensibilite-7 : « Afficher : observées ici seulement ».
  selectedDiffusion: true,
  anneeDebut: true,
  anneeFin: true,
  excludeIncompleteYear: true,
  activeFilters: true,
}

/** Axes de `FicheFilterEvent` — même discipline : exhaustivité garantie par le type. */
const AXES_FICHE: Record<FicheFilterEvent['axis'], true> = {
  temporal: true,
  geographic: true,
  annee: true,
  anneeSelect: true,
  taxo: true,
  listeRouge: true,
  statutReglementaire: true,
  groupe: true,
  perimetreEspece: true,
}

const CLES_STATS_TERRITOIRE = STATS_REGISTRY.map((s) => s.key)
const CLES_VISU_FICHE = FICHE_VISU_REGISTRY.map((v) => v.key)

describe('isAcceptableTarget — les clés réelles des 4 vocabulaires d’analytics-4', () => {
  it('la preuve ne passe pas à vide (les registres sont bien chargés)', () => {
    // Sans ce contrôle, un registre importé vide (refactor de module, export renommé) rendrait
    // les `it.each` ci-dessous verts en ne testant plus RIEN.
    expect(CLES_STATS_TERRITOIRE.length).toBeGreaterThanOrEqual(30)
    expect(CLES_VISU_FICHE.length).toBeGreaterThanOrEqual(5)
    expect(Object.keys(CLES_FILTRE_TERRITOIRE).length).toBeGreaterThanOrEqual(15)
    expect(Object.keys(AXES_FICHE).length).toBeGreaterThanOrEqual(8)
  })

  it('la liste des clés de filtre territoire est CROISÉE avec l’état réel du store', () => {
    // ⚠️ Trouvé en revue. Les deux registres de visus sont IMPORTÉS (aucune dérive possible),
    // mais `CLES_FILTRE_TERRITOIRE` est un littéral tenu à la main : sa seule garantie
    // d'exhaustivité était le type `Record<keyof FilterState, true>`, donc une erreur `tsc`
    // dans un fichier `__tests__/` — la classe d'erreur que la porte CI exclut explicitement
    // (« sans nouvelle erreur hors `__tests__/` », 380 préexistantes tolérées) et que `vitest`
    // ne voit jamais. La dérive serait donc MUETTE, dans le test même dont le rôle est
    // d'empêcher un événement jeté en 204 silencieux. Ce croisement RUNTIME avec l'état
    // initial du store la rend BRUYANTE : ajouter une clé à `FilterState` fait rougir ici.
    const clesReelles = Object.keys(useAppStore.getState().filters).sort()
    expect(Object.keys(CLES_FILTRE_TERRITOIRE).sort()).toEqual(clesReelles)
  })

  it.each(Object.keys(CLES_FILTRE_TERRITOIRE))(
    'filter_apply accepte la clé de filtre territoire %s',
    (cle) => {
      expect(isAcceptableTarget('filter_apply', cle)).toBe(true)
    },
  )

  it.each(Object.keys(AXES_FICHE))('filter_apply accepte l’axe fiche %s', (axe) => {
    expect(isAcceptableTarget('filter_apply', axe)).toBe(true)
  })

  it.each(CLES_STATS_TERRITOIRE)('stat_toggle accepte la clé de visu territoire %s', (cle) => {
    expect(isAcceptableTarget('stat_toggle', cle)).toBe(true)
  })

  it.each(CLES_VISU_FICHE)('stat_toggle accepte la clé de visu fiche %s', (cle) => {
    // Les clés fiche portent un POINT (`fiche.kpi`) : `SAFE_TOKEN` l'admet, mais rien ne
    // l'imposait — d'où le test.
    expect(isAcceptableTarget('stat_toggle', cle)).toBe(true)
  })

  it('refuse toujours ce qui n’est pas une clé (valeur de filtre à espaces, HTML, adresse)', () => {
    // Symétrie indispensable : une garde qui accepte TOUT accepterait aussi les clés.
    expect(isAcceptableTarget('filter_apply', 'Vulpes vulpes')).toBe(false)
    expect(isAcceptableTarget('filter_apply', '<img src=x>')).toBe(false)
    expect(isAcceptableTarget('stat_toggle', 'a@b.fr')).toBe(false)
    expect(isAcceptableTarget('stat_toggle', 'x'.repeat(MAX_TARGET_LENGTH + 1))).toBe(false)
  })
})

describe('analytics-4 — les vocabulaires sont DISJOINTS (justification du zéro préfixe)', () => {
  /**
   * `target` est la clé BRUTE, sans préfixe de surface (§Décision 3 de la story) : un
   * `meta: { surface }` serait vert en statique et **amputé** par `META_KEY_ALLOWED` côté
   * serveur. Ce choix ne tient QUE parce que les vocabulaires ne se recouvrent pas. Le jour
   * où une clé apparaît des deux côtés, deux surfaces distinctes fusionneraient en silence
   * dans le même compteur du `<details>` — et c'est ce test qui rougit AVANT.
   */
  it('aucune clé de filtre territoire n’est aussi un axe fiche', () => {
    const axes = new Set(Object.keys(AXES_FICHE))
    const collisions = Object.keys(CLES_FILTRE_TERRITOIRE).filter((k) => axes.has(k))
    expect(collisions).toEqual([])
  })

  it('aucune clé de STATS_REGISTRY n’est aussi une clé de FICHE_VISU_REGISTRY', () => {
    const fiche = new Set(CLES_VISU_FICHE)
    const collisions = CLES_STATS_TERRITOIRE.filter((k) => fiche.has(k))
    expect(collisions).toEqual([])
  })

  it('aucune clé de filtre n’est aussi une clé de visu (les deux event_type ne se mélangent pas)', () => {
    // `parFiltre` et `parStat` sont deux listes séparées du bloc technique, discriminées par
    // `event_type` : une clé commune rendrait la lecture ambiguë même en restant correcte.
    const visus = new Set([...CLES_STATS_TERRITOIRE, ...CLES_VISU_FICHE])
    const filtres = [...Object.keys(CLES_FILTRE_TERRITOIRE), ...Object.keys(AXES_FICHE)]
    expect(filtres.filter((k) => visus.has(k))).toEqual([])
  })
})
