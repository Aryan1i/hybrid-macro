# Contributing to hybrid-macro & TapForge

Thank you for contributing!

## Local Setup

```bash
git clone https://github.com/Aryan1i/hybrid-macro.git
cd hybrid-macro
uv tool install --python 3.12 -e .
```

## Running Tests

Run the full Python unit and integration test suite before opening a pull request:

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

## Website Changes

To preview the TapForge website locally with SQLite authentication:

```bash
python3 website/server.py
```

When adding a new tool to `website/data/tools.js`, validate JavaScript syntax with:

```bash
node --check website/data/tools.js
node --check website/auth.js
node --check website/app.js
```
