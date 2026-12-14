// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-24 : garde de câblage des encres du SITE PUBLIC.
 *
 * Le noyau du thème calcule des encres lisibles sur le fond du `body` (`--color-accent-ink-site`,
 * `--color-primary-ink-site`, `--color-icon-ink-site`) et le texte à poser sur un aplat
 * (`--color-on-accent`, `--color-on-primary`). Elles ne servent à rien si un composant repeint son
 * texte ou ses icônes avec la couleur BRUTE du tenant : un accent jaune y rend un titre illisible,
 * sans erreur ni test rouge. Sous le thème par défaut, encre et couleur brute sont ÉGALES : seul ce
 * cliquet voit la régression.
 *
 * Quatre parties, sur `src/` hors admin (l'admin a sa garde, `themeEncreCablage.test.ts`) :
 *   · AC6, le cliquet : aucune couleur de texte, d'icône ou de trait ne lit `var(--color-accent)`,
 *     `var(--color-primary)` ou `var(--color-icon)`. Compte gelé à 0, valve `theme-encre-exempt:`
 *     à motif (celle de la story 08) ;
 *   · AC7, le texte sur aplat : aucun `text-white` (ni `color: 'white'`) sur un aplat accent ou
 *     primaire ; il lit la variable « on » ;
 *   · AC5, les classes CSS du site (dégradés de texte, `.text-icon-color`, champs) lisent les encres ;
 *   · anti-vide et anti-tautologie, comme les cliquets de la série.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ligneValvee, occurrences, type Fichier } from '@/test/valveAdminUi'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..')

/** La valve de la story 08, motif obligatoire. */
const VALVE_ENCRE = /theme-encre-exempt:\s*[\p{L}\d]/u

/** Mesuré le 2026-10-05 après la migration de la story : aucune couleur brute en texte. */
const PLAFOND = 0

const BRUTE = String.raw`var\(--color-(?:accent|primary|icon)\)`

/** Les formes interdites : texte, icône, trait. Une encre (`--color-accent-ink-site`) ne mord pas. */
const MOTIFS: Record<string, RegExp> = {
  // `style={{ color: 'var(--color-accent)' }}`, ternaire compris ; `iconColor` du registre des
  // statistiques ; soulignement d'un lien. `(?<![\w-])` : `border-color` ou `borderColor` ne mordent pas.
  STYLE_COLOR: new RegExp(String.raw`(?<![\w-])(?:color|iconColor|textDecorationColor):\s*[^,}\n]*${BRUTE}`, 'g'),
  // `e.currentTarget.style.color = 'var(--color-primary)'`
  AFFECTATION_COLOR: new RegExp(String.raw`\.color\s*=\s*['"]${BRUTE}['"]`, 'g'),
  // `color="var(--color-accent)"`, `stroke="var(--color-accent)"`
  ATTRIBUT: new RegExp(String.raw`\b(?:color|stroke|iconColor)=\{?['"]${BRUTE}['"]`, 'g'),
  // `text-(--color-accent)`, `text-[var(--color-accent)]`, survol et focus compris
  CLASSE_TEXTE: /\btext-(?:\(--color-(?:accent|primary|icon)\)|\[var\(--color-(?:accent|primary|icon)\)\])/g,
}

// ─── Le disque ───────────────────────────────────────────────────────────────

const HORS_SITE = ['src/app/admin', 'src/components/admin']

