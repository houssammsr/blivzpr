import { themeQuartz } from 'ag-grid-community';

// Export a light theme to be passed to the grid `theme` option
export const agGridThemeLight = themeQuartz.withParams({
  browserColorScheme: 'light',
  headerFontSize: 14,
});

export default agGridThemeLight;
