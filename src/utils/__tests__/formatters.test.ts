// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  formatNumber,
  formatNumberFull,
  formatNombreCompact,
  chiffreCourt,
  dateCourte,
  periodeCourte,
  formatPercent,
  formatMonth,
  formatMonthLong,
  getGroupColor,
  getStatutColor,
  formatTooltip,
  formatCoordinates,
  truncateText,
  formatArea,
  translateTaxonLabel,
} from '../formatters'
import { TAXON_LABELS_FR } from '@/lib/taxonLabelsFr'

describe('formatNumber', () => {
  it('retourne le nombre tel quel sous 1 000', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(1)).toBe('1')
    expect(formatNumber(999)).toBe('999')
  })

  it('abrège en k à partir de 1 000', () => {
    expect(formatNumber(1000)).toBe('1.0k')
    expect(formatNumber(1500)).toBe('1.5k')
    expect(formatNumber(10000)).toBe('10.0k')
  })

  it('abrège en M à partir de 1 000 000', () => {
    expect(formatNumber(1000000)).toBe('1.0M')
    expect(formatNumber(2500000)).toBe('2.5M')
  })
})

describe('formatNumberFull', () => {
  it('retourne une chaîne non vide pour 0', () => {
    expect(formatNumberFull(0)).toBe('0')
  })

  it('retourne une chaîne contenant les chiffres du nombre', () => {
    const result = formatNumberFull(1234567)
    expect(result).toContain('1')
    expect(result).toContain('234')
    expect(result).toContain('567')
  })
})

describe('formatNombreCompact — étiquettes étroites (légende du choroplèthe)', () => {
  it('garde le nombre entier sous 1 000', () => {
    expect(formatNombreCompact(0)).toBe('0')
    expect(formatNombreCompact(96)).toBe('96')
    expect(formatNombreCompact(999)).toBe('999')
  })

  it('abrège les milliers en k, virgule décimale française', () => {
    expect(formatNombreCompact(1804)).toBe('1,8k')
    expect(formatNombreCompact(90000)).toBe('90k')
    expect(formatNombreCompact(12345)).toBe('12,3k')
    expect(formatNombreCompact(215000)).toBe('215k')
  })

  it('ne rend jamais « ,0 » ni d’espace', () => {
    expect(formatNombreCompact(1000)).toBe('1k')
    expect(formatNombreCompact(2000)).toBe('2k')
    expect(formatNombreCompact(1000)).not.toMatch(/\s/)
  })

  it('bascule en M quand l’arrondi atteindrait 1 000k', () => {
    expect(formatNombreCompact(999_960)).toBe('1M')
    expect(formatNombreCompact(2_500_000)).toBe('2,5M')
  })
})

// Espace fine insécable et espace insécable, écrites par leur code : un caractère invisible collé
// dans une attente ne se relit pas.
const FINE = String.fromCharCode(0x202f)
const INSECABLE = String.fromCharCode(0x00a0)

/** Relit `court` en entier, sans flottant : `12,3 k` → 12 300. Fonction locale du test (AC3). */
function relire(court: string): number {
  const m = court.replaceAll(FINE, '').match(/^(\d+)(?:,(\d))?([kM])?$/)
  if (!m) throw new Error(`forme courte illisible : ${JSON.stringify(court)}`)
  const [, entier, decimale, unite] = m
  if (!unite) return Number(entier)
  const pas = unite === 'k' ? 100 : 100_000
  return (Number(entier) * 10 + Number(decimale ?? 0)) * pas
}

/** Écart maximal permis par l'arrondi à l'inférieur, palier par palier. */
function pasDuPalier(n: number): number {
  if (n < 10_000) return 1
  if (n < 100_000) return 100
  if (n < 1_000_000) return 1_000
  return 100_000
}

