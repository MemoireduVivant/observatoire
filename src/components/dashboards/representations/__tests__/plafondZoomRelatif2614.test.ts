// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-14 — **AC-5, garde STATIQUE : aucun plafond de zoom en dur, et aucune surface oubliée.**
 *
 * ⭐ **Pourquoi une analyse de source et pas un test de comportement.** Ce que l'AC promet est une
 * propriété du DÉPÔT (« il n'existe qu'un endroit où un plafond est écrit »), pas d'un rendu. Un test
 * comportemental est aveugle aux deux fautes qui comptent : une 8ᵉ surface montée sans `maxZoom` — elle
 * hériterait du plafond absolu d'avant la story, silencieusement, et 26-15 ne pourrait pas la régler —
 * et un littéral posé au call-site « juste pour essayer », qui rendrait le réglage admin de 26-15
 * inopérant sur cette surface sans qu'aucun test ne rougisse. Même famille que
 * `dbSchema.noHardcodedSchema.test.ts` (INV-003) et que l'AC-2 de 26-13.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { DEFAULT_MAX_ZOOM_BY_REPR } from '@/lib/especes/zoomLimits'
import { REPRESENTATION_IDS } from '@/lib/representationsCatalog'

const SRC = path.resolve(__dirname, '../../../..') // → src/

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) fichiersTs(p, acc)
    else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Tout `src/`, tests exclus (un test a le droit de poser un littéral : c'est son objet). */
const TOUS_LES_TS = fichiersTs(SRC).filter((f) => !/__tests__/.test(f))

/**
 * ⚠️ **`/^\s*(\/?\*|\/\/)/` et non `/^\s*(\*|\/\/)/`** — correctif de code review (2026-07-30). La
 * version d'origine ne reconnaissait pas une ligne OUVRANT un bloc (`/** … *​/` sur une seule ligne,
 * ou `/*` en tête) : un JSDoc mono-ligne mentionnant `maxScale` faisait rougir la garde du bas sans
 * qu'aucun défaut n'existe, et le réflexe devant un faux positif est de relâcher la garde.
 */
const estCommentaire = (ligne: string) => /^\s*(\/?\*|\/\/)/.test(ligne)

/**
 * **TOUS** les blocs d'ouverture `<PanZoomViewport … >` d'un fichier.
 *
 * ⚠️⚠️ **Correctif de code review (2026-07-30) — la garde ne lisait que le PREMIER.** Elle utilisait
 * `/<PanZoomViewport\b[\s\S]*?>/.exec(...)`, en s'autorisant par un commentaire (« un fichier = une
 * surface, vérifié par le compte ci-dessus ») une conclusion que le compte ne donne pas : il compte 5
 * **fichiers**, pas un tag par fichier. Un second viewport monté dans un fichier existant — mode
 * comparaison, vue plein écran — n'était ni compté, ni contrôlé pour `maxZoom`, ni contrôlé pour
 * `resolveMaxZoom` : la surface héritait du plafond d'avant la story et devenait inaccessible au
 * réglage de 26-15. Soit exactement les deux fautes que ce fichier dit attraper.
 *
 * ⚠️ Le découpage écarte les `>` qui ne ferment pas la balise (`=>`, comparaisons, `>` dans un
 * commentaire intra-balise — le diff de 26-14 en ajoute justement dans `TreeTaxonomique`), sans quoi le
 * bloc était tronqué avant d'atteindre `maxZoom` et la garde passait sur du vide.
 */
function blocsViewport(fichier: string): string[] {
  const lignes = fs.readFileSync(fichier, 'utf8').split('\n')
  const blocs: string[] = []
  let courant: string[] | null = null
  for (const ligne of lignes) {
    if (estCommentaire(ligne)) continue
    if (courant === null) {
      if (!/<PanZoomViewport\b/.test(ligne)) continue
      courant = [ligne]
    } else {
      courant.push(ligne)
    }
    // Fin de balise = un `>` qui n'est ni une flèche `=>` ni un `>=`.
    if (/(?<![=>])>\s*$/.test(ligne.replace(/=>/g, '  '))) {
      blocs.push(courant.join('\n'))
      courant = null
    }
  }
  if (courant) blocs.push(courant.join('\n'))
  return blocs
}

/**
 * Les fichiers qui montent RÉELLEMENT un `<PanZoomViewport`.
 *
 * ⚠️ **Les lignes de commentaire sont écartées, et ce n'est pas un détail** : `RepresentationFrame.tsx`
 * cite `<PanZoomViewport w-full h-full>` dans sa doc d'en-tête pour expliquer ce qu'il reçoit en
 * `children`. Compté comme monteur, il faisait échouer les trois gardes ci-dessous sur un fichier qui
 * ne monte rien — un faux positif qui aurait poussé à relâcher la garde plutôt qu'à la corriger.
 *
 * ⚠️ **Déclaré APRÈS `blocsViewport`/`estCommentaire`, et ce n'est pas un choix de mise en page** : ce
 * `filter` s'exécute à l'initialisation du module. Placé avant elles, il lisait `estCommentaire` (une
 * `const`) en zone morte temporelle et le fichier de test entier explosait au chargement.
 */
const MONTEURS = TOUS_LES_TS.filter((f) => blocsViewport(f).length > 0)

/**
 * L'id de représentation qu'un bloc `<PanZoomViewport>` consomme, **résolu PAR BLOC** :
 * `maxZoom={X}` ⇒ on cherche `const X = useMaxZoom('<id>')` dans le fichier.
 *
 * ⚠️⚠️ **Correctif de code review (2026-08-01) — la garde était redevenue file-level.** La version
 * 26-15 lisait `/\buseMaxZoom\('([a-z]+)'\)/.exec(contenu)` : `.exec` non global sur le fichier
 * entier ne rend que la PREMIÈRE occurrence, et la condition de provenance ne testait qu'une
 * présence quelque part dans le fichier. Deux viewports dans un même fichier — mode comparaison,
 * vue plein écran — redevenaient donc indiscernables : le second pouvait consommer le plafond d'une
 * AUTRE représentation, ou n'être couvert par rien, sans que le `toEqual` bouge. C'est exactement
 * la faille que `blocsViewport` avait fermée le 2026-07-30, rouverte par l'autre bout.
 *
 * ⇒ On n'exige plus que l'identifiant s'appelle `maxZoom` (un second viewport a besoin d'un second
 * nom) ; on exige qu'il SOIT un identifiant — un littéral `maxZoom={8}` n'en est pas un — et que
 * cet identifiant-LÀ vienne du hook.
 */
const EST_IDENTIFIANT = /^[A-Za-z_$][\w$]*$/
function idDuBloc(contenu: string, bloc: string): { valeur: string; id: string | null } {
  const valeur = /\bmaxZoom=\{([^}]*)\}/.exec(bloc)?.[1]?.trim() ?? ''
  if (!EST_IDENTIFIANT.test(valeur)) return { valeur, id: null }
  const src = new RegExp(`\\bconst\\s+${valeur}\\s*=\\s*useMaxZoom\\(\\s*'([a-z]+)'\\s*\\)`)
  return { valeur, id: src.exec(contenu)?.[1] ?? null }
}

