// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE DE CÂBLAGE : toute feuille plein écran commence par `EnteteFeuille` (story
 * backlog-smartphone-2, D7, P5-1).
 *
 * Le défaut qu'elle empêche ne fait rougir aucun autre test : une feuille plein écran neuve qui
 * pose son propre bouton « Fermer » en dégradé, seul sur sa ligne, au-dessus d'une carte qui
 * répète son titre, marche parfaitement. Elle est juste celle dont la suppression a été demandée
 * le 2026-10-07, et le visiteur cherche de nouveau la sortie d'un écran à l'autre.
 *
 * ## Ce qu'est une « surface plein écran » ici
 *
 * Une chaîne littérale de classes qui contient `fixed inset-0` **et** `flex-col`, une fois les
 * commentaires retirés (`stripComments`). Les modales centrées, la feuille basse de Partager et
 * les visionneuses centrées (`PhotoLightbox`) n'ont pas `flex-col` et ne sont pas visées. La liste
 * est AUTO-DÉCOUVERTE (patron de `attributionGeoCablage.test.ts`) : une feuille neuve entre dans
 * la garde sans que personne ne pense à l'y inscrire.
 *
 * - **R1** : un fichier qui rend une surface plein écran importe ET rend `EnteteFeuille` ou
 *   `BoutonFermerFeuille`, ou porte la valve `entete-feuille-exempt: <raison>` (raison non vide).
 * - **R2** : aucun de ces fichiers ne contient un `<button` en `bg-gradient-primary` dont le texte
 *   est « Fermer ».
 * - **R3** : `Sidebar.tsx` (le X du menu Territoire, D2) importe `BoutonFermerFeuille`.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '../..')

/** ⚠️ `[ \t]` et pas `\s` : la raison est sur la MÊME ligne, jamais le premier mot de la suivante. */
const VALVE = /entete-feuille-exempt[ \t]*:[ \t]*\S+/

