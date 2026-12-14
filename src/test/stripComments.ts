// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Découpage de commentaires pour **gardes statiques** (les tests qui scannent `src/**` à la
 * recherche d'un motif interdit : hardcode `web.`, tri LR en SQL, PII dans un payload
 * analytics, affirmation d'absence de menace…).
 *
 * ⚠️ **Pourquoi un module partagé, et pas une copie de plus.** Le dépôt en portait **sept**,
 * tous écrits à la main, tous à base de `replace(/\/\*[\s\S]*?\*\//g, …)` ou de comptage de
 * quotes. Ils partagent donc tous le même angle mort : **un marqueur de commentaire vu DANS
 * une chaîne n'en est pas un**. Un `'/*'` en littéral (motif regex, fragment de code affiché,
 * nom de test qui cite un glob) blanchit le fichier jusqu'au prochain `*​/`.
 *
 * Ce n'est pas théorique, c'est **mesuré** (revue adverse de `backlog-statuts-c3`) :
 * - garde AC3 de C3 : 117 lignes aveugles, dont 29 dans le fichier de garde lui-même ;
 * - **gardien d'INV-003** (`dbSchema.noHardcodedSchema`) — une des 5 **graines**, celle dont la
 *   violation casse un tenant `mdv` EN SILENCE et qui est **déjà partie en production une
 *   fois** : **89 lignes de code dans 8 fichiers** où un `web.observatoire_commune` hardcodé
 *   échappe au scan, dont 3 dans `ZoneDashboards.tsx`, un fichier de **production**.
 *
 * Un faux négatif de garde statique est le pire défaut possible de ce dispositif : il est
 * **muet**, et il rend la CI verte au moment précis où elle devrait mordre. D'où la règle
 * `improve-once-benefit-both` appliquée ici : un seul découpage, correct, partagé.
 *
 * ## Contrat
 *
 * - Les commentaires (ligne et bloc) sont remplacés par des **espaces**, jamais supprimés.
 * - Les **sauts de ligne sont préservés à l'identique** : `strip(src).split('\n')[i]` correspond
 *   toujours à `src.split('\n')[i]`. Indispensable aux gardes qui lisent une valve sur la ligne
 *   brute, ou qui rapportent un numéro de ligne — un décalage ferait accuser un innocent.
 * - Le **contenu des chaînes est conservé** : c'est la matière que les gardes doivent lire.
 *
 * ## Deux règles non négociables de l'automate
 *
 * 1. **Les quotes simples/doubles se resynchronisent au saut de ligne, le template NON.** Sans
 *    la resynchro, la moindre apostrophe française hors chaîne (`<p>l'encart</p>` en JSX,
 *    omniprésent dans ce dépôt) ouvrirait une chaîne fantôme avalant la suite du fichier. Sans
 *    l'exception du template, un `/*` écrit dans un littéral multi-lignes rouvre l'angle mort
 *    entier — c'est exactement par là que le trou s'était refermé mal une première fois.
 * 2. **L'état de chaîne distingue les FAMILLES de quotes.** Un comptage de parité globale
 *    (`['"`]` dans un même compteur) bascule sur un backtick écrit dans une chaîne simple —
 *    l'idiome de nommage des tests d'ici (`it('… dans `src/**` …')`), et la cause des 39 lignes
 *    aveugles mesurées dans `lrSelectionSourceUnique.test.ts`.
 *
 * ## Ce qu'il ne fait PAS
 *
 * Ce n'est pas un parseur TypeScript. Une **regex littérale** contenant deux slashes
 * consécutifs échappés (`/a\/\//`) est lue comme un commentaire de ligne : la fin de cette
 * ligne n'est pas scannée. Cas rare et borné à la ligne, jamais au fichier — contrairement au
 * défaut qu'il remplace. Si une garde a besoin d'une fidélité totale, il lui faut
 * `ts.createSourceFile`, pas ce module.
 */
export function stripComments(source: string): string {
  type Etat = 'code' | 'bloc' | 'quote-simple' | 'quote-double' | 'template'
  let etat: Etat = 'code'
  let out = ''

  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    const suivant = source[i + 1]

    if (etat === 'bloc') {
      if (c === '*' && suivant === '/') {
        etat = 'code'
        out += '  '
        i++
        continue
      }
      out += c === '\n' ? '\n' : ' '
      continue
    }

    if (etat === 'code') {
      if (c === '/' && suivant === '*') {
        etat = 'bloc'
        out += '  '
        i++
        continue
      }
      if (c === '/' && suivant === '/') {
        const fin = source.indexOf('\n', i)
        const stop = fin === -1 ? source.length : fin
        out += ' '.repeat(stop - i)
        i = stop - 1
        continue
      }
      if (c === "'") etat = 'quote-simple'
      else if (c === '"') etat = 'quote-double'
      else if (c === '`') etat = 'template'
      out += c
      continue
    }

    // Dans une chaîne : contenu conservé, échappement consommé en bloc.
    if (c === '\\') {
      out += c + (suivant ?? '')
      i++
      continue
    }
    if (
      (etat === 'quote-simple' && c === "'") ||
      (etat === 'quote-double' && c === '"') ||
      (etat === 'template' && c === '`')
    ) {
      etat = 'code'
    } else if (c === '\n' && etat !== 'template') {
      etat = 'code'
    }
    out += c
  }

  return out
}

