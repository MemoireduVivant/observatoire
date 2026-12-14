// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * Test-garde « la modale de partage est world-agnostic » (story 14-2a c5, ÉTENDU par 14-3 c5).
 *
 * Fossilise l'AC central du DoD §8ter :
 *   grep -nE "useAppStore|urlUtils|territoireConfig" <tronc + onglets> = VIDE
 *
 * Pourquoi un test sur le TEXTE des fichiers plutôt que sur le comportement : l'invariant protégé
 * est architectural, pas fonctionnel. La modale peut parfaitement fonctionner tout en réimportant
 * le store — et c'est précisément la régression qu'on veut interdire, car elle re-couplerait la
 * modale au monde territoire et casserait le branchement fiche. La lecture d'état, la fabrication
 * d'URL et la résolution de config appartiennent à l'adaptateur de surface (ShareContext.tsx /
 * ficheShareWorld.ts).
 *
 * ⚠️ CE QUE 14-3 CHANGE (AC12). Jusqu'ici la garde ne couvrait QUE le tronc, et les onglets
 * gardaient leur couplage store (« défork = 14-3 »). Elle était donc vraie à la lettre et FAUSSE
 * en pratique : `PartageRapideTab` importait le générateur d'URL territoire et fabriquait des
 * liens `/territoire/{type}/{code}` sous un world de fiche, sans que rien ne devienne rouge
 * (deferred `:2033`). Le défork ayant supprimé les deux onglets couplés, c'est le PREMIER moment
 * où ce grep peut être vrai pour la modale entière — d'où l'extension aux onglets ci-dessous.
 *
 * Si ce test casse : ne pas assouplir le motif ni retirer un fichier de la liste — déplacer le
 * couplage dans l'adaptateur et l'exposer via le ShareWorld.
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const EXPORT_DIR = join(HERE, '..')
const PARTAGER_DIR = join(EXPORT_DIR, 'partager')

/** Fichiers gardés : le tronc + tout ce qu'il monte comme onglet. */
const GUARDED: { label: string; path: string }[] = [
  { label: 'ShareExportModal.tsx (tronc)', path: join(EXPORT_DIR, 'ShareExportModal.tsx') },
  { label: 'PartagerTab.tsx (onglet)', path: join(EXPORT_DIR, 'PartagerTab.tsx') },
  { label: 'DonneesTab.tsx (onglet)', path: join(EXPORT_DIR, 'DonneesTab.tsx') },
  // Étages de l'onglet Partager — énumérés dynamiquement : un étage ajouté demain est gardé
  // d'office, sans qu'on ait à y penser (c'est le mode d'échec de ce genre de liste).
  ...readdirSync(PARTAGER_DIR)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => ({ label: `partager/${f} (étage)`, path: join(PARTAGER_DIR, f) })),
]

// Modules qu'aucun fichier gardé ne doit nommer — ni import de valeur, ni import de type, ni
// mention. La stricture va jusqu'au commentaire : c'est volontaire (voir la portée ci-dessous),
// et les fichiers gardés emploient donc des périphrases quand ils évoquent ces modules.
//
// Portée réelle, à ne pas surestimer :
// - C'est un grep textuel. Il fossilise la LETTRE de l'AC (qui est littéralement un grep), pas une
//   frontière d'abstraction vérifiée.
// - Le tronc dépend encore du module d'URL EN TYPE, via le ré-export `shareWorld.ts` :
//   `import type { ShareLinkOptions } from '@/components/share/shareWorld'`. La garde ne le voit
//   pas, et c'est assumé — le type est inerte au runtime.
// - Un baril ré-exportant le store sous un autre nom passerait aussi. La garde est un rappel
//   efficace contre la régression distraite, pas une preuve de découplage.
const FORBIDDEN = ['useAppStore', 'urlUtils', 'territoireConfig'] as const

describe('Modale de partage — world-agnostic (garde 14-2a, étendue aux onglets par 14-3)', () => {
  it('la liste des fichiers gardés n’est pas vide (la garde ne passe pas à vide)', () => {
    // Sans ce contrôle, renommer `partager/` ferait passer la garde en ne testant plus rien.
    expect(GUARDED.length).toBeGreaterThanOrEqual(4)
    expect(GUARDED.some((g) => g.label.startsWith('partager/'))).toBe(true)
  })

  describe.each(GUARDED)('$label', ({ path }) => {
    const source = readFileSync(path, 'utf-8')

    it.each(FORBIDDEN)('ne référence jamais « %s »', (token) => {
      const hits = source
        .split('\n')
        .map((line, i) => ({ line: line.trim(), n: i + 1 }))
        .filter(({ line }) => line.includes(token))

      expect(
        hits,
        `${path} doit rester world-agnostic : « ${token} » trouvé ligne(s) ` +
          `${hits.map((h) => h.n).join(', ')}. Déplacer ce couplage dans l'adaptateur de surface ` +
          `(src/components/share/ShareContext.tsx) et l'exposer via le ShareWorld.`
      ).toEqual([])
    })
  })

  it('le tronc consomme bien son monde par injection (useShareWorld)', () => {
    expect(readFileSync(join(EXPORT_DIR, 'ShareExportModal.tsx'), 'utf-8')).toContain('useShareWorld')
  })

  it('les onglets consomment eux aussi le world (et non des props territoire)', () => {
    expect(readFileSync(join(EXPORT_DIR, 'PartagerTab.tsx'), 'utf-8')).toContain('useShareWorld')
    expect(readFileSync(join(EXPORT_DIR, 'DonneesTab.tsx'), 'utf-8')).toContain('useShareWorld')
  })
})