describe('AC-5 — le plafond ne s’écrit qu’à un seul endroit', () => {
  it('les 5 surfaces à viewport sont trouvées (sinon la garde ne mesure rien)', () => {
    // Non vacu : si la détection cassait (renommage du composant, wrapper intermédiaire), tous les
    // tests suivants passeraient sur un ensemble vide.
    expect(MONTEURS.length).toBe(5)
  })

  it('⭐ chaque `<PanZoomViewport>` reçoit un `maxZoom` — aucune surface n’hérite du plafond absolu', () => {
    const sans: string[] = []
    // ⚠️ TOUS les blocs de chaque fichier, pas seulement le premier (cf. `blocsViewport`).
    for (const f of MONTEURS) {
      blocsViewport(f).forEach((bloc, i) => {
        if (!/\bmaxZoom=/.test(bloc)) sans.push(`${path.relative(SRC, f)}#${i}`)
      })
    }
    expect(sans).toEqual([])
  })

  it('⭐ et ce `maxZoom` vient du hook tenant, jamais d’un littéral ni d’une constante locale', () => {
    const fautifs: string[] = []
    for (const f of MONTEURS) {
      const contenu = fs.readFileSync(f, 'utf8')
      blocsViewport(f).forEach((bloc, i) => {
        // ⚠️ **Deux conditions, parce qu'aucune ne suffit seule** : `maxZoom={8}` n'est pas un
        // identifiant (1ʳᵉ), et `maxZoom={monPlafond}` sans `const monPlafond = useMaxZoom('…')`
        // n'a pas de provenance (2ᵈᵉ). Ce qui reste interdit est ce qui l'était en 26-14 : un
        // plafond écrit au call-site « juste pour essayer », qui rendrait le réglage admin
        // inopérant sur cette surface sans qu'aucun test ne rougisse.
        const { valeur, id } = idDuBloc(contenu, bloc)
        if (!EST_IDENTIFIANT.test(valeur)) {
          fautifs.push(`${path.relative(SRC, f)}#${i} → maxZoom={${valeur}}`)
          return
        }
        if (id === null) {
          fautifs.push(`${path.relative(SRC, f)}#${i} → \`${valeur}\` non issu de useMaxZoom('<id>')`)
        }
      })
    }
    expect(fautifs).toEqual([])
  })

  it('⛔ l’ancienne prop absolue `maxScale` n’est plus déclarée ni passée nulle part', () => {
    // Elle a été REMPLACÉE, pas doublée : deux unités auraient divergé en silence. Le compilateur
    // attrape un `maxScale=` passé à `PanZoomViewport` (prop inconnue), mais PAS sa résurrection dans
    // une signature de hook maison ni dans un objet d'options.
    const fautifs: string[] = []
    for (const f of TOUS_LES_TS) {
      const contenu = fs.readFileSync(f, 'utf8')
      for (const ligne of contenu.split('\n')) {
        // Les commentaires ont le droit d'en parler — c'est même ce que la doc du remplacement fait.
        if (estCommentaire(ligne)) continue
        if (/\bmaxScale\b/.test(ligne)) fautifs.push(`${path.relative(SRC, f)} → ${ligne.trim()}`)
      }
    }
    expect(fautifs).toEqual([])
  })

  it('⛔ aucun `RADIAL_MAX_SCALE`-like : pas de plafond nommé hors de `zoomLimits.ts`', () => {
    // La Couronne portait un plafond absolu propre (`RADIAL_MAX_SCALE = 8`). Le remède n'est pas de le
    // renommer mais de le faire vivre dans la table par représentation, où 26-15 saura le lire.
    //
    // ⚠️ **Portée BORNÉE au pan/zoom de l'arbre du vivant, et bornée par PÉRIMÈTRE, pas par liste
    // d'exceptions.** `MAX_ZOOM` existe aussi côté CARTE (`ObsMapLayers`
    // `CLUSTER_MAX_ZOOM`) : ce sont des niveaux de zoom MapLibre, une autre grandeur, un autre écran,
    // aucun rapport avec `fitScale`. Les exempter nommément aurait fait rougir cette garde à la
    // prochaine constante de carte — donc l'aurait fait relâcher. Le périmètre est le bon outil.
    const PERIMETRE = /(components\/dashboards\/|lib\/especes\/|hooks\/usePanZoom\.ts$|lib\/panZoomMath\.ts$)/
    const fautifs: string[] = []
    for (const f of TOUS_LES_TS.filter((x) => PERIMETRE.test(x))) {
      if (/lib\/especes\/zoomLimits\.ts$/.test(f)) continue
      for (const ligne of fs.readFileSync(f, 'utf8').split('\n')) {
        if (estCommentaire(ligne)) continue
        if (/(const|let|export const)\s+[A-Z_]*MAX_(SCALE|ZOOM)[A-Z_]*\s*=/.test(ligne)) {
          fautifs.push(`${path.relative(SRC, f)} → ${ligne.trim()}`)
        }
      }
    }
    // `panZoomMath.ts` garde `DEFAULT_MAX_SCALE` : c'est le REPLI du noyau (viewport non mesuré), pas
    // un réglage de représentation. C'est la seule exception DANS le périmètre, et elle est nommée.
    expect(fautifs).toEqual(['lib/panZoomMath.ts → export const DEFAULT_MAX_SCALE = 4'])
  })
})

