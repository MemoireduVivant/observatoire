// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect } from 'react'
import { DEFAULT_COLOR } from '@/utils/obsMapColors'
import { MONTH_NAMES } from '@/components/ObsMapLayers'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import { LIBELLE_MAILLE_SERVIE } from '@/lib/grilleMailles'
import { nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * Panneau affiché au clic sur la carte — composant PARTAGÉ par les deux mondes :
 *   - territoire : `ObsMap` (point non clusterisé UNIQUEMENT — le clic sur un amas zoome
 *     désormais au lieu d'ouvrir ce panneau, cf. `backlog-clic-cluster-territoire`) ;
 *   - fiche espèce / taxon supra : `EspeceMap` (pile de points, et maille 10 km).
 *
 * Origine : extrait de `ObsMap.tsx` en R3-bis Phase D (`ObsMapTooltip`), puis promu en
 * composant commun par la story `backlog-popup-points-obs-cachees`.
 *
 * ⚠️ **Ce composant PORTE les garanties, ses appelants ne les répètent pas** (D6/AC-13) :
 * déduplication, tri temporel, plafond d'affichage et honnêteté de l'en-tête sont décidés
 * ici, une seule fois. Un appelant qui pré-trie ou pré-dédupe crée une seconde vérité.
 *
 * ⛔ **Un seul panneau, toujours** (D2). `N = 1` est le cas DÉGÉNÉRÉ, pas un second
 * composant : le visiteur ne peut pas anticiper l'état de la donnée avant de cliquer, et
 * une réponse qui change de place et d'habillage d'un point à l'autre lui fait perdre
 * l'endroit où on lui répond. La variante `maille` ci-dessous partage le même châssis pour
 * la même raison.
 */

/**
 * Plafond de lignes affichées (D8).
 *
 * Justification, dans cet ordre : **p95 = 16 observations par lieu** (mesuré sur une base réelle le
 * 2026-08-03) — plus de 95 % des piles s'affichent donc ENTIÈRES ; et cinquante lignes de
 * dates font un panneau plus haut que la zone utile de la carte, soit un scroll dans un
 * scroll sur un objet flottant, à la souris comme au doigt.
 *
 * ⚠️ Le code ne teste JAMAIS `16` : le seuil mesuré motive la valeur, il ne la pilote pas.
 * Un tenant dont le p95 vaut 40 voit 20 lignes et « les 20 plus récentes » — dégradé
 * gracieux, jamais cassé.
 */
export const MAX_OBS_AFFICHEES = 20

export interface ObsFeature {
  // `properties` peut manquer : certains appelants passent la feature à plat (fixtures, feeds
  // non spatiaux), d'où le repli `(f.properties ?? f)` aux sites de lecture.
  properties?: Record<string, any>
  [key: string]: any
}

interface ObservationsProps {
  kind: 'observations'
  /** Features telles que rendues par MapLibre — ni triées, ni dédupliquées (c'est ici). */
  features: ObsFeature[]
  /**
   * Le jeu servi par la route est tronqué en amont (AC-13). L'en-tête bascule alors sur
   * « au moins N » : le compte client cesse d'être le compte réel.
   *
   * ⚠️ Toujours `false` sur le chemin points de la fiche espèce — troncature et vue points
   * n'y coexistent jamais (D1, bascule auto en mailles). C'est le TERRITOIRE qui a besoin de
   * cette prop, faute de vue de repli. La garantie est portée par le composant, pas par
   * l'appelant : un appelant futur qui l'oublierait ment par défaut `false`, donc la prop
   * doit rester passée explicitement des deux côtés.
   */
  truncated?: boolean
  /**
   * Les features listées sont-elles à UNE MÊME coordonnée (défaut `true`) ?
   *
   * ⚠️ Gouverne les deux mots « à ce point exact » de la forme `N > 20`, et rien d'autre.
   *
   * Le chemin qui l'a fait naître — le clic sur un CLUSTER territoire, qui ouvrait ce panneau
   * avec des feuilles DISPERSÉES — **a disparu** (`backlog-clic-cluster-territoire` : un amas
   * zoome, il ne se déverse plus). Les deux appelants passent donc `true` aujourd'hui.
   *
   * ⛔ La prop reste, et reste passée EXPLICITEMENT des deux côtés. Son défaut est `true` :
   * un appelant futur qui l'omettrait ferait affirmer « à ce point exact » à un panneau qui
   * n'en sait rien. C'est la géométrie qui tranche en dernier ressort (`memeCoordonnee`),
   * mais elle ne peut pas rattraper une pile dont les points sont réellement confondus et
   * dont l'origine, elle, ne l'est pas.
   */
  pointExact?: boolean
  groupeColors?: Record<string, string>
  onClose: () => void
}

interface MailleProps {
  kind: 'maille'
  code: string
  nbObs: number
  /**
   * Story B10 (AC16) — période couverte par la maille, agrégée par la route dans le MÊME
   * `GROUP BY` que `nb_obs` : aucun coût par clic. Absente ou `null` (maille sans année
   * renseignée, appelant plus ancien) ⇒ le panneau se tait. ⛔ Il n'invente pas de période,
   * et il n'en déduit pas une de l'absence : une carte de répartition qui affirme une plage
   * qu'elle ne connaît pas ment sur la seule chose que le visiteur ne peut pas recouper.
   */
  anMin?: number | null
  anMax?: number | null
  onClose: () => void
}

export type ObsPointTooltipProps = ObservationsProps | MailleProps

const fmt = (n: number) => n.toLocaleString('fr-FR')

/**
 * `YYYY-MM-DD` → « 17 août 2024 ». Retourne `null` sur toute entrée non conforme : le
 * panneau sert AUSSI le territoire, dont les garanties de non-nullité n'ont pas été
 * auditées (D5). Premier du mois en « 1er », forme française.
 * Mois en toutes lettres via `MONTH_NAMES` — jamais redéclaré (AC-5),
 * minusculé parce qu'il vit ici dans une phrase, pas dans une pilule.
 */
function formatJour(valeur: unknown): string | null {
  const parts = jourValide(valeur)
  if (!parts) return null
  const [, an, mois, jour] = parts
  const nomMois = MONTH_NAMES[Number(mois) - 1]
  if (!nomMois) return null
  const numero = Number(jour)
  return `${numero === 1 ? '1er' : numero} ${nomMois.toLowerCase()} ${an}`
}

/**
 * La date d'une ligne, sous UNE seule forme pour les deux mondes (spec
 * `spec-panneau-point-carte-harmonise`) : « 6 juillet 2019 » quand `d` est servi (les deux routes
 * le servent), sinon « juillet 2019 », sinon « 2019 ». Le repli `a`/`m` couvre une réponse
 * territoire en cache d'avant `d`. Les pastilles année / mois du territoire ont disparu : deux
 * habillages pour la même information se lisaient comme deux notions.
 */
function formatDate(p: Record<string, any>): string | null {
  const jour = formatJour(p.d)
  if (jour) return jour
  if (typeof p.a !== 'number' || !Number.isFinite(p.a)) return null
  const nomMois = typeof p.m === 'number' ? MONTH_NAMES[p.m - 1] : undefined
  return nomMois ? `${nomMois.toLowerCase()} ${p.a}` : String(p.a)
}

/**
 * ⚠️ **Validation UNIQUE de `d`, partagée par les trois lecteurs** (revue de la story).
 * Un `typeof === 'string'` isolé laissait passer `''` et `'2024-8-1'` : la première valeur
 * bornait la plage à « de **0** à 2024 » (`Number('')` vaut `0`, et `0` est fini), la seconde
 * remontait artificiellement en tête des « 20 plus récentes » (`'2024-8-1' > '2024-08-17'` en
 * ordre lexicographique). La même valeur était donc jugée inaffichable par `formatJour` et
 * fiable pour ordonner et borner par les deux autres — trois vérités pour un seul champ.
 */
function jourValide(valeur: unknown): RegExpExecArray | null {
  if (typeof valeur !== 'string') return null
  return /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur)
}

/**
 * Clé de tri temporel, décroissante en ordre lexicographique.
 * `d` quand la route le sert (les deux le servent) ; repli sur `(a, m)` sinon (réponse territoire
 * en cache d'avant `d`), sans quoi le
 * contrat « les 20 plus récentes » serait un mensonge côté territoire, où l'ordre reçu de
 * `queryRenderedFeatures` n'est pas contractuel (AC-12).
 */
function cleTemporelle(p: Record<string, any>): string {
  if (jourValide(p.d)) return p.d as string
  if (typeof p.a !== 'number') return ''
  const mois = typeof p.m === 'number' ? p.m : 0
  return `${String(p.a).padStart(4, '0')}-${String(mois).padStart(2, '0')}-00`
}

/**
 * Déduplication sur `properties.id` (D4). `queryRenderedFeatures` peut retourner deux fois
 * la même feature quand elle chevauche une frontière de tuile — la compter deux fois
 * gonflerait le nombre annoncé, c'est-à-dire précisément ce que la story répare.
 *
 * ⚠️ Une feature SANS identifiant n'est jamais fusionnée avec une autre : l'absence
 * d'identité n'est pas une identité commune. `String(id)` parce que les `properties` d'une
 * tuile vectorielle peuvent remonter l'entier en chaîne.
 */
function dedupe(features: ObsFeature[]): ObsFeature[] {
  const vus = new Set<string>()
  const out: ObsFeature[] = []
  for (const f of features) {
    if (!f) continue
    const p = (f.properties ?? f) as Record<string, any>
    const id = p?.id
    if (id === undefined || id === null || id === '') {
      out.push(f)
      continue
    }
    const cle = String(id)
    if (vus.has(cle)) continue
    vus.add(cle)
    out.push(f)
  }
  return out
}

/**
 * Période d'une MAILLE, formulée exactement comme celle d'une pile de points (« en 2019 » /
 * « de 1998 à 2024 »). Deux formulations pour la même idée dans le même panneau seraient lues
 * comme deux notions différentes.
 *
 * ⚠️ Toute borne manquante, non finie ou inversée ⇒ `null` : on ne rend rien plutôt que
 * « de 2024 à 1998 ».
 */
function plageDeLaMaille(anMin?: number | null, anMax?: number | null): string | null {
  if (typeof anMin !== 'number' || typeof anMax !== 'number') return null
  if (!Number.isFinite(anMin) || !Number.isFinite(anMax) || anMin > anMax) return null
  return anMin === anMax ? `en ${anMin}` : `de ${anMin} à ${anMax}`
}

/** Plage d'années couverte par la pile, depuis `d` (validé) ou à défaut `a`. */
function plageAnnees(features: ObsFeature[]): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const f of features) {
    if (!f) continue
    const p = (f.properties ?? f) as Record<string, any>
    const jour = jourValide(p.d)
    const an = jour ? Number(jour[1]) : typeof p.a === 'number' ? p.a : NaN
    if (!Number.isFinite(an)) continue
    if (an < min) min = an
    if (an > max) max = an
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

/**
 * Les features listées sont-elles RÉELLEMENT à une coordonnée unique ?
 *
 * ⚠️ La prop `pointExact` seule ne suffit pas à l'affirmer : les deux appelants du chemin
 * « point » la laissent à son défaut `true`, alors que la pile vient d'un
 * `queryRenderedFeatures(e.point, …)` — c'est-à-dire d'une requête en **pixels**, qui remonte
 * toute feature dont le CERCLE RENDU couvre le pixel cliqué (rayon 5 px + contour). À bas
 * zoom, des observations distantes de plusieurs kilomètres tombent donc dans la même pile, et
 * écrire « à ce point exact » y serait exactement le mensonge d'interface que la story répare,
 * un cran plus bas.
 *
 * ⚠️ C'est désormais le SEUL garde-fou de cette affirmation. Le chemin qui la contredisait
 * explicitement — le clic sur un amas territoire, qui passait `pointExact: false` — a disparu
 * (`backlog-clic-cluster-territoire` : un amas zoome, il ne se déverse plus), et les deux
 * appelants restants passent `true`. La géométrie tranche donc en dernier ressort, seule.
 * Sans géométrie exploitable — feed non spatial, fixture de test — on s'en remet à la prop :
 * on ne dégrade pas un libellé faute de preuve.
 */
function memeCoordonnee(features: ObsFeature[]): boolean {
  let ref: string | null = null
  for (const f of features) {
    const coords = (f as any)?.geometry?.coordinates
    if (!Array.isArray(coords) || coords.length < 2) continue
    const cle = `${coords[0]},${coords[1]}`
    if (ref === null) ref = cle
    else if (ref !== cle) return false
  }
  return true
}

export default function ObsPointTooltip(props: ObsPointTooltipProps) {
  const { onClose } = props

  // AC-14 — fermeture au clavier. Le popup MapLibre l'avait par accident ; un panneau React
  // ne l'a pas gratuitement. Écouteur au niveau document : le panneau ne prend pas le focus
  // (il n'est pas modal, la carte reste manipulable derrière).
  //
  // ⚠️ Deux gardes, et aucune n'est décorative : l'écouteur est posé sur `document`, donc il
  // voit AUSSI les Escape qui ne le concernent pas. Sans elles, fermer une modale ouverte
  // par-dessus la carte (partage, graphique plein écran) refermait du même coup un panneau
  // que l'utilisateur ne voyait même pas, et qu'aucun « annuler » ne rouvre.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  if (props.kind === 'maille') {
    // AC15 — la GRILLE est nommée avec le code, pas à côté de lui : « E050N317 » seul est un
    // identifiant opaque dont rien ne dit qu'il désigne un carré de 10 km. L'en-tête porte
    // donc l'identité complète, ce qui libère le corps pour ce que le visiteur est venu
    // chercher : combien, et sur quelle période.
    const periode = plageDeLaMaille(props.anMin, props.anMax)
    // ⛔ **La taille de grille n'est plus un littéral** (B12b, AC17). Elle vivait ici en toutes
    // lettres — « Maille 10 km » — et la garde de B13' ne pouvait pas la voir : elle cherche les
    // CODES (`'M10'`), pas la prose. Une bascule de grille aurait donc laissé ce panneau annoncer
    // une taille qui n'est plus celle qu'on sert, sur une carte par ailleurs juste : l'étiquette
    // aurait menti toute seule.
    return (
      <Chassis
        libelle={`${LIBELLE_MAILLE_SERVIE} · ${props.code}`}
        ariaLabel="Détail de la maille"
        onClose={onClose}
      >
        <div className="px-4 py-3">
          <p className="font-semibold text-sm text-gray-800 leading-snug">
            {fmt(props.nbObs)} observation{props.nbObs > 1 ? 's' : ''}
          </p>
          {periode && <p className="text-sm text-gray-600 mt-0.5">{periode}</p>}
        </div>
      </Chassis>
    )
  }

  const { features, truncated = false, pointExact = true, groupeColors = {} } = props

  const uniques = dedupe(features)
  const total = uniques.length

  // Zéro feature ⇒ AUCUN panneau. Une carte flottante de 320 px, à croix et à vide, est le
  // pire des trois états possibles. La garantie est portée ici — une fois, pour les deux
  // appelants (D6.3).
  //
  // ⚠️ Le cas qui l'a motivée (le chemin cluster ASYNCHRONE d'`ObsMap`, sans garde de longueur,
  // qui ouvrait un rectangle muet si la source était invalidée entre le clic et la résolution)
  // n'existe plus depuis `backlog-clic-cluster-territoire`. La garde reste : elle ne coûte
  // rien, et les deux appelants restants construisent leur tableau depuis
  // `queryRenderedFeatures`, dont le contrat de non-vacuité n'est garanti par personne ici.
  if (total === 0) return null
  const triees = [...uniques].sort((a, b) => {
    const ca = cleTemporelle((a.properties ?? a) as Record<string, any>)
    const cb = cleTemporelle((b.properties ?? b) as Record<string, any>)
    return ca < cb ? 1 : ca > cb ? -1 : 0
  })
  const visibles = triees.slice(0, MAX_OBS_AFFICHEES)
  const listeTronquee = total > MAX_OBS_AFFICHEES

  // ── Les TROIS formes d'en-tête (D7) ──────────────────────────────────────
  // Le nombre n'est pas un aveu comptable : 4 704 observations à une coordonnée unique est
  // l'information la plus intéressante du panneau. On l'annonce AVANT toute chose.
  //
  // ⚠️ Piège n° 1 : à N = 1 le libellé s'efface, et la BARRE avec lui (spec
  // `spec-panneau-point-carte-harmonise` : une bande vide de 44 px qui ne portait que la croix).
  // La croix ne retombe pas pour autant sur la première ligne : `Chassis` la pose en absolu
  // et réserve sa gouttière à la liste. Retirer l'une sans l'autre recrée le chevauchement.
  // ⚠️ Piège n° 2 — quand rien n'est tronqué, on n'avoue rien : ni « 12 affichées », ni
  // « les plus récentes ». Un contrat de tri posé sur une liste complète apprend au visiteur
  // à ignorer la ligne, précisément avant le jour où elle dira quelque chose.
  // ⚠️ Piège n° 3 — « à ce point exact », et rien de plus. Nous soupçonnons un centroïde
  // communal ; nous ne le savons pas. On ne met pas une hypothèse dans l'interface. Et on ne
  // le dit que si c'est VRAI : la prop plafonne (un cluster ne le dira jamais), les
  // géométries tranchent (`memeCoordonnee`) — une pile venue d'une requête en pixels peut
  // mélanger deux coordonnées voisines, et l'affirmation serait alors le mensonge d'à côté.
  const aUnPointUnique = pointExact && memeCoordonnee(uniques)
  let libelle: string | null = null
  if (truncated) {
    libelle = `au moins ${fmt(total)} observation${total > 1 ? 's' : ''}${aUnPointUnique ? ' à ce point' : ''}`
  } else if (listeTronquee) {
    libelle = `${fmt(total)} observations${aUnPointUnique ? ' à ce point exact' : ''}`
  } else if (total >= 2) {
    libelle = `${fmt(total)} observations`
  }

  // ⚠️ Jamais de plage sur un jeu TRONQUÉ EN AMONT. L'en-tête vient de dire « au moins N » :
  // la borne basse d'un jeu servi « les 25 000 plus récentes » n'est pas la borne basse des
  // observations, et une plage affichée sans réserve juste en dessous d'un aveu d'incomplétude
  // reprend d'une main ce que l'autre concède.
  const plage = listeTronquee && !truncated ? plageAnnees(uniques) : null

  return (
    <Chassis
      libelle={libelle}
      ariaLabel="Détail des observations"
      onClose={onClose}
      sousTitre={
        listeTronquee ? (
          <>
            {plage && (
              <p className="text-xs text-gray-600 mt-0.5">
                {plage.min === plage.max ? `en ${plage.min}` : `de ${plage.min} à ${plage.max}`}
              </p>
            )}
            {/* Le CONTRAT DE TRI. Sans ces mots, une liste tronquée est un échantillon
                d'origine inconnue — pire qu'une liste absente. Aucun pied de liste en
                revanche : l'en-tête l'a déjà dit, mieux et plus tôt. */}
            <p className="text-xs text-gray-500 italic mt-0.5">
              Les {MAX_OBS_AFFICHEES} plus récentes :
            </p>
          </>
        ) : null
      }
    >
      {visibles.map((f, i) => {
        const p = (f.properties ?? f) as Record<string, any>
        const groupe = p.groupe ?? p.group1_inpn ?? ''
        const couleur = groupeColors[groupe] ?? DEFAULT_COLOR
        const date = formatDate(p)
        // Le placeholder « — » reste pour le territoire (feed à nom attendu), mais ne
        // s'affiche pas quand la date porte déjà le contenu de la ligne : sur une fiche
        // espèce le nom est constant sur toute la carte, l'afficher vingt fois serait
        // absurde et un « — » vingt fois le serait davantage.
        const nom = nomDuPoint(p)
        const nomPrincipal = nom?.principal || (date ? null : '—')
        return (
          <div key={i} data-testid="obs-ligne" className="px-4 py-3">
            {nomPrincipal && (
              <p
                className={`font-semibold text-sm text-gray-800 leading-snug${nom && nom.secondaire === null && nom.italique ? ' italic' : ''}`}
              >
                {nomPrincipal}
              </p>
            )}
            {nom?.secondaire ? (
              <p className="text-xs italic text-gray-500 mt-0.5">{nom.secondaire}</p>
            ) : null}
            {(p.g2 || groupe) && (
              <p className="text-xs mt-0.5 font-medium" style={{ color: couleur }}>
                {p.g2 || groupe}
              </p>
            )}
            {date && <p className="text-sm text-gray-700 mt-0.5">{date}</p>}
          </div>
        )
      })}
    </Chassis>
  )
}

