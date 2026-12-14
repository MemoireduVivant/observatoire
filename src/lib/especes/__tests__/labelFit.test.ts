// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-8 — tests du module UNIQUE des règles de label (`labelFit.ts`).
 *
 * Ce fichier FUSIONNE, **sans qu'une assertion bouge**, les deux suites qui vivaient séparément :
 *  · `src/lib/especes/__tests__/sunburstLabels.test.ts` (dimensionnement + ellipsis) ;
 *  · `src/lib/__tests__/treeLabelThreshold.test.ts`     (barème ABSOLU de l'Arbre).
 * Leur immobilité est la preuve que le déménagement est verbatim (AC-8a / AC-8j).
 *
 * Y sont ajoutées les tables neuves de 26-8 : monotonie de `fitLabel` (AC-8b), non-débordement
 * (AC-8d).
 *
 * ⭐⭐ **Story 26-13 — les suites du LOD PAR RANG ont été SUPPRIMÉES d'ici** : `visibleDepth`
 * (ex-AC-8c), `nextVisibleDepth` (ex-AC-8h), `labelAllowedAtDepth` (ex-AC-8f),
 * `verticalAllowedAtDepth` (ex-AC-4d). ⛔ **Ne pas les ressusciter** : elles verrouillaient un proxy
 * réfuté devant l'écran (le rang ne prédit la place que sur 2 surfaces / 4), et un test vert sur une
 * règle fausse est plus coûteux que pas de test du tout. `git log` les conserve.
 *
 * ⚠️ Les tests d'ORIENTATION (`fitOrientedLabel`, AC-4b) survivent INTACTS, et c'est le point : ce
 * qui a été retiré, c'est le *droit d'écrire selon le rang*, jamais la règle qui décide *comment*
 * une case porte son texte. `appliquerParente` (26-13, AC-7) les rejoint en fin de fichier.
 */
import { describe, it, expect } from 'vitest'
import {
  CHAR_RATIO,
  LABEL_PAD,
  MIN_FONT_SCREEN,
  MIN_LABEL_CHARS,
  MIN_LABEL_CHARS_VERTICAL,
  MIN_TRUNCATED_LENGTH_SCREEN,
  MIN_TRUNCATED_LENGTH_SCREEN_VERTICAL,
  VERTICAL_RATIO,
  appliquerParente,
  fitLabel,
  fitOrientedLabel,
  fitRadialLabel,
  labelVisibleAtRelativeZoom,
  especeTreeLabelFontSize,
  MAX_FONT_SCREEN,
  truncateToChars,
} from '../labelFit'
import { ESPECE_LEAF_PITCH } from '../treeNaturalSize'

/**
 * Story `backlog-couronne-labels-2` (D2-3) : la politique RÉTRÉCISSANTE (police dans `[7, 15]`)
 * n'est plus servie par `fitRadialLabel`, devenu la politique à taille imposée de la Couronne. Elle
 * vit derrière `fitLabel` (et donc `fitOrientedLabel`), ses trois surfaces pavées. Les cas qui la
 * décrivent l'appellent ici à l'échelle 1, arguments dans l'ordre historique : même politique, mêmes
 * nombres, aucune assertion déplacée.
 */
const retrecir = (texte: string, length: number, cross: number, minChars?: number) =>
  fitLabel({ length, cross }, texte, 1, minChars)

// ─── Story `backlog-couronne-labels-2` : la taille IMPOSÉE de la Couronne ────

describe('fitRadialLabel — AC1 : la taille est imposée par le rôle, jamais rétrécie', () => {
  it('un mot qui tient s’écrit entier, à la taille demandée', () => {
    expect(fitRadialLabel('Bufonidés', 11, 200, 40)).toEqual({
      text: 'Bufonidés',
      fontScreen: 11,
      visible: true,
      truncated: false,
    })
  })

  it('un mot trop long est tronqué par « … » À LA TAILLE DEMANDÉE, jamais plus petit', () => {
    // 60 px à 11 px de police : ⌊60 / (11 × 0,58)⌋ = 9 caractères, 8 réels + « … ».
    const f = fitRadialLabel('Sphaerodactylidae', 11, 60, 40)
    expect(f.visible).toBe(true)
    expect(f.truncated).toBe(true)
    expect(f.text).toBe('Sphaerod…')
    expect(f.fontScreen).toBe(11)
  })

  it('l’ancien rétrécissement aurait écrit ce mot ENTIER plus petit : c’est l’hétérogénéité retirée', () => {
    // Témoin : même place, la politique rétrécissante écrit le mot entier sous 11 px.
    const avant = retrecir('Sphaerodactylidae', 90, 40)
    expect(avant.truncated).toBe(false)
    expect(avant.fontScreen).toBeLessThan(11)
    const apres = fitRadialLabel('Sphaerodactylidae', 11, 90, 40)
    expect(apres.fontScreen).toBe(11)
    expect(apres.truncated).toBe(true)
  })

  it('une troncature qui passerait sous le plancher de sens rend HIDDEN', () => {
    // 25 px à 11 px : ⌊25 / 6,38⌋ = 3 caractères, 2 réels + « … » < 3 ⇒ rien.
    expect(fitRadialLabel('Sphaerodactylidae', 11, 25, 40).visible).toBe(false)
    // Un nom court COMPLET n'est pas un moignon : il s'écrit.
    expect(fitRadialLabel('Aix', 11, 25, 40)).toMatchObject({ text: 'Aix', visible: true, truncated: false })
  })

  it('une épaisseur insuffisante pour la taille demandée rend HIDDEN, quelle que soit la course', () => {
    // 11 / 0,82 ≈ 13,41 px d'épaisseur exigés.
    expect(fitRadialLabel('Ranidés', 11, 500, 13).visible).toBe(false)
    expect(fitRadialLabel('Ranidés', 11, 500, 13.5).visible).toBe(true)
  })

  it('propriété : tout fit visible porte EXACTEMENT la taille demandée', () => {
    const textes = ['Aix', 'Ranidés', 'Bufonidés', 'Sphaerodactylidae', 'Phyllodactylidés', 'Érebidés'.normalize('NFD'), 'A𝔅Cdefghijk']
    for (const font of [11, 12, 16]) {
      for (const texte of textes) {
        for (const len of [0, 5, 12, 20, 25, 33, 40, 60, 90, 140, 400]) {
          for (const cross of [0, 5, 13, 14, 20, 80]) {
            const f = fitRadialLabel(texte, font, len, cross)
            if (f.visible) {
              expect(f.fontScreen, `${texte} ${font} ${len} ${cross}`).toBe(font)
              // Aucun débordement de la course, à la taille imposée.
              expect([...f.text].length * CHAR_RATIO * font).toBeLessThanOrEqual(len + 1e-9)
              // Jamais un moignon : entier, ou au moins 3 lettres réelles avant « … ».
              if (f.truncated) expect([...f.text].length - 1).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
            }
          }
        }
      }
    }
  })

  it('un accent DÉCOMPOSÉ rend exactement ce que rend la forme composée (NFC en tête)', () => {
    for (const len of [20, 30, 40, 50, 60, 80]) {
      expect(fitRadialLabel('Érebidés'.normalize('NFD'), 11, len, 40)).toEqual(fitRadialLabel('Érebidés', 11, len, 40))
    }
  })

  it('entrées dégénérées (vide, espaces, `NaN`, taille nulle) ⇒ HIDDEN, jamais un `<text>` fantôme', () => {
    expect(fitRadialLabel('', 11, 100, 40).visible).toBe(false)
    expect(fitRadialLabel('   ', 11, 100, 40).visible).toBe(false)
    expect(fitRadialLabel('Ranidés', 11, NaN, 40).visible).toBe(false)
    expect(fitRadialLabel('Ranidés', 11, 100, NaN).visible).toBe(false)
    expect(fitRadialLabel('Ranidés', NaN, 100, 40).visible).toBe(false)
    expect(fitRadialLabel('Ranidés', 0, 100, 40).visible).toBe(false)
  })

  it('un plancher dégénéré (`NaN`) retombe sur le plancher horizontal, jamais sur « aucun »', () => {
    expect(fitRadialLabel('Sphaerodactylidae', 11, 25, 40, NaN)).toEqual(fitRadialLabel('Sphaerodactylidae', 11, 25, 40))
  })

  it('un zoom ne retire jamais un caractère (course × scale croissante)', () => {
    for (const texte of ['Sphaerodactylidae', 'Phyllodactylidés', 'Ranidés']) {
      let precedent = 0
      for (const scale of [0.5, 1, 1.5, 2, 4, 8]) {
        const f = fitRadialLabel(texte, 11, 53 * scale, 20 * scale)
        const n = f.visible ? [...f.text].length : 0
        expect(n).toBeGreaterThanOrEqual(precedent)
        precedent = n
      }
    }
  })
})

// ─── Déplacé VERBATIM de `sunburstLabels.test.ts` ────────────────────────────

describe('politique rétrécissante (`fitLabel`) — dimensionne pour écrire le mot ENTIER (fix zoom)', () => {
  it('mot court, espace confortable → mot entier, police dans [7, 15]', () => {
    const f = retrecir('Oiseaux', 120, 40)
    expect(f.visible).toBe(true)
    expect(f.text).toBe('Oiseaux')
    expect(f.fontScreen).toBeGreaterThanOrEqual(7)
    expect(f.fontScreen).toBeLessThanOrEqual(15)
  })

  it('espace ÉNORME (zoom) → police plafonnée à 15, jamais disproportionnée, mot entier', () => {
    const f = retrecir('Insectes', 5000, 5000)
    expect(f.visible).toBe(true)
    expect(f.text).toBe('Insectes')
    expect(f.fontScreen).toBe(15)
  })

  it('la police GRANDIT avec l’espace (fin des « grandes marges » : le texte remplit le segment)', () => {
    // Espaces choisis SOUS le plafond de 15 (sinon les deux plafonnent) : mot long, cross large.
    const petit = retrecir('Lepidopteres', 60, 40)
    const grand = retrecir('Lepidopteres', 90, 40)
    expect(petit.fontScreen).toBeLessThan(15)
    expect(grand.fontScreen).toBeGreaterThan(petit.fontScreen)
  })

  it('secteur trop fin (hauteur d’arc minuscule) → masqué', () => {
    const f = retrecir('Coléoptères', 200, 2)
    expect(f.visible).toBe(false)
  })

  it('mot long dans un espace radial court → tronqué à la police plancher, pas de crash', () => {
    const f = retrecir('Lepidoptera-tres-long-nom', 60, 40)
    expect(f.visible).toBe(true)
    expect(f.text.endsWith('…')).toBe(true)
    expect(f.fontScreen).toBe(7)
  })

  it('entrées dégénérées → masqué', () => {
    expect(retrecir('', 100, 100).visible).toBe(false)
    expect(retrecir('X', 0, 100).visible).toBe(false)
    expect(retrecir('X', 100, 0).visible).toBe(false)
  })
})
describe('truncateToChars', () => {
  it('coupe avec ellipsis au-delà de la limite', () => {
    expect(truncateToChars('Stylommatophores', 8)).toBe('Stylomm…')
    expect(truncateToChars('Aves', 8)).toBe('Aves')
    expect(truncateToChars('X', 0)).toBe('')
  })
})

// ─── Ex-`treeLabelThreshold`, RÉÉCRIT en zoom relatif ────────────────────────
// Revue navigateur du porteur, 2026-07-29 : *« lorsque je zoom un peu, les labels des classes
// apparaissent »*. Le barème de l'Arbre était indexé sur le scale ABSOLU (`LEVEL_MIN_SCALE`,
// Classe à 0,70) alors que le `fit` de l'Arbre dépend du cadre et des données. Sur l'écran du
// porteur, `fit = 0,665` : il ratait les labels de 5 %. Un cadre 30 px plus haut et le défaut
// n'existait pas — c'est la définition d'un seuil mal indexé, pas d'un seuil mal réglé.
//
// Le barème est désormais indexé sur `z = scale / fitScale` (`PanZoomZoomContext`, 26-8 D3), qui
// vaut 1 « quand je vois tout le dessin » quels que soient l'écran, le tenant et le filtre.

describe('labelVisibleAtRelativeZoom — le barème de l’Arbre est RELATIF au fit', () => {
  it('AU CADRAGE INITIAL (z = 1), tout ce qui est rendu est nommé — sur n’importe quel écran', () => {
    // ⭐ La propriété qui répare le défaut rapporté. Hors focus, la structure s'arrête à
    // `BASE_RENDER_DEPTH = 3` (Classe) : « tout ce qui est rendu » = les rangs 0→3. Aucun mur de
    // texte à craindre, c'est l'élagage qui borne, pas le zoom.
    for (const level of [0, 1, 2, 3, 4, 5]) {
      expect(labelVisibleAtRelativeZoom(level, 1)).toBe(true)
    }
  })

  it('… et cette propriété ne dépend PAS de la taille du cadre (le défaut d’origine)', () => {
    // On rejoue le calcul complet pour 4 cadres très différents : à chaque fois le cadrage initial
    // est z = 1 par DÉFINITION, donc la Classe est nommée. C'est ce que l'ancien barème absolu ne
    // pouvait pas garantir — il tenait sur un écran et lâchait sur le suivant.
    for (const fitScale of [0.2, 0.5, 0.665, 1.187, 2.7]) {
      const zAuCadrage = fitScale / fitScale
      expect(labelVisibleAtRelativeZoom(3, zAuCadrage)).toBe(true)
    }
  })

  it('en DÉZOOM, la révélation reste progressive (pas de mur de texte en vue d’ensemble)', () => {
    expect(labelVisibleAtRelativeZoom(1, 0.3)).toBe(true) // Règne — toujours
    expect(labelVisibleAtRelativeZoom(3, 0.3)).toBe(false) // Classe
    expect(labelVisibleAtRelativeZoom(5, 0.3)).toBe(false) // Famille
  })

  it('monotone : ce qui est visible loin reste visible près', () => {
    for (const level of [0, 1, 2, 3, 4, 5]) {
      for (const [loin, pres] of [[0.2, 0.5], [0.5, 1], [1, 2], [2, 4]]) {
        expect(!(labelVisibleAtRelativeZoom(level, loin) && !labelVisibleAtRelativeZoom(level, pres))).toBe(true)
      }
    }
  })

  it('z inconnu (`null`) → visible : aucun masquage ne se décide sur une absence de mesure', () => {
    // `PanZoomZoomContext` vaut `null` hors viewport (et tant que le cadre n'est pas mesuré).
    // Même patron que le défaut `null` du contexte lui-même (26-8 D3) et que `level` inconnu.
    for (const level of [0, 1, 2, 3, 4, 5]) {
      expect(labelVisibleAtRelativeZoom(level, null)).toBe(true)
    }
  })

  it('niveau indéfini ou inconnu → visible (choix sûr, jamais de masquage par défaut)', () => {
    expect(labelVisibleAtRelativeZoom(undefined, 0.1)).toBe(true)
    expect(labelVisibleAtRelativeZoom(99, 0.1)).toBe(true)
  })

  it('z non fini (NaN/Infinity) → visible, jamais de label perdu sur une division dégénérée', () => {
    // `z = scale / fitScale` avec `fitScale = 0` (contenu dégénéré) produirait `Infinity`/`NaN`.
    expect(labelVisibleAtRelativeZoom(5, Number.NaN)).toBe(true)
    expect(labelVisibleAtRelativeZoom(5, Number.POSITIVE_INFINITY)).toBe(true)
  })
})

describe('especeTreeLabelFontSize — police de l’Arbre : taille écran constante, PLAFONNÉE par la place', () => {
  /**
   * Revue navigateur du porteur, 2026-07-29 (2ᵉ passe) — *« je voudrais appliquer la couleur, la
   * taille et le contour blanc des labels qui ont été travaillés pour la représentation couronne »*.
   *
   * ⚠️ **La Couronne contre-scale sans plafond de place (`fit.fontScreen / scale`) ; l'Arbre NE PEUT
   * PAS.** Ses feuilles sont espacées de `ESPECE_LEAF_PITCH = 24` unités de CONTENU : une police à
   * taille écran constante grossit, relativement au dessin, dès qu'on dézoome — et les noms se
   * chevauchent verticalement. D'où le `min` : taille écran constante tant qu'il y a la place,
   * plafond de place ensuite. C'est l'esprit de la Couronne sous la contrainte de l'Arbre, pas une
   * copie — et c'est pour cela que la fonction est testée plutôt que recopiée à l'œil.
   */
  it('zoom PROFOND → taille ÉCRAN plafonnée à MAX_FONT_SCREEN (comme la Couronne)', () => {
    for (const scale of [1.5, 2, 4]) {
      expect(especeTreeLabelFontSize(scale) * scale).toBeCloseTo(MAX_FONT_SCREEN, 5)
    }
  })

  it('au fit (dézoomé) → la PLACE VERTICALE prend le relais : jamais de chevauchement', () => {
    // À `scale = 0,665`, la taille écran constante demanderait 15/0,665 ≈ 22,6 unités de contenu
    // pour un pas de 24 : les labels se toucheraient. Le plafond de place tranche.
    const taille = especeTreeLabelFontSize(0.665)
    expect(taille).toBeLessThan(MAX_FONT_SCREEN / 0.665)
    expect(taille).toBeLessThan(ESPECE_LEAF_PITCH) // tient dans son pas, par construction
  })

  it('⭐ au CADRAGE et en dézoom, nettement plus lisible qu’avant (7,3 px écran → ~13)', () => {
    // ⚠️ L'assertion porte sur la taille **ÉCRAN** (`fontSize × scale`), la seule que l'œil voie.
    // L'ancienne police était 11 unités de CONTENU en dur : à `scale = 0,665` elle rendait 7,3 px,
    // c'est-à-dire SOUS le plancher de lisibilité `MIN_FONT_SCREEN = 7` du module — le défaut que
    // la capture du porteur montre sans le nommer.
    for (const scale of [0.3, 0.5, 0.665, 1]) {
      const ecranAvant = 11 * scale
      const ecranApres = especeTreeLabelFontSize(scale) * scale
      expect(ecranApres).toBeGreaterThan(ecranAvant)
    }
    // Plancher de lisibilité tenu dans le régime NOMINAL (cadrage initial et au-delà).
    for (const scale of [0.5, 0.665, 1]) {
      expect(especeTreeLabelFontSize(scale) * scale).toBeGreaterThanOrEqual(MIN_FONT_SCREEN)
    }
  })

  it('en DÉZOOM FORT le plancher écran n’est PAS tenu — et ce n’est pas un défaut', () => {
    // À `scale = 0,3`, la police rend 5,9 px. Le réflexe serait d'ajouter un plancher
    // `MIN_FONT_SCREEN / scale` : il ferait grossir le texte RELATIVEMENT au dessin, c'est-à-dire
    // rejouer le chevauchement que le plafond de place existe pour empêcher. Un dézoom rapetisse
    // ce qu'on regarde — texte compris. C'est le barème LOD (`labelVisibleAtRelativeZoom`) qui
    // prend le relais en masquant les rangs profonds, pas la police en se cabrant.
    expect(especeTreeLabelFontSize(0.3) * 0.3).toBeLessThan(MIN_FONT_SCREEN)
  })

  it('… et en zoom PROFOND elle est plus PETITE qu’avant — plafonnée, comme la Couronne', () => {
    // Changement de contrat ASSUMÉ, pas une régression : l'ancienne police suivait le zoom sans
    // borne (11 × 4 = 44 px à l'écran, disproportionné). Le plafond `MAX_FONT_SCREEN` est
    // exactement ce que « la taille travaillée pour la Couronne » veut dire.
    expect(especeTreeLabelFontSize(4) * 4).toBeLessThan(11 * 4)
    expect(especeTreeLabelFontSize(4) * 4).toBeCloseTo(MAX_FONT_SCREEN, 5)
  })

  it('monotone décroissante en scale, et jamais nulle / NaN / négative', () => {
    let precedente = Number.POSITIVE_INFINITY
    for (const scale of [0.15, 0.3, 0.665, 1, 2, 4]) {
      const t = especeTreeLabelFontSize(scale)
      expect(Number.isFinite(t)).toBe(true)
      expect(t).toBeGreaterThan(0)
      expect(t).toBeLessThanOrEqual(precedente)
      precedente = t
    }
  })

  it('scale dégénéré (0, négatif, NaN) → repli fini sur le plafond de place', () => {
    for (const scale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const t = especeTreeLabelFontSize(scale)
      expect(Number.isFinite(t)).toBe(true)
      expect(t).toBeGreaterThan(0)
    }
  })
})

describe('labelVisibleAtRelativeZoom — le piège du cadrage focus (ex-AC2 v9 de la story 10-3)', () => {
  /**
   * ⚠️ **`focusScale = 1,1` est ABSOLU et FIXE** ([`usePanZoom.ts:161`](../../../hooks/usePanZoom.ts#L161)).
   * En zoom relatif, le cadrage focus vaut donc `z = 1,1 / fitScale` — un nombre qui VARIE, et qui
   * passe SOUS 1 dès que le fit dépasse 1,1 (petit arbre filtré dans un grand cadre : le « focus »
   * est alors un dézoom par rapport à la vue d'ensemble).
   *
   * L'ancien barème absolu ne voyait pas ce piège : ses seuils 0,95 / 1,0 étaient calibrés À LA MAIN
   * sur ce 1,1, ce que l'en-tête de `labelFit.ts` documentait comme la raison de garder deux barèmes.
   * Le calibrage est ici REMPLACÉ par une garantie structurelle, testée ci-dessous — et non par un
   * nouveau nombre magique qui aurait le même défaut, un cran plus loin.
   */
  it('CONSTAT : un seuil relatif seul NE suffit PAS — le focus peut tomber sous le fit', () => {
    const fitPetitArbreFiltre = 2.7 // ~5 feuilles dans un cadre de 1000 px de haut
    const zAuFocus = 1.1 / fitPetitArbreFiltre
    expect(zAuFocus).toBeLessThan(0.5)
    // Le barème SEUL masquerait donc la Famille au moment même où l'on vient de la révéler.
    expect(labelVisibleAtRelativeZoom(5, zAuFocus)).toBe(false)
  })

  it('GARANTIE : un nœud du sous-arbre FOCUS est nommé quel que soit z (la structure prime)', () => {
    // C'est la réponse au constat ci-dessus, et elle est de meilleure nature qu'un seuil : un nœud
    // révélé par `pruneFocusAware` l'a été par une DÉCISION explicite (focus + `focusRevealDepth`).
    // Le re-masquer par un seuil de zoom serait une seconde garde, redondante et désaccordée — le
    // défaut même que la story 26-13 retire des 4 autres surfaces.
    for (const z of [0.1, 0.41, 0.7, 1, 4]) {
      for (const level of [3, 4, 5]) {
        expect(labelVisibleAtRelativeZoom(level, z, { dansFocus: true })).toBe(true)
      }
    }
  })

  it('… mais le RESTE de l’arbre (grisé, hors focus) reste soumis au barème', () => {
    // Sans quoi poser un focus rendrait d'un coup les ~900 noms du reste de l'arbre : le mur de
    // texte que le LOD existe précisément pour éviter.
    expect(labelVisibleAtRelativeZoom(5, 0.3, { dansFocus: false })).toBe(false)
    expect(labelVisibleAtRelativeZoom(5, 0.3)).toBe(false) // défaut = hors focus
  })
})

// ─── NOUVEAU — story 26-8 ────────────────────────────────────────────────────

/** 20 boîtes SVG (longueur × perpendiculaire) balayant exigu → confortable. */
const BOXES = Array.from({ length: 20 }, (_, i) => ({ length: 6 + i * 11, cross: 3 + i * 2.5 }))
/** Un nom court, un nom long, un vide (AC-8b l'exige nommément). */
const TEXTES = ['Aves', 'Stylommatophores-tres-long', '']

describe('fitLabel — AC-8b : monotone en `scale` (un zoom ne retire JAMAIS un caractère)', () => {
  it('table 20 boîtes × 3 textes : chars(s1) ≤ chars(s2) pour tout s1 < s2', () => {
    const scales = [0.15, 0.4, 0.75, 1, 1.6, 2.4, 3.2, 4]
    for (const box of BOXES) {
      for (const texte of TEXTES) {
        for (let i = 0; i < scales.length - 1; i++) {
          const a = fitLabel(box, texte, scales[i])
          const b = fitLabel(box, texte, scales[i + 1])
          expect(b.text.length).toBeGreaterThanOrEqual(a.text.length)
        }
      }
    }
  })

  it('la police écran ne décroît pas non plus quand on zoome', () => {
    for (const box of BOXES) {
      for (const texte of TEXTES) {
        expect(fitLabel(box, texte, 2).fontScreen).toBeGreaterThanOrEqual(fitLabel(box, texte, 1).fontScreen)
      }
    }
  })

  it('équivaut EXACTEMENT à l’appel historique `(text, length × scale, cross × scale)`', () => {
    // ⚠️ C'est la garantie de non-régression du déplacement du `× scale` dans le helper (D4) :
    // les deux appelants le faisaient à la main, le nouveau point d'entrée doit être byte-équivalent.
    // Story `backlog-couronne-labels-2` : l'appel historique visait `fitRadialLabel`, devenu la
    // politique à taille imposée de la Couronne ; la référence est la même politique à l'échelle 1.
    for (const box of BOXES) {
      for (const texte of TEXTES) {
        for (const scale of [0.5, 1, 2.5]) {
          expect(fitLabel(box, texte, scale)).toEqual(
            retrecir(texte, box.length * scale, box.cross * scale)
          )
        }
      }
    }
  })
})

describe('fitLabel — AC-8d : aucun label ne déborde de sa boîte', () => {
  it('chars × CHAR_RATIO × fontScreen ≤ box.length × scale, pour toute la table', () => {
    // Métrique de police DÉTERMINISTE (le `CHAR_RATIO` du module) — jamais `measureText`, qui
    // testerait jsdom et non le helper. Assertion sur la valeur RETOURNÉE, pas sur le DOM.
    for (const box of BOXES) {
      for (const texte of TEXTES) {
        for (const scale of [0.15, 1, 2.4, 4]) {
          const fit = fitLabel(box, texte, scale)
          if (!fit.visible) continue
          const largeurTexte = fit.text.length * CHAR_RATIO * fit.fontScreen
          expect(largeurTexte).toBeLessThanOrEqual(box.length * scale + 1e-9)
        }
      }
    }
  })
})

// ─── NOUVEAU — story 26-3 (plancher de sens) ─────────────────────────────────

/**
 * REVUE 26-3 — compte les caractères **visibles** d'un libellé rendu, ellipsis exclue.
 *
 * ⚠️ **`String.prototype.length` est la mauvaise mesure ici**, et c'est le défaut que la revue a
 * trouvé : sur `'Érebidés'` en forme décomposée (NFD), `.length` vaut 10 pour 8 lettres — la garde
 * du plancher croyait donc compter 3 caractères réels là où l'écran n'en montrait que 2, et
 * certifiait le moignon au lieu de le refuser. Les assertions de ce fichier doivent compter comme
 * l'œil compte, sinon elles valident la faute qu'elles prétendent interdire.
 */
function caracteresReels(rendu: string): number {
  const sansEllipsis = rendu.endsWith('…') ? rendu.slice(0, -1) : rendu
  return [...sansEllipsis.normalize('NFC')].length
}

/**
 * Story 26-3 (AC-3b) — **table de frontière exhaustive** du plancher de sens.
 *
 * `crossScreen = 40` sur toute la table : la hauteur n'est JAMAIS le facteur limitant
 * (`40 × HEIGHT_FILL = 32,8 ≥ MIN_FONT_SCREEN`), donc chaque cellule isole exactement ce que la
 * story tranche — l'axe d'ÉCRITURE. Les valeurs de `lengthScreen` encadrent les trois basculements
 * arithmétiques de D3 (`maxChars` 1 → 2 → 3 → 4) ; `16,3` est le premier point au-dessus du seuil
 * dérivé `MIN_TRUNCATED_LENGTH_SCREEN = 16,24`.
 */
describe('politique rétrécissante (`fitLabel`) — AC-3b : jamais moins de 3 caractères réels avant l’ellipsis', () => {
  const CROSS = 40
  // [lengthScreen, texte, texte rendu attendu] — `null` ⇒ masqué (`visible: false`).
  const TABLE: Array<[number, string, string | null]> = [
    // `maxChars ≤ 1` → déjà masqué AVANT la story (aucune régression introduite ici).
    [8, 'Aves', null],
    [8, 'Carabidae', null],
    [8, 'Stylommatophores', null],
    // `maxChars = 2` → rendait `A…` / `C…` / `S…` : UN caractère réel. C'est le `S…` du porteur.
    [12, 'Aves', null],
    [12, 'Carabidae', null],
    [12, 'Stylommatophores', null],
    // `maxChars = 3` → rendait `Av…` / `Ca…` / `St…` : DEUX caractères réels, toujours sous le plancher.
    [16, 'Aves', null],
    [16, 'Carabidae', null],
    [16, 'Stylommatophores', null],
    // `maxChars = 4` → TROIS caractères réels : le plancher est atteint, on écrit.
    // ⚠️ `Aves` fait exactement 4 caractères ⇒ il tient EN ENTIER, sans ellipsis (et c'est bien le
    // comportement voulu : le plancher gouverne la TRONCATURE, il n'interdit pas un nom court complet).
    [16.3, 'Aves', 'Aves'],
    [16.3, 'Carabidae', 'Car…'],
    [16.3, 'Stylommatophores', 'Sty…'],
    // Au-dessus du seuil, rien ne change par rapport à l'état antérieur.
    [20, 'Aves', 'Aves'],
    [20, 'Carabidae', 'Car…'],
    [20, 'Stylommatophores', 'Sty…'],
    [40, 'Aves', 'Aves'],
    [40, 'Carabidae', 'Carabidae'],
    [40, 'Stylommatophores', 'Stylomma…'],
    // ⭐ REVUE 26-3 — **la règle la plus subtile n'était couverte par aucune cellule** : « le plancher
    // gouverne la TRONCATURE, jamais un nom court COMPLET ». Aucun texte de la table ne faisait
    // ≤ MIN_LABEL_CHARS, donc rien ne rougissait si quelqu'un gatait sur `maxChars < 4` (ce qui
    // masquerait `Aix` et `Ax`, qui ne perdent pourtant aucune lettre). Ces 4 cellules sont SOUS le
    // seuil dérivé de 16,24 px et doivent malgré tout écrire.
    [13, 'Aix', 'Aix'],
    [10, 'Ax', 'Ax'],
    [8, 'A', 'A'],
    [4.5, 'A', 'A'],
  ]

  it.each(TABLE)('lengthScreen=%s · %s → %s', (lengthScreen, texte, attendu) => {
    const f = retrecir(texte, lengthScreen, CROSS)
    if (attendu === null) {
      expect(f.visible).toBe(false)
      expect(f.text).toBe('')
    } else {
      expect(f.visible).toBe(true)
      expect(f.text).toBe(attendu)
    }
  })

  it('aucun moignon (`S…`, `Ca…`, `T…`) n’est produit sur un balayage fin de l’axe d’écriture', () => {
    // ⚠️ REVUE 26-3 — **une boucle gardée par `continue` peut n'exécuter AUCUNE assertion et rester
    // verte.** Démontré : en portant `MIN_LABEL_CHARS` à 100, tout devient invisible, chaque
    // itération tombe dans le `continue`, et ce test — dont le nom promet un balayage — ne rougit
    // pas. Le compteur ci-dessous est ce qui rend le balayage réel : il exige que le chemin tronqué
    // ait été VISITÉ, pas seulement qu'il n'ait pas menti quand il l'était.
    let tronquesVus = 0
    for (const texte of ['Aves', 'Carabidae', 'Stylommatophores', 'Érebidés', 'Miridae']) {
      for (let len = 0.5; len <= 120; len += 0.25) {
        const f = retrecir(texte, len, CROSS)
        if (!f.visible || !f.text.endsWith('…')) continue
        tronquesVus += 1
        expect(caracteresReels(f.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
      }
    }
    expect(tronquesVus).toBeGreaterThan(100)
  })

  /**
   * ⭐ REVUE 26-3 — **remplace une assertion tautologique.** La version d'origine comparait
   * `MIN_TRUNCATED_LENGTH_SCREEN` à sa PROPRE définition littérale : membre gauche et membre droit
   * étaient la même expression, donc l'assertion ne pouvait rougir que si on éditait la formule à un
   * seul des deux endroits — jamais sur une violation du plancher. C'est exactement l'« ancre-test
   * tautologique » que `docs/invariants/README.md` nomme *« le mensonge le plus confortable du
   * dispositif, puisqu'il est couvert par une CI verte »*.
   *
   * Ce qui suit l'INJECTE comme `lengthScreen` de part et d'autre du seuil et vérifie le comportement
   * obtenu : c'est le seul lien qui empêche la constante documentaire de diverger, en silence, du
   * prédicat qui gouverne réellement (et qui, lui, ne la lit pas).
   */
  it('AC-3c — le seuil dérivé est OPÉRANT : muet juste en dessous, 3 caractères réels juste au-dessus', () => {
    const MOT_LONG = 'Stylommatophores'
    // Juste EN DESSOUS : la troncature ne peut plus honorer le plancher ⇒ rien.
    const dessous = retrecir(MOT_LONG, MIN_TRUNCATED_LENGTH_SCREEN - 0.01, CROSS)
    expect(dessous.visible).toBe(false)
    expect(dessous.text).toBe('')
    // AU seuil exactement : le plancher est tout juste honoré.
    const au = retrecir(MOT_LONG, MIN_TRUNCATED_LENGTH_SCREEN, CROSS)
    expect(au.visible).toBe(true)
    expect(au.text).toBe('Sty…')
    expect(caracteresReels(au.text)).toBe(MIN_LABEL_CHARS)
  })

  it('le plancher est une CONSTANTE nommée (jamais un `3` littéral dans un `if`)', () => {
    expect(MIN_LABEL_CHARS).toBe(3)
  })
})

describe('politique rétrécissante (`fitLabel`) — AC-3e : intégral | préfixe + « … » | vide, jamais un 4ᵉ cas', () => {
  it('aucune coupe en pleine lettre sur une table large (texte × length × cross)', () => {
    // ⚠️ REVUE 26-3 — la table d'origine ne portait **que** de l'ASCII et du latin précomposé, et
    // trois de ses sept colonnes `cross` (0, 2, 6) étaient inertes : `cross × HEIGHT_FILL < 7` renvoie
    // `HIDDEN` quelle que soit la longueur, donc elles n'exerçaient que la branche triviale. Les
    // valeurs ajoutées ici franchissent le seuil de hauteur (`cross ≥ 8,54`) — et les textes ajoutés
    // portent un accent DÉCOMPOSÉ et une paire de substituts, les deux formes sur lesquelles un
    // découpage UTF-16 rend un glyphe cassé sans qu'aucune assertion ne s'en aperçoive.
    const TEXTES_3E = [
      'A',
      'Aix',
      'Aves',
      'Carabidae',
      'Stylommatophores',
      'Lepidoptera-tres-long-nom',
      'Érebidés',
      'Érebidés'.normalize('NFD'),
      'A𝔅Cdefghij',
    ]
    let tronquesVus = 0
    let integrauxVus = 0
    for (const texte of TEXTES_3E) {
      const attendu = texte.normalize('NFC') // `fitRadialLabel` normalise en entrée
      for (let len = 0; len <= 200; len += 1.5) {
        for (const cross of [0, 2, 6, 9, 12, 20, 40, 200]) {
          const f = retrecir(texte, len, cross)
          if (!f.visible) {
            expect(f.text).toBe('')
            continue
          }
          if (f.text === attendu) {
            integrauxVus += 1
            continue // intégral
          }
          // sinon : préfixe STRICT du texte, terminé par l'ellipsis, au-dessus du plancher
          tronquesVus += 1
          expect(f.text.endsWith('…')).toBe(true)
          const reel = f.text.slice(0, -1)
          expect(attendu.startsWith(reel)).toBe(true)
          // ⭐ le préfixe doit être un préfixe de CARACTÈRES, pas d'unités UTF-16 : une coupe au
          // milieu d'une paire de substituts satisferait `startsWith` tout en cassant le glyphe.
          expect([...attendu].slice(0, caracteresReels(f.text)).join('')).toBe(reel)
          expect(caracteresReels(f.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
        }
      }
    }
    // ⚠️ Sans ces deux lignes, une régression qui masquerait TOUT laisserait le test vert.
    expect(tronquesVus).toBeGreaterThan(100)
    expect(integrauxVus).toBeGreaterThan(100)
  })

  it('AC-3b/AC-3e — un accent DÉCOMPOSÉ ne fabrique plus un moignon certifié conforme', () => {
    // Régression trouvée en revue : `.length` comptait 3 unités UTF-16 (`E` + accent + `r`) là où
    // l'écran montrait « Ér » — deux lettres, sous le plancher, et pourtant rendues.
    const nfd = 'Érebidés'.normalize('NFD')
    for (const len of [16.3, 17, 20]) {
      const f = retrecir(nfd, len, 40)
      if (f.visible) expect(caracteresReels(f.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
    }
    // Et la forme décomposée rend désormais EXACTEMENT ce que rend la forme composée.
    for (const len of [8, 12, 16, 16.3, 20, 30, 60]) {
      expect(retrecir(nfd, len, 40)).toEqual(retrecir('Érebidés', len, 40))
    }
  })
})

describe('fitLabel — AC-3c : le seuil est en px ÉCRAN, donc il DISPARAÎT au zoom', () => {
  it('un segment muet à l’échelle 1 retrouve son nom quand le zoom l’élargit', () => {
    // Boîte choisie sous le seuil dérivé à scale 1 (14 < 16,24) et au-dessus à scale 2 (28).
    const box = { length: 14, cross: 40 }
    expect(fitLabel(box, 'Carabidae', 1).visible).toBe(false)
    const zoome = fitLabel(box, 'Carabidae', 2)
    expect(zoome.visible).toBe(true)
    expect(zoome.text).toBe('Carab…') // 28 px écran ⇒ maxChars = 6 ⇒ 5 caractères réels
  })

  it('le masquage par plancher reste MONOTONE (patron AC-8b) : jamais un caractère perdu en zoomant', () => {
    // ⚠️ REVUE 26-3 — deux défauts corrigés ici, chacun rendant le test incapable de rougir :
    //  1. la grandeur mesurée était `text.length`, **ellipsis comprise** ⇒ un passage de
    //     `Stylommatophores` (16, complet) à `Stylommatophore…` (16, tronqué) perd une lettre à
    //     longueur constante, et le test restait vert ;
    //  2. `prev = -1` rendait la 1ʳᵉ itération vacue, et *surtout* une régression masquant TOUT
    //     produisait la suite `0,0,0,…` — monotone, donc verte. Les deux assertions de fin sont ce
    //     qui distingue « monotone parce que correct » de « monotone parce que vide ».
    const box = { length: 14, cross: 40 }
    let prev = 0
    let ecrits = 0
    for (const scale of [0.25, 0.5, 0.9, 1, 1.16, 1.3, 1.6, 2, 3, 4]) {
      const n = caracteresReels(fitLabel(box, 'Stylommatophores', scale).text)
      expect(n).toBeGreaterThanOrEqual(prev)
      if (n > 0) ecrits += 1
      prev = n
    }
    // Le zoom DOIT finir par écrire : c'est la promesse « le vide n'est jamais un trou ».
    expect(ecrits).toBeGreaterThanOrEqual(5)
    expect(prev).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
  })
})

// ─── NOUVEAU — story 26-4 (orientation dictée par la case, ADR-26-14) ────────

/**
 * Story 26-4 (AC-4f) — **le plancher vertical est un PARAMÈTRE de `fitRadialLabel`, jamais une
 * seconde copie de la fonction.** Le défaut ne bouge pas : c'est ce qui garantit qu'aucun appelant
 * horizontal existant ne change de comportement (D5, D10).
 */
describe('politique rétrécissante (`fitLabel`) — AC-4f : 4ᵉ paramètre `minChars`, défaut INCHANGÉ', () => {
  it('l’appel à 3 arguments est byte-identique à l’appel explicite avec `MIN_LABEL_CHARS`', () => {
    let vus = 0
    for (const texte of ['Aves', 'Carabidae', 'Stylommatophores', 'Érebidés']) {
      for (let len = 0.5; len <= 120; len += 0.5) {
        expect(retrecir(texte, len, 40)).toEqual(retrecir(texte, len, 40, MIN_LABEL_CHARS))
        vus += 1
      }
    }
    expect(vus).toBeGreaterThan(500)
  })

  it('le plancher vertical est une CONSTANTE nommée, strictement plus haute que l’horizontale', () => {
    expect(MIN_LABEL_CHARS_VERTICAL).toBe(8)
    expect(MIN_LABEL_CHARS_VERTICAL).toBeGreaterThan(MIN_LABEL_CHARS)
  })

  /**
   * Table de frontière du plancher vertical, de part et d'autre du seuil dérivé
   * `MIN_TRUNCATED_LENGTH_SCREEN_VERTICAL = (8 + 1) × 7 × 0,58 = 36,54`. `crossScreen = 20` sur toute
   * la table (≥ 8,54) : la hauteur n'est jamais le facteur limitant, donc chaque cellule isole
   * exactement l'axe d'ÉCRITURE — même discipline que la table d'AC-3b.
   */
  it.each([
    // [lengthScreen, texte, rendu attendu (`null` ⇒ masqué)]
    [30, 'Stylommatophores', null], // maxChars = 7 ⇒ 6 caractères réels : sous le plancher
    [34, 'Stylommatophores', null], // maxChars = 8 ⇒ 7 réels : encore sous
    [36.53, 'Stylommatophores', null], // juste SOUS le seuil dérivé
    [36.54, 'Stylommatophores', 'Stylomma…'], // AU seuil : 8 réels, le plancher est tout juste honoré
    [40, 'Stylommatophores', 'Stylomma…'],
    [60, 'Stylommatophores', 'Stylommatopho…'], // maxChars = ⌊60 / 4,06⌋ = 14 ⇒ 13 réels
    // ⚠️ Le plancher gouverne la TRONCATURE, jamais un nom court COMPLET (règle héritée de 26-3) :
    // un taxon de 4 lettres qui tient EN ENTIER s'écrit, même très loin sous le seuil vertical.
    [16.3, 'Aves', 'Aves'],
    [13, 'Aix', 'Aix'],
  ])('vertical · lengthScreen=%s · %s → %s', (lengthScreen, texte, attendu) => {
    const f = retrecir(texte as string, lengthScreen as number, 20, MIN_LABEL_CHARS_VERTICAL)
    if (attendu === null) {
      expect(f.visible).toBe(false)
      expect(f.text).toBe('')
    } else {
      expect(f.visible).toBe(true)
      expect(f.text).toBe(attendu)
    }
  })

  it('AC-4f — le seuil vertical dérivé est OPÉRANT (muet juste dessous, 8 réels juste au-dessus)', () => {
    // ⚠️ Injecté comme `lengthScreen`, jamais comparé à sa propre définition — c'est la leçon de la
    // revue 26-3 (assertion tautologique remplacée par un test de frontière).
    const dessous = retrecir('Stylommatophores', MIN_TRUNCATED_LENGTH_SCREEN_VERTICAL - 0.01, 20, MIN_LABEL_CHARS_VERTICAL)
    expect(dessous.visible).toBe(false)
    const au = retrecir('Stylommatophores', MIN_TRUNCATED_LENGTH_SCREEN_VERTICAL, 20, MIN_LABEL_CHARS_VERTICAL)
    expect(au.visible).toBe(true)
    expect(caracteresReels(au.text)).toBe(MIN_LABEL_CHARS_VERTICAL)
  })

  it('AC-4f — un accent DÉCOMPOSÉ (NFD) rend EXACTEMENT ce que rend la forme composée', () => {
    const nfd = 'Géométridés'.normalize('NFD')
    for (const len of [30, 36.53, 36.54, 40, 60, 120]) {
      expect(retrecir(nfd, len, 20, MIN_LABEL_CHARS_VERTICAL)).toEqual(
        retrecir('Géométridés', len, 20, MIN_LABEL_CHARS_VERTICAL)
      )
    }
  })

  /**
   * ⭐ **Le cas qui distingue `visibleLength` de `.length`, et le seul qui puisse rougir dessus.**
   * `'A𝔅Cdefg…'` fait 7 caractères VISIBLES (le `𝔅` hors BMP en occupe 2 en UTF-16) mais
   * `.length - 1` vaut 8 : une garde écrite sur `.length` certifierait donc conforme un rendu de
   * 7 lettres là où le plancher en exige 8. C'est le défaut réel trouvé en revue de 26-3, transposé
   * au plancher vertical — il ne se rejouerait PAS tout seul.
   */
  it('AC-4f — un caractère hors BMP ne fabrique pas un moignon vertical certifié conforme', () => {
    const f = retrecir('A𝔅Cdefghijk', 34, 20, MIN_LABEL_CHARS_VERTICAL) // maxChars = 8 ⇒ 7 visibles
    expect(f.visible).toBe(false)
    // Le même texte, avec assez de place pour 8 caractères VISIBLES, s'écrit.
    const large = retrecir('A𝔅Cdefghijk', 38, 20, MIN_LABEL_CHARS_VERTICAL)
    expect(large.visible).toBe(true)
    expect(caracteresReels(large.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS_VERTICAL)
  })
})

/**
 * Story 26-4 (AC-4b) — **la règle des 4 branches de D7, ordre strict, premier vrai gagne.**
 *
 * Les boîtes sont choisies pour qu'UNE SEULE branche puisse expliquer chaque résultat : c'est ce qui
 * rend le test capable de rougir si l'ordre des branches est permuté.
 */
describe('fitOrientedLabel — AC-4b : l’orientation est dictée par la CASE', () => {
  const MOT = 'Rhyparochromidae' // 16 caractères — le nom que D7 prend en exemple

  it('branche 1 — `w ≥ h` ⇒ HORIZONTAL : aucune case large ne se couche', () => {
    const r = fitOrientedLabel({ w: 200, h: 60 }, 'Carabidae', 1, { verticalAllowed: true })
    expect(r.orientation).toBe('horizontal')
    expect(r.fit.text).toBe('Carabidae')
  })

  /**
   * ⭐ **Les deux tests qui suivent injectent un ratio SOUS 1, et c'est la seule façon de faire
   * mordre la branche 1.** Constat de la revue 26-4, prouvé par mutation : au ratio de production
   * (2,0), retirer `if (w >= h)` — ou rendre sa borne exclusive — laissait **127/127 tests verts**,
   * parce que la branche 3 refuse déjà tout ce que la branche 1 refuse (`h ≥ 2w` est faux dès que
   * `w ≥ h`). Les tests d'alors *affirmaient* couvrir 4 branches et en couvraient 3 ; leur
   * commentaire — « si la borne était exclusive, rien d'autre dans la cascade ne l'empêcherait de
   * basculer » — était faux.
   *
   * Sous `ratio: 0,5`, la branche 3 laisse passer une case large : la branche 1 redevient le SEUL
   * décideur, donc la seule chose qui puisse expliquer le résultat. C'est ce que la ceinture est
   * censée protéger — un futur réglage du ratio sous 1 — et c'est désormais vérifié, pas supposé.
   */
  it('branche 1 — elle MORD : ratio injecté sous 1, une case large reste horizontale', () => {
    const box = { w: 200, h: 150 } // `w ≥ h`, mais `h ≥ 0,5 × w` : la branche 3 ne bloque plus
    expect(box.h).toBeGreaterThanOrEqual(0.5 * box.w)
    // Non vacu : sans la branche 1, le vertical serait bel et bien visible sur cette boîte.
    expect(fitLabel({ length: box.h - LABEL_PAD, cross: box.w }, MOT, 1, MIN_LABEL_CHARS_VERTICAL).visible).toBe(true)
    const r = fitOrientedLabel(box, MOT, 1, { verticalAllowed: true, ratio: 0.5 })
    expect(r.orientation).toBe('horizontal')
  })

  it('branche 1 — borne INCLUSE : `w === h` reste horizontal même quand le ratio ne protège plus', () => {
    const box = { w: 60, h: 60 }
    // Idem : sans la borne incluse, cette boîte carrée basculerait sous un ratio ≤ 1.
    expect(fitLabel({ length: box.h - LABEL_PAD, cross: box.w }, MOT, 1, MIN_LABEL_CHARS_VERTICAL).visible).toBe(true)
    expect(fitOrientedLabel(box, MOT, 1, { verticalAllowed: true, ratio: 1 }).orientation).not.toBe('vertical')
    // Et au ratio de production, le résultat est le même — c'est la ceinture ET la bretelle.
    expect(fitOrientedLabel(box, MOT, 1, { verticalAllowed: true }).orientation).not.toBe('vertical')
  })

  it('`opts.ratio` par défaut = `VERTICAL_RATIO` : le composant n’a rien à passer', () => {
    for (const box of [{ w: 40, h: 300 }, { w: 60, h: 100 }, { w: 200, h: 60 }, { w: 8, h: 40 }]) {
      expect(fitOrientedLabel(box, MOT, 1, { verticalAllowed: true })).toEqual(
        fitOrientedLabel(box, MOT, 1, { verticalAllowed: true, ratio: VERTICAL_RATIO })
      )
    }
  })

  it('branche 2 — le mot ENTIER tient en largeur ⇒ HORIZONTAL, même si `h > w` (jamais par confort)', () => {
    // `h / w = 3` : la branche 3 aurait tiré, et le fit vertical est visible lui aussi.
    const r = fitOrientedLabel({ w: 100, h: 300 }, 'Aves', 1, { verticalAllowed: true })
    expect(r.orientation).toBe('horizontal')
    expect(r.fit.text).toBe('Aves')
  })

  it('branche 2 — « entier » veut dire NON TRONQUÉ, pas seulement `visible`', () => {
    // Le fit horizontal est `visible` mais s'achève sur `…` : la branche 2 ne doit PAS le retenir.
    // Un prédicat écrit sur `fit.visible` seul rendrait cette case horizontale et tronquée.
    const r = fitOrientedLabel({ w: 40, h: 300 }, MOT, 1, { verticalAllowed: true })
    expect(r.orientation).toBe('vertical')
    expect(r.fit.text).toBe(MOT) // et le mot est ENTIER, c'est tout le bénéfice
  })

  it('branche 3 — c’est bien le RATIO qui décide (même boîte, ratio relevé ⇒ plus de rotation)', () => {
    // ⚠️ Le test précédent partageait son entrée avec la branche 2 : il ne pouvait donc pas isoler
    // la branche 3 (revue 26-4). Ici la boîte est tenue FIXE et seul le ratio bouge — la seule
    // variable qui reste capable d'expliquer la bascule est la condition de ratio elle-même.
    const box = { w: 40, h: 300 } // `h / w = 7,5`
    const couche = fitOrientedLabel(box, MOT, 1, { verticalAllowed: true, ratio: 7 })
    expect(couche.orientation).toBe('vertical')
    expect(couche.fit.visible).toBe(true)
    const plat = fitOrientedLabel(box, MOT, 1, { verticalAllowed: true, ratio: 8 })
    expect(plat.orientation).toBe('horizontal')
    expect(plat.fit.text.endsWith('…')).toBe(true)
  })

  it('branche 3 — `verticalAllowed: false` ⇒ jamais de rotation, on retombe sur l’horizontal tronqué', () => {
    const r = fitOrientedLabel({ w: 40, h: 300 }, MOT, 1, { verticalAllowed: false })
    expect(r.orientation).toBe('horizontal')
    expect(r.fit.text.endsWith('…')).toBe(true)
  })

  /**
   * ⚠️ **La branche qui surprend, et que D7 demande de couvrir NOMMÉMENT.** Dans la zone tampon
   * (`h > w` mais `h < VERTICAL_RATIO × w`) on garde `Rhyparochrom…` HORIZONTAL plutôt que
   * `Rhyparochromidae` VERTICAL entier. C'est voulu : on ne tourne pas « pour gagner 3 px ».
   */
  it('branche 4 — ZONE TAMPON (`h > w` mais sous le ratio) ⇒ HORIZONTAL tronqué, pas vertical entier', () => {
    // ⚠️ Boîte DÉRIVÉE de `VERTICAL_RATIO`, jamais calibrée sur sa valeur du jour : `{60, 95}` était
    // dans la zone tampon à 1,6 et hors sujet à 2,0. Un fixture en dur transformerait un réglage
    // visuel en contrat de test — exactement ce que la constante interdit.
    const w = 60
    const box = { w, h: Math.round(VERTICAL_RATIO * w) - 1 } // juste SOUS le ratio, donc dans le tampon
    expect(box.h).toBeGreaterThan(box.w)
    expect(box.h).toBeLessThan(VERTICAL_RATIO * box.w)
    const r = fitOrientedLabel(box, MOT, 1, { verticalAllowed: true })
    expect(r.orientation).toBe('horizontal')
    expect(r.fit.text.endsWith('…')).toBe(true)
    // …et le vertical AURAIT écrit le mot entier : c'est bien le ratio qui tranche, pas la place.
    expect(retrecir(MOT, box.h - LABEL_PAD, box.w, MIN_LABEL_CHARS_VERTICAL).visible).toBe(true)
  })

  it('branche 4 — quand aucun axe ne tient, on ne rend RIEN (`none`), jamais un moignon', () => {
    const r = fitOrientedLabel({ w: 8, h: 40 }, MOT, 1, { verticalAllowed: true })
    expect(r.orientation).toBe('none')
    expect(r.fit.visible).toBe(false)
    expect(r.fit.text).toBe('')
  })

  it('AC-4f — le plancher VERTICAL mord : un couloir trop court pour 8 caractères ne se couche pas', () => {
    // Vertical possible géométriquement (ratio franchi, hauteur suffisante pour la police) mais la
    // troncature verticale ne rendrait que 6 caractères réels ⇒ refus. Avec un plancher à 3, cette
    // case basculerait en `vertical` : c'est la mutation qu'AC-4f exige de faire rougir.
    // Hauteur choisie pour que la troncature VERTICALE rende 6 caractères réels (⌊30 / 4,06⌋ = 7
    // ⇒ 6 avant l'ellipsis) : au-dessus du plancher horizontal (3), sous le vertical (8). La
    // largeur est DÉRIVÉE du ratio pour que la boîte reste dans la branche 3 quelle que soit sa
    // valeur — sans quoi ce test figerait le réglage visuel qu'il n'a pas à connaître.
    const box = { w: Math.floor(36 / VERTICAL_RATIO), h: 36 }
    expect(box.h).toBeGreaterThanOrEqual(VERTICAL_RATIO * box.w)
    expect(retrecir('Stylommatophores', box.h - LABEL_PAD, box.w, MIN_LABEL_CHARS).visible).toBe(true)
    expect(retrecir('Stylommatophores', box.h - LABEL_PAD, box.w, MIN_LABEL_CHARS_VERTICAL).visible).toBe(false)
    expect(fitOrientedLabel(box, 'Stylommatophores', 1, { verticalAllowed: true }).orientation).not.toBe('vertical')
  })

  it('le padding suit l’AXE D’ÉCRITURE (largeur en horizontal, HAUTEUR en vertical)', () => {
    // Horizontal : équivaut EXACTEMENT à l'appel historique du composant (`length: w − pad`).
    const h1 = fitOrientedLabel({ w: 200, h: 60 }, 'Carabidae', 1, { verticalAllowed: false })
    expect(h1.fit).toEqual(fitLabel({ length: 200 - LABEL_PAD, cross: 60 }, 'Carabidae', 1))
    // Vertical : la réserve est prise sur la HAUTEUR, et le « cross » devient la largeur.
    const v1 = fitOrientedLabel({ w: 40, h: 300 }, MOT, 1, { verticalAllowed: true })
    expect(v1.fit).toEqual(fitLabel({ length: 300 - LABEL_PAD, cross: 40 }, MOT, 1, MIN_LABEL_CHARS_VERTICAL))
  })

  it('le `scale` est porté DANS la primitive (px écran) : un couloir muet retrouve son nom au zoom', () => {
    // Couloir dont la LARGEUR (8 px SVG) est sous le plancher de police à l'échelle 1
    // (8 × HEIGHT_FILL = 6,56 < MIN_FONT_SCREEN) : même la branche de troncature verticale est
    // hors d'atteinte. À ×3, la même case offre 24 px de largeur écran et écrit le mot ENTIER.
    const box = { w: 8, h: 44 }
    expect(fitOrientedLabel(box, MOT, 1, { verticalAllowed: true }).orientation).toBe('none')
    const zoome = fitOrientedLabel(box, MOT, 3, { verticalAllowed: true })
    expect(zoome.orientation).toBe('vertical')
    expect(zoome.fit.visible).toBe(true)
  })

  /**
   * AC-4e — **jamais de mot chevauché**, prouvé par la métrique DÉTERMINISTE `CHAR_RATIO` sur l'axe
   * RETENU (jamais `measureText`, qui testerait jsdom). Balaye les deux orientations et les deux
   * régimes d'autorisation.
   */
  it('AC-4e — dans l’axe retenu, le texte rendu ne déborde JAMAIS de sa case', () => {
    const TEXTES = ['Aves', 'Carabidae', MOT, 'Stylommatophores', '']
    let horizontauxVus = 0
    let verticauxVus = 0
    for (let w = 4; w <= 240; w += 7) {
      for (let h = 4; h <= 320; h += 11) {
        for (const texte of TEXTES) {
          for (const scale of [0.5, 1, 2.4]) {
            for (const verticalAllowed of [true, false]) {
              const r = fitOrientedLabel({ w, h }, texte, scale, { verticalAllowed })
              if (r.orientation === 'none') {
                expect(r.fit.visible).toBe(false)
                continue
              }
              const axeEcriture = r.orientation === 'vertical' ? h : w
              const axeCroise = r.orientation === 'vertical' ? w : h
              const largeurTexte = [...r.fit.text].length * CHAR_RATIO * r.fit.fontScreen
              expect(largeurTexte).toBeLessThanOrEqual((axeEcriture - LABEL_PAD) * scale + 1e-9)
              // ⭐ **L'axe PERPENDICULAIRE, que la revue 26-4 a trouvé non asserté — et c'est lui
              // que la story vient de rendre limitant.** En vertical, l'axe d'écriture est la
              // HAUTEUR d'une lamelle (≈ 80 px : jamais contraignante) ; ce qui borne réellement la
              // police, et ce qui déborderait sur la lamelle VOISINE (PARTITION_PAD = 1 px), c'est
              // la largeur. Sans cette ligne, le balayage certifiait « ne déborde pas » en ne
              // regardant que l'axe qui ne risque rien.
              expect(r.fit.fontScreen).toBeLessThanOrEqual(axeCroise * scale * 0.82 + 1e-9)
              if (r.orientation === 'vertical') {
                verticauxVus += 1
                // Le plancher vertical vaut sur le texte RENDU, pas seulement sur la boîte.
                if (r.fit.text.endsWith('…')) {
                  expect(caracteresReels(r.fit.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS_VERTICAL)
                }
              } else {
                horizontauxVus += 1
                if (r.fit.text.endsWith('…')) {
                  expect(caracteresReels(r.fit.text)).toBeGreaterThanOrEqual(MIN_LABEL_CHARS)
                }
              }
            }
          }
        }
      }
    }
    // ⚠️ Sans ces deux lignes, une régression qui masquerait TOUT laisserait le balayage vert
    // (chaque itération tomberait dans le `continue`) — défaut trouvé en revue de 26-3.
    expect(horizontauxVus).toBeGreaterThan(100)
    expect(verticauxVus).toBeGreaterThan(100)
  })

  it('AC-4d — `verticalAllowed: false` sur TOUTE la table ⇒ zéro vertical (l’atterrissage est plat)', () => {
    let vus = 0
    for (let w = 4; w <= 240; w += 7) {
      for (let h = 4; h <= 320; h += 11) {
        const r = fitOrientedLabel({ w, h }, MOT, 1, { verticalAllowed: false })
        expect(r.orientation).not.toBe('vertical')
        vus += 1
      }
    }
    expect(vus).toBeGreaterThan(100)
  })

  it('texte vide ou boîte dégénérée ⇒ `none`, jamais un crash', () => {
    for (const box of [{ w: 0, h: 0 }, { w: -5, h: 100 }, { w: 100, h: 0 }]) {
      expect(fitOrientedLabel(box, MOT, 1, { verticalAllowed: true }).orientation).toBe('none')
    }
    expect(fitOrientedLabel({ w: 200, h: 300 }, '', 1, { verticalAllowed: true }).orientation).toBe('none')
  })

  /**
   * ⭐ **`NaN` traverse la garde d'entrée de `fitRadialLabel`** (`NaN <= 0` vaut `false`) — constat
   * de la revue 26-4. Un `NaN` propagé jusqu'au composant y rendrait
   * `<text x="NaN" transform="rotate(-90, NaN, NaN)">` : présent dans le DOM, invisible à l'écran,
   * et compté « rendu » par tout recensement — exactement le mode d'échec MUET que le protocole de
   * mesure de cette story ne verrait pas. Le cas `0`/négatif était couvert, celui-ci ne l'était pas.
   */
  /**
   * ⭐ **Le défaut que la revue 26-4 a trouvé sur la branche 2 : `endsWith('…')` mesurait un
   * GLYPHE, pas une troncature.** `TAXON_LABELS_FR` est un univers ouvert — enrichi par PR, instance
   * par instance, par le référent scientifique du tenant. Le jour où une traduction abrégée s'y
   * termine par `…`, le mot tient ENTIER en largeur (à la police plafond) et se fait pourtant
   * coucher, parce que le prédicat croit lire une ellipsis de troncature. Ni type ni test ne
   * l'attrapaient. Le fait est désormais porté par `fit.truncated`, décidé là où la coupe a lieu.
   */
  it('branche 2 — un libellé qui SE TERMINE par `…` sans être tronqué reste HORIZONTAL', () => {
    const box = { w: 70, h: 200 } // `h / w = 2,86` : le ratio est franchi, la branche 3 attend
    const plat = fitLabel({ length: box.w - LABEL_PAD, cross: box.h }, 'Aves…', 1)
    // Non vacu : le mot tient ENTIER en largeur, et il n'a PAS été coupé.
    expect(plat.visible).toBe(true)
    expect(plat.text).toBe('Aves…')
    expect(plat.truncated).toBe(false)
    expect(fitOrientedLabel(box, 'Aves…', 1, { verticalAllowed: true }).orientation).toBe('horizontal')
  })

  it('`truncated` dit la COUPE, jamais le dernier caractère', () => {
    // Coupé ⇒ `truncated: true` (et le texte finit bien par `…`, mais c'est une conséquence).
    const coupe = retrecir(MOT, 40, 20)
    expect(coupe.truncated).toBe(true)
    expect(coupe.text.endsWith('…')).toBe(true)
    // Entier ⇒ `truncated: false`, MÊME quand le texte s'achève sur une ellipsis.
    for (const [texte, len] of [['Aves', 60], ['Aves…', 60], ['Aix', 13]] as const) {
      const f = retrecir(texte, len, 20)
      expect(f.visible).toBe(true)
      expect(f.truncated).toBe(false)
    }
    // Masqué ⇒ `truncated: false` (rien n'a été coupé : rien n'a été rendu).
    expect(retrecir(MOT, 0, 20).truncated).toBe(false)
  })

  /**
   * ⚠️ **Un nom COMPLET finissant par `…` sort par la branche du MOT ENTIER, pas par le plancher.**
   * La revue avait annoncé ici un « corollaire » — le plancher masquerait un tel nom en comptant ses
   * lettres moins l'ellipsis — et il est **structurellement impossible** : entrer dans la branche de
   * troncature suppose `fontForFull < MIN`, ce qui équivaut exactement à `maxChars < fullLength`,
   * donc à une coupe RÉELLE. Le plancher n'y voit jamais un mot entier. Vérifié à la sonde
   * (`'Aix…'` et `'Aves…'` sortent en `truncated: false`, police 8,62 et 15).
   *
   * Ce test verrouille donc ce qui est vrai — la sortie par le mot entier — et non un défaut qui
   * n'existe pas. Écrit ainsi parce qu'un test au titre faux se relit comme une preuve de ce qu'il
   * ne prouve pas.
   */
  it('un nom COMPLET finissant par `…` s’écrit ENTIER, et n’est jamais compté comme tronqué', () => {
    for (const [texte, len, plancher] of [['Aix…', 20, MIN_LABEL_CHARS_VERTICAL], ['Aves…', 60, MIN_LABEL_CHARS]] as const) {
      const f = retrecir(texte, len, 20, plancher)
      expect(f.visible).toBe(true)
      expect(f.text).toBe(texte)
      expect(f.truncated).toBe(false)
    }
  })

  /**
   * ⭐ `minChars` est **public** depuis cette story. `visibleLength(t) - 1 < NaN` valant *toujours*
   * `false`, un plancher dégénéré désarmait la garde en silence : un moignon certifié conforme.
   *
   * ⚠️ **La frontière compte** : à `lengthScreen = 30`, `Rhypar…` (6 réels) passe le plancher
   * horizontal comme il passerait un plancher désarmé — le cas ne distingue rien. Il faut une
   * longueur où le plancher REFUSE : `13` ⇒ `maxChars = 3` ⇒ `Rh…`, **2 réels < 3**. Sondé, pas
   * supposé.
   */
  it('AC-4f — un plancher DÉGÉNÉRÉ (`NaN`) ne désarme pas la garde : repli sur le plancher horizontal', () => {
    const refuse = retrecir(MOT, 13, 20)
    expect(refuse.visible).toBe(false) // non vacu : le plancher horizontal mord bien ici
    expect(retrecir(MOT, 13, 20, NaN)).toEqual(refuse)
    expect(retrecir(MOT, 13, 20, Infinity)).toEqual(refuse)
  })

  it('un libellé fait d’ESPACES ne rend pas un `<text>` fantôme (pivoté ou non)', () => {
    for (const blanc of ['   ', '          ', '\t', ' ']) {
      expect(retrecir(blanc, 200, 40).visible).toBe(false)
      expect(fitOrientedLabel({ w: 40, h: 300 }, blanc, 1, { verticalAllowed: true }).orientation).toBe('none')
    }
  })

  it('`truncateToChars` — un `maxChars` NON FINI rend la chaîne VIDE, jamais une ellipsis seule', () => {
    expect(truncateToChars('Rhyparochromidae', NaN)).toBe('')
    expect(truncateToChars('Rhyparochromidae', 0)).toBe('')
    expect(truncateToChars('Rhyparochromidae', -3)).toBe('')
  })

  it('boîte ou scale NON FINIS (`NaN`, `Infinity`) ⇒ `none`, jamais un label fantôme', () => {
    for (const box of [
      { w: NaN, h: 300 },
      { w: 40, h: NaN },
      { w: NaN, h: NaN },
      { w: Infinity, h: 300 },
      { w: 40, h: Infinity },
    ]) {
      const r = fitOrientedLabel(box, MOT, 1, { verticalAllowed: true })
      expect(r.orientation).toBe('none')
      expect(r.fit.visible).toBe(false)
    }
    expect(fitOrientedLabel({ w: 40, h: 300 }, MOT, NaN, { verticalAllowed: true }).orientation).toBe('none')
  })
})

describe('appliquerParente — AC-7 : un nom ne s’écrit pas sous un parent monté mais anonyme', () => {
  it('un enfant dont le parent se tait est masqué, même si sa case lui suffisait', () => {
    // Ordre 1 (muet) → sa famille 2, seule, est retirée. C'est `Syrphidae` sans `Diptères`.
    expect(appliquerParente([1, 2], [false, true])).toEqual([false, false])
  })

  it('un enfant dont le parent écrit garde son verdict géométrique', () => {
    expect(appliquerParente([1, 2], [true, true])).toEqual([true, true])
    expect(appliquerParente([1, 2], [true, false])).toEqual([true, false])
  })

  it('la contrainte se PROPAGE sur toute la descendance, pas seulement d’un cran', () => {
    // Règne muet ⇒ phylum ET classe muets, même si les deux tenaient.
    expect(appliquerParente([1, 2, 3], [false, true, true])).toEqual([false, false, false])
  })

  it('⭐ un parent ABSENT de la vue n’impose RIEN — sinon l’écran est vide, en silence', () => {
    // Cas réel : la racine `Vivant` est omise de tous les layouts, et un drill re-root fait
    // démarrer la vue à `depth 1`. Sans cette clause, tous les nœuds de plus haut rang monté
    // seraient masqués (`pile[d-1]` jamais renseignée) — panne muette et totale.
    expect(appliquerParente([1, 1, 1], [true, true, true])).toEqual([true, true, true])
    // Même vue démarrée à `depth 2` (drill) : rien au-dessus ⇒ aucune contrainte.
    expect(appliquerParente([2, 3], [true, true])).toEqual([true, true])
  })

  it('⭐ la pile est PURGÉE au changement de branche — un cousin n’hérite pas de l’oncle', () => {
    // DFS pré-ordre : [A(1) écrit, A1(2) écrit, B(1) MUET, B1(2) tient].
    // Sans purge, `B1` lirait le verdict de `A` (profondeur 1, vu en dernier… c'est bien B).
    // Le vrai piège est l'inverse : [A(1) écrit, A1(2) écrit, A11(3) écrit, B(1) écrit, B1(2) MUET,
    // B11(3) tient] — `B11` ne doit PAS hériter du `true` d'`A11` resté en pile à la profondeur 3.
    expect(
      appliquerParente([1, 2, 3, 1, 2, 3], [true, true, true, true, false, true])
    ).toEqual([true, true, true, true, false, false])
  })

  it('profondeur inconnue ⇒ verdict géométrique conservé (on ne fabrique pas de contrainte)', () => {
    expect(appliquerParente([undefined, NaN], [true, true])).toEqual([true, true])
  })

  /**
   * ⭐⭐ **Une profondeur inutilisable est IGNORÉE, jamais fatale.** `pile.length = d + 1` exige un
   * entier non négatif : tant que la garde d'entrée testait `Number.isFinite`, une profondeur
   * fractionnaire ou négative la franchissait et levait `RangeError: Invalid array length` — ce qui
   * fait tomber la représentation ENTIÈRE dans son `DashboardErrorBoundary`. Un crash de carte,
   * là où la branche voisine se contentait d'ignorer la donnée. Trouvé en revue adverse (26-13).
   *
   * ⛔ Ne pas revenir à `Number.isFinite` : c'est la garde qui laisse passer `1.5` et `-3`.
   */
  it('profondeur NON ENTIÈRE ou NÉGATIVE ⇒ ignorée comme `undefined`, jamais un `RangeError`', () => {
    expect(() => appliquerParente([1, 1.5], [true, true])).not.toThrow()
    expect(() => appliquerParente([-3, 1], [true, true])).not.toThrow()
    expect(appliquerParente([1, 1.5], [true, true])).toEqual([true, true])
    // La profondeur illisible ne casse pas la chaîne pour ses voisines : `2` lit toujours `pile[1]`.
    expect(appliquerParente([1, 2.5, 2], [false, true, true])).toEqual([false, true, false])
  })

  it('n’INVENTE jamais un label : la parenté ne peut que retirer, jamais ajouter', () => {
    const geo = [true, false, true, false, true]
    const out = appliquerParente([1, 2, 3, 2, 3], geo)
    out.forEach((v, i) => {
      if (v) expect(geo[i]).toBe(true)
    })
  })

  it('vecteur vide ⇒ vecteur vide (aucun throw sur un catalogue vide)', () => {
    expect(appliquerParente([], [])).toEqual([])
  })
})
