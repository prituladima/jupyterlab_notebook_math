// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Cells of a notebook that are edited with a page of their own. They are Markdown cells with a scene in a comment, see
// kind.js for what is special about them, and everything else here is the same in all three plugins:
// jupyterlab_notebook_excalidraw, jupyterlab_notebook_math and jupyterlab_notebook_graph. They do not know each other, and
// each looks at its own cells only.
//
// A Markdown cell that JupyterLab wants to show as text, because of a double-click or Enter, is kept rendered, and the page
// is shown in the cell instead. The page is the one that the plugin for JetBrains IDEs has in its browser, see web/; here it
// is in an <iframe>, so that its styles, keys and focus are its own.
import { Clipboard } from "@jupyterlab/apputils";
import { PageConfig, URLExt } from "@jupyterlab/coreutils";
import { MimeModel } from "@jupyterlab/rendermime";
import { Widget } from "@lumino/widgets";
import { kind } from "./kind.js";

const PICTURE_WAIT_MS = 5000;
/** The same as in web/src. */
const PICTURE_SCALE = 2;
const SAVE_WAIT_MS = 700;
const OPTIONS_KEY = `${kind.name}:options`;

const sourceOf = (cell) => cell.model.sharedModel.getSource();
const isMarkdown = (cell) => cell.model.type === "markdown";

function storedOptions() {
  try {
    return JSON.parse(localStorage.getItem(OPTIONS_KEY)) ?? {};
  }
  catch {
    return {};
  }
}

/** The page in a cell, from opening it until its last picture has arrived. */
class CellEditor extends Widget {
  /** @param owner {commands, theme(), finish(editor)} */
  constructor(cell, scene, owner) {
    super();
    this.addClass("jp-SceneEditor");
    this.cell = cell;
    this.owner = owner;
    this.scene = scene;
    /** due: the stored picture is not the last one; hasMore: there is one, and an animation will follow; heard: something has come from the page. */
    this.picture = { due: false, hasMore: false, heard: null };

    const bar = document.createElement("div");
    bar.className = "jp-SceneEditor-bar";
    const title = document.createElement("span");
    title.textContent = kind.label;
    this.label = title;
    const done = document.createElement("button");
    done.textContent = "✓ Done";
    done.title = "Finish editing; selecting another cell does the same";
    done.addEventListener("click", () => owner.finish(this));
    bar.append(title, done);

    this.frame = document.createElement("iframe");
    this.frame.title = kind.label;
    this.frame.style.height = this.frameHeight(scene ? null : kind.emptyHeight ?? null);
    // For bridge.js, which the page runs first.
    this.frame.notebookHost = { theme: owner.theme(), options: storedOptions(), receive: (message) => this.receive(JSON.parse(message)) };
    this.frame.src = URLExt.join(PageConfig.getOption("fullLabextensionsUrl") || URLExt.join(PageConfig.getBaseUrl(), "lab/extensions"), kind.name, "page/index.html");
    this.node.append(bar, this.frame);
    cell.model.sharedModel.changed.connect(this.sourceChanged, this);
  }

  dispose() {
    if (this.isDisposed) return;
    this.cell.model?.sharedModel.changed.disconnect(this.sourceChanged, this);
    super.dispose();
    this.picture.heard?.();
  }

  get page() { return this.frame.contentWindow?.[kind.global]; }

  frameHeight(height) { return height ? `${height}px` : `min(${kind.height}px, 80vh)`; }

  receive(message) {
    if (this.isDisposed) return;
    switch (message.type) {
      case "ready":  // also when JupyterLab has taken the cell out of the page and put it back, which loads the frame again
        this.frame.contentWindow.addEventListener("keydown", (event) => this.keyDown(event), true);
        this.openScene();
        break;
      case "changed":
        this.picture.due = true;
        this.picture.hasMore = false;
        this.store(message.empty ? "" : message.scene, message.markdown ?? null);
        break;
      case "picture":
        this.storePictures(message);
        this.picture.due = this.picture.hasMore = !!message.more;
        break;
      case "progress":  // after the page was closed; without a text it has nothing more to do
        if (message.text) this.label.textContent = message.text;
        else this.picture.due = false;
        break;
      case "height":
        this.frame.style.height = this.frameHeight(message.height);
        break;
      case "done":
        this.owner.finish(this);
        break;
      case "broken":
        this.owner.finish(this, true);
        break;
      case "copy":
        Clipboard.copyToSystem(message.text);
        break;
      case "option":
        localStorage.setItem(OPTIONS_KEY, JSON.stringify({ ...storedOptions(), [message.name]: message.value }));
        break;
      case "chooseFile":
        this.chooseFile(message.images);
        break;
    }
    this.picture.heard?.();
  }

