# Kit d'interface de l'admin

Comment construire une page de l'admin (`src/app/admin/**`) : son en-tête, ses cartes, ses interrupteurs, sa date de modification et la règle de grille qui les dispose.
Le kit vit dans `src/components/admin/kit/`. On l'importe par `@/components/admin/kit`.

Origine : séance de travail du 2026-10-02 (sujet S3, décisions S3-D4 et S3-D5), story `backlog-admin-09-kit-ui`.
Garde : `src/components/admin/__tests__/adminUiCliquet.test.ts`.

---

## Les composants

| Composant | Rôle | Props |
|---|---|---|
| `AdminPage` | conteneur de page : un h1 avec l'icône du menu, la phrase de description, les cartes | `titre`, `description` (obligatoire), `href`, `children` |
| `AdminCard` | une carte par sujet : icône et titre, « Modifié le » juste dessous, puis l'aide. `repliable` (story backlog-admin-14b, pages les plus lourdes seulement : Page Espèces, Boutons et filtres) : le titre devient un bouton `aria-expanded`/`aria-controls`, la carte s'ouvre dépliée, état non persisté. Repliée avec `modifiee`, l'en-tête affiche « Modifiée, non enregistrée » | `titre`, `icone`, `modifieLe?`, `description?`, `repliable?`, `modifiee?`, `children` |
| `AdminToggle` | interrupteur : vrai `<button role="switch" aria-checked>`, libellé cliquable, Espace et Entrée basculent | `libelle`, `aide?`, `actif`, `onChange(suivant)`, `disabled?` |
| `PisteInterrupteur` | la piste et la pastille seules, pour un `role="switch"` nommé par `aria-label` hors d'`AdminToggle` (une représentation du composeur de l'arbre, dont le titre est écrit à côté). Le bouton qui la porte est `relative` (story backlog-admin-13c) | `actif` |
| `ToggleList` | liste d'interrupteurs d'une carte, sur une ou deux colonnes selon la règle 2 | `elements`, `onChange(cle, suivant)` |
| `ModifiedAt` | « Modifié le JJ/MM/AAAA à HH:MM », rien si `null` | `valeur` |
| `EnTeteAdmin` | fil d'Ariane « Groupe › Page » puis le h1 à l'icône du menu. `AdminPage` le rend, une page pas encore migrée le rend seul (story 14a) | `titre`, `href`, `children?` |
| `BoutonEnregistrer` | « Enregistrer » aligné à droite, aux couleurs d'accent du tenant. Depuis la story 13c, plus aucune page ne l'emploie pour enregistrer (la barre s'en charge). L'aperçu de Couleurs le montre, pour juger l'accent | `onClick`, `enCours`, `disabled?` |
| `ChargementAdmin`, `ErreurChargementAdmin` | squelette pendant le chargement, carte d'erreur si la configuration n'a pu être lue | `hauteurs?`. Aucune |
| `ReglageCouleur` | réglage d'une couleur d'interface (story backlog-admin-20) : sélecteur, champ hex à 6 chiffres, « Rétablir la couleur par défaut » qui retire le champ du thème, jamais le défaut écrit en base. Sans aperçu propre, celui de la page Couleurs suffit. Story backlog-admin-21 : `lisibilite` ajoute le badge de lisibilité (`BadgeLisibilite`), cité par les deux champs | `libelle`, `valeur?`, `defaut`, `onChange(couleur)`, `onRetablir()`, `note?`, `lisibilite?` (`'texte'` 4,5:1 ou `'composant'` 3:1) |

`AdminPage` lit l'icône du h1 dans le registre de navigation `src/components/admin/adminNav.ts`, le même que lit le menu (`AdminSidebar`) : `href` n'accepte qu'un chemin présent au registre. Une page neuve s'ajoute donc d'abord au registre, dans le groupe de son monde (story backlog-admin-14a : Général, Apparence, Territoires, Espèces, Fonctions et suivi, Sécurité). Le registre donne aussi le fil d'Ariane et le titre du document (« Territoires › Graphiques »).

Les teintes du kit sont écrites une seule fois, dans `kit/teintes.ts` : le texte lit les jetons produit, l'état des interrupteurs les encres du tenant (section suivante).

```tsx
import { Layers } from 'lucide-react'
import { AdminPage, AdminCard, ToggleList } from '@/components/admin/kit'

<AdminPage
  titre="Territoires"
  description="Ce que vos visiteurs voient : les types de territoire proposés dans le sélecteur, et leur ordre."
  href="/admin/territoires"
>
  <AdminCard titre="Types de territoire" icone={Layers} modifieLe={updatedAt} description="Activer, désactiver et réordonner…">
    …
  </AdminCard>
</AdminPage>
```

Page pilote : `src/app/admin/territoires/TypesTerritoirePanel.tsx` (page serveur `page.tsx`).

---

## Jetons, messages et interrupteurs (story backlog-admin-11, contrôles revus le 2026-10-20)

La marque du tenant habille, elle ne porte jamais le sens. Le texte et les messages lisent une palette **produit**, fixe, définie une fois sur `:root` dans `src/styles/globals.css` (garde `src/styles/__tests__/adminJetonsSemantiques.test.ts`). L'état des contrôles, lui, lit l'accent du tenant depuis le 2026-10-20 (plus bas) :

| Jeton | Rôle | Valeur | Ratio sur `#f7f7f6` |
|---|---|---|---|
| `--admin-text` | texte courant | `#1f2937` | 13,69:1 |
| `--admin-text-muted` | texte secondaire, aide | `#4b5563` | 7,05:1 |
| `--admin-note` | information | `#314158` | 9,66:1 |
| `--admin-warning` | avertissement | `#973c00` | 6,61:1 |
| `--admin-danger` | erreur | `#c10007` | 5,99:1 |
| `--admin-success` | succès | `#016630` | 6,65:1 |

Une ligne neuve écrit `text-(--admin-note)`, jamais une classe de palette brute (`text-amber-800`, `text-gray-400`, `text-white/60`) : le cliquet de `adminContrasteTeintes.test.ts` les compte dans tout l'admin et le compte ne peut que baisser. Même valve que le cliquet du kit, `admin-ui-exempt: <raison>`, motif obligatoire.

**Un message passe par `AdminNotice`** (`src/components/admin/AdminNotice.tsx`) : `ton` vaut `info`, `avertissement`, `erreur` ou `succes`. Chaque ton a son icône, un libellé lu par les lecteurs d'écran (« Information : »…), un fond teinté à 8 % et un liseré à gauche. Une note posée au chargement de la page est une `info` (ardoise). L'ambre est réservé aux vrais avertissements. `annonce` l'annonce à son apparition (`role="status"`), jamais par défaut. `element="span"` dans un contenu de phrase, un `<button>` par exemple.

```tsx
<AdminNotice ton="info" className="mt-2">
  Placé sous le titre, le bandeau complet remplace les deux chiffres de l’en-tête…
</AdminNotice>
```

**Les couleurs du tenant passent par leurs encres** (story backlog-admin-08). Un texte, une icône ou une bordure d'état de l'admin lit `var(--color-accent-ink)` ou `var(--color-primary-ink)`, jamais la couleur brute : un accent jaune ou un primaire pastel la rendrait illisible. Un contrôle actif lit l'encre d'ACCENT (depuis le 2026-10-20, table plus bas), à une exception près : la piste « Visible par défaut » de la liste triable lit l'encre du PRIMAIRE, pour ne pas se confondre avec « Activée ». Une case, un radio ou un curseur natif ne porte aucune classe de couleur, la règle `.admin-encres` de `globals.css` la lui donne. Un aplat (bouton, pastille, segment choisi) garde la couleur brute en fond et pose son texte avec `text-(--color-on-accent)` (ou `text-(--color-on-primary)` pour un aplat de primaire, qu'aucun contrôle de l'admin n'emploie plus). Son survol est une ombre (`enabled:hover:shadow-md`), jamais `hover:opacity-*`, qui ferait baisser le contraste. `STYLE_ICONE` (`kit/teintes.ts`) lit l'encre de l'accent. Garde : `themeEncreCablage.test.ts`, valve `theme-encre-exempt: <raison>`. Valeurs et calcul : [theme.md](../admin-config/theme.md#encres-de-ladmin-story-08).

**Les contrôles actifs lisent l'accent du tenant** (décision du 2026-10-20, qui renverse la story 11 pour l'état des contrôles. Rupture et limites : [theme.md](../admin-config/theme.md#rupture-de-statu-quo-délibérée--contrôles-de-ladmin-à-laccent-du-tenant-2026-10-20)) :

| Contrôle | Couleur | Au thème par défaut |
|---|---|---|
| Piste d'un interrupteur activé (`STYLE_INTERRUPTEUR_ACTIF`. L'interrupteur CSS de la page Sécurité, `peer-checked:bg-(--color-accent-ink)`, était `bg-green-600`) | `var(--color-accent-ink)` | `#a46225` (était `#2d5016`) |
| Piste « Visible par défaut » allumée (`STYLE_INTERRUPTEUR_DEFAUT`) | `var(--color-primary-ink)` | `#2d5016` (était `#c47d02`) |
| Case, radio, curseur natifs | AUCUNE classe ni `accentColor` : la règle `.admin-encres :is(input[type=checkbox], input[type=radio], input[type=range]):not([data-apercu-site] *)` de `globals.css` (`@layer base`), seule source | `#a46225` |
| « Enregistrer » de la barre, `BoutonEnregistrer`, « Connexion » (aplats) | fond `--color-accent`, texte `--color-on-accent`, survol par une ombre | `#a76528`, blanc |
| Segment choisi (`RampPicker`, Clair / Sombre de `ChoroplethStyleEditor`, disponibilité de `SortableToggleList`), pastille d'aperçu de la carte d'accueil | fond `--color-accent`, texte `--color-on-accent`, jamais `text-white` | `#a76528`, blanc |
| Boutons secondaires (« Annuler », « Prévisualiser », « Rester », proposition de région de la page Espèces) | bordure, texte et contour de focus `--color-accent-ink`, fond BLANC, survol par une ombre (`enabled:hover:shadow-md`), jamais de voile | `#a46225` |
| Carte d'option cochée, radio maison choisi (composeur de l'arbre, page Couleurs, périmètre de l'accueil, carte d'accueil), icône choisie | bordure (ou contour) et point `--color-accent-ink`, fond `.voile-accent`. Le TEXTE de la carte lit un jeton de texte (`--admin-text`…), jamais l'encre | `#a46225`, voile d'accent à 8 % |
| Filet de la barre | `border-(--color-accent-ink)/25` | |
| Ligne d'insertion du composeur | `bg-(--color-accent-ink)` | `#a46225` |

