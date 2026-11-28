
# VYBE Clothing Classification Model

## Model
Vision Transformer (ViT-Base, Patch16, 224)

Pretrained backbone:
google/vit-base-patch16-224-in21k

Fine-tuned for six clothing categories.

## Categories

0 - pants
1 - shirt
2 - shoes
3 - shorts
4 - sweater
5 - top

Note:
The top category represents the combined Fashionpedia
category "top, t-shirt, sweatshirt".

## Training dataset

Training crops: 6,000
Validation crops: 120
Held-out test crops: 1,200

The model was trained using a Kaggle Tesla T4 GPU.

## Held-out test results

Accuracy: 89.33%
Macro-F1: 0.8927
Test samples: 1,200

## Intended use

Classifies an individual clothing-item crop into one
of the six supported categories.

It is not an object detector and does not independently
locate multiple clothing items in a full-body photograph.

## Important limitations

- Performance on real-world mobile uploads has not yet
  been independently established.
- The top category does not distinguish T-shirts,
  sweatshirts and other tops.
- Sweater and top classification need further improvement.
- Predictions should be treated as model estimates.

## Included files

- config.json
- model.safetensors
- preprocessor_config.json
- training_history.json
- final_test_results.json
- README.md

