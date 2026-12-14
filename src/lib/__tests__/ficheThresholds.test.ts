// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — clamp pur du seuil « données trop volumineuses » par tenant
 * (story opt-in #2 — AC2/AC3). Fonction PURE (aucune DB) : on vérifie ici les bornes
 * et le fallback. La résolution runtime (lecture admin_config) est testée côté
 * `adminConfig.test.ts` (getDonneesVolumineusesThreshold, mock pool).
 */
import { describe, it, expect } from 'vitest'
import {
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
  FICHE_PROFIL_FLUIDITE_THRESHOLD,
  FICHE_VOLUME_PROFIL_DEFAULT,
  clampDonneesVolumineusesThreshold,
  reglageFromProfil,
  profilFromReglage,
} from '../ficheThresholds'

describe('clampDonneesVolumineusesThreshold', () => {
  it('plancher < plafond (invariant : abaissement only a un sens)', () => {
    expect(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER).toBeLessThan(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
    )
  })

  it('AC1 — valeur dans la plage → respectée', () => {
    expect(clampDonneesVolumineusesThreshold(20_000)).toBe(20_000)
    expect(clampDonneesVolumineusesThreshold(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER)).toBe(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
    )
    expect(clampDonneesVolumineusesThreshold(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)).toBe(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
    )
  })

  it('AC2 — sous le plancher → plancher', () => {
    expect(clampDonneesVolumineusesThreshold(1_000)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER)
    expect(clampDonneesVolumineusesThreshold(0)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER)
    expect(clampDonneesVolumineusesThreshold(-5)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER)
  })

  it('AC2 — au-dessus de 60 000 → 60 000 (jamais de relèvement, NO-GO Chemin 1)', () => {
    expect(clampDonneesVolumineusesThreshold(60_001)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(clampDonneesVolumineusesThreshold(999_999)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('arrondit à l\'entier (un seuil nb_obs est un entier)', () => {
    expect(clampDonneesVolumineusesThreshold(20_000.7)).toBe(20_001)
  })

  it('AC3 — valeur absente / non-numérique / non-finie → défaut (plafond)', () => {
    expect(clampDonneesVolumineusesThreshold(undefined)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(clampDonneesVolumineusesThreshold(null)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(clampDonneesVolumineusesThreshold('30000')).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(clampDonneesVolumineusesThreshold(NaN)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(clampDonneesVolumineusesThreshold(Infinity)).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })
})

/* Préréglage 3 paliers (story opt-in #6 — AC3/AC4/AC7) */
describe('reglageFromProfil — préréglage → couple technique (AC3)', () => {
  it('le seuil fluidité est un abaissement valide (dans la plage, < plafond)', () => {
    expect(FICHE_PROFIL_FLUIDITE_THRESHOLD).toBeGreaterThanOrEqual(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
    )
    expect(FICHE_PROFIL_FLUIDITE_THRESHOLD).toBeLessThan(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('« interactif » → plafond 60 000 + bouton offert', () => {
    expect(reglageFromProfil('interactif')).toEqual({
      donnees_volumineuses_threshold: DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
      optin_interactivite_masque: false,
    })
  })

  it('« equilibre » (défaut) → défaut 60 000 + bouton offert', () => {
    expect(reglageFromProfil('equilibre')).toEqual({
      donnees_volumineuses_threshold: DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
      optin_interactivite_masque: false,
    })
  })

  it('« fluidite » → seuil abaissé + bouton masqué', () => {
    expect(reglageFromProfil('fluidite')).toEqual({
      donnees_volumineuses_threshold: FICHE_PROFIL_FLUIDITE_THRESHOLD,
      optin_interactivite_masque: true,
    })
  })

  it('tout palier reste dans la plage et préserve l\'invariant donneesVolumineuses ≤ tooLarge', () => {
    for (const p of ['interactif', 'equilibre', 'fluidite'] as const) {
      const seuil = reglageFromProfil(p).donnees_volumineuses_threshold
      expect(seuil).toBe(clampDonneesVolumineusesThreshold(seuil))
      expect(seuil).toBeLessThanOrEqual(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    }
  })
})

describe('profilFromReglage — couple technique → préréglage (AC4 synchro inverse)', () => {
  it('AC6 — config absente (clamp défaut 60 000 / bouton offert) → Équilibré', () => {
    expect(profilFromReglage(undefined, undefined)).toBe('equilibre')
    expect(profilFromReglage(null, false)).toBe('equilibre')
    expect(FICHE_VOLUME_PROFIL_DEFAULT).toBe('equilibre')
  })

  it('tiebreak — (60 000, bouton offert) → Équilibré, jamais « interactif »', () => {
    // interactif et equilibre écrivent la même config sous le plafond dur : le
    // recommandé gagne. La dérivation ne rend donc jamais « interactif ».
    expect(profilFromReglage(DONNEES_TROP_VOLUMINEUSES_THRESHOLD, false)).toBe('equilibre')
  })

  it('(seuil abaissé, bouton masqué) → Priorité fluidité', () => {
    expect(profilFromReglage(FICHE_PROFIL_FLUIDITE_THRESHOLD, true)).toBe('fluidite')
  })

  it('round-trip — reglageFromProfil puis profilFromReglage est stable (sauf alias interactif)', () => {
    expect(profilFromReglage(...reglageToArgs('equilibre'))).toBe('equilibre')
    expect(profilFromReglage(...reglageToArgs('fluidite'))).toBe('fluidite')
    // interactif ⇒ même config que equilibre ⇒ se dérive en equilibre (collision assumée).
    expect(profilFromReglage(...reglageToArgs('interactif'))).toBe('equilibre')
  })

  it('combinaison hors-palier (édition Avancé) → null (personnalisé)', () => {
    expect(profilFromReglage(30_000, false)).toBeNull() // seuil intermédiaire, bouton offert
    expect(profilFromReglage(DONNEES_TROP_VOLUMINEUSES_THRESHOLD, true)).toBeNull() // plafond + masqué
    expect(profilFromReglage(FICHE_PROFIL_FLUIDITE_THRESHOLD, false)).toBeNull() // abaissé + offert
  })
})

/** Helper local : déplie un préréglage en arguments positionnels de profilFromReglage. */
function reglageToArgs(p: 'interactif' | 'equilibre' | 'fluidite'): [number, boolean] {
  const r = reglageFromProfil(p)
  return [r.donnees_volumineuses_threshold, r.optin_interactivite_masque]
}
