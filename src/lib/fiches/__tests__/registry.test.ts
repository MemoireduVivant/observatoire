// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  EDITORIAL_ORDER,
  FICHE_VISU_REGISTRY,
  FICHE_DEFAULT_VISIBLE,
  FICHE_PLACEMENT,
  FICHE_PROMOTED_KEYS,
  FICHE_WIDTH_OVERRIDE,
  TERRITOIRE_VISU_REGISTRY,
  VISU_REGISTRY,
  ficheAnalyticalEntries,
  ficheStatWidth,
  ficheVisuLabel,
  ficheVisuIconMeta,
  ficheVisuIconDefaut,
  ficheVisuDecorable,
  isFilterableInContext,
  seedFicheVisibility,
} from '../registry'
import { CONTEXT_PROFILES } from '../contextProfiles'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import type { Axis, ContextProfile, FicheContext, VisuDescriptor } from '../types'

const KINDS = ['chart', 'table', 'kpi', 'map', 'editorial']
const AXES: Axis[] = ['temporal', 'taxonomic', 'geographic', 'none']
const CONTEXTS: FicheContext[] = ['territoire', 'espece', 'taxon']

function visu(partial: Partial<VisuDescriptor>): VisuDescriptor {
  return { key: 'x', kind: 'chart', axis: 'none', contexts: [], ...partial }
}

describe('prep-postepic16-10 (écart 3, SEAM) — icône fiche-native résoluble', () => {
  // Toute clé FICHE-NATIVE kind:'chart' toggleable (Option B, rendue via FichePromotedChartCard)
  // DOIT déclarer une icône résoluble — barre l'Option B « sans icône » aujourd'hui ET future.
  const chartToggleable = FICHE_VISU_REGISTRY.filter((e) => e.kind === 'chart' && e.userToggleable)

  it('au moins une clé chart toggleable native existe (garde-fou de la paramétrique)', () => {
    expect(chartToggleable.length).toBeGreaterThan(0)
  })

  it.each(chartToggleable.map((e) => e.key))(
    'clé chart native « %s » résout une icône lucide enregistrée',
    (key) => {
      const meta = ficheVisuIconMeta(key)
      expect(meta?.icon).toBeTruthy()
      expect(STAT_ICON_REGISTRY[meta!.icon]).toBeDefined()
    },
  )

  it('clé sans icône déclarée ⇒ undefined (pas d’icône factice)', () => {
    expect(ficheVisuIconMeta('fiche.kpi')).toBeUndefined()
    expect(ficheVisuIconMeta('cle.inconnue')).toBeUndefined()
  })
})

