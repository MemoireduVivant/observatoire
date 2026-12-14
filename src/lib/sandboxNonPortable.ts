// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **ce qu'un GESTE écrit et
 * que le lien ne peut pas porter.**
 *
 * ## Le défaut que ce module ferme : une vérité PARTIELLE, pas un silence
 *
 * Le modèle mental de BAS-4 est « une écriture, une clé, une section ». Il ne couvre pas le cas
 * d'un bouton dont **certaines** écritures sont capturables. Le bouton « Enregistrer » de la
 * section « Style de la carte » lance **trois** écritures : deux vont dans `admin_config` (donc
 * dans le lien), la troisième dans la table `choropleth_config` (donc nulle part). Le visiteur
 * change une rampe de couleurs, clique, et le bandeau annonce « Ce lien emporte 2 réglages ».
 * La phrase est **vraie**. Elle est aussi **trompeuse** : la rampe, c'est-à-dire précisément ce
 * qu'il vient de régler, ne voyage pas et n'est nommée nulle part.
 *
 * ⚠️ **Une vérité partielle coûte plus cher à diagnostiquer qu'un silence.** Un silence total
 * pousse à chercher ; un décompte à « 2 réglages » rassure et referme la question. Le visiteur
 * ouvre le lien, la carte est inchangée, et il ne peut pas savoir pourquoi puisque le produit
 * vient de lui affirmer que deux réglages ont été emportés.
 *
 * ⇒ Nouveau contrat (D1) : **quand un clic déclenche N écritures dont M sont capturables,
 * l'accumulateur reçoit les M valeurs ET un marqueur non portable pour les N−M autres.**
 *
 * ✅ **Le cas d'origine est RÉSOLU depuis la story `backlog-admin-05`** : le style de la carte est
 * devenu la clé `choropleth_style`, capturable et prévisualisable. Le bouton « Style de la carte »
 * fait trois écritures `admin_config`, le bandeau compte trois réglages, et le marqueur
 * `choropleth_config` a quitté ce module. Le contrat reste, pour `stat_info_overrides`.
 *
 * ## ⛔ Ce module livre un AVEU, pas une capacité (périmètre, verbatim de la story)
 *
 * Il ne rend pas `stat_info_overrides` **prévisualisable** : c'est une **table distincte**
 * d'`admin_config`, et la charge `?preview=` ne porte que des clés `admin_config` (merge shallow
 * par clé). ⛔ Ne jamais « débloquer » une table en portant le header sur la branche admin : ce
 * serait rouvrir ce que BAS-0 et BAS-3 ont fermé. Le seul chemin est celui qu'a pris le style de
 * la carte (story `backlog-admin-05`) : devenir une clé `admin_config`.
 *
 * ## ⛔ MODULE PUR, ZÉRO IMPORT — et ce n'est pas de la coquetterie
 *
 * Il est importé par `src/lib/data/admin.ts`, atteint jusqu'à la story `backlog-admin-05` depuis
 * l'**accueil public** (`useChoroplethData`). Y faire entrer `@/lib/previewCharge` aurait fait
 * descendre `previewAdminConfigSchema` (donc tout Zod et les 32 sections du schéma d'écriture)
 * dans le bundle de la page d'accueil d'un tenant payant, pour un aveu qui ne s'affiche que sur
 * l'instance de démonstration. Le lien est coupé ; la discipline reste. Le seul lien avec le producteur est un import
 * **de type** dans l'autre sens (`previewCharge.ts` importe `MarqueurNonPortable` pour rendre
 * son `satisfies` exhaustif), et un import de type ne survit pas à la compilation.
 */

/**
 * **Les réglages qu'un geste peut écrire et qu'aucun lien ne peut porter.**
 *
 * ⚠️ **Ce sont des NOMS DE TABLE, pas des clés de configuration**, et c'est toute la raison
 * d'être du module : `admin_config` voyage (clé par clé, sous le contrôle de
 * `previewAdminConfigSchema`), `stat_info_overrides` est une table à part. Aucun marqueur n'est
 * un `AdminConfigKey`, vérifié par une garde, parce que le jour où l'un le deviendrait, le
 * marqueur cesserait d'être un aveu pour devenir une section fantôme.
 *
 * ⚠️ `choropleth_config` en est SORTI (story `backlog-admin-05`) : aucune écriture ne vise plus
 * cette table, le style de la carte est la clé `choropleth_style`. Un marqueur qu'aucun refus ne
 * peut poser nommerait au visiteur un réglage qui voyage désormais.
 *
 * ⛔ **Un marqueur ne pèse RIEN et n'est JAMAIS une section** (D5). Il entre dans
 * l'accumulateur, donc dans `construireChargePreview`, où il tombe **par construction** dans la
 * branche « hors périmètre » : il n'est pas dans `CLES_PREVISUALISABLES` (liste DÉRIVÉE du
 * schéma, à laquelle un nom de table ne peut pas entrer). Conséquences testées explicitement :
 * le décompte « Ce lien emporte N réglages » **n'augmente pas**, et la charge encodée ne porte
 * jamais le marqueur.
 */