function fichiersSite(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      const rel = relative(RACINE, p).replace(/\\/g, '/')
      if (e.isDirectory()) {
        if (e.name === '__tests__' || e.name === 'test' || HORS_SITE.includes(rel)) continue
        parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ chemin: rel, contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src'))
  return out
}

const FICHIERS = fichiersSite()

const trouver = (fichiers: Fichier[]) =>
  Object.values(MOTIFS).flatMap((motif) => occurrences(fichiers, motif, VALVE_ENCRE))

const temoin = (contenu: string): Fichier[] => [{ chemin: 'temoin.tsx', contenu }]

// ─── AC6 ─────────────────────────────────────────────────────────────────────

describe('AC6 · encres du site : anti-vide', () => {
  it('scanne le site public, registre des statistiques compris, sans l’admin ni les tests', () => {
    const chemins = FICHIERS.map((f) => f.chemin)
    expect(chemins.length).toBeGreaterThan(200)
    expect(chemins).toContain('src/components/Sidebar.tsx')
    expect(chemins).toContain('src/lib/statsRegistry/taxonomie.ts')
    expect(chemins).toContain('src/app/territoire/[type]/[code]/TerritoirePageClient.tsx')
    expect(chemins.some((c) => c.includes('__tests__'))).toBe(false)
    expect(chemins.some((c) => c.startsWith('src/app/admin/') || c.startsWith('src/components/admin/'))).toBe(false)
  })

  it('le site lit bien les encres (la migration a eu lieu)', () => {
    const lecteurs = FICHIERS.filter((f) => f.contenu.includes('-ink-site'))
    expect(lecteurs.length).toBeGreaterThan(80)
  })
})

describe('AC6 · encres du site : anti-tautologie', () => {
  const MORD = [
    `<Icone style={{ color: 'var(--color-accent)' }} />`,
    `style={{ color: isActive ? 'var(--color-primary)' : 'var(--color-accent-ink-site)' }}`,
    `iconColor: 'var(--color-accent)',`,
    `<span style={{ color: 'var(--color-icon)' }}>`,
    `textDecorationColor: 'var(--color-accent)',`,
    `e.currentTarget.style.color = 'var(--color-primary)'`,
    `<Icon size={15} color="var(--color-accent)" />`,
    `<svg stroke="var(--color-accent)">`,
    `<Icon className="text-(--color-accent)" />`,
    `<p className="hover:text-[var(--color-primary)]">`,
  ]
  it.each(MORD)('mord : %s', (exemple) => {
    expect(trouver(temoin(exemple))).toHaveLength(1)
  })

  const EPARGNE = [
    `<Icone style={{ color: 'var(--color-accent-ink-site)' }} />`,
    `<svg stroke="var(--color-on-primary)">`,
    `<p className="text-(--color-primary-ink-site)">`,
    // Un aplat garde la couleur brute en FOND : c'est la frontière, pas une faute.
    `<button style={{ background: 'var(--color-accent)' }} className="text-(--color-on-accent)">`,
    `style={{ borderColor: 'var(--color-primary)' }}`,
    `className="border-[var(--color-accent)] bg-[var(--color-primary)]/8"`,
    `// avant : style={{ color: 'var(--color-accent)' }}`,
  ]
  it.each(EPARGNE)('épargne : %s', (exemple) => {
    expect(trouver(temoin(exemple))).toHaveLength(0)
  })

  it('la valve à motif épargne, sur la ligne ou dans le commentaire attenant', () => {
    const attenant = `// theme-encre-exempt: anneau de sélection, repère graphique\n<circle stroke="var(--color-accent)" />`
    expect(trouver(temoin(attenant))).toHaveLength(0)
  })

  it('une valve sans motif, ou la valve d’une autre garde, n’épargne pas', () => {
    expect(trouver(temoin(`<I style={{ color: 'var(--color-accent)' }} /> {/* theme-encre-exempt: */}`))).toHaveLength(1)
    expect(trouver(temoin(`<I style={{ color: 'var(--color-accent)' }} /> {/* admin-ui-exempt: raison */}`))).toHaveLength(1)
  })
})

describe('AC6 · encres du site : plafond', () => {
  it(`compte gelé à ${PLAFOND}, à la baisse seulement`, () => {
    const trouves = trouver(FICHIERS)
    expect(
      trouves.length,
      trouves.length > PLAFOND
        ? 'Un texte, une icône ou un trait du site public lit la couleur BRUTE du tenant : un accent ' +
            'jaune ou un primaire pastel le rendrait illisible. Lire l’encre du site ' +
            '(`var(--color-accent-ink-site)`, `var(--color-primary-ink-site)`, `var(--color-icon-ink-site)`) ; ' +
            'sur un aplat, la variable « on » (`--color-on-accent`). Exception justifiée : ' +
            '`theme-encre-exempt: <raison>`.\n' +
            trouves.map((t) => `  ${t}`).join('\n')
        : `Le compte est descendu à ${trouves.length} : rabaisser PLAFOND dans ce diff.`,
    ).toBe(PLAFOND)
  })
})

// ─── AC7 ─────────────────────────────────────────────────────────────────────

/** `text-white` seul (pas `hover:text-white`, pas `text-white/80`… si, `/80` aussi : c'est blanc). */
const TEXTE_BLANC = /(?<![\w:-])text-white(?![\w-])/

/**
 * Texte blanc posé sur un aplat accent ou primaire :
 *   · dans un même littéral de classes (`'bg-(--color-accent) text-white'`) ;
 *   · sur la balise d'un aplat en `style` (`background: 'var(--color-accent)'`), en remontant
 *     jusqu'au début de la balise ouvrante ;
 *   · en `style` sur la même ligne (`{ color: 'white', background: 'var(--color-accent)' }`).
 *
 * Même valve qu'AC6 (`theme-encre-exempt: <raison>`), sur la ligne du texte blanc ou dans son
 * commentaire attenant : un blanc voulu par le porteur malgré le contraste se déclare, il ne se
 * contourne pas.
 */
function blancSurAplat(fichiers: Fichier[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    const lignes = stripComments(f.contenu).split('\n')
    const signaler = (index: number, extrait: string) => {
      if (!ligneValvee(brutes, lignes, index, VALVE_ENCRE)) out.push(`${f.chemin}:${index + 1}  ${extrait.trim().slice(0, 90)}`)
    }
    lignes.forEach((l, i) => {
      for (const m of l.matchAll(/(['"`])([^'"`]*)\1/g)) {
        if (/\bbg-(?:\(--color-(?:accent|primary)\)|\[var\(--color-(?:accent|primary)\)\])(?![\w/-])/.test(m[2]) && TEXTE_BLANC.test(m[2])) {
          signaler(i, m[2])
        }
      }
      if (!/\bbackground(?:Color)?:\s*'var\(--color-(?:accent|primary)\)'/.test(l)) return
      if (/\bcolor:\s*'(?:white|#fff|#ffffff)'/i.test(l)) {
        signaler(i, l)
        return
      }
      for (let j = i; j >= Math.max(0, i - 8); j--) {
        if (TEXTE_BLANC.test(lignes[j])) {
          signaler(j, lignes[j])
          break
        }
        if (/^\s*<[A-Za-z]/.test(lignes[j])) break
      }
    })
  }
  return out
}

describe('AC7 · un aplat aux couleurs du tenant porte la variable « on », pas `text-white`', () => {
  it('anti-vide : le site lit les variables « on »', () => {
    const lecteurs = FICHIERS.filter((f) => /--color-on-(?:accent|primary)/.test(f.contenu))
    expect(lecteurs.length).toBeGreaterThan(20)
  })

  it('anti-tautologie : le détecteur voit les trois formes', () => {
    expect(blancSurAplat(temoin(`className="rounded bg-(--color-accent) text-white"`))).toHaveLength(1)
    expect(blancSurAplat(temoin(`className={x ? 'bg-[var(--color-primary)] text-white' : ''}`))).toHaveLength(1)
    expect(
      blancSurAplat(temoin(`<button\n  className="px-4 text-white"\n  style={{ backgroundColor: 'var(--color-accent)' }}\n>`)),
    ).toHaveLength(1)
    expect(blancSurAplat(temoin(`style={{ color: 'white', background: 'var(--color-accent)' }}`))).toHaveLength(1)
  })

  it('anti-tautologie : il épargne la variable « on », un autre aplat et le survol', () => {
    expect(blancSurAplat(temoin(`className="bg-(--color-accent) text-(--color-on-accent)"`))).toHaveLength(0)
    expect(blancSurAplat(temoin(`className="bg-gradient-primary text-white"`))).toHaveLength(0)
    expect(blancSurAplat(temoin(`className="bg-(--color-primary)/10 hover:text-white"`))).toHaveLength(0)
    expect(
      blancSurAplat(temoin(`<div className="text-white">\n<button\n  style={{ background: 'var(--color-accent)' }}\n>`)),
    ).toHaveLength(0)
  })

  it('la valve à motif épargne, sur la ligne ou dans le commentaire attenant', () => {
    expect(
      blancSurAplat(temoin(`// theme-encre-exempt: blanc voulu par le porteur\nconst c = 'bg-(--color-accent) text-white'`)),
    ).toHaveLength(0)
    expect(
      blancSurAplat(temoin(`const c = 'bg-(--color-accent) text-white' // theme-encre-exempt: blanc voulu`)),
    ).toHaveLength(0)
  })

  it('une valve sans motif, ou la valve d’une autre garde, n’épargne pas', () => {
    expect(blancSurAplat(temoin(`const c = 'bg-(--color-accent) text-white' // theme-encre-exempt:`))).toHaveLength(1)
    expect(blancSurAplat(temoin(`const c = 'bg-(--color-accent) text-white' // admin-ui-exempt: raison`))).toHaveLength(1)
  })

  it(`aucun texte blanc sur un aplat accent ou primaire (gelé à ${PLAFOND})`, () => {
    expect(blancSurAplat(FICHIERS)).toEqual([])
  })
})

// ─── AC5 ─────────────────────────────────────────────────────────────────────

describe('AC5 · les classes CSS du site lisent les encres', () => {
  const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8')

  /** Toutes les règles (hors `@media print`, qui rend la couleur au flux) d'un sélecteur. */
  const regles = (selecteur: string) => {
    const out: string[] = []
    let i = CSS.indexOf(`${selecteur} {`)
    while (i > -1) {
      out.push(CSS.slice(i, CSS.indexOf('}', i)))
      i = CSS.indexOf(`${selecteur} {`, i + 1)
    }
    expect(out.length, `${selecteur} introuvable dans globals.css`).toBeGreaterThan(0)
    return out.join('\n')
  }

  it.each(['.species-count-title', '.nav-button-label', '.data-label-unified', '.repr-zoom-ink-gradient'])(
    '%s peint son dégradé de texte avec les encres du site',
    (selecteur) => {
      expect(regles(selecteur)).toContain('linear-gradient(135deg, var(--color-accent-ink-site), var(--color-primary-ink-site))')
    },
  )

  it.each(['.text-icon-color', '.sidebar-select-style', '.input-commune', '.input-commune::placeholder', '.input-commune:focus'])(
    '%s écrit son texte avec une encre du site, jamais la couleur brute',
    (selecteur) => {
      const r = regles(selecteur)
      expect(r).toMatch(/(?<![\w-])color:\s*var\(--color-(?:accent|icon)-ink-site\)/)
      expect(r).not.toMatch(/(?<![\w-])color:\s*var\(--color-(?:accent|primary|icon)\)/)
    },
  )

  it('aucun autre dégradé découpé au texte ne lit les couleurs brutes', () => {
    const blocs = [...CSS.matchAll(/\{[^{}]*background-clip:\s*text[^{}]*\}/g)].map((m) => m[0])
    expect(blocs.length).toBeGreaterThan(4)
    const bruts = blocs.filter((b) => new RegExp(`linear-gradient\\(135deg, ${BRUTE}`).test(b))
    expect(bruts).toEqual([])
  })
})
