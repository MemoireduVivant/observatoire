// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-9-charge-degradee` (BAS-9) — **le refus devient PARTIEL.**
 *
 * ⛔ **Ce que ces tests protègent, en une phrase** : un prospect qui a réglé dix choses et dont
 * l'une est une image de 336 Ko doit repartir avec un lien portant les neuf autres, **et savoir
 * laquelle manque**. Jusqu'au 2026-09-12 il repartait avec rien, pour un seul champ touché dans
 * `/admin/editorial` — y compris pour la couleur réglée trois écrans plus tôt.
 *
 * ⚠️ **Tous les fixtures de poids passent par `imageEnLigneIncompressible` /
 * `texteIncompressible`** (AC13). `'A'.repeat(20_000)` fond à une trentaine d'octets depuis que
 * la charge est compressée : le piège a déjà mordu une fois, et il rend l'AC vert **sans rien
 * prouver**.
 */
import { describe, it, expect } from 'vitest'
import {
  construireChargePreview,
  champsImageAmputables,
  BUDGET_PARAM_URL,
  CIBLE_RETRAIT_PARAM_URL,
  SEUIL_ALERTE_PARAM_URL,
  LIBELLE_SECTION,
} from '@/lib/previewCharge'
import { previewAdminConfigSchema } from '@/lib/adminSchemas'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { sanitizePreviewParam, PREVIEW_MAX_LENGTH } from '@/lib/previewTransport'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { imageEnLigneIncompressible, texteIncompressible } from '@/test/donneesIncompressibles'
import {
  entreesMesureesBas9,
  TEXTE_ACCUEIL_MESURE,
  TITRE_ACCUEIL_MESURE,
} from '@/test/configMesureeBas9'
import { clesPortables } from '@/test/entreesPrevisualisables'
import { z } from 'zod'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

/**
 * ⛔ **La cible ATTENDUE, dérivée du budget et NON de la constante testée.**
 *
 * Relevé le 2026-09-12, en exécutant la sonde de mutation : asserter
 * `longueur <= CIBLE_RETRAIT_PARAM_URL` est **tautologique** — remplacer la constante par
 * `BUDGET_PARAM_URL` déplace l'assertion en même temps que le code, et la sonde reste **verte**
 * (elle n'était attrapée que par un autre test, et pour la mauvaise raison). Un test qui lit le
 * symbole qu'il surveille ne surveille rien.
 */
const CIBLE_ATTENDUE = 0.85 * BUDGET_PARAM_URL
const entrees = (o: Record<string, unknown>) => new Map(Object.entries(o))

/** L'image qui a motivé la story, à l'échelle : 336,6 Ko, incompressible. */
const IMAGE_LOURDE = imageEnLigneIncompressible(344_000)
/** L'image LÉGÈRE mesurée sur l'instance : le SVG de 2,0 Ko qui doit voyager (AC3). */
const IMAGE_LEGERE = imageEnLigneIncompressible(1_500, 0x3c7f119)

const editorialAvecImages = (image: string) => ({
  legal: 'Mentions légales',
  footer: 'Pied de page',
  welcome: TEXTE_ACCUEIL_MESURE,
  welcome_title: TITRE_ACCUEIL_MESURE,
  welcome_image: image,
  popups: [{ content: 'Un mot d’accueil', surfaces: ['territoire'], image }],
})

const logoAvec = (data: string) => ({ ...DEFAULT_ADMIN_CONFIG.logo, data, alt: 'Logo', href: '/' })

/**
 * Une section de poids RÉGLABLE et **sans image** — le seul moyen d'atteindre la boucle de poids
 * décroissant, qui ne s'exécute jamais sur une section porteuse d'image (elle est déjà partie).
 * `filtersConfigSchema` accepte un `label` de longueur libre, et **trois clés sœurs** le
 * partagent : `filters_config`, `filters_config_arbre`, `filters_config_fiche`.
 */
const filtresDePoids = (caracteres: number, graine = 1) => [
  { key: 'k', label: texteIncompressible(caracteres, graine), enabled: true, order: 1 },
]

/**
 * Trois sections de poids VOISIN et de contenu DISTINCT, calibrées le 2026-09-12 sur la chaîne
 * d'encodage réelle : **8 870 caractères au total**, **5 926 après le premier retrait** (donc dans
 * la bande (5 100 · 6 000] que la sonde de mutation exige), **2 980 après le second**.
 *
 * ⛔ **Trois GRAINES distinctes, et c'est la condition de validité du fixture** : à graine égale,
 * les trois libellés sont préfixes l'un de l'autre, `deflate` les déduplique, et les trois pèsent
 * 2 908 à elles trois. La boucle ne s'enclenchait alors jamais — mesuré, première version.
 */
const TROIS_SECTIONS_VOISINES = {
  filters_config: filtresDePoids(2_780, 1),
  filters_config_arbre: filtresDePoids(2_720, 2),
  filters_config_fiche: filtresDePoids(2_660, 3),
}

describe('BAS-9 / AC1 — `editorial` voyage AMPUTÉ, et ses textes sont intacts', () => {
  it('une charge portant les deux champs image produit un lien', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme, editorial: editorialAvecImages(IMAGE_LOURDE) }),
      ORIGINE
    )
    expect(charge.url).not.toBeNull()
    expect(charge.retenues).toEqual(['theme', 'editorial'])
  })

  it('⛔ `legal`, `footer`, `welcome` et `welcome_title` survivent — seules les images partent', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(IMAGE_LOURDE) }),
      ORIGINE
    )
    const relu = parsePreviewParam(charge.param) as { editorial?: Record<string, unknown> }
    expect(relu.editorial).toEqual({
      legal: 'Mentions légales',
      footer: 'Pied de page',
      welcome: TEXTE_ACCUEIL_MESURE,
      welcome_title: TITRE_ACCUEIL_MESURE,
    })
  })

  /**
   * ⛔ **SONDE DE MUTATION (T8b) — l'amputation passe AVANT le poids.**
   *
   * Inverser les deux étapes (« retirer la section la plus lourde » d'abord) laisse la suite
   * VERTE sur la longueur du lien : on repasse sous le budget, un lien est produit. Ce qui rougit
   * ici, et nulle part ailleurs, c'est que `editorial` aurait disparu **en entier** — le
   * prospect perdrait le texte qu'il vient d'écrire en même temps que l'image qu'il n'a pas
   * choisie. La promesse n'est pas « un lien est produit », c'est « le texte survit ».
   */
  it('⛔ `editorial` n’est JAMAIS retiré en entier quand son amputation suffit', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(IMAGE_LOURDE) }),
      ORIGINE
    )
    expect(charge.retenues).toContain('editorial')
    expect(charge.retirees.map((r) => r.cle)).not.toContain('editorial')
    expect(charge.retirees.map((r) => r.cle).sort()).toEqual([
      'editorial.popups',
      'editorial.welcome_image',
    ])
  })
})