function fichiersTsx(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__' || nom === 'node_modules') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTsx(chemin))
    else if (/\.tsx$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

/** Vrai si une chaîne littérale du code (commentaires retirés) porte `fixed inset-0` et `flex-col`. */
export function rendSurfacePleinEcran(source: string): boolean {
  const code = stripComments(source)
  const litteraux = code.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? []
  return litteraux.some((l) => /\bfixed inset-0\b/.test(l) && /(^|[\s"'`])flex-col([\s"'`]|$)/.test(l))
}

/** R1 : le fichier importe ET rend l'en-tête partagé, ou porte une valve nommée. */
export function respecteR1(source: string): boolean {
  if (VALVE.test(source)) return true
  const code = stripComments(source)
  return /from\s+['"][^'"]*ui\/EnteteFeuille['"]/.test(code) && /<(EnteteFeuille|BoutonFermerFeuille)\b/.test(code)
}

/**
 * Fin de la balise ouvrante qui commence à `debut` : le premier `>` hors accolades JSX et hors
 * chaînes. ⚠️ Un `[^>]*` naïf s'arrête au `>` de `onClick={() => …}` et ne voit jamais la classe.
 */
function finBaliseOuvrante(code: string, debut: number): number {
  let profondeur = 0
  let quote: string | null = null
  for (let i = debut; i < code.length; i++) {
    const c = code[i]
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'" || c === '`') quote = c
    else if (c === '{') profondeur++
    else if (c === '}') profondeur--
    else if (c === '>' && profondeur === 0) return i
  }
  return -1
}

/** R2 : les `<button>` en dégradé dont le texte visible est « Fermer ». */
export function boutonsFermerEnDegrade(source: string): string[] {
  const code = stripComments(source)
  const coupables: string[] = []
  for (const m of code.matchAll(/<button\b/g)) {
    const debut = m.index!
    const fin = finBaliseOuvrante(code, debut)
    if (fin === -1) continue
    const ouvrant = code.slice(debut, fin)
    if (!/\bbg-gradient-primary\b/.test(ouvrant)) continue
    const fermeture = code.indexOf('</button>', fin)
    if (fermeture === -1) continue
    const contenu = code.slice(fin + 1, fermeture)
    const texte = contenu
      .replace(/<[^>]*>/g, ' ')
      .replace(/\{[^{}]*\}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (texte === 'Fermer') coupables.push(ouvrant.replace(/\s+/g, ' ').slice(0, 120))
  }
  return coupables
}

const surfaces = fichiersTsx(SRC)
  .map((f) => ({ rel: path.relative(SRC, f), source: readFileSync(f, 'utf8') }))
  .filter((f) => rendSurfacePleinEcran(f.source))

describe('backlog-smartphone-2 · toute feuille plein écran commence par EnteteFeuille', () => {
  it('la découverte trouve les surfaces connues (sinon la garde ne garde rien)', () => {
    const trouvees = surfaces.map((s) => s.rel)
    for (const attendu of [
      // Story backlog-bandeau-7 (D7-1) : le menu des deux accueils est le dialogue du menu de la
      // page ; la surface plein écran est découverte dans `MenuPage.tsx`, plus dans l'accueil.
      'components/navigation/MenuPage.tsx',
      'app/especes/EspecesPageClient.tsx',
      'components/filters/FilterSheet.tsx',
      'components/navigation/SectionTOC.tsx',
      'components/export/ChartFullscreenDialog.tsx',
      // backlog-smartphone-3 (AC8) : la feuille plein écran de Partager, sans valve.
      'components/export/ShareExportModal.tsx',
    ]) {
      expect(trouvees, `${attendu} n'est plus détectée comme surface plein écran`).toContain(attendu)
    }
  })

  it('R1 : chaque surface importe et rend EnteteFeuille / BoutonFermerFeuille, ou porte une valve nommée', () => {
    const coupables = surfaces.filter((s) => !respecteR1(s.source)).map((s) => s.rel)
    expect(
      coupables,
      'Une feuille plein écran sans l’en-tête partagé : titre à gauche, X rond de 44 px à droite ' +
        '(P5-1, `src/components/ui/EnteteFeuille.tsx`). Le rendre, ou poser ' +
        '`entete-feuille-exempt: <raison>` si la surface n’est pas une feuille (visionneuse…).\n' +
        coupables.join('\n'),
    ).toEqual([])
  })

  it('R2 : aucun bouton « Fermer » en dégradé dans un fichier de feuille plein écran', () => {
    const coupables = surfaces.flatMap((s) => boutonsFermerEnDegrade(s.source).map((b) => `${s.rel} : ${b}`))
    expect(
      coupables,
      'Un bouton « Fermer » en dégradé sur sa ligne : c’est ce que P5-1 remplace par le X de ' +
        `l’en-tête (\`EnteteFeuille\`).\n${coupables.join('\n')}`,
    ).toEqual([])
  })

  // Story backlog-bandeau-7 (D7-6) : R3 gardait le X du menu Territoire, posé dans la carte
  // « Territoires » de la `Sidebar` (backlog-smartphone-2, D2). Le menu est devenu le dialogue du
  // menu de la page, dont l'en-tête porte le X : la garde prouve désormais qu'il n'y en a qu'un.
  it('R3 : le menu Territoire est le dialogue partagé, et la Sidebar ne rend plus de second X', () => {
    const accueil = stripComments(readFileSync(path.join(SRC, 'app/HomePageClient.tsx'), 'utf8'))
    expect(accueil).toMatch(/<DialogueMenu\b[^>]*\bid="mobile-menu-panel"/)
    const sidebar = stripComments(readFileSync(path.join(SRC, 'components/Sidebar.tsx'), 'utf8'))
    expect(sidebar).not.toMatch(/<BoutonFermerFeuille\b/)
  })
})

describe('backlog-smartphone-2 · témoins anti-tautologie de la garde', () => {
  it('R2 rougit sur l’ancien en-tête du tiroir Espèce', () => {
    const ancien = `
      <div className="fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)]">
        <div className="shrink-0 flex justify-end p-3">
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="min-h-11 flex items-center gap-2 px-4 py-2 rounded-lg transition-all hover:shadow-lg text-white text-sm font-medium bg-gradient-primary"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            Fermer
          </button>
        </div>
      </div>`
    expect(rendSurfacePleinEcran(ancien)).toBe(true)
    expect(boutonsFermerEnDegrade(ancien)).toHaveLength(1)
  })

  it('R2 ne rougit pas sur un bouton en dégradé au libellé différent (« Terminé »)', () => {
    const pied = '<button className="rounded-full bg-gradient-primary px-5">Terminé</button>'
    expect(boutonsFermerEnDegrade(pied)).toEqual([])
  })

  it('R1 rougit sur une feuille factice sans import ni valve', () => {
    const factice = `export default function F() { return <div className="fixed inset-0 flex flex-col">x</div> }`
    expect(rendSurfacePleinEcran(factice)).toBe(true)
    expect(respecteR1(factice)).toBe(false)
  })

  it('R1 : une valve sans raison ne passe pas ; un import sans rendu non plus', () => {
    const sansRaison = `// entete-feuille-exempt:\nconst c = "fixed inset-0 flex flex-col"`
    expect(respecteR1(sansRaison)).toBe(false)
    const importSeul = `import EnteteFeuille from '@/components/ui/EnteteFeuille'\nconst c = "fixed inset-0 flex flex-col"`
    expect(respecteR1(importSeul)).toBe(false)
  })

  it('une surface citée seulement en commentaire n’est pas une surface', () => {
    expect(rendSurfacePleinEcran('// "fixed inset-0 flex flex-col"\nconst a = 1')).toBe(false)
  })
})
