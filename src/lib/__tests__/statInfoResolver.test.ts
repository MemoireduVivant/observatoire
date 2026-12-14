// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { resolveStatInfo, mergeStatInfo } from '@/lib/statInfoResolver'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY, FICHE_PROMOTED_KEYS } from '@/lib/fiches/registry'

// Clés réelles utilisées par les tests (existence vérifiée par construction des registres).
const PROMOTED = 'phenologie' // clé territoire promue en fiche (FICHE_PLACEMENT) avec `.info` territoire
const TERR_INFO = STATS_REGISTRY.find((s) => s.key === PROMOTED)!.info!
const NATIVE = 'fiche.kpi' // visu fiche-native, seedée en 19-15
const NATIVE_INFO = FICHE_VISU_REGISTRY.find((e) => e.key === NATIVE)!.info!

describe('resolveStatInfo — resolver world-aware (story 19-15, AC8/AC9)', () => {
  // ── Contrat de résolution (AC9) ──

  it("clé PROMUE, world='fiche', sans override ni défaut fiche ⇒ fallback texte TERRITOIRE (D4)", () => {
    const r = resolveStatInfo(PROMOTED, 'fiche')
    expect(r).not.toBeNull()
    expect(r?.method).toBe(TERR_INFO.method)
    expect(r?.insight).toBe(TERR_INFO.insight)
  })

  it("clé FICHE-NATIVE seedée, world='fiche' ⇒ défaut registry du monde fiche", () => {
    const r = resolveStatInfo(NATIVE, 'fiche')
    expect(r).not.toBeNull()
    expect(r?.method).toBe(NATIVE_INFO.method)
    expect(r?.method.length).toBeGreaterThan(0)
  })

  it("clé FICHE-NATIVE SANS texte (ni native, ni promue), world='fiche' ⇒ null", () => {
    expect(resolveStatInfo('fiche.cle-inexistante', 'fiche')).toBeNull()
  })

  it("override (fiche, key) PRIME sur le défaut/fallback", () => {
    const r = resolveStatInfo(PROMOTED, 'fiche', { [PROMOTED]: { methode: 'Méthode fiche dédiée.' } })
    expect(r?.method).toBe('Méthode fiche dédiée.')
  })

  // ── Isolation par monde (AC test #2) ──

  it("un override (territoire, X) n'affecte PAS (fiche, X)", () => {
    const terr = resolveStatInfo(PROMOTED, 'territoire', { [PROMOTED]: { methode: 'TEXTE TERRITOIRE OVERRIDÉ' } })
    expect(terr?.method).toBe('TEXTE TERRITOIRE OVERRIDÉ')
    // Côté fiche, la même clé sans override fiche retombe sur le texte territoire du REGISTRY,
    // PAS sur l'override territoire édité par tenant → pas de fuite inter-mondes.
    const fiche = resolveStatInfo(PROMOTED, 'fiche', {})
    expect(fiche?.method).toBe(TERR_INFO.method)
    expect(fiche?.method).not.toBe('TEXTE TERRITOIRE OVERRIDÉ')
  })

  it("un override (fiche, X) n'affecte PAS (territoire, X)", () => {
    const fiche = resolveStatInfo(PROMOTED, 'fiche', { [PROMOTED]: { methode: 'TEXTE FICHE OVERRIDÉ' } })
    expect(fiche?.method).toBe('TEXTE FICHE OVERRIDÉ')
    const terr = resolveStatInfo(PROMOTED, 'territoire', {})
    expect(terr?.method).toBe(TERR_INFO.method)
    expect(terr?.method).not.toBe('TEXTE FICHE OVERRIDÉ')
  })

  // ── Défaut world='territoire' + non-régression du merge (ex-tests resolveStatInfo) ──

  it("world défaut 'territoire' : clé connue sans override ⇒ info registry territoire", () => {
    const r = resolveStatInfo('groupes')
    const ref = STATS_REGISTRY.find((s) => s.key === 'groupes')!.info!
    expect(r?.method).toBe(ref.method)
    expect(r?.insight).toBe(ref.insight)
  })

  it('override méthode prime, insight retombe sur le défaut registry', () => {
    const ref = STATS_REGISTRY.find((s) => s.key === 'groupes')!.info!
    const r = resolveStatInfo('groupes', 'territoire', { groupes: { methode: 'Override méthode' } })
    expect(r?.method).toBe('Override méthode')
    expect(r?.insight).toBe(ref.insight)
  })

  it('axes recomposés depuis un override même sans axes registry', () => {
    const r = resolveStatInfo('groupes', 'territoire', { groupes: { abscisse: 'Année', ordonnee: 'Rang' } })
    expect(r?.axes).toEqual({ x: 'Année', y: expect.any(String) })
    expect(r?.axes?.x).toBe('Année')
  })

  it('clé inconnue sans override (les deux mondes) ⇒ null', () => {
    expect(resolveStatInfo('cle-totalement-inconnue', 'territoire')).toBeNull()
    expect(resolveStatInfo('cle-totalement-inconnue', 'fiche')).toBeNull()
  })

  it('kpiCards (territoire) a désormais un défaut info seedé (AC7)', () => {
    const r = resolveStatInfo('kpiCards', 'territoire')
    expect(r).not.toBeNull()
    expect(r?.method.length).toBeGreaterThan(0)
    expect(r?.insight.length).toBeGreaterThan(0)
  })
})