describe('BAS-9 / AC2 — les clés dont la valeur EST une image sont retirées, le lien survit', () => {
  it('`logo` porteur d’une image en ligne part, le reste voyage', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme, logo: logoAvec(IMAGE_LOURDE) }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme'])
    expect(parsePreviewParam(charge.param)).toEqual({ theme: DEFAULT_ADMIN_CONFIG.theme })
  })

  it('`favicon` et `og_image` porteurs d’une image partent en ENTIER (leur image est leur seul champ)', async () => {
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        favicon: { data: IMAGE_LOURDE },
        og_image: { data: IMAGE_LEGERE },
      }),
      ORIGINE
    )
    // ⛔ Jamais un `favicon: {}` émis : le merge du preview est shallow au niveau de la clé, donc
    // une section vidée ÉTEINDRAIT l'icône du tenant au lieu de la laisser telle quelle.
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.retirees.map((r) => r.cle).sort()).toEqual(['favicon', 'og_image'])
    expect(parsePreviewParam(charge.param)).toEqual({ theme: DEFAULT_ADMIN_CONFIG.theme })
  })

  /**
   * ⚠️ L'écart assumé avec la lettre d'AC14, prouvé par comportement. Sur l'instance de
   * démonstration les deux clés valent `{"data":""}` : elles ne portent AUCUNE image et pèsent
   * 38 caractères. Les retirer produirait l'aveu « l'icône d'onglet : trop lourd pour le lien »,
   * faux sur la cause — et effacerait un réglage réel (l'admin a peut-être voulu l'effacer).
   */
  it('⛔ une clé image VIDE n’est ni retirée ni avouée : on ne mentirait pas sur 38 caractères', async () => {
    const charge = await construireChargePreview(
      entrees({
        editorial: editorialAvecImages(IMAGE_LOURDE),
        favicon: { data: '' },
        og_image: { data: '' },
      }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['editorial', 'favicon', 'og_image'])
    expect(charge.retirees.map((r) => r.cle)).not.toContain('favicon')
    expect(charge.retirees.map((r) => r.cle)).not.toContain('og_image')
  })

  it('une image servie par URL ou par CHEMIN n’est pas une image en ligne — elle voyage', async () => {
    // `IMAGE_VALUE_RE` accepte trois formes ; seule la data-URL pèse. Un logo en `/logo.png`
    // fait dix caractères : le retirer serait retirer le réglage le plus démonstratif pour rien.
    const charge = await construireChargePreview(
      entrees({
        editorial: editorialAvecImages(IMAGE_LOURDE),
        logo: logoAvec('/logo.png'),
      }),
      ORIGINE
    )
    expect(charge.retenues).toContain('logo')
    const relu = parsePreviewParam(charge.param) as { logo?: { data?: string } }
    expect(relu.logo?.data).toBe('/logo.png')
  })
})

describe('BAS-9 / AC3 — ⛔ AC NÉGATIF : une charge qui TIENT n’est pas amputée', () => {
  it('le SVG de 2,0 Ko mesuré sur l’instance voyage, image comprise', async () => {
    const charge = await construireChargePreview(entrees({ logo: logoAvec(IMAGE_LEGERE) }), ORIGINE)
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL)
    expect(charge.retirees).toEqual([])
    const relu = parsePreviewParam(charge.param) as { logo?: { data?: string } }
    expect(relu.logo?.data, 'l’image est là, entière').toBe(IMAGE_LEGERE)
  })

  it('`editorial` garde son image tant que le budget tient', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(imageEnLigneIncompressible(800)) }),
      ORIGINE
    )
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL)
    expect(charge.retirees).toEqual([])
    const relu = parsePreviewParam(charge.param) as { editorial?: Record<string, unknown> }
    expect(relu.editorial).toHaveProperty('welcome_image')
    expect(relu.editorial).toHaveProperty('popups')
  })
})

describe('BAS-9 / AC4 & AC5 — trois causes, trois raisons, aucune confusion', () => {
  it('tout retrait de poids porte la raison `trop-lourde` et un libellé PRODUIT', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(IMAGE_LOURDE), logo: logoAvec(IMAGE_LOURDE) }),
      ORIGINE
    )
    const poids = charge.retirees.filter((r) => r.raison === 'trop-lourde')
    expect(poids).toHaveLength(3)
    for (const retrait of poids) {
      // ⛔ SONDE DE MUTATION (T8c) : un retrait non nommé — ou nommé par son chemin technique —
      // rougit ici. Le libellé ne doit JAMAIS être l'identifiant.
      expect(retrait.libelle).not.toBe(retrait.cle)
      expect(retrait.libelle).not.toMatch(/[._]/)
    }
    expect(poids.map((r) => r.libelle).sort()).toEqual(
      [
        LIBELLE_SECTION['editorial.welcome_image'],
        LIBELLE_SECTION['editorial.popups'],
        LIBELLE_SECTION.logo,
      ].sort()
    )
  })

  it('⛔ AC NÉGATIF : les TROIS causes coexistent sans se mélanger dans une même charge', async () => {
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        // hors périmètre par décision (`provenance` : `app_mode` est portable depuis
        // backlog-admin-04a, `perimetre_regnes` depuis backlog-admin-04b)
        provenance: { source: 'GBIF' },
        seo: { title: 'x' }, // incomplet ⇒ refusé par le schéma
        logo: logoAvec(IMAGE_LOURDE), // trop lourd
      }),
      ORIGINE
    )
    expect(Object.fromEntries(charge.retirees.map((r) => [r.cle, r.raison]))).toEqual({
      provenance: 'hors-perimetre',
      seo: 'refusee-par-le-schema',
      logo: 'trop-lourde',
    })
  })
})

