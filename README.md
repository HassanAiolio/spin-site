# SPIN, le site

Démonstration de mon projet de deep learning : https://github.com/HassanAiolio/spin-satellite

On tourne un satellite ou un astéroïde à la main, on le lance, et trois réseaux prédisent sa rotation. Le calcul se fait dans le navigateur, avec les poids entraînés pour le projet.

- `public/` : la page
- `outils/preparer.py` : prépare les modèles 3D dans Blender
- `outils/exporter_poids.py` : copie les poids des réseaux (à lancer depuis le dépôt du projet)
- `outils/reference.py` et `outils/comparer.mjs` : vérifient que JavaScript et PyTorch donnent les mêmes trajectoires

Voir le site en local : `python -m http.server -d public`, puis http://localhost:8000

Modèles 3D : NASA 3D Resources. Affichage : three.js. Police : Inter.
