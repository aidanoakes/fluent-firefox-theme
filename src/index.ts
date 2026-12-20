import {
  BrandVariants,
  Theme,
  createDarkTheme,
  createLightTheme,
} from '@fluentui/react-components';
import {
  firefoxBrandRamp,
  firefoxPalette,
  firefoxSource,
  firefoxTokens,
} from './firefox-tokens.generated';

export { firefoxBrandRamp, firefoxPalette, firefoxSource, firefoxTokens };

/** 16-step Fluent brand ramp built from Firefox's --color-blue-* scale. */
export const firefoxBrand: BrandVariants = { ...firefoxBrandRamp };

type FirefoxScheme = (typeof firefoxTokens)['light' | 'dark'];

/**
 * Maps Firefox default-theme tokens onto Fluent v9 alias tokens.
 * Background layering follows Fluent's convention (1 = primary surface):
 *   light: panel (white) > toolbar > toolbox (tab strip)
 *   dark:  toolbar > sidebar/toolbox (Firefox's darkest surfaces)
 */
function firefoxOverrides(ff: FirefoxScheme, surfaces: [string, string, string]): Partial<Theme> {
  const [bg1, bg2, bg3] = surfaces;
  return {
    colorNeutralBackground1: bg1,
    colorNeutralBackground1Hover: ff['button-background-color-hover'],
    colorNeutralBackground1Pressed: ff['button-background-color-active'],
    colorNeutralBackground2: bg2,
    colorNeutralBackground3: bg3,
    colorSubtleBackgroundHover: ff['toolbarbutton-background-color-hover'],
    colorSubtleBackgroundPressed: ff['toolbarbutton-background-color-active'],

    colorNeutralForeground1: ff['toolbar-text-color'],
    colorNeutralForeground2: ff['text-color-deemphasized'],
    colorNeutralForeground3: ff['text-color-deemphasized'],
    colorNeutralForegroundDisabled: ff['text-color-disabled'],
    colorNeutralForegroundOnBrand: ff['button-text-color-primary'],

    colorNeutralStroke1: ff['border-color-interactive'],
    colorNeutralStroke2: ff['card-border-color'],

    colorBrandBackground: ff['color-accent-primary'],
    colorBrandBackgroundHover: ff['color-accent-primary-hover'],
    colorBrandBackgroundPressed: ff['color-accent-primary-active'],
    colorCompoundBrandBackground: ff['color-accent-primary'],
    colorCompoundBrandBackgroundHover: ff['color-accent-primary-hover'],
    colorCompoundBrandBackgroundPressed: ff['color-accent-primary-active'],
    colorCompoundBrandStroke: ff['color-accent-primary'],
    colorBrandForeground1: ff['color-accent-primary'],
    colorBrandForegroundLink: ff['link-color'],
    colorBrandForegroundLinkHover: ff['link-color-hover'],
    colorBrandForegroundLinkPressed: ff['link-color-active'],
    colorStrokeFocus2: ff['focus-outline-color'],

    colorStatusDangerForeground1: ff['text-color-error'],
    colorStatusDangerBackground1: ff['background-color-critical'],
    colorStatusSuccessForeground1: ff['icon-color-success'],
    colorStatusSuccessBackground1: ff['background-color-success'],
    colorStatusWarningForeground1: ff['icon-color-warning'],
    colorStatusWarningBackground1: ff['background-color-warning'],
  };
}

const light = firefoxTokens.light;
const dark = firefoxTokens.dark;

export const firefoxLightTheme: Theme = {
  ...createLightTheme(firefoxBrand),
  ...firefoxOverrides(light, [
    light['panel-background-color'],
    light['toolbar-background-color'],
    light['toolbox-background-color'],
  ]),
};

export const firefoxDarkTheme: Theme = {
  ...createDarkTheme(firefoxBrand),
  ...firefoxOverrides(dark, [
    dark['toolbar-background-color'],
    dark['sidebar-background-color'],
    dark['toolbox-background-color'],
  ]),
};
