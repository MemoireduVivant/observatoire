// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Le canal `?cd_refs=`, décidé une seule fois.** Story 18-37 (fiche), partagé avec le monde
 * territoire par `backlog-perf-carte-mailles-territoire` (B12b).
 *
 * ## Pourquoi ce module existe
 *
 * La logique vivait dans `src/app/api/taxons/[rang]/[cd_ref]/mailles/route.ts`, en fonction
 * locale non exportée. B12b en avait besoin à l'identique pour la carte du territoire, et le
 * dépôt a une directive explicite sur ce cas (2026-06-30, mémoire
 * `feedback_defork_chart_actions_export`) : **parité stricte et code partagé, « improve once,
 * benefit both »**. Recopier huit lignes aurait produit deux vérités qui divergeraient au
 * premier correctif — la borne, la règle sur les négatifs, ou la distinction absent/vide.
 *
 * ⛔ **Et il ne vit PAS sous `src/lib/fiches/**`** : les deux mondes l'importent, et le ranger
 * chez l'un des deux ferait du second un invité.
 *
 * ## La distinction qui porte tout le contrat
 *
 * ⛔ **« Paramètre ABSENT » et « paramètre présent mais VIDE » ne veulent pas dire la même
 * chose, et les confondre produit un mensonge d'interface.**
 *
 * - **Absent** ⇒ `undefined` ⇒ aucune clause SQL ⇒ carte **pleine**. C'est l'état d'un visiteur
 *   qui n'a rien filtré, et le SQL doit y rester byte-identique.
 * - **Présent, même vide ou illisible** ⇒ `[]` ⇒ `cd_ref = ANY('{}')` ⇒ carte **vide, et
 *   honnête** : le visiteur a posé un filtre qui ne retient aucune espèce, la carte doit le
 *   dire. ⛔ Replier un set filtré vide vers la carte pleine serait le « faux réactif » que la
 *   story 18-37 interdit nommément (§63 / AC1) : l'utilisateur voit une carte pleine et croit
 *   que son filtre n'a rien retiré, alors qu'il a tout retiré.
 *
 * ⇒ La décision absent/présent **n'appartient pas** au parseur de valeurs : elle appartient à
 * {@link lireCdRefsParam}, qui lit la présence de la clé. Un parseur qui prendrait une `string`
 * ne pourrait pas les distinguer, et c'est exactement la faute qu'un appelant commettrait en
 * passant `searchParams.get('cd_refs') ?? ''`.
 */

/**
 * Borne de longueur, **défense en profondeur** contre un lien forgé.
 *
 * ⚠️ En pratique, les deux mondes restent loin dessous : côté fiche le grain servi tient en
 * quelques dizaines d'espèces, et côté territoire le set est borné par les espèces **de la
 * zone** — 2 736 mesurées sur la plus grosse intercommunalité d'une base réelle. Ce
 * dernier chiffre n'est pas une supposition : la même séance a mesuré que 684 et 2 736 `cd_ref`
 * coûtent le même prix **à 0,26 % près** (3 007 680 contre 3 015 528 buffers), ce qui referme la
 * crainte héritée d'AC-L2 de 18-59 (`ANY(~10 000)` à 1 066 ms sur un rang entier).
 */
export const CD_REFS_MAX = 10_000

/**
 * CSV d'entiers positifs. Valeurs invalides, nulles ou négatives **ignorées**, jamais
 * réparées ; longueur bornée.
 *
 * Rend TOUJOURS un `number[]`, possiblement vide — voir l'en-tête du module : l'absence du
 * paramètre se décide chez {@link lireCdRefsParam}, pas ici.
 */
export function parseCdRefsParam(raw: string): number[] {
  return raw
    .split(',')
    .map((s) => {
      const n = Number(s.trim())
      return Number.isInteger(n) && n > 0 ? n : null
    })
    .filter((n): n is number => n !== null)
    .slice(0, CD_REFS_MAX)
}

/**
 * Lit `?cd_refs=` dans une query et rend **`undefined` quand la clé est absente**, un `number[]`
 * (possiblement vide) quand elle est présente.
 *
 * C'est la porte que les routes emploient : elle porte la distinction que l'en-tête du module
 * explique, à un seul endroit.
 */
export function lireCdRefsParam(sp: URLSearchParams): number[] | undefined {
  return sp.has('cd_refs') ? parseCdRefsParam(sp.get('cd_refs') ?? '') : undefined
}
