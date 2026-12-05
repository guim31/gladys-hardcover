# Hardcover

Retrouvez vos lectures [Hardcover](https://hardcover.app) dans Gladys : le
livre que vous lisez avec son auteur et sa progression, les livres lus cette
année, votre objectif de lecture et votre étagère « Want to read », un widget
de tableau de bord avec les couvertures, et des scènes qui réagissent quand
vous terminez un livre ou atteignez votre objectif.

Développée sans compte Hardcover rempli de livres : l'intégration a été testée
contre une copie fidèle de la documentation de l'API et contre la vraie API
avec des jetons refusés, pas encore avec une vraie bibliothèque dans un vrai
Gladys. Vos retours sont les bienvenus sur le
[forum Gladys](https://community.gladysassistant.com) ou dans les
[issues](https://github.com/guim31/gladys-hardcover/issues).

## Ce qu'il vous faut

- Gladys Assistant 5.1.0 ou plus récent, avec un accès à Internet.
- Un compte **Hardcover** (gratuit).
- Un **jeton d'API** personnel : sur hardcover.app, **Settings** →
  **Hardcover API** → **New API Key**. Le lien de l'écran de configuration
  ouvre ce formulaire avec les permissions de lecture déjà cochées : votre
  profil (`read:me:content`), votre bibliothèque (`read:library`), vos
  objectifs (`read:goals`) et le catalogue des livres (`read:catalog:data`).
  L'intégration n'écrit jamais rien sur votre compte.
- Un jeton **expire**, à la date choisie à sa création (un an au plus) :
  créez-en alors un nouveau et collez-le dans la configuration. Quand le jeton
  indique sa date d'expiration, le widget l'annonce un mois avant.

## Mise en place

1. Installez l'intégration depuis le catalogue de Gladys.
2. Dans **Configuration**, collez le **Jeton d'API** (seul ; un préfixe
   `Bearer` copié avec lui est retiré).
3. Si vous le souhaitez, choisissez la fréquence de lecture de Hardcover
   (toutes les 30 minutes par défaut) et la langue des noms.
4. Enregistrez, puis cliquez sur **Tester la connexion** : elle affiche votre
   nom d'utilisateur, les livres en cours, les livres lus cette année et
   l'objectif.
5. Dans l'onglet **Découverte**, ajoutez l'appareil **Hardcover** (nommé
   d'après votre nom d'utilisateur).

## Appareil

**Hardcover** (un appareil pour le compte du jeton) :

| Fonctionnalité                | Signification                                                     |
| ----------------------------- | ----------------------------------------------------------------- |
| **Livre en cours**            | le livre de l'étagère « Currently Reading » mis à jour en dernier |
| **Auteur**                    | son auteur                                                        |
| **Progression de la lecture** | sa progression, en % (pages, ou temps d'écoute d'un livre audio)  |
| **Livres en cours**           | livres de l'étagère « Currently Reading »                         |
| **Livres lus cette année**    | livres de l'étagère « Read » terminés depuis le 1er janvier       |
| **Objectif de lecture**       | la cible de votre objectif de l'année (0 sans objectif)           |
| **Avancement de l'objectif**  | l'avancement de cet objectif, en % (peut dépasser 100 %)          |
| **À lire**                    | livres de l'étagère « Want to Read »                              |

Sans livre en cours, **Livre en cours** affiche « Aucun livre en cours ».

## Tableau de bord

- **Hardcover : lectures** : vos livres en cours avec leurs couvertures, leur
  auteur et leur progression, et trois chiffres : les livres lus cette année,
  l'objectif (lus / cible) et l'étagère « À lire ». Le réglage **Afficher les
  chiffres (année, objectif, à lire)** les masque.

## Scènes

### Déclencheurs

- **Livre terminé** : vous marquez un livre comme lu sur Hardcover, ou votre
  progression atteint sa dernière page. Informations : titre du livre, auteur,
  livres lus cette année.
- **Objectif de lecture atteint** : l'avancement de votre objectif de l'année
  atteint sa cible, une fois par objectif. Informations : cible, avancement,
  année.

### Actions

- **Lire mes lectures Hardcover** : une phrase pour une notification ou une
  enceinte, par exemple _« Vous lisez Dune de Frank Herbert, à 47 %. 2
  livre(s) lu(s) cette année. Objectif : 2 sur 12. »_ Résultats : la phrase,
  le livre en cours, son auteur, sa progression et les livres lus cette année.

### Idées de scènes

- **Bravo** : quand _Livre terminé_, envoyer « Terminé : {title}. Cela fait
  {read_this_year} cette année. »
- **Lecture du soir** : chaque soir à 21 h 30, _Lire mes lectures Hardcover_,
  puis dire la phrase dans la chambre.
- **Fête de l'objectif** : quand _Objectif de lecture atteint_, passer les
  lumières dans une couleur festive.

## Dépannage

- **« jeton refusé ou expiré »** : le jeton a expiré ou a été révoqué sur
  hardcover.app ; créez-en un nouveau et collez-le dans la configuration.
- **« il manque une permission au jeton »** : le jeton a été créé sans l'une
  des quatre permissions de lecture ; recréez-le avec le lien de l'écran de
  configuration.
- **« quota de requêtes atteint »** : un autre outil sollicite beaucoup le
  même compte Hardcover ; l'intégration réessaie à la lecture suivante.
- **« l'API Hardcover ne répond pas »** : vérifiez que Gladys a accès à
  Internet ; Hardcover peut être indisponible un moment.
- Pas de couverture : le livre n'en a pas sur Hardcover, ou son image pèse
  plus de 300 Ko, la limite d'un widget de Gladys.
- L'intégration ne journalise que son cycle de vie ; avec `LOG_LEVEL=debug`,
  elle journalise aussi chaque événement, avec les titres.

## Limites

- Hardcover est lu toutes les 30 minutes à 3 heures, sans notification
  poussée : un livre terminé arrive dans Gladys dans cet intervalle. Chaque
  lecture coûte 5 requêtes du quota de l'API (60 par minute, 5 000 par jour
  avec l'offre gratuite).
- **Livre terminé** suit les 10 derniers livres terminés, datés des 3 derniers
  jours : importer d'anciennes lectures, ou enregistrer un livre lu il y a
  longtemps, n'est pas un événement. 5 événements au plus par lecture.
- **Livres lus cette année** compte chaque livre une fois, par sa dernière
  date de fin : un livre lu deux fois cette année compte une fois.
- L'objectif affiché est l'objectif en livres dont la période contient
  aujourd'hui ; un objectif en pages n'est pas affiché. Sans objectif, les
  fonctionnalités d'objectif valent 0.
- Un livre marqué comme lu sans date de fin, ou daté de plus de 3 jours, ne
  déclenche pas **Livre terminé**. L'action de scène réutilise une lecture de
  moins d'une minute, pour ménager le quota.
- L'API de Hardcover est en bêta et peut changer ; Hardcover demande de garder
  les jetons privés : l'intégration le stocke comme secret de Gladys et ne le
  journalise jamais.
- Un seul compte Hardcover par installation de l'intégration.
- Sans lien avec Hardcover.
