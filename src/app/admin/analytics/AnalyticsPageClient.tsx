// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Écran « Fréquentation » — la vitrine (story analytics-3, AC5/AC6).
 *
 * Contenu, dans l'ordre et **rien de plus** : ① la phrase copiable, ② quatre cartes,
 * ③ une sparkline, ④ un `<details>` technique, ⑤ l'interrupteur on/off.
 *
 * ⚠️ **Règle de composition, à opposer à toute demande d'ajout** : « si ça ne peut pas entrer
 * dans la phrase copiable, ça ne mérite pas une carte ». Écartés explicitement par le
 * cadrage : taux de rebond, durée de session, sources de trafic, résolutions, funnels, top 20.
 *
 * ⚠️ **Le mot est « visites », jamais « visiteurs »** (§Décision 4) : le cookieless
 * salé-par-jour déduplique DANS la journée et jamais entre les jours (prix assumé de
 * l'exemption CNIL). Un total mensuel est une somme d'uniques quotidiens — l'écrire
 * « N personnes » serait un surcomptage présenté à un élu.
 *
 * ⚠️ **`navigator.clipboard` lève SYNCHRONEMENT hors contexte sécurisé** et il n'existe pas
 * de helper partagé à importer (`writeClipboard` est un `useCallback` local à `PartagerTab`,
 * ne pas le chercher ailleurs). D'où le `try/catch` + `await` ci-dessous, et l'annonce
 * « Copié » **après** confirmation seulement.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ResponsiveLine } from '@nivo/line'
import { Activity, Copy, Eye, Gauge, Smartphone, Sparkles } from 'lucide-react'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, AdminToggle, ChargementAdmin } from '@/components/admin/kit'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import {
  phraseCourte,
  phraseLongue,
  formatMoisFr,
  moisPrecedent,
  type PhraseInput,
} from '@/lib/analytics/phrase'
// `rollup.ts` est un module PUR (aucun `pool`) — importable depuis un Client Component.
import { CIBLES_INTERNES_MAX } from '@/lib/analytics/rollup'
import type { AnalyticsKpi } from '@/lib/analytics/rollup'
// Idem : noyau pur, et c'est LUI qui porte tout ce que les axes racontent (cf. `Sparkline`).
import { echelleSparkline } from '@/lib/analytics/sparklineEchelle'
import NomTaxonAdmin from '@/components/admin/NomTaxonAdmin'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

/** Charge utile de `GET /api/admin/analytics` (contrat AC4). */
export type AnalyticsPayload = Omit<AnalyticsKpi, 'vedette' | 'vedetteCandidats'> & {
  vedette: { cdRef: number; nomVern: string | null; nomValide: string | null; nbVues: number } | null
  /** La lecture serveur a échoué (≠ « rien à montrer ») — cf. la route. */
  erreur: boolean
}

export interface AnalyticsPageClientProps {
  /** Valeur résolue serveur de `analytics_config.enabled` (défaut OFF). */
  initialEnabled: boolean
  /**
   * Le jeton de version de `analytics_config` lu par la page (story backlog-admin-10) : renvoyé au
   * lot pour le contrôle 409. `null` : la ligne n'existe pas ; absent : rien à contrôler.
   */
  initialVersion?: string | null
  /** Story backlog-admin-13c : « Modifié le » de `analytics_config`, déjà formaté (`formaterModifieLe`). */
  initialModifieLe?: string | null
  /** `YYYY-MM` du mois courant, calculé serveur (fuseau unique). */
  moisCourant: string
  /** Les 6 derniers mois, ordre chronologique. */
  moisDisponibles: string[]
}

/**
 * Marges de la sparkline. Constante nommée en tête de fichier — ce composant ne vit PAS sous
 * `src/components/dashboards/`, donc `resolveMargin()` / `ChartRenderContext` ne s'appliquent
 * pas (et ne doivent PAS être câblés ici : ils portent les modes export/plein écran d'un
 * dashboard territoire, qui n'existent pas sur un écran admin).
 *
 * ⚠️ `left` et `bottom` réservent la place des DEUX AXES. Les rogner reprojette les
 * graduations hors du cadre : la courbe reste belle et l'échelle disparaît — exactement
 * l'état d'avant, où le graphe montrait une forme sans jamais dire ni quand ni combien.
 *
 * ⚠️ `left` est dimensionné sur le PIRE libellé, pas sur celui du tenant de dev. Un tenant à
 * cinq chiffres affiche « 12 000 » : ~44 px à `fontSize: 11`, plus `tickPadding: 8`. À 38 px
 * la graduation la plus haute — celle qui porte le chiffre du mois record — sortait du cadre.
 */