  /** Waits for messages until is() holds; not for a page that says nothing any more. */
  async waitUntil(is) {
    while (!this.isDisposed && !is()) {
      let timer;
      const isLate = await Promise.race([
        new Promise((resolve) => { this.picture.heard = () => resolve(false); }),
        new Promise((resolve) => { timer = setTimeout(() => resolve(true), PICTURE_WAIT_MS); }),
      ]);
      clearTimeout(timer);
      if (isLate) return;
    }
  }

  /** Whether the stored picture has to be made anew although the scene is the same. */
  needsPicture() {
    const { attachments } = this.cell.model;
    if (!this.scene || !sourceOf(this.cell).includes(kind.picture)) return false;
    return !attachments.has(kind.attachment) || !!kind.isOutdated?.(attachments.get(kind.attachment).data, this.scene);
  }

  openScene() {
    this.frame.contentWindow.focus();
    this.page.open("cell", this.scene, this.owner.theme().dark);
    if (this.needsPicture()) {
      this.picture.due = true;
      this.page.picture("cell", this.scene);
    }
  }

  /** The shortcuts that are for the notebook although the page has the focus. */
  keyDown(event) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      setTimeout(() => this.owner.commands.execute("docmanager:save"), SAVE_WAIT_MS);  // after the page has told its last changes
    }
  }

  store(scene, markdown) {
    const source = sourceOf(this.cell);
    if (!kind.text.isScene(source)) return;  // it was turned into something else
    this.scene = scene;
    const changed = kind.text.withScene(source, scene, markdown);
    if (changed !== source) this.cell.model.sharedModel.setSource(changed);
    if (!scene) for (const name of [kind.attachment, kind.darkAttachment]) if (name && this.cell.model.attachments.has(name)) this.cell.model.attachments.remove(name);
  }

  storePictures({ png, light = png }) {
    const { attachments } = this.cell.model;
    if (!light || !sourceOf(this.cell).includes(kind.picture)) return;
    attachments.set(kind.attachment, { [light.startsWith("/9j/") ? "image/jpeg" : light.startsWith("R0lG") ? "image/gif" : "image/png"]: light });
    // The IDE's picture for dark themes is outdated now. JupyterLab would not save a new one, as the text does not mention it.
    if (kind.darkAttachment && attachments.has(kind.darkAttachment)) attachments.remove(kind.darkAttachment);
  }

  /** By the page, or by something else, such as undoing in the notebook: then the page shows that. */
  async sourceChanged() {
    const scene = await kind.text.sceneIn(sourceOf(this.cell));
    if (this.isDisposed || scene === this.scene) return;
    if (this.closing) {
      if (this.isSaving) this.dispose();  // the animation would be of another scene
      return;
    }
    if (scene === null) return this.owner.finish(this);
    this.scene = scene;
    this.page?.open("cell", scene, this.owner.theme().dark);
  }

  setTheme(theme) {
    if (this.page?.setTheme) this.page.setTheme(theme);
    else this.page?.setDark?.(theme.dark);
  }

  /** The page asks for a file, as the browser of an IDE cannot. */
  chooseFile(onlyImages) {
    const input = document.createElement("input");
    input.type = "file";
    if (onlyImages) input.accept = "image/*";
    input.addEventListener("cancel", () => this.page?.fileChosen(null));
    input.addEventListener("change", () => {
      const [file] = input.files;
      const reader = new FileReader();
      reader.onload = () => this.page?.fileChosen({ name: file.name, type: file.type, data: reader.result.split(",")[1] ?? "" });
      reader.onerror = () => this.page?.fileChosen(null);
      reader.readAsDataURL(file);
    });
    input.click();
  }

  /** Stores the last changes; done when their picture is stored too. It may be one that an animation will replace, see saveAnimation. */
  async close() {
    this.closing = true;
    this.addClass("jp-mod-closing");
    this.page?.close();
    await this.waitUntil(() => !this.picture.due || this.picture.hasMore);
  }

  /** Only says what the page is doing, over the rendered cell, until the animation is stored. */
  async saveAnimation() {
    this.isSaving = true;
    this.addClass("jp-mod-saving");
    await this.waitUntil(() => !this.picture.due);
  }
}

