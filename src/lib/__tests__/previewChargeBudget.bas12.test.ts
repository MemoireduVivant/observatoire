// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-12-garde-de-budget` (BAS-12) — **le cliquet de budget du lien
 * de démonstration.**
 *
 * ## Ce que cette garde répare, en un chiffre
 *
 * Le 2026-09-12, la charge complète de l'instance réelle moins `editorial` mesurait **5 984
 * caractères sur 6 000**. Personne ne l'avait mesurée avant, **aucun test ne la mesurait**, et la
 * suite était verte. Seize caractères de marge ne disent pas « ça passe » : ils disent **« on ne
 * sait pas si ça passe »**, et ils ne le disent à personne.
 *
 * Trois raisons rendent cette marge non fiable, et BAS-9 n'en corrige aucune :
 *
 * 1. **Elle est la propriété d'une configuration, pas du dispositif.** Le rendement de
 *    `deflate-raw` dépend du CONTENU : `stats_config` pèse 9 432 caractères sur une instance et
 *    12 756 sur une autre. La variance inter-tenants domine tout.
 * 2. **Le coût d'une clé de plus n'est pas borné** : de **+2** caractères (défaut `[]`) à **+244**
 *    (200 caractères incompressibles), mesurés ici même. ⚠️ La story annonçait « ~240 » en
 *    général : c'est le coût de la SONDE, pas d'une clé (corrigé en revue adverse, cf.
 *    `MARGE_DU_CLIQUET`). Quelques clés ajoutées sans mesure, et l'on est revenu au point de
 *    départ sans qu'aucun plafond n'ait bougé.
 * 3. **L'échec serait muet ET différé.** Le lien ne se produit pas, le bandeau le dit, mais
 *    personne ne relie l'absence de lien à la clé ajoutée trois mois plus tôt. C'est le mécanisme
 *    exact qui a produit le retour terrain « parfois ça marche, parfois non ».
 *
 * ## ⚠️ La leçon de méthode, et c'est elle qu'il faut garder
 *
 * Le diagnostic de départ de tout ce lot reposait sur un chiffre de `docs/admin-config/bac-a-sable-et-preview.md`, « les 26 clés au
 * défaut = 5 264 caractères » — qui décrivait un **cas synthétique**. La mesure sur un tenant
 * réel a donné 3 724 hors images (62 %), et a démoli une recommandation d'architecture entière.
 * ⇒ **Sur ce produit, tout budget exprimé en octets se mesure sur un tenant réel avant qu'on en
 * déduise quoi que ce soit.**
 *
 * ## Les deux fixtures, et pourquoi le second est celui qui compte (D1)
 *
 * | Fixture | Ce qu'il attrape | Mesure du 2026-10-02 |
 * |---|---|---|
 * | `entreesAuxDefauts()` | une clé nouvelle dont le **défaut** est gros | 1 572 · 26,2 % |
 * | `entreesMesureesBas9()` | une clé nouvelle dont la **valeur peuplée** est grosse | 4 274 · 71,2 % |
 *
 * ⛔ **Le fixture de défauts seul ne prouve rien** : à 25 % d'occupation, il resterait vert très
 * longtemps, y compris le jour où une clé peuplée fait exploser une instance réelle. C'est
 * précisément l'écart qui a fait passer `editorial` inaperçue. Les deux, ou rien.
 *
 * ⚠️ **LIMITE DE LA COLONNE DE DROITE, à ne pas lire plus largement qu'elle ne vaut** (relevée en
 * revue adverse le 2026-09-13). `entreesMesureesBas9()` dérive du même périmètre et ne surcharge
 * que **4 clés figées au 2026-09-12** (`editorial`, `logo`, `favicon`, `og_image`). Pour les 21
 * autres — et pour **toute clé ajoutée au schéma après cette date** — les deux fixtures portent
 * la même valeur, le défaut. La ligne « valeur peuplée grosse » ne vaut donc **que pour les
 * quatre clés instantanées** : une `bandeau_config` ajoutée demain, défaut `{}` et 8 000
 * caractères chez un tenant, pèse `{}` dans les deux. C'est exactement la forme qu'avait
 * `editorial` (défaut `{legal:'',footer:'',…}`, valeur réelle 978 032). Fermer ce trou demande un
 * instantané rafraîchi, pas une ligne de code : consigné au travail différé.
 *
 * ⚠️ Le fixture réel est un **instantané daté**, versionné avec sa date, son origine et la taille
 * de la réponse (`src/test/configMesureeBas9.ts`, AC8). Il ne suit pas l'instance, et c'est
 * voulu : un test qui interroge le réseau n'est pas un test.
 *
 * ## Ce que ce fichier est AUSSI, sans l'avoir cherché
 *
 * Le **verrou de non-régression de BAS-9** : si la cascade de retrait cesse d'amputer les images
 * d'`editorial`, le fixture réel repasse de 4 230 à 984 910 caractères et la branche « aucun lien
 * possible » rougit ici.
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  construireChargePreview,
  BUDGET_PARAM_URL,
  LIBELLE_SECTION,
  MARQUEUR_CHARGE_COMPRESSEE,
  type ChargePreview,
} from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { entreesAuxDefauts } from '@/test/entreesPrevisualisables'
import { entreesMesureesBas9 } from '@/test/configMesureeBas9'
import { texteIncompressible } from '@/test/donneesIncompressibles'
import { stripComments } from '@/test/stripComments'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

/**
 * ⛔ **Le premier octet du format compressé, ÉCRIT EN CLAIR ICI — jamais lu depuis le produit.**
 *
 * La première version de ce verrou assertait contre `MARQUEUR_CHARGE_COMPRESSEE` importé de
 * `previewCharge.ts`. Sonde de mutation exécutée le 2026-09-13 : porter la constante du produit de
 * `0x01` à `0x04` laissait **les 24 tests verts**. C'est la tautologie que le commentaire des
 * plafonds dénonce dix lignes plus bas — *« un test qui lit le symbole qu'il surveille ne
 * surveille rien »* — commise dans le test censé la fermer.
 *
 * ⚠️ Conséquence assumée : un changement délibéré de format fait rougir ce fichier. **C'est la
 * demande verbatim d'AC5** (« changer le format d'encodage doit faire bouger le chiffre du
 * test ») : les trois mesures datées sont des propriétés de ce format, elles doivent être reprises
 * avec lui.
 */
const OCTET_FORMAT_COMPRESSE = 0x01

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Les seuils — ARRÊTÉS APRÈS MESURE, jamais posés à l'aveugle (D2, T3)
// ══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * ⛔ **Le seuil d'alerte à 60 % du budget que la story proposait (3 600) est IMPOSSIBLE**, et
 * c'est la mesure qui l'a dit : le fixture réel occupe **70,5 %** après BAS-9. Un seuil posé là
 * rendrait la suite rouge au premier `npm run test`, et serait relevé sans réflexion dans
 * l'heure — c'est le geste exact que D2 interdit. La story avait anticipé le risque et exigeait
 * d'arrêter le chiffre *après* la livraison de BAS-9 : le voici.
 */