/** Balayage d'AC3 : les bornes d'AC2 à ±1, puis 2 000 entiers d'un générateur à graine fixe. */
function balayage(): number[] {
  const bornes = [
    0, 9_999, 10_000, 10_099, 10_100, 12_380, 47_003, 99_999, 100_000, 128_450, 999_999,
    1_000_000, 1_099_999, 1_280_000, 5_033_974, 999_999_999, 1_000_000_000,
  ]
  const valeurs = bornes.flatMap((b) => [b - 1, b, b + 1]).filter((v) => v >= 0)
  // Park-Miller : produit < 2^53, aucun arrondi flottant.
  let x = 42
  for (let i = 0; i < 1_000; i++) {
    x = (x * 48_271) % 2_147_483_647
    valeurs.push(x % 2_000_000_001, x % 1_000_001)
  }
  return valeurs
}

describe('chiffreCourt : chiffres du bandeau latéral (D-S26)', () => {
  it('rend le nombre exact sous 10 000 (AC1)', () => {
    expect(chiffreCourt(0).court).toBe('0')
    expect(chiffreCourt(9_555).court).toBe(`9${FINE}555`)
    expect(chiffreCourt(9_999).court).toBe(`9${FINE}999`)
  })

  it.each([
    [10_000, `10${FINE}k`],
    [10_099, `10${FINE}k`],
    [10_100, `10,1${FINE}k`],
    [12_380, `12,3${FINE}k`],
    [47_003, `47${FINE}k`],
    [99_999, `99,9${FINE}k`],
    [100_000, `100${FINE}k`],
    [128_450, `128${FINE}k`],
    [999_999, `999${FINE}k`],
    [1_000_000, `1${FINE}M`],
    [1_099_999, `1${FINE}M`],
    [1_280_000, `1,2${FINE}M`],
    [5_033_974, `5${FINE}M`],
    [999_999_999, `999,9${FINE}M`],
    [1_000_000_000, `1${FINE}000${FINE}M`],
  ])('%i → %s, à l’octet près (AC2)', (n, attendu) => {
    expect(chiffreCourt(n).court).toBe(attendu)
  })

  it('ne gonfle jamais, et n’arrondit pas plus bas que le palier (AC3)', () => {
    for (const n of balayage()) {
      const relu = relire(chiffreCourt(n).court)
      expect(relu, `n = ${n}`).toBeLessThanOrEqual(n)
      expect(n - relu, `n = ${n}`).toBeLessThan(pasDuPalier(n))
    }
  })

  it('n’emploie que l’espace fine insécable, sans « ,0 » ni point (AC4)', () => {
    for (const n of balayage()) {
      const { court, exact } = chiffreCourt(n)
      for (const s of [court, exact]) {
        expect([' ', INSECABLE, '.'].filter((c) => s.includes(c)), `n = ${n}`).toEqual([])
        expect(s.endsWith(',0'), `n = ${n}`).toBe(false)
      }
    }
  })

  it('porte toujours la forme exacte, abrégée ou non (AC5)', () => {
    expect(chiffreCourt(12_380)).toEqual({ court: `12,3${FINE}k`, exact: `12${FINE}380` })
    expect(chiffreCourt(9_555)).toEqual({ court: `9${FINE}555`, exact: `9${FINE}555` })
    for (const n of balayage()) expect(chiffreCourt(n).exact).toBe(formatNumberFull(n))
  })

  it('n’abrège jamais un négatif et ne rend jamais « NaN » (AC6)', () => {
    expect(chiffreCourt(-12_380)).toEqual({ court: formatNumberFull(-12_380), exact: formatNumberFull(-12_380) })
    expect(chiffreCourt(Number.NaN)).toEqual({ court: '—', exact: '—' })
    expect(chiffreCourt(Number.POSITIVE_INFINITY)).toEqual({ court: '—', exact: '—' })
    expect(chiffreCourt(Number.NEGATIVE_INFINITY)).toEqual({ court: '—', exact: '—' })
  })
})

describe('dateCourte : dernière observation du bandeau latéral (D-S26)', () => {
  it.each([
    [2026, 7, '07/26', 'juillet 2026'],
    [2005, 12, '12/05', 'décembre 2005'],
    [2026, 8, '08/26', 'août 2026'],
    [2000, 1, '01/00', 'janvier 2000'],
    [2026, null, '2026', '2026'],
    [2026, 0, '2026', '2026'],
    [2026, 13, '2026', '2026'],
    [null, 7, '—', 'Aucune observation'],
    [null, null, '—', 'Aucune observation'],
  ])('(%s, %s) → %s, lu « %s » (AC7)', (annee, mois, court, exact) => {
    expect(dateCourte(annee, mois)).toEqual({ court, exact })
  })
})

