// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Borne des SVG acceptés dans `admin_config` (story `backlog-images-admin-config`, D5/AC6).
 *
 * ## Pourquoi cette borne existe — et ce qu'elle ne prétend PAS
 *
 * D4 décide que le logo (et le favicon) n'est **jamais rastérisé** : un SVG entre TEL QUEL.
 * C'est le bon choix produit — le rastériser lui ferait perdre sa netteté, sa transparence,
 * et lui ferait GAGNER du poids. Mais un SVG est du XML : il peut porter `<script>`,
 * `<foreignObject>`, des gestionnaires d'événements. D5 exige donc de borner la voie que D4
 * ouvre, « sinon la story aura documenté et normalisé un trou qu'elle a trouvé ».
 *
 * ⚠️ **CE QUE LA MESURE DIT, ET QUI NUANCE LA PRÉMISSE DE D5** (relevé le 2026-09-13, en
 * lisant les sites de rendu, pas en supposant) : aujourd'hui **aucun de ces scripts ne peut
 * s'exécuter**, et il faut l'écrire pour que personne ne sur-vende cette garde ni ne la
 * retire en croyant fermer une faille béante. Les quatre surfaces qui rendent ces valeurs le
 * font toutes en mode **statique sûr**, où le navigateur désactive scripts ET références
 * externes du SVG :
 *   • `AxeBanner.tsx`, `AdminSidebar.tsx`, `IdentitePageClient.tsx` → `<img src={…}>` ;
 *   • `layout.tsx` / `especes/page.tsx` → `metadata.icons` ⇒ `<link rel="icon">`.
 * Aucun `dangerouslySetInnerHTML`, aucun `<object>`, aucun `<embed>`, aucune route qui
 * servirait le SVG avec `Content-Type: image/svg+xml` sur l'origine du site.
 *
 * ⇒ **La borne est donc PRÉVENTIVE, et c'est sa vraie valeur.** Elle protège du jour où un
 * cinquième site de rendu inlinera le SVG (pour le colorier par CSS, cas très demandé sur un
 * logo), ou d'une route qui le servirait depuis l'origine du site : ce jour-là, une charge
 * déjà stockée deviendrait vivante, et personne ne referait le lien avec un téléversement
 * d'il y a six mois. ⛔ Ne pas retirer cette garde au motif que « `<img>` est sûr » : c'est
 * l'entrée qu'on borne, précisément parce qu'on ne contrôle pas le futur point de sortie.
 *
 * ## Refus, pas assainissement — et pourquoi
 *
 * D5 laisse le choix (« assainissement à l'écriture, ou refus »). C'est **refus**, pour une
 * raison qui n'est pas du confort : assainir demande un DOM XML dans le chemin d'écriture
 * (donc côté serveur), et un assainisseur qui se trompe rend un fichier **silencieusement
 * amputé** que l'admin croira intact. Un refus est bruyant, il nomme la construction trouvée,
 * et il laisse l'admin corriger son fichier. Même doctrine que `max_zoom` : *« hors bornes =
 * rejeté à l'ÉCRITURE, jamais de clamp silencieux »*.
 *
 * ## Portée honnête du scan
 *
 * ⚠️ C'est une **liste noire sur le texte**, pas un parseur XML. Elle est donc
 * **conservatrice** (un faux positif refuse un fichier légitime, l'admin l'apprend) et
 * **bornée** (elle ne voit que les SVG **en ligne**, base64 — la seule forme que produit le
 * téléversement ; un `https://…/logo.svg` n'est pas inspectable ici). Les deux limites sont
 * assumées et documentées, pas découvertes plus tard.
 *
 * ⚠️ Le décodage base64 rend du latin-1, pas de l'UTF-8 — et **c'est suffisant** : tous les
 * motifs cherchés sont en ASCII, et l'ASCII s'encode à l'identique en UTF-8. Une séquence
 * multi-octets ne peut donc pas fabriquer un `<script` par accident.
 *
 * ## Qui applique cette garde — l'inventaire EXACT, vérifié
 *
 * ⛔ **Ce n'est PAS `adminSchemas.ts`.** L'en-tête l'affirmait (« consommé par le schéma
 * d'écriture Zod, la porte autoritaire ») et c'était faux : aucun `refine` n'y appelle ce
 * module. Relevé en revue adverse le 2026-09-13 — la faute n'était pas un trou (il y a bien
 * une porte serveur), mais une doc qui envoie le prochain lecteur chercher au mauvais
 * endroit, et lui laisse croire à une couverture qu'il n'a pas.
 *
 * Les consommateurs réels, tous vérifiés :
 *   • **porte serveur** — `verifierImagesEntrantes` (`adminImageBudget.ts`), appelée par
 *     `saveAdminSection`. C'est **elle** qui refuse à l'écriture ;
 *   • **retour immédiat** — les deux écrans admin, avant l'aller-retour réseau ;
 *   • **signalement** — `adminImageMigration.ts`, sur les valeurs déjà en base.
 *
 * ⚠️ **Ce que cette localisation implique, et qu'un `refine` de schéma n'impliquerait pas** :
 * la garde hérite du **droit d'antériorité** du budget (une valeur déjà en base n'est pas
 * re-jugée — choix assumé, cf. l'en-tête d'`adminImageBudget.ts`), et elle ne couvre **pas**
 * les écritures *path-scopées* (`saveFicheFeatureFlags`, `saveEspecesFeatureFlags`,
 * `saveKpiPlacementSurface`) qui court-circuitent `saveAdminSection`. Aucune ne transporte
 * d'image aujourd'hui — vérifié — donc le trou est théorique ; mais le prochain écrivain
 * path-scopé qui en transporterait une n'hériterait de rien, et il faut qu'il le lise ici.
 *
 * Module **PUR** (aucun `pool`, aucun DOM, aucun React).
 */