/**
 * Masque le **contenu** des littéraux de chaîne (`'…'`, `"…"`, `` `…` ``) par des espaces, en
 * conservant les délimiteurs, la longueur totale et **tous** les sauts de ligne.
 *
 * ⚠️ **Complément de `stripComments`, pas son doublon** — les deux répondent à des besoins
 * opposés et cohabitent exprès. `stripComments` **conserve** les chaînes, parce que c'est la
 * matière que les gardes lisent (un `web.observatoire_commune` hardcodé vit DANS une chaîne).
 * `masqueChaines` les efface, parce qu'une garde qui compte des **structures** — parenthèses
 * appariées, crochets, virgules de niveau 0 — doit être aveugle à leur contenu.
 *
 * ⛔ **Ce qu'un comptage textuel non masqué produit, et pourquoi c'est le pire des deux sens**
 * (mesuré en revue adverse de `backlog-perf-concurrence-bornee-pool`, 2026-09-13) :
 * - `Promise.all([pool.query("… regexp_replace(x, ')', '') …"), autre()])` — la parenthèse vue
 *   dans la chaîne **ferme l'appel trop tôt** : l'argument extrait est tronqué, et le verdict
 *   peut basculer de « longueur inconnue » (rouge, correct) à « littéral court » (**vert, faux**).
 *   C'est un **faux négatif** de garde statique, c'est-à-dire une CI verte à l'instant précis où
 *   elle devrait mordre.
 * - `Promise.all(['a,b', p(), q(), r(), s()])` — la virgule vue dans la chaîne compte **six**
 *   entrées pour cinq. Sur une garde dont le seuil EST un nombre d'entrées, c'est le troisième
 *   exemplaire d'une famille déjà corrigée deux fois (virgule finale de Prettier, spread imbriqué
 *   dans des paramètres SQL) — et les deux premiers visaient les routes les mieux écrites.
 *
 * Contrat, identique à celui de `stripComments` sur ce point : `masqueChaines(s).length === s.length`
 * et `masqueChaines(s).split('\n')[i]` reste aligné sur `s.split('\n')[i]`. Les gardes qui
 * rapportent un numéro de ligne ou lisent une valve sur la ligne **brute** en dépendent.
 *
 * Les commentaires sont **traversés tels quels** (ni masqués, ni interprétés comme du code) :
 * l'usage attendu est `masqueChaines(stripComments(src))`, et cette tolérance évite qu'une
 * apostrophe de commentaire n'ouvre une chaîne fantôme si l'ordre est inversé.
 */
export function masqueChaines(source: string): string {
  type Etat = 'code' | 'bloc' | 'ligne' | 'quote-simple' | 'quote-double' | 'template'
  let etat: Etat = 'code'
  let out = ''

  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    const suivant = source[i + 1]

    if (etat === 'bloc') {
      if (c === '*' && suivant === '/') {
        etat = 'code'
        out += '*/'
        i++
        continue
      }
      out += c
      continue
    }

    if (etat === 'ligne') {
      if (c === '\n') etat = 'code'
      out += c
      continue
    }

    if (etat === 'code') {
      if (c === '/' && suivant === '*') {
        etat = 'bloc'
        out += '/*'
        i++
        continue
      }
      if (c === '/' && suivant === '/') {
        etat = 'ligne'
        out += '//'
        i++
        continue
      }
      if (c === "'") etat = 'quote-simple'
      else if (c === '"') etat = 'quote-double'
      else if (c === '`') etat = 'template'
      out += c
      continue
    }

    // Dans une chaîne : contenu EFFACÉ, longueur et sauts de ligne préservés.
    if (c === '\\') {
      out += suivant === undefined ? ' ' : suivant === '\n' ? ' \n' : '  '
      i++
      continue
    }
    if (
      (etat === 'quote-simple' && c === "'") ||
      (etat === 'quote-double' && c === '"') ||
      (etat === 'template' && c === '`')
    ) {
      etat = 'code'
      out += c
      continue
    }
    // ⚠️ Resynchro au saut de ligne pour les quotes simples/doubles, JAMAIS pour le template —
    // même règle que `stripComments`, et pour la même raison (une apostrophe française hors
    // chaîne ne doit pas avaler la suite du fichier).
    if (c === '\n') {
      if (etat !== 'template') etat = 'code'
      out += '\n'
      continue
    }
    out += ' '
  }

  return out
}