Une piste, une case, une bordure ou un point de radio lit une ENCRE, jamais la couleur brute (`--color-accent`, `--color-primary`) : un accent pâle la rendrait illisible. Le kit référence les encres directement, sans alias déclaré dans la feuille : calculé sur l'élément qui le déclare (`:root`, l'enveloppe `.admin-encres`), il ignorerait les encres du brouillon que la vignette de la page Couleurs pose plus bas en style en ligne.

**Un fond teinté passe par le voile**, `.voile-accent` (état choisi), jamais par un utilitaire : `hover:bg-[color-mix(…)]`, `bg-(--color-accent)/20` ou `bg-(--color-accent-ink)/10` sont compilés avec un repli OPAQUE pour les navigateurs sans `color-mix`. Le voile, lui, replie sur `transparent`. Aucun `bg-*` sur l'élément qui porte le voile : le voile est en `@layer components`, l'utilitaire l'emporterait. **Aucun texte à l'encre sur le voile** : l'encre est calée sur 4,5:1 tout juste contre `#f7f7f6`, elle tombe à 4,1-4,4:1 sur le voile au thème par défaut. Sur le voile, seuls la bordure et le point lisent l'encre. Un bouton dont le texte est à l'encre se survole par une ombre, sur fond blanc.

Limites assumées : un tenant qui règle accent ≈ primaire confond les deux pistes de la liste triable (l'œil et le nom des colonnes portent encore le sens). Sur un accent de luminance moyenne, le texte « on » d'un aplat peut passer sous 4,5:1 (story 29, averti sur la page Couleurs).

**Un interrupteur se lit sans distinguer deux couleurs.** `AdminToggle` et `SortableToggleList` peignent la piste avec `STYLE_INTERRUPTEUR_ACTIF` et `STYLE_INTERRUPTEUR_DEFAUT` (`kit/teintes.ts`). La liste triable nomme ses colonnes (« Activée », « Par défaut »), met un œil dans la pastille de la colonne « Par défaut » et donne à chaque case un nom qui dit sa colonne (« Activée : Groupes », « Visible par défaut : Groupes »). Sa légende est `LegendeInterrupteurs`, qui rend les interrupteurs eux-mêmes : elle ne peut pas montrer une couleur que la piste n'a pas. Une garde statique (`interrupteursSens.test.tsx`) refuse une couleur brute du tenant (`var(--color-primary)`, `var(--color-accent)`, avec ou sans repli) et `bg-amber-500` comme fond de piste dans tout l'admin. Une autre (`controlesCouleurAccent.test.ts`) refuse le vert produit (`#2d5016`, `rgba(45, 80, 22, …)`), toute classe `accent-(…)` / `accent-[…]`, tout `-[color-mix(…)]` et toute couleur brute du tenant hors d'un aplat apparié à son texte « on », tout état de contrôle en famille fixe ou en valeur arbitraire (`peer-checked:bg-green-600`), toute encre à opacité hors du filet de la barre, tout texte à l'encre sur `.voile-accent`, avec des exceptions comptées par fichier (menu, onglets de monde, courbes de la Fréquentation, logos des pages de connexion, valeurs de thème).

---

## La barre d'enregistrement (S3-D1, story backlog-admin-10)

Une page migrée n'enregistre rien au clic. Elle confie ses clés au brouillon et rend la barre, une fois, à la fin de son contenu :

```tsx
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { SaveBar } from '@/components/admin/SaveBar'
import { versionLue } from '@/lib/adminDraft'

const draft = useAdminDraft()
const { charger } = draft
useEffect(() => {
  if (data) charger('share_config', data.config.share_config ?? DEFAULT_SHARE_CONFIG, versionLue(data, 'share_config'))
}, [data, charger])

const valeur = draft.valeur<ShareConfig>('share_config') ?? DEFAULT_SHARE_CONFIG
const basculer = () => draft.modifier<ShareConfig>('share_config', (prev) => ({ ...prev, … }))

<SaveBar draft={draft} previewDisponible={previewDisponible} />
```

- **La barre** (`src/components/admin/SaveBar.tsx`) : « N modifications non enregistrées · Annuler · Prévisualiser · Enregistrer », collante en bas de la page, absente quand rien n'est modifié. N compte les feuilles modifiées (trois interrupteurs font 3 ; un onglet ajouté ou retiré d'une liste de composition fait 1). Aux couleurs d'accent du tenant depuis le 2026-10-20 (« Enregistrer » en aplat, boutons secondaires à l'encre), ses textes en couleurs produit. Elle porte aussi le toast de l'enregistrement : la page ne rend plus d'`AdminToast`.
- **Une saisie refusée bloque la barre** : `<SaveBar bloque="…raison…" />` désactive « Enregistrer » et « Prévisualiser », affiche la raison et la donne pour description aux deux boutons ; « Annuler » reste. Pour un champ dont la saisie invalide n'entre pas au brouillon (le nombre d'années d'un raccourci de la page Espèces) : sans elle, la barre enregistrerait la dernière valeur valide pendant que l'écran montre la saisie refusée (story backlog-admin-13c).
- **« Prévisualiser »** n'est rendu qu'en bac à sable : la page serveur passe `previewDisponible={isSandboxAdminEnabled()}`. Une page fermée en bac à sable (Fréquentation) passe `false` ; la garde `sandboxPagesAdmin.bas3.test.ts` lui interdit de consulter le bac à sable.
- **Une clé logique** (fragment path-scopé, `features_territoire`) se charge sous son nom d'API, avec la valeur complète de l'écran et déclare son adaptateur : `useAdminDraft({ versLot: { features_territoire: (ref, brouillon) => [{ key, data: fragment, options: { valeurComplete: brouillon } }] } })`.
- **Une écriture hors lot** (une table distincte d'`admin_config`, les explications de graphique dans `stat_info_overrides`) se charge dans le brouillon comme une autre clé, sous un nom qui n'est pas une clé de configuration (`explication:<graphique>`) et se déclare par `useAdminDraft({ horsLot: (cle) => ({ nom, ecrire }) })`. Elle est comptée, annulée et gardée à la sortie de page ; elle ne part jamais dans `saveMany`, elle s'écrit **après** le lot, hors transaction, avec un verdict par écriture (`Promise.allSettled`). Si le lot échoue, rien n'est écrit hors lot ; une écriture hors lot ratée reste au brouillon et le message la nomme (story backlog-admin-13b).
- **Deux valeurs pour un même rendu** (`null` en base et le défaut affiché) : l'écran lit la valeur persistée par `draft.reference(cle)` et y ramène son brouillon quand le choix revient au même rendu, pour qu'un aller-retour ne compte rien et n'écrive jamais le défaut (emplacement du bandeau, monde d'ouverture, règnes).
- **Les liens** d'une page de l'admin vers une autre passent par `LienAdmin` (`src/components/admin/LienAdmin.tsx`) : quitter une page qui a des modifications demande confirmation. Le menu l'utilise déjà.
- **Sécurité** est la seule exception (Server Actions) : aucune barre sous `src/app/admin/securite/`.