/** The cells of one notebook. */
class NotebookCells {
  constructor(app, panel, themes) {
    this.app = app;
    this.commands = app.commands;
    this.panel = panel;
    this.notebook = panel.content;
    this.themes = themes;
    this.known = new WeakSet();
    /** Cells whose text the user wants to see. */
    this.asText = new WeakSet();
    this.editor = null;
    /** Those whose cells were closed, and which are still making an animation. */
    this.saving = new Set();
    /** The cell that will have it in a moment. */
    this.opening = null;

    this.notebook.modelChanged.connect(this.watchModel, this);
    this.notebook.activeCellChanged.connect((_, cell) => { if (this.editor && this.editor.cell !== cell) this.finish(this.editor); });
    this.watchModel();
    const themeChanged = () => {
      this.editor?.setTheme(this.theme());
      for (const cell of this.notebook.widgets) if (this.known.has(cell)) for (const image of cell.node.querySelectorAll("img")) this.showForTheme(cell, image);
    };
    themes?.themeChanged.connect(themeChanged);
    panel.disposed.connect(() => themes?.themeChanged.disconnect(themeChanged));
  }

  theme() {
    const dark = !!this.themes?.theme && !this.themes.isLight(this.themes.theme);
    return { dark, background: getComputedStyle(document.body).getPropertyValue("--jp-layout-color0").trim() || (dark ? "#111111" : "#ffffff") };
  }

  watchModel() {
    const cells = this.notebook.model?.cells;
    if (!cells) return;
    const watch = () => { for (const cell of this.notebook.widgets) this.watchCell(cell); };
    cells.changed.connect(() => queueMicrotask(watch));
    watch();
  }

  /** Pictures may have another one for dark themes in them. */
  showForTheme(cell, image) {
    if (!kind.darkPictureIn || image.alt !== kind.pictureName || !kind.text.isScene(sourceOf(cell))) return;
    const { dark } = this.theme();
    if (!dark && image.dataset.light) {
      image.src = image.dataset.light;
      delete image.dataset.light;
    }
    if (!dark || image.dataset.light) return;
    const other = kind.darkPictureIn(cell.model.attachments.get(kind.attachment)?.data ?? {});
    if (!other) return;
    image.dataset.light = image.src;
    image.src = other;
  }