describe('periodeCourte : période d’observation du bandeau latéral (backlog-bandeau-8, D8-3)', () => {
  it.each([
    [1998, 2025, '1998–2025', 'de 1998 à 2025'],
    [2025, 2025, '2025', '2025'],
    [null, 2025, '2025', '2025'],
    [1998, null, '1998', '1998'],
    [null, null, '—', "Pas d'observation"],
  ])('(%s, %s) → %s, lu « %s » (AC4)', (anMin, anMax, court, exact) => {
    expect(periodeCourte(anMin, anMax)).toEqual({ court, exact })
  })

  it('sépare les bornes par le tiret demi-cadratin de la carte d’aujourd’hui', () => {
    expect(periodeCourte(1998, 2025).court).toContain('\u2013')
  })
})

describe('formatPercent', () => {
  it('calcule un pourcentage avec une décimale', () => {
    expect(formatPercent(50, 200)).toBe('25.0%')
    expect(formatPercent(1, 3)).toBe('33.3%')
    expect(formatPercent(200, 200)).toBe('100.0%')
  })

  it('retourne 0.0% si value est 0', () => {
    expect(formatPercent(0, 100)).toBe('0.0%')
  })
})

describe('formatMonth', () => {
  it('retourne le nom court pour les mois valides', () => {
    expect(formatMonth(1)).toBe('Jan')
    // backlog-mobile-3 (D9, D10) : la source unique écrit « Juin », plus « Jun ».
    expect(formatMonth(6)).toBe('Juin')
    expect(formatMonth(8)).toBe('Août')
    expect(formatMonth(12)).toBe('Déc')
  })

  it('retourne "Mois N" pour un index hors plage', () => {
    expect(formatMonth(0)).toBe('Mois 0')
    expect(formatMonth(13)).toBe('Mois 13')
  })
})

describe('formatMonthLong', () => {
  it('retourne le nom long capitalisé pour les mois valides', () => {
    expect(formatMonthLong(1)).toBe('Janvier')
    expect(formatMonthLong(2)).toBe('Février')
    expect(formatMonthLong(8)).toBe('Août')
    expect(formatMonthLong(12)).toBe('Décembre')
  })

  it('retourne "Mois N" pour un index hors plage', () => {
    expect(formatMonthLong(0)).toBe('Mois 0')
    expect(formatMonthLong(13)).toBe('Mois 13')
  })
})

describe('getGroupColor', () => {
  it('retourne la couleur exacte pour les groupes connus', () => {
    expect(getGroupColor('Oiseaux')).toBe('#3B82F6')
    expect(getGroupColor('Mammifères')).toBe('#10B981')
    expect(getGroupColor('Insectes')).toBe('#EF4444')
    expect(getGroupColor('Plantes')).toBe('#84CC16')
  })

  it('retourne la couleur par défaut pour un groupe inconnu', () => {
    expect(getGroupColor('Inconnu')).toBe('#6B7280')
    expect(getGroupColor('')).toBe('#6B7280')
  })
})

describe('getStatutColor', () => {
  it('retourne la couleur exacte pour les statuts connus', () => {
    expect(getStatutColor('Critique')).toBe('#DC2626')
    expect(getStatutColor('En danger')).toBe('#EA580C')
    expect(getStatutColor('Vulnérable')).toBe('#D97706')
    expect(getStatutColor('Préoccupation mineure')).toBe('#16A34A')
  })

  it('retourne la couleur par défaut pour un statut inconnu', () => {
    expect(getStatutColor('Inconnu')).toBe('#6B7280')
  })
})

describe('formatTooltip', () => {
  it('combine label et valeur formatée', () => {
    expect(formatTooltip(500, 'Oiseaux')).toBe('Oiseaux: 500')
    expect(formatTooltip(1500, 'Insectes')).toBe('Insectes: 1.5k')
  })
})

