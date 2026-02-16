import { themeQuartz } from 'ag-grid-community';

// Export a dark theme to be passed to the grid `theme` option
export const agGridThemeDark = themeQuartz.withParams({
  backgroundColor: '#09090B',
  borderColor: '#27272A',
  browserColorScheme: 'dark',
  foregroundColor: '#FAFAFA',
  headerBackgroundColor: '#18181B',
  headerFontSize: 14,
});

export default agGridThemeDark;