/**
 * ⚠️ **REPRISE LE 2026-09-14 : 1 510 → 1 522 (+12), et la CAUSE est nommée.** La story
 * `backlog-groupement-sections-par-gabarit` a ouvert une **26ᵉ** clé prévisualisable,
 * `sections_config`, dont le défaut stocké est `{}`. Le coût tombe **exactement dans la bande que
 * ce fichier avait mesurée d'avance** pour une clé réelle (« +2 à +22 », voir
 * `COUT_UNE_CLE_SUPPLEMENTAIRE`), et la ligne `{}` de sa table donnait **+16** : le +12 constaté
 * est cohérent, il n'y a pas de surprise à expliquer.
 *
 * ⛔ **Ce n'est PAS un desserrage du cliquet, et le fait qui le prouve est celui-ci : la nouvelle
 * charge (1 522) passe SOUS L'ANCIEN plafond (1 680), qui n'a donc jamais eu à être relevé pour
 * l'accueillir.** Les deux tests de plafond (AC1, AC2) étaient verts avant cette reprise et le
 * sont restés ; seul le test d'ÉGALITÉ STRICTE a rougi, ce qui est très exactement sa fonction —
 * faire regarder quelqu'un, à un caractère près. Le plafond dérivé suit mécaniquement
 * (1 680 → 1 692), mais il n'a été relevé PAR AUCUN geste discrétionnaire.
 *
 * ⛔ Le diagnostic de repli silencieux vers le format historique a été écarté AVANT de toucher au
 * chiffre, comme ce fichier le prescrit : le test « le lien mesuré est bien au FORMAT COMPRESSÉ »
 * était vert (1 522, et non ~5 148).
 *
 * ⚠️ **ET `MESURE_REELLE` a bougé DANS L'AUTRE SENS : 4 230 → 4 194 (−36).** La charge a
 * **MAIGRI** en gagnant une clé, ce qui n'a rien d'intuitif et a donc été ISOLÉ par sonde avant
 * d'être gravé, exactement comme le message d'échec l'exige. Les deux mesures, même code, même
 * `Map`, à la seule clé près :
 *
 * | fixture | sans `sections_config` | avec | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 510 | **1 522** (+12) | 25 → **26** |
 * | réelle  | 4 230 | **4 194** (−36) | 25 → **26** |
 *
 * ⛔ **Le piège que le message d'échec nomme est ÉCARTÉ, et par la mesure** : « une clé portable
 * a cessé d'entrer dans la charge » donnerait `retenues` **stable ou en baisse**. Il monte de 25
 * à 26 sur les deux fixtures, et l'inventaire des `retirees` est **identique au caractère près**
 * (les deux champs image d'`editorial`, amputés pour cause de poids). Rien n'est sorti.
 *
 * ⇒ Cause réelle : le **compresseur**. Le fixture réel est dominé par un logo de 2,8 Ko
 * *incompressible* (`imageEnLigneIncompressible`) ; ajouter 22 caractères de JSON très
 * répétitif (`"sections_config":{}`) fait basculer le choix de blocs / la table de Huffman de
 * `deflateRaw`, et la sortie raccourcit de 0,9 %. La longueur d'un `deflate` n'est pas monotone
 * dans la taille de son entrée — ce fichier en a désormais la preuve chiffrée, et c'est le genre
 * d'écart qu'il ne faut PAS attribuer au produit par défaut.
 *
 * ⚠️ Le cliquet se RESSERRE de ce côté-là (`PLAFOND_REEL` 4 400 → 4 364), ce que le message
 * d'échec prescrit explicitement quand la charge maigrit.
 *
 * ⚠️ **REPRISE LE 2026-10-02 : 1 522 → 1 564 (+42) et 4 194 → 4 266 (+72), cause nommée.** La
 * story `backlog-admin-04a` a ouvert **deux** clés au schéma preview, `app_mode` et
 * `default_world` (décision du 2026-10-02 : les réglages de l'Accueil doivent agir
 * dans le bac à sable). Elles n'ont pas de défaut dans `DEFAULT_ADMIN_CONFIG` et ne doivent pas
 * en avoir (server-only, D7) : le fixture leur donne celui de leur résolveur
 * (`DEFAUTS_HORS_ADMIN_CONFIG`, `src/test/entreesPrevisualisables.ts`), sans quoi elles
 * entreraient à `undefined` et pèseraient 0 pour toujours.
 *
 * | fixture | sans les deux clés | avec | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 522 | **1 564** (+42) | 26 → **28** |
 * | réelle  | 4 194 | **4 266** (+72) | 26 → **28** |
 *
 * ⛔ **Ce n'est pas un desserrage du cliquet : les deux nouvelles charges passent SOUS LES ANCIENS
 * plafonds** (1 564 < 1 692, 4 266 < 4 364). Seul le test d'égalité stricte a rougi, ce qui est
 * sa fonction. Format compressé vérifié vert avant la reprise. Le +72 du fixture réel (contre +42)
 * est le compresseur, déjà documenté ci-dessus : sa longueur n'est pas monotone.
 *
 * ⚠️ **REPRISE LE 2026-10-02 (bis) : 1 564 → 1 572 (+8) et 4 266 → 4 274 (+8), cause nommée.** La
 * story `backlog-admin-05` a créé la clé `choropleth_style` (le style de la carte, ex-table
 * `choropleth_config`), prévisualisable dès sa création (AC-BAS-6). Son défaut dans
 * `DEFAULT_ADMIN_CONFIG` est `{}` (chaque analyse garde son style par défaut) : `"choropleth_style":{}`,
 * très répétitif, coûte 8 caractères compressés dans les deux fixtures.
 *
 * | fixture | sans la clé | avec | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 564 | **1 572** (+8) | 28 → **29** |
 * | réelle  | 4 266 | **4 274** (+8) | 28 → **29** |
 *
 * ⛔ **Pas un desserrage du cliquet** : les deux charges passent SOUS LES ANCIENS plafonds
 * (1 572 < 1 734, 4 274 < 4 436). Inventaire des `retirees` du fixture réel identique au
 * caractère près (les deux champs image d'`editorial`) : rien n'est sorti. La charge MAXIMALE de
 * la clé (deux rampes personnalisées de 9 couleurs) est mesurée à part, contre le budget
 * lui-même : `previewChargeChoroplethStyle.bas05.test.ts`.
 *
 * ⚠️ **REPRISE LE 2026-10-04 : 1 572 → 1 618 (+46) et 4 274 → 4 256 (−18), cause nommée.** La
 * story `backlog-admin-04b` a ouvert `perimetre_regnes` au schéma preview (même décision
 * du 2026-10-02). La clé n'a pas de défaut dans `DEFAULT_ADMIN_CONFIG` et ne doit pas en avoir
 * (absente de `PUBLIC_CONFIG_KEYS`) : le fixture lui donne celui de son résolveur,
 * `{ regnes: [] }` (`DEFAUTS_HORS_ADMIN_CONFIG`).
 *
 * | fixture | sans la clé | avec | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 572 | **1 618** (+46) | 29 → **30** |
 * | réelle  | 4 274 | **4 256** (−18) | 29 → **30** |
 *
 * ⛔ **Pas un desserrage du cliquet** : les deux charges passent SOUS LES ANCIENS plafonds
 * (1 618 < 1 742, 4 256 < 4 444). Le −18 du fixture réel est le compresseur, déjà documenté plus
 * haut : sa longueur n'est pas monotone. La charge MAXIMALE réaliste (AC13 de la story, sept clés
 * peuplées dont un périmètre de règnes) est mesurée contre le budget lui-même :
 * `previewChargeChoroplethStyle.bas05.test.ts`, étendu.
 *
 * ⚠️ **REPRISE LE 2026-10-05 : 1 618 → 1 586 (−32) et 4 256 → 4 252 (−4), cause nommée.** La
 * story `backlog-carte-credits-1` retire `carto-dark` (fond retiré du catalogue) de
 * `DEFAULT_ADMIN_CONFIG.basemaps.dark_basemaps`. Les deux charges baissent : le cliquet se
 * RESSERRE, la mesure baisse et le plafond avec elle.
 *
 * ⚠️ **REPRISE LE 2026-10-11 : 1 586 → 1 604 (+18) et 4 252 → 4 274 (+22), cause nommée.** La
 * story `backlog-sensibilite-7` crée la clé `diffusion_affichage` (comment la page territoire
 * signale les observations diffusées à une échelle plus large), prévisualisable dès sa création.
 * Son défaut dans `DEFAULT_ADMIN_CONFIG` est `{}` : `"diffusion_affichage":{}` coûte ce que la
 * table de `COUT_UNE_CLE_SUPPLEMENTAIRE` annonce pour un `{}` (+16 à +22).
 *
 * ⛔ **Pas un desserrage du cliquet** : les deux charges passent SOUS LES ANCIENS plafonds
 * (1 604 < 1 756, 4 274 < 4 422). Seul le test d'égalité stricte a rougi, ce qui est sa fonction.
 * La charge maximale de la clé est `{"mode":"etiquette"}` (une valeur d'une liste fermée, 19
 * caractères) : rien à mesurer contre le budget lui-même.
 *
 * ⚠️ **REPRISE LE 2026-10-12 : 1 604 → 1 612 (+8), fixture réel inchangé (4 274), cause nommée.**
 * La story `backlog-admin-32` (D7) passe le défaut de `logo.href` de `'/'` à `''` : le logo des
 * accueils devient cliquable quand l'admin pose un lien, et l'ancien défaut `/` n'a jamais été
 * choisi par personne. Le JSON RACCOURCIT d'un caractère, la sortie compressée grossit de 8 : le
 * compresseur, déjà documenté plus haut, sa longueur n'est pas monotone. Mesure croisée : remettre
 * `href: '/'` rend 1 604 au caractère près.
 *
 * ⛔ **Pas un desserrage du cliquet** : la charge passe SOUS L'ANCIEN plafond (1 612 < 1 774).
 * Aucune clé n'entre ni ne sort ; les deux champs de marge minimale ajoutés à `logoSchema` par la
 * même story n'ont pas de défaut dans `DEFAULT_ADMIN_CONFIG` (absents = défaut au rendu), ils ne
 * pèsent rien ici.
 *
 * ⚠️ **REPRISE LE 2026-10-12 (bis) : 1 612 → 1 542 (−70), réel 4 274 → 4 240 (−34), cliquet
 * RESSERRÉ.** La story `backlog-admin-33` (D6) retire de `DEFAULT_ADMIN_CONFIG.seo` les quatre
 * champs qui ne sont plus lus (`og_title`, `og_description`, `og_url`, `lang`) et raccourcit la
 * description par défaut. Le fixture réel maigrit aussi : le défaut complète sa ligne `seo` à la
 * fusion. Mesure croisée : remettre l'ancien `adminConfig.ts` rend 1 612 et 4 274 au caractère
 * près. Aucune clé n'entre ni ne sort.
 *
 * ⚠️ **REPRISE LE 2026-10-13 : 1 542 → 1 530 (−12), réel 4 240 → 4 218 (−22), cliquet
 * RESSERRÉ.** La story `backlog-fonds-libres-4` (D-F2) passe `DEFAULT_ADMIN_CONFIG.basemaps` de
 * `predefined: ['basic-v2', 'satellite'], default: 'basic-v2'` à `predefined: ['positron'],
 * default: 'positron'` : le JSON raccourcit, et le fixture réel, qui prend ce défaut à la fusion,
 * avec lui. Aucune clé n'entre ni ne sort (le test « toute clé portable a un défaut » reste vert).
 *
 * ⚠️ **REPRISE LE 2026-10-15 : 1 530 → 1 546 (+16) et 4 218 → 4 288 (+70), cause nommée.** La
 * story `backlog-territoires-6` crée la clé `seuil_emprise` (les zones que l'accueil montre autour
 * du territoire), server-only et prévisualisable dès sa création, comme `perimetre_regnes` : pas de
 * défaut dans `DEFAULT_ADMIN_CONFIG`, le fixture lui donne celui de son résolveur,
 * `{ seuil_pct: 0, toujours: [], jamais: [] }` (`DEFAUTS_HORS_ADMIN_CONFIG`).
 *
 * ⛔ **Pas un desserrage du cliquet** : les deux charges passent SOUS LES ANCIENS plafonds
 * (1 546 < 1 700, 4 288 < 4 388). Seul le test d'égalité stricte a rougi, ce qui est sa fonction.
 * Charge maximale de la clé (deux listes de 500 zones, bornées par le schéma) : non mesurée contre
 * le budget, à mesurer le jour où un lien de démonstration doit porter des exceptions.
 *
 * ⚠️ **REPRISE LE 2026-10-18 : 1 546 → 1 556 (+10) et 4 288 → 4 290 (+2), cause nommée.** La
 * story `backlog-sommaire-5-ecriture-layout-par-monde` ouvre `layout_config` au preview (l'ordre et
 * les sections des graphiques), défaut `{}` dans `DEFAULT_ADMIN_CONFIG` : `"layout_config":{}`
 * coûte ce que la table de `COUT_UNE_CLE_SUPPLEMENTAIRE` annonce pour un `{}`, moins sur le fixture
 * réel (le compresseur, déjà documenté plus haut).
 *
 * | fixture | sans la clé | avec | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 546 | **1 556** (+10) | 32 → **33** |
 * | réelle  | 4 288 | **4 290** (+2) | 32 → **33** |
 *
 * ⛔ **Pas un desserrage du cliquet** : les deux charges passent SOUS LES ANCIENS plafonds
 * (1 556 < 1 716, 4 290 < 4 458). Seul le test d'égalité stricte a rougi, ce qui est sa fonction ;
 * le test du format compressé était vert avant la reprise. La charge typique et la charge maximale
 * de la clé sont mesurées à part, contre le budget lui-même : `previewChargeLayoutConfig.sommaire5.test.ts`
 * (typique sur le fixture réel : 5 764, sans autre retrait ; maximale : retirée `trop-lourde`, nommée).
 *
 * ⚠️ **REPRISE LE 2026-10-19 : 1 556 → 1 566 (+10) et 4 290 → 4 250 (−40), cause nommée.** La
 * story `backlog-sommaire-11a` (D-S8) SUPPRIME la clé `sections_config` : elle sort de
 * `DEFAULT_ADMIN_CONFIG` et du schéma preview. Le fixture réel maigrit, comme attendu ; le fixture
 * aux défauts GROSSIT de 10 en perdant `"sections_config":{}`, le compresseur, déjà documenté
 * plus haut (sa longueur n'est pas monotone dans la taille de son entrée, précédent du 2026-10-12).
 * Mesure croisée : le même code sur le HEAD d'avant la story rend 1 556 et 4 290 au caractère près
 * (copie propre, sans le travail en cours d'une autre story).
 *
 * | fixture | avec la clé | sans | `retenues` |
 * |---|---|---|---|
 * | défauts | 1 556 | **1 566** (+10) | 33 → **32** |
 * | réelle  | 4 290 | **4 250** (−40) | 33 → **32** |
 *
 * ⛔ **Pas un desserrage du cliquet** : la charge aux défauts passe SOUS L'ANCIEN plafond
 * (1 566 < 1 716) ; le plafond réel se RESSERRE (4 458 → 4 418). Seul le test d'égalité stricte a
 * rougi, ce qui est sa fonction. Aucune clé portable n'est sortie d'autre que celle que la story
 * retire.
 */
