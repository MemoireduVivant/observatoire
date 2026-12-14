// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC9) : cliquet du kit d'interface de l'admin.
 *
 * Le kit (`src/components/admin/kit/`) existe pour qu'aucune page ne recopie à la main la carte,
 * l'interrupteur, le bouton Enregistrer ou une grille de page. Une garde qui interdirait tout
 * d'un coup démarrerait à 90 violations : elle serait valvée en masse, puis désactivée. On gèle
 * donc les comptes mesurés après la page pilote (Territoires), et ils ne peuvent que DESCENDRE,
 * au fil des migrations (stories 13a, 13b, 13c).
 *
 * Un cliquet échoue si le compte monte, et aussi s'il descend sans que la constante `PLAFONDS`
 * soit rabaissée dans le même diff : un cliquet se gèle au plus bas atteint.
 *
 * Valve : `admin-ui-exempt: <raison>`, sur la ligne ou dans le commentaire attenant (les lignes
 * de commentaire contiguës juste au-dessus), motif obligatoire. Même famille que
 * `redactionLibellesAdmin.test.ts` et `ciblesTactiles.garde.test.ts` : découpage des commentaires
 * par `@/test/stripComments`, contrôle anti-vide et contrôle anti-tautologie. La fonction pure et
 * la valve vivent dans `@/test/valveAdminUi`, partagées avec le cliquet des classes de texte de
 * palette brutes (`adminContrasteTeintes.test.ts`, story backlog-admin-11).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { occurrences, type Fichier } from '@/test/valveAdminUi'

const RACINE = join(__dirname, '..', '..', '..', '..')

/**
 * Comptes mesurés le 2026-10-03, après la migration de la page pilote Territoires. Story
 * backlog-admin-14a : `CARTE` 63 → 59, les squelettes de chargement et les cartes d'erreur des
 * panneaux passent par le kit (`ChargementAdmin`, `ErreurChargementAdmin`). Story
 * backlog-admin-13a : Identité visuelle passe au kit, `CARTE` 59 → 55, `GRILLE_PAGE` 5 → 4 ;
 * puis Couleurs, `CARTE` 55 → 47, `INTERRUPTEUR` 10 → 9, `BOUTON_ENREGISTRER` 10 → 9,
 * `GRILLE_PAGE` 4 → 3. Story backlog-admin-13b : les Graphiques des deux mondes (un panneau
 * partagé) passent au kit, `CARTE` 47 → 44, `BOUTON_ENREGISTRER` 9 → 8 ; puis Périmètre et
 * accueil, et la carte « État des lieux » de l'Accueil, `CARTE` 44 → 42. Story
 * backlog-admin-13c : Page Espèces (panneau et composeur de l'arbre, une barre), `CARTE` 42 → 33,
 * `INTERRUPTEUR` 9 → 7, `BOUTON_ENREGISTRER` 8 → 6 ; puis Fiche espèce et taxon, `CARTE` 33 → 29,
 * `INTERRUPTEUR` 7 → 5 ; puis Cartes (trois boutons, la grille de page), `CARTE` 29 → 21,
 * `INTERRUPTEUR` 5 → 3, `BOUTON_ENREGISTRER` 6 → 3, `GRILLE_PAGE` 3 → 2 ; puis Carte d'accueil,
 * `CARTE` 21 → 19, `BOUTON_ENREGISTRER` 3 → 1 ; puis Présentation des fiches, `CARTE` 19 → 18 ;
 * puis Types de territoire, `BOUTON_ENREGISTRER` 1 → 0 ; puis Textes et messages, `CARTE` 18 → 16 ;
 * puis Sécurité (le kit seul, exception S3-D1), `CARTE` 16 → 14 ; puis le kit sur les pilotes de la
 * story 10 (Partage, Boutons et filtres, Fréquentation), `CARTE` 14 → 0, `INTERRUPTEUR` 3 → 0,
 * `GRILLE_PAGE` 2 → 0. AC7 de 13c : tout à zéro hors du kit ; restent trois occurrences VALVÉES
 * (vitrine de Fréquentation, Zone dangereuse, écran opérateur), chacune avec sa raison.
 */
const PLAFONDS = {
  CARTE: 0,
  INTERRUPTEUR: 0,
  BOUTON_ENREGISTRER: 0,
  GRILLE_PAGE: 0,
} as const

type Regle = keyof typeof PLAFONDS

const REGLES: Record<Regle, { motif: RegExp; conseil: string }> = {
  CARTE: {
    motif: /\bmodern-card p-6\b/g,
    conseil:
      'Une carte de l’admin se rend avec `AdminCard` (src/components/admin/kit), qui porte le ' +
      'titre, l’icône et « Modifié le » toujours au même endroit.',
  },
  INTERRUPTEUR: {
    motif: /\bw-10 h-5\b/g,
    conseil:
      'Un interrupteur se rend avec `AdminToggle`, ou `ToggleList` pour une liste ' +
      '(src/components/admin/kit) : vrai `<button role="switch">`, atteignable au clavier.',
  },
  BOUTON_ENREGISTRER: {
    // Story backlog-admin-08 : le texte du bouton lit la variable « on » du thème au lieu de
    // `text-white` ; le motif suit, le compte ne doit pas tomber par un simple renommage.
    motif: /py-2 px-6 rounded-lg text-(?:white|\(--color-on-(?:accent|primary)\)) text-sm font-medium/g,
    conseil:
      'Le bouton Enregistrer rejoint la barre d’enregistrement du kit (`SaveBar`, story ' +
      'backlog-admin-10) : ne pas recopier sa classe sur une page de plus.',
  },
  GRILLE_PAGE: {
    motif: /\bxl:grid-cols-2\b/g,
    conseil:
      'Une page de l’admin est une colonne de cartes dans `AdminPage`, sans grille entre cartes ' +
      '(règle de grille S3-D4, docs/admin/kit-ui.md). Deux colonnes DANS une carte : `ToggleList`.',
  },
}