const SPARKLINE_MARGIN = { top: 10, right: 16, bottom: 26, left: 56 }

/**
 * Thème Nivo local — les défauts Nivo sont calibrés pour un fond blanc pur, l'admin est
 * translucide sur crème. Les couleurs reprennent l'échelle de gris admin de `globals.css`
 * (`text-gray-400` / `text-gray-500`) : le graphique et le texte qui l'entoure doivent
 * appartenir à la même famille, sinon l'axe paraît soit criard, soit effacé.
 */
const SPARKLINE_THEME = {
  text: { fontSize: 11, fill: '#4b5563' },
  axis: {
    ticks: { line: { stroke: 'transparent' }, text: { fontSize: 11, fill: '#5b6472' } },
    // ⚠️ Opacités remontées de 0,15 / 0,10 à 0,45 / 0,28 — mesuré : l'axe passe de 1,28:1 à
    // 2,25:1 et la grille de 1,17:1 à 1,61:1 contre le fond de card. Aux valeurs d'origine
    // les traits étaient au seuil de l'invisible, ce qui rejouait le défaut d'un cran plus
    // bas sur une story de LISIBILITÉ : les libellés devenaient lisibles, les traits qu'ils
    // désignent ne l'étaient pas.
    //
    // ⚠️ Et volontairement PAS 3:1. Une grille reste RÉCESSIVE : elle ne doit pas concurrencer
    // la donnée. WCAG 1.4.11 vise les objets graphiques *nécessaires à la compréhension* — ici
    // l'information est portée par les libellés d'axe (5,58:1 et 7,05:1, conformes) et par la
    // description textuelle sous le graphe, pas par les traits. Ne pas remonter davantage en
    // croyant « corriger un contraste » : on abîmerait la lecture pour une conformité que ces
    // traits n'ont pas à porter.
    domain: { line: { stroke: 'rgba(45, 80, 22, 0.45)' } },
  },
  grid: { line: { stroke: 'rgba(45, 80, 22, 0.28)', strokeWidth: 1 } },
}

const nombreFr = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

// ─── ① Phrase copiable ───────────────────────────────────────────────────────

function BoutonCopier({
  libelle,
  texte,
  variante = 'primaire',
}: {
  libelle: string
  texte: string
  variante?: 'primaire' | 'secondaire'
}) {
  const [statut, setStatut] = useState<'idle' | 'ok' | 'ko'>('idle')
  const timer = useRef<number | null>(null)

  // Timer nettoyé au démontage : changer de mois dans les 2,5 s après une copie démonte cette
  // carte, et un `setState` sur composant démonté pollue la console (et les tests).
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const copier = useCallback(async () => {
    try {
      // `navigator.clipboard` est `undefined` hors contexte sécurisé et l'accès peut lever
      // SYNCHRONEMENT : le try/catch enveloppe donc l'accès autant que l'await.
      await navigator.clipboard.writeText(texte)
      setStatut('ok')
    } catch {
      // Aucune annonce « Copié » sans confirmation : mentir sur un succès de copie fait
      // coller un presse-papiers vide dans un mail à un élu.
      setStatut('ko')
    }
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatut('idle'), 2500)
  }, [texte])

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={copier}
        className={`inline-flex items-center gap-1.5 py-2 px-4 rounded-lg text-sm font-medium transition-shadow enabled:hover:shadow-md ${
          variante === 'primaire' ? 'text-(--color-on-accent)' : 'text-gray-200 border border-white/20'
        }`}
        style={variante === 'primaire' ? { background: 'var(--color-accent)' } : undefined}
      >
        <Copy size={15} aria-hidden="true" />
        {libelle}
      </button>
      {/* État ANNONCÉ, pas seulement coloré (a11y AC6). */}
      <span aria-live="polite" className="text-xs text-gray-400">
        {statut === 'ok' && 'Copié'}
        {statut === 'ko' && 'Copie impossible, sélectionnez le texte'}
      </span>
    </span>
  )
}

