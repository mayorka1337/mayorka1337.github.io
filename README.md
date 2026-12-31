# Stat Lab

Site GitHub Pages : jeux et fiche pour apprendre la statistique inférentielle.

- `index.html` : page d'accueil
- `games/stats-hero.html` : jeu en 43 niveaux (bases et chapitres 1 à 7 du cours)
- `games/mission-serie1.html` : TD série 1 en jeu
- `games/mission-serie2.html` : TD série 2 en jeu
- `fiche/statistique-bases-chapitre-1.html` : fiche de cours
- `ia-ml/` : IA & ML Hero, le cours IA & Machine Learning
  - `ia-ml/index.html` : accueil du cours
  - `ia-ml/fiche.html` : fiche « Les bases » (prérequis, chapitres 1 et 2, régression du TP 1)
  - `ia-ml/jeu.html` : jeu en 51 étapes (4 mondes, boss de chapitre, boss final)
  - `ia-ml/missions.html` : 44 missions TD guidées (exercices des chapitres 1 et 2, TP 1)
- `assets/` : la recherche du site (`search.js`) et son index (`search-index.js`, généré)
- `tools/build_search_index.py` : construit l'index de la recherche

## Recherche
Chaque page (jeux, fiches, accueils) a une recherche :
- le bouton **Chercher un mot** dans la barre du jeu (bouton flottant **Chercher** sur les fiches et les accueils) ;
- la touche `/` ou `Ctrl+K` ;
- ou sélectionne un mot dans la page (double-clic, ou appui long sur téléphone), puis touche la bulle **Chercher**.

Les résultats viennent des deux cours, celui de la page en premier :
- **Où c'est expliqué** : sections des fiches, parties « Comprendre », « À retenir », définitions ;
- **Où le mot apparaît** : niveaux, défis (avec leurs corrections et indices), missions guidées, missions TD.

Un clic ouvre le niveau, la section, le défi ou la mission exacte et surligne le mot ; la barre ▲ ▼ passe d'une occurrence à l'autre. Si le mot est dans une partie encore cachée (correction d'un défi, étape suivante), la barre le dit et propose d'afficher la correction. Pas besoin d'accents ni de la fin du mot : « ecart type » trouve « écart-type », « proba » trouve « probabilité ». `Ctrl`+clic ouvre un résultat dans un nouvel onglet (pratique en pleine partie).

### Après chaque changement de contenu
Nouveau niveau, nouvelle mission, fiche corrigée, nouvelle page : reconstruis l'index.

```
pip install playwright
python -m playwright install chromium
python tools/build_search_index.py
```

Le script ouvre chaque page dans un navigateur sans fenêtre, lit tout leur contenu (y compris les corrections, les indices, les étapes pas encore affichées et toutes les variantes des défis), réécrit `assets/search-index.js` et ajoute la recherche aux nouvelles pages HTML. Ne modifie pas `assets/search-index.js` à la main.

## Publier
1. Crée un dépôt GitHub (`mayorka1337.github.io`) et envoie-y tout le contenu de ce dossier.
2. Settings → Pages → Source : Deploy from a branch → `main` / `/ (root)`.
3. Le site sera sur `https://mayorka1337.github.io/`.