describe('BAS-9 / AC6 — la boucle de poids ne s’enclenche QUE si l’on dépasse encore', () => {
  it('quand l’amputation suffit, AUCUNE autre section n’est retirée', async () => {
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        stats_config: DEFAULT_ADMIN_CONFIG.stats_config,
        visu_config: DEFAULT_ADMIN_CONFIG.visu_config,
        editorial: editorialAvecImages(IMAGE_LOURDE),
      }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme', 'stats_config', 'visu_config', 'editorial'])
    expect(charge.retirees.every((r) => r.cle.startsWith('editorial.'))).toBe(true)
  })

  /**
   * ⛔ **SONDE DE MUTATION (T8a) — la boucle vise 85 %, pas le budget.**
   *
   * Trois sections sans image, de poids voisin : retirer la plus lourde laisse la charge entre
   * 5 100 et 6 000. Une boucle qui viserait `BUDGET_PARAM_URL` s'arrêterait **là**, et produirait
   * un lien dont la validité dépend de la chance — la marge de 16 caractères mesurée le
   * 2026-09-12 n'est pas une marge, c'est une coïncidence de configuration.
   */
  it('⛔ la boucle descend jusqu’à 85 % du budget, jamais jusqu’au budget', async () => {
    const charge = await construireChargePreview(
      entrees(TROIS_SECTIONS_VOISINES),
      ORIGINE
    )
    expect(charge.url, 'un lien est bien produit').not.toBeNull()
    expect(charge.retirees.some((r) => r.raison === 'trop-lourde')).toBe(true)
    expect(charge.longueur).toBeLessThanOrEqual(CIBLE_ATTENDUE)
  })

  it('la plus lourde part la PREMIÈRE (une boucle qui retire la plus légère perdrait tout)', async () => {
    const charge = await construireChargePreview(
      entrees(TROIS_SECTIONS_VOISINES),
      ORIGINE
    )
    expect(charge.retirees[0].cle).toBe('filters_config')
  })

  /**
   * ⛔ **AJOUTÉ le 2026-09-12 par la revue adverse : l'AC6 n'était PAS couvert.**
   *
   * Le cas voisin (« une charge SOUS le budget mais au-dessus de la cible ») part d'une charge de
   * 5 438 caractères : elle ne franchit jamais le `if (longueur > BUDGET_PARAM_URL)` externe, donc
   * elle ne teste que la porte d'entrée de la cascade — déjà couverte par AC3. Sonde exécutée :
   * remplacer la condition d'entrée de l'étape 3 par `longueur > CIBLE_RETRAIT_PARAM_URL`
   * laissait **112 tests verts** sur les cinq fichiers preview.
   *
   * ⇒ Il faut une charge qui **entre** dans la cascade (le logo la porte au-dessus du budget),
   * puis qui en **ressorte dans la bande (5 100 · 6 000]** après le retrait de l'image. Calibré le
   * 2026-09-12 : 5 212 caractères, soit 87 % du budget. Sous la mutation, `filters_config` — une
   * section qui tenait — est jetée en silence.
   */
  it('⛔ après le retrait de l’image, une charge dans la bande (85 % · 100 %] est gardée INTACTE', async () => {
    const charge = await construireChargePreview(
      entrees({
        logo: logoAvec(IMAGE_LOURDE),
        filters_config: filtresDePoids(3_400, 21),
        filters_config_arbre: filtresDePoids(1_300, 22),
      }),
      ORIGINE
    )
    expect(charge.url).not.toBeNull()
    // La charge est dans la bande : au-dessus de la cible de la boucle, sous le budget.
    expect(charge.longueur).toBeGreaterThan(CIBLE_ATTENDUE)
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL)
    // ⛔ Et AUCUNE des deux sections n'a été sacrifiée pour rejoindre les 85 %.
    expect(charge.retenues).toEqual(['filters_config', 'filters_config_arbre'])
    expect(charge.retirees.map((r) => r.cle)).toEqual(['logo'])
  })

  it('⚠️ une charge SOUS le budget mais au-dessus de la cible est produite telle quelle (D4)', async () => {
    // ⛔ La marge borne la BOUCLE, jamais le REFUS : on ne retire rien qui tienne dans le budget.
    const charge = await construireChargePreview(
      entrees({ filters_config: filtresDePoids(5_000) }),
      ORIGINE
    )
    expect(charge.longueur).toBeGreaterThan(CIBLE_ATTENDUE)
    expect(charge.longueur).toBeLessThanOrEqual(BUDGET_PARAM_URL)
    expect(charge.retirees).toEqual([])
    expect(charge.url).not.toBeNull()
  })
})

describe('BAS-9 / AC6 — les deux seuils sont VERROUILLÉS à leur valeur', () => {
  // ⚠️ Le pendant du test « `BUDGET_PARAM_URL` vaut toujours 6 000 » (BAS-6) : un seuil qui
  // dérive sans qu'on le sache rend tous les tests de bande ci-dessus muets.
  it('la cible de retrait vaut 85 % du budget, le seuil d’alerte 75 %', () => {
    expect(CIBLE_RETRAIT_PARAM_URL).toBe(5_100)
    expect(SEUIL_ALERTE_PARAM_URL).toBe(4_500)
    expect(CIBLE_RETRAIT_PARAM_URL).toBeLessThan(BUDGET_PARAM_URL)
  })
})