// ─── Le disque ───────────────────────────────────────────────────────────────

function fichiersAdmin(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        // Le kit est la SEULE maison de ces classes ; les tests citent les motifs.
        if (e.name === '__tests__' || e.name === 'kit') continue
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

// ─── Les tests ───────────────────────────────────────────────────────────────

describe('cliquet du kit admin : anti-vide', () => {
  it('scanne les écrans de l’admin, et pas le kit', () => {
    const chemins = FICHIERS.map((f) => f.chemin.replace(/\\/g, '/'))
    expect(chemins.length).toBeGreaterThan(20)
    expect(chemins).toContain('src/app/admin/carte/page.tsx')
    expect(chemins).toContain('src/components/admin/AdminSidebar.tsx')
    expect(chemins.some((c) => c.includes('/kit/'))).toBe(false)
    expect(chemins.some((c) => c.includes('__tests__'))).toBe(false)
  })
})

describe('cliquet du kit admin : anti-tautologie', () => {
  const temoin = (contenu: string): Fichier[] => [{ chemin: 'temoin.tsx', contenu }]

  const EXEMPLES: Record<Regle, string> = {
    CARTE: '<div className="modern-card p-6 space-y-4">',
    INTERRUPTEUR: '<div className={`w-10 h-5 rounded-full ${on ? "" : "bg-white/20"}`} />',
    BOUTON_ENREGISTRER: '<button className="py-2 px-6 rounded-lg text-(--color-on-accent) text-sm font-medium">',
    GRILLE_PAGE: '<div className="grid grid-cols-1 xl:grid-cols-2 gap-6">',
  }

  for (const regle of Object.keys(REGLES) as Regle[]) {
    const { motif } = REGLES[regle]
    const exemple = EXEMPLES[regle]

    it(`${regle} : le motif mord sur un exemple`, () => {
      expect(occurrences(temoin(exemple), motif)).toHaveLength(1)
    })

    it(`${regle} : la valve sur la ligne épargne`, () => {
      expect(occurrences(temoin(`${exemple} {/* admin-ui-exempt: raison */}`), motif)).toHaveLength(0)
    })

    it(`${regle} : la valve dans le commentaire attenant épargne, même sur plusieurs lignes`, () => {
      const jsx = `{/* Deux éditeurs côte à côte.\n    admin-ui-exempt: grille interne à une carte */}\n${exemple}`
      expect(occurrences(temoin(jsx), motif)).toHaveLength(0)
      const ts = `// admin-ui-exempt: raison\n${exemple}`
      expect(occurrences(temoin(ts), motif)).toHaveLength(0)
    })

    it(`${regle} : une valve sans motif n'épargne pas`, () => {
      expect(occurrences(temoin(`${exemple} {/* admin-ui-exempt: */}`), motif)).toHaveLength(1)
    })

    it(`${regle} : une valve séparée par une ligne de code n'épargne pas`, () => {
      const loin = `// admin-ui-exempt: raison\nconst x = 1\n${exemple}`
      expect(occurrences(temoin(loin), motif)).toHaveLength(1)
    })

    it(`${regle} : une mention en commentaire ne compte pas`, () => {
      const commentaire = `// avant : ${exemple}`
      expect(occurrences(temoin(commentaire), motif)).toHaveLength(0)
    })
  }

  it('CARTE ne mord pas sur une autre marge (`modern-card p-4`, `p-60`)', () => {
    expect(occurrences(temoin('<div className="modern-card p-4">'), REGLES.CARTE.motif)).toHaveLength(0)
    expect(occurrences(temoin('<div className="modern-card p-60">'), REGLES.CARTE.motif)).toHaveLength(0)
  })

  it('GRILLE_PAGE ne mord pas sur les deux colonnes de ToggleList (`lg:grid-cols-2`)', () => {
    expect(occurrences(temoin('<ul className="grid lg:grid-cols-2">'), REGLES.GRILLE_PAGE.motif)).toHaveLength(0)
  })
})

describe('cliquet du kit admin : plafonds', () => {
  const liste = (xs: string[]) => xs.map((x) => `  ${x}`).join('\n')

  for (const regle of Object.keys(REGLES) as Regle[]) {
    it(`${regle} : compte gelé à ${PLAFONDS[regle]}, à la baisse seulement`, () => {
      const { motif, conseil } = REGLES[regle]
      const trouves = occurrences(FICHIERS, motif)
      const gel = PLAFONDS[regle]
      expect(
        trouves.length,
        trouves.length > gel
          ? `${conseil}\nCompte ${trouves.length} > plafond ${gel}. Exception justifiée : ` +
              `\`admin-ui-exempt: <raison>\` sur la ligne.\n${liste(trouves)}`
          : `Le compte est descendu à ${trouves.length} (plafond ${gel}) : rabaisser ` +
              `PLAFONDS.${regle} à ${trouves.length} dans ce diff (un cliquet se gèle au plus bas atteint).`,
      ).toBe(gel)
    })
  }
})
