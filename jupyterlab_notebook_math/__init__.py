# Copyright (c) 2026 Dmytro Prytula
# SPDX-License-Identifier: MIT
"""Formulas that look like formulas while you type them, with 2D and 3D graphs, in the cells of a Jupyter notebook: an extension for JupyterLab and Jupyter Notebook."""

__version__ = "0.6.1"


def _jupyter_labextension_paths():
    return [{"src": "labextension", "dest": "jupyterlab-notebook-math"}]
