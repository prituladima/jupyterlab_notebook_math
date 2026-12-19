// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Runs first in the page of web/, in the place of the script that the IDE plugin makes: connects it to cells.js.
{
  const { theme, options, receive } = window.frameElement.notebookHost;
  window.sendToIde = receive;
  window.ideTheme = theme;
  window.ideOptions = options;
}
