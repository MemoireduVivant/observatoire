// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique — l'échelle de gris de l'admin doit rester LISIBLE et COMPLÈTE.
 *
 * L'échelle Tailwind est conçue pour un fond sombre ; `.admin-content` est clair. Chaque
 * échelon `text-gray-N` employé par un écran admin doit donc être réécrit dans `globals.css`.
 *
 * ⚠️ **Ce test existe parce que l'échec est MUET.** Pendant longtemps l'échelle ne couvrait que
 * 200/400/500 : `text-gray-100` et `text-gray-300` restaient à leur valeur Tailwind et rendaient
 * du texte quasi blanc sur crème (/admin/analytics : phrase copiable, chiffres KPI, `<summary>`).
 * Rien ne cassait, aucun test ne regardait, la page se rendait « normalement ». Un test de rendu
 * n'aurait rien vu non plus : jsdom ne calcule pas la cascade CSS d'une feuille importée.
 *
 * Deux promesses verrouillées ici :
 *   1. tout échelon UTILISÉ dans l'admin est REMAPPÉ (y compris ses variantes `hover:`) ;
 *   2. chaque valeur remappée tient WCAG AA (≥ 4,5:1) et l'échelle reste ordonnée.
 */

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..')
const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8')

/**
 * Fond de référence : card admin (blanc 48 %→22 %) posée sur le `body` #f3f4f6. C'est le pire
 * cas réaliste — les blobs décoratifs ne font qu'assombrir le fond, donc qu'augmenter le ratio.
 */
const FOND = '#f7f7f6'

/** Seuil WCAG 2.1 AA pour du texte de taille normale. */
const SEUIL_AA = 4.5

// ─── Contraste WCAG ──────────────────────────────────────────────────────────

function canalLineaire(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) throw new Error(`Couleur illisible : ${hex}`)
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(canalLineaire)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)]
  const [clair, fonce] = la > lb ? [la, lb] : [lb, la]
  return (clair + 0.05) / (fonce + 0.05)
}

// ─── Lecture des remaps ──────────────────────────────────────────────────────

/**
 * Palette grise Tailwind par défaut — le projet ne la redéfinit pas dans son `@theme`, donc
 * c'est bien elle qui s'applique quand aucun remap n'existe. Sert de couleur EFFECTIVE de
 * repli : les échelons foncés (600+) sont nativement lisibles sur fond clair et n'ont
 * légitimement aucun remap.
 */
const TAILWIND_GRAY: Record<number, string> = {
  50: '#f9fafb', 100: '#f3f4f6', 200: '#e5e7eb', 300: '#d1d5db', 400: '#9ca3af',
  500: '#6b7280', 600: '#4b5563', 700: '#374151', 800: '#1f2937', 900: '#111827',
}

/**
 * Nettoie une valeur capturée dans le CSS : `#5b6472 !important` doit rendre `#5b6472`.
 *
 * ⚠️ Sans ça, `luminance()` throw « Couleur illisible » DEPUIS L'INTÉRIEUR d'un `.filter()` :
 * la garde meurt au lieu de rendre son verdict, et le message n'indique ni l'échelon ni le
 * contraste. Le même fichier CSS emploie déjà `!important` quelques lignes plus bas.
 */
function valeurNue(v: string): string {
  return v.replace(/!important/i, '').trim()
}

/** Couleur déclarée par `.admin-content .text-gray-{n} { color: … }`, ou `null`. */
function remapDe(n: number): string | null {
  const re = new RegExp(`\\.admin-content\\s+\\.text-gray-${n}\\s*\\{[^}]*color:\\s*([^;}]+)`, 'i')
  const brut = re.exec(CSS)?.[1]
  return brut ? valeurNue(brut) : null
}

/** Couleur réellement peinte pour `text-gray-{n}` dans l'admin : le remap, sinon Tailwind. */
function couleurEffective(n: number): string | null {
  return remapDe(n) ?? TAILWIND_GRAY[n] ?? null
}

