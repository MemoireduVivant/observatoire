// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE À DEUX FOYERS — story `backlog-perf-harnais-visiteur` (B1), D5 / AC12.
 *
 * ⛔ **Ce que cette garde existe pour empêcher est MUET de bout en bout.** Les noms des
 * marqueurs de performance vivent dans DEUX foyers que rien ne relie : `src/lib/perfMarks.ts`
 * les POSE dans la page, le harnais de mesure déclare ceux qu'il ATTEND. Renommer un
 * marqueur d'un seul côté ne casse rien : le harnais lit `null` et la métrique disparaît du
 * relevé. Ce fichier tient la part de la page ; l'accord des noms se vérifie avec le harnais.
 *
 * ⛔ **Aucun test de rendu ne peut le voir**, et c'est pourquoi la garde est STATIQUE.
 * ⚠️ Elle suit le patron de `scripts/__tests__/` : analyse de SOURCE, aucun navigateur.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  MARQUES_FICHE,
  MARQUE_ARMES,
  MARQUE_PREMIER_CONTENU,
  MARQUE_CARTE_UTILISABLE,
  MARQUE_PAGE_STABLE,
  MARQUES_METRIQUES,
} from '../perfMarks'

const RACINE = resolve(__dirname, '../../..')

describe('AC12 — les marqueurs de la page : nommés, et réellement posés', () => {
  /** ⛔ L'ensemble s'accorde aussi quand les DEUX sont vides. Sans cette ancre, supprimer
   *  les quatre noms des deux côtés laisserait la garde verte et la mesure morte. */
  it('les quatre noms sont là, nommément', () => {
    expect([...MARQUES_FICHE]).toEqual([
      'obs:marqueurs-armes', 'obs:premier-contenu', 'obs:carte-utilisable', 'obs:page-stable',
    ])
    expect(MARQUES_METRIQUES).toHaveLength(3)
    expect(MARQUES_METRIQUES).not.toContain(MARQUE_ARMES)   // le témoin n'est pas une métrique
  })

  /** Chaque marque de métrique doit être POSÉE quelque part dans `src/**`, sinon le contrat
   *  est tenu des deux côtés pour une marque que personne n'écrit. */
  it.each([
    [MARQUE_ARMES, 'MARQUE_ARMES'],
    [MARQUE_PREMIER_CONTENU, 'MARQUE_PREMIER_CONTENU'],
    [MARQUE_CARTE_UTILISABLE, 'MARQUE_CARTE_UTILISABLE'],
    [MARQUE_PAGE_STABLE, 'MARQUE_PAGE_STABLE'],
  ])('« %s » est réellement APPELÉE quelque part dans src/**', (_nom, constante) => {
    const sites = sitesDePose(constante)
    expect(
      sites.length,
      `aucun APPEL de pose ne cite \`${constante}\` dans src/** : la marque est déclarée des deux ` +
      `côtés du contrat et posée nulle part — le relevé publiera « jamais atteint » à vie.`,
    ).toBeGreaterThan(0)
  })
})

/**
 * Sites de POSE d'une marque dans `src/**` — un APPEL, jamais une simple citation.
 *
 * ⛔ **Chercher le nom de la constante n'importe où NE SUFFIT PAS, et la mutation l'a montré** :
 * retirer l'import en laissant l'appel, ou l'inverse, laissait la garde verte parce que le
 * fichier citait encore le symbole. On exige donc la constante en ARGUMENT d'un des trois
 * poseurs. ⚠️ Cette liste de poseurs est le seul point à tenir à jour si un quatrième
 * apparaît : elle est courte exprès, et un poseur non listé fait rougir la garde plutôt que
 * de la contourner — un faux NÉGATIF de gardien est muet, un faux positif ne l'est pas.
 */
function sitesDePose(constante: string): string[] {
  const { execFileSync } = require('node:child_process') as typeof import('node:child_process')
  const POSEURS = ['marquerUneFois', 'useMarquePerf', 'useMarquePerfQuand']
  const motif = `(${POSEURS.join('|')})\\(${constante}[,)]`
  try {
    const out = execFileSync('grep', ['-rlE', motif, resolve(RACINE, 'src')], { encoding: 'utf8' })
    return out.split('\n').filter((f) => f && !f.includes('__tests__'))
  } catch { return [] }
}

/**
 * GARDE DE PRÉDICAT — « page stable » ne se pose pas sur une page EN ERREUR.
 *
 * ⛔ **Ce que cette garde empêche est muet, et il est FLATTEUR** (revue adverse du
 * 2026-09-15). `loading` retombe dans DEUX cas : le fetch a réussi, ou il a échoué. Sans
 * `!error` dans le prédicat, une route en 500 fait passer `loading` à `false` en ~180 ms,
 * la fiche rend son encart d'erreur, et la cellule publie `mark_page_stable_ms: 180` :
 * la MEILLEURE valeur possible de la métrique 4, sur une page qui n'a rien affiché. Rien
 * ne casse, aucune cellule n'est invalidée, et le chiffre part en campagne.
 *
 * ⛔ **La garde porte sur les DEUX surfaces, parce que le défaut est ASYMÉTRIQUE par
 * nature** : les prédicats diffèrent déjà (`cubeLoading` n'existe que côté supra), donc
 * personne ne remarquera que `!error` a disparu d'un seul côté. Un test de rendu ne peut
 * pas le voir non plus : il faudrait monter la fiche sur une route en échec ET lire le
 * tampon `performance`, c'est-à-dire reconstruire le harnais.
 */
describe('métrique 4 — « page stable » n’est jamais posée sur une fiche en erreur', () => {
  it.each([
    ['src/components/fiche-taxon/FicheEspeceContent.tsx', 'espèce'],
    ['src/components/fiche-taxon/FicheTaxonSupraContent.tsx', 'taxon supra'],
  ])('%s pose MARQUE_PAGE_STABLE sous `!error`', (fichier) => {
    const src = readFileSync(resolve(RACINE, fichier), 'utf8')
    const appel = /useMarquePerfQuand\(\s*MARQUE_PAGE_STABLE\s*,([^,]*),/.exec(src)
    expect(appel, `aucune pose de MARQUE_PAGE_STABLE dans ${fichier} : la métrique 4 a disparu de cette surface`).toBeTruthy()
    const predicat = (appel as RegExpExecArray)[1]
    expect(
      predicat,
      `le prédicat de « page stable » de ${fichier} ne teste pas \`!error\` (lu : «${predicat.trim()}») — ` +
      `une fiche dont le fetch a ÉCHOUÉ verrait \`loading\` retomber et publierait la MEILLEURE valeur ` +
      `possible de la métrique 4 sur une page qui n'affiche rien.`,
    ).toMatch(/!\s*error/)
  })
})
