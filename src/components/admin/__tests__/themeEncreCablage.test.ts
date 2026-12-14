// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-08 : garde de câblage des encres dans l'admin.
 *
 * Le noyau du thème calcule des encres lisibles (`--color-accent-ink`, `--color-primary-ink`) et
 * le texte à poser sur un aplat (`--color-on-accent`, `--color-on-primary`). Elles ne servent à rien
 * si un écran repeint son texte ou ses icônes avec la couleur BRUTE du tenant : un accent jaune y
 * rend le titre illisible, sans erreur ni test rouge. Cette garde rend ce retour bruyant.
 *
 * Quatre parties :
 *   · AC8, le cliquet : aucune couleur de texte, d'icône ou de trait ne lit `var(--color-accent)`
 *     ou `var(--color-primary)` dans `src/app/admin` et `src/components/admin`. Compte gelé, à la
 *     baisse seulement ; valve `theme-encre-exempt: <motif>` ;
 *   · AC7, le survol : un aplat qui lit une variable « on » ne baisse pas son contraste au survol
 *     (pas de `hover:opacity-*`, pas de `hover:brightness-*`) ;
 *   · AC6, la portée du dégradé : `.text-gradient` lit les encres partout où l'admin rend (menu,
 *     login et changement de mot de passe compris), et seulement là ;
 *   · anti-vide et anti-tautologie, comme les cliquets de la série (`adminUiCliquet.test.ts`).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { occurrences, type Fichier } from '@/test/valveAdminUi'

const RACINE = join(__dirname, '..', '..', '..', '..')

/** La valve de cette garde, motif obligatoire. */
const VALVE_ENCRE = /theme-encre-exempt:\s*[\p{L}\d]/u

/** Mesuré le 2026-10-03 après la migration de la story : aucune couleur brute en texte. */
const PLAFOND = 0

const BRUTE = String.raw`var\(--color-(?:accent|primary)\)`

/** Les formes interdites : texte, icône, trait. Une encre (`--color-accent-ink`) ne mord pas. */
const MOTIFS: Record<string, RegExp> = {
  // `style={{ color: 'var(--color-accent)' }}`, ternaire compris.
  STYLE_COLOR: new RegExp(String.raw`\bcolor:\s*[^,}\n]*${BRUTE}`, 'g'),
  // `e.currentTarget.style.color = 'var(--color-primary)'`
  AFFECTATION_COLOR: new RegExp(String.raw`\.color\s*=\s*['"]${BRUTE}['"]`, 'g'),
  // `color="var(--color-accent)"`, `stroke="var(--color-accent)"`
  ATTRIBUT: new RegExp(String.raw`\b(?:color|stroke)=\{?['"]${BRUTE}['"]`, 'g'),
  // `text-(--color-accent)`, `text-[var(--color-accent)]`
  CLASSE_TEXTE: /\btext-(?:\(--color-(?:accent|primary)\)|\[var\(--color-(?:accent|primary)\)\])/g,
}

// ─── Le disque ───────────────────────────────────────────────────────────────

function fichiersAdmin(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue // les tests citent les motifs
        parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p), contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

const FICHIERS = fichiersAdmin()

const trouver = (fichiers: Fichier[]) =>
  Object.values(MOTIFS).flatMap((motif) => occurrences(fichiers, motif, VALVE_ENCRE))

const temoin = (contenu: string): Fichier[] => [{ chemin: 'temoin.tsx', contenu }]

// ─── AC8 ─────────────────────────────────────────────────────────────────────

describe('AC8 — garde des encres : anti-vide', () => {
  it('scanne les écrans de l’admin, kit compris, sans les tests', () => {
    const chemins = FICHIERS.map((f) => f.chemin.replace(/\\/g, '/'))
    expect(chemins.length).toBeGreaterThan(20)
    expect(chemins).toContain('src/components/admin/AdminSidebar.tsx')
    expect(chemins).toContain('src/app/admin/login/page.tsx')
    expect(chemins).toContain('src/components/admin/kit/teintes.ts')
    expect(chemins.some((c) => c.includes('__tests__'))).toBe(false)
  })
})

