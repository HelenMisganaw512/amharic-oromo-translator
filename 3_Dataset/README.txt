raw_HornMT/  original Amharic and Oromo files (2,030 aligned lines each), CC BY 4.0
processed/   hornmt_clean.csv (2,025 pairs after cleaning); hornmt_train.csv (1,600), hornmt_val.csv (175), hornmt_test.csv (250); columns: amh, orm
results/     model predictions on the test set and the review sheet
Cleaning: normalise spaces; drop rows with no letters; drop pairs with word-count ratio outside 0.5-2.0; drop duplicates.
Split: scikit-learn train_test_split, random_state=42 (425 held out, then 250 of those for test).
