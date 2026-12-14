// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **La configuration qui ne produisait AUCUN lien** — fixture de non-régression de BAS-9 (T7).
 *
 * ## Origine, et pourquoi elle est datée
 *
 * Relevée le **2026-09-12** sur l'instance de démonstration `bas-biodivhdf.memoireduvivant.com`,
 * par `GET /api/admin/config/` (route ouverte sans authentification en bac à sable, BAS-3).
 * **Réponse : 934 464 octets.** C'est la configuration réelle qui a produit le retour terrain
 * « j'ai l'impression que parfois certaines options fonctionnent, à d'autres moments non ».
 *
 * ⛔ **RECONSTRUITE, jamais recopiée**, et les deux raisons comptent : (1) recopier 934 Ko de
 * base64 dans le dépôt pour tester une longueur serait absurde, et chaque `git clone` le
 * paierait ; (2) les deux images sont **le logo et la photo d'un client** — un fixture n'est pas
 * un lieu de stockage pour le contenu d'un tenant.
 *
 * Ce qui est donc reproduit **fidèlement** : la STRUCTURE (quelles clés, quels champs), le POIDS
 * de chaque image, et le fait que les images soient **incompressibles** (un JPEG est déjà
 * compressé — c'est toute la raison d'être de `imageEnLigneIncompressible`). Ce qui est
 * **approché** : le contenu des 20 clés non-image, pris aux défauts d'`AdminConfig`, dont le
 * poids diffère de quelques centaines de caractères de celui du tenant.
 *
 * ## Les mesures, telles qu'elles ont été prises (longueur percent-encodée du paramètre)
 *
 * ```
 *  978032  editorial      <-- 163x le budget a elle seule
 *    2138  logo           (un SVG de 2,8 Ko en data-URL)
 *    1336  stats_config
 *     724  visu_config
 *     502  filters_config
 *      38  favicon · 38 og_image   <-- {"data":""} : VIDES sur cette instance
 *     ... 19 autres clés, de 332 (seo) a 46 (territories_config)
 * ```
 *
 * | Charge | Longueur | Verdict |
 * |---|---|---|
 * | Les 25 clés prévisualisables, telles quelles | **984 910** | ❌ 164× le budget |
 * | `editorial` amputé de `welcome_image` et `popups` | 6 522 | ❌ 109 % |
 * | **…et sans `logo`** | **4 212** | ✅ 70 % du budget |
 * | …et sans `favicon`/`og_image` (les deux vides) | 4 110 | ✅ (mais on ne les retire pas, cf. ci-dessous) |
 *
 * ⛔ **CE TABLEAU EST L'ÉTAT DU 2026-09-12, ET LA CONCLUSION QU'IL PORTAIT EST CADUQUE.** Elle
 * disait : « le lien final fait 4 212 caractères et porte 24 clés sur 25 », c'est-à-dire *sans*
 * `logo`. Mesuré aujourd'hui sur ce même fixture, par la chaîne de production :
 *
 * | | valeur |
 * |---|---|
 * | longueur du lien | **4 230** |
 * | clés portées | **25 sur 25** |
 * | `logo` | **RETENU, il voyage** |
 *
 * ⚠️ **L'écart n'est PAS de 18 caractères, il est STRUCTUREL** (relevé en revue adverse le
 * 2026-09-13 ; la note de BAS-12 l'imputait à tort à la seule dérive BAS-10/11). Le logo ne sort
 * plus du lien : la ligne « et sans `logo` » décrit un état que la cascade n'atteint plus, et
 * « sans `logo` » vaut en réalité **1 590**, pas 4 212. ⛔ Le tableau est **conservé tel quel**
 * parce qu'il date sa propre mesure et documente le raisonnement de BAS-9 ; il ne doit plus être
 * lu comme l'état courant.
 *
 * ⇒ **La valeur vivante est portée par un test, pas par ce commentaire** :
 * `src/lib/__tests__/previewChargeBudget.bas12.test.ts` l'épingle au caractère près
 * (`MESURE_REELLE_2026_09_13`) et assert nommément que `logo` est retenu. Un chiffre vérifié à
 * chaque exécution vaut mieux qu'un chiffre écrit une fois — c'est précisément ce que la
 * contradiction ci-dessus démontre.
 *
 * ⚠️ **`editorial` compressé pèse PLUS que son JSON brut** (978 032 contre 920 382) : du base64
 * d'image est incompressible, et le ré-encodage base64 le gonfle encore de ×1,33. **Aucune
 * ingénierie de format ne fera passer une image en ligne** — c'est ce qui a démoli le diagnostic
 * de départ (« il faut changer de transport ») et réduit un chantier d'architecture à un
 * filtrage à l'encodage.
 *
 * ⛔ **Les deux champs image d'`editorial` portent le MÊME fichier** (sha256 identique) :
 * `welcome_image` est l'héritage, `popups[].image` la forme actuelle, et l'écran éditorial poste
 * les deux. C'est pourquoi amputer une seule des deux ne fait **rien** gagner.
 *
 * ## ⚠️ Écart ASSUMÉ avec la lettre de l'AC14 : `favicon` et `og_image` restent dans le lien
 *
 * L'AC14 attendait « sans `logo`/`favicon`/`og_image` », chiffre repris de la ligne « editorial
 * amputé ET les 3 clés image retirées » du tableau de mesures. Or sur cette instance **les deux
 * dernières valent `{"data":""}`** : elles ne portent aucune image, elles pèsent 38 caractères,
 * et l'admin a peut-être justement voulu *effacer* son icône d'onglet. Les retirer coûterait donc
 * un aveu **faux sur la cause** — « l'icône d'onglet : trop lourd pour le lien » — c'est-à-dire
 * exactement la classe de mensonge que tout le lot existe pour tuer. La dérivation porte sur la
 * VALEUR : est-ce que ce champ porte une image en ligne ? Ici, non.
 *
 * ⚠️ La phrase qui concluait ici — « le lien final fait donc **4 212** caractères et porte **24
 * clés sur 25** » — est **fausse depuis BAS-9/10/11** : 4 230 caractères, **25 clés sur 25**,
 * `logo` compris. Voir l'encadré « CE TABLEAU EST L'ÉTAT DU 2026-09-12 » ci-dessus.
 */
import { entreesAuxDefauts } from '@/test/entreesPrevisualisables'
import { imageEnLigneIncompressible } from '@/test/donneesIncompressibles'

/** 336,6 Ko de JPEG en data-URL — les deux champs d'`editorial` portent le même fichier. */
const IMAGE_336_KO = imageEnLigneIncompressible(344_000)

/**
 * Le SVG du tenant : 2,8 Ko en data-URL, soit **2 420 caractères** une fois encodé seul.
 *
 * ⛔ **GRAINE DISTINCTE, et c'est la condition de validité du fixture** (revue adverse du
 * 2026-09-12). À graine égale, ce logo est le **préfixe** exact d'`IMAGE_336_KO` : `deflate` le
 * déduplique intégralement, et le fixture prétendait alors reproduire « le POIDS de chaque
 * image » en portant un logo qui ne pesait rien. C'est le piège que `texteIncompressible`
 * documente, appliqué à la moitié « image » du helper, qui n'exposait pas encore de graine.
 */
const LOGO_SVG_2_8_KO = imageEnLigneIncompressible(2_100, 0x5a1d0b7)

/** Le titre réellement réglé sur l'instance — 37 caractères, et il suffisait à tuer le lien. */
export const TITRE_ACCUEIL_MESURE = 'Bienvenue sur l’Observatoire v0.0.9'

/**
 * Le texte d'accueil, ~450 caractères comme celui de l'instance. ⚠️ **Reconnaissable exprès** :
 * c'est ce que le visiteur a RÉDIGÉ, et la promesse de l'amputation est qu'il survit à la perte
 * de l'image. Un test qui ne vérifierait que « `editorial` est présent » serait vert sur un
 * `editorial` vidé de ses textes.
 */
export const TEXTE_ACCUEIL_MESURE = `Bienvenue dans l’observatoire. ${'Le texte que le visiteur a rédigé, et qu’il doit retrouver. '.repeat(7)}`

/**
 * Les clés prévisualisables telles que l'instance les portait, dans l'ordre où
 * `GET /api/admin/config/` les a rendues.
 *
 * ⚠️ **Le compte n'est pas écrit ici, et c'est délibéré** : il était de **25** le 2026-09-12,
 * de **26** avec `sections_config` (2026-09-14, retirée par `backlog-sommaire-11a`), et il suivra
 * le schéma sans que ce fichier
 * ait à être repris. Le périmètre vient de `entreesAuxDefauts()` ci-dessous ; un chiffre gravé
 * dans cette phrase deviendrait faux à la première clé, comme il l'est devenu ici. Le compte
 * qui fait foi, daté et vérifié, vit dans `previewChargeBudget.bas12.test.ts`.
 *
 * ⚠️ **Une `Map`, comme l'accumulateur du bac à sable** : le producteur consomme l'ordre
 * d'écriture du visiteur, pas un objet trié.
 */
export function entreesMesureesBas9(): Map<string, unknown> {
  // ⛔ **Le périmètre vient de `entreesAuxDefauts()`, jamais d'une seconde boucle** (BAS-12,
  // T1). Les deux fixtures de budget doivent porter le MÊME ensemble de clés : une 26ᵉ clé
  // prévisualisable qui n'entrerait que dans l'un des deux laisserait l'autre vert, et la garde
  // de budget ne mordrait qu'à moitié — sans rien dire.
  const entrees = entreesAuxDefauts()
  const defauts = Object.fromEntries(entrees) as Record<string, unknown>

  // Les trois clés dont la valeur MESURÉE diffère du défaut, et ce sont les trois qui décident.
  entrees.set('editorial', {
    legal: '',
    footer: '',
    welcome: TEXTE_ACCUEIL_MESURE,
    welcome_title: TITRE_ACCUEIL_MESURE,
    welcome_image: IMAGE_336_KO,
    popups: [
      {
        content: TEXTE_ACCUEIL_MESURE,
        surfaces: ['territoire'],
        enabled: true,
        image: IMAGE_336_KO,
      },
    ],
  })
  entrees.set('logo', {
    ...(defauts.logo as Record<string, unknown>),
    data: LOGO_SVG_2_8_KO,
    alt: 'Démo Bio',
    href: '/',
  })
  // ⛔ VIDES sur l'instance, et c'est ce qui les fait rester dans le lien (cf. l'écart d'AC14).
  entrees.set('favicon', { data: '' })
  entrees.set('og_image', { data: '' })

  return entrees
}
