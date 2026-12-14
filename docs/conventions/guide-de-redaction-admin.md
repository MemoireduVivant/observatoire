# Guide de rédaction de l'admin

Comment écrire un libellé de l'interface d'administration (`src/app/admin/**`, `src/components/admin/**`) : bouton, titre, aide, message d'erreur, infobulle.
Le lecteur est un administrateur d'observatoire, pas un développeur : il doit comprendre chaque écran sans apprendre le vocabulaire du code.

Origine : séance de travail du 2026-10-02 (décisions S3-0 et S3-D5), story `backlog-admin-12-guide-redaction`.
Garde : `src/components/admin/__tests__/redactionLibellesAdmin.test.ts`.

---

## Les règles

Chaque règle porte un exemple tiré de l'admin. « À éviter » cite un libellé qui existe, ou existait, dans le dépôt.

### 1. Une action commence par un verbe

Un bouton, un lien ou une case dit ce qui va se passer, à l'infinitif.

| À écrire | À éviter |
|---|---|
| Intégrer un graphique sur un autre site | Code embed graphique |
| Activer, désactiver et réordonner les types de territoire | Activer/désactiver et réordonner… |

Deux verbes s'écrivent en toutes lettres, jamais séparés par une barre oblique (« Activer ou désactiver »).

### 2. Un titre nomme ce que voit le visiteur

Le titre d'une page, d'une carte ou d'un réglage nomme l'objet du site public qu'il change, pas le mécanisme qui le porte.

| À écrire | À éviter |
|---|---|
| Explication du graphique | Info graphique |
| Filtres avancés (libellé repris du site public) | Avancés → |
| Graphiques | Statistiques (nom du registre interne) |

### 3. Pas de jargon ni d'anglicisme

Le mot français existe : on l'écrit. Liste contrôlée par la garde (fermée, l'étendre est une décision du mainteneur) : `iframe`, `embed`, `modal`, `dashboard`.

| À écrire | À éviter |
|---|---|
| la fenêtre de partage | le modal de partage |
| Titre dans le tableau de bord | Titre dans le dashboard |
| Vues intégrées sur des sites partenaires | Vues intégrées (iframes…) |

Quand le contexte exige le terme technique (le nom d'un format, une balise que l'admin doit coller), la ligne porte la valve `redaction-exempt: <raison>`, sur la ligne même ou sur celle du dessus.

### 4. La phrase-contrat ouvre la page

Une page qui touche le site public s'ouvre sur « Ce que vos visiteurs voient : … ». Sécurité et Fréquentation, qui ne changent rien au site public, gardent leur propre phrase.

| À écrire | À éviter |
|---|---|
| Ce que vos visiteurs voient : les onglets de la fenêtre de partage et ce que chacun permet d'emporter. | Activez ou désactivez les onglets du modal de partage et d'export. |

### 5. Un seul « Enregistrer »

Le bouton qui enregistre s'écrit « Enregistrer », sans complément : la carte où il se trouve dit déjà ce qui est enregistré.

| À écrire | À éviter |
|---|---|
| Enregistrer | Enregistrer le logo, Enregistrer le SEO, Enregistrer les rampes |

### 6. Une seule date de modification

| À écrire | À éviter |
|---|---|
| Modifié le 02/10/2026 à 14:35 | Dernière sauvegarde : …, Dernière modification le … |

---

## Ponctuation : jamais de tiret pour séparer

Le tiret cadratin (—) et le demi-cadratin (–) ne séparent jamais deux propositions en français. Selon le cas :

| Cas | Remplacer par | Exemple corrigé |
|---|---|---|
| Le plus fréquent | une virgule | Copie impossible, sélectionnez le texte |
| Une conjonction (et, mais, ou) suit déjà | rien | … reste visible et le visiteur peut le replier |
| Le tiret introduit une explication, une définition, une liste | un deux-points | Toujours actif : fonction de base de la fenêtre de partage |
| Un deux-points précède déjà dans la phrase | rien, ou un point qui clôt | Sens : visible du haut jusqu'au seuil inclus. Cliquer pour inverser |

Une plage s'écrit avec « à » : « 1 000 à 50 000 », pas « 1 000–50 000 ».

**Seule exception** : le tiret seul, comme marque de valeur absente dans un tableau ou une cellule (`'—'`).

Les deux cas qui ont ouvert le chantier, tels qu'ils se lisent désormais :

- « Inclure 2026 (année incomplète) dans les graphiques temporels. Désactivé par défaut, pour éviter les chutes trompeuses en fin de série » ;
- « Pré-remplit le filtre « Depuis l'année » à l'ouverture d'une fiche. Laisser vide pour afficher toutes les années. »

---

## Nommer par rôle, jamais par teinte

Un réglage de couleur nomme ce que la couleur peint, pas la couleur elle-même : la teinte change d'une instance à l'autre, le rôle reste.

| À écrire | À éviter |
|---|---|
| Couleur de chargement | Couleur dorée |
| Bordure des champs de filtre | Bordure grise |

La teinte n'apparaît que dans l'aide, comme valeur par défaut : « Par défaut, doré. »

---

## Renommages décidés (S3-D5)

Table reprise mot pour mot des décisions de la séance du 2026-10-02. Les renommages sont faits par la story 14a, les boutons et les dates par les stories 10, 13a, 13b et 13c.

| Actuel | Final |
|---|---|
| Statistiques | Graphiques |
| Éditorial | Textes et messages |
| Avancés → | **Filtres avancés** (« Options » écarté comme fourre-tout. On reprend mot pour mot le libellé du site public) |
| Code embed graphique | Intégrer un graphique sur un autre site |
| Info graphique | Explication du graphique |
| Enregistrer le logo, le SEO… | Enregistrer |
| Dernière sauvegarde / Dernière modification le | Modifié le JJ/MM/AAAA à HH:MM |
| Ouverture de page | « Ce que vos visiteurs voient : … » pour les pages qui touchent le site public. Sécurité et Fréquentation gardent leur propre phrase. |
| Fonctionnalités | dissoute. Ses réglages vont dans chaque monde |

---

## Ce que la garde vérifie, et ce qu'elle ne vérifie pas

La garde lit le **texte visible** par l'arbre syntaxique TypeScript : texte JSX, chaînes en enfant ou en attribut JSX, valeurs de propriétés d'objet, valeurs de `return` et arguments des setters d'état (`setError('…')`). Elle écarte les commentaires, `console.*`, les attributs techniques (`className`, `style`, `href`, `key`, `id`, `data-testid`, `role`, `type`) et les identifiants.

| Règle | Régime |
|---|---|
| Tiret cadratin ou demi-cadratin séparateur | plafond 0, sans valve |
| Barre oblique entre deux infinitifs | plafond 0 |
| Jargon (`iframe`, `embed`, `modal`, `dashboard`, pluriels compris) | cliquet, valve `redaction-exempt:` |
| « Enregistrer » suivi d'un complément | cliquet |
| « Dernière sauvegarde » ou « Dernière modification » | cliquet |

Un cliquet échoue si le compte monte et aussi s'il descend sans que la constante `CLIQUETS` soit rabaissée dans le même diff.

**Revue humaine, la garde n'en sait rien** : qu'une action commence par un verbe, qu'un titre nomme ce que voit le visiteur, la phrase-contrat, le nommage par rôle. Ni une chaîne rangée dans une constante puis affichée, ni le texte de l'admin qui vit dans `src/lib/**` (`LIBELLE_SECTION`, `MESSAGE_REFUS_SANDBOX`), ni le site public, où la règle de ponctuation s'applique pourtant.