/**
 * Le nom d'une observation du panneau (série `backlog-noms-fr`, D-N1, D-N4, D-N11) : le nom
 * français en principal (`nomFrancaisEspece`, jamais la liste `nom_vern` brute), le latin en
 * second, en italique ; sans nom français, le latin seul, une fois, en italique. `null` quand la
 * feature ne porte aucun nom (fiche espèce : le nom est celui de la page).
 *
 * ⚠️ La route des points (`api/territoires/points`) sert `n = COALESCE(nom_vern, lb_nom)` et
 * `nom_scientifique = lb_nom` : sans `nom_vern`, `n` vaut le latin, et `nomAffichableTaxon` ne
 * le rend qu'une fois (un « nom français » identique au latin n'est pas un second nom). La forme
 * de la réponse, servie depuis l'accesseur de la couche de diffusion, n'a donc pas à changer.
 * `r` (le `cd_ref`) porte la surcharge éditoriale du nom ; il ne quitte jamais la donnée (D-N2).
 */
function nomDuPoint(p: Record<string, any>): NomAffichable | null {
  const latin = typeof p.nom_scientifique === 'string' ? p.nom_scientifique.trim() : ''
  const vern = typeof p.n === 'string' ? p.n : null
  const cdRef = p.r != null && p.r !== '' ? Number(p.r) : NaN
  const nom = nomAffichableTaxon({
    rang: 'espece',
    latin,
    nomVern: vern,
    cdRef: Number.isFinite(cdRef) ? cdRef : null,
  })
  return nom.principal ? nom : null
}

