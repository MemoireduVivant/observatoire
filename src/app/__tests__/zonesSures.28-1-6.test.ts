// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V5) — **AC7 + AC8, zones sûres iOS.**
 *
 * ⚠️ **Ce que ce fichier NE prouve PAS, et qu'il ne faut pas prétendre.** Aucun test
 * automatique ne peut montrer que `env(safe-area-inset-bottom)` réserve réellement des
 * pixels : JSDOM n'évalue pas `env()`, et un navigateur headless n'a ni encoche ni barre
 * d'outils. La preuve est **AC9, `[MANUEL]`, sur appareil réel**. Ce fichier prouve deux
 * choses plus modestes et néanmoins nécessaires : (1) le **prérequis** est là ; (2) les six
 * ancrages le **consomment**.
 *
 * ⛔ **Pourquoi le prérequis et les paddings ne se séparent pas** (F8/D5). Sans
 * `viewport-fit=cover`, iOS Safari place la webview À L'INTÉRIEUR de la zone sûre et
 * `env(safe-area-inset-bottom)` évalue à `0px` : un `pb-[env(...)]` posé seul est
 * **exactement inerte**, passe toute la CI, est mergé, et laisse le code AVEC L'AIR d'être
 * corrigé. C'est le mode d'échec muet le plus coûteux du lot. Et la réciproque est vraie :
 * `viewportFit: 'cover'` seul étend la webview SOUS l'indicateur d'accueil et rend les six
 * ancrages **plus bas qu'avant**. ⇒ Un seul commit, jamais l'un sans l'autre. C'est ce que
 * ce fichier verrouille : les deux moitiés y sont assertées ENSEMBLE.
 *
 * ⛔ **La zone sûre a DEUX bords, et la première version de cette garde n'en voyait qu'un**
 * (relevé en revue adverse, 2026-09-05). `viewport-fit=cover` ne descend pas seulement la
 * webview sous l'indicateur d'accueil : il la **remonte sous la barre d'état et l'encoche**,
 * de 47 à 59 px en portrait. Le dépôt ne portait alors **aucune** occurrence de
 * `safe-area-inset-top`, et la conséquence n'était pas cosmétique : le bouton « Quitter le
 * mode présentation » (`fixed top-4`, 16 px) et celui du drawer `/especes` (`p-3`, 12 px)
 * passaient **entièrement** sous la barre d'état, c'est-à-dire **intappables** — un plein
 * écran dont on ne peut plus sortir. La story ne posait le prérequis que pour le bas ; elle
 * dégradait donc le haut sur les six surfaces visiteur, et **aucun test ne rougissait**,
 * parce que la garde ne cherchait que `bottom`. Les deux bords sont désormais assertés.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const code = (rel: string) => stripComments(fs.readFileSync(path.join(SRC, rel), 'utf8'))

/** La réserve, telle qu'elle doit apparaître au point d'usage. */
const RESERVE = /env\(safe-area-inset-bottom\)/

/**
 * Les six ancrages bas de F9, avec le motif qui les identifie dans leur fichier. Le motif
 * cible la LIGNE d'ancrage, pas le fichier entier : sans lui, un `env()` posé n'importe où
 * ailleurs dans le même fichier rendrait la garde verte.
 */