function CartePhrase({ data }: { data: AnalyticsPayload }) {
  const input: PhraseInput = {
    mois: data.mois,
    enCours: data.enCours,
    vide: data.vide,
    visites: data.visites,
    deltaPct: data.deltaPct,
    pctMobile: data.pctMobile,
    vedette: data.vedette
      ? { cdRef: data.vedette.cdRef, nomVern: data.vedette.nomVern, nomValide: data.vedette.nomValide }
      : null,
    ficheTop: data.ficheTop,
  }
  const courte = phraseCourte(input)
  const longue = phraseLongue(input)

  return (
    // admin-ui-exempt: bloc de la VITRINE de consultation (story analytics-3), pas une carte de
    // réglage : la phrase est son contenu, elle n'a ni titre ni date.
    <div className="modern-card p-6 space-y-4">
      <p className="text-lg leading-relaxed text-gray-100">
        {courte.nomScientifique ? (
          <>
            {courte.texte.split(courte.nomScientifique)[0]}
            <em>{courte.nomScientifique}</em>
            {courte.texte.split(courte.nomScientifique)[1]}
          </>
        ) : (
          courte.texte
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <BoutonCopier libelle="Copier" texte={courte.texte} />
        <BoutonCopier libelle="Copier version longue" texte={longue.texte} variante="secondaire" />
      </div>
    </div>
  )
}

// ─── ② Les quatre cartes ─────────────────────────────────────────────────────

function Carte({
  titre,
  icone,
  children,
}: {
  titre: string
  icone: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="modern-card p-5 space-y-1">
      <p className="text-xs uppercase tracking-wider text-gray-400 flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-flex" style={{ color: 'var(--color-accent-ink)' }}>
          {icone}
        </span>
        {titre}
      </p>
      {children}
    </div>
  )
}

function MiniatureVedette({ cdRef }: { cdRef: number }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    // Réutilise TELLE QUELLE la route media existante (déjà gracieuse, déjà filtrée par la
    // licence du tenant) — ne jamais requêter `taxon_media` en direct depuis ici.
    const controller = new AbortController()
    // preview-fetch-exempt: écran ADMIN — `/admin/analytics` fait partie des chemins
    // explicitement FERMÉS en bac à sable (`CHEMINS_ADMIN_FERMES_EN_SANDBOX`, BAS-3), donc aucun
    // visiteur prévisualisant ne l'atteint. La route est publique, mais le décor d'une
    // prévisualisation n'a rien à faire dans un back-office qui doit montrer la base RÉELLE.
    fetch(`/api/especes/${cdRef}/media/`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { photos: [] }))
      .then((j: { photos?: { url?: string }[] }) => setUrl(j.photos?.[0]?.url ?? null))
      .catch(() => setUrl(null))
    return () => controller.abort()
  }, [cdRef])

  if (!url) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      aria-hidden="true"
      className="w-12 h-12 rounded-lg object-cover shrink-0"
    />
  )
}

