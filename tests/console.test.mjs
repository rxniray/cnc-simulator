import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.SVGElement = dom.window.SVGElement;

const require = createRequire(import.meta.url);
const React = require("react");
const { render, screen, fireEvent, cleanup } = require("@testing-library/react");
const { CncConsole } = require("../.test-build/components/CncConsole.js");
const { DIALECTS } = require("../.test-build/parser/dialects/index.js");

const baseProps = {
  mode: "mill",
  code: "G0 X0 Y0 Z10\n/G1 X20 F200\nG1 Y20 F200",
  onChangeCode: () => {},
  ops: [
    { t: "Rapid", line: 1, from: { x: 0, y: 0, z: 10 }, to: { x: 0, y: 0, z: 10 }, f: 0, s: 1000, tool: 1 },
    { t: "Feed", line: 2, from: { x: 0, y: 0, z: 10 }, to: { x: 20, y: 0, z: 10 }, f: 200, s: 1000, tool: 1 },
    { t: "Feed", line: 3, from: { x: 20, y: 0, z: 10 }, to: { x: 20, y: 20, z: 10 }, f: 200, s: 1000, tool: 1 },
  ],
  step: 0,
  playing: false,
  speed: 1,
  view: { mode: "solid", rapids: true, paths: true, grid: true, stock: true },
  toolPos: { x: 0, y: 0, z: 10 },
  onPlay: () => {},
  onPause: () => {},
  onSeek: () => {},
  onSpeed: () => {},
  onView: () => {},
  onCam: () => {},
  onSetToolOffset: () => {},
};

// 1. Перевірка рендеру всіх 14 верстатів у фрезерному та токарному режимах
for (const id of Object.keys(DIALECTS)) {
  for (const mode of ["mill", "turn"]) {
    const { unmount } = render(React.createElement(CncConsole, { ...baseProps, dialect: id, mode }));
    assert.ok(screen.getByText("GRAPH"), `GRAPH має відображатися для ${id} (${mode})`);
    assert.ok(screen.getByText("RESET"), `RESET має відображатися для ${id} (${mode})`);
    if (mode === "turn") {
      assert.ok(screen.getByText("CHUCK"), `CHUCK має відображатися у токарному режимі для ${id}`);
    }
    unmount();
    cleanup();
  }
}

// 2. Перевірка G28 на відсутність накопичення координат при повторних кліках
{
  const offsets = [];
  const { unmount } = render(
    React.createElement(CncConsole, {
      ...baseProps,
      dialect: "fanuc",
      onSetToolOffset: (x, y, z) => offsets.push([x, y, z]),
    })
  );
  fireEvent.click(screen.getByText("G28"));
  const afterFirst = offsets.at(-1);
  fireEvent.click(screen.getByText("G28"));
  const afterSecond = offsets.at(-1);
  assert.deepEqual(afterSecond, afterFirst, "Повторний клік G28 не має зміщувати інструмент далі");
  unmount();
  cleanup();
}

// 3. Перевірка блокування пуску при розтиснутому патроні (токарка)
{
  let started = false;
  const { unmount } = render(
    React.createElement(CncConsole, {
      ...baseProps,
      dialect: "fanuc",
      mode: "turn",
      onPlay: () => { started = true; },
    })
  );
  fireEvent.click(screen.getByText("CHUCK"));
  fireEvent.click(screen.getByText("CYCLE"));
  assert.equal(started, false, "Верстат не має стартувати з розтиснутим патроном");
  assert.ok(screen.getByText(/ALARM: CHUCK OPEN/i));
  unmount();
  cleanup();
}

// 4. Перевірка блокування пуску при вимкненому вакуумі на BENNET
{
  let started = false;
  const { unmount } = render(
    React.createElement(CncConsole, {
      ...baseProps,
      dialect: "bennet",
      onPlay: () => { started = true; },
    })
  );
  fireEvent.click(screen.getByText("VAC Z1"));
  fireEvent.click(screen.getByText("VAC Z2"));
  fireEvent.click(screen.getByText("START"));
  assert.equal(started, false, "Bennet не має стартувати без вакуумного притиску");
  assert.ok(screen.getByText(/ALARM: VACUUM OFF/i));
  unmount();
  cleanup();
}

// 5. Перевірка Z-PROBE на ISO/GRBL
{
  const { unmount } = render(React.createElement(CncConsole, { ...baseProps, dialect: "iso" }));
  fireEvent.click(screen.getByText("Z-PROBE"));
  assert.ok(screen.getByText(/Z-PROBE OK/i));
  unmount();
  cleanup();
}

console.log("CONSOLE ALL OK (14 діалектів × 2 режими + G28 + безпеки)");
