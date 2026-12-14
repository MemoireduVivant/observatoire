// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.4 — GARDES STATIQUES des gabarits (G2 « un seul jeu de seuils » et G10
 * « les importeurs de seuil sont figés »).
 *
 * ⚠️ Mode d'échec que ce fichier existe pour attraper, et il est MUET des deux côtés :
 *
 *  - **G2** : une classe `min-[1280px]:`, `md:` ou `xl:` ajoutée demain fabrique un
 *    QUATRIÈME gabarit — une bande de largeurs où une partie du produit se croit étroite
 *    et l'autre large. Rien ne casse : la page se rend, tous les tests restent verts, et
 *    personne ne teste jamais cette bande. C'est très exactement ce qui vivait entre 1024
 *    et 1279 avant cette story, là où l'iPad en paysage passe ses journées.
 *  - **G10** : un composant coûteux (carte MapLibre) monté sur un hook de seuil au
 *    défaut tranché se monte DEUX fois sur desktop. La whitelist force à se prononcer.
 *
 * ⛔ **Les rideaux lisent du CODE, jamais des commentaires** (décision D9), et ce n'est
 * pas cosmétique : quatre commentaires du dépôt expliquent en toutes lettres POURQUOI
 * leur fichier n'utilise pas `md:` (`AnalyseActionsRow` documente qu'un `md:flex-row` à
 * 768px de viewport écrasait ses trois zones). Les réécrire pour faire taire une garde
 * serait détruire la mémoire que la garde est censée protéger. La pierre tombale du
 * `matchMedia('(max-width: 768px)')` de `FunnelFraicheurPresentation` est dans le même cas.
 *
 * Valve : `gabarit-exempt: <raison>` **sur la ligne** du motif (en JSX : commentaire
 * `/* ... *​/` en fin de ligne d'attribut, syntaxe valide entre attributs d'une balise).
 * Elle exempte UNE ligne, jamais un fichier.
 *
 * Périmètre : `src/**` hors `__tests__` et hors `admin/**` (règle R7 de l'Epic 28 —
 * le back-office n'est ni migré, ni gardé, ni mesuré).
 *
 * ⚠️ Le marcheur ne lit que `.ts` / `.tsx`. `src/styles/globals.css` est donc traité à
 * part, par DEUX rideaux : R5 (aucun `--breakpoint-*` redéclaré dans `@theme`) et R6
 * (aucune `@media` de largeur hors des deux seuils). Sans R6, le fichier était un angle
 * mort, et il y vivait bel et bien un `@media (min-width: 768px)`.
 */
import { describe, it, expect } from 'vitest'
import { MOTIF_GABARIT_NEGATIF } from '@/test/motifGabaritNegatif'
import fs from 'fs'
import path from 'path'
import { PETIT_MAX, LARGE_MIN } from '@/lib/responsive/breakpoints'

const RACINE = path.join(__dirname, '..', '..')
const VALVE = /gabarit-exempt:/
const MODULE_SEUILS = path.join('lib', 'responsive', 'breakpoints.ts')

/** Le seul fichier de seuils, et les deux nombres qu'il a le droit de nommer. */
const CHEMIN_GLOBALS = path.join(RACINE, 'styles', 'globals.css')

interface Ligne {
  fichier: string
  ligne: number
  texte: string
}

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'admin') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Marcheur SANS l'exclusion `admin` — sert uniquement au témoin de périmètre. */
function fichiersTsSansExclusionAdmin(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTsSansExclusionAdmin(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/**
 * Une ligne dont le premier caractère non blanc ouvre ou continue un commentaire.
 * ⚠️ Volontairement grossier (pas d'automate d'état) : le but n'est pas de couvrir tous
 * les commentaires, c'est de ne pas tirer sur les quatre qui documentent un refus.
 */
function estCommentaire(texte: string): boolean {
  return /^\s*(\/\/|\/\*|\*)/.test(texte)
}

function toutesLesLignes(): Ligne[] {
  const out: Ligne[] = []
  for (const f of fichiersTs(RACINE)) {
    const rel = path.relative(RACINE, f)
    fs.readFileSync(f, 'utf8')
      .split('\n')
      .forEach((texte, i) => out.push({ fichier: rel, ligne: i + 1, texte }))
  }
  return out
}

/** Les 5 rideaux de G2, sous forme de prédicats PURS — testables sur une chaîne. */
const RIDEAUX = {
  /**
   * R1 — un littéral de media query. ⚠️ La parenthèse ouvrante est OBLIGATOIRE dans le
   * motif : sans elle, les trois `max-width:268px` du CSS inline du snippet badge
   * exporté (`BadgeTerritoireCard`) deviennent des violations que personne ne peut
   * « migrer » — ce n'est pas du responsive, c'est du HTML envoyé à un site tiers.
   */
  R1: (t: string) => /\((min|max)-width:\s*\d+(px|r?em)\)/.test(t),
  /** R2 — un seuil arbitraire en classe Tailwind (`min-[1280px]:`). */
  R2: (t: string) => /(min|max)-\[\d+px\]:/.test(t),
  /**
   * R3 — le préfixe `xl:` (et `2xl:`), quatrième et cinquième gabarit.
   * ⚠️ `[^a-z0-9@-]` écarte les CONTAINER QUERIES (`@md:`, `@2xl:`, `@3xl:`), que la
   * règle R1 de l'Epic autorise explicitement comme autre famille : elles mesurent la
   * BOÎTE, pas l'écran, donc elles ne fabriquent aucun gabarit d'écran.
   *
   * ⚠️ **Le préfixe `max-` est explicitement repris** (`max-xl:`, `max-2xl:`) : sans lui
   * le rideau était AVEUGLE à `max-xl:hidden`, c'est-à-dire à `@media (max-width: 1279px)`
   * — très exactement le quatrième gabarit que la garde existe pour interdire, et la forme
   * la plus tentante puisqu'elle ressemble à une négation inoffensive. Le trait d'union
   * restant exclu en tête, `@max-2xl:` (container query) continue de passer.
   */
  R3: (t: string) => /(^|[^a-z0-9@-])(max-)?\d?xl:/.test(t),
  /**
   * R4 — le préfixe `md:` (768px), le gabarit intermédiaire que R1 refuse.
   * ⚠️ Deux évasions fermées en revue adverse : `max-md:` (même seuil, écrit à l'envers)
   * et un `md:` en TÊTE de ligne, atteignable dès qu'un `className` en littéral gabarité
   * est mis en forme sur plusieurs lignes. `@md:` / `@max-md:` restent hors d'atteinte.
   */
  R4: (t: string) => /(^|[\s'"`])(max-)?md:/.test(t),
} as const

type RideauId = keyof typeof RIDEAUX

function violations(id: RideauId): Ligne[] {
  return toutesLesLignes().filter(l => {
    if (!RIDEAUX[id](l.texte)) return false
    if (VALVE.test(l.texte)) return false
    if (estCommentaire(l.texte)) return false
    if (id === 'R1' && l.fichier === MODULE_SEUILS) return false
    return true
  })
}

function nommer(v: Ligne[]): string[] {
  return v.map(l => `${l.fichier}:${l.ligne} → ${l.texte.trim().slice(0, 100)}`)
}

describe('28-1.4 / G2 — trois gabarits, deux seuils, une seule source', () => {
  it('R1 · aucun littéral de media query hors du module de seuils', () => {
    const v = violations('R1')
    expect(
      nommer(v),
      `Un seuil ne se déclare qu'une fois, dans src/${MODULE_SEUILS} :\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R2 · aucune classe Tailwind à seuil arbitraire (`min-[Npx]:`)', () => {
    const v = violations('R2')
    expect(
      nommer(v),
      `Utiliser \`sm:\` ou \`lg:\` (les deux seuils du produit) :\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  // ⚠️ Le libellé nomme les DEUX familles d'exemption, et il les compte en LIGNES, pas en
  // familles : 3 lignes `compaction-20-8` (les 2 chiffres d'en-tête de `TerritoirePageClient.tsx`,
  // et l'écart de la rangée de tête de `FicheShell.tsx`, story `backlog-mobile-9`) + 2 lignes
  // `largeur-sidebar-28-4-3b` (une par accueil, story 28-4.3b) = 5. (mobile-4 avait retiré 2 des
  // 4 lignes `compaction-20-8` d'origine sans mettre ce compte à jour.) ⛔ La story 28-4.3b
  // annonçait « une cinquième valve » et son AC4 « exactement 5 » : c'est le compte des
  // FAMILLES, pas des lignes, et la valve se pose par ligne. Errata au fichier de story.
  // ⛔ Ce rideau ne COMPTE aucune valve — il vérifie qu'aucune ligne non exemptée ne porte
  // `xl:`. Un compte figé ici deviendrait une seconde vérité à maintenir, et rougirait sur
  // tout ajout légitime au lieu de le faire examiner. C'est la revue qui juge une valve.
  it('R3 · aucun `xl:` / `2xl:` hors des 5 lignes valvées (3 compaction 20-8 + 2 sidebar 28-4.3b)', () => {
    const v = violations('R3')
    expect(
      nommer(v),
      `Le produit n'a pas de 4ᵉ gabarit. Migrer vers \`lg:\`, ou poser ` +
        `\`gabarit-exempt: <raison>\` sur la ligne :\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R4 · aucun `md:` (768px) — les container queries `@md:` restent autorisées', () => {
    const v = violations('R4')
    expect(
      nommer(v),
      `Une colonne secondaire va en \`sm:\`, une coquille en \`lg:\` (D7) :\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('R5 · `globals.css` ne redéclare aucun `--breakpoint-*`', () => {
    // ⚠️ Rideau bonus : Tailwind 4 permet de redéfinir `sm`/`lg` dans `@theme`. Le faire
    // créerait une SECONDE vérité, qui divergerait en silence de `breakpoints.ts` — la
    // classe CSS basculerait à un endroit, le hook JS à un autre, et rien ne rougirait.
    // ⛔ Le motif vise la DÉCLARATION (`--breakpoint-*` en tête de ligne), jamais le mot.
    // Un `/breakpoint/i` sur le fichier entier rougissait sur un COMMENTAIRE disant « ne
    // jamais redéfinir de breakpoint ici » — c'est-à-dire sur l'avertissement que la garde
    // veut faire respecter, en contredisant la doctrine annoncée en tête de ce fichier.
    const css = fs.readFileSync(CHEMIN_GLOBALS, 'utf8')
    const declarations = css
      .split('\n')
      .map((texte, i) => ({ ligne: i + 1, texte }))
      .filter(l => /^\s*--breakpoint-/.test(l.texte))
    expect(
      declarations.map(l => `globals.css:${l.ligne} → ${l.texte.trim()}`),
      'Tailwind 4 permet de redéfinir `sm`/`lg` dans `@theme` : ce serait une SECONDE ' +
        'vérité, qui divergerait en silence de breakpoints.ts.',
    ).toEqual([])
  })

  it('R6 · `globals.css` ne connaît que les DEUX seuils du produit', () => {
    // ⛔ Le marcheur des rideaux R1-R4 ne lit que `.ts` / `.tsx` : `globals.css` était son
    // ANGLE MORT, et il y vivait un `@media (min-width: 768px)` — le quatrième gabarit,
    // dans le seul fichier que la garde ne savait pas ouvrir (relevé en revue de code ;
    // les trois utilitaires qui le portaient étaient morts, et ont été retirés).
    //
    // Les trois bornes légales dérivent du module, elles ne sont pas recopiées : le gabarit
    // `petit` s'arrête à PETIT_MAX, `sm:` commence au pixel suivant, `lg:` à LARGE_MIN.
    const BORNES_LEGALES = new Set([
      `max-width:${PETIT_MAX}px`,
      `min-width:${PETIT_MAX + 1}px`,
      `min-width:${LARGE_MIN}px`,
    ])

    // ⛔ Les commentaires sont NEUTRALISÉS avant lecture (décision D9), et par un vrai
    // effacement plutôt que par l'heuristique « la ligne commence par `*` » : CSS n'a
    // qu'une seule forme de commentaire, et une ligne de CONTINUATION d'un bloc `/* … */`
    // ne commence par rien de reconnaissable. Ce fichier en contient justement un qui CITE
    // le `768px` retiré, pour que personne ne le réintroduise — l'heuristique tirait dessus,
    // c'est-à-dire sur la mémoire que le rideau est censé protéger.
    const brut = fs.readFileSync(CHEMIN_GLOBALS, 'utf8')
    const css = brut.replace(/\/\*[\s\S]*?\*\//g, bloc =>
      bloc.replace(/[^\n]/g, ' '),
    )

    const fautives: string[] = []
    const lignesBrutes = brut.split('\n')
    css.split('\n').forEach((texte, i) => {
      if (VALVE.test(texte)) return
      const m = texte.match(/@media\s*\((min|max)-width:\s*(\d+)px\)/)
      if (!m) return
      const cle = `${m[1]}-width:${m[2]}px`
      if (!BORNES_LEGALES.has(cle)) {
        fautives.push(`globals.css:${i + 1} → ${lignesBrutes[i].trim()}`)
      }
    })

    expect(
      fautives,
      `Le produit n'a que trois gabarits, issus de ${PETIT_MAX} et ${LARGE_MIN}. ` +
        `Un seuil de plus en CSS est invisible aux rideaux R1-R4 :\n  ${fautives.join('\n  ')}`,
    ).toEqual([])
  })

  it('la valve tait un rideau, et seulement sur sa ligne', () => {
    const fautif = '  <div className="grid grid-cols-1 xl:grid-cols-2">'
    expect(RIDEAUX.R3(fautif)).toBe(true)
    expect(VALVE.test(fautif)).toBe(false)
    expect(VALVE.test(fautif + ' /* gabarit-exempt: raison */')).toBe(true)
  })
})

describe('28-1.4 / G2 — la garde est testée sur elle-même (anti-tautologie)', () => {
  // ⚠️ Sans ce bloc, un rideau dont le motif ne compile sur rien serait VERT et FAUX —
  // le mensonge le plus confortable du dispositif, puisqu'il est couvert par une CI verte.
  const MORDANTS: Record<RideauId, string[]> = {
    R1: [
      "const Q = '(min-width: 1280px)'",
      'window.matchMedia("(max-width:768px)")',
      'useMediaQuery(`(min-width: 900px)`)',
      // Le même quatrième gabarit, en unités relatives.
      "const Q = '(min-width: 64rem)'",
      'window.matchMedia("(max-width: 48em)")',
    ],
    R2: [
      '<div className="hidden min-[1280px]:flex">',
      '<div className="max-[420px]:hidden">',
    ],
    R3: [
      '<div className="grid grid-cols-1 xl:grid-cols-2">',
      '<div className="sm:grid-cols-2 2xl:grid-cols-4">',
      "className={`gap-2 xl:gap-4`}",
      // `max-xl:` = `@media (max-width: 1279px)` : le trou trouvé en revue adverse.
      '<div className="max-xl:hidden">',
      '<div className="max-2xl:flex-col">',
    ],
    R4: [
      '<span className="hidden md:inline">x</span>',
      "grid: 'grid grid-cols-2 md:grid-cols-4',",
      '<td className={`py-3 md:table-cell`}>',
      '<div className="max-md:hidden">',
      // Un `className` gabarité mis en forme sur plusieurs lignes : `md:` en colonne 0.
      'md:flex-row',
    ],
  }

  /** Ce que chaque rideau doit LAISSER PASSER — les faux positifs mesurés du dépôt. */
  const INNOCENTS: Record<RideauId, string[]> = {
    // Les 3 `max-width:268px` du CSS inline du snippet badge exporté (F9) : pas de
    // parenthèse, donc pas une media query.
    R1: [
      '<div style="max-width:268px;font-family:sans-serif">',
      "  html += '<div style=\"max-width:268px\">'",
    ],
    R2: ['<div className="flex-1 min-w-[90px]">'],
    // Les container queries : autre famille, elles mesurent la boîte (R1 de l'Epic).
    R3: [
      '<div className="grid @2xl:grid-cols-4">',
      '<div className="@3xl:flex-row">',
      // Container query NÉGATIVE : autre famille elle aussi, malgré le `max-`.
      '<div className="@max-2xl:hidden">',
    ],
    R4: [
      '<div className="flex-col @md:flex-row @md:items-center">',
      '<div className="@max-md:flex-col">',
      // Un chemin de fichier, pas une classe : `docs/foo.md:12`.
      "throw new Error('voir docs/conventions/foo.md:12')",
    ],
  }

  ;(Object.keys(RIDEAUX) as RideauId[]).forEach(id => {
    it(`${id} · mord sur les chaînes fautives`, () => {
      MORDANTS[id].forEach(t => {
        expect(RIDEAUX[id](t), `${id} aurait dû signaler : ${t}`).toBe(true)
      })
    })

    it(`${id} · laisse passer les faux positifs connus`, () => {
      INNOCENTS[id].forEach(t => {
        expect(RIDEAUX[id](t), `${id} n'aurait pas dû signaler : ${t}`).toBe(false)
      })
    })
  })

  it('les commentaires qui documentent un refus ne sont jamais signalés', () => {
    // Verbatim du dépôt : `AnalyseActionsRow` et la pierre tombale de `FunnelFraicheur`.
    const commentaires = [
      ' * `md:` ni `@md:`, donc aucun test unitaire ne verrait la divergence.',
      ' * `md:flex-row` déclenché à 768 px de VIEWPORT écrasait les trois zones',
      '  // ⚠️ Le littéral qui vivait ici était `(max-width: 768px)`, cinquième seuil',
      '/* ⚠️ **`@2xl:` et non `md:` en `cadre`** */',
    ]
    commentaires.forEach(t => expect(estCommentaire(t)).toBe(true))
  })

  it('R6 · le motif CSS mord réellement, et épargne les bornes légales', () => {
    const motif = /@media\s*\((min|max)-width:\s*(\d+)px\)/
    const LEGALES = new Set([
      `max-width:${PETIT_MAX}px`,
      `min-width:${PETIT_MAX + 1}px`,
      `min-width:${LARGE_MIN}px`,
    ])
    const verdict = (t: string) => {
      const m = t.match(motif)
      return m ? LEGALES.has(`${m[1]}-width:${m[2]}px`) : null
    }
    // Le littéral qui vivait RÉELLEMENT dans `globals.css` avant la revue.
    expect(verdict('  @media (min-width: 768px) {')).toBe(false)
    expect(verdict('  @media (max-width: 640px) {')).toBe(false)
    expect(verdict('  @media (min-width: 1279px) {')).toBe(false)
    // Les trois bornes du produit.
    expect(verdict('  @media (max-width: 639px) {')).toBe(true)
    expect(verdict('  @media (min-width: 640px) {')).toBe(true)
    expect(verdict('  @media (min-width: 1024px) {')).toBe(true)
    // Ce qui n'est pas une media query de largeur ne concerne pas ce rideau.
    expect(verdict('  @media (prefers-reduced-motion: reduce) {')).toBeNull()
  })

  it('la garde voit bien des fichiers (sinon elle passerait à vide)', () => {
    expect(fichiersTs(RACINE).length).toBeGreaterThan(200)
    expect(toutesLesLignes().length).toBeGreaterThan(10000)
  })

  it('le périmètre exclut bien `admin/**` (règle R7)', () => {
    expect(fichiersTs(RACINE).some(f => f.includes(`${path.sep}admin${path.sep}`))).toBe(false)
    // Assertion-témoin : les fichiers admin EXISTENT — sans elle, « aucun fichier admin »
    // pourrait juste vouloir dire « le marcheur est cassé ».
    // ⛔ Le témoin porte sur la STRUCTURE (le dossier existe et contient des .tsx), jamais
    // sur une classe précise d'un écran admin : R7 dit que le back-office n'est ni migré ni
    // gardé, donc quelqu'un peut y remplacer `xl:` par `lg:` demain — et une garde de
    // PÉRIMÈTRE rougirait alors pour un changement cosmétique hors périmètre.
    const dossierAdmin = path.join(RACINE, 'app', 'admin')
    expect(fs.existsSync(dossierAdmin)).toBe(true)
    expect(fichiersTsSansExclusionAdmin(dossierAdmin).length).toBeGreaterThan(5)
  })
})

describe('28-1.4 / G10 — les importeurs de seuil sont figés', () => {
  /**
   * ⚠️ Cette liste n'est pas un compte, c'est une DÉCISION : y ajouter un fichier oblige
   * à se demander si ce call-site monte quelque chose de coûteux (auquel cas il lui faut
   * le tri-état de `useGabarit`, pas le défaut `false` de `useIsMobile`).
   *
   * ⛔ `app/especes/EspecesPageClient.tsx` n'y figure PAS et ne doit pas y figurer : son
   * double gabarit est piloté en CSS seul. L'y inscrire « par symétrie » autoriserait à
   * l'avance le montage JS que la règle R2 de l'Epic réserve au coûteux.
   */
  const IMPORTEURS_ATTENDUS = [
    'app/HomePageClient.tsx',
    'components/FilterBar.tsx',
    // Story 28-3.3 — la barre de filtres de la FICHE décide de sa présentation en feuille plein
    // écran par le MÊME prédicat que la barre territoire ; sans cette entrée, un seul des deux
    // mondes basculerait sous `petit`/`moyen`, et un visiteur trouverait un panneau plein écran
    // sur une page et une carte repliée sur la suivante.
    // ⛔ AUCUN fichier de `components/filters/` n'entre ici : ces primitives sont
    // gabarit-agnostiques, la décision de monter la feuille appartient aux deux barres. Un
    // `useGabarit` dans `FilterSheet.tsx` ferait deux endroits qui décident de la même chose.
    'components/fiche-taxon/FicheFiltres.tsx',
    // Story 28-3.5 — la modale « Partager / Exporter » décide, sous le gabarit `petit`, de se
    // présenter en FEUILLE ancrée en bas plutôt qu'en boîte centrée. C'est un montage
    // conditionnel réel (un second niveau de feuille, un pied, un handler de tap hors feuille),
    // pas un simple habillage CSS : il lui faut donc le tri-état de `useGabarit`, et non le
    // défaut `false` de `useIsMobile` — sur `null`, la modale doit rendre la variante CENTRÉE,
    // celle du desktop, jamais la feuille.
    // ⛔ `components/export/PartagerTab.tsx` n'y figure PAS et ne doit pas y figurer : il reçoit
    // le verdict en PROP. Deux endroits qui décideraient de la même chose divergeraient — même
    // argument que le ⛔ de `components/filters/` juste au-dessus.
    'components/export/ShareExportModal.tsx',
    // Story 28-3.4 — le chipset « Statistiques » de la FICHE décide de sa présentation en
    // feuille plein écran par le MÊME prédicat que celui du territoire ; sans cette entrée, un
    // seul des deux mondes basculerait, et un visiteur trouverait une feuille sur une page et
    // une rangée débordante sur la suivante.
    // ⛔ `components/filters/ChipsetSections.tsx` n'y figure PAS et ne doit pas y figurer : la
    // primitive de groupement est gabarit-agnostique, la décision de monter la feuille
    // appartient aux deux chipsets — même argument que le ⛔ de `components/filters/` ci-dessus.
    'components/fiche-taxon/FicheStatsToggle.tsx',
    'components/StatsToggle.tsx',
    // ⛔ `components/navigation/SectionTOC.tsx` en est SORTI par la story `backlog-sommaire-11a`
    // (D-S8) : « ce sommaire existe-t-il ? » ne dépend plus de l'appareil mais du layout du tenant
    // (`sommaireActif`). La FORME du sommaire était déjà la même sur les trois gabarits (28-3.2) ;
    // il n'a plus aucune raison de lire un seuil. L'y remettre rouvrirait la case à cocher par
    // appareil que D-S8 a supprimée.
    // Story `backlog-bandeau-4` (D4-15) : il y REVIENT, pour FERMER seulement. Sous 1024 px son
    // déclencheur est masqué (le menu de la page le remplace) : un panneau resté ouvert ferait deux
    // dialogues et rendrait le focus à un bouton masqué. Forme positive (`petit` ou `moyen`). ⛔ Jamais
    // pour décider de son existence ni de sa forme : cela reste `sommaireActif` et le CSS.
    'components/navigation/SectionTOC.tsx',
    // Story backlog-smartphone-8 (D8-2) : UN seul décideur de largeur pour le menu d'une stat,
    // dans les DEUX mondes : sous 1024, Infos, Vue tableau et menu passent dans le calque de la
    // stat. C'est un montage réel (un portail, un dialogue, une écoute du document), d'où le
    // tri-état et la forme POSITIVE (G11) : sur `null`, comportement d'ordinateur.
    // ⛔ `components/ZoneDashboards.tsx` en est SORTI par la même story : son seul usage de
    // `useIsMobile` était le ⋯ propre au territoire, retiré. Deux décideurs pour un même menu
    // le feraient diverger d'un monde à l'autre, l'y remettre « pour un détail de carte »
    // rouvrirait le défaut de la capture iPhone.
    // ⛔ Ni `FichePromotedChartCard`, ni `FicheCrossFilterBindingBase`, ni `FilterCountBadge` :
    // ils lisent l'hôte du calque, jamais la largeur (l'entonnoir obéit au GESTE, R-1).
    'components/export/ChartExportButton.tsx',
    'components/dashboards/presentation/FunnelFraicheurPresentation.tsx',
    // Story `backlog-visites-1-moteur` (D1-16) : la bulle de visite devient une FEUILLE en bas
    // d'écran, pour ne jamais recouvrir la cible qu'elle désigne ; sous 1024 px depuis la story
    // `backlog-visites-8-habillage` (D8-5). C'est un rendu distinct (autre placement, cible
    // défilée vers le haut), décidé à un seul endroit : le prédicat est POSITIF (`estEtroit`,
    // `petit` ou `moyen`), donc sur `null`, bulle flottante.
    // ⛔ Ni `renduDriver.ts` ni `BulleVisite.tsx` : ils reçoivent le verdict en option.
    'components/visites/VisiteOrchestrateur.tsx',
    // Story `backlog-bandeau-3` (D3-13) : le menu de la page ne lit le gabarit QUE pour se FERMER
    // quand la fenêtre passe à 1024 px ou plus (`=== 'large'`, forme positive) ; sans cela il
    // resterait monté, `FocusLock` actif, sous une barre masquée. ⛔ Jamais pour rendre : la barre et
    // son absence au-dessus de 1024 px sont du CSS (`lg:hidden`).
    'components/navigation/MenuPage.tsx',
    'hooks/useGabarit.ts',
    'hooks/useIsMobile.ts',
  ]

  const IMPORT_SEUIL = /import\s+\{[^}]*\}\s+from\s+['"][^'"]*\/(useMediaQuery|useIsMobile|useGabarit)['"]/

  function importeurs(): string[] {
    return fichiersTs(RACINE)
      .filter(f => IMPORT_SEUIL.test(fs.readFileSync(f, 'utf8')))
      .map(f => path.relative(RACINE, f).split(path.sep).join('/'))
      .sort()
  }

  it('exactement les importeurs whitelistés — ni un de plus, ni un de moins', () => {
    expect(importeurs()).toEqual([...IMPORTEURS_ATTENDUS].sort())
  })

  it('le motif d’import mord réellement (anti-tautologie)', () => {
    expect(IMPORT_SEUIL.test("import { useIsMobile } from '../hooks/useIsMobile'")).toBe(true)
    expect(IMPORT_SEUIL.test("import { useGabarit } from '@/hooks/useGabarit'")).toBe(true)
    expect(IMPORT_SEUIL.test("import { useChartRamp } from '@/hooks/useChartRamp'")).toBe(false)
  })
})

/**
 * Story 28-3.3 / G11 — LA FORME NÉGATIVE DU PRÉDICAT DE GABARIT EST INTERDITE.
 *
 * ⚠️ Mode d'échec, et il est presque invisible : `useGabarit()` est TRI-ÉTAT et rend `null`
 * pendant le SSR et le premier rendu client. `null !== 'large'` vaut donc **`true`** — un
 * appelant qui écrit `useGabarit() !== 'large'` MONTE sa variante étroite sur un poste de
 * bureau, puis la démonte après hydratation. Le symptôme est un scintiller que personne ne
 * rattache à cette ligne trois semaines plus tard ; sur un composant coûteux, c'est le double
 * montage de MapLibre corrigé par `backlog-perf-accueil-payload` (F5).
 *
 * ⛔ **La docstring de `useGabarit` l'interdit déjà en toutes lettres** (« tout appelant qui
 * MONTE quelque chose de coûteux doit tester `=== 'large'` / `=== 'petit'`, jamais une valeur
 * par défaut »). Ce rideau existe parce qu'**une docstring ne rougit pas** — et parce que le
 * cadrage de 28-3.3 prescrivait justement cette forme, mot pour mot.
 *
 * Le motif couvre les TROIS valeurs de gabarit, pas seulement `'large'` : `!== 'petit'` et
 * `!== 'moyen'` portent exactement le même défaut (`null` les satisfait aussi), et n'auraient
 * aucune raison d'être tolérés une fois la leçon apprise. Vérifié à la pose : **zéro** occurrence
 * en code dans tout `src/**`, ce qui est la condition de pose d'une garde (une garde qui naît
 * avec des exemptions n'est plus une garde).
 *
 * Valve DISTINCTE de G2 : `gabarit-nul-exempt: <raison>`, **sur la ligne**. Une valve partagée
 * avec `gabarit-exempt:` aurait tu deux règles sans rapport d'un même commentaire.
 */
describe('28-3.3 / G11 — le prédicat de gabarit est positif', () => {
  const VALVE_NUL = /gabarit-nul-exempt:/
  /**
   * Les QUATRE formes négatives, pas seulement la première.
   *
   * ⛔ La version d'origine ne couvrait que `x !== 'large'`. Trois jumelles portent **exactement**
   * le même défaut (`null` les satisfait), compilent, et passaient le rideau sans un mot :
   *   - **Yoda** : `'large' !== gabarit`
   *   - **égalité lâche** : `gabarit != 'large'`
   *   - **négation d'égalité** : `!(gabarit === 'large')`
   * C'est la leçon littérale des quatre trous de motif trouvés en revue adverse de 28-1.4 :
   * une garde qui ne couvre qu'une écriture de la faute donne une confiance qu'elle n'a pas.
   *
   * ⚠️ Ce qu'il reste HORS de portée d'un motif, et qu'aucune regex n'attrapera : la branche
   * `else` (`if (g === 'large') return <Large/>; return <Feuille/>`), qui monte la variante
   * étroite sur `null` comme les quatre formes ci-dessus. Nommé ici pour que personne ne lise
   * le vert de ce rideau comme une preuve d'absence.
   */
  // ⚠️ 28-3.5 — le motif est PARTAGÉ (`src/test/motifGabaritNegatif.ts`) depuis qu'une seconde
  // garde l'emploie (la sonde de mutation de l'AC2 de 28-3.5, qui en avait recopié une version
  // plus faible : une seule des trois formes, et le nom de variable en dur). Deux copies
  // divergeraient en silence — l'une resterait verte pendant que l'autre mord.
  const NEGATIF = MOTIF_GABARIT_NEGATIF

  function violationsNegatif(): Ligne[] {
    return toutesLesLignes().filter(l => {
      if (!NEGATIF.test(l.texte)) return false
      if (VALVE_NUL.test(l.texte)) return false
      // ⛔ Les commentaires qui NOMMENT la forme interdite pour l'expliquer ne sont pas des
      // violations (décision D9 du fichier) : `FilterBar` et `FicheFiltres` documentent tous
      // deux pourquoi ils ne l'emploient pas. Les réécrire pour faire taire la garde serait
      // détruire la mémoire que la garde protège.
      if (estCommentaire(l.texte)) return false
      return true
    })
  }

  it("aucun `!== 'large'` (ni `'petit'`, ni `'moyen'`) en code dans src/**", () => {
    const v = violationsNegatif()
    expect(
      nommer(v),
      "`useGabarit()` rend `null` au premier rendu, et `null !== 'large'` vaut `true`. " +
        "Écrire le prédicat en POSITIF (`=== 'petit' || === 'moyen'`), ou poser " +
        `\`gabarit-nul-exempt: <raison>\` sur la ligne :\n  ${nommer(v).join('\n  ')}`,
    ).toEqual([])
  })

  it('le motif MORD sur les formes fautives (anti-tautologie)', () => {
    expect(NEGATIF.test("const enFeuille = useGabarit() !== 'large'")).toBe(true)
    expect(NEGATIF.test('const enFeuille = g !== "large"')).toBe(true)
    expect(NEGATIF.test("if (gabarit !==   'large') return null")).toBe(true)
    expect(NEGATIF.test("const etroit = gabarit !== 'petit'")).toBe(true)
    expect(NEGATIF.test("const x = gabarit !== 'moyen'")).toBe(true)
    // Les TROIS jumelles ajoutées en revue adverse — même défaut, autre écriture.
    expect(NEGATIF.test("const x = 'large' !== gabarit")).toBe(true) // Yoda
    expect(NEGATIF.test("const x = gabarit != 'large'")).toBe(true) // égalité lâche
    expect(NEGATIF.test("const x = !(gabarit === 'large')")).toBe(true) // négation d'égalité
    expect(NEGATIF.test('const x = !(g === "moyen")')).toBe(true)
  })

  it('le motif ÉPARGNE les formes innocentes (anti-faux-positif)', () => {
    // La forme PRESCRITE, qui doit évidemment passer.
    expect(NEGATIF.test("const enFeuille = gabarit === 'petit' || gabarit === 'moyen'")).toBe(false)
    // Un mot qui COMMENCE par un gabarit mais n'en est pas un.
    expect(NEGATIF.test("if (mode !== 'largeur') return")).toBe(false)
    expect(NEGATIF.test("if (v !== 'moyenne') return")).toBe(false)
    // Une comparaison négative sur autre chose qu'un gabarit.
    expect(NEGATIF.test("if (placement !== 'flux') return null")).toBe(false)
    // Le mot seul, hors comparaison.
    expect(NEGATIF.test('className="w-large"')).toBe(false)
    // Les formes POSITIVES, y compris négatives-d'autre-chose, restent innocentes.
    expect(NEGATIF.test("if (gabarit === 'large') return <Large />")).toBe(false)
    expect(NEGATIF.test("const x = !(mode === 'flux')")).toBe(false)
    expect(NEGATIF.test("const x = 'largeur' !== unite")).toBe(false)
  })

  it('la valve tait la ligne, et seulement la sienne', () => {
    expect(VALVE_NUL.test("const x = g !== 'large' /* gabarit-nul-exempt: raison */")).toBe(true)
    expect(VALVE_NUL.test("const x = g !== 'large'")).toBe(false)
  })

  it('la garde voit bien des fichiers (sinon elle passerait à vide)', () => {
    expect(toutesLesLignes().length).toBeGreaterThan(1000)
  })
})