describe('seed des défauts fiche (story 19-15, AC5/AC7)', () => {
  it('les 9 visus fiche-natives portent toutes un défaut info non vide', () => {
    for (const e of FICHE_VISU_REGISTRY) {
      expect(e.info, `info manquant pour ${e.key}`).toBeDefined()
      expect(e.info!.method.trim().length, `méthode vide pour ${e.key}`).toBeGreaterThan(0)
      expect(e.info!.insight.trim().length, `intérêt vide pour ${e.key}`).toBeGreaterThan(0)
    }
  })

  it('toute clé fiche-native résout en fiche vers un StatInfo non null', () => {
    for (const e of FICHE_VISU_REGISTRY) {
      expect(resolveStatInfo(e.key, 'fiche'), e.key).not.toBeNull()
    }
  })

  it('toute clé PROMUE résout en fiche (défaut fiche ou fallback territoire), jamais null si texte territoire existe', () => {
    for (const key of FICHE_PROMOTED_KEYS) {
      const terr = STATS_REGISTRY.find((s) => s.key === key)?.info
      if (terr) expect(resolveStatInfo(key, 'fiche'), key).not.toBeNull()
    }
  })
})

describe('mergeStatInfo — fusion bas-niveau (extrait inchangé)', () => {
  it('null si ni défaut ni override', () => {
    expect(mergeStatInfo(undefined, undefined)).toBeNull()
  })

  it('crée un StatInfo depuis un override seul (défaut absent)', () => {
    const r = mergeStatInfo(undefined, { methode: 'Custom' })
    expect(r).not.toBeNull()
    expect(r?.method).toBe('Custom')
    expect(r?.insight).toBe('')
  })

  it('méthode vide/blanche dans l\'override retombe sur le défaut', () => {
    const r = mergeStatInfo({ method: 'Défaut', insight: 'I' }, { methode: '   ' })
    expect(r?.method).toBe('Défaut')
  })
})

// ─── F-dette-2 (story backlog-admin-parite-personnaliser-axes, AC7) ───────────
// Un seul axe overridé ne doit JAMAIS produire d'axe VIDE côté public : soit l'autre
// retombe sur le défaut registry, soit la ligne d'axes n'est pas rendue du tout
// (`StatInfoBox` teste `info.axes` — un objet `{x:'',y:'Rang'}` afficherait un libellé
// « Abscisse » suivi de rien). Le cas devient ATTEIGNABLE dès que l'admin peut saisir
// des axes en monde fiche.
describe('mergeStatInfo — aucun axe vide n’est représentable (F-dette-2)', () => {
  it('override d’un SEUL axe + défaut AVEC axes ⇒ l’autre retombe sur le défaut', () => {
    const r = mergeStatInfo(
      { axes: { x: 'Mois', y: "Nombre d'observations" }, method: 'M', insight: 'I' },
      { ordonnee: 'Rang' },
    )
    expect(r?.axes).toEqual({ x: 'Mois', y: 'Rang' })
  })

  it('override d’un SEUL axe + défaut SANS axes ⇒ AUCUN axe rendu (pas de `x: ""`)', () => {
    const r = mergeStatInfo({ method: 'M', insight: 'I' }, { ordonnee: 'Rang' })
    expect(r?.axes).toBeUndefined()
  })

  it('override d’un SEUL axe SANS défaut du tout ⇒ AUCUN axe rendu', () => {
    const r = mergeStatInfo(undefined, { abscisse: 'Année' })
    expect(r).not.toBeNull()
    expect(r?.axes).toBeUndefined()
  })

  it('axe overridé à blanc + défaut avec axes ⇒ retombe sur le défaut (jamais un blanc persistant)', () => {
    const r = mergeStatInfo(
      { axes: { x: 'Mois', y: 'Obs' }, method: 'M', insight: 'I' },
      { abscisse: '   ', ordonnee: 'Rang' },
    )
    expect(r?.axes).toEqual({ x: 'Mois', y: 'Rang' })
  })

  it('LES DEUX axes overridés ⇒ les deux priment (non-régression)', () => {
    const r = mergeStatInfo({ method: 'M', insight: 'I' }, { abscisse: 'Année', ordonnee: 'Rang' })
    expect(r?.axes).toEqual({ x: 'Année', y: 'Rang' })
  })

  it('sur TOUTES les clés fiche, un override mono-axe ne produit jamais d’axe vide', () => {
    for (const key of [...FICHE_VISU_REGISTRY.map((e) => e.key), ...FICHE_PROMOTED_KEYS]) {
      for (const o of [{ abscisse: 'X seul' }, { ordonnee: 'Y seul' }]) {
        const r = resolveStatInfo(key, 'fiche', { [key]: o })
        if (r?.axes) {
          expect(r.axes.x.trim().length, `axe X vide pour ${key}`).toBeGreaterThan(0)
          expect(r.axes.y.trim().length, `axe Y vide pour ${key}`).toBeGreaterThan(0)
        }
      }
    }
  })
})
