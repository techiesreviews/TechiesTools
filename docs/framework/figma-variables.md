# Figma variables

"Save for Figma" in the Framework export window downloads `figma-variables.zip` with `Phone.json` and `Desktop.json`. Figma reads both without a plugin. The files stand beside the Framework Artifact Set and are not part of `framework.zip`.

## Why this way

Figma imports design token files itself: create a collection in the Variables view and drop the files in. It makes one mode per file. A plugin or Figma's web API would need an account link or an Enterprise plan. The rules come from [Figma's help page](https://help.figma.com/hc/en-us/articles/15343816063383-Modes-for-variables).

## What goes where

| Framework | Name in Figma | Kind |
| --- | --- | --- |
| Color and its shades | `color/<name>/base`, `color/<name>/light` and so on | Color |
| Semantic role | `semantic/action`, linked to its color | Color |
| Font | `typography/family-body` | Font name |
| Text size, spacing, corner | `typography/m`, `spacing/l`, `radius/s` | Pixels: smallest size in Phone, largest in Desktop |
| Your own variable | `custom/<name>` | By its value |

One rem counts as 16 pixels. Colors become sRGB, because Figma's import accepts only sRGB and HSL.

## What is left out

- Colors with transparency.
- Colors not written as hex, `rgb()` or `oklch()`, such as `hsl()` or `lab()`. Write them in one of those three to include them.
- Sizes such as `50%`.
- Links to a variable that does not exist or is left out itself.

The window names each one after the download, with the reason. A very bright `oklch()` color that a normal screen cannot show becomes the nearest sRGB values, so it can look a little different in Figma.

## Checks

`tests/framework-figma-variables.test.mjs` reads the files back by the rules on Figma's help page and compares every name and value. A real import into Figma has not been done yet (TOOLS-68).