export const MARQUEURS_NON_PORTABLES = ['stat_info_overrides'] as const

export type MarqueurNonPortable = (typeof MARQUEURS_NON_PORTABLES)[number]

/**
 * **La route d'écriture → le marqueur qu'elle désigne** (D2).
 *
 * ⛔ **Le chemin de la route, jamais le nom de la fonction appelante.** Le marqueur est posé au
 * point où le refus est **détecté et typé** — un helper unique de la couche de données —, qui ne
 * connaît de son appelant que l'URL qu'il vient d'interroger. C'est aussi ce qui rend la table
 * pure et testable seule.
 *
 * ⚠️ **Une route absente n'est PAS une faute** : `POST /api/admin/reset/` vit sur
 * `/admin/securite`, écran nommément fermé en bac à sable, donc inatteignable. Elle porte une
 * valve motivée au point d'appel (D7), pas une entrée ici — une entrée nommerait au visiteur un
 * réglage qu'il n'a aucun moyen d'écrire.
 */
export const MARQUEUR_PAR_ROUTE = {
  '/api/admin/stat-info': 'stat_info_overrides',
} as const satisfies Record<string, MarqueurNonPortable>

/**
 * Le marqueur d'une route d'écriture, ou `null` si elle n'en désigne aucun.
 *
 * ⚠️ **La NORMALISATION est le cœur du peu de code qu'il y a ici, et son absence serait MUETTE.**
 * Le dépôt a écrit ses routes de mutation de deux façons : `'/api/admin/stat-info/'` avec barre
 * finale (`saveStatInfo`), `'/api/admin/choropleth-config'` sans (l'ex-`saveChoroplethAdminConfig`,
 * retirée par `backlog-admin-05`), et une comparaison stricte aurait reconnu l'une et manqué
 * l'autre. La table n'a plus qu'une entrée ; la normalisation reste, pour la suivante.
 *
 * ⚠️ **Et il y a une SECONDE raison, mesurée sur l'instance de démonstration le 2026-09-12, que
 * l'analyse de la story n'avait pas vue** : `next.config.js` pose `trailingSlash: true`, donc
 * `PUT /api/admin/choropleth-config` répondait **308** vers `/api/admin/choropleth-config/` avant
 * de rendre son `403 sandbox_lecture_seule` (vérifié par `curl` sur
 * `bas-biodivhdf.memoireduvivant.com`), et toute route d'écriture fait de même. L'application **écrit** donc une route et le réseau en
 * **sert** une autre : les deux orthographes ne sont pas un désordre de style du dépôt, elles
 * sont une propriété du framework. ⛔ Corollaire à ne pas défaire : si un jour on préférait
 * classer sur `res.url` (l'URL EFFECTIVE, donc celle d'après la redirection) plutôt que sur le
 * littéral de l'appelant, la table continuerait de répondre juste — mais **uniquement grâce à
 * cette normalisation**. Verrouillé par `sandboxNonPortable.bas11.test.ts`.
 *
 * ⛔ **Et l'ORIGINE fait partie de cette normalisation, sinon la phrase ci-dessus serait fausse**
 * (relevé en revue adverse, 2026-09-12, par les deux couches indépendamment). `res.url` est
 * toujours **ABSOLU** (`https://host/api/admin/stat-info/`) : une normalisation qui ne
 * retire que la query, le fragment et la barre finale rendrait `null` sur cette forme, c'est-à-dire
 * **aucun marqueur**, c'est-à-dire le silence d'origine. Le corollaire était écrit, le test qui
 * prétendait le verrouiller passait `new URL(...).pathname` — donc l'entrée d'APRÈS la
 * transformation que le code ne faisait pas : il prouvait que `URL.pathname` fonctionne.
 * ⚠️ Un `replace` et non `new URL(…)`, qui **jette** sur une entrée relative — or l'appelant
 * d'aujourd'hui passe justement un chemin nu.
 *
 * ⛔ `Object.hasOwn`, jamais un accès nu : l'argument vient d'un appelant non validé et un accès
 * nu traverse la CHAÎNE DE PROTOTYPE (même précaution que `libelleDe`, pour la même raison — une
 * route nommée `constructor` rendrait la fonction native).
 */
export function marqueurDeLaRoute(route: string): MarqueurNonPortable | null {
  const nue = route
    .replace(/^[a-zA-Z][\w+.-]*:\/\/[^/]*/, '')
    .split('?')[0]
    .split('#')[0]
    .replace(/\/+$/, '')
  return Object.hasOwn(MARQUEUR_PAR_ROUTE, nue)
    ? (MARQUEUR_PAR_ROUTE as Record<string, MarqueurNonPortable>)[nue]
    : null
}

/**
 * Le point de collecte, publié par `SandboxChargeProvider` **pendant son rendu** (D3).
 *
 * ⛔ **Portée module = portée ONGLET côté navigateur, portée PROCESS côté serveur — et c'est
 * pourquoi la publication est INERTE côté serveur** (voir `publierCollecteNonPortable`).
 */
