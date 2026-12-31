# AI model ranking

Two models (batting, bowling) predict how many runs per match a player adds next season,
compared with an average IPL player. Wickets count as 6 runs. Each is a blend of ridge
regression and gradient boosting, trained on what was known about a player before a season
and how that season went.

    pip install numpy scipy scikit-learn
    python build_features.py <folder with json/ Cricsheet IPL matches>   # writes data.pkl
    python match_models.py                                               # match-winner test
    python player_models.py                                              # next-season player test
    python export.py ../../src/data/generated/players.json ../../src/data/generated/ml-impact.json

Every test season is predicted only from earlier seasons.

- **Players:** on 2023-2026 the models beat the app's ratings (rank correlation, regular players):
  bowling 0.31 vs 0.03, batting 0.27 vs 0.23.
- **Match winners:** no model beat a coin toss reliably, so the app does not show win chances.

Match data: Cricsheet (cricsheet.org), ODC-BY 1.0. `data.pkl` is not committed.