const ANCRAGES: ReadonlyArray<{ fichier: string; quoi: string; ligne: RegExp }> = [
  // Monté dans le RootLayout ⇒ présent sur TOUTES les pages. Le plus rentable des six.
  { fichier: 'components/ui/Toaster.tsx', quoi: 'la pile de toasts', ligne: /className="fixed bottom-/ },
  { fichier: 'components/PresentationOverlay.tsx', quoi: "l'indicateur « graphique i / N »", ligne: /className="fixed bottom-/ },
  // `absolute` enfant direct d'un `fixed inset-0` ⇒ son offset parent EST le viewport.
  { fichier: 'components/especes/PhotoLightbox.tsx', quoi: 'le compteur « i / N » de la lightbox', ligne: /className="absolute bottom-/ },
  // Story backlog-bandeau-7 (D7-9) : le bas du drawer de `/especes` est désormais le pied du menu
  // (« Voir N espèces »), qui porte la réserve basse ; son corps n'en porte plus.
  { fichier: 'components/filters/FilterSheetFooter.tsx', quoi: 'le pied du menu de la page (variante `menu`)', ligne: /className="sticky bottom-0 z-10 shrink-0 border-t border-black\/10 sidebar-overlay-solid px-4 pt-3 pb-/ },
  { fichier: 'app/HomePageClient.tsx', quoi: 'le bas de la Sidebar du menu mobile', ligne: /flex-1 min-h-0 overflow-hidden m-3/ },
  // Depuis backlog-smartphone-1 (D11) la position vit dans la source partagée, pas dans le composant.
  { fichier: 'lib/carte/positionBasDeCarte.ts', quoi: 'la légende du choroplèthe', ligne: /'absolute z-10 left-3 right-\[3\.375rem\] w-fit bottom-\[calc\(0\.75rem_/ },
  // ⛔ Story 28-4.3a — la feuille « À propos » de l'accueil espèces, en gabarits étroits.
  // Elle entre dans cet inventaire pour une raison précise, relevée en revue adverse le
  // 2026-09-07 : sa spec E2E croyait garder cette réserve et ne le pouvait pas. Chromium
  // headless évalue `env(safe-area-inset-bottom)` à **0px**, donc aucune mesure de pixels ne
  // distingue la réserve d'un simple `pb-2`. Cette garde STATIQUE est le seul endroit du
  // dépôt où la réserve peut réellement mordre.
  // ⚠️ Story backlog-mobile-7 (revirement M6) : la feuille n'est plus ancrée en bas, elle est
  // PLEIN ÉCRAN et touche les DEUX bords. La réserve basse vit sur le conteneur du contenu
  // (la signature et la fin du texte passeraient sinon sous la barre d'accueil iOS) ; la
  // réserve haute, sur la racine, est gardée dans `ANCRAGES_HAUTS`.
  { fichier: 'app/especes/EspecesPageClient.tsx', quoi: 'le bas de la feuille « À propos »', ligne: /className="flex-1 min-h-0 flex flex-col pb-\[calc\(0\.5rem_\+_env/ },
  // ⛔ Story 28-3.5 — `ShareExportModal.tsx` était jusqu'ici un FAUX POSITIF NOMMÉ (voir plus
  // bas), au motif exact que « les modales CENTRÉES ne touchent aucun bord ». Le motif était
  // juste, et il a cessé de l'être : sous le gabarit `petit`, la modale devient une FEUILLE
  // ANCRÉE EN BAS, et son pied porte la seule sortie atteignable au pouce. Le fichier change
  // donc d'inventaire — il n'est pas exempté, il est GARDÉ.
  // ⚠️ Le motif vise la LIGNE du pied (`data-testid="share-sheet-footer"` + la classe qui
  // suit) : ses DEUX `bottom-0` historiques — soulignement de l'onglet actif, dégradé de
  // défilement — doivent rester SANS réserve, et un test distinct plus bas le vérifie.
  { fichier: 'components/export/ShareExportModal.tsx', quoi: 'le pied de la feuille de partage', ligne: /className="flex shrink-0 items-center justify-end border-t border-green-900\/10 px-4 pt-3 pb-/ },
  // L'ÉCRAN SUIVANT d'une feuille plein écran (backlog-smartphone-3 D6 ; c'était le pied du
  // second niveau de Partager, `FeuilleNiveau2.tsx`, avant que P6-1 ne retire ce pied). Sans
  // pied, son corps défilant est le dernier élément au ras du bas, et la fin de son contenu
  // passerait sous la barre d'accueil sans cette réserve. Depuis backlog-smartphone-4 (P6-5),
  // l'écran de choix multiple a un pied (« ← Retour · N espèces ») : la réserve passe alors au
  // pied. Deux ancrages, donc : la branche « sans pied » du corps, et le pied.
  { fichier: 'components/filters/FeuilleEcranSuivant.tsx', quoi: "le corps de l'écran suivant d'une feuille, sans pied", ligne: /pied \? 'pb-3' : 'pb-/ },
  { fichier: 'components/filters/FeuilleEcranSuivant.tsx', quoi: "le pied de l'écran suivant d'une feuille", ligne: /className="shrink-0 border-t border-black\/10 px-4 pt-3 pb-/ },
  // Story backlog-smartphone-10, le bandeau de l'étiquette tactile, fixé en bas : son bouton
  // « Filtrer sur … » passerait sous la barre d'accueil.
  { fichier: 'components/ui/BandeauEtiquette.tsx', quoi: "le bandeau de l'étiquette tactile", ligne: /const POSITION_BAS = 'bottom-0 pb-/ },
]

/** La réserve HAUTE — l'autre bord, que `viewport-fit=cover` ouvre en même temps. */
const RESERVE_HAUTE = /env\(safe-area-inset-top\)/

/**
 * Les ancrages HAUTS : tout ce qui touche le haut du viewport et se retrouve sous la barre
 * d'état dès que `viewportFit: 'cover'` est posé. Deux familles, un seul remède :
 *   - les **coquilles pleine hauteur** (`h-svh … overflow-hidden`, `h-screen` avant 28-4.4),
 *     qui ne peuvent pas
 *     défiler pour rattraper ce qui passe dessous ;
 *   - les **contrôles ancrés** (`fixed top-*`, en-tête d'un `fixed inset-0`), dont deux
 *     étaient purement et simplement inatteignables.
 * ⚠️ Les modales CENTRÉES n'y figurent pas, pour la même raison qu'au bas : elles ne
 * touchent aucun bord.
 */
const ANCRAGES_HAUTS: ReadonlyArray<{ fichier: string; quoi: string; ligne: RegExp }> = [
  // ⚠️ Story 28-4.4 — l'ancre suit la coquille : `h-screen` est devenu `h-svh` (D3, l'unité
  // qui ne bouge pas avec la barre d'URL, choisie contre `dvh` parce que ces deux shells
  // hébergent `usePanZoom`). ⛔ Ne pas relâcher le motif en une regex qui accepterait
  // n'importe quelle hauteur : l'ancre vaut par sa précision.
  { fichier: 'app/HomePageClient.tsx', quoi: "la coquille pleine hauteur de l'accueil territoire", ligne: /className="h-svh flex flex-col overflow-hidden/ },
  // Story backlog-bandeau-7 (D7-1) : le drawer du menu mobile de l'accueil territoire n'a plus de
  // racine à lui. Il est le dialogue du menu de la page (`DialogueMenu`), dont le haut est
  // l'en-tête de feuille : la réserve haute y vit, gardée par la ligne `EnteteFeuille` ci-dessous.
  { fichier: 'app/especes/EspecesPageClient.tsx', quoi: "la coquille pleine hauteur de l'accueil espèces", ligne: /className="h-svh flex flex-col overflow-hidden/ },
  // ⛔ Story backlog-smartphone-2 (D3) — l'en-tête de TOUTE feuille plein écran : le tiroir
  // Espèce, « À propos », le Sommaire et la feuille de filtres. Le bouton « Fermer » du tiroir
  // vivait à 12 px du haut, et sous l'encoche le tiroir ne se fermait plus : la réserve vit
  // désormais dans la rangée de l'en-tête, qui est toujours le haut de la feuille. Les deux
  // racines de `/especes` qui la portaient ne la portent plus (voir le `describe` « pas de
  // double réserve » plus bas).
  // backlog-sommaire-3a : la couleur du filet a quitté la rangée (elle dépend de la peinture, `FILET`).
  { fichier: 'components/ui/EnteteFeuille.tsx', quoi: "l'en-tête des feuilles plein écran", ligne: /flex shrink-0 items-center gap-2 border-b px-4 pb-3/ },
  // ⛔ Le cas le plus grave : un plein écran dont le bouton de sortie passait sous la barre d'état.
  { fichier: 'components/PresentationOverlay.tsx', quoi: 'le bouton « Quitter le mode présentation »', ligne: /className="fixed top-/ },
  { fichier: 'app/territoire/[type]/[code]/TerritoirePageClient.tsx', quoi: 'la bannière « mode présentation »', ligne: /className="fixed top-0 left-0 right-0/ },
  { fichier: 'app/territoire/[type]/[code]/TerritoirePageClient.tsx', quoi: 'la page territoire en flux', ligne: /min-h-screen w-full full-width-layout/ },
  { fichier: 'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx', quoi: 'la page de comparaison en flux', ligne: /min-h-screen w-full full-width-layout/ },
  { fichier: 'components/export/ChartFullscreenDialog.tsx', quoi: "l'en-tête du graphique plein écran", ligne: /className="fixed inset-0 z-9999 flex flex-col/ },
  // Point d'entrée UNIQUE des trois fiches : une seule réserve les couvre toutes.
  { fichier: 'components/fiche-taxon/FicheShell.tsx', quoi: 'la coquille des fiches espèce et taxon', ligne: /min-h-\[60vh\] w-full full-width-layout/ },
  // ⛔ Story 28-4.5 (AC4) — la carte de `/acces` ne touchait AUCUN bord tant qu'elle était
  // centrée verticalement ; c'est l'ancrage haut posé par 28-4.5 (pour sortir le champ de
  // sous le clavier virtuel) qui la fait passer sous l'encoche. Le motif cible la LIGNE
  // d'ancrage : il rougit si quelqu'un remet `items-center` sans réserve.
  { fichier: 'app/acces/page.tsx', quoi: "la porte d'accès au site", ligne: /className="min-h-screen flex items-start/ },
  // Story backlog-smartphone-10 (P3-4c) : le même bandeau, basculé en haut quand le toucher tombe
  // dans la bande qu'il couvrirait en bas.
  { fichier: 'components/ui/BandeauEtiquette.tsx', quoi: "le bandeau de l'étiquette tactile en haut", ligne: /const POSITION_HAUT = 'top-0 pt-/ },
]

describe('28-1.6 / AC7 — le prérequis viewport est déclaré', () => {
  const LAYOUT = code('app/layout.tsx')

  it("`layout.tsx` exporte un `viewport` typé `Viewport` (export App Router, pas de <meta> manuel)", () => {
    expect(LAYOUT).toMatch(/export const viewport:\s*Viewport\b/)
    expect(LAYOUT).toMatch(/import type \{[^}]*\bViewport\b[^}]*\} from 'next'/)
  })

  it("⛔ il porte `viewportFit: 'cover'` — sans lui les six ancrages sont INERTES (F8)", () => {
    expect(LAYOUT).toMatch(/viewportFit:\s*'cover'/)
  })

  it('il conserve la largeur et l’échelle du défaut Next (aucune régression de zoom)', () => {
    expect(LAYOUT).toMatch(/width:\s*'device-width'/)
    expect(LAYOUT).toMatch(/initialScale:\s*1\b/)
    // ⛔ Jamais `maximumScale` ni `userScalable: false` : couper le zoom est un échec WCAG 1.4.4.
    expect(LAYOUT).not.toMatch(/userScalable:\s*false/)
    expect(LAYOUT).not.toMatch(/maximumScale/)
  })

  it('⛔ aucune balise <meta name="viewport"> manuelle ne double l’export', () => {
    expect(LAYOUT).not.toMatch(/name="viewport"/)
  })
})

describe('28-1.6 / AC8 — les six ancrages bas réservent la zone sûre', () => {
  it.each(ANCRAGES)('$fichier — $quoi', ({ fichier, ligne }) => {
    const lignes = code(fichier).split('\n')
    const cibles = lignes.filter((l) => ligne.test(l))
    // Si le motif ne trouve plus sa ligne, le fichier a bougé : rougir ICI plutôt que de
    // laisser la garde devenir silencieusement vide (`[].every(...)` vaut `true`).
    expect(cibles.length, `motif d'ancrage introuvable dans ${fichier}`).toBeGreaterThan(0)
    for (const l of cibles) expect(l).toMatch(RESERVE)
  })
})

describe('28-1.6 / AC8 — les ancrages HAUTS réservent la zone sûre (l’autre bord de `cover`)', () => {
  it.each(ANCRAGES_HAUTS)('$fichier — $quoi', ({ fichier, ligne }) => {
    const lignes = code(fichier).split('\n')
    const cibles = lignes.filter((l) => ligne.test(l))
    expect(cibles.length, `motif d'ancrage haut introuvable dans ${fichier}`).toBeGreaterThan(0)
    for (const l of cibles) expect(l).toMatch(RESERVE_HAUTE)
  })

  it("⛔ le dépôt ne peut plus poser `cover` en ne traitant qu'un seul bord", () => {
    // Le prérequis ouvre les DEUX bords : si l'un des deux inventaires se vide, la
    // symétrie est rompue et c'est exactement la faute que la revue a trouvée.
    expect(ANCRAGES.length).toBeGreaterThan(0)
    expect(ANCRAGES_HAUTS.length).toBeGreaterThan(0)
  })
})

/**
 * Story backlog-smartphone-2 (D3) — la réserve haute des deux feuilles plein écran de `/especes`
 * est portée par `EnteteFeuille`. La laisser AUSSI sur leur racine la compterait deux fois : sur un
 * iPhone à encoche, le titre et le X descendraient de toute la hauteur de la barre d'état en plus.
 */
describe('backlog-smartphone-2 / D3 — pas de double réserve haute sur les feuilles de /especes', () => {
  // Story backlog-bandeau-7 (D7-1) : le tiroir Espèce n'a plus de racine dans ce fichier. Il est le
  // dialogue du menu de la page (`MenuPage.tsx`), dont la racine ne porte aucune réserve haute.
  const RACINES: ReadonlyArray<{ quoi: string; ligne: RegExp }> = [
    { quoi: 'la feuille « À propos »', ligne: /className="fixed inset-0 z-50 flex h-\[100dvh\] flex-col sidebar-overlay-solid/ },
  ]
  it.each(RACINES)('$quoi : la racine ne porte pas la réserve haute', ({ ligne }) => {
    const cibles = code('app/especes/EspecesPageClient.tsx').split('\n').filter((l) => ligne.test(l))
    expect(cibles.length, 'motif de racine introuvable dans EspecesPageClient.tsx').toBe(1)
    expect(cibles[0]).not.toMatch(RESERVE_HAUTE)
  })

  it('la feuille « À propos » rend l’en-tête qui porte la réserve ; le tiroir, par le dialogue du menu', () => {
    const rendus = code('app/especes/EspecesPageClient.tsx').match(/<EnteteFeuille\b/g) ?? []
    expect(rendus).toHaveLength(1)
    expect(code('app/especes/EspecesPageClient.tsx')).toMatch(/<DialogueMenu\b[^>]*\bid="especes-mobile-drawer"/)
    expect(code('components/navigation/MenuPage.tsx')).toMatch(/<EnteteFeuille\b/)
    const racineMenu = code('components/navigation/MenuPage.tsx').split('\n').filter((l) => /className="fixed inset-0 z-50 flex h-\[100dvh\] flex-col border-0 sidebar-overlay-solid/.test(l))
    expect(racineMenu).toHaveLength(1)
    expect(racineMenu[0]).not.toMatch(RESERVE_HAUTE)
  })
})

describe('28-1.6 / AC8 — les faux positifs nommés ne sont PAS touchés', () => {
  /**
   * ⚠️ **28-3.5 a CHANGÉ cette assertion, et il faut dire pourquoi.** Elle affirmait que
   * `ShareExportModal.tsx` « ne gagne aucune réserve de zone sûre », parce que ses deux
   * `bottom-0` n'ancrent rien au viewport : le soulignement de l'onglet ACTIF (qui vit en HAUT
   * de la modale) et le dégradé de défilement horizontal de la barre d'onglets. Le raisonnement
   * reste juste POUR EUX — leur donner une réserve décollerait un soulignement de son onglet.
   *
   * Mais le fichier, lui, a cessé d'être un faux positif : sa feuille `petit` est ancrée en bas
   * et porte un pied. Le fichier est donc passé dans `ANCRAGES` (plus haut), et ce qui subsiste
   * ici est l'assertion PRÉCISE qui reste vraie : **ces deux lignes-là** n'ont aucune réserve.
   *
   * ⛔ Ne pas remplacer ce test par un `not.toMatch(RESERVE)` sur le fichier entier : il
   * rougirait sur le pied, et le remède serait de retirer la réserve du pied — c'est-à-dire de
   * casser exactement ce que la story a posé.
   */
  it('les deux `bottom-0` de `ShareExportModal.tsx` restent SANS réserve', () => {
    const lignes = code('components/export/ShareExportModal.tsx').split('\n')
    const cibles = lignes.filter((l) => /bottom-0/.test(l))
    // Sans ce garde-fou, un renommage viderait la garde en silence (`[].every` vaut `true`).
    expect(cibles.length, 'aucun `bottom-0` trouvé — le fichier a bougé').toBeGreaterThan(0)
    for (const l of cibles) expect(l, l.trim()).not.toMatch(RESERVE)
  })

  it('les modales CENTRÉES restent intactes (elles ne touchent aucun bord)', () => {
    for (const f of ['components/ui/InfoModal.tsx', 'components/export/PinModal.tsx']) {
      expect(code(f), f).not.toMatch(RESERVE)
    }
  })
})

describe('28-1.6 / AC8 — anti-tautologie : le rideau mord sur un témoin', () => {
  it('un ancrage SANS réserve est refusé par le même prédicat', () => {
    const temoin = '      <div className="fixed bottom-4 right-4 z-9999 flex flex-col gap-2">'
    expect(RESERVE.test(temoin)).toBe(false)
  })

  it('un ancrage HAUT sans réserve est refusé par le même prédicat', () => {
    expect(RESERVE_HAUTE.test('        className="fixed top-4 right-4 z-50 p-2 rounded-full"')).toBe(false)
    expect(
      RESERVE_HAUTE.test('        className="fixed top-[calc(1rem_+_env(safe-area-inset-top))] right-4"'),
    ).toBe(true)
  })

  it('⛔ le rideau du BAS ne se laisse pas satisfaire par une réserve du HAUT', () => {
    // Sans cette assertion, `pt-[env(safe-area-inset-top)]` posé dans le même fichier
    // rendrait vert un ancrage bas qui n'a aucune réserve.
    expect(RESERVE.test('className="fixed top-[calc(1rem_+_env(safe-area-inset-top))]"')).toBe(false)
  })

  it('le même ancrage AVEC réserve est accepté', () => {
    const temoin =
      '      <div className="fixed bottom-[calc(1rem_+_env(safe-area-inset-bottom))] right-4 z-9999">'
    expect(RESERVE.test(temoin)).toBe(true)
  })
})