describe('BAS-9 / AC7 — la branche terminale du refus est CONSERVÉE', () => {
  it('une seule section non amputable qui dépasse à elle seule ⇒ aucun lien, et elle est nommée', async () => {
    // `editorial.welcome` est un champ REQUIS : aucune amputation possible, aucune image à
    // retirer. C'est le cas réel d'un visiteur qui colle 500 Ko de texte.
    const charge = await construireChargePreview(
      entrees({
        editorial: {
          legal: '',
          footer: '',
          welcome: texteIncompressible(19_000),
        },
      }),
      ORIGINE
    )
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    expect(charge.longueur).toBeGreaterThan(BUDGET_PARAM_URL)
    expect(charge.tropLourde?.cle).toBe('editorial')
    expect(charge.tropLourde?.libelle).toBe(LIBELLE_SECTION.editorial)
  })

  it('la boucle laisse le dernier survivant plutôt que de tout jeter', async () => {
    const charge = await construireChargePreview(
      entrees({
        filters_config: filtresDePoids(19_000), // dépasse à elle seule
        theme: DEFAULT_ADMIN_CONFIG.theme,
      }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['theme'])
    expect(charge.url).not.toBeNull()
  })
})

describe('BAS-9 / AC8 — ⛔ AC NÉGATIF : le lien produit est un encodage COMPLET et valide', () => {
  it('décodé, il est accepté par `previewAdminConfigSchema` — jamais une chaîne tronquée', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    const relu = parsePreviewParam(charge.param)
    expect(relu).not.toBeNull()
    // ⛔ `.strict()` : une seule clé ou un seul champ mal formé rejetterait le lien EN BLOC, sans
    // une ligne de log — le prospect cliquerait « Voir le résultat » et rien ne changerait.
    expect(previewAdminConfigSchema.safeParse(relu).success).toBe(true)
  })

  /**
   * ⚠️ **Le dernier maillon, et le seul que le schéma ne voit pas** : le paramètre passe d'abord
   * par `sanitizePreviewParam`, **en EDGE, avant tout décodage** — longueur bornée et alphabet
   * base64 strict. Un lien produit par la cascade qu'il refuserait serait rejeté au transport,
   * sans une ligne de log, et la page se rendrait simplement non prévisualisée.
   */
  it('⛔ le lien produit franchit le sanitizer EDGE (alphabet et longueur)', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    expect(sanitizePreviewParam(charge.param)).toBe(charge.param)
    expect((charge.param as string).length).toBeLessThan(PREVIEW_MAX_LENGTH)
  })

  it('le paramètre est un base64 entier : re-décodable octet par octet', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(IMAGE_LOURDE) }),
      ORIGINE
    )
    expect(() => atob(charge.param as string)).not.toThrow()
    expect(new URL(charge.url as string).searchParams.get('preview')).toBe(charge.param)
  })
})

describe('BAS-9 / AC9 & AC10 — la jauge, et la section qui la remplit', () => {
  it('la longueur est rendue dès qu’un lien existe, même très en dessous du budget', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }),
      ORIGINE
    )
    expect(charge.longueur).toBeGreaterThan(0)
    expect(charge.longueur).toBeLessThan(SEUIL_ALERTE_PARAM_URL)
  })

  it('sous le seuil d’alerte, la plus lourde n’est PAS calculée (autant de compressions que de clés)', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }),
      ORIGINE
    )
    expect(charge.sectionLaPlusLourde).toBeNull()
  })

  it('au-delà du seuil, la section la plus lourde est NOMMÉE et mesurée', async () => {
    const charge = await construireChargePreview(
      entrees({
        theme: DEFAULT_ADMIN_CONFIG.theme,
        filters_config: filtresDePoids(4_200),
      }),
      ORIGINE
    )
    expect(charge.longueur).toBeGreaterThan(SEUIL_ALERTE_PARAM_URL)
    expect(charge.sectionLaPlusLourde?.cle).toBe('filters_config')
    expect(charge.sectionLaPlusLourde?.libelle).toBe(LIBELLE_SECTION.filters_config)
    expect(charge.sectionLaPlusLourde?.longueur).toBeGreaterThan(0)
  })

  it('⚠️ `sectionLaPlusLourde` et `tropLourde` ne sont JAMAIS remplies ensemble', async () => {
    // L'une décrit un lien qui marche, l'autre un refus : les confondre produirait « ce lien
    // emporte 3 réglages » sous deux boutons désactivés.
    const refus = await construireChargePreview(
      entrees({ editorial: { legal: '', footer: '', welcome: texteIncompressible(19_000) } }),
      ORIGINE
    )
    expect(refus.tropLourde).not.toBeNull()
    expect(refus.sectionLaPlusLourde).toBeNull()
  })
})

