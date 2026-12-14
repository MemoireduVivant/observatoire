// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.1 (D4, AC5) — **une seule SOURCE de plafond de zoom dans `usePanZoom`.**
 *
 * ⛔ **Cette garde ne compte PAS les `clampScale`, et c'est tout son sujet.** Le cadrage de
 * l'Epic 28 prescrivait « un seul `clampScale` dans le hook (grep) » : compté sur `HEAD` au
 * 2026-09-05, le hook en appelle **trois** (cadrage focus, `focusOnContentPoint`, clamp du
 * `state` retourné). La garde aurait donc été **rouge à la minute où elle est écrite**, avant
 * même que le pincement n'existe, et *« une garde qui démarre à 40 violations est un backlog
 * déguisé »* (doctrine de garde de l'Epic).
 *
 * L'intention, elle, est juste, et elle est écrite au point (4) de l'Epic : *« le pincement
 * passe par le même clamp `maxScaleRef.current`, jamais un second, sinon le plafond admin
 * `representations_config.{repr}.max_zoom` devient un mensonge sur mobile »*. Ce qui doit être
 * unique n'est donc pas le NOMBRE de clamps, c'est la **source du plafond** — et ce
 * compteur-là est à **zéro** depuis le début.
 *
 * ⭐ **Pourquoi une analyse de SOURCE et pas un rendu.** L'échec est MUET : un plafond littéral
 * (`8`, `DEFAULT_MAX_SCALE`) ou un second `useRef` rend une application qui marche, qui ne lève
 * rien, et qui bute « au mauvais endroit » — c'est-à-dire un réglage d'admin devenu inopérant
 * sur téléphone, sans une ligne de log. Même famille que
 * `src/app/especes/__tests__/maxZoomCablage2615.test.ts` et `plafondZoomRelatif2614.test.ts`.
 *
 * ⚠️ Et ce n'est PAS la garde du plafond lui-même : que `maxScaleRef` soit lu à l'ÉVÉNEMENT (et
 * non capturé dans une dépendance de `useCallback`) est verrouillé ailleurs. Ici on vérifie une
 * seule chose : que personne n'introduise une SECONDE source.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const CHEMIN = path.resolve(__dirname, '..', 'usePanZoom.ts')
const SRC = fs.readFileSync(CHEMIN, 'utf8')

/**
 * ⚠️ **La sonde lit le CODE, jamais les commentaires** — même précaution qu'`estCommentaire`
 * dans `usePanZoom.cadragePrePaint.test.tsx`, et ici elle n'est pas théorique : les blocs de
 * doc du hook citent `clampScale(NaN, min, Infinity)`, `maxScale={8}` et
 * `computeFitWhole(..., Number.POSITIVE_INFINITY, ...)` en toutes lettres.
 *
 * Les lignes de commentaire sont **vidées, pas supprimées** : les numéros de ligne du rapport
 * d'erreur doivent rester ceux du vrai fichier, sinon le message nomme la mauvaise ligne.
 */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/)/.test(l)
const CODE = SRC.split('\n')
  .map((l) => (estCommentaire(l) ? '' : l))
  .join('\n')

const ligneDe = (offset: number) => CODE.slice(0, offset).split('\n').length

/** Découpe les arguments d'un appel `nom(...)` au premier niveau de parenthèses. */
function argumentsDe(code: string, ouvrante: number): { args: string[]; fin: number } {
  let profondeur = 0
  let debut = ouvrante + 1
  const args: string[] = []
  for (let i = ouvrante; i < code.length; i++) {
    const c = code[i]
    if (c === '(' || c === '[' || c === '{') profondeur++
    else if (c === ')' || c === ']' || c === '}') {
      profondeur--
      if (profondeur === 0) {
        args.push(code.slice(debut, i))
        return { args: args.map((a) => a.trim().replace(/\s+/g, ' ')).filter((a) => a !== ''), fin: i }
      }
    } else if (c === ',' && profondeur === 1) {
      args.push(code.slice(debut, i))
      debut = i + 1
    }
  }
  throw new Error(`Parenthèse non refermée à l'offset ${ouvrante} — la sonde a perdu son repère.`)
}