describe('AC1 — registre axe-aware', () => {
  it('chaque VisuDescriptor porte key/kind/axis/contexts valides', () => {
    expect(VISU_REGISTRY.length).toBeGreaterThan(0)
    for (const v of VISU_REGISTRY) {
      expect(typeof v.key).toBe('string')
      expect(v.key.length).toBeGreaterThan(0)
      expect(KINDS).toContain(v.kind)
      expect(AXES).toContain(v.axis)
      expect(Array.isArray(v.contexts)).toBe(true)
      expect(v.contexts.length).toBeGreaterThan(0)
      for (const c of v.contexts) expect(CONTEXTS).toContain(c)
    }
  })

  it('annote explicitement les visus fiche : map geographic, kpi none, espèces taxonomic, statutsDetail espèce-only', () => {
    const byKey = Object.fromEntries(FICHE_VISU_REGISTRY.map((v) => [v.key, v]))
    expect(byKey['fiche.map'].axis).toBe('geographic')
    expect(byKey['fiche.map'].kind).toBe('map')
    expect(byKey['fiche.kpi'].axis).toBe('none')
    expect(byKey['fiche.kpi'].kind).toBe('kpi')
    expect(byKey['fiche.especes'].axis).toBe('taxonomic')
    expect(byKey['fiche.especes'].contexts).toEqual(['taxon'])
    expect(byKey['fiche.statutsDetail'].axis).toBe('none')
    expect(byKey['fiche.statutsDetail'].contexts).toEqual(['espece'])
    // ⛔ `fiche.statutLr` portait ces mêmes annotations jusqu'à son retrait (2026-08-06). La clé
    // ne doit plus RIEN annoter : une entrée fantôme resurgirait dans le chipset et l'admin.
    expect(byKey['fiche.statutLr']).toBeUndefined()
  })

  it('réfère le registre territoire sans le dupliquer (key/kind hérités, contexts=territoire)', () => {
    expect(TERRITOIRE_VISU_REGISTRY.length).toBeGreaterThan(0)
    for (const v of TERRITOIRE_VISU_REGISTRY) {
      expect(v.contexts).toEqual(['territoire'])
    }
    const byKey = Object.fromEntries(TERRITOIRE_VISU_REGISTRY.map((v) => [v.key, v]))
    // cartographie → geographic (kind 'map' hérité de STATS_REGISTRY)
    expect(byKey['cartePointages'].axis).toBe('geographic')
    expect(byKey['cartePointages'].kind).toBe('map')
    // phenologie → temporal ; taxonomie → taxonomic ; conservation → none
    expect(byKey['phenologie'].axis).toBe('temporal')
    expect(byKey['groupes'].axis).toBe('taxonomic')
    expect(byKey['listesRouges'].axis).toBe('none')
  })
})

describe('AC2 — profils de contexte', () => {
  it('ancrage : territoire→geographic, espece/taxon→taxonomic', () => {
    expect(CONTEXT_PROFILES.territoire.anchored).toEqual(['geographic'])
    expect(CONTEXT_PROFILES.espece.anchored).toEqual(['taxonomic'])
    expect(CONTEXT_PROFILES.taxon.anchored).toEqual(['taxonomic'])
  })
})

describe('AC3 — dérivation unique isFilterableInContext', () => {
  it('inversion géo : filtrable sur espece/taxon, NON filtrable sur territoire', () => {
    const geo = visu({ axis: 'geographic', contexts: ['territoire', 'espece', 'taxon'] })
    expect(isFilterableInContext(geo, 'espece')).toBe(true)
    expect(isFilterableInContext(geo, 'taxon')).toBe(true)
    expect(isFilterableInContext(geo, 'territoire')).toBe(false) // axe ancré
  })

  it('axe ancré taxo : NON filtrable sur espece/taxon', () => {
    const taxo = visu({ axis: 'taxonomic', contexts: ['territoire', 'espece', 'taxon'] })
    expect(isFilterableInContext(taxo, 'espece')).toBe(false)
    expect(isFilterableInContext(taxo, 'taxon')).toBe(false)
    expect(isFilterableInContext(taxo, 'territoire')).toBe(true) // taxo non ancrée sur territoire
  })

  it('axe temporal : filtrable partout où la visu est en contexte', () => {
    const temp = visu({ axis: 'temporal', contexts: ['territoire', 'espece', 'taxon'] })
    for (const c of CONTEXTS) expect(isFilterableInContext(temp, c)).toBe(true)
  })

  it('hors contexte → false (même si axe non ancré)', () => {
    const especesOnly = visu({ axis: 'taxonomic', contexts: ['taxon'] })
    expect(isFilterableInContext(especesOnly, 'espece')).toBe(false)
    expect(isFilterableInContext(especesOnly, 'territoire')).toBe(false)
    // visu fiche.map réelle : non rendue sur territoire → hors contexte
    const map = FICHE_VISU_REGISTRY.find((v) => v.key === 'fiche.map')!
    expect(isFilterableInContext(map, 'territoire')).toBe(false)
    expect(isFilterableInContext(map, 'espece')).toBe(true)
  })

  it('cohérence sur le registre réel : cartePointages NON filtrable sur territoire', () => {
    const carte = TERRITOIRE_VISU_REGISTRY.find((v) => v.key === 'cartePointages')!
    expect(isFilterableInContext(carte, 'territoire')).toBe(false)
  })
})