describe('AC8 — garde des encres : anti-tautologie', () => {
  const MORD = [
    `<Icone style={{ color: 'var(--color-accent)' }} />`,
    `style={{ color: isActive ? 'var(--color-primary)' : 'var(--color-accent-ink)' }}`,
    `e.currentTarget.style.color = 'var(--color-primary)'`,
    `<Icon size={15} color="var(--color-accent)" />`,
    `<svg stroke="var(--color-accent)">`,
    `<Icon className="text-(--color-accent)" />`,
    `<p className="text-[var(--color-primary)]">`,
  ]
  it.each(MORD)('mord : %s', (exemple) => {
    expect(trouver(temoin(exemple))).toHaveLength(1)
  })

  const EPARGNE = [
    `<Icone style={{ color: 'var(--color-accent-ink)' }} />`,
    `<svg stroke="var(--color-on-primary)">`,
    `<p className="text-(--color-primary-ink)">`,
    // Un aplat garde la couleur brute en FOND : c'est la frontière, pas une faute.
    `<button style={{ background: 'var(--color-accent)' }} className="text-(--color-on-accent)">`,
    `style={{ borderColor: 'var(--color-primary-ink)' }}`,
    `// avant : style={{ color: 'var(--color-accent)' }}`,
  ]
  it.each(EPARGNE)('épargne : %s', (exemple) => {
    expect(trouver(temoin(exemple))).toHaveLength(0)
  })

  it('la valve à motif épargne, sur la ligne ou dans le commentaire attenant', () => {
    const ligne = `<Icone style={{ color: 'var(--color-accent)' }} /> {/* theme-encre-exempt: aperçu public */}`
    expect(trouver(temoin(ligne))).toHaveLength(0)
    const attenant = `// theme-encre-exempt: aperçu du site public\n<Icone style={{ color: 'var(--color-accent)' }} />`
    expect(trouver(temoin(attenant))).toHaveLength(0)
  })

  it('une valve sans motif, ou la valve d’une autre garde, n’épargne pas', () => {
    expect(trouver(temoin(`<I style={{ color: 'var(--color-accent)' }} /> {/* theme-encre-exempt: */}`))).toHaveLength(1)
    expect(trouver(temoin(`<I style={{ color: 'var(--color-accent)' }} /> {/* admin-ui-exempt: raison */}`))).toHaveLength(1)
  })
})

describe('AC8 — garde des encres : plafond', () => {
  it(`compte gelé à ${PLAFOND}, à la baisse seulement`, () => {
    const trouves = trouver(FICHIERS)
    expect(
      trouves.length,
      trouves.length > PLAFOND
        ? 'Un texte, une icône ou un trait de l’admin lit la couleur BRUTE du tenant : un accent jaune ' +
            'ou un primaire pastel le rendrait illisible. Lire l’encre (`var(--color-accent-ink)`, ' +
            '`var(--color-primary-ink)`) ; sur un aplat, la variable « on » (`--color-on-accent`). ' +
            'Exception justifiée : `theme-encre-exempt: <raison>`.\n' +
            trouves.map((t) => `  ${t}`).join('\n')
        : `Le compte est descendu à ${trouves.length} : rabaisser PLAFOND dans ce diff.`,
    ).toBe(PLAFOND)
  })
})

// ─── AC7 ─────────────────────────────────────────────────────────────────────

/** Les chaînes de classes (littéral ou gabarit) qui posent une variable « on ». */
function classesSurAplat(fichiers: Fichier[]): { chemin: string; classes: string }[] {
  const out: { chemin: string; classes: string }[] = []
  for (const f of fichiers) {
    for (const m of f.contenu.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      const classes = m[1] ?? m[2] ?? ''
      if (/--color-on-(?:accent|primary)/.test(classes)) out.push({ chemin: f.chemin, classes })
    }
  }
  return out
}

