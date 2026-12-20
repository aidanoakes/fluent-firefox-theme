# fluent-firefox-theme

Fluent UI React v9 light and dark themes whose colors are generated from Firefox's source code.

## Where the colors come from

`scripts/generate.mjs` downloads Firefox's design-system tokens from
[mozilla-firefox/firefox](https://github.com/mozilla-firefox/firefox) at a pinned commit:

- `toolkit/themes/shared/design-system/dist/tokens-shared.css`
- `toolkit/themes/shared/design-system/dist/tokens-platform.css`

It resolves them the way the built-in default theme does in the browser UI. That means the
`tokens-browser-theme` layer overrides the shared and platform foundation tokens. It skips
Nova, forced-colors/high-contrast and native-theme variants. It evaluates `var()`,
`light-dark()`, `color-mix()`, `oklch()` (clipped to sRGB) and `rgb()`/`hsl()`, and writes
`src/firefox-tokens.generated.ts`. `src/index.ts` maps those tokens onto Fluent's tokens.

Fluent needs 16 brand shades and Firefox has 10 blues. Steps 50–130 and 150 are Firefox's own
blues: Fluent's light primary (step 80) is `--color-blue-60`. Steps 10–40, 140 and 160 are
extrapolated or interpolated along Firefox's OKLCH curve.

## Build

```powershell
npm install
npm run generate          # regenerate from the pinned Firefox commit
npm run generate:latest   # or from Firefox main (then update PINNED_REF to lock it)
npm run build
```

## Use

```tsx
import { FluentProvider, Button } from '@fluentui/react-components';
import { firefoxLightTheme, firefoxDarkTheme } from 'fluent-firefox-theme';

export const App = () => (
  <FluentProvider theme={firefoxLightTheme}>
    <Button appearance="primary">Firefox blue</Button>
  </FluentProvider>
);
```

Raw Firefox values are also exported: `firefoxTokens`, `firefoxPalette`, `firefoxBrandRamp`
and `firefoxSource` (the commit they came from).

## License

The code in this repository is MIT. The color values in `src/firefox-tokens.generated.ts`
are derived from Mozilla Firefox, licensed under the
[Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