describe('BAS-9 / AC11 — ⛔ les champs amputables sont DÉRIVÉS du schéma, jamais listés', () => {
  const IMAGE = 'data:image/png;base64,AAAA'

  it('un champ image OPTIONNEL est amputable', () => {
    const forme = z.object({ texte: z.string(), img: z.string().optional() })
    expect(champsImageAmputables(forme, { texte: 'x', img: IMAGE })).toEqual(['img'])
  })

  /**
   * ⛔ **La preuve par COMPORTEMENT exigée par l'AC11** : le même champ, la même valeur, rendu
   * REQUIS dans le schéma — et il cesse d'être amputable **sans qu'aucune liste n'ait été
   * touchée**, parce qu'il n'en existe aucune.
   */
  it('⛔ le même champ rendu REQUIS cesse d’être amputable, sans toucher aucune liste', () => {
    const forme = z.object({ texte: z.string(), img: z.string() })
    expect(champsImageAmputables(forme, { texte: 'x', img: IMAGE })).toEqual([])
  })

  it('un champ optionnel qui ne porte PAS d’image n’est pas amputable', () => {
    const forme = z.object({ titre: z.string().optional() })
    expect(champsImageAmputables(forme, { titre: 'Bienvenue' })).toEqual([])
  })

  it('un champ ABSENT n’est jamais amputé (sinon on avouerait retirer ce qui n’était pas là)', () => {
    const forme = z.object({ img: z.string().optional() })
    expect(champsImageAmputables(forme, {})).toEqual([])
  })

  it('une image nichée dans un TABLEAU est vue (c’est la forme de `editorial.popups`)', () => {
    const forme = z.object({ popups: z.array(z.object({ image: z.string().optional() })).optional() })
    expect(champsImageAmputables(forme, { popups: [{ image: IMAGE }] })).toEqual(['popups'])
  })

  it('la forme est déballée à travers le `.optional()` du schéma preview', () => {
    const forme = z.object({ img: z.string().optional() }).optional()
    expect(champsImageAmputables(forme, { img: IMAGE })).toEqual(['img'])
  })

  /**
   * ⚠️ **Contrôle anti-tautologie** : sans lui, une dérivation qui rendrait toujours `[]` (par
   * exemple parce que `unwrap()` a changé de nom dans une majeure de Zod) laisserait tous les
   * tests ci-dessus verts sur le schéma RÉEL — et le lot entier redeviendrait un refus total,
   * en silence.
   */
  it('⚠️ sur le schéma RÉEL, la dérivation retrouve la table de D3 sans l’avoir écrite', () => {
    const forme = (cle: string) =>
      (previewAdminConfigSchema.shape as Record<string, unknown>)[cle]
    expect(
      champsImageAmputables(forme('editorial'), editorialAvecImages(IMAGE)).sort()
    ).toEqual(['popups', 'welcome_image'])
    expect(champsImageAmputables(forme('favicon'), { data: IMAGE })).toEqual(['data'])
    expect(champsImageAmputables(forme('og_image'), { data: IMAGE })).toEqual(['data'])
    // ⛔ `logo.data` est `imageValue`, REQUIS : la clé entière part, elle n'est pas amputée.
    expect(champsImageAmputables(forme('logo'), logoAvec(IMAGE))).toEqual([])
  })

  /**
   * ⚠️ Complétude runtime, le pendant du test qui couvre les CLÉS : un aveu qui ne sait pas
   * nommer ce qu'il retire est un aveu qui ne sert à rien. Une section que l'amputation VIDE est
   * nommée par sa clé (`favicon`), pas par son champ — elle est donc exclue.
   *
   * ⛔ **RÉÉCRIT le 2026-09-12 par la revue adverse : la sonde était une LISTE EN DUR de trois
   * noms de champs**, et les trois couches l'ont relevé indépendamment. `champsImageAmputables`
   * exige `Object.hasOwn(objet, champ)` : avec `{ data, welcome_image, popups }` en dur, **seuls
   * ces trois noms pouvaient ressortir des 32 sections**. Un `theme.background_image` ajouté
   * demain (optionnel, `imageValue`) n'aurait pas été trouvé, le test serait resté vert, et
   * `libelleDe` repliant sur la clé brute, le bandeau aurait affiché « Trop lourd pour le lien :
   * theme.background_image » — l'identifiant technique que D5 interdit nommément.
   *
   * C'est l'« inventaire par la forme d'aujourd'hui » que ce dépôt s'interdit ailleurs (rideaux
   * R4/R5 de `previewLiensCablage`, dont la note tient en une phrase : ne jamais inventorier une
   * famille par le seul motif qu'elle utilise aujourd'hui).
   *
   * ⇒ La sonde est désormais **dérivée de la `shape` de chaque section** : une image en ligne
   * dans **chaque** champ, sous les **deux** formes que le schéma connaît (une chaîne, et un
   * tableau d'objets porteurs d'un champ `image` — la forme d'`editorial.popups`).
   */
  it('⛔ tout champ amputable a un LIBELLÉ produit — sonde DÉRIVÉE de la `shape`, jamais listée', () => {
    const table = LIBELLE_SECTION as Record<string, string | undefined>
    /** La `shape` interne d'une section, à travers son `.optional()` — jamais `_def`. */
    const formeInterne = (forme: unknown): Record<string, unknown> | null => {
      let courant = forme
      for (let profondeur = 0; profondeur < 4 && courant; profondeur += 1) {
        const shape = (courant as { shape?: unknown }).shape
        if (shape && typeof shape === 'object') return shape as Record<string, unknown>
        const deballer = (courant as { unwrap?: () => unknown }).unwrap
        if (typeof deballer !== 'function') return null
        courant = deballer.call(courant)
      }
      return null
    }

    const chemins = new Set<string>()
    let sectionsSondees = 0
    for (const [cle, forme] of Object.entries(previewAdminConfigSchema.shape)) {
      const interne = formeInterne(forme)
      if (!interne) continue
      sectionsSondees += 1
      const champs = Object.keys(interne)
      const commeChaine = Object.fromEntries(champs.map((c) => [c, IMAGE]))
      const commeTableau = Object.fromEntries(champs.map((c) => [c, [{ image: IMAGE }]]))
      for (const sonde of [commeChaine, commeTableau]) {
        for (const champ of champsImageAmputables(forme, sonde)) {
          // Si le champ est le SEUL de sa section, c'est la clé qui est nommée (cf. `favicon`).
          if (champs.length > 1) chemins.add(`${cle}.${champ}`)
        }
      }
    }

    // ⛔ Anti-tautologie : une sonde qui ne couvrirait plus que trois sections, ou qui ne
    // trouverait plus rien, passerait à vide sans rien prouver.
    expect(sectionsSondees, 'la sonde doit couvrir tout le schéma, pas trois champs').toBeGreaterThan(20)
    expect(chemins.size, 'la sonde dérivée trouve bien plus que les deux champs nommés').toBeGreaterThan(20)
    expect([...chemins]).toContain('editorial.welcome_image')
    expect([...chemins]).toContain('editorial.popups')

    // ⛔ **Et voici la vraie promesse** : chaque chemin atteignable est nommé EN LANGAGE PRODUIT.
    // Pas « chaque chemin a son entrée dans la table » — il y en a plus de 60, et une table de
    // 60 entrées serait la liste en dur que D3 interdit. La garde porte sur ce que le VISITEUR
    // lit : jamais un identifiant technique. Le repli de `libelleDe` sur le nom de la section
    // rend cela vrai pour tout champ, y compris un champ ajouté demain.
    const nomProduit = (chemin: string) => {
      if (table[chemin]) return table[chemin]
      const section = chemin.slice(0, chemin.indexOf('.'))
      return table[section] ?? chemin
    }
    const techniques = [...chemins].filter((chemin) => {
      const nom = nomProduit(chemin)
      return nom === chemin || /[._]/.test(nom)
    })
    expect(techniques, 'aucun chemin ne doit s’afficher en identifiant technique').toEqual([])
  })
})