const MESURE_DEFAUTS_2026_09_13 = 1_566
const MESURE_REELLE_2026_09_13 = 4_250

/**
 * **Ce que coûte la 26ᵉ clé DE LA SONDE** — mesuré le 2026-09-13 sur la chaîne de production,
 * avec 200 caractères **incompressibles** de valeur : **+244**.
 *
 * ⛔ **Ce n'est PAS « ce que coûte une clé », et le confondre était la principale contre-vérité de
 * ce fichier** (relevée par les trois couches de la revue adverse, 2026-09-13). Une clé réelle
 * coûte un ordre de grandeur de moins, mesuré en rejouant le mock d'AC7 :
 *
 * | 26ᵉ clé, valeur par défaut | fixture réel (base 4 230) | fixture défauts (base 1 510) |  <!-- bases du 2026-09-13 -->
 * |---|---|---|
 * | `[]`        | 4 232 (**+2**)  | —               |
 * | `{}`        | —               | 1 526 (**+16**) |
 * | `{a:false}` | 4 248 (**+18**) | 1 532 (**+22**) |
 *
 * Et ce profil est **majoritaire** : 6 des 26 clés portables actuelles le portaient déjà
 * (`choropleth_ui`, `visu_config`, `stats_config`, `territories_config`, `filters_config`,
 * et `sections_config` du 2026-09-14 au 2026-10-19, retirée par `backlog-sommaire-11a`).
 *
 * ⇒ **Le nombre ne sert donc qu'à une chose : vérifier que la sonde d'AC7 coûte bien ce qu'elle
 * prétend.** Il ne démontre AUCUNE propriété de sensibilité du cliquet — voir `MARGE_DU_CLIQUET`.
 */
// ⚠️ **Recalée le 2026-10-15 : 240 → 220, cause nommée.** Avec `seuil_emprise` dans la charge
// (story `backlog-territoires-6`), la même sonde coûte **+228** sur le fixture réel (4 288 → 4 516) :
// le compresseur, dont la longueur n'est pas monotone, comprime mieux la sonde sur une base plus
// longue. La sonde fait toujours dépasser les deux plafonds (4 516 > 4 458) et reste plus chère que
// la marge (228 > 170) : c'est sa fonction, et aucun plafond ne bouge.
const COUT_UNE_CLE_SUPPLEMENTAIRE = 220

/**
 * **La marge du cliquet — et ⛔ ce n'est PAS elle qui rend la garde sensible.**
 *
 * ⛔ **La phrase qui vivait ici était FAUSSE, et les trois couches de la revue adverse l'ont
 * mesurée le 2026-09-13.** Elle affirmait : « la marge (170) est délibérément plus petite que le
 * coût d'une clé (240), pour qu'aucune clé n'entre en silence ». L'inégalité est vraie ; la
 * conclusion ne l'est pas. Elle ne vaut que pour une clé coûtant ≥ 240, or ce chiffre vient d'un
 * fixture bâti pour être cher (200 caractères incompressibles). Une 26ᵉ clé **réelle** coûte
 * **+2 à +22** caractères : elle passe sous les deux plafonds avec 150 de marge restante, et
 * AC1, AC2 et les deux moitiés d'AC7 restent **toutes vertes**. Écrire l'inverse dans un message
 * d'échec, c'est la classe de mensonge exacte que cette story existe pour tuer.
 *
 * ✅ **Ce qui rend réellement la garde sensible est le test d'ÉGALITÉ STRICTE** (« les mesures de
 * référence sont bien celles que le produit rend AUJOURD'HUI », plus bas) : il rougit à **un
 * caractère** près, donc sur n'importe quelle clé, si petite soit-elle. Mesuré :
 * `entreesAuxDefauts()` + 60 caractères incompressibles = 1 586, sous `PLAFOND_DEFAUTS` (1 680
 * à la mesure de 2026-09-13, 1 692 depuis le 2026-09-14)
 * ⇒ seule l'égalité mord. **Ne jamais l'affaiblir en `toBeLessThanOrEqual` en croyant que les
 * plafonds prennent le relais : ils ne le prennent pas.**
 *
 * ⇒ Ce que la marge fait, et c'est tout : elle borne l'écart entre la mesure datée et le plafond,
 * pour que le palier 1 (le message qui NOMME la clé la plus lourde) reste atteignable. L'inégalité
 * `marge < coût de la sonde` reste vérifiée par un test — comme cliquet sur la marge elle-même,
 * plus comme preuve de sensibilité.
 */
const MARGE_DU_CLIQUET = 170

/**
 * ⛔ **Les plafonds sont DÉRIVÉS de la mesure + la marge, jamais écrits en clair.** Un plafond
 * littéral se relève en changeant un chiffre ; celui-ci ne se relève qu'en falsifiant une mesure
 * datée, ou en cassant la règle de sensibilité ci-dessus. Le geste devient visible.
 *
 * ⛔ **Et il n'est PAS lu depuis le produit** (`SEUIL_ALERTE_PARAM_URL`, `CIBLE_RETRAIT_PARAM_URL`).
 * La revue adverse de BAS-9 a mesuré la faute : asserter contre la constante qu'on surveille est
 * **tautologique**, puisque muter le produit déplace l'assertion avec lui. Un test qui lit le
 * symbole qu'il surveille ne surveille rien.
 */
const PLAFOND_DEFAUTS = MESURE_DEFAUTS_2026_09_13 + MARGE_DU_CLIQUET
const PLAFOND_REEL = MESURE_REELLE_2026_09_13 + MARGE_DU_CLIQUET