let _collecte: ((cle: string, valeur: unknown) => void) | null = null

/**
 * **La valeur d'un marqueur : aucune.**
 *
 * ⚠️ Un marqueur est un **aveu**, pas un réglage : il n'a pas de contenu à emporter, et
 * `construireChargePreview` ne regardera jamais sa valeur (il l'écarte sur sa CLÉ, avant tout
 * encodage). `null` est donc la seule valeur honnête — et elle traverse `structuredClone` sans
 * incident, là où un objet gelé ou une fonction obligerait le provider à son repli de `catch`.
 */
const VALEUR_MARQUEUR = null

/**
 * Publie le point de collecte. Appelé par `SandboxChargeProvider` **dans son corps de rendu**.
 *
 * ⛔ **Jamais depuis un `useEffect`, et c'est le piège d'ordonnancement du lot.** React exécute
 * les effets **des enfants avant ceux du parent**. Ce provider est monté dans le layout admin :
 * il est le parent des dix écrans. Une écriture déclenchée par le `useEffect` d'un écran (un
 * enregistrement au montage, un panneau qui se synchronise) partirait donc **avant** la
 * publication, son refus serait détecté avec `_collecte` encore à `null`, et le marqueur serait
 * perdu — sans un mot, puisque perdre un marqueur, c'est précisément **revenir au silence que
 * cette story répare**. Verrou : `SandboxChargeProvider.publication.bas11.test.tsx`.
 *
 * L'assignation est un effet de bord pendant le rendu, ce que React décourage en général ; elle
 * est ici **idempotente** — `enregistrer` est une référence stable (`useCallback` sans
 * dépendance), donc tous les rendus, double rendu de StrictMode compris, publient la MÊME
 * valeur. Même geste, même justification, même verrou que `publierPreviewCourant`
 * (`previewFetch.ts`, BAS-2/D3).
 *
 * ⛔ **INERTE CÔTÉ SERVEUR, et ce n'est pas une optimisation : c'est la seule chose qui empêche
 * ce module de devenir une fuite entre visiteurs.** `SandboxChargeProvider` est un Client
 * Component, mais son corps de rendu s'exécute **aussi au SSR** — et un `let` de portée module y
 * a la portée du **process Node**, partagé par toutes les requêtes concurrentes. Publier au SSR
 * ferait porter le point de collecte d'un visiteur aux écritures du visiteur suivant. Le coût de
 * cette inertie est nul : aucune écriture admin ne part du serveur (les trois fonctions de
 * mutation de `src/lib/data/admin.ts` sont appelées depuis des Client Components).
 *
 * ⚠️ **Aucune DÉPUBLICATION, et c'est délibéré.** Le geste réflexe serait de rendre le `let` à
 * `null` dans le nettoyage d'un `useEffect` du provider ; il **casserait la publication** sous
 * StrictMode, où React monte, démonte puis remonte : le nettoyage dépublierait, et le second
 * montage ne republierait pas, puisque c'est le RENDU qui publie et qu'il n'a pas lieu à
 * nouveau. Le coût de ne pas dépublier est nul : la référence pointe sur le `setEntrees` d'un
 * arbre démonté, qu'aucune écriture n'atteint (les seuls appelants sont les écrans admin, tous
 * enfants de ce provider) et dont l'appel serait de toute façon un no-op en React 18+.
 */
export function publierCollecteNonPortable(
  collecte: ((cle: string, valeur: unknown) => void) | null
): void {
  if (typeof window === 'undefined') return
  _collecte = collecte
}

/**
 * **Déclare qu'un réglage vient d'être écrit et ne peut pas voyager dans le lien.**
 *
 * Appelé au point où le refus du bac à sable est **détecté et typé** (l'unique helper d'échec de
 * `src/lib/data/admin.ts`), jamais depuis un écran : BAS-4 a établi que la source de la charge
 * est le point d'écriture, et que les écrans n'appellent jamais l'accumulateur directement
 * (rideau D de `previewChargeCablage.test.ts`). Deux déclarations recopiées dans deux écrans
 * divergeraient au troisième.
 *
 * ⚠️ **Le repli est le SILENCE, pas l'erreur** (AC7). Hors provider — treize écrans et plus
 * mockent `useAdminConfig`, et la couche de données est appelée depuis l'accueil **public** —
 * cette fonction est un no-op. Une exception ferait rougir des suites qui n'ont rien à voir avec
 * le bac à sable, et sur une instance normale le refus n'a de toute façon jamais lieu.
 *
 * ⚠️ **`null` est accepté et ne fait rien**, pour que l'appelant n'ait pas à se brancher : une
 * route sans marqueur (`/api/admin/reset/`) traverse le même chemin que les autres.
 */
export function declarerNonPortable(marqueur: MarqueurNonPortable | null): void {
  if (!marqueur) return
  _collecte?.(marqueur, VALEUR_MARQUEUR)
}