function Cartes({ data }: { data: AnalyticsPayload }) {
  // « Citron (Gonepteryx rhamni) », ou le latin seul en italique (backlog-noms-fr-4, D-N13) :
  // le nom français de l'espèce, jamais la liste `nom_vern` brute de TaxRef.
  const latinVedette = data.vedette?.nomValide?.trim() || null
  const nomVedette = data.vedette
    ? nomAffichableTaxon({ rang: 'espece', latin: latinVedette ?? '', nomVern: data.vedette.nomVern, cdRef: data.vedette.cdRef })
    : null
  const vedetteNommee = nomVedette !== null && nomVedette.principal.trim() !== ''

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* 1 — Visites. Le mot est « visites » (§Décision 4). */}
      <Carte titre="Visites" icone={<Activity size={14} />}>
        <p className="text-3xl font-semibold text-gray-100">{nombreFr(data.visites)}</p>
        {/* Delta 0 ⇒ « stable », JAMAIS « +0 % » : la phrase copiable, juste au-dessus, dit
            déjà « stable » dans ce cas (test dédié dans `phrase.test.ts`). Deux textes
            contradictoires sur le même chiffre dans le même écran est un défaut de confiance. */}
        {data.deltaPct !== null && data.deltaPct !== 0 && (
          <p
            className="text-xs font-medium"
            style={{ color: data.deltaPct > 0 ? '#4ade80' : '#f87171' }}
          >
            {data.deltaPct > 0 ? '+' : '−'}
            {nombreFr(Math.abs(data.deltaPct))} % vs {formatMoisFr(moisPrecedent(data.mois))}
          </p>
        )}
        {data.deltaPct === 0 && (
          <p className="text-xs font-medium text-gray-400">
            stable vs {formatMoisFr(moisPrecedent(data.mois))}
          </p>
        )}
        {/* ⚠️ `Math.round` rend 0 dès que la moyenne passe sous 0,5 : « 10 Visites » suivi de
            « ≈ 0 par jour » est un zéro dans une vitrine qui promet de n'en jamais montrer
            (AC6a), et c'est le cas de TOUT tenant qui démarre. */}
        <p className="text-xs text-gray-500">
          {data.visitesParJourMoyen === 0
            ? "moins d'une par jour"
            : `≈ ${nombreFr(data.visitesParJourMoyen)} par jour`}
        </p>
      </Carte>

      {/* 2 — Espèce vedette (classée par nb_visitors, pas nb_events). */}
      <Carte titre="Espèce vedette" icone={<Sparkles size={14} />}>
        {data.vedette && vedetteNommee && nomVedette ? (
          <div className="flex items-center gap-3">
            <MiniatureVedette cdRef={data.vedette.cdRef} />
            <div className="min-w-0">
              <p className="text-lg font-semibold text-gray-100 truncate">
                <NomTaxonAdmin nom={nomVedette} />
              </p>
              <p className="text-xs text-gray-500">
                {nombreFr(data.vedette.nbVues)} {data.vedette.nbVues === 1 ? 'visite' : 'visites'}
              </p>
            </div>
          </div>
        ) : (
          // Identité irrésolvable ⇒ état d'attente digne. JAMAIS « undefined », jamais un
          // cd_ref nu montré à un élu (AC6b).
          //
          // ⚠️ Deux messages, pas un. « Aucune fiche consultée » est FAUX quand une fiche l'a
          // bien été mais que son identité n'a pas pu être résolue (taxref partiel sur une
          // instance mdv, rang supra écarté, requête en échec) : l'écran affirmerait une
          // non-consultation qui n'a pas eu lieu.
          <p className="text-sm text-gray-500">
            {data.vedette
              ? 'La fiche la plus consultée ce mois-ci n’a pas pu être identifiée.'
              : 'Aucune fiche espèce n’a encore été consultée ce mois-ci.'}
          </p>
        )}
      </Carte>

      {/* 3 — Pages explorées : le SEUL chiffre en événements de la vitrine, et c'est légitime. */}
      <Carte titre="Pages explorées" icone={<Eye size={14} />}>
        <p className="text-3xl font-semibold text-gray-100">{nombreFr(data.pagesExplorees)}</p>
        <p className="text-xs text-gray-500">consultations de pages</p>
        {data.vuesEmbed > 0 && (
          // Ferme la dette héritée d'analytics-2 : les vues d'embed sont comptées par IFRAME,
          // pas par vue humaine. Elles restent montrées (rayonnement réel chez un partenaire).
          //
          // ⚠️ **Cette micro-ligne est ICI, et pas sous « Visites ».** `vuesEmbed` est un
          // `nb_events` ; « Visites » est un `nb_visitors`. Le mot « dont » y affirmerait une
          // inclusion entre deux grandeurs de nature différente — et `vuesEmbed` peut
          // parfaitement DÉPASSER `visites` (1 visiteur × une page partenaire à 5 iframes ⇒
          // « 1 visite, dont 5 vues intégrées »). Sous « Pages explorées », les deux chiffres
          // sont dans la même unité et l'inclusion est vraie.
          <p className="text-xs text-gray-500">
            dont {nombreFr(data.vuesEmbed)} vues intégrées sur des sites partenaires
          </p>
        )}
      </Carte>

      {/* 4 — Part mobile. `null` ⇒ « — », jamais « 0 % » (AC6e). */}
      <Carte titre="Sur téléphone" icone={<Smartphone size={14} />}>
        <p className="text-3xl font-semibold text-gray-100">
          {data.pctMobile === null ? '—' : `${nombreFr(data.pctMobile)} %`}
        </p>
        <p className="text-xs text-gray-500">
          {data.pctMobile === null
            ? 'Pas encore de visite à répartir'
            : 'des visites viennent d’un téléphone'}
        </p>
      </Carte>
    </div>
  )
}

