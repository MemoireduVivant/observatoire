// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC2, AC3, AC4) — **la porte d'accès au site, au pouce.**
 *
 * ## ⛔ Pourquoi une lecture de SOURCE et pas un rendu
 *
 * `/acces` n'est atteignable **ni en E2E ni en unitaire de rendu**, et ce n'est pas une
 * paresse de couverture :
 *
 * - **E2E** : le serveur Playwright tourne **sans base**, `getSiteAccessConfig()` replie sur
 *   `enabled: false`, et la page **redirige immédiatement** (`acces/page.tsx`, branche
 *   « Gate désactivée »). Tout le dépôt encode déjà ce fait sous la forme inverse
 *   (`skipIfAccessGateActive`, 15+ specs qui skippent *quand* le gate est actif).
 * - **Rendu jsdom** : la page est un Server Component `async` qui appelle `cookies()`,
 *   `headers()`, `getSiteAccessConfig()` et déclare une Server Action. La monter demande
 *   quatre mocks pour prouver quatre attributs de classe.
 *
 * ⇒ La preuve est ici (le remède **est posé**) plus AC9 `[MANUEL]` sur appareil réel (le
 * remède **soigne**). C'est modeste et c'est honnête, au précédent du shim `share_menu`,
 * de `default_world` et de `layers_config` : leur branche utile n'est pas non plus couvrable
 * en E2E, et leur preuve est unitaire.
 *
 * ⚠️ **`stripComments` est obligatoire** : sans lui, un commentaire qui *cite* la ligne
 * recherchée suffit à rendre la garde verte. C'est arrivé trois fois sur cet Epic.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

/**
 * ⚠️ **Ce que la garde exige est l'INTERPOLATION de la constante, pas la présence de sa
 * valeur.** Chercher `'min-w-11 min-h-11'` en littéral serait la faute exacte que la
 * constante existe pour empêcher : le test resterait vert sur un `className="… min-w-11
 * min-h-11"` recopié à la main, c'est-à-dire sur le septième « 44 px » dispersé.
 */
const INTERPOLE = /\$\{CIBLE_TACTILE_ISOLEE\}/

const SOURCE = stripComments(
  fs.readFileSync(path.resolve(__dirname, '..', 'acces', 'page.tsx'), 'utf8'),
)
const lignes = SOURCE.split('\n')

/**
 * La ou les lignes d'un bloc JSX ouvert par `motif`, jusqu'à sa fermeture `/>` ou `>`.
 *
 * ⛔ **La borne haute n'est pas une précaution de style, c'est ce qui empêche la garde de
 * mentir.** Sans elle, une balise ouvrante dont la fermeture change de forme (attributs
 * regroupés, `>` collé au dernier attribut, passage sur une seule ligne par Prettier) faisait
 * courir la boucle **jusqu'à la fin du fichier** : `BOUTON` valait alors tout le reste de la
 * source, et ses trois assertions positives (`INTERPOLE`, le centrage, `w-full sm:w-auto`)
 * passaient en trouvant ces motifs **sur le champ de saisie** — c'est-à-dire vertes sur un
 * bouton qui les a perdus. Le cas symétrique (`<input` introuvable) échouait bruyamment ; ce
 * cas-ci était MUET. Relevé en revue adverse le 2026-09-06.
 */
function bloc(motif: RegExp): string {
  const debut = lignes.findIndex((l) => motif.test(l))
  expect(debut, `bloc introuvable dans acces/page.tsx : ${motif}`).toBeGreaterThanOrEqual(0)
  const morceaux: string[] = []
  let ferme = false
  for (let i = debut; i < lignes.length; i++) {
    morceaux.push(lignes[i])
    if (/\/>\s*$/.test(lignes[i]) || (i > debut && /^\s*>\s*$/.test(lignes[i]))) {
      ferme = true
      break
    }
  }
  // ⛔ Rougir ICI, en nommant la cause, plutôt que de laisser les assertions se satisfaire
  // du voisin. Le message doit désigner la MISE EN FORME, pas le critère d'acceptation.
  expect(
    ferme,
    `bloc ${motif} non refermé dans acces/page.tsx : la mise en forme de la balise a changé, ` +
      `les assertions porteraient sur le reste du fichier au lieu du nœud visé`,
  ).toBe(true)
  return morceaux.join('\n')
}

const CHAMP = bloc(/<input$/)
const BOUTON = bloc(/<button$/)

describe('28-4.5 / AC2 — les deux contrôles de `/acces` atteignent la cible isolée', () => {
  it('le fichier IMPORTE la constante partagée (et ne la redéfinit pas)', () => {
    expect(SOURCE).toMatch(
      /import \{ CIBLE_TACTILE_ISOLEE \} from '@\/lib\/responsive\/touchTargets'/,
    )
    // ⛔ Le littéral recopié est refusé : c'est le geste que 28-1.6 a supprimé six fois.
    expect(SOURCE).not.toContain(CIBLE_TACTILE_ISOLEE)
    expect(SOURCE).not.toMatch(/min-h-\[44px\]|min-w-\[44px\]/)
  })

  it('le champ mot de passe porte la constante partagée (44 × 44)', () => {
    expect(CHAMP).toMatch(INTERPOLE)
  })

  it('le bouton « Accéder » porte la constante ET son contrat de centrage', () => {
    expect(BOUTON).toMatch(INTERPOLE)
    // Contrat d'emploi documenté sur la constante : un plancher sans centrage agrandit la
    // boîte et laisse le libellé dans un coin — la cible est atteinte et le rendu est faux.
    expect(BOUTON).toMatch(/inline-flex items-center justify-center/)
  })

  it('le bouton est pleine largeur sous 640, et redevient une pastille au-dessus', () => {
    // Seul contrôle de soumission d'un formulaire à un champ : il n'a aucune raison de
    // rester une pastille de 92 px (mesuré à 390 px, T0) au bas d'un écran de téléphone.
    expect(BOUTON).toMatch(/\bw-full sm:w-auto\b/)
  })

  it('⛔ aucun `h-11` imposé : le plancher n’est pas une taille', () => {
    // Sous-chaîne volontaire : attrape aussi `sm:h-11`.
    expect(CHAMP).not.toMatch(/h-11/)
    expect(BOUTON).not.toMatch(/(?<!min-)h-11/)
  })

  it('⛔ `CIBLE_TACTILE_ETENDUE` n’est PAS employée ici', () => {
    // Elle existe pour un contrôle logé dans un contenant plus PETIT que la cible (une croix
    // dans un champ). Aucun des deux n'est dans ce cas, et sa zone en pseudo-élément
    // recouvrirait le voisin.
    expect(SOURCE).not.toMatch(/CIBLE_TACTILE_ETENDUE/)
  })
})