/** Couleur déclarée par `.admin-content .hover\:text-gray-{n}:hover`, ou `null`. */
function remapHoverDe(n: number): string | null {
  const re = new RegExp(
    `\\.admin-content\\s+\\.hover\\\\:text-gray-${n}:hover\\s*\\{[^}]*color:\\s*([^;}]+)`,
    'i',
  )
  const brut = re.exec(CSS)?.[1]
  return brut ? valeurNue(brut) : null
}

/**
 * Écrans admin rendus HORS du conteneur `.admin-content`, donc **hors de portée des remaps**.
 *
 * ⚠️ Le périmètre du FICHIER SCANNÉ et celui du SÉLECTEUR CSS ne sont pas le même ensemble,
 * et les confondre faisait mentir la garde dans le sens le plus coûteux : elle déclarait
 * lisible un `text-gray-400` de `/admin/change-password` (mesuré **2,29:1**, échec AA franc)
 * parce qu'elle lisait le remap `#4b5563` — remap qui ne s'applique jamais là.
 * `src/app/admin/layout.tsx` rend en effet `<>{children}</>` nu, sans `.admin-content`, pour
 * les pages sans session (login) et pour le changement de mot de passe.
 *
 * Ces fichiers restent scannés — mais évalués sur la palette Tailwind BRUTE, la seule qui
 * les peint réellement.
 */
const HORS_ADMIN_CONTENT = ['src/app/admin/login/', 'src/app/admin/change-password/']

/** Sources des écrans admin — parcours `fs`, comme les autres gardes statiques du dépôt
 *  (`perimetreRegnesCablage.test.ts`, `especeComptable.test.ts`). Pas de `grep` externe :
 *  une garde ne doit pas dépendre d'un binaire du système pour rendre son verdict. */
function fichiersAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) parcourir(p)
      else if (/\.tsx?$/.test(e.name)) out.push(p)
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

const FICHIERS_ADMIN = fichiersAdmin()
const estSousAdminContent = (chemin: string) =>
  !HORS_ADMIN_CONTENT.some((prefixe) => chemin.replace(/\\/g, '/').includes(prefixe))

const SOURCES_ADMIN = FICHIERS_ADMIN.filter((f) => estSousAdminContent(f)).map((f) =>
  readFileSync(f, 'utf8'),
)