/**
 * Constructions refusées. `libelle` est montré à l'admin : il doit nommer ce qui a été
 * trouvé, jamais « fichier invalide ».
 *
 * ⚠️ Chaque motif de balise tolère un **préfixe de namespace** (`<svg:script>`) et des
 * espaces (`< script`) : les oublier laisse passer l'évasion la plus connue.
 */
export const CONSTRUCTIONS_SVG_INTERDITES: ReadonlyArray<{
  libelle: string
  motif: RegExp
}> = [
  { libelle: '<script>', motif: /<\s*(?:[a-z0-9_.-]+:)?script\b/ },
  { libelle: '<foreignObject>', motif: /<\s*(?:[a-z0-9_.-]+:)?foreignobject\b/ },
  { libelle: '<iframe>', motif: /<\s*(?:[a-z0-9_.-]+:)?iframe\b/ },
  { libelle: '<embed>', motif: /<\s*(?:[a-z0-9_.-]+:)?embed\b/ },
  { libelle: '<object>', motif: /<\s*(?:[a-z0-9_.-]+:)?object\b/ },
  // Élément gestionnaire d'événement de SVG Tiny 1.2 — rarement connu, tout aussi exécutable.
  { libelle: '<handler>', motif: /<\s*(?:[a-z0-9_.-]+:)?handler\b/ },
  // Gestionnaire d'événement en attribut (`onload=`, `onclick=`…). Aucun attribut de
  // présentation SVG légitime ne commence par « on » : le faux positif est improbable.
  //
  // ⛔ **Le séparateur d'attributs n'est PAS que l'espace, et s'en tenir à `\s` laissait
  //    passer l'évasion la plus courante** : `<svg xmlns="x"/onload="alert(1)">`. Un
  //    analyseur HTML traite `/` comme un séparateur d'attributs et exécute le gestionnaire
  //    — relevé en revue adverse le 2026-09-13, reproduit, et le cas de test d'origine ne
  //    pouvait pas le voir puisqu'il n'essayait que la forme précédée d'une espace.
  { libelle: 'un gestionnaire d’événement (attribut on…=)', motif: /[\s/]on[a-z]+\s*=/ },
  { libelle: 'une URL javascript:', motif: /javascript\s*:/ },
  // ⛔ **Le scan lit le XML BRUT, il ne décode aucune entité** — donc `&#106;avascript:`
  //    (un `j` écrit en référence numérique) traversait la ligne précédente intacte, alors
  //    que tout analyseur XML/HTML la décode et rend l'URL exécutable. Relevé en revue
  //    adverse le 2026-09-13, reproduit. Même famille que `<!ENTITY`, refusé juste en
  //    dessous : plutôt qu'un décodeur d'entités dans le chemin d'écriture, on refuse le
  //    véhicule.
  //
  // ⚠️ **Les CINQ entités prédéfinies de XML restent autorisées, et c'est délibéré** :
  //    `&amp;` `&lt;` `&gt;` `&quot;` `&apos;` sortent de tout exportateur (Inkscape,
  //    Illustrator) dès qu'un titre ou une métadonnée porte une esperluette. Les refuser
  //    ferait rejeter des logos parfaitement légitimes — un faux positif de masse, là où
  //    la référence NUMÉRIQUE (`&#106;` / `&#x6a;`) et l'entité nommée CUSTOM n'ont aucun
  //    usage dans un logo et sont le véhicule réel de l'obfuscation.
  {
    libelle: 'une référence d’entité XML (&#…; ou &nom;)',
    // ⚠️ `#x?` — la forme HEXADÉCIMALE (`&#x6a;`) est la plus courante des deux dans les
    //    charges d'obfuscation, et une classe `[0-9a-f]` sans le `x` la laissait passer
    //    (attrapé en vérifiant le correctif lui-même, pas en le relisant).
    motif: /&(?:#x?[0-9a-f]+|(?!(?:amp|lt|gt|quot|apos);)[a-z][a-z0-9]*);/,
  },
  // Déclaration d'entité : XXE et « billion laughs ». Un SVG de logo n'en a aucun besoin.
  { libelle: 'une déclaration d’entité XML (<!ENTITY)', motif: /<!\s*entity\b/ },
]

/**
 * La valeur est-elle un SVG **en ligne** (donc inspectable) ?
 *
 * ⚠️ **Le test porte sur le TYPE MIME, pas sur une chaîne littérale**, et la nuance a un
 * coût mesuré : une valeur posée hors UI (psql, seed, import d'un autre tenant) sous la forme
 * `data:image/svg+xml;charset=utf-8;base64,…` n'était pas reconnue, donc ni inspectée par la
 * garde, ni protégée de la rastérisation par la migration — qui remplaçait alors le logo
 * vectoriel du tenant par un JPEG à fond noir, journalisé comme une recompression ordinaire.
 * C'est l'interdit explicite de D4, exécuté par le script qui la cite. Relevé en revue
 * adverse le 2026-09-13.
 *
 * ⚠️ `IMAGE_VALUE_RE` n'accepte aujourd'hui que la forme sans paramètre : cette tolérance ne
 * relâche donc RIEN à l'entrée, elle élargit ce que l'on sait RECONNAÎTRE de l'existant.
 */
export function estSvgEnLigne(valeur: string): boolean {
  return /^data:image\/svg\+xml[;,]/i.test(valeur)
}

function decoderBase64(b64: string): string | null {
  try {
    if (typeof atob === 'function') return atob(b64)
    // Repli Node ancien — `binary` est bien du latin-1, cf. note de portée ci-dessus.
    return Buffer.from(b64, 'base64').toString('binary')
  } catch {
    return null
  }
}

/**
 * Texte XML d'un SVG en ligne, ou `null` si la valeur n'en est pas un / est indécodable.
 *
 * ⚠️ Un base64 **indécodable** rend `null`, donc « pas de SVG à inspecter », donc AUCUN refus
 * ici. Ce n'est pas un trou : une telle valeur est déjà refusée en amont par `IMAGE_VALUE_RE`
 * (alphabet base64 strict). Faire du refus la valeur de repli ici rendrait ce module
 * responsable d'une validation qui n'est pas la sienne, et produirait un message d'erreur
 * faux (« votre SVG contient un script ») sur un fichier tronqué.
 */
export function texteSvgEnLigne(valeur: string): string | null {
  if (!estSvgEnLigne(valeur)) return null
  // ⚠️ Le découpage suit la VIRGULE, pas la longueur d'un préfixe figé : depuis
  // qu'`estSvgEnLigne` reconnaît les en-têtes portant un paramètre
  // (`;charset=utf-8;base64,`), un `slice` de longueur constante amputerait la charge et
  // rendrait le SVG indécodable — donc, silencieusement, NON inspecté.
  const separateur = valeur.indexOf(',')
  if (separateur === -1) return null
  const entete = valeur.slice(0, separateur)
  // Une charge non base64 (`data:image/svg+xml,%3Csvg…`) n'est pas du ressort de ce
  // décodeur : `IMAGE_VALUE_RE` la refuse déjà à l'entrée.
  if (!/;base64$/i.test(entete)) return null
  return decoderBase64(valeur.slice(separateur + 1))
}

/**
 * Nom de la construction interdite trouvée, ou `null`. Sur plusieurs, rend la **première**
 * de l'ordre déclaré : le message doit être court et actionnable, pas exhaustif.
 */
export function constructionSvgInterdite(valeur: string): string | null {
  const texte = texteSvgEnLigne(valeur)
  if (texte === null) return null
  const bas = texte.toLowerCase()
  for (const { libelle, motif } of CONSTRUCTIONS_SVG_INTERDITES) {
    if (motif.test(bas)) return libelle
  }
  return null
}

/** `true` si la valeur est acceptable — forme attendue par un `refine` Zod. */
export function svgAcceptable(valeur: string): boolean {
  return constructionSvgInterdite(valeur) === null
}

/**
 * Message destiné à l'admin, ou `null` si la valeur passe. Nomme la construction trouvée :
 * un « fichier invalide » sans cause envoie l'admin réessayer le même fichier.
 */
export function refusSvgDangereux(valeur: string): string | null {
  const trouve = constructionSvgInterdite(valeur)
  if (!trouve) return null
  return `SVG refusé : il contient ${trouve}. Exportez-le sans script ni élément interactif.`
}