// ─── ③ Sparkline ─────────────────────────────────────────────────────────────

function Sparkline({ serie }: { serie: AnalyticsPayload['serie'] }) {
  const descriptionId = useId()
  // ⚠️ Tout ce qui décide de ce que les axes RACONTENT vit dans `echelleSparkline`, un noyau
  // pur, et non ici : `ResponsiveLine` est mocké dans les tests de cet écran, donc rien de ce
  // qui serait calculé dans ce composant ne serait prouvable. Cf. `sparklineEchelle.test.ts`.
  const { points, ticksY, maxY } = useMemo(() => echelleSparkline(serie), [serie])
  const data = useMemo(() => [{ id: 'visites', data: points }], [points])

  return (
    <div className="modern-card p-5">
      <p className="text-xs uppercase tracking-wider text-gray-400 mb-2">Six derniers mois</p>
      {/* La description est POINTÉE (`aria-labelledby`), pas dupliquée en `aria-label` : sinon
          un lecteur d'écran énonce deux fois la même liste de chiffres, la seconde parce que le
          paragraphe visible la porte déjà. */}
      <div className="h-40" role="img" aria-labelledby={descriptionId}>
        <DashboardErrorBoundary statKey="analytics-sparkline">
          <ResponsiveLine
            data={data}
            margin={SPARKLINE_MARGIN}
            theme={SPARKLINE_THEME}
            // Domaine BORNÉ à la valeur réelle du mois le plus fort, jamais arrondi vers le
            // haut : un axe qui plafonne à 15 quand le mois a fait 13 fait mentir la vitrine.
            //
            // ⚠️ `nice: false` N'EST PAS FACULTATIF, et son oubli est MUET. `linearScaleDefaults`
            // de `@nivo/scales` porte `nice: true`, et `.nice()` est appliqué APRÈS le
            // `.domain([min, max])` — donc `max: 394` (le chiffre KPI réel de cet écran) rend
            // un domaine `[0, 400]`, et `max: 42` rend `[0, 45]`. Le plafond « chiffre réel »
            // était donc faux dans le cas général tout en restant vrai sur `13` et `600`, les
            // deux seules valeurs que la matrice d'I/O et la fixture de test emploient — et
            // que `.nice()` laisse justement inchangées. Le test assertait la PROP, pas le
            // domaine : il ne pouvait pas voir la différence.
            yScale={{ type: 'linear', min: 0, max: maxY, nice: false }}
            axisTop={null}
            axisRight={null}
            // ⚠️ `format` aligné sur le reste de la page (`nombreFr`) : sans lui l'axe écrivait
            // « 12000 » sous des KPI qui affichent « 12 000 ». Deux façons d'écrire le même
            // nombre à 3 cm l'une de l'autre, sur l'écran qu'on montre à un élu.
            axisLeft={{ tickValues: ticksY, tickSize: 0, tickPadding: 8, format: nombreFr }}
            axisBottom={{ tickSize: 0, tickPadding: 8 }}
            gridYValues={ticksY}
            enableGridX={false}
            enableGridY
            enablePoints
            pointSize={8}
            pointBorderWidth={2}
            pointBorderColor={{ from: 'serieColor' }}
            pointColor="#ffffff"
            enableArea
            areaOpacity={0.15}
            curve="monotoneX"
            colors={['var(--color-accent-ink)']}
            // Pas de tooltip : sous `role="img"` il promettrait une interaction inatteignable
            // au clavier. Les axes et la description ci-dessous portent déjà toute la donnée.
            isInteractive={false}
            animate={false}
          />
        </DashboardErrorBoundary>
      </div>
      {/* Description textuelle ÉQUIVALENTE : une sparkline sans axes n'est lisible que par
          quelqu'un qui la voit (a11y AC6). */}
      <p id={descriptionId} className="text-xs text-gray-500 mt-1">
        {descriptionSerie(serie)}
      </p>
    </div>
  )
}

function descriptionSerie(serie: AnalyticsPayload['serie']): string {
  return (
    'Visites par mois : ' +
    serie.map((p) => `${formatMoisFr(p.mois)} ${nombreFr(p.visites)}`).join(', ') +
    '.'
  )
}

// ─── ④ Détails techniques ────────────────────────────────────────────────────