/**
 * Châssis commun : position, fond, barre d'en-tête + croix, zone scrollable.
 *
 * ⚠️ `.modern-card-solid` n'est pas un choix esthétique (AC-4). Le fond translucide
 * précédent (22 % / 6 % de blanc côté popup MapLibre, 72 % + blur côté panneau territoire)
 * laissait transparaître les routes du fond de plan SOUS le texte. Le panneau territoire ne
 * s'était pas encore fait prendre parce qu'il est ancré en bas à droite, souvent sur un
 * aplat clair : c'était un défaut latent, pas une absence de défaut.
 *
 * ⚠️ `print:hidden` (AC-15) : le panneau est la RÉPONSE À UN CLIC. Sur le papier le clic
 * n'existe plus — ni curseur, ni halo, ni point survolé — et l'imprimer revient à imprimer
 * une réponse sans sa question, posée par-dessus la zone que le lecteur voulait regarder.
 * ⛔ Ceci n'est PAS la capture PNG : `mapCapture.ts` et `ChartExportButton` empruntent un
 * autre chemin et restent hors périmètre. Un utilisateur qui exporte volontairement la vue
 * avec un panneau ouvert exporte ce qu'il voit — c'est du WYSIWYG, et c'est légitime.
 * Ne pas « harmoniser » les deux : cela supprimerait la capture annotée de quelqu'un d'autre.
 *
 * `p-0` annule le `padding: 1rem` de `.modern-card` : ce sont les enfants qui portent leur
 * gouttière, sinon la barre décolle des bords et le scroll se décale.
 *
 * Sans libellé ni sous-titre (une observation, liste complète), pas de barre : la croix se pose
 * en absolu dans le coin haut droit (`top-1 right-1` + cible de 44 px : elle finit à 48 px du
 * bord). La liste réserve `pr-12`, soit 48 + 16 (`px-4` des lignes) = 64 px : 16 px d'air entre
 * le texte et la cible. `min-h-13` (52 px) : sur la fiche la ligne n'est qu'une date (46 px), et
 * sans plancher `overflow-hidden` rognerait le bas et les coins arrondis de la cible.
 */