/**
 * **La phrase qui interdit de relever le plafond** (AC4).
 *
 * ⚠️ Elle vit **dans le message d'échec**, pas seulement dans la story : c'est là que le prochain
 * développeur la lira, au moment précis où il est tenté de faire le contraire.
 */
const PHRASE_CLIQUET =
  '⛔ NE PAS RELEVER LE PLAFOND. Le cliquet se resserre, il ne se desserre pas : relever le ' +
  'seuil parce que le test rougit vide la garde de son sens. Le seul geste légitime est de ' +
  'rendre la charge PLUS LÉGÈRE (amputer, retirer, ou renoncer à la clé).'

// ══════════════════════════════════════════════════════════════════════════════════════════════
// La mesure — elle passe par la CHAÎNE DE PRODUCTION, jamais par une approximation (D4, AC5)
// ══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * **Le jeton de valve**, nommé une fois. ⚠️ Sa propre ligne de déclaration le contient : c'est
 * sans effet, elle ne porte aucun motif.
 */
const JETON_VALVE = 'budget-mesure-exempt:'

/**
 * ⛔ **LE SCANNER DE LA GARDE AC5, extrait pour être EXÉCUTABLE par son propre contrôle
 * anti-tautologie.**
 *
 * Relevé en revue adverse le 2026-09-13 : le contrôle anti-tautologie **rejouait le motif à la
 * main** (`/JSON\.stringify\(/.test(...)`) au lieu d'appeler la garde. Il ne prouvait donc rien
 * de la garde : retirer l'entrée `JSON.stringify` de `MOTIFS`, casser la regex, inverser le test
 * de valve ou vider `fautes` — **le contrôle restait vert**. Il démontrait exactement une chose,
 * vraie par construction du langage : que `/JSON\.stringify\(/` reconnaît `"JSON.stringify("`.
 * Une seule fonction, donc, appelée par les deux.
 *
 * ⚠️ **La valve doit vivre dans un COMMENTAIRE** : présente sur la ligne brute, absente de la
 * ligne découpée. La version d'origine la cherchait dans la ligne brute seule — une occurrence
 * du jeton dans un littéral de chaîne (un message d'échec qui cite le nom de la valve) désarmait
 * alors **tous** les motifs de cette ligne, sans être un commentaire.
 */