/** Tous les appels à `nom(` dans le code, avec leurs arguments et leur ligne. */
function appelsDe(nom: string): { args: string[]; ligne: number }[] {
  const out: { args: string[]; ligne: number }[] = []
  const motif = new RegExp(`(^|[^\\w$.])${nom}\\(`, 'g')
  let m: RegExpExecArray | null
  while ((m = motif.exec(CODE)) !== null) {
    const ouvrante = m.index + m[0].length - 1
    const { args } = argumentsDe(CODE, ouvrante)
    out.push({ args, ligne: ligneDe(ouvrante) })
  }
  return out
}

/**
 * Les six fonctions du noyau pur qui prennent un plafond. Dans **toutes**, le plafond est
 * l'argument qui suit immédiatement le plancher — c'est ce qui rend la sonde robuste au
 * reformatage et aux arguments optionnels de queue (`computeFocusTransform` et
 * `computeFocusFrameTransform` portent le plafond en 5ᵉ et 7ᵉ position, pas en dernière : une
 * sonde écrite sur « le dernier argument » viserait `opts?.padding`).
 */
const PORTEUSES = [
  'clampScale',
  'zoomAtPoint',
  'pinchTransform',
  'computeFocusTransform',
  'computeFocusFrameTransform',
  'computeFitWhole',
] as const

/** Les deux seules expressions de plafond admises — une ref lue à l'événement, ou sa valeur. */
const PLAFONDS_ADMIS = ['maxScaleRef.current', 'effectiveMaxScale']

/**
 * Les repères de PLANCHER, qui disent à la sonde où chercher le plafond (l'argument suivant).
 *
 * ⚠️ Story `backlog-arbre-vivant-plancher-dezoom` — `plancher` s'ajoute à `minScale` : la molette et
 * le pincement bornent leur recul par `plancherDuGeste(…)` (plancher relatif au fit, D4), plus par
 * le `minScale` absolu. Seul le repère change ; ce que la sonde vérifie du plafond est intact. La
 * provenance de `plancher` est verrouillée par le dernier test de ce fichier.
 */
const PLANCHERS_ADMIS = ['minScale', 'plancher']
const indexPlancher = (args: string[]) => args.findIndex((a) => PLANCHERS_ADMIS.includes(a))

/**
 * ⚠️ **EXEMPTION NOMMÉE, appel par appel — jamais un motif large.** Les trois `computeFitWhole`
 * passent `Number.POSITIVE_INFINITY` en plafond, et ce n'est pas un trou : c'est la **sortie de
 * la circularité** (le fit ne peut pas dériver du plafond, qui dérive de lui), documentée à
 * trois endroits du hook. Chaque exemption est désignée par la signature de ses quatre premiers
 * arguments — un QUATRIÈME `computeFitWhole`, ou l'un de ces trois appelé sur d'autres mesures,
 * rougirait. Un motif large (« `computeFitWhole` est exemptée ») laisserait passer autre chose.
 */
const EXEMPTIONS_FIT = [
  'contentWidth | contentHeight | viewport.w | viewport.h', // le `fitScale` publié
  'c.w | c.h | viewport.w | viewport.h', // l'effet de cadrage (branche fit-whole)
  'c.w | c.h | v.w | v.h', // `reset()` — « Recadrer »
]