describe('AC4 — extensibilité prouvée (CS3) : axe factice sans toucher la dérivation', () => {
  it('un 4ᵉ axe « validation » se comporte correctement sans modifier isFilterableInContext', () => {
    // `validation` n'est pas (encore) dans l'union Axis : cast volontaire pour
    // simuler l'AJOUT d'une valeur d'axe. La fonction de dérivation n'est PAS
    // modifiée — elle ne fait que des opérations ensemblistes sur des chaînes.
    const validationAxis = 'validation' as unknown as Axis
    const visuValidation = visu({ axis: validationAxis, contexts: ['territoire', 'espece'] })

    // Profils par défaut : aucun n'ancre « validation » → filtrable partout où en contexte.
    expect(isFilterableInContext(visuValidation, 'territoire')).toBe(true)
    expect(isFilterableInContext(visuValidation, 'espece')).toBe(true)
    expect(isFilterableInContext(visuValidation, 'taxon')).toBe(false) // hors contexte

    // Profils CUSTOM (point d'extension admin AD10) ancrant « validation » sur territoire :
    // la MÊME fonction, inchangée, dérive correctement la non-filtrabilité.
    const profilesAvecValidation: Record<FicheContext, ContextProfile> = {
      territoire: { anchored: ['geographic', validationAxis] },
      espece: { anchored: ['taxonomic'] },
      taxon: { anchored: ['taxonomic'] },
    }
    expect(isFilterableInContext(visuValidation, 'territoire', profilesAvecValidation)).toBe(false)
    expect(isFilterableInContext(visuValidation, 'espece', profilesAvecValidation)).toBe(true)
  })
})