function DetailsTechniques({ data }: { data: AnalyticsPayload }) {
  const t = data.technique
  return (
    // `<details>`/`<summary>` NATIF (pas d'accordéon maison) — a11y sans code.
    // Visible pour TOUT admin (décision PO : pas de gate opérateur).
    <details className="modern-card p-5">
      <summary className="cursor-pointer text-sm font-medium text-gray-300">
        Détails techniques
      </summary>
      <div className="mt-4 space-y-5 text-xs text-gray-400">
        {/* ⚠️ Le mot est « visites », y compris ici. Les nombres affichés sont des sommes SUR
            TOUS LES JOURS du mois : les appeler « visiteurs » réintroduirait, dans le seul
            endroit où du cambouis était autorisé, le glissement « uniques/jour → personnes »
            que §Décision 4 interdit partout ailleurs. */}
        <p>
          Chiffres bruts du mois, <strong>bots inclus</strong> (les cartes ci-dessus les
          excluent). Une « visite » = un visiteur distinct dans la journée (déduplication
          cookieless intra-jour), sommé sur les jours du mois ; ces nombres ne s&apos;additionnent
          pas d&apos;une cible à l&apos;autre.
        </p>

        <TableTechnique
          titre="Par jour"
          entetes={['Jour', 'Visites', 'Pages']}
          lignes={t.parJour.map((j) => [j.jour, nombreFr(j.visites), nombreFr(j.pages)])}
        />
        <TableTechnique
          titre="Par appareil"
          entetes={['Appareil', 'Visites']}
          lignes={t.parDevice.map((d) => [d.device, nombreFr(d.visites)])}
        />
        <TableTechnique
          titre="Par type d’événement"
          entetes={['Type', 'Événements', 'Visites']}
          lignes={t.parEventType.map((e) => [
            e.eventType,
            nombreFr(e.evenements),
            nombreFr(e.visiteurs),
          ])}
        />
        <TableTechnique
          titre="Cibles les plus consultées"
          entetes={['Type', 'Cible', 'Événements', 'Visites']}
          lignes={t.topCibles.map((c) => [
            c.eventType,
            c.target,
            nombreFr(c.evenements),
            nombreFr(c.visiteurs),
          ])}
        />
        {/* Agrégat B — interactions internes (story analytics-4). ICI et NULLE PART AILLEURS :
            un filtre appliqué n'est pas une visite, et la question à laquelle ces deux tables
            répondent (« quelle fonctionnalité sert vraiment ? ») est du pilotage produit, pas
            de la fréquentation servie au tenant.
            ⚠️ Les trois phrases ci-dessous ne sont pas du confort de lecture : sans elles,
            l'admin lit ces tableaux de travers. (1) le tri porte sur « Visites » alors que la
            première colonne chiffrée est « Activations » ; (2) une désactivation compte comme
            une activation (c'est l'intérêt porté à la visu qu'on mesure, pas son état) ; (3) une
            clé JAMAIS activée est ABSENTE, elle n'est pas en fond de liste. */}
        <p>
          Interactions dans l&apos;interface, <strong>pilotage produit</strong>, pas
          fréquentation : un filtre appliqué n&apos;est pas une visite et n&apos;entre dans aucun
          chiffre ci-dessus. Listes classées par <em>visiteurs distincts</em> (colonne
          « Visites »), pas par activations. Ouvrir <em>puis refermer</em> une visualisation
          compte deux activations : on mesure l&apos;intérêt qu&apos;elle suscite, pas son état
          final. Une clé <strong>absente</strong> de la liste n&apos;a reçu aucune activation sur
          le mois.
        </p>
        <TableTechnique
          titre={titreCiblesInternes('Filtres les plus utilisés', t.parFiltre.length)}
          entetes={['Clé', 'Activations', 'Visites']}
          lignes={t.parFiltre.map((f) => [
            f.target,
            nombreFr(f.evenements),
            nombreFr(f.visiteurs),
          ])}
        />
        <TableTechnique
          titre={titreCiblesInternes('Visualisations les plus activées', t.parStat.length)}
          entetes={['Clé', 'Activations', 'Visites']}
          lignes={t.parStat.map((s) => [s.target, nombreFr(s.evenements), nombreFr(s.visiteurs)])}
        />
        <p>
          Vues intégrées (iframes sur des sites partenaires) : {nombreFr(data.vuesEmbed)}. Chaque
          iframe compte comme une vue ; une page partenaire qui en intègre plusieurs en produit
          autant.
        </p>
      </div>
    </details>
  )
}