function Chassis({
  libelle,
  ariaLabel,
  sousTitre,
  onClose,
  children,
}: {
  libelle: string | null
  ariaLabel: string
  sousTitre?: React.ReactNode
  onClose: () => void
  children: React.ReactNode
}) {
  const avecBarre = Boolean(libelle) || Boolean(sousTitre)
  const croix = (
    <button
      onClick={onClose}
      className={`text-gray-400 hover:text-gray-600 transition-colors text-base leading-none font-light shrink-0 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}${avecBarre ? '' : ' absolute top-1 right-1 z-10'}`}
      aria-label="Fermer"
    >
      ×
    </button>
  )
  return (
    <div
      data-testid="obs-point-tooltip"
      role="region"
      aria-label={ariaLabel}
      className="modern-card modern-card-solid p-0 print:hidden absolute bottom-14 right-3 z-20 w-[320px] max-h-[55%] flex flex-col overflow-hidden"
    >
      {/* En-tête : la barre n'existe que si elle a quelque chose à dire (D7, piège n° 1). */}
      {avecBarre ? (
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-amber-100/60">
          <div className="min-w-0">
            {libelle && (
              <span className="text-sm font-bold uppercase tracking-wide block" style={{ color: '#a76528' }}>
                {libelle}
              </span>
            )}
            {sousTitre}
          </div>
          {croix}
        </div>
      ) : (
        croix
      )}

      {/* Liste scrollable */}
      <div
        data-testid="obs-point-liste"
        className={`overflow-y-auto flex-1 divide-y divide-amber-50${avecBarre ? '' : ' pr-12 min-h-13'}`}
      >
        {children}
      </div>
    </div>
  )
}