/** Fichiers hors `.admin-content`, avec leur source — évalués sur Tailwind brut. */
const SOURCES_HORS_REMAP = FICHIERS_ADMIN.filter((f) => !estSousAdminContent(f)).map((f) => ({
  chemin: f.replace(RACINE, '').replace(/^\//, ''),
  src: readFileSync(f, 'utf8'),
}))

/** Échelons employés par les écrans admin. `variante: true` ne retient que les `hover:`. */
function echelonsUtilises(variante: boolean): number[] {
  // `[^-]` écarte les faux positifs du type `border-gray-200` ou `bg-gray-700`.
  const re = variante ? /hover:text-gray-(\d+)/g : /(?:^|[^-])text-gray-(\d+)/g
  const niveaux = new Set<number>()
  for (const src of SOURCES_ADMIN) {
    for (const m of src.matchAll(re)) niveaux.add(Number(m[1]))
  }
  return [...niveaux].sort((a, b) => a - b)
}

// ─── Les promesses ───────────────────────────────────────────────────────────

describe('échelle de gris admin — complétude', () => {
  it('rend LISIBLE tout échelon text-gray-N employé par un écran admin', () => {
    // ⚠️ La promesse n'est PAS « tout échelon est remappé » : `text-gray-600`/`700` sont
    // nativement foncés et parfaitement lisibles sur fond clair — les écrans écrits pour ce
    // fond (editorial, sécurité, identité, login) les emploient à dessein. Exiger un remap
    // pour eux ferait échouer la garde sur du code sain. Ce qui compte est la couleur
    // EFFECTIVE : remap s'il existe, valeur Tailwind sinon.
    const utilises = echelonsUtilises(false)
    expect(utilises.length).toBeGreaterThan(0)

    const illisibles = utilises.filter((n) => {
      const couleur = couleurEffective(n)
      return couleur === null || ratio(couleur, FOND) < SEUIL_AA
    })
    expect(
      illisibles,
      `Échelon(s) illisible(s) sur le fond clair de l'admin : ${illisibles
        .map((n) => `text-gray-${n} (${couleurEffective(n) ?? 'inconnu'})`)
        .join(', ')}. Sans remap dans globals.css, un échelon clair reste à sa valeur Tailwind ` +
        `pour fond sombre — texte quasi invisible, sans que rien ne casse ni qu'aucun autre ` +
        `test ne le voie. Ajouter « .admin-content .text-gray-N { color: … } ».`,
    ).toEqual([])
  })

  it('rend LISIBLE les écrans admin qui vivent HORS de `.admin-content`', () => {
    // ⚠️ Le test qui manquait, et son absence était le pire trou du dispositif : ces pages
    // étaient scannées comme les autres, donc leurs échelons étaient déclarés lisibles sur la
    // foi d'un remap qui ne les atteint pas. Un `text-gray-400` y valait 2,29:1 sous une suite
    // verte. Ici, aucun remap n'est consulté : seule la palette Tailwind, la seule qui peint.
    const fautifs: string[] = []
    for (const { chemin, src } of SOURCES_HORS_REMAP) {
      for (const m of src.matchAll(/(?:^|[^-])text-gray-(\d+)/g)) {
        const n = Number(m[1])
        const couleur = TAILWIND_GRAY[n]
        if (!couleur || ratio(couleur, FOND) < SEUIL_AA) {
          fautifs.push(`${chemin} — text-gray-${n} (${couleur ?? 'inconnu'})`)
        }
      }
    }
    expect(
      [...new Set(fautifs)],
      `Ces écrans sont rendus SANS le conteneur .admin-content (cf. src/app/admin/layout.tsx) : ` +
        `les remaps de globals.css ne les atteignent pas. Employer un échelon nativement ` +
        `lisible sur fond clair (gray-600 et plus foncé), pas un remap qui ne s'appliquera ` +
        `jamais ici :\n${[...new Set(fautifs)].join('\n')}`,
    ).toEqual([])
  })

  it('rend LISIBLE toute variante hover:text-gray-N employée', () => {
    // ⚠️ Une variante `hover:` est une classe DISTINCTE (`.hover\:text-gray-300`) : le remap
    // de `.text-gray-300` ne l'atteint PAS. Non remappée, elle éclaircit le texte au survol
    // jusqu'au quasi-blanc — l'élément disparaît au moment précis où on le pointe.
    const utilises = echelonsUtilises(true)
    expect(utilises.length).toBeGreaterThan(0)
    const illisibles = utilises.filter((n) => {
      const couleur = remapHoverDe(n) ?? TAILWIND_GRAY[n] ?? null
      return couleur === null || ratio(couleur, FOND) < SEUIL_AA
    })
    expect(
      illisibles,
      `Variante(s) hover illisible(s) : ${illisibles
        .map((n) => `hover:text-gray-${n}`)
        .join(', ')}. Ajouter « .admin-content .hover\\:text-gray-N:hover { color: … } ».`,
    ).toEqual([])
  })
})

describe('échelle de gris admin — lisibilité', () => {
  const echelons = [100, 200, 300, 400, 500]

  it.each(echelons)('text-gray-%i tient WCAG AA sur le fond des cards admin', (n) => {
    const couleur = remapDe(n)
    expect(couleur, `.admin-content .text-gray-${n} n'est pas remappé`).not.toBeNull()
    expect(
      ratio(couleur as string, FOND),
      `text-gray-${n} (${couleur}) contraste trop faiblement avec ${FOND}`,
    ).toBeGreaterThanOrEqual(SEUIL_AA)
  })

  it('n’autorise aucune SECONDE échelle de gris admin en TypeScript', () => {
    // ⚠️ `SPARKLINE_THEME` (AnalyticsPageClient) code en dur les hex de ses libellés d'axe —
    // un thème Nivo peint du SVG, il ne peut pas porter une classe Tailwind. C'est légitime,
    // mais ça crée un second endroit où vit l'échelle de gris admin, hors de portée de cette
    // garde qui ne lit que le CSS. Or le commentaire de `globals.css` dit lui-même : « deux
    // échelles de gris dans le même écran, c'est la porte par laquelle le défaut d'origine
    // est entré ». Ce test tient la porte : chaque hex du thème doit être une couleur que
    // l'échelle CSS déclare déjà. Ajuster l'échelle sans ajuster l'axe rougit ici, au lieu de
    // laisser les deux diverger en silence.
    const src = readFileSync(join(RACINE, 'src/app/admin/analytics/AnalyticsPageClient.tsx'), 'utf8')
    const theme = /const SPARKLINE_THEME\s*=\s*\{[\s\S]*?\n\}/.exec(src)?.[0]
    expect(theme, 'SPARKLINE_THEME introuvable — le thème a été renommé ou déplacé').toBeTruthy()

    const echelleCss = new Set(
      [100, 200, 300, 400, 500].map((n) => remapDe(n)?.toLowerCase()).filter(Boolean),
    )
    const inconnus = [...(theme as string).matchAll(/#([0-9a-f]{6})\b/gi)]
      .map((m) => m[0].toLowerCase())
      .filter((hex) => hex !== '#ffffff' && !echelleCss.has(hex))

    expect(
      [...new Set(inconnus)],
      `Ces couleurs du thème Nivo n'appartiennent à aucun échelon de l'échelle admin de ` +
        `globals.css. Les aligner sur un échelon existant, ou ajouter l'échelon au CSS — ` +
        `sinon l'axe du graphique et le texte qui l'entoure divergeront sans que rien ne le dise.`,
    ).toEqual([])
  })

  it('garde une hiérarchie strictement décroissante (100 le plus foncé)', () => {
    // Sans cet ordre, deux échelons se croisent et la hiérarchie visuelle de l'écran ment :
    // un texte tertiaire ressortirait plus qu'un titre.
    const luminances = echelons.map((n) => luminance(remapDe(n) as string))
    for (let i = 1; i < luminances.length; i++) {
      expect(
        luminances[i],
        `text-gray-${echelons[i]} doit être plus clair que text-gray-${echelons[i - 1]}`,
      ).toBeGreaterThan(luminances[i - 1])
    }
  })

  it('assombrit au survol, jamais l’inverse', () => {
    // ⚠️ Ce test comparait la couleur de survol au FOND, c'est-à-dire exactement la promesse
    // du test de complétude juste au-dessus — il portait le nom d'une propriété (la monotonie
    // base → hover) qu'il ne vérifiait pas. On pouvait remapper `.hover\:text-gray-200:hover`
    // en `#6b7280`, plus CLAIR que sa base `#1f2937` mais AA-passant, et rester vert sous un
    // test qui prétend l'interdire. Un faux verrou est pire que pas de verrou : il occupe la
    // place, et personne ne réécrit un test qui existe déjà.
    //
    // La vraie propriété se lit sur les PAIRES RÉELLEMENT ÉCRITES dans les sources
    // (`text-gray-400 hover:text-gray-200`), pas sur un échelon isolé : c'est la base
    // co-portée par le même `className` qui dit ce que le survol doit assombrir.
    const paires = new Set<string>()
    for (const src of SOURCES_ADMIN) {
      for (const m of src.matchAll(/text-gray-(\d+)([^"'`]*?)hover:text-gray-(\d+)/g)) {
        paires.add(`${m[1]}→${m[3]}`)
      }
    }
    expect(paires.size, 'aucune paire `text-gray-N hover:text-gray-M` trouvée').toBeGreaterThan(0)

    for (const paire of paires) {
      const [base, hover] = paire.split('→').map(Number)
      const couleurBase = couleurEffective(base)
      const couleurHover = remapHoverDe(hover) ?? TAILWIND_GRAY[hover]
      expect(couleurBase, `text-gray-${base} sans couleur effective`).not.toBeNull()
      expect(
        luminance(couleurHover),
        `text-gray-${base} (${couleurBase}) hover:text-gray-${hover} (${couleurHover}) — ` +
          `sur fond clair le survol doit ASSOMBRIR. Celui-ci éclaircit : l'élément s'efface ` +
          `au moment précis où on le pointe.`,
      ).toBeLessThanOrEqual(luminance(couleurBase as string))
    }
  })
})