describe('BAS-9 / AC12 — ⛔ AC NÉGATIF : la cascade est ANNULABLE', () => {
  it('un jeton qui mord rend un résultat marqué `annulee`, sans lien', async () => {
    const charge = await construireChargePreview(
      entrees({ editorial: editorialAvecImages(IMAGE_LOURDE), logo: logoAvec(IMAGE_LOURDE) }),
      ORIGINE,
      { annule: () => true }
    )
    expect(charge.annulee).toBe(true)
    expect(charge.param).toBeNull()
    expect(charge.url).toBeNull()
    // ⛔ Et l'aveu est VIDE : un appelant qui oublierait de tester `annulee` n'affichera pas les
    // retraits d'un état que le visiteur a déjà quitté.
    expect(charge.retirees).toEqual([])
    expect(charge.retenues).toEqual([])
  })

  it('⛔ la cascade S’ARRÊTE : elle ne compresse pas cinq fois un résultat qui ne sera pas affiché', async () => {
    // Le jeton est consulté à chaque tour. On le fait mordre au 3ᵉ appel et on compte : sans
    // arrêt, la boucle du coupable interrogerait le jeton une fois par section, indéfiniment.
    let consultations = 0
    const charge = await construireChargePreview(
      entrees(TROIS_SECTIONS_VOISINES),
      ORIGINE,
      {
        annule: () => {
          consultations += 1
          return consultations >= 3
        },
      }
    )
    expect(charge.annulee).toBe(true)
    expect(consultations, 'la cascade rend la main dès que le jeton mord').toBeLessThan(8)
  })

  it('sans jeton, le comportement est INCHANGÉ (le paramètre est optionnel)', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: DEFAULT_ADMIN_CONFIG.theme }),
      ORIGINE
    )
    expect(charge.annulee).toBe(false)
    expect(charge.url).not.toBeNull()
  })
})

describe('BAS-9 / AC14 — non-régression sur la MESURE RÉELLE du 2026-09-12', () => {
  it('la configuration qui ne produisait aucun lien en produit un', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    expect(charge.url, 'c’est tout l’objet de la story').not.toBeNull()
    expect(charge.tropLourde).toBeNull()
  })

  /**
   * ⛔ **RÉÉCRIT le 2026-09-12 par la revue adverse, et le sens de l'assertion est INVERSÉ.**
   *
   * Ce cas assertait `not.toContain('logo')` et il était vert **pour la mauvaise raison** : non
   * parce que le budget l'exigeait, mais parce que l'étape 2 était inconditionnelle. Mesuré sur
   * ce fixture même : `editorial` amputé **avec** le logo pèse **4 220 caractères, soit 70 % du
   * budget** — le logo tenait, et il était jeté quand même, avec l'aveu « Trop lourd pour le
   * lien : le logo ».
   *
   * ⚠️ Le fixture ne reproduit donc PAS l'état intermédiaire de l'instance (6 522, 109 %) : ses
   * 20 clés non-image sont prises aux défauts d'`AdminConfig`, qui compressent beaucoup mieux que
   * le contenu réel d'un tenant. Le cas de l'instance — « l'amputation ne suffit pas ⇒ le logo
   * part » — est reproduit par le cas suivant, au lest calibré.
   */
  it('⛔ il porte TOUTES les clés portables : `editorial` amputé, et LE LOGO SURVIT (l’amputation a suffi)', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    // ⛔ **Le compte est DÉRIVÉ, plus gravé** (2026-09-14). Il valait `25` en dur et il est
    // devenu faux à la première clé prévisualisable suivante (`sections_config`), alors que ce
    // que ce cas veut dire n'a pas bougé d'un mot : *aucune clé portable n'est tombée ; ce qui
    // est retiré l'est au niveau du CHAMP (les deux images d'`editorial`), pas de la clé*.
    // ⚠️ Ce n'est PAS une tautologie : `retenues` sort de la chaîne de PRODUCTION,
    // `clesPortables()` du SCHÉMA. L'assertion confronte donc deux sources — elle rougirait si
    // le producteur laissait tomber une clé en silence, ce qu'un littéral `25` ne dit qu'en
    // apparence (il rougit AUSSI sur l'ajout légitime d'une clé, donc il finit relevé sans
    // réflexion).
    expect(charge.retenues).toHaveLength(clesPortables().length)
    expect(charge.retenues).toContain('editorial')
    expect(charge.retenues, 'l’amputation a suffi : rien n’autorise à jeter le logo').toContain(
      'logo'
    )
    // ⚠️ Les deux clés image VIDES restent : les retirer serait un aveu faux sur la cause.
    expect(charge.retenues).toContain('favicon')
    expect(charge.retenues).toContain('og_image')
  })

  /**
   * ⛔ **Le cas de l'INSTANCE, celui où l'amputation ne suffit pas** — et le seul qui autorise à
   * retirer le logo. Le lest est du texte incompressible à graine distincte, calibré le
   * 2026-09-12 : 2 500 caractères de libellé de filtre suffisent à porter l'état intermédiaire
   * (`editorial` amputé, logo présent) **au-dessus** du budget, comme les 6 522 mesurés sur
   * l'instance.
   *
   * ⚠️ **C'est ce cas, et non le précédent, qui prouve l'étape 2.** Les deux sont nécessaires :
   * sans celui-ci l'étape 2 n'est plus couverte du tout, sans le précédent elle redevient
   * inconditionnelle sans qu'un test ne rougisse.
   */
  it('⛔ quand l’amputation NE suffit pas, le logo part — et il est le seul à partir', async () => {
    const entreesLestees = entreesMesureesBas9()
    entreesLestees.set('filters_config', filtresDePoids(2_500, 7))
    const charge = await construireChargePreview(entreesLestees, ORIGINE)
    expect(charge.url).not.toBeNull()
    expect(charge.retenues).not.toContain('logo')
    expect(charge.retenues).toContain('editorial')
    expect(charge.retenues, 'le lest lourd reste : il n’est pas une image').toContain(
      'filters_config'
    )
    expect(charge.retirees.map((r) => r.cle)).toContain('logo')
  })

  it('les textes du visiteur sont là, les deux images ne sont plus là', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    const relu = parsePreviewParam(charge.param) as { editorial?: Record<string, unknown> }
    expect(relu.editorial?.welcome).toBe(TEXTE_ACCUEIL_MESURE)
    expect(relu.editorial?.welcome_title).toBe(TITRE_ACCUEIL_MESURE)
    expect(relu.editorial).not.toHaveProperty('welcome_image')
    expect(relu.editorial).not.toHaveProperty('popups')
  })

  it('les deux retraits sont AVOUÉS, en langage produit, et rien de plus', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    expect(charge.retirees.map((r) => r.libelle).sort()).toEqual(
      [LIBELLE_SECTION['editorial.welcome_image'], LIBELLE_SECTION['editorial.popups']].sort()
    )
    expect(charge.retirees.every((r) => r.raison === 'trop-lourde')).toBe(true)
  })

  /**
   * ⛔ **BANDE RESSERRÉE le 2026-09-12 par la revue adverse.** La bande d'origine (1 000 · 6 000)
   * était présentée comme « large ASSUMÉE », mais elle ne pouvait pas voir un facteur **2,6** :
   * le code livré produisait **1 590** caractères là où le fixture documentait 4 212, et l'AC de
   * non-régression *sur un chiffre* était devenu un AC sur un ordre de grandeur. Un AC de
   * non-régression dont la bande tolère le doublement de la valeur ne verrouille rien.
   *
   * ⚠️ **La valeur est celle que CE FIXTURE produit** (mesurée : 4 220), et non celle de
   * l'instance (4 212, obtenue sans le logo sur du contenu réel). La bande de ±3 % absorbe le
   * rendement de `deflate` d'une version de Node à l'autre, pas un changement de comportement.
   */
  it('⚠️ il tient à 4 220 caractères, soit 70 % du budget (contre 984 910 avant la story)', async () => {
    const charge = await construireChargePreview(entreesMesureesBas9(), ORIGINE)
    expect(charge.longueur).toBeGreaterThan(4_090)
    expect(charge.longueur).toBeLessThan(4_350)
    // ⚠️ Et la jauge détaillée est donc EXERCÉE sur cette configuration : 4 220 > 4 500 est faux,
    // la plus lourde n'est pas nommée — ce qui est correct, et ce qu'un lecteur doit savoir avant
    // de croire qu'AC10 est couvert ici. Il l'est par son propre cas, au-dessus du seuil.
    expect(charge.sectionLaPlusLourde, 'sous le seuil d’alerte : pas de calcul').toBeNull()
  })
})