  watchCell(cell) {
    if (this.known.has(cell) || cell.isDisposed || !isMarkdown(cell)) return;
    this.known.add(cell);
    const canOpen = () => kind.text.isScene(sourceOf(cell)) && !cell.readOnly;
    const mark = () => {
      cell.toggleClass(`jp-mod-${kind.global}Scene`, kind.text.isScene(sourceOf(cell)) && !kind.text.hasImages?.(sourceOf(cell)));
      cell.toggleClass(`jp-mod-${kind.global}CanOpen`, canOpen());  // then it says "Click to activate", see style/index.css
    };
    cell.model.contentChanged.connect(mark);
    mark();
    cell.node.addEventListener("load", ({ target }) => {  // pictures have more pixels than they are large, to be sharp
      if (target.tagName !== "IMG" || target.alt !== kind.pictureName || !kind.text.isScene(sourceOf(cell))) return;
      const isAnimation = !!cell.model.attachments.get(kind.attachment)?.data["image/gif"];
      target.style.width = `${target.naturalWidth / (isAnimation ? kind.animationScale : kind.text.pictureScale?.(sourceOf(cell)) ?? PICTURE_SCALE)}px`;
      this.showForTheme(cell, target);
    }, true);
    cell.node.addEventListener("click", (event) => {
      if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !canOpen()) return;
      const { target } = event;
      const isHint = target.matches(`.jp-MarkdownOutput:empty, .jp-MarkdownOutput sub:has(> a[href^="${kind.home}"])`);
      if (isHint || target.tagName === "IMG" && target.alt === kind.pictureName) this.open(cell);
    });
    cell.renderedChanged.connect((_, rendered) => {
      if (rendered) this.asText.delete(cell);
      else if (!this.asText.has(cell) && kind.text.isScene(sourceOf(cell)) && !cell.readOnly) this.open(cell);
    });
  }

  async open(cell) {
    if (this.editor?.cell === cell || this.opening === cell) {  // the second click of a double-click
      cell.rendered = true;
      return;
    }
    this.opening = cell;
    try {
      await this.openNow(cell);
    }
    finally {
      if (this.opening === cell) this.opening = null;
    }
  }

  async openNow(cell) {
    const scene = await kind.text.sceneIn(sourceOf(cell));
    if (scene === null || cell.isDisposed) return;  // a comment that only looks like a scene: plain Markdown
    if (this.editor) this.finish(this.editor);
    await cell.ready;
    if (cell.isDisposed) return;
    for (const editor of this.saving) if (editor.cell === cell) editor.dispose();  // the new one makes the animation again
    this.notebook.mode = "command";
    cell.rendered = true;
    const editor = new CellEditor(cell, scene, this);
    this.editor = editor;
    cell.addClass("jp-mod-sceneOpen");
    cell.inputArea.layout.addWidget(editor);
    requestAnimationFrame(() => editor.node.scrollIntoView?.({ block: "nearest" }));
  }

  /** Puts the picture in the place of the page. asText is for a scene that the page cannot read, such as with the marks of a merge conflict. */
  async finish(editor, asText = false) {
    if (editor.closing) return;
    const { cell } = editor;
    const hadFocus = editor.node.contains(document.activeElement);
    if (this.editor === editor) this.editor = null;
    await editor.close();
    if (cell.isDisposed) return;
    await this.render(cell);
    const selection = document.getSelection();
    if (selection.containsNode(cell.node, true)) selection.removeAllRanges();  // a double-click has selected the picture, which makes it blue
    const isOpenAgain = () => this.editor?.cell === cell;
    const isSaving = editor.picture.due && editor.picture.hasMore && !isOpenAgain();
    if (!isSaving) editor.dispose();
    if (cell.isDisposed || isOpenAgain()) return;
    cell.removeClass("jp-mod-sceneOpen");
    if (asText) this.showText(cell);
    else if (hadFocus && this.notebook.activeCell === cell) this.notebook.activate();
    if (!isSaving) return;
    this.saving.add(editor);
    await editor.saveAnimation();
    this.saving.delete(editor);
    const isDone = !editor.isDisposed;
    editor.dispose();
    if (isDone && !cell.isDisposed && cell.rendered && !isOpenAgain()) await this.render(cell);
  }

  /** JupyterLab renders again only when the text has changed, and the picture is not in the text. */
  async render(cell) {
    const renderer = cell.renderer ?? cell._renderer;
    if (renderer) await renderer.renderModel(new MimeModel({ data: { "text/markdown": sourceOf(cell) } }));
  }

  showText(cell) {
    this.asText.add(cell);
    cell.rendered = false;
    if (this.notebook.activeCell === cell) this.notebook.mode = "edit";
  }

  /** Adds a cell below the active one and opens it. */
  insert() {
    const { notebook } = this;
    const model = notebook.model;
    if (!model || model.readOnly) return;
    const index = notebook.activeCell ? notebook.activeCellIndex + 1 : model.cells.length;
    model.sharedModel.insertCell(index, { cell_type: "markdown", source: kind.text.empty, metadata: {} });
    notebook.deselectAll();
    notebook.activeCellIndex = index;
    const cell = notebook.widgets[index];
    this.watchCell(cell);
    return this.open(cell);
  }
}

/** Adds the commands, and looks after every notebook that is opened. */
export function start(app, tracker, themes, palette) {
  const notebooks = new WeakMap();
  const watch = (panel) => { if (!notebooks.has(panel)) notebooks.set(panel, new NotebookCells(app, panel, themes)); };
  tracker.widgetAdded.connect((_, panel) => watch(panel));
  tracker.forEach(watch);

  const current = () => tracker.currentWidget;
  const [insert, asText] = [`${kind.name}:insert`, `${kind.name}:edit-as-text`];
  app.commands.addCommand(insert, {
    label: kind.label,
    caption: `Insert ${kind.article} ${kind.label} cell below`,
    isEnabled: () => !!current() && !current().content.model?.readOnly,
    execute: () => notebooks.get(current())?.insert(),
  });
  app.commands.addCommand(asText, {
    label: `Edit ${kind.label} Cell as Text`,
    isEnabled: () => !!current()?.content.activeCell && kind.text.isScene(sourceOf(current().content.activeCell)),
    execute: async () => {
      const cells = notebooks.get(current());
      const cell = cells.notebook.activeCell;
      if (cells.editor?.cell === cell) await cells.finish(cells.editor);
      cells.showText(cell);
    },
  });
  palette?.addItem({ command: insert, category: "Notebook Cell Operations" });
  palette?.addItem({ command: asText, category: "Notebook Cell Operations" });
}