describe('prep-postEpic15-3 — modèle de contrôle 2 niveaux (AC1/AC2/AC7)', () => {
  it('INV-1 (anti-entrée morte) : userToggleable || adminControllable ∀ entrée fiche', () => {
    for (const e of FICHE_VISU_REGISTRY) {
      expect(
        e.userToggleable || e.adminControllable,
        `${e.key} doit être pilotable par au moins un niveau`,
      ).toBe(true)
    }
  })

  it('INV-2 (éditorial) : kind === "editorial" ⟹ !userToggleable', () => {
    for (const e of FICHE_VISU_REGISTRY) {
      if (e.kind === 'editorial') {
        expect(e.userToggleable, `${e.key} (éditorial) ne doit JAMAIS être userToggleable`).toBe(false)
      }
    }
  })

  it('C1 : le registre TERRITOIRE ne produit JAMAIS kind:"editorial"', () => {
    for (const v of TERRITOIRE_VISU_REGISTRY) {
      expect(v.kind, `${v.key} territoire ne doit pas être éditorial`).not.toBe('editorial')
    }
  })

  it('EDITORIAL_ORDER = exactement les 5 blocs éditoriaux, dérivé du registre (jamais codé en dur)', () => {
    // « En quelques mots » scindé en 2 demi-écrans (Epic 16, A.8) : repartitionMonde + galeriePhotos.
    // Story v3-s1 : la Capsule « Le saviez-vous ? » (fiche.capsule) rejoint les éditoriaux, déclarée
    // EN TÊTE (mène le contenu via FICHE_NATIVE_ORDER:5).
    expect(EDITORIAL_ORDER).toEqual([
      'fiche.capsule',
      'fiche.positionTaxo',
      'fiche.apropos',
      'fiche.repartitionMonde',
      'fiche.galeriePhotos',
    ])
    // l'ancienne clé conteneur a disparu
    expect(EDITORIAL_ORDER).not.toContain('fiche.enQuelquesMots')
    // dérivation : tous éditoriaux, aucun autre kind
    for (const key of EDITORIAL_ORDER) {
      expect(FICHE_VISU_REGISTRY.find((e) => e.key === key)?.kind).toBe('editorial')
    }
  })

  it('INV-2 sur le duo scindé : repartitionMonde + galeriePhotos sont éditoriaux, half, non userToggleable', () => {
    const byKey = Object.fromEntries(FICHE_VISU_REGISTRY.map((e) => [e.key, e]))
    for (const [key, label] of [
      ['fiche.repartitionMonde', 'Répartition mondiale'],
      ['fiche.galeriePhotos', 'En images'],
    ] as const) {
      const e = byKey[key]
      expect(e, `${key} doit exister dans le registre`).toBeDefined()
      expect(e.kind).toBe('editorial')
      expect(e.width).toBe('half')
      expect(e.userToggleable).toBe(false)
      expect(e.adminControllable).toBe(true)
      expect(e.defaultVisible).toBe(true)
      expect(e.contexts).toEqual(['espece', 'taxon'])
      expect(e.label).toBe(label)
    }
  })

  it('story 18-26 : fiche.especes est userToggleable:true (table, pas editorial) — chip dans le chipset', () => {
    const especes = FICHE_VISU_REGISTRY.find((e) => e.key === 'fiche.especes')!
    expect(especes.kind).toBe('table')
    // Story 18-26 RENVERSE l'ex-C10 (`userToggleable:false`) : la table devient pilotable au chipset
    // (défaut par contexte 18-22), tout en restant rendue par un slot pleine largeur séparé (hors
    // grille, FICHE_NON_GRID_KEYS). Reste taxon-only.
    expect(especes.userToggleable).toBe(true)
    expect(especes.adminControllable).toBe(true)
    expect(especes.contexts).toEqual(['taxon'])
  })

  it('story 18-26 : fiche.especes ∈ FICHE_DEFAULT_VISIBLE.taxon (défaut-on) mais PAS sur espèce', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('fiche.especes')).toBe(true)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('fiche.especes')).toBe(false)
  })

  it('chipset analytique PAR CONTEXTE : 4 entrées sur espèce (incl. détail des statuts + accumulation), 5 sur taxon (incl. table 18-26 + répartition LR S4)', () => {
    const espece = ficheAnalyticalEntries('espece').map((e) => e.key)
    const taxon = ficheAnalyticalEntries('taxon').map((e) => e.key)
    expect(espece).toEqual([
      'fiche.kpi',
      'fiche.map',
      // `backlog-statuts-s3` — le DÉTAIL des statuts. Il a d'abord coexisté avec un badge
      // consolidé (`fiche.statutLr`, ordre 50) au motif « même donnée, forme différente » ;
      // le PO a renversé ce verdict à l'écran le 2026-08-06 et le badge a été retiré. Il
      // reste seul organe de statuts espèce.
      'fiche.statutsDetail',
      // prep-postepic16-9 — visu fiche-native accumulation d'observations (espèce + taxon)
      'fiche.accumulationObs',
    ])
    expect(espece).not.toContain('fiche.statutLr') // retiré le 2026-08-06, plus aucune surface
    // détail des statuts espèce-only (pas de statuts sur un rang supra) → absent du contexte taxon ;
    // accumulation d'observations présente sur les 2 contextes (métrique portable, 16-9) ;
    // story 18-26 — fiche.especes (table, taxon-only) désormais userToggleable → entre dans le chipset
    // `backlog-statuts-s4` — `fiche.repartitionLr` est le PENDANT TAXON du couple statuts, et le
    // miroir exact de l'exclusivité ci-dessus : taxon-only, absente du contexte espèce (une espèce
    // n'a pas de « part de ses espèces »). Déclarée AVANT `fiche.accumulationObs` dans le registre.
    expect(taxon).toEqual(['fiche.kpi', 'fiche.map', 'fiche.repartitionLr', 'fiche.accumulationObs', 'fiche.especes'])
    expect(taxon).not.toContain('fiche.statutsDetail')
    expect(espece).not.toContain('fiche.repartitionLr') // taxon-only, jamais sur espèce
    expect(espece).not.toContain('fiche.especes') // taxon-only, jamais sur espèce
    // aucun éditorial n'est jamais analytique (croisement INV-2) — fiche.especes est `table`, pas `editorial`
    for (const key of [...espece, ...taxon]) {
      expect(EDITORIAL_ORDER).not.toContain(key)
    }
  })

  it('seedFicheVisibility : ordre + visibilité dérivés des entrées analytiques defaultVisible', () => {
    const seed = seedFicheVisibility('espece')
    expect(seed.statsOrder).toEqual([
      'fiche.kpi',
      'fiche.map',
      // `backlog-statuts-s3` — ordre 51. Le 50 est vacant depuis le retrait du badge
      // consolidé (2026-08-06) et le reste exprès : seul l'ordre RELATIF compte.
      'fiche.statutsDetail',
    ])
    expect(seed.visibleStats).toEqual({
      'fiche.kpi': true,
      'fiche.map': true,
      'fiche.statutsDetail': true,
    })
    // taxon : pas de détail des statuts (aucun statut sur un rang supra)
    expect(seedFicheVisibility('taxon').statsOrder).not.toContain('fiche.statutsDetail')
  })

  it('ficheStatWidth : face-à-face BORNÉ au duo (repartitionMonde + galeriePhotos = half, reste = full)', () => {
    const HALF_KEYS = new Set(['fiche.repartitionMonde', 'fiche.galeriePhotos'])
    for (const e of FICHE_VISU_REGISTRY) {
      expect(ficheStatWidth(e.key)).toBe(HALF_KEYS.has(e.key) ? 'half' : 'full')
    }
    expect(ficheStatWidth('inconnu')).toBeUndefined()
  })

  // ── prep-postepic16-2 : largeur fiche DÉRIVÉE de STATS_REGISTRY (patron override ?? territoire ?? défaut) ──

  it('AC3 — ficheStatWidth(clé promue) === STATS_REGISTRY[clé].width (héritage territoire par défaut)', () => {
    for (const key of FICHE_PROMOTED_KEYS) {
      if (FICHE_WIDTH_OVERRIDE[key]) continue // clé avec override déclaré : exclue de l'égalité territoire
      const territoireWidth = STATS_REGISTRY.find((s) => s.key === key)?.width
      expect(ficheStatWidth(key), `largeur fiche de ${key}`).toBe(territoireWidth)
    }
  })

  it("AC3 — phenologie repasse 'half' automatiquement (était 'full' figé dans FICHE_PLACEMENT)", () => {
    expect(ficheStatWidth('phenologie')).toBe('half')
    // c'est bien la valeur territoire qui pilote (preuve de la dérivation)
    expect(STATS_REGISTRY.find((s) => s.key === 'phenologie')?.width).toBe('half')
  })

  it('AC3 — FICHE_PLACEMENT ne porte plus `width` (uniquement label + order)', () => {
    for (const [key, placement] of Object.entries(FICHE_PLACEMENT)) {
      expect(placement, `${key} ne doit plus porter width`).not.toHaveProperty('width')
      expect(typeof placement.label).toBe('string')
      expect(typeof placement.order).toBe('number')
    }
  })

  it('AC5 — zéro override largeur orphelin : clé promue réelle ET ≠ valeur territoire', () => {
    for (const [key, width] of Object.entries(FICHE_WIDTH_OVERRIDE)) {
      expect(FICHE_PROMOTED_KEYS, `override ${key} doit cibler une clé promue`).toContain(key)
      const territoireWidth = STATS_REGISTRY.find((s) => s.key === key)?.width
      expect(width, `override ${key} doit différer de la largeur territoire`).not.toBe(territoireWidth)
    }
  })

  it('ficheVisuLabel : libellé humain, fallback sur la clé', () => {
    expect(ficheVisuLabel('phenologie')).toBe('Phénologie')
    expect(ficheVisuLabel('fiche.statutsDetail')).toBe('Détail des statuts')
    expect(ficheVisuLabel('inconnu')).toBe('inconnu')
    // ⛔ Une clé RETIRÉE retombe sur le fallback comme n'importe quelle inconnue. Elle n'est de
    // toute façon affichée NULLE PART — l'éditeur admin ne la liste plus (`visuConfigToFicheItems`
    // part du registre, cf. `adminVisuEditor.test.ts`). Ce qu'on fige ici est donc l'absence de
    // survivance : aucun libellé fantôme ne reste attaché à la clé morte.
    expect(ficheVisuLabel('fiche.statutLr')).toBe('fiche.statutLr')
  })

  // `isVisibleByAdmin` a migré vers le contrat partagé `@/lib/visu/toggleableVisu`
  // (prep-postEpic15-4) — testé dans `src/lib/visu/__tests__/toggleableVisu.test.ts`.

  it('AC2 : isFilterableInContext INCHANGÉE — les éditoriaux ne sont pas des filtres', () => {
    // un éditorial (axis 'none') n'est jamais ancré → la règle pure le dirait "filtrable",
    // mais il n'entre JAMAIS dans la famille analytique (séparation structurelle au rendu).
    const apropos = FICHE_VISU_REGISTRY.find((e) => e.key === 'fiche.apropos')!
    expect(apropos.userToggleable).toBe(false)
    // détail des statuts : analytique mais axe 'none' (n'émet pas de FicheFilterEvent)
    const detail = FICHE_VISU_REGISTRY.find((e) => e.key === 'fiche.statutsDetail')!
    expect(detail.axis).toBe('none')
  })
})

