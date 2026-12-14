// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Plafond de poids des images d'une clé `admin_config` — GARANTIE SERVEUR
 * (story `backlog-images-admin-config`, T7/AC7/AC8 · D6).
 *
 * ## Pourquoi ce module existe alors que les écrans compressent déjà
 *
 * La compression (`src/lib/imageCompression.ts`) est un **confort client**, donc
 * contournable : par `psql`, par un seed, par un écran futur qui oubliera de l'appeler. D1 le
 * dit sans détour — *« le geste 2 sans le geste 3 nettoie une fois et laisse le geste suivant
 * tout remettre »*. Ici est la garantie.
 *
 * ## Règle centrale : le plafond s'applique aux valeurs ENTRANTES
 *
 * ⛔ **C'est la décision structurante, et elle vient d'un mode de panne déjà MESURÉ dans ce
 * dépôt** : une valeur légale en base que le schéma d'écriture refuse ⇒ *« plus AUCUN
 * enregistrement de l'écran ne passe, pour une valeur que l'admin n'a pas saisie, avec un toast
 * rouge qui ne désigne aucun champ »*. Or les écrans admin RE-POSTENT ce qu'ils ont chargé :
 * `/admin/identite` renvoie `logo.data` entier dès qu'on change le texte alternatif. Un plafond
 * appliqué sans discernement fermerait donc l'écran à vie sur les instances existantes — celles
 * que la story existe pour réparer.
 *
 * ⇒ Une image est **entrante** si elle n'est pas déjà, **au caractère près**, dans la valeur
 * stockée de cette clé. Le **droit d'antériorité** n'est pas une exemption de confort : c'est
 * ce qui rend AC8 vrai (« une valeur déjà en base n'empêche pas l'enregistrement des autres
 * champs de son écran »). Les valeurs héritées sont traitées par la MIGRATION (D7), pas par un
 * refus qui bloquerait l'admin.
 *
 * ⛔ **Mais « entrante » ne suffisait pas, et la garde livrée ne bornait rien** — deux trous
 * relevés en revue adverse le 2026-09-13, tous deux REPRODUITS, tous deux muets :
 *
 *   1. **Le droit se compte en OCCURRENCES, pas en appartenance.** Un `Set` de valeurs dit
 *      « ces octets sont hérités », ce qui est un laissez-passer ILLIMITÉ : la même image
 *      héritée recopiée dans les dix pop'ups du schéma laissait `entrantes` vide, et la clé
 *      passait de 460 Ko à **4,4 Mo** avec l'accord explicite de la garde.
 *   2. **Les règles par écriture ne bornent pas ce que la base PORTE.** En ajoutant à chaque
 *      enregistrement une image sous le plafond de champ — les précédentes devenant héritées
 *      — la clé croissait sans borne (~2,8 Mo en sept enregistrements), sans qu'aucun verdict
 *      ne rougisse.
 *
 * ⇒ Quatre règles, et la **quatrième** est la seule qui borne l'état final : le total stocké
 * **après** écriture, refusé s'il dépasse le plafond **ET** s'il AGGRAVE l'existant. La
 * condition d'aggravation est ce qui garde AC8 vrai sur une instance non migrée, dont le
 * total dépasse déjà le plafond (922 052 caractères mesurés) : re-poster à l'identique,
 * réordonner, et **alléger** restent acceptés — sans quoi la migration elle-même ne pourrait
 * pas réparer la clé.
 *
 * ⚠️ **La borne SVG suit la même règle, et c'est un choix, pas un oubli.** Mesuré le
 * 2026-09-13 : les quatre surfaces qui rendent ces valeurs le font en `<img src>` ou
 * `<link rel="icon">`, où le navigateur désactive scripts et références externes du SVG (cf.
 * l'en-tête de `src/lib/svgSafety.ts`). Bloquer à vie l'écran d'un tenant pour une charge
 * **inerte** serait un coût certain contre un bénéfice nul. Les SVG hérités douteux sont
 * **signalés par la migration**, jamais avalés en silence.
 *
 * ## ⛔ Ni clamp, ni troncature, ni compression serveur
 *
 * Doctrine du dépôt, écrite pour `max_zoom` et valable ici : *« hors bornes = rejeté à
 * l'ÉCRITURE (bruyant) et ignoré à la LECTURE. JAMAIS de clamp silencieux : un admin qui
 * saisit 50 doit l'apprendre, pas découvrir qu'on a mis 40 à sa place. »* Le message NOMME le
 * champ, son poids et le plafond.
 *
 * ## Calibrage — MESURÉ, pas choisi rond (AC12)
 *
 * Mesures du 2026-09-13, vrai Chromium, module de production, via
 * `scripts/mesure_compression_images.ts`. Sortie en **caractères base64**, car c'est ce qui
 * entre dans la colonne `jsonb` :
 *
 * | Échantillon | Cible | Sortie |
 * |---|---|---|
 * | photo réelle de l'instance, 1280×705, 336,6 Ko | popup (960 px, q 0,82) | **162 523 car.** |
 * | idem | og_image (1200 px, q 0,82) | **232 931 car.** |
 * | idem | favicon (180 px, PNG) | **64 410 car.** |
 * | logo SVG réel, 2,0 Ko | logo (passe-plat) | **2 814 car.** |
 *
 * ⇒ `PLAFOND_CHAMP_IMAGE_CARACTERES = 400 000` : **×1,72** au-dessus de la plus lourde sortie
 * réelle mesurée (232 931), et **en dessous** de la valeur fautive observée (459 619 car.) —
 * un plafond qui laisserait passer le défaut mesuré ne serait pas un plafond.
 *
 * ⇒ `PLAFOND_IMAGES_CLE_CARACTERES = 600 000` : **×1,54** en dessous du total fautif observé
 * (922 052 car. sur la clé `editorial`), et **×1,85** au-dessus du pire cas réaliste de l'écran
 * (deux images de popup, 325 046 car. — l'écran éditorial n'en écrit jamais plus de deux, même
 * si le schéma en autorise dix).
 *
 * ⚠️ **Ce que le calibrage NE promet PAS.** Une image délibérément incompressible (bruit
 * pixel-à-pixel) dépasse 400 000 car. *même après compression* : mesuré à 506 439 car. à
 * 960 px, 1 064 407 car. à 1200 px. Elle est alors REFUSÉE, avec un message actionnable. C'est
 * le comportement voulu : le plafond borne ce qui entre en base, il ne promet pas d'accepter
 * n'importe quoi.
 *
 * ⚠️ **Ce n'est PAS `MAX_IMAGE_STRING_BYTES` (3 500 000), et il ne faut pas l'abaisser.** Cette
 * borne-là est l'anti-DoS mémoire du schéma Zod : elle s'applique à TOUTES les valeurs, y
 * compris héritées, donc l'abaisser rejouerait exactement le mode de panne décrit plus haut
 * (D6, verbatim : « abaisser `MAX_IMAGE_STRING_BYTES` rendrait illégales des valeurs déjà en
 * base »). Deux bornes, deux portées : l'une universelle et large, l'autre étroite et réservée
 * aux entrantes.
 *
 * Module **PUR** (aucun `pool`) : la lecture de la valeur stockée est faite par l'appelant
 * (`saveAdminSection`), ce qui rend chaque règle testable sans base.
 */
import { constructionSvgInterdite } from './svgSafety'

/** Plafond par CHAMP image, en caractères de la chaîne stockée. Cf. calibrage ci-dessus. */
export const PLAFOND_CHAMP_IMAGE_CARACTERES = 400_000

/** Plafond de la SOMME des images entrantes d'une clé, en caractères. */
export const PLAFOND_IMAGES_CLE_CARACTERES = 600_000

export interface ImageEnLigne {
  /** Chemin lisible par un humain, p. ex. `editorial.popups[0].image` ou `logo.data`. */
  chemin: string
  valeur: string
}

export type VerdictBudget = { ok: true } | { ok: false; erreur: string }

/**
 * Toutes les images **en ligne** (`data:image/…`) d'une charge, avec leur chemin.
 *
 * ⚠️ **Seules les `data:` sont comptées, et c'est volontaire.** Une URL `https://…` ou un
 * chemin `/logo.png` pèse quelques dizaines d'octets : les plafonner n'aurait aucun objet, et
 * ferait passer la garde à côté de son sujet. Le poids, dans cette base, est toujours une
 * image en ligne.
 *
 * ⚠️ La marche est **générique** (elle ne connaît aucun schéma) : un champ image ajouté demain
 * à n'importe quelle clé est couvert sans modification. Une garde qui énumérerait les champs
 * connus serait aveugle au champ suivant — le défaut exact que cette story corrige.
 */
export function imagesEnLigne(data: unknown, racine = ''): ImageEnLigne[] {
  const out: ImageEnLigne[] = []
  const marche = (valeur: unknown, chemin: string): void => {
    if (typeof valeur === 'string') {
      if (valeur.startsWith('data:image/')) out.push({ chemin, valeur })
      return
    }
    if (Array.isArray(valeur)) {
      valeur.forEach((v, i) => marche(v, `${chemin}[${i}]`))
      return
    }
    if (valeur !== null && typeof valeur === 'object') {
      for (const [k, v] of Object.entries(valeur as Record<string, unknown>)) {
        marche(v, chemin ? `${chemin}.${k}` : k)
      }
    }
  }
  marche(data, racine)
  return out
}

function formaterKo(caracteres: number): string {
  return `${(caracteres / 1024).toFixed(0)} Ko`
}

/**
 * Vérifie les images **entrantes** d'une charge.
 *
 * @param cle            clé `admin_config` visée — sert à préfixer les chemins et le message.
 * @param data           charge à écrire (déjà validée par Zod côté appelant).
 * @param valeurStockee  valeur actuellement en base pour cette clé, ou `null` si inconnue /
 *                       non lue. `null` ⇒ **aucun droit d'antériorité** : tout est entrant.
 *                       C'est exprès, et c'est ce qui permet à l'appelant de faire un premier
 *                       passage SANS requête (cf. `saveAdminSection`).
 */
export function verifierImagesEntrantes(
  cle: string,
  data: unknown,
  valeurStockee: unknown,
): VerdictBudget {
  const candidates = imagesEnLigne(data, cle)
  if (candidates.length === 0) return { ok: true }

  // ⛔ **Le droit d'antériorité se compte en OCCURRENCES, jamais en appartenance.** Un `Set`
  //    de valeurs disait « ces octets sont hérités », ce qui est un laissez-passer ILLIMITÉ :
  //    la même image héritée pouvait être recopiée dans les dix pop'ups que le schéma
  //    autorise, `entrantes` restait vide, et la clé passait de 460 Ko à 4,4 Mo avec l'accord
  //    explicite de la garde — cinq fois le total fautif que la story existe pour fermer.
  //    Reproduit en revue adverse le 2026-09-13, et le cas de test qui couvrait AC8 ne
  //    pouvait pas le voir : il n'essayait qu'une image héritée à occurrence UNIQUE.
  //
  // ⚠️ Le comptage préserve ce que l'appartenance protégeait : re-poster à l'identique, et
  //    RÉORDONNER les pop'ups, restent gratuits (mêmes valeurs, mêmes multiplicités). C'est
  //    pourquoi on compte les valeurs et non les chemins — un droit indexé par chemin
  //    ferait d'un simple glisser-déposer de réordonnancement une écriture refusée.
  const restant = new Map<string, number>()
  for (const i of imagesEnLigne(valeurStockee, cle)) {
    restant.set(i.valeur, (restant.get(i.valeur) ?? 0) + 1)
  }
  const entrantes = candidates.filter((i) => {
    const reste = restant.get(i.valeur) ?? 0
    if (reste === 0) return true
    restant.set(i.valeur, reste - 1)
    return false
  })
  if (entrantes.length === 0) return { ok: true }

  // 1. Sûreté du SVG (AC6) — avant le poids : un SVG malveillant est léger, et le refuser
  //    pour son poids donnerait un message faux.
  for (const img of entrantes) {
    const construction = constructionSvgInterdite(img.valeur)
    if (construction) {
      return {
        ok: false,
        erreur:
          `SVG refusé pour « ${img.chemin} » : il contient ${construction}. ` +
          `Exportez-le sans script ni élément interactif.`,
      }
    }
  }

  // 2. Plafond par CHAMP.
  for (const img of entrantes) {
    if (img.valeur.length > PLAFOND_CHAMP_IMAGE_CARACTERES) {
      return {
        ok: false,
        erreur:
          `Image trop lourde pour « ${img.chemin} » : ${img.valeur.length} caractères ` +
          `(${formaterKo(img.valeur.length)}), plafond ${PLAFOND_CHAMP_IMAGE_CARACTERES} ` +
          `(${formaterKo(PLAFOND_CHAMP_IMAGE_CARACTERES)}). Réduisez ses dimensions, ou ` +
          `exportez-la en JPEG plutôt qu'en PNG.`,
      }
    }
  }

  // 3. Plafond de la SOMME des entrantes de la clé.
  const total = entrantes.reduce((s, i) => s + i.valeur.length, 0)
  if (total > PLAFOND_IMAGES_CLE_CARACTERES) {
    return {
      ok: false,
      erreur:
        `Images trop lourdes pour la clé « ${cle} » : ${total} caractères au total ` +
        `(${formaterKo(total)}) sur ${entrantes.length} image(s) ajoutée(s) ou modifiée(s), ` +
        `plafond ${PLAFOND_IMAGES_CLE_CARACTERES} (${formaterKo(PLAFOND_IMAGES_CLE_CARACTERES)}).`,
    }
  }

  // 4. Plafond du total STOCKÉ APRÈS écriture — la seule règle qui borne ce que la base
  //    finit par porter.
  //
  // ⛔ **Les règles 1 à 3 ne bornent qu'UNE écriture, donc elles ne bornaient rien.** Sept
  //    enregistrements successifs ajoutant chacun une image de 399 000 caractères passent
  //    tous les trois contrôles (sous le plafond de champ, et seuls les 399 000 du jour sont
  //    « entrants » puisque les précédents sont devenus hérités) : la clé atteint ~2,8 Mo
  //    sans qu'aucun verdict ne rougisse. Le module se présente pourtant comme la GARANTIE
  //    SERVEUR contre un appelant qui n'est pas l'écran livré. Relevé en revue adverse le
  //    2026-09-13.
  //
  // ⚠️ **La condition d'AUGMENTATION est ce qui garde AC8 vrai**, et elle n'est pas
  //    négociable : sur une instance non encore migrée, le total stocké dépasse DÉJÀ le
  //    plafond (922 052 caractères mesurés sur `editorial`). Un plafond absolu y fermerait
  //    l'écran à vie — « plus aucun enregistrement ne passe, pour une valeur que l'admin n'a
  //    pas saisie ». En ne refusant que ce qui AGGRAVE, on laisse passer le re-post à
  //    l'identique, le réordonnancement, et tout allègement — y compris celui de la
  //    migration, qui doit pouvoir réparer une clé hors plafond.
  const totalStocke = imagesEnLigne(valeurStockee, cle).reduce((s, i) => s + i.valeur.length, 0)
  const totalApres = candidates.reduce((s, i) => s + i.valeur.length, 0)
  if (totalApres > PLAFOND_IMAGES_CLE_CARACTERES && totalApres > totalStocke) {
    return {
      ok: false,
      erreur:
        `Images trop lourdes pour la clé « ${cle} » : ${totalApres} caractères au total ` +
        `(${formaterKo(totalApres)}) sur ${candidates.length} image(s) après enregistrement, ` +
        `plafond ${PLAFOND_IMAGES_CLE_CARACTERES} (${formaterKo(PLAFOND_IMAGES_CLE_CARACTERES)}). ` +
        `Supprimez ou allégez une image avant d’en ajouter une autre.`,
    }
  }

  return { ok: true }
}