/**
 * Titre d'une table d'interactions internes — **annonce la troncature au lieu de la taire**
 * (story analytics-4). Un plafond silencieux se lit comme « voilà tout », ce qui est exactement
 * le mensonge que le reste de cet écran s'interdit. Le plafond n'est atteint que par une
 * cardinalité anormale (le vocabulaire réel du dépôt fait ~80 clés), donc la mention n'apparaît
 * jamais sur une instance saine — et quand elle apparaît, elle est l'information la plus utile
 * de la table.
 */
function titreCiblesInternes(base: string, nbLignes: number): string {
  return nbLignes >= CIBLES_INTERNES_MAX
    ? `${base}, liste tronquée aux ${nombreFr(CIBLES_INTERNES_MAX)} premières cibles`
    : base
}

function TableTechnique({
  titre,
  entetes,
  lignes,
}: {
  titre: string
  entetes: string[]
  lignes: string[][]
}) {
  return (
    <div>
      <p className="font-medium text-gray-300 mb-1">{titre}</p>
      {lignes.length === 0 ? (
        <p className="text-gray-500">Aucune donnée.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                {entetes.map((e) => (
                  <th key={e} className="font-normal text-gray-500 pr-4 pb-1">
                    {e}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l, i) => (
                <tr key={i}>
                  {l.map((c, j) => (
                    <td key={j} className="pr-4 py-0.5 font-mono">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── ⑤ Interrupteur on/off ───────────────────────────────────────────────────

function SectionMesure({
  enabled,
  mesureActive,
  onToggle,
  saving,
  modifieLe,
}: {
  /** La position de l'interrupteur : le BROUILLON (story backlog-admin-10). */
  enabled: boolean
  /** La mesure telle qu'ENREGISTRÉE : la phrase d'attente ne promet rien avant « Enregistrer ». */
  mesureActive: boolean
  onToggle: () => void
  saving: boolean
  modifieLe: string | null
}) {
  // Story backlog-admin-13c : la carte et l'interrupteur du kit (`AdminToggle`, vrai
  // `role="switch"`, libellé cliquable), qui reprennent la sémantique corrigée ici en analytics-3.
  return (
    <AdminCard titre="Mesure d’audience" icone={Gauge} modifieLe={modifieLe}>
      <AdminToggle
        libelle="Mesurer la fréquentation"
        aide="Sans cookie, sans bandeau de consentement, aucune adresse IP conservée. Mesure d’audience exemptée de consentement (CNIL)."
        actif={enabled}
        disabled={saving}
        onChange={onToggle}
      />
      {enabled && mesureActive && (
        <p className="text-xs text-(--admin-text-muted)">
          Les premières mesures apparaîtront dès les prochaines visites.
        </p>
      )}
    </AdminCard>
  )
}

// ─── L'écran ─────────────────────────────────────────────────────────────────

export function AnalyticsPageClient({
  initialEnabled,
  initialVersion,
  initialModifieLe = null,
  moisCourant,
  moisDisponibles,
}: AnalyticsPageClientProps) {
  // `enabled` : la mesure telle qu'ENREGISTRÉE. C'est elle qui décide de la vitrine et du chargement
  // des chiffres ; l'interrupteur, lui, montre le brouillon.
  const [enabled, setEnabled] = useState(initialEnabled)
  const [mois, setMois] = useState(moisCourant)
  const [modifieLe, setModifieLe] = useState<string | null>(initialModifieLe)

  /**
   * Story backlog-admin-10 (AC9, S3-D1) : **plus d'autosave** : l'interrupteur modifie le brouillon,
   * la barre enregistre. La vitrine bascule sur le succès seulement (cette page est fermée en bac à
   * sable, une capture n'y arrive jamais).
   */
  const draft = useAdminDraft({
    apresSucces: (res, envoyes) => {
      const ecrit = envoyes.analytics_config as { enabled?: boolean } | undefined
      if (typeof ecrit?.enabled === 'boolean') setEnabled(ecrit.enabled)
      const date = formaterModifieLe(res.updated_at?.analytics_config)
      if (date) setModifieLe(date)
    },
  })
  const { charger, modifier } = draft
  useEffect(() => {
    charger('analytics_config', { enabled: initialEnabled }, initialVersion)
  }, [charger, initialEnabled, initialVersion])
  const enabledBrouillon = draft.valeur<{ enabled: boolean }>('analytics_config')?.enabled ?? initialEnabled

  // Analytics OFF ⇒ on ne charge RIEN : pas de vitrine à zéros, pas de round-trip inutile.
  const { data, isLoading, error } = useAbortableLoad<AnalyticsPayload | null>(
    async (signal) => {
      if (!enabled) return null
      // preview-fetch-exempt: branche `/api/admin` — le middleware y efface le header, et
      // `/admin/analytics` est fermé en bac à sable (BAS-3). Voir aussi BAS-2, D13.
      const res = await fetch(`/api/admin/analytics/?mois=${encodeURIComponent(mois)}`, { signal })
      if (!res.ok) throw new Error('Chargement impossible')
      return (await res.json()) as AnalyticsPayload
    },
    [enabled, mois],
  )

  const basculer = useCallback(() => {
    modifier<{ enabled: boolean }>('analytics_config', (c) => ({ ...c, enabled: !c.enabled }))
  }, [modifier])

  const saving = draft.enCours
  // La page est fermée en bac à sable : le transport du preview n'y sert jamais.
  const barre = <SaveBar draft={draft} previewDisponible={false} />

  // ── Analytics OFF : l'interrupteur et une explication, rien d'autre ──────────
  if (!enabled) {
    return (
      <div className="space-y-6">
        <AdminNotice ton="info">
          La mesure de fréquentation est <strong>désactivée</strong>. Activez-la ci-dessous
          pour savoir combien de personnes consultent votre observatoire, quelles espèces les
          intéressent, et pouvoir le montrer.
        </AdminNotice>
        <SectionMesure enabled={enabledBrouillon} mesureActive={enabled} onToggle={basculer} saving={saving} modifieLe={modifieLe} />
        {barre}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Sélecteur de mois + badge « en cours » */}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="analytics-mois" className="text-xs text-gray-400">
          Mois
        </label>
        <select
          id="analytics-mois"
          value={mois}
          onChange={(e) => setMois(e.target.value)}
          className="px-3 py-2 rounded-lg bg-white/5 border border-white/15 text-sm text-gray-100 focus:outline-none focus:border-white/40"
        >
          {[...moisDisponibles].reverse().map((m) => (
            <option key={m} value={m}>
              {formatMoisFr(m)}
            </option>
          ))}
        </select>
        {mois === moisCourant && (
          <span className="text-[11px] px-2 py-0.5 rounded-full border border-white/20 text-gray-300">
            en cours
          </span>
        )}
      </div>

      {isLoading && <ChargementAdmin hauteurs={['h-32']} />}

      {/* ⚠️ Deux sources d'échec, un seul rendu : le fetch qui rate (`error`) ET la lecture
          serveur qui rate en rendant quand même 200 (`data.erreur`). Sans la seconde, un
          timeout de pool sur un tenant qui a un an d'historique afficherait « Vos premières
          statistiques apparaîtront ici » — un mensonge produit par une panne. */}
      {!isLoading && (error || data?.erreur) && (
        <AdminNotice ton="erreur">
          Les chiffres n&apos;ont pas pu être chargés. Rechargez la page dans un instant.
        </AdminNotice>
      )}

      {!isLoading && !error && data && !data.erreur && data.vide && (
        // AC6a — carte d'attente CHALEUREUSE. Jamais un écran cassé, jamais une grille de
        // « 0 », jamais « NaN % ».
        <div className="modern-card p-8 text-center space-y-2">
          <Activity
            size={28}
            aria-hidden="true"
            className="mx-auto"
            style={{ color: 'var(--color-accent-ink)' }}
          />
          <p className="text-base text-gray-200">
            Vos premières statistiques apparaîtront ici dès les prochaines visites.
          </p>
          <p className="text-xs text-gray-500">
            La mesure est active : il suffit que quelqu&apos;un consulte votre observatoire.
          </p>
        </div>
      )}

      {!isLoading && !error && data && !data.erreur && !data.vide && (
        <>
          <CartePhrase data={data} />
          <Cartes data={data} />
          <Sparkline serie={data.serie} />
          <DetailsTechniques data={data} />
        </>
      )}

      <SectionMesure enabled={enabledBrouillon} mesureActive={enabled} onToggle={basculer} saving={saving} modifieLe={modifieLe} />
      {barre}
    </div>
  )
}