- **La date** « Modifié le » se formate par `formaterModifieLe` (`src/lib/formaterModifieLe.ts`, fuseau `Europe/Paris` fixé, story backlog-admin-13a) : le `GET /api/admin/config` l'emploie et une page qui met sa date à jour dans `apresSucces` aussi. Jamais un `Intl.DateTimeFormat` local sans fuseau : un conteneur en UTC afficherait l'heure UTC.

Pages migrées : Partage, Territoires › Boutons et filtres, Fréquentation (story 10). Apparence › Identité visuelle, page pilote de la migration et Apparence › Couleurs (story 13a), rangée depuis en trois sections sous un aperçu collant (story 25, [theme.md](../admin-config/theme.md#page-couleurs--sections-et-aperçu)). Territoires › Graphiques et Espèces › Graphiques, un panneau partagé paramétré par le monde, explications de graphique comprises, puis Général › Périmètre et accueil, dont les trois réglages server-only portent la version et la date lues par la page serveur (`getAdminConfigReperes`) et la carte « État des lieux » de l'Accueil (story 13b). Puis toutes les autres (story 13c) : Espèces › Page Espèces (le panneau et le composeur de l'arbre partagent UN brouillon et une barre), Espèces › Fiche espèce et taxon, Général › Cartes, Territoires › Carte d'accueil (une carte par clé), Général › Présentation des fiches, Territoires › Types de territoire, Général › Textes et messages. Le kit sur Partage, Boutons et filtres et Fréquentation. Sécurité, seule exception (Server Actions), a le kit sans la barre.

Patrons de la story 13c, à reprendre sur une page neuve :
- **Une page, un brouillon.** Quand deux composants rendent la même page (Page Espèces), le premier possède le brouillon et passe `draft` au second ; jamais deux `useAdminDraft` et deux barres.
- **Le brouillon garde le champ touché, l'adaptateur rematérialise.** Pour une clé dont l'ancien bouton écrivait une moitié entière (`statuts_config`, la composition de `layers_config`), le brouillon ne porte que le champ modifié (basculer un interrupteur compte 1) et `versLot` reconstruit la valeur exacte d'avant.
- **Comparer la valeur POSTÉE, pas l'état d'écran.** Un état composite (Textes et messages) ramène son brouillon à la référence dès que la valeur que le lot posterait redevient celle de la base.
- **Une clé absente n'est pas son défaut.** `choropleth_default` absent (la carte s'ouvre sans couleur) ≠ `{ obs, sans filtre }` (elle se colore) : le brouillon garde `null` et c'est un geste qui écrit le défaut (précédent : `default_world`, story 13b).
- **Une seule entrée pour une clé de table écrite par deux clés logiques** (Présentation des fiches : `features_annee_debut` et `features_territoire`) : l'adaptateur émet un ou deux fragments, chacun avec la même `valeurComplete`.

---

## La règle de grille (S3-D4)

1. **Un seul conteneur `max-w-5xl`, une colonne de cartes pleine largeur, aucune grille entre cartes.** `AdminPage` n'a ni prop de largeur ni prop de grille. C'est cette colonne qui défile, pas la fenêtre (layout en `h-screen`, story 25) : un élément `sticky` d'une page s'y rapporte.
   Exemple : Identité empile Logo, Favicon et SEO l'une sous l'autre, au lieu de deux colonnes de cartes.
2. **Deux colonnes seulement dans une carte, par `ToggleList`, à partir de `lg`, quand elle compte au moins 6 interrupteurs à libellé court.** Un libellé est court s'il tient en `SEUIL_LIBELLE_COURT` caractères (40, tranché le 2026-10-02, réglable en ne changeant que la constante).
   Exemple : 8 interrupteurs d'un ou deux mots passent sur deux colonnes en écran large ; un seul libellé de plus de 40 caractères les garde sur une colonne.
3. **Une liste triable reste toujours sur une colonne** : elle n'utilise pas `ToggleList`.
   Exemple : les types de territoire, qu'on réordonne par glisser-déposer (`SortableToggleList`).
4. **Une carte à un seul interrupteur est fusionnée dans sa voisine du même sujet** : pas de carte orpheline.
   Exemple : l'interrupteur qui borne la navigation vit dans la carte « Contraintes de navigation » de la page Carte, pas dans une carte à lui.
5. **Une page à beaucoup de réglages d'une même clé les range en sections : une `AdminCard` par section, un bloc `<h3>` par réglage, jamais une carte dans une carte.** Le kit n'a pas de composant « section ».
   Exemple : Couleurs, trois sections (Identité, Graphiques, Interface) déclarées dans `src/app/admin/couleurs/sections.ts` (story 25).
6. **Aucune grille au niveau de la page.** Le cliquet compte les `xl:grid-cols-2` restants et ne les laisse que baisser.
   Exemple : la grille interne de la carte « Style de la carte » (deux éditeurs de rampe côte à côte) porte la valve, elle n'est pas une grille de page.

---

## Le cliquet

`adminUiCliquet.test.ts` compte, dans `src/app/admin/**` et `src/components/admin/**` (hors `kit/` et `__tests__`), quatre copies faites à la main :

| Règle | Motif | Composant à utiliser |
|---|---|---|
| `CARTE` | `modern-card p-6` | `AdminCard` |
| `INTERRUPTEUR` | `w-10 h-5` | `AdminToggle`, `ToggleList` |
| `BOUTON_ENREGISTRER` | `py-2 px-6 rounded-lg text-white text-sm font-medium` | la barre d'enregistrement (`SaveBar`) |
| `GRILLE_PAGE` | `xl:grid-cols-2` | `AdminPage`, une colonne de cartes |

Les plafonds (`PLAFONDS`) valent **0** depuis la story 13c : plus aucune copie faite à la main hors du kit. Restent trois occurrences valvées, chacune avec sa raison : le bloc de la phrase copiable de Fréquentation (vitrine de consultation, pas une carte de réglage), la Zone dangereuse de Sécurité (quarantaine visuelle voulue) et l'écran opérateur de réinitialisation (hors des pages de réglages). Le test échoue si un compte monte.

**Valve** : `admin-ui-exempt: <raison>`, sur la ligne ou dans le commentaire attenant (les lignes de commentaire contiguës juste au-dessus). Elle sert une exception justifiée, jamais une page qu'on n'a pas eu le temps de migrer.

```tsx
{/* Un éditeur par analyse.
    admin-ui-exempt: grille INTERNE à une carte (deux éditeurs de rampe), pas une grille de page. */}
<div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
```

---

## Hors du kit, pour l'instant

- Écran de conflit 409 dans la barre : story 14b.
- Les classes de texte de palette brutes restantes (cliquet de `adminContrasteTeintes.test.ts`) : elles baissent au fil des stories qui touchent leurs écrans.
- Menu (`AdminSidebar`) et onglets de monde (`AdminMondeTabs`) : leurs fonds et bordures verts en `rgba(45, 80, 22, …)` ne sont pas des contrôles d'état et restent hors de la décision du 2026-10-20 (exceptions comptées de `controlesCouleurAccent.test.ts`).