describe('AC-2 — chaque surface à viewport lit SON entrée de la table', () => {
  it('les `useMaxZoom(<id>)` des call-sites couvrent exactement les 5 reprs zoomables', () => {
    // ⚠️ 26-15 — l'id se lit à l'appel du hook, mais il est rattaché à SON bloc (cf. `idDuBloc`) :
    // un second viewport dans un fichier existant apporte son propre id, ou rougit. Une 8ᵉ surface
    // montée sans la sienne fait rougir le `toEqual` ci-dessous — y compris si elle arrive dans un
    // fichier qui monte déjà une surface couverte.
    const ids = new Set<string>()
    for (const f of MONTEURS) {
      const contenu = fs.readFileSync(f, 'utf8')
      for (const bloc of blocsViewport(f)) {
        const { id } = idDuBloc(contenu, bloc)
        if (id) ids.add(id)
      }
    }
    expect([...ids].sort()).toEqual(['icicle', 'radial', 'sunburst', 'tree', 'treemap'])
    // … et chacun est bien un id du catalogue (pas une chaîne inventée qui tomberait sur le repli).
    for (const id of ids) expect(REPRESENTATION_IDS).toContain(id)
    for (const id of ids) expect(DEFAULT_MAX_ZOOM_BY_REPR[id as never]).toBeTypeOf('number')
  })
})