/**
 * ## Les correctifs de la revue adverse du 2026-09-12
 *
 * Trois relectures distinctes ont relevé les mêmes
 * fautes indépendamment. Chacune est ici verrouillée par le comportement, pas par la lecture du
 * littéral — la faute d'origine était précisément **verte de bout en bout**.
 */
describe('BAS-9 / revue — ⛔ l’étape 2 ne s’exécute QUE si l’amputation n’a pas suffi', () => {
  /**
   * ⛔ **Le défaut CRITIQUE du lot, mesuré par les trois couches.** L'étape 2 retirait toute clé
   * porteuse d'image dès qu'un seul dépassement avait eu lieu, **sans remesurer après
   * l'amputation**. Les chiffres, sur ce fixture même : le lien produit faisait **92 caractères
   * sur 6 000** (1,5 % du budget) et le logo était jeté, avec l'aveu « Trop lourd pour le lien :
   * le logo ».
   */
  it('un logo LÉGER survit quand l’amputation d’`editorial` a suffi', async () => {
    const charge = await construireChargePreview(
      entrees({
        editorial: editorialAvecImages(IMAGE_LOURDE),
        logo: logoAvec(imageEnLigneIncompressible(300, 0x71a3c5)),
      }),
      ORIGINE
    )
    expect(charge.url).not.toBeNull()
    expect(charge.retenues, 'l’amputation a suffi : le logo tenait').toContain('logo')
    // ⛔ Et il n'est pas avoué : un aveu FAUX SUR LA CAUSE est ce que tout le lot combat.
    expect(charge.retirees.map((r) => r.cle).sort()).toEqual([
      'editorial.popups',
      'editorial.welcome_image',
    ])
  })

  it('⛔ et le lien produit est loin du budget, ce qui rend le retrait injustifiable', async () => {
    const charge = await construireChargePreview(
      entrees({
        editorial: editorialAvecImages(IMAGE_LOURDE),
        logo: logoAvec(imageEnLigneIncompressible(300, 0x71a3c5)),
      }),
      ORIGINE
    )
    expect(charge.longueur).toBeLessThan(BUDGET_PARAM_URL / 2)
  })

  /**
   * ⚠️ **La plus lourde d'abord, jamais l'ordre d'écriture.** Deux clés image, dont une seule
   * doit partir : celle qui pèse. Un retrait dans l'ordre de la `Map` sacrifierait le logo et
   * garderait la grosse image — le lien serait alors encore trop long, ou la démonstration
   * amputée de son réglage le plus parlant.
   */
  it('entre deux clés image, c’est la PLUS LOURDE qui part, pas la première écrite', async () => {
    const charge = await construireChargePreview(
      entrees({
        logo: logoAvec(imageEnLigneIncompressible(2_000, 0x71a3c5)),
        og_image: { data: IMAGE_LOURDE },
        filters_config: filtresDePoids(2_600, 31),
      }),
      ORIGINE
    )
    expect(charge.url).not.toBeNull()
    expect(charge.retirees.map((r) => r.cle)).toEqual(['og_image'])
    expect(charge.retenues).toContain('logo')
  })
})