// ─── Défaut de décoration + périmètre décorable (story icône/titre, revue adversariale) ───
describe('ficheVisuIconDefaut / ficheVisuDecorable — une seule définition du « défaut »', () => {
  it('une clé PROMUE résout son icône de défaut (le trou qui faisait dire « Aucune icône » à l\'admin)', () => {
    // `ficheVisuIconMeta` ne connaît QUE les natives `fiche.*` : sur une clé promue il rend
    // `undefined`. L'éditeur admin affichait donc « Aucune icône » pendant que la carte
    // publique en affichait une — c'est exactement ce que ce test interdit désormais.
    const promue = STATS_REGISTRY.find((s) => s.icon)!
    expect(ficheVisuIconMeta(promue.key)).toBeUndefined()
    expect(ficheVisuIconDefaut(promue.key)).toEqual({ icon: promue.icon, color: promue.iconColor })
  })

  it('une clé NATIVE garde son icône de registre, et une clé inconnue n\'en invente pas', () => {
    expect(ficheVisuIconDefaut('fiche.accumulationObs')).toEqual(ficheVisuIconMeta('fiche.accumulationObs'))
    expect(ficheVisuIconDefaut('cleQuiNExistePas')).toBeUndefined()
  })

  it('le défaut annoncé à l\'admin est celui que rend le public, pour TOUTE clé promue', () => {
    for (const key of FICHE_PROMOTED_KEYS) {
      const attendu = STATS_REGISTRY.find((s) => s.key === key)?.icon
      expect(ficheVisuIconDefaut(key)?.icon).toBe(attendu)
    }
  })

  it('décorable ⟺ en-tête rendu par FichePromotedChartCard', () => {
    // Promues : oui. Natives à section dédiée + éditoriaux : non (leur en-tête est littéral,
    // un override y serait persisté sans que rien ne l'affiche).
    expect(FICHE_PROMOTED_KEYS.every((k) => ficheVisuDecorable(k))).toBe(true)
    expect(ficheVisuDecorable('fiche.accumulationObs')).toBe(true)
    for (const k of ['fiche.kpi', 'fiche.map', 'fiche.statutsDetail', 'fiche.especes']) {
      expect(ficheVisuDecorable(k)).toBe(false)
    }
    const editoriaux = FICHE_VISU_REGISTRY.filter((e) => e.kind === 'editorial')
    expect(editoriaux.length).toBeGreaterThan(0)
    expect(editoriaux.every((e) => !ficheVisuDecorable(e.key))).toBe(true)
  })
})
