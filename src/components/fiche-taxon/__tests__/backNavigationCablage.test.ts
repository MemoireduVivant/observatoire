// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-retour-fiche-monde-intrinseque` — AC-T3.2, garde STATIQUE du câblage.
 *
 * ⭐ **Pourquoi une analyse de source et pas un rendu** (patron
 * `maxZoomCablage2615.test.ts`, `dbSchema.noHardcodedSchema.test.ts`). Ce que l'AC
 * promet est une propriété du DÉPÔT — « il n'existe plus qu'UN chemin de calcul pour
 * la décision de retour » — pas d'un rendu particulier. Un test de rendu vérifie la
 * VALEUR du jour ; il resterait vert le jour où quelqu'un recalcule un libellé sur
 * place « juste pour ce cas-là », et c'est exactement comme ça que S2 est né : deux
 * chemins (`backHref = fromHref ?? '/territoires'` et `deriveBackLabel(fromHref)`)
 * ont divergé sur `?from=/especes`, en production, sans un test rouge.
 *
 * Le seul verrou possible est donc l'ABSENCE des littéraux dans les composants.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const FICHES = path.resolve(__dirname, '..')
const SOURCES = {
  'FicheEspeceContent.tsx': fs.readFileSync(path.join(FICHES, 'FicheEspeceContent.tsx'), 'utf8'),
  'FicheTaxonSupraContent.tsx': fs.readFileSync(path.join(FICHES, 'FicheTaxonSupraContent.tsx'), 'utf8'),
}

/** Lignes de CODE — un commentaire a le droit de citer ce qu'il interdit. */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l)).join('\n')

describe('AC-T3.2 — les composants ne décident plus rien du retour', () => {
  Object.entries(SOURCES).forEach(([nom, src]) => {
    const code = codeDe(src)

    it(`${nom} — appelle \`resolveBack\` du résolveur unique`, () => {
      expect(code).toMatch(/from\s+['"]@\/lib\/backNavigation['"]/)
      expect(code).toMatch(/\bresolveBack\s*\(/)
    })

    it(`⛔ ${nom} — aucun littéral « Retour », « /territoires » ni « /especes » en dur`, () => {
      // Rouge immédiat sur `FicheEspeceContent.tsx:100-101` avant cette story.
      expect(code).not.toMatch(/['"`]Retour/)
      expect(code).not.toMatch(/['"`]\/territoires\b/)
      expect(code).not.toMatch(/['"`]\/especes\b/)
    })

    it(`⛔ ${nom} — ne dérive plus href et label séparément (D3)`, () => {
      // `deriveBackLabel` était le SECOND chemin de calcul. Il n'existe plus, et
      // aucun `?? '/...'` ne doit reconstruire un repli local.
      expect(code).not.toMatch(/\bderiveBackLabel\b/)
      expect(code).not.toMatch(/fromHref\s*\?\?/)
    })

    it(`${nom} — passe l'OBJET ENTIER au bouton, jamais deux champs recomposés`, () => {
      // Forme attendue : `const retour = resolveBack(...)` puis
      // `<FicheTeteRetour href={retour.href} label={retour.label} />`. Ce qui est
      // interdit, c'est qu'un `href` rencontre un `label` d'une autre branche : on
      // vérifie qu'aucun `??` ne sépare les deux champs au point de rendu.
      expect(code).not.toMatch(/href=\{[^}]*\?\?[^}]*\}/)
      expect(code).not.toMatch(/label=\{[^}]*\?\?[^}]*\}/)
    })
  })

  it('la garde ne mesure pas du vide (auto-contrôle)', () => {
    // Si un fichier était renommé, tout ce qui précède passerait sur une chaîne vide.
    Object.entries(SOURCES).forEach(([nom, src]) => {
      expect(src.length, nom).toBeGreaterThan(1000)
      // mobile-4 (T7) : le lien retour s'appelle `FicheTeteRetour` (ex-`BackButtonCard`).
      expect(codeDe(src), nom).toMatch(/<FicheTeteRetour\b/)
    })
  })
})