describe('formatCoordinates', () => {
  it('formate les coordonnées à l\'origine (0, 0)', () => {
    const result = formatCoordinates(0, 0)
    expect(result).toContain('N')
    expect(result).toContain('E')
    expect(result).toMatch(/0°0'0\.0"N 0°0'0\.0"E/)
  })

  it('utilise S et W pour les coordonnées négatives', () => {
    const result = formatCoordinates(-90, -45)
    expect(result).toContain('S')
    expect(result).toContain('W')
  })

  it('retourne une chaîne avec le bon format degrés/minutes/secondes', () => {
    const result = formatCoordinates(2, 48)
    expect(result).toMatch(/\d+°\d+'[\d.]+"[NSEW] \d+°\d+'[\d.]+"[NSEW]/)
  })
})

describe('truncateText', () => {
  it('ne tronque pas si le texte est dans la limite', () => {
    expect(truncateText('Hello', 10)).toBe('Hello')
    expect(truncateText('Hello', 5)).toBe('Hello')
  })

  it('tronque et ajoute "..." si le texte dépasse la limite', () => {
    expect(truncateText('Hello World', 5)).toBe('Hello...')
    expect(truncateText('Bonjour le monde', 7)).toBe('Bonjour...')
  })
})

describe('formatArea', () => {
  it('retourne en km² à partir de 1 000 000 m²', () => {
    expect(formatArea(1000000)).toBe('1.0 km²')
    expect(formatArea(2500000)).toBe('2.5 km²')
  })

  it('retourne en hectares sous 1 000 000 m²', () => {
    expect(formatArea(10000)).toBe('1.0 ha')
    expect(formatArea(50000)).toBe('5.0 ha')
  })
})

describe('translateTaxonLabel : règnes (ex-`translateRegne`, retiré)', () => {
  it('traduit les règnes latins connus en français', () => {
    expect(translateTaxonLabel('Animalia')).toBe('Animaux')
    expect(translateTaxonLabel('Plantae')).toBe('Plantes')
    expect(translateTaxonLabel('Fungi')).toBe('Champignons')
    expect(translateTaxonLabel('Bacteria')).toBe('Bactéries')
    expect(translateTaxonLabel('Chromista')).toBe('Chromistes')
    expect(translateTaxonLabel('Protozoa')).toBe('Protozoaires')
  })

  it('retourne la valeur d\'origine pour un règne inconnu', () => {
    // 'Archaea' fait désormais partie du seed (→ 'Archées', Story 18-43) ; on teste
    // le fallback avec une valeur réellement absente du mapping.
    expect(translateTaxonLabel('Royaume-inconnu')).toBe('Royaume-inconnu')
    expect(translateTaxonLabel('')).toBe('')
  })
})

describe('translateTaxonLabel (Story 18-43)', () => {
  it('traduit un ordre supra connu en français', () => {
    expect(translateTaxonLabel('Insecta')).toBe('Insectes')
    expect(translateTaxonLabel('Odonata')).toBe('Odonates')
  })

  it('retombe en latin inchangé pour un taxon absent du mapping (jamais d\'invention)', () => {
    expect(translateTaxonLabel('Xyzidae')).toBe('Xyzidae')
    expect(translateTaxonLabel('')).toBe('')
  })
})

describe('TAXON_LABELS_FR (cohérence du module versionné)', () => {
  it('toutes les valeurs françaises sont non vides', () => {
    for (const [latin, fr] of Object.entries(TAXON_LABELS_FR)) {
      expect(fr, `valeur vide pour ${latin}`).toBeTruthy()
      expect(fr.trim()).not.toBe('')
    }
  })

  it("contient les 6 règnes historiques de l'ex-translateRegne (anti-régression migration)", () => {
    for (const regne of ['Animalia', 'Bacteria', 'Chromista', 'Fungi', 'Plantae', 'Protozoa']) {
      expect(TAXON_LABELS_FR[regne], `règne historique manquant : ${regne}`).toBeTruthy()
    }
  })
})