function mesuresReimplementees(source: string): string[] {
  const lignesBrutes = source.split('\n')
  // ⚠️ `stripComments` **blanchit** les commentaires en préservant les sauts de ligne (contrat
  // explicite du module) : l'indexation commune des deux tableaux est donc sûre, et le `L${i+1}`
  // rapporté désigne la bonne ligne.
  const lignesDecoupees = stripComments(source).split('\n')

  const MOTIFS: Array<[RegExp, string]> = [
    [/JSON\.stringify\(/, 'JSON.stringify — mesure le JSON, pas le lien'],
    [/CompressionStream|deflate|pako|zlib/i, 'compression réimplémentée'], // budget-mesure-exempt: le MOTIF de la garde, pas une mesure
    [/\bbtoa\(|\batob\(|Buffer\.from\(|TextEncoder/, 'base64 / octets réimplémentés'], // budget-mesure-exempt: le MOTIF de la garde, pas une mesure
    [/encodeURIComponent\(/, 'percent-encodage réimplémenté'],
    // ⛔ **La réimplémentation la PLUS TENTANTE, et elle manquait** (revue adverse) :
    // `charge.longueur` vaut `encodeURIComponent(param).length`, et l'alphabet base64 porte `+`,
    // `/` et `=`, chacun devenant trois caractères. `param.length` sous-estime donc le poids
    // réel dans la ligne de requête — le seul chiffre qui décide si un lien existe. Vert, et faux.
    [/\bparam\b[^\n]*\.length/, 'param.length — ignore le percent-encodage'], // budget-mesure-exempt: le MOTIF de la garde, pas une mesure
    // ⛔ Et la tautologie que le commentaire des plafonds déclare fermée sans qu'aucun motif ne
    // la fermât : asserter contre le seuil qu'on surveille se déplace avec lui.
    [/SEUIL_ALERTE_PARAM_URL|CIBLE_RETRAIT_PARAM_URL/, 'seuil lu depuis le produit — tautologique'], // budget-mesure-exempt: le MOTIF de la garde
  ]

  const fautes: string[] = []
  lignesDecoupees.forEach((ligne, i) => {
    const brute = lignesBrutes[i] ?? ''
    // La valve n'est honorée que si elle est bien dans un COMMENTAIRE : présente avant
    // découpage, absente après.
    if (brute.includes(JETON_VALVE) && !ligne.includes(JETON_VALVE)) return
    for (const [motif, quoi] of MOTIFS) {
      if (motif.test(ligne)) fautes.push(`  L${i + 1} — ${quoi} : ${ligne.trim()}`)
    }
  })
  return fautes
}

const libelleDe = (cle: string): string =>
  Object.hasOwn(LIBELLE_SECTION, cle) ? (LIBELLE_SECTION as Record<string, string>)[cle] : cle

const pourcent = (n: number) =>
  `${((100 * n) / BUDGET_PARAM_URL).toFixed(1).replace('.', ',')} %`

/**
 * Pèse chaque section de la charge **ÉMISE**, et rend la plus lourde.
 *
 * ⛔ **Le repli seulement — la réponse vient d'abord du PRODUIT** (`tropLourde`, puis
 * `sectionLaPlusLourde`). Ce n'est utile que dans l'unique fenêtre où le produit ne calcule rien :
 * entre le plafond de ce fichier (4 400) et le `SEUIL_ALERTE_PARAM_URL` du produit (4 500), sous
 * lequel la jauge détaillée n'est délibérément pas pesée.
 *
 * ⛔ **Et elle pèse la charge ÉMISE, jamais les entrées BRUTES** — c'est la faute mesurée en revue
 * adverse le 2026-09-13, et elle vivait dans le fichier qui interdit les mesures réimplémentées.
 * La version d'origine rejouait `construireChargePreview` clé par clé sur les entrées d'ORIGINE :
 * ce n'est pas une pesée, c'est le **producteur entier**, cascade de retrait comprise. Une section
 * amputable pesée seule tient sous le budget, n'est donc PAS amputée, et rend un poids que le lien
 * ne porte nulle part. Cas mesuré : `editorial` pesé seul → 2 968, lien réellement émis → 1 444
 * (`editorial` amputé, `logo` et `filters_config` retirés) ⇒ le message annonçait
 * « `editorial`, 2 968 caractères, **206 %** de la charge », en désignant une section qui
 * contribue ~200 caractères, avec un pourcentage impossible, pendant que le vrai responsable avait
 * déjà été retiré. Un message de diagnostic qui affiche une part impossible détruit la confiance
 * dans le reste du message — qui est tout ce que cette story livre.
 *
 * ⚠️ **Une fois COMPRESSÉE**, comme `peserLaPlusLourde` côté produit : `stats_config` est gros
 * mais fond de 83 %, une image en ligne est plus petite en JSON et **incompressible**. Mesurer
 * avant compression accuserait `stats_config`, c'est-à-dire la section que le visiteur peut le
 * moins retirer — un mauvais conseil, pire qu'un silence.
 */
async function laPlusLourdeDeLEmise(
  charge: ChargePreview
): Promise<{ cle: string; longueur: number } | null> {
  if (charge.param === null) return null
  const emise = parsePreviewParam(charge.param) as Record<string, unknown> | null
  if (emise === null || typeof emise !== 'object') return null
  let plus: { cle: string; longueur: number } | null = null
  for (const cle of charge.retenues) {
    if (!Object.hasOwn(emise, cle)) continue
    const seule = await construireChargePreview(new Map([[cle, emise[cle]]]), ORIGINE)
    if (!plus || seule.longueur > plus.longueur) plus = { cle, longueur: seule.longueur }
  }
  return plus
}

type Verdict = { ok: true; charge: ChargePreview } | { ok: false; message: string; charge: ChargePreview }

/**
 * **Les DEUX paliers du cliquet** (D2), et ils ne disent pas la même chose :
 *
 * - **Palier 1 — l'alerte** : le lien existe encore, mais la charge a franchi le plafond. Le
 *   message **nomme la clé la plus lourde** (AC3) : « la charge pèse 4 512 / 6 000 » n'aide
 *   personne, « … dont `logo` pour 2 464 » se corrige.
 * - **Palier 2 — l'échec dur** : aucun lien n'est produit. Ce n'est plus une alerte, et le
 *   message doit le dire autrement — sinon on lit « attention, ça grossit » là où le bouton du
 *   bac à sable ne rend déjà plus rien.
 */
async function verdictBudget(
  nomFixture: string,
  entrees: ReadonlyMap<string, unknown>,
  plafond: number,
  mesureDeReference: number
): Promise<Verdict> {
  const charge = await construireChargePreview(entrees, ORIGINE)

  const nommerLaPlusLourde = async (): Promise<string> => {
    // ⛔ **Les deux réponses du PRODUIT d'abord, la nôtre en dernier** : `tropLourde` (le refus)
    // puis `sectionLaPlusLourde` (la jauge d'un lien qui existe). Les recalculer ici serait la
    // réimplémentation de mesure que ce fichier interdit à la section AC5.
    const plus =
      charge.tropLourde ?? charge.sectionLaPlusLourde ?? (await laPlusLourdeDeLEmise(charge))
    if (!plus) return '  Plus lourde : (aucune section retenue)'
    const part =
      charge.longueur > 0
        ? `, ${Math.round((100 * plus.longueur) / charge.longueur)} % de la charge`
        : ''
    return `  Plus lourde : \`${plus.cle}\` (${libelleDe(plus.cle)}), ${plus.longueur} caractères${part}`
  }

  // ── Palier 2 — l'échec dur : aucun lien ────────────────────────────────────────────────────
  if (charge.url === null) {
    return {
      ok: false,
      charge,
      message: [
        `BAS-12 — AUCUN LIEN N'EST PRODUIT sur « ${nomFixture} ». Ce n'est plus une alerte.`,
        '',
        `  Longueur : ${charge.longueur} / ${BUDGET_PARAM_URL} caractères (${pourcent(charge.longueur)})`,
        await nommerLaPlusLourde(),
        '',
        "  Côté produit : le bouton « Copier le lien » du bac à sable ne rend rien, et si un lien",
        '  tronqué était émis à la place, son symptôme serait une page qui se rend sans qu\'aucun',
        '  graphique ne charge (431 sur les appels de données) — rattachable à rien.',
        '',
        PHRASE_CLIQUET,
      ].join('\n'),
    }
  }

  // ── Palier 1 — l'alerte : le lien existe, le cliquet a bougé ───────────────────────────────
  if (charge.longueur > plafond) {
    return {
      ok: false,
      charge,
      message: [
        `BAS-12 — la charge du lien de démonstration a GROSSI sur « ${nomFixture} ».`,
        '',
        `  Longueur : ${charge.longueur} / ${BUDGET_PARAM_URL} caractères (${pourcent(charge.longueur)})`,
        `  Plafond  : ${plafond} (mesure de référence ${mesureDeReference} + ${MARGE_DU_CLIQUET} de marge)`,
        `  Dépasse de ${charge.longueur - plafond} caractères.`,
        await nommerLaPlusLourde(),
        '',
        `  Repère : la sonde d'AC7 (200 caractères incompressibles) coûte ~${COUT_UNE_CLE_SUPPLEMENTAIRE} caractères ;`,
        '  une clé réelle au défaut vide en coûte 2 à 22. Ce plafond n’est donc PAS ce qui détecte',
        '  une clé nouvelle — c’est le test d’égalité des mesures de référence, qui mord à 1 caractère.',
        '',
        PHRASE_CLIQUET,
      ].join('\n'),
    }
  }

  return { ok: true, charge }
}

/** Le point d'assertion unique — un seul endroit où le message d'échec sort. */
async function exigerSousPlafond(
  nomFixture: string,
  entrees: ReadonlyMap<string, unknown>,
  plafond: number,
  mesureDeReference: number
): Promise<ChargePreview> {
  const verdict = await verdictBudget(nomFixture, entrees, plafond, mesureDeReference)
  if (!verdict.ok) expect.fail(verdict.message)
  expect(verdict.charge.longueur).toBeLessThanOrEqual(plafond)
  return verdict.charge
}

// ══════════════════════════════════════════════════════════════════════════════════════════════

describe('BAS-12 / AC1 — les 30 clés AUX DÉFAUTS restent sous le plafond', () => {
  it('la charge des défauts tient, et elle porte bien toutes les clés portables', async () => {
    const entrees = entreesAuxDefauts()
    const charge = await exigerSousPlafond(
      'les clés prévisualisables aux défauts',
      entrees,
      PLAFOND_DEFAUTS,
      MESURE_DEFAUTS_2026_09_13
    )
    // ⛔ Sans cette assertion, un fixture VIDE (dérivation cassée) rendrait le test vert.
    expect(charge.retenues.length).toBe(entrees.size)
    expect(charge.retirees).toEqual([])
    expect(charge.url).not.toBeNull()
  })

  /**
   * ⛔ **Toute clé portable DOIT avoir un défaut, sinon la garde de budget devient aveugle sur
   * elle — en la faisant MAIGRIR** (relevé en revue adverse, 2026-09-13).
   *
   * `entreesAuxDefauts()` fait `entrees.set(cle, defauts[cle])` sans garde. Une clé ajoutée au
   * `previewAdminConfigSchema` sans entrée dans `DEFAULT_ADMIN_CONFIG` entre donc à `undefined` :
   * le producteur ne plante pas, `accepteeParLeSchema` la refuse, elle part en
   * `refusee-par-le-schema` et **contribue 0 caractère**. Mesuré (`theme` forcé à `undefined`) :
   * 1 510 → 1 280.
   *
   * ⛔ **Et c'est la branche de MESSAGE qui rend le cas nocif** : la charge ayant *diminué*, le
   * test d'égalité des mesures conseille « la charge a MAIGRI, le cliquet peut se RESSERRER,
   * reprendre la mesure ici ». Suivre ce conseil grave la cécité : la clé neuve reste définitivement
   * hors de la charge mesurée, et la garde de budget est verte pour toujours sur elle.
   *
   * ⚠️ Inatteignable aujourd'hui (les 30 clés portables ont toutes un défaut, dont trois par
   * `DEFAUTS_HORS_ADMIN_CONFIG` depuis backlog-admin-04a et 04b, vérifié) : c'est
   * précisément ce qui en fait un piège pour le prochain ajout au schéma.
   */
  it('⛔ aucune clé portable n’entre à `undefined` (sinon elle pèse 0, pour toujours)', () => {
    const sansDefaut = [...entreesAuxDefauts()]
      .filter(([, valeur]) => valeur === undefined)
      .map(([cle]) => cle)
    expect(
      sansDefaut,
      [
        'BAS-12 / AC1 — une clé prévisualisable n’a pas de défaut dans `DEFAULT_ADMIN_CONFIG` :',
        ...sansDefaut.map((c) => `  · ${c}`),
        '',
        '  Elle entre dans le fixture à `undefined`, le schéma la refuse, et elle pèse 0 caractère.',
        '  La garde de budget ne la verra JAMAIS — et le test des mesures de référence dira que la',
        '  charge a « maigri », en conseillant de graver cette cécité.',
        '',
        '  ⇒ Le remède est de donner un défaut à la clé dans `DEFAULT_ADMIN_CONFIG`, jamais de',
        '  reprendre la mesure.',
      ].join('\n')
    ).toEqual([])
  })
})

describe('BAS-12 / AC2 — la configuration MESURÉE reste sous le plafond après BAS-9', () => {
  it('le fixture réel, images comprises, produit un lien qui tient', async () => {
    const entrees = entreesMesureesBas9()
    const charge = await exigerSousPlafond(
      'la configuration mesurée sur bas-biodivhdf le 2026-09-12',
      entrees,
      PLAFOND_REEL,
      MESURE_REELLE_2026_09_13
    )
    expect(charge.url).not.toBeNull()
  })

  /**
   * ⛔ **Le verrou de non-régression de BAS-9, obtenu gratuitement** (D4, corollaire).
   *
   * Si la cascade cesse d'amputer les images d'`editorial`, le fixture réel repasse à 984 910
   * caractères : le test ci-dessus rougirait par le palier 2. Celui-ci rougit **plus tôt et plus
   * précisément**, en nommant ce qui a cessé de se produire.
   */
  it('⛔ les deux champs image d’`editorial` sont amputés, et le logo VOYAGE', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    expect(charge.retirees.map((r) => r.cle).sort()).toEqual([
      'editorial.popups',
      'editorial.welcome_image',
    ])
    expect(charge.retenues).toContain('logo')
    const relu = parsePreviewParam(charge.param) as {
      editorial?: Record<string, unknown>
      logo?: Record<string, unknown>
    }
    expect(relu.editorial?.welcome_image).toBeUndefined()
    expect(typeof relu.logo?.data).toBe('string')
  })
})

describe('BAS-12 / AC3 + AC4 — ce que le message d’échec DIT', () => {
  /**
   * Une charge délibérément au-dessus du plafond mais **sous le budget** : c'est le palier 1, le
   * seul où le mot « alerte » a un sens. On alourdit une clé existante (un libellé de filtre, que
   * `filtersConfigSchema` accepte de longueur libre) plutôt qu'une image — une image serait
   * amputée ou retirée par la cascade, et l'on mesurerait alors autre chose.
   */
  const entreesAlourdies = () => {
    const entrees = entreesMesureesBas9()
    entrees.set('filters_config', [
      { key: 'k', label: texteIncompressible(400, 0x12ab), enabled: true, order: 1 },
    ])
    return entrees
  }

  it('la charge de la sonde est bien au-dessus du plafond ET sous le budget', async () => {
    const charge = await construireChargePreview(entreesAlourdies(), ORIGINE)
    expect(charge.longueur).toBeGreaterThan(PLAFOND_REEL)
    expect(charge.longueur).toBeLessThanOrEqual(BUDGET_PARAM_URL)
    expect(charge.url).not.toBeNull()
  })

  it('AC3 — le message NOMME la clé la plus lourde et son poids', async () => {
    const verdict = await verdictBudget('sonde', entreesAlourdies(), PLAFOND_REEL, MESURE_REELLE_2026_09_13)
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return
    // ⛔ La clé technique ET son libellé produit : la première pour agir, le second pour lire.
    expect(verdict.message).toContain('`logo`')
    expect(verdict.message).toContain(LIBELLE_SECTION.logo)
    // …et son poids, sans quoi « la plus lourde » n'apprend rien sur l'ordre de grandeur.
    expect(verdict.message).toMatch(/Plus lourde : `logo` \(.+\), \d{3,} caractères/)
  })

  it('AC4 — le message porte la phrase qui INTERDIT de relever le plafond', async () => {
    const verdict = await verdictBudget('sonde', entreesAlourdies(), PLAFOND_REEL, MESURE_REELLE_2026_09_13)
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return
    expect(verdict.message).toContain(PHRASE_CLIQUET)
    expect(verdict.message).toContain('NE PAS RELEVER LE PLAFOND')
  })

  /**
   * ⛔ **LE CAS QUI RENDAIT LE MESSAGE FAUX — il est rejoué ici, pour de bon.**
   *
   * Mesuré en revue adverse le 2026-09-13. La pesée d'origine relançait `construireChargePreview`
   * clé par clé sur les entrées **BRUTES** : ce n'est pas une pesée, c'est le producteur entier,
   * cascade comprise. Une section amputable pesée seule tient sous le budget, n'est donc PAS
   * amputée, et rend un poids que le lien ne porte nulle part — divisé ensuite par un total issu
   * d'un autre calcul :
   *
   * ```
   * editorial pesé seul   = 2 968      ← le producteur relancé, sans amputation
   * lien réellement émis  = 1 444      ← editorial amputé, logo et filters_config RETIRÉS
   * message produit       : « `editorial`, 2 968 caractères, 206 % de la charge »
   * ```
   *
   * Une part impossible, sur une section qui contribue ~200 caractères, pendant que le vrai
   * responsable avait déjà été retiré. ⛔ Deux invariants du message, donc, et le second est
   * celui qui compte : **la clé nommée doit être une clé RÉELLEMENT ÉMISE**.
   */
  it('⛔ le message ne nomme QUE des sections émises, et sa part ne dépasse jamais 100 %', async () => {
    const entrees = entreesMesureesBas9()
    const ed = entrees.get('editorial') as Record<string, unknown>
    entrees.set('editorial', {
      ...ed,
      welcome_image: `data:image/png;base64,${texteIncompressible(2_600, 0x31)}`,
      popups: [],
    })
    entrees.set('filters_config', [
      { key: 'k', label: texteIncompressible(4_200, 0x99), enabled: true, order: 1 },
    ])

    const verdict = await verdictBudget('sonde 206 %', entrees, 1_000, MESURE_REELLE_2026_09_13)
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return

    // (1) La section nommée est bien RETENUE — jamais une section que la cascade a retirée.
    //
    // ⛔ **Le motif est construit depuis une CHAÎNE, jamais écrit en regex littérale**, et la
    // première rédaction de ce test l'a appris à ses dépens : `/Plus lourde : \u0060(…)\u0060/` porte
    // **trois** backticks, l'automate de `stripComments` y voit un template ouvert, et tout le
    // reste du fichier cesse d'être découpé — la garde AC5 devient aveugle sur ~200 lignes et
    // ses valves cessent d'être honorées. Limite documentée du module partagé (« ce n'est pas un
    // parseur TypeScript »), et même famille que l'angle mort d'INV-003. Dans une chaîne simple,
    // le backtick est du contenu inerte : l'automate distingue les familles de quotes.
    const nomme = new RegExp('Plus lourde : `([^`]+)`').exec(verdict.message)?.[1]
    expect(nomme, `message :\n${verdict.message}`).toBeDefined()
    expect(verdict.charge.retenues).toContain(nomme)
    expect(verdict.charge.retirees.map((r) => r.cle)).not.toContain(nomme)

    // (2) La part reste une part. Un message de diagnostic qui affiche 206 % détruit la confiance
    //     dans le reste du message — qui est tout ce que cette story livre.
    const part = Number(/, (\d+) % de la charge/.exec(verdict.message)?.[1])
    expect(part, `message :\n${verdict.message}`).toBeLessThanOrEqual(100)
  })

  it('le message donne le total, le plafond et le dépassement — pas seulement un verdict', async () => {
    const verdict = await verdictBudget('sonde', entreesAlourdies(), PLAFOND_REEL, MESURE_REELLE_2026_09_13)
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return
    expect(verdict.message).toContain(`/ ${BUDGET_PARAM_URL} caractères`)
    expect(verdict.message).toContain(`Plafond  : ${PLAFOND_REEL}`)
    expect(verdict.message).toMatch(/Dépasse de \d+ caractères/)
  })
})

describe('BAS-12 / D2 palier 2 — l’échec DUR se distingue de l’alerte', () => {
  /**
   * Une seule section qui dépasse à elle seule et dont aucun champ n'est amputable : c'est la
   * branche terminale conservée par BAS-9 (`editorial.welcome`, un texte REQUIS).
   */
  const entreesSansLienPossible = () =>
    new Map<string, unknown>([
      [
        'editorial',
        {
          legal: '',
          footer: '',
          welcome: texteIncompressible(12_000, 0x77a1),
          welcome_title: 'Titre',
        },
      ],
    ])

  it('aucun lien n’est produit, et le message ne parle PAS d’alerte', async () => {
    const verdict = await verdictBudget(
      'une section de texte non amputable',
      entreesSansLienPossible(),
      PLAFOND_REEL,
      MESURE_REELLE_2026_09_13
    )
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return
    expect(verdict.charge.url).toBeNull()
    expect(verdict.message).toContain("AUCUN LIEN N'EST PRODUIT")
    expect(verdict.message).not.toContain('a GROSSI')
    // ⛔ La phrase du cliquet vaut aux DEUX paliers : c'est au palier 2 que la tentation de
    // relever un seuil est la plus forte, puisque plus rien ne marche.
    expect(verdict.message).toContain(PHRASE_CLIQUET)
  })

  it('⛔ et il NOMME quand même la section responsable', async () => {
    const verdict = await verdictBudget(
      'une section de texte non amputable',
      entreesSansLienPossible(),
      PLAFOND_REEL,
      MESURE_REELLE_2026_09_13
    )
    expect(verdict.ok).toBe(false)
    if (verdict.ok) return
    expect(verdict.message).toContain('`editorial`')
    expect(verdict.message).toContain(LIBELLE_SECTION.editorial)
  })
})

describe('BAS-12 / AC5 — la mesure vient de la CHAÎNE DE PRODUCTION, pas d’une approximation', () => {
  /**
   * ⛔ **SONDE.** Une garde qui mesurerait `JSON.stringify(charge).length` serait verte, stable,
   * et **fausse de deux ordres de grandeur** : sur le fixture réel, le JSON brut pèse 693 640
   * caractères là où le lien en fait 4 230. Elle ne mesurerait ni la compression, ni le base64,
   * ni le percent-encodage, ni — et c'est le pire — la **cascade de retrait de BAS-9**, qui est
   * la moitié du dispositif. Changer le format d'encodage doit faire bouger le chiffre du test ;
   * si le chiffre ne bouge pas, le test mesure autre chose que le produit.
   */
  it('la mesure diffère du JSON brut de deux ordres de grandeur', async () => {
    const entrees = entreesMesureesBas9()
    const charge = await construireChargePreview(entrees, ORIGINE)
    const jsonBrut = JSON.stringify(Object.fromEntries(entrees)).length // budget-mesure-exempt: la SONDE elle-même — le chiffre qu'il ne faut PAS mesurer
    expect(jsonBrut).toBeGreaterThan(100 * charge.longueur)
  })

  /**
   * ⛔ **LE VERROU DE FORMAT — c'est LUI la sonde de mutation qu'AC5 exige, et il manquait.**
   *
   * Mesuré en revue adverse le 2026-09-13, par mutation réelle de `src/lib/previewCharge.ts` :
   *
   * | Mutation du produit | Tests rouges | dont dans AC5 |
   * |---|---|---|
   * | marqueur de charge compressée porté de 1 à 4 octets | 3 | **0** |
   * | `longueurDansUrl` → `param.length` (percent-encodage retiré) | 7 | **0** |
   *
   * AC5 demande verbatim que « changer le format d'encodage fasse bouger le chiffre du test ». Le
   * seul test qui mesurait quelque chose ici assertait `jsonBrut > 100 × longueur`, or le ratio
   * réel est **164** : le lien pouvait passer de 4 230 à 6 936 — **au-delà du budget**, donc plus
   * aucun lien — sans qu'AC5 bouge d'un test.
   *
   * ⛔ **Et il ferme le pire mode d'échec du fichier, qui est MUET puis MENTEUR.** `encoder()` a
   * deux replis silencieux vers le format historique : `typeof CompressionStream !== 'function'`
   * et un `catch {}` nu. Mesuré en neutralisant `CompressionStream` :
   *
   * ```
   * compressé   : défauts 1 510 · réelle 4 230 · retirees = [editorial.welcome_image, editorial.popups]
   * historique  : défauts 5 148 · réelle 5 996 · retirees = [… et le LOGO en plus]
   * ```
   *
   * Sans ce verrou, un runtime sans `CompressionStream` (ou une montée de Node qui casse le flux)
   * fait rougir quatre tests avec le message « la charge a GROSSI… NE PAS RELEVER LE PLAFOND »,
   * c'est-à-dire un **diagnostic faux sur la cause** et une consigne coûteuse — la classe de
   * mensonge exacte que tout ce lot existe pour tuer. Ici, l'échec nomme la cause.
   */
  it('⛔ le lien mesuré est bien au FORMAT COMPRESSÉ du produit', async () => {
    const charge = await construireChargePreview(entreesAuxDefauts(), ORIGINE)
    expect(charge.param).not.toBeNull()
    const premierOctet = atob(charge.param as string).charCodeAt(0) // budget-mesure-exempt: on LIT le marqueur du produit, on ne mesure rien
    expect(
      premierOctet,
      [
        'BAS-12 / AC5 — la charge N’EST PAS au format compressé sur lequel ce fichier a mesuré.',
        `  premier octet émis : ${premierOctet}   ·   attendu par ce fichier : ${OCTET_FORMAT_COMPRESSE}`,
        `  (le produit déclare aujourd’hui MARQUEUR_CHARGE_COMPRESSEE = ${MARQUEUR_CHARGE_COMPRESSEE})`,
        '',
        '  ⛔ Si le FORMAT a changé délibérément : les trois mesures datées de ce fichier sont des',
        '  propriétés de l’ancien format — les REPRENDRE, et redater. Ne pas se contenter d’aligner',
        '  cette constante.',
        '',
        "  ⛔ AVANT de toucher au moindre plafond : les mesures datées de ce fichier ont été prises",
        '  sur le format compressé. Si ce runtime n’a pas `CompressionStream` (ou si le flux a levé,', // budget-mesure-exempt: prose du message d'échec, pas une mesure
        '  `catch {}` nu dans `encoder`), le produit replie sur le format HISTORIQUE, ~2× plus lourd :',
        '  1 510 → 5 148 et 4 230 → 5 996, et le logo cesse de voyager. Les autres tests de ce fichier',
        '  diront alors « la charge a GROSSI » — c’est FAUX, rien n’a grossi, le format a changé.',
      ].join('\n')
    ).toBe(OCTET_FORMAT_COMPRESSE)
  })

  /**
   * ⛔ **Le second axe du même verrou** : la mesure est la longueur **dans la ligne de requête**,
   * pas celle du base64. L'alphabet base64 porte `+`, `/` et `=`, chacun devenant trois caractères
   * une fois percent-encodé — `param.length` sous-estime donc systématiquement le seul chiffre qui
   * décide si un lien existe. C'est cette mutation-là qui rendait 7 tests rouges et **aucun** dans
   * AC5.
   */
  it('⛔ la mesure compte le PERCENT-ENCODAGE, pas la longueur du base64', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    const brute = (charge.param as string).length // budget-mesure-exempt: la grandeur qu'il ne faut PAS mesurer, ici pour la CONTRASTER
    expect(charge.longueur).toBeGreaterThan(brute)
  })

  /**
   * ⛔ **GARDE STATIQUE — une réimplémentation de la mesure est structurellement impossible ici.**
   *
   * Un test de comportement est aveugle à ce motif : une seconde mesure écrite à côté de la bonne
   * ne casse rien, elle diverge. La garde lit donc sa PROPRE source, commentaires découpés par le
   * module partagé (celui d'INV-003 — un backtick vu dans une chaîne ouvrait sinon un bloc
   * fantôme, et 21 lignes cessaient d'être scannées sans que rien ne rougisse).
   *
   * Valve bornée à la ligne : `budget-mesure-exempt: <raison>`.
   */
  it('⛔ aucune mesure réimplémentée dans ce fichier (compression, base64, stringify)', () => {
    const chemin = join(process.cwd(), 'src/lib/__tests__/previewChargeBudget.bas12.test.ts')
    const fautes = mesuresReimplementees(readFileSync(chemin, 'utf-8'))

    expect(
      fautes,
      [
        'BAS-12 / AC5 — une mesure de poids est réimplémentée dans ce fichier.',
        '',
        ...fautes,
        '',
        '  La seule mesure autorisée est `construireChargePreview(...).longueur` : c\'est ce que',
        '  le bandeau du bac à sable affiche, et donc la seule grandeur qui décide si un lien',
        '  existe. Toute autre mesure est verte pour une raison qui n\'est pas celle du produit.',
      ].join('\n')
    ).toEqual([])
  })

  /**
   * ⛔ **CONTRÔLE ANTI-TAUTOLOGIE de la garde ci-dessus**, et il appelle désormais **la garde
   * elle-même** (`mesuresReimplementees`), pas une copie à la main de son motif. La version
   * d'origine rejouait `/JSON\.stringify\(/` en littéral : casser `MOTIFS`, inverser la valve ou
   * vider `fautes` la laissait verte. ⚠️ Chaque cas est passé SEUL au scanner — son entrée est
   * une source, pas une ligne de ce fichier.
   */
  it('⛔ la garde statique reconnaît bien une réimplémentation', () => {
    const rejouer = (src: string) => mesuresReimplementees(src)

    // (1) La faute nue est vue.
    expect(rejouer('const n = JSON.stringify(charge).length')).toHaveLength(1) // budget-mesure-exempt: la faute REJOUÉE au scanner
    // (2) La faute la plus tentante, ajoutée en revue adverse, l'est aussi.
    expect(rejouer('expect(charge.param.length).toBeLessThan(P)')).not.toEqual([]) // budget-mesure-exempt: idem, forme `param.length`
    // (3) Une simple mention en COMMENTAIRE ne mord pas.
    expect(rejouer('// on ne fait pas JSON.stringify(x) ici')).toEqual([]) // budget-mesure-exempt: idem, mention inerte
    // (4) ⛔ La valve n'est honorée QUE dans un commentaire — sinon la citer dans un message
    //     d'échec désarmerait la ligne. Les deux sens sont vérifiés, sans quoi la règle ne serait
    //     prouvée que dans celui qui arrange.
    const avecValveEnCommentaire = 'const n = JSON.stringify(x).length // ' + JETON_VALVE + ' raison' // budget-mesure-exempt: la faute REJOUÉE au scanner — contrôle anti-tautologie
    const avecJetonEnChaine = 'const msg = "' + JETON_VALVE + '"; const n = JSON.stringify(x).length' // budget-mesure-exempt: idem — le jeton EN CHAÎNE ne doit PAS désarmer la ligne
    expect(rejouer(avecValveEnCommentaire)).toEqual([])
    expect(rejouer(avecJetonEnChaine)).not.toEqual([])
  })
})

describe('BAS-12 / AC6 — les fixtures d’image sont INCOMPRESSIBLES', () => {
  const fauxIncompressible = (n: number) => `data:image/png;base64,${'A'.repeat(n)}`

  /**
   * ⛔ **SONDE.** `'A'.repeat(2_100)` fond à quelques dizaines d'octets sous `deflate-raw` : le
   * logo mesuré à **2 464** caractères n'en pèserait plus que **154**, soit **16 fois moins**. Un
   * fixture bâti dessus rendrait tous les seuils de cette page verts **sans rien prouver**. Le
   * piège a déjà mordu une fois sur ce produit, et il est consigné dans `docs/admin-config/bac-a-sable-et-preview.md`.
   */
  it('un logo « compressible » pèse un ordre de grandeur de moins que le vrai', async () => {
    const logo = entreesMesureesBas9().get('logo') as Record<string, unknown>
    const vrai = await construireChargePreview(new Map([['logo', logo]]), ORIGINE)
    const faux = await construireChargePreview(
      new Map([['logo', { ...logo, data: fauxIncompressible(2_100) }]]),
      ORIGINE
    )
    expect(vrai.longueur).toBeGreaterThan(10 * faux.longueur)
    // ⛔ Et le fixture RÉELLEMENT utilisé n'a pas ce comportement — c'est la moitié de l'AC qui
    // compte : la sonde ne sert à rien si elle ne se retourne pas sur le fixture en service.
    expect(vrai.longueur).toBeGreaterThan(2_000)
  })

  /**
   * ⛔ **La seconde moitié de la sonde, et elle est plus grave que la première.** Avec des images
   * compressibles, le fixture réel entier ne tombe pas seulement sous le plafond : il **ne
   * déclenche AUCUN retrait**. Les 690 Ko d'images voyagent alors *à l'intérieur* d'un lien de
   * 3 238 caractères, la cascade de BAS-9 n'est jamais exercée, et son verrou de non-régression
   * (AC2) devient vert en ne mesurant plus rien.
   */
  it('⛔ un jumeau compressible passerait sous le plafond EN EMPORTANT les images', async () => {
    const entrees = entreesMesureesBas9()
    const ed = entrees.get('editorial') as Record<string, unknown>
    entrees.set('editorial', {
      ...ed,
      welcome_image: fauxIncompressible(344_000),
      popups: [
        { ...(ed.popups as Record<string, unknown>[])[0], image: fauxIncompressible(344_000) },
      ],
    })
    // ⛔ **Le LOGO aussi, et l'oubli est instructif** : en le laissant incompressible, la charge
    // dépasse encore le budget et la cascade ampute `editorial` — le jumeau retombait alors dans
    // le comportement du vrai fixture, et la sonde ne montrait rien. Un fixture à moitié
    // compressible ne démontre pas le piège, il le masque.
    const logo = entrees.get('logo') as Record<string, unknown>
    entrees.set('logo', { ...logo, data: fauxIncompressible(2_100) })
    const jumeau = await construireChargePreview(entrees, ORIGINE)

    expect(jumeau.longueur).toBeLessThan(PLAFOND_REEL)
    expect(jumeau.retirees).toEqual([])
    // Le lecteur, lui, borne la taille décompressée : ce lien de quelques milliers de caractères
    // se déploie en centaines de kilo-octets, il est refusé sans être analysé.
    expect(parsePreviewParam(jumeau.param)).toBeNull()
  })
})

describe('BAS-12 / AC7 — la 26ᵉ clé fait ROUGIR la garde', () => {
  /**
   * ⛔ **La sonde qui prouve que la garde MORD.** Une 26ᵉ clé fictive est ajoutée **au schéma**
   * (`previewAdminConfigSchema`) et à `CLES_PREVISUALISABLES` — les deux, sinon `estSectionPortable`
   * la retire comme hors-périmètre et la charge ne bouge pas d'un caractère : la sonde serait alors
   * verte en ne testant rien.
   *
   * ⚠️ 200 caractères incompressibles de valeur, pour un coût mesuré de **+244** — l'ordre de
   * grandeur qu'annonce la story pour une clé de plus.
   */
  async function avecUne26eCle<T>(
    entrees: Map<string, unknown>,
    suite: (charge: ChargePreview) => T | Promise<T>
  ): Promise<T> {
    vi.resetModules()
    vi.doMock('@/lib/adminSchemas', async (importOriginal) => {
      const reel = (await importOriginal()) as Record<string, unknown>
      return {
        ...reel,
        previewAdminConfigSchema: (
          reel.previewAdminConfigSchema as z.ZodObject<z.ZodRawShape>
        ).extend({ cle_fictive_26: z.object({ blob: z.string() }).optional() }),
        CLES_PREVISUALISABLES: Object.freeze([
          ...(reel.CLES_PREVISUALISABLES as string[]),
          'cle_fictive_26',
        ]),
      }
    })
    try {
      const { construireChargePreview: produire } = await import('@/lib/previewCharge')
      entrees.set('cle_fictive_26', { blob: texteIncompressible(200, 0xbeef) })
      return await suite(await produire(entrees, ORIGINE))
    } finally {
      vi.doUnmock('@/lib/adminSchemas')
      vi.resetModules()
    }
  }

  it('la 26ᵉ clé entre bien dans la charge (sinon la sonde ne testerait rien)', async () => {
    await avecUne26eCle(entreesMesureesBas9(), (charge) => {
      expect(charge.retenues).toContain('cle_fictive_26')
      expect(charge.longueur - MESURE_REELLE_2026_09_13).toBeGreaterThanOrEqual(
        COUT_UNE_CLE_SUPPLEMENTAIRE
      )
    })
  })

  it('⛔ elle fait dépasser le plafond du fixture RÉEL', async () => {
    await avecUne26eCle(entreesMesureesBas9(), (charge) => {
      expect(charge.longueur).toBeGreaterThan(PLAFOND_REEL)
    })
  })

  /**
   * ⛔ **Et du fixture des DÉFAUTS aussi.** Sans cette moitié, le fixture de défauts pourrait
   * rester calé 2 700 caractères sous son plafond, vert à jamais — c'est-à-dire décoratif.
   */
  it('⛔ elle fait dépasser le plafond du fixture des DÉFAUTS', async () => {
    await avecUne26eCle(entreesAuxDefauts(), (charge) => {
      expect(charge.longueur).toBeGreaterThan(PLAFOND_DEFAUTS)
    })
  })
})

describe('BAS-12 / la règle de calibrage du cliquet', () => {
  /**
   * **Le cliquet sur la MARGE elle-même** — et ⛔ rien de plus : ce test ne démontre AUCUNE
   * propriété de sensibilité, contrairement à ce qu'affirmait sa première rédaction (voir
   * `MARGE_DU_CLIQUET`, corrigé en revue adverse le 2026-09-13 : une 26ᵉ clé réelle coûte +2 à
   * +22 caractères, pas 240, et passe donc sous les deux plafonds). Il empêche seulement la marge
   * d'enfler jusqu'à rendre le palier 1 — le message qui NOMME la clé la plus lourde —
   * inatteignable dans les sondes qui l'exercent.
   */
  it('⛔ la marge du cliquet reste STRICTEMENT inférieure au coût de la sonde', () => {
    expect(
      MARGE_DU_CLIQUET,
      [
        'BAS-12 — la marge du cliquet a été portée à ou au-dessus du coût de la sonde d’AC7.',
        `  marge = ${MARGE_DU_CLIQUET}, coût de la sonde = ${COUT_UNE_CLE_SUPPLEMENTAIRE}`,
        '',
        '  Conséquence : les sondes d’AC7 cessent de franchir les plafonds, donc le palier 1 — le',
        '  seul message qui NOMME la clé la plus lourde — n’est plus exercé par aucun test.',
        '',
        '  ⚠️ Ce test ne prouve PAS que la garde détecte une clé nouvelle : c’est le test d’égalité',
        '  des mesures de référence qui le fait, et lui seul.',
        '',
        PHRASE_CLIQUET,
      ].join('\n')
    ).toBeLessThan(COUT_UNE_CLE_SUPPLEMENTAIRE)
  })

  /**
   * ⛔ **La porte de sortie « je relève la mesure de référence » est FERMÉE, et c'est le seul
   * moyen restant de desserrer le cliquet.**
   *
   * Les plafonds étant dérivés de `MESURE + MARGE`, un développeur pressé par un test rouge n'a que
   * deux gestes : grossir la marge (fermé par le test ci-dessus) ou **réécrire la mesure datée**.
   * Celui-ci ferme le second : les deux constantes doivent rester **ce que la chaîne de
   * production mesure aujourd'hui**, pas ce qui arrangerait. Les relever exige de le faire
   * sciemment, ici, en changeant deux chiffres qu'un test compare au réel.
   *
   * ⚠️ Corollaire : quand la charge grossit légitimement, **ce test rougit AUSSI**. C'est voulu.
   * Il n'y a pas de chemin discret entre « la charge a grossi » et « la garde l'accepte ».
   */
  it('⛔ les mesures de référence sont bien celles que le produit rend AUJOURD’HUI', async () => {
    const defauts = await construireChargePreview(entreesAuxDefauts(), ORIGINE)
    const reelle = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    const dire = (quoi: string, attendu: number, obtenu: number) =>
      [
        `BAS-12 — la mesure de référence « ${quoi} » ne correspond plus au produit.`,
        `  écrit dans ce fichier : ${attendu}   ·   mesuré à l'instant : ${obtenu}`,
        '',
        obtenu > attendu
          ? "  La charge a GROSSI. Le plafond en dérive : relever la mesure pour faire taire le test"
            + '\n  est la même faute que relever le plafond.'
            + "\n\n  ⚠️ PREMIER SUSPECT, avant tout code applicatif : le FORMAT D'ENCODAGE. Sans"
            + "\n  `CompressionStream`, `encoder()` replie sur le format historique et TOUT grossit" // budget-mesure-exempt: prose du message d'échec, pas une mesure
            + '\n  d’un coup (1 510 → 5 148, 4 230 → 5 996). Le test « le lien mesuré est bien au'
            + '\n  FORMAT COMPRESSÉ » (AC5) tranche la question en une ligne — le lire d’abord.'
          : '  La charge a MAIGRI. Le cliquet peut alors se RESSERRER : reprendre la mesure ici,'
            + '\n  et dater la nouvelle valeur.'
            + "\n\n  ⛔ SAUF si une clé portable a cessé d'entrer dans la charge — une clé ajoutée au"
            + "\n  schéma SANS défaut dans `DEFAULT_ADMIN_CONFIG` entre à `undefined`, part en"
            + '\n  `refusee-par-le-schema` et pèse 0. Graver la nouvelle mesure la rendrait alors'
            + '\n  invisible à CETTE garde pour toujours. Le test « toute clé portable a un défaut »'
            + '\n  (AC1) le dit ; s’il est rouge lui aussi, c’est LUI qu’il faut traiter.',
        '',
        PHRASE_CLIQUET,
      ].join('\n')
    expect(defauts.longueur, dire('défauts', MESURE_DEFAUTS_2026_09_13, defauts.longueur)).toBe(
      MESURE_DEFAUTS_2026_09_13
    )
    expect(reelle.longueur, dire('réelle', MESURE_REELLE_2026_09_13, reelle.longueur)).toBe(
      MESURE_REELLE_2026_09_13
    )
  })

  /**
   * ⚠️ Les deux plafonds laissent moins d'une clé de marge, par construction. On le vérifie sur
   * les valeurs effectives : une dérivation cassée (marge appliquée deux fois, mesure recopiée
   * d'un autre fixture) le ferait sauter en silence.
   */
  it('⛔ chaque plafond laisse moins d’une clé de marge au-dessus de sa mesure', () => {
    expect(PLAFOND_DEFAUTS - MESURE_DEFAUTS_2026_09_13).toBeLessThan(COUT_UNE_CLE_SUPPLEMENTAIRE)
    expect(PLAFOND_REEL - MESURE_REELLE_2026_09_13).toBeLessThan(COUT_UNE_CLE_SUPPLEMENTAIRE)
  })

  /** ⚠️ Et les deux plafonds restent sous le budget : un plafond au-dessus ne gardait rien. */
  it('les deux plafonds sont sous le budget du produit', () => {
    expect(PLAFOND_DEFAUTS).toBeLessThan(BUDGET_PARAM_URL)
    expect(PLAFOND_REEL).toBeLessThan(BUDGET_PARAM_URL)
  })
})