describe('28-4.5 / AC3 — l’autocomplétion dit ce que la page fait', () => {
  it('le champ porte `autoComplete="current-password"`', () => {
    // F3 : le cookie posé vit 30 jours, le secret est partagé et persistant, il n'y a ni SMS
    // ni e-mail ni générateur dans tout le chemin. Ce n'est pas un code à usage unique.
    expect(CHAMP).toMatch(/autoComplete="current-password"/)
  })

  it('⛔ le champ ne porte AUCUN `inputMode` (le mot de passe site n’est pas numérique)', () => {
    // F2, mesuré aux deux sites du contrat : `admin/securite/actions.ts` valide
    // `password.length < 8` puis `bcrypt.hash` — aucun test de numéricité nulle part — et
    // `admin/securite/page.tsx` sert le champ de saisie en `type="password" minLength={8}`.
    // Un `inputMode="numeric"` afficherait un pavé numérique sur un secret alphabétique.
    // ⚠️ Assertion NÉGATIVE délibérée : la ligne d'Epic prescrivait l'inverse, et sans elle
    // un futur développeur la reposerait sans que rien ne rougisse.
    expect(SOURCE).not.toMatch(/inputMode/)
  })

  it('⛔ `one-time-code` n’apparaît nulle part', () => {
    // Sur iOS il branche l'heuristique du code reçu par SMS et ÉCARTE la proposition du
    // gestionnaire de mots de passe — c'est-à-dire le seul geste qui rende cette page
    // tenable au pouce.
    expect(SOURCE).not.toMatch(/one-time-code/)
  })

  it('`autoFocus` reste : la page n’a qu’un champ', () => {
    expect(CHAMP).toMatch(/autoFocus/)
  })
})

describe('28-4.5 / AC4 — le champ n’est plus sous le clavier', () => {
  const COQUILLE = lignes.find((l) => /min-h-screen flex items-start/.test(l)) ?? ''

  it('la carte est ancrée en haut sous 640, centrée à partir de `sm:`', () => {
    expect(COQUILLE, 'coquille de page introuvable').toMatch(
      /min-h-screen flex items-start sm:items-center justify-center/,
    )
  })

  it('⛔ elle réserve la zone sûre HAUTE, SUR LA MÊME LIGNE que l’ancrage', () => {
    // Centrée, la carte ne touchait aucun bord. Ancrée en haut, elle passe sous l'encoche
    // dès que `viewportFit: 'cover'` est posé — et il l'est, depuis 28-1.6.
    // ⚠️ Sur la MÊME LIGNE, jamais « quelque part dans le fichier » : c'est l'exigence de
    // `zonesSures.28-1-6.test.ts`, et un `env()` posé ailleurs dans le même fichier
    // rendrait les deux gardes vertes sur un ancrage qui ne réserve rien.
    expect(COQUILLE).toMatch(/env\(safe-area-inset-top\)/)
  })

  it('⛔ `min-h-screen` est CONSERVÉ, non converti en `dvh`', () => {
    // R5 exempte nommément les `min-h-*` de centrage des pages de service, et 28-4.4 est
    // propriétaire de la question `h-screen`/`min-h-screen` → `dvh` (14 sites en périmètre).
    // Le convertir ici volerait la décision à la story qui doit la trancher, sur un
    // échantillon d'un. ⛔ Et `dvh` ne réglerait pas ce défaut : il suit le chrome du
    // navigateur, pas le clavier virtuel. Le remède est la mise en page.
    expect(SOURCE).toMatch(/min-h-screen/)
    expect(SOURCE).not.toMatch(/dvh/)
  })
})

describe('28-4.5 — anti-tautologie : les prédicats mordent sur un témoin', () => {
  it('la coquille d’AVANT la story est refusée par le même prédicat', () => {
    const temoin = '    <div className="min-h-screen flex items-center justify-center px-4">'
    expect(/min-h-screen flex items-start sm:items-center/.test(temoin)).toBe(false)
  })

  it('un contrôle SANS la constante est refusé par le même prédicat', () => {
    const temoin = '            className="py-2 px-4 rounded-lg text-white text-sm font-medium"'
    expect(INTERPOLE.test(temoin)).toBe(false)
  })

  it('⛔ un contrôle qui RECOPIE la valeur au lieu de l’interpoler est refusé aussi', () => {
    // Sans cette assertion, la garde se laisserait satisfaire par le geste qu'elle interdit.
    const temoin = `            className="py-2 px-4 ${CIBLE_TACTILE_ISOLEE}"`
    expect(INTERPOLE.test(temoin)).toBe(false)
  })
})
