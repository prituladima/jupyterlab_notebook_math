# Math for JupyterLab

Free and open source ([MIT License](LICENSE)).

Adds a **Math** button to the toolbar of Jupyter notebooks. Formulas look like formulas while you type them, without TeX, and
can be drawn right away in 2D and 3D.

![Math in JupyterLab](how_does_it_look.png)

- The button inserts a cell with math below the active one and opens it.
- Click the picture, or select the cell and press Enter, to edit it.
- Select another cell, or press **✓ Done**, to finish. Changes are stored in the notebook while you make them.
- Leave a cell while a slider is playing (▶), and it is stored as an animated GIF. It takes a few seconds, while you can go on.
- Press **?** in the editor for the keys and examples. What it can draw and calculate, and all settings, are described in the
  [README of the IDE plugin](https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG#readme), which has the same editor.
- **Edit Math Cell as Text** in the command palette (Ctrl + Shift + C) shows what is stored.

Works offline, with JupyterLab 4.2 or newer and Jupyter Notebook 7.2 or newer. Works together with
[Excalidraw](https://github.com/prituladima/jupyterlab_notebook_excalidraw) and [Graph](https://github.com/prituladima/jupyterlab_notebook_graph).

The cells are the same as those of [jetbrains_notebook_math_WYSIWYG](https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG), the plugin for
IntelliJ IDEA and other JetBrains IDEs: a notebook can be edited with both.

## How to install
In the `environment.yml` of a conda environment:

```yaml
name: notebooks
channels:
  - conda-forge
dependencies:
  - python=3.13
  - jupyterlab>=4.2
  - nodejs>=20        # builds the extension
  - git
  - pip
  - pip:
      - git+https://github.com/prituladima/jupyterlab_notebook_math
```

```
conda env create -f environment.yml
conda activate notebooks
jupyter lab
```

Or in an environment that has JupyterLab, Node.js 20 or newer, and Git:

```
pip install git+https://github.com/prituladima/jupyterlab_notebook_math
```

`pip uninstall jupyterlab-notebook-math` removes it; the notebooks stay readable.

## How it is stored
A cell is a Markdown cell with
- an HTML comment with the formulas in LaTeX and the settings, to be read in a git diff,
- a picture of it, attached to the cell, so that GitHub and others without the extension show it.

## How to build
Needs Node.js 20 or newer and Python 3.9 or newer.

```
python -m venv .venv && . .venv/bin/activate
pip install build jupyterlab
npm install
npm test
python -m build --wheel      # makes dist/jupyterlab_notebook_math-0.7.0-py3-none-any.whl
```

- `src/` is the extension; `src/kind.js` has what is special about Math, the rest is the same in all three extensions.
- `web/` is the editor, a page in an iframe. It is developed in
  [jetbrains_notebook_math_WYSIWYG](https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG): `npm run sync-web` copies it from there.
- After a change delete `jupyterlab_notebook_math/labextension`, or run `npm run build`, before making the `.whl`: it is not built again
  when it is there.

## License
Copyright (c) 2026 Dmytro Prytula. [MIT License](LICENSE): use it for anything, but keep the copyright notice with
this name in every copy.

MathLive and the fonts in the extension belong to their authors and keep their own licences. The build collects them into
`page/THIRD_PARTY_LICENSES.txt`.
