# VYBE clothing classification service

This small FastAPI service suggests a clothing category from one image. It does
not save uploaded images. It uses the pretrained
`wargoninnovation/wargon-clothing-classifier` model and the repository's
`class_mappings.json` file to translate model output indices into labels.

Only direct labels are mapped automatically: Shirt, T-shirt, Hoodie, Sweater,
Jeans, Trousers, and Shorts. Other labels return a null suggestion and require
manual selection. The model has no shoes class, so shoes must always be selected
manually.

## Set up and run

Use Python 3.10 or newer. In a terminal, from this folder:

```text
python -m venv .venv
```

Activate the virtual environment, then install the packages:

```text
python -m pip install -r requirements.txt
```

Start the service:

```text
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

The first prediction downloads the model files (about 343 MB) and label mapping
from Hugging Face into the normal Hugging Face cache, outside this project
folder. Keep the model files and credentials out of Git. The service logs when
model loading starts, succeeds, or fails; it never logs uploaded image contents.

## Smoke test with your own image

Check service health in a second terminal:

```text
curl http://127.0.0.1:8000/health
```

Submit a locally supplied JPEG, PNG, or WebP file (replace the path):

```text
curl -F "file=@C:/path/to/your/garment.jpg" http://127.0.0.1:8000/predict
```

On Windows PowerShell, use `curl.exe` if `curl` resolves to a PowerShell alias.
The response includes the original model label, a mapped VYBE suggestion or
`null`, confidence, and whether a manual selection is required. The first
prediction may take longer while the model is loaded. `/health` reports
`model_loaded: false` until that load succeeds.

## What the code does

- `_load_classifier()` fetches and checks both directions of
  `class_mappings.json`, verifies the model output count, then loads the
  processor and model once per service process.
- `/health` reports the current model-loading state without triggering a load.
- `/predict` accepts the `file` multipart field, checks the 5 MB limit and actual
  image format with Pillow, runs inference, and returns only a category
  suggestion. Uploaded image bytes are used in memory for that request.