describe('AC7 — un aplat qui lit une variable « on » garde son contraste au survol', () => {
  const aplats = classesSurAplat(FICHIERS)

  it('anti-vide : les aplats de l’admin lisent les variables « on »', () => {
    // Boutons Enregistrer, pastille de filtre, liens « Voir en direct »…
    // ⚠️ Plancher ANTI-VIDE, pas un cliquet : les stories 13a à 13c retirent les boutons
    // « Enregistrer » des pages au profit de la barre, longtemps peinte aux couleurs produit. Story
    // backlog-admin-13b : 20 restants, plancher abaissé à 10 ; il dit seulement que le scan voit
    // encore des aplats. Depuis le 2026-10-20, l'« Enregistrer » de la barre est lui-même un aplat
    // d'accent à texte `--color-on-accent` : cette règle le couvre.
    expect(aplats.length).toBeGreaterThan(10)
  })

  it('aucun `hover:opacity-*` ni `hover:brightness-*` (un fond composé à 90 % tombe à 3,90:1)', () => {
    const fautifs = aplats.filter(({ classes }) => /\bhover:(?:opacity|brightness)-/.test(classes))
    expect(fautifs.map((f) => `${f.chemin}: ${f.classes.replace(/\s+/g, ' ').trim()}`)).toEqual([])
  })

  it('aucun `text-white` à côté d’une variable « on »', () => {
    const fautifs = aplats.filter(({ classes }) => /(?<![\w-])text-white\b(?!\/)/.test(classes.replace(/'text-white'/g, '')))
    expect(fautifs.map((f) => f.chemin)).toEqual([])
  })

  it('anti-tautologie : le détecteur voit un survol par opacité', () => {
    const t = temoin('<button className="py-2 text-(--color-on-accent) hover:opacity-90">')
    expect(classesSurAplat(t)).toHaveLength(1)
    expect(/\bhover:(?:opacity|brightness)-/.test(classesSurAplat(t)[0].classes)).toBe(true)
  })
})

// ─── AC6 ─────────────────────────────────────────────────────────────────────

describe('AC6 — `.text-gradient` lit les encres partout où l’admin rend, et seulement là', () => {
  const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8')
  const LAYOUT = readFileSync(join(RACINE, 'src/app/admin/layout.tsx'), 'utf8')

  /** Sélecteur de la portée des encres (story 08), exclusion de l'aperçu (story 25). */
  const PORTEE = '.admin-encres .text-gradient:not([data-apercu-site] *)'

  const regle = (selecteur: string) => {
    const i = CSS.indexOf(`${selecteur} {`)
    expect(i, `${selecteur} introuvable dans globals.css`).toBeGreaterThan(-1)
    return CSS.slice(i, CSS.indexOf('}', i))
  }

  // Story backlog-admin-24 : hors de l'admin, le repli lit les encres du SITE (fond du `body` à
  // 3:1), égales aux couleurs brutes sous le thème par défaut.
  it('hors de l’admin, le dégradé lit les encres du site public', () => {
    expect(regle('.text-gradient')).toContain(
      'linear-gradient(135deg, var(--degrade-debut, var(--color-accent-ink-site)), var(--degrade-fin, var(--color-primary-ink-site)))',
    )
  })

  it('la portée `.admin-encres` branche les deux extrémités sur les encres', () => {
    const r = regle(PORTEE)
    expect(r).toMatch(/--degrade-debut:\s*var\(--color-accent-ink\)/)
    expect(r).toMatch(/--degrade-fin:\s*var\(--color-primary-ink\)/)
  })

  // Story backlog-admin-25 (AC6) : l'aperçu du site public de la page Couleurs peint les couleurs
  // BRUTES du brouillon. Une variable posée sur l'enveloppe s'hériterait jusque dans l'aperçu,
  // quelle que soit l'exclusion : la portée se pose donc sur l'élément lecteur, et l'exclut.
  it('la portée se pose sur chaque `.text-gradient`, jamais sur l’enveloppe, et exclut l’aperçu', () => {
    expect(PORTEE).toContain(':not([data-apercu-site] *)')
    expect(CSS).not.toMatch(/\.admin-encres\s*\{/)
    const declarants = [...CSS.matchAll(/([^{}]+)\{[^}]*--degrade-debut\s*:/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim())
    expect(declarants).toEqual([PORTEE])
  })

  it('aucune autre règle ne pose `--degrade-*` (la portée est la seule porte)', () => {
    const poses = [...CSS.matchAll(/--degrade-(?:debut|fin)\s*:/g)]
    expect(poses).toHaveLength(2)
  })

  it('chaque rendu du layout admin est enveloppé : menu, login, change-password, bac à sable', () => {
    const corps = LAYOUT.slice(LAYOUT.indexOf('export default async function AdminLayout'))
    const retours = [...corps.matchAll(/\breturn\s*\(?\s*(<[^\n]*)/g)].map((m) => m[1])
    // Quatre retours nus (login, change-password ×2, sans session) + le shell complet.
    expect(retours.length).toBeGreaterThanOrEqual(5)
    for (const r of retours) expect(r, `retour non enveloppé : ${r}`).toMatch(/^<EncresAdmin>/)
    expect(LAYOUT).toMatch(/className="admin-encres contents"/)
  })
})