describe('usePanZoom — une seule SOURCE de plafond de zoom (28-4.1, D4)', () => {
  it('la sonde a ses repères : les six fonctions porteuses sont bien appelées', () => {
    for (const nom of PORTEUSES) {
      expect(
        appelsDe(nom).length,
        `Aucun appel à \`${nom}(\` dans le code de src/hooks/usePanZoom.ts. La fonction a été ` +
          'renommée, retirée, ou le découpage de commentaires a mangé le fichier : RÉACCORDER ' +
          'cette sonde, ne pas la supprimer — un vert silencieux sur un fichier qu’on ne lit ' +
          'plus est exactement ce que cette garde existe pour empêcher.'
      ).toBeGreaterThan(0)
    }
  })

  it('⛔ tout argument de PLAFOND vaut `maxScaleRef.current` ou `effectiveMaxScale`', () => {
    const violations: string[] = []
    const exemptionsVues: string[] = []

    for (const nom of PORTEUSES) {
      for (const { args, ligne } of appelsDe(nom)) {
        const iPlancher = indexPlancher(args)
        if (iPlancher === -1) {
          violations.push(
            `usePanZoom.ts:${ligne} — \`${nom}(\` n'a pas \`minScale\` en argument : la sonde ne ` +
              'sait plus où est le plafond. Passer le plancher explicitement, comme les autres.'
          )
          continue
        }
        const plafond = args[iPlancher + 1]
        if (plafond === undefined) {
          violations.push(
            `usePanZoom.ts:${ligne} — \`${nom}(\` s'arrête au plancher : le plafond retombe sur ` +
              '`DEFAULT_MAX_SCALE`, une SECONDE source, et le réglage admin ' +
              '`representations_config.{repr}.max_zoom` devient inopérant en silence.'
          )
          continue
        }
        if (nom === 'computeFitWhole') {
          const signature = args.slice(0, 4).join(' | ')
          if (!EXEMPTIONS_FIT.includes(signature)) {
            violations.push(
              `usePanZoom.ts:${ligne} — \`computeFitWhole(${signature})\` n'est pas dans les trois ` +
                'exemptions NOMMÉES de la sortie de circularité. Si cet appel est légitime, ' +
                "l'ajouter explicitement à EXEMPTIONS_FIT avec sa raison — jamais élargir le motif."
            )
            continue
          }
          exemptionsVues.push(signature)
          if (plafond !== 'Number.POSITIVE_INFINITY') {
            violations.push(
              `usePanZoom.ts:${ligne} — l'exemption \`${signature}\` ne passe plus ` +
                `\`Number.POSITIVE_INFINITY\` mais \`${plafond}\` : le fit APPLIQUÉ divergerait du ` +
                'fit PUBLIÉ (la maladie que 26-14 a soignée).'
            )
          }
          continue
        }
        if (!PLAFONDS_ADMIS.includes(plafond)) {
          violations.push(
            `usePanZoom.ts:${ligne} — \`${nom}(…, minScale, ${plafond})\` introduit une SECONDE ` +
              'source de plafond. Le plafond se lit à l’ÉVÉNEMENT, par `maxScaleRef.current` (ou ' +
              '`effectiveMaxScale` pour le `state` retourné) : un littéral, une constante ou un ' +
              'second `useRef` rend le réglage admin `max_zoom` inopérant sur mobile, SANS RIEN ' +
              'CASSER de visible.'
          )
        }
      }
    }

    // Compteur au démarrage de la story : **0**. Une garde qui démarre à trois violations est un
    // backlog déguisé — celle de l'Epic en aurait eu trois (cf. l'en-tête de ce fichier).
    expect(violations, `\n${violations.join('\n')}\n`).toEqual([])
    // Et les trois exemptions doivent TOUTES être encore là : en retirer une silencieusement
    // (par un refactor qui inlinerait `reset()`, par exemple) doit se voir.
    expect(exemptionsVues.sort()).toEqual([...EXEMPTIONS_FIT].sort())
  })

  it('le pincement lit le MÊME plafond que la molette (les deux chemins de zoom du hook)', () => {
    const molette = appelsDe('zoomAtPoint')
    const pincement = appelsDe('pinchTransform')
    expect(molette).toHaveLength(1)
    expect(pincement).toHaveLength(1)
    const plafondDe = (a: { args: string[] }) => a.args[indexPlancher(a.args) + 1]
    expect(plafondDe(pincement[0])).toBe(plafondDe(molette[0]))
    expect(plafondDe(pincement[0])).toBe('maxScaleRef.current')
  })

  it('le repère `plancher` n’a qu’une provenance : `plancherDuGeste`, lu à l’événement', () => {
    // Story `backlog-arbre-vivant-plancher-dezoom` — sans ce verrou, admettre `plancher` comme repère
    // laisserait passer un plancher littéral ou une seconde ref sous ce nom : le recul buterait au
    // mauvais endroit sur l'un des deux gestes, sans rien casser de visible.
    const affectations = [...CODE.matchAll(/\bconst plancher = ([^\n]*)/g)].map((m) => m[1].trim())
    expect(affectations).toHaveLength(2) // molette, pincement
    for (const a of affectations) {
      expect(a).toBe('plancherDuGeste(minScale, minScaleRef.current, stateRef.current.scale)')
    }
  })
})