describe('BAS-9 / revue — ⛔ l’amputation n’est jamais une SUBSTITUTION', () => {
  const IMAGE_SONDE = imageEnLigneIncompressible(2_000, 0x9b4d21)

  /**
   * ⛔ `safeParse(undefined).success` ne suffit pas : `.default()`, `.catch()`, `z.any()` et
   * `z.unknown()` acceptent l'absence **et produisent une valeur**. Comme `parsePreviewParam`
   * rend la sortie *parsée*, Zod réinjecterait le défaut à la lecture : le visiteur verrait une
   * image qu'il n'a jamais choisie pendant que le bandeau lui avoue l'avoir retirée — la
   * doctrine D1 de BAS-4 retournée par l'outil censé la tenir.
   *
   * ⚠️ Le défaut est **latent** : aucun `.default()` n'existe dans `previewAdminConfigSchema`
   * aujourd'hui, donc rien n'aurait rougi le jour où on en ajoute un. D'où une garde sur la
   * dérivation, et non sur l'état présent du schéma.
   */
  it('un champ image à `.default()` n’est PAS amputable (l’omission y vaut substitution)', () => {
    const forme = z.object({ t: z.string(), img: z.string().default('data:image/png;base64,AA') })
    expect(champsImageAmputables(forme, { t: 'x', img: IMAGE_SONDE })).toEqual([])
  })

  it('…ni un champ à `.catch()`', () => {
    expect(
      champsImageAmputables(
        z.object({ t: z.string(), img: z.string().catch('data:image/png;base64,AA') }),
        { t: 'x', img: IMAGE_SONDE }
      )
    ).toEqual([])
    // ⚠️ `z.any()` n'est PAS dans le même cas et n'est pas fermé ici : il accepte l'absence et
    // rend `undefined`, donc il ne substitue rien. La garde ne ferme que ce qui PRODUIT une
    // valeur — l'élargir refuserait d'amputer des champs parfaitement amputables.
  })

  it('⚠️ alors qu’un `.optional()` nu, lui, reste amputable (la garde ne ferme pas tout)', () => {
    const forme = z.object({ t: z.string(), img: z.string().optional() })
    expect(champsImageAmputables(forme, { t: 'x', img: IMAGE_SONDE })).toEqual(['img'])
  })
})

describe('BAS-9 / revue — ⛔ le refus total n’avoue pas des retraits d’un lien inexistant', () => {
  /**
   * Le bandeau rendait ensemble : « Trop lourd pour le lien : le logo. », « Aucun lien pour
   * l'instant : N caractères sur 6 000 » et « Lien trop long… commencez par retirer les
   * textes. » Le visiteur apprenait que son logo avait été retiré **d'un lien qui n'existe
   * pas** — l'aveu contradictoire exact que la revue de BAS-4 avait supprimé pour `retenues`,
   * revenu par la porte des `retirees`.
   */
  it('sur la branche terminale, aucun retrait pour POIDS n’est avoué', async () => {
    const charge = await construireChargePreview(
      entrees({
        editorial: {
          legal: '',
          footer: '',
          welcome: texteIncompressible(19_000, 41),
          welcome_title: 'Titre',
        },
        logo: logoAvec(IMAGE_LOURDE),
      }),
      ORIGINE
    )
    expect(charge.param, 'la branche terminale est bien atteinte').toBeNull()
    expect(charge.tropLourde?.cle).toBe('editorial')
    expect(charge.retirees.filter((r) => r.raison === 'trop-lourde')).toEqual([])
  })

  it('⚠️ mais les deux AUTRES causes restent avouées : elles sont vraies sans lien', async () => {
    const charge = await construireChargePreview(
      entrees({
        // Clé hors périmètre PAR DÉCISION (`app_mode` est portable depuis backlog-admin-04a,
        // `perimetre_regnes` depuis backlog-admin-04b).
        provenance: { source: 'GBIF' },
        editorial: {
          legal: '',
          footer: '',
          welcome: texteIncompressible(19_000, 42),
          welcome_title: 'Titre',
        },
      }),
      ORIGINE
    )
    expect(charge.param).toBeNull()
    expect(charge.retirees.map((r) => r.raison)).toEqual(['hors-perimetre'])
  })
})

describe('BAS-9 / revue — les aveux ne se comptent jamais deux fois', () => {
  /**
   * Une section dont l'étape 1 ampute les images, puis que l'étape 3 retire en entier, produisait
   * « Trop lourd pour le lien : l'image du message d'accueil, les pop'ups d'accueil, **les
   * textes** » : les deux premiers décrivent des pertes déjà contenues dans le troisième, et le
   * visiteur compte trois pertes là où il y en a une.
   */
  it('une section retirée en entier efface les aveux de ses CHAMPS', async () => {
    const charge = await construireChargePreview(
      entrees({
        editorial: {
          legal: '',
          footer: '',
          welcome: texteIncompressible(4_200, 51),
          welcome_title: 'Titre',
          welcome_image: IMAGE_LOURDE,
        },
        filters_config: filtresDePoids(2_700, 52),
        filters_config_arbre: filtresDePoids(2_650, 53),
      }),
      ORIGINE
    )
    const pourPoids = charge.retirees.filter((r) => r.raison === 'trop-lourde').map((r) => r.cle)
    // Si `editorial` est parti en entier, aucun de ses champs ne doit rester dans l'aveu.
    if (pourPoids.includes('editorial')) {
      expect(pourPoids.filter((c) => c.startsWith('editorial.'))).toEqual([])
    }
    // Et dans tous les cas, aucun doublon.
    expect(new Set(pourPoids).size).toBe(pourPoids.length)
  })
})

describe('BAS-9 / revue — une section `undefined` n’est pas une section', () => {
  /**
   * `previewAdminConfigSchema.shape[cle]` est `.optional()` (toutes les sections le sont), donc
   * `safeParse(undefined)` **réussit** : une entrée `Map { 'theme' => undefined }` était retenue,
   * comptée, et produisait un `param` décodant `{}`. Le bandeau annonçait « Ce lien emporte
   * 1 réglage · 10 / 6 000 caractères » pour un lien qui ne porte rien.
   */
  it('elle est refusée par le schéma, pas retenue puis encodée à vide', async () => {
    const charge = await construireChargePreview(
      entrees({ theme: undefined, layers_config: DEFAULT_ADMIN_CONFIG.layers_config }),
      ORIGINE
    )
    expect(charge.retenues).toEqual(['layers_config'])
    expect(charge.retirees.map((r) => [r.cle, r.raison])).toEqual([
      ['theme', 'refusee-par-le-schema'],
    ])
    expect(parsePreviewParam(charge.param)).not.toHaveProperty('theme')
  })
})
