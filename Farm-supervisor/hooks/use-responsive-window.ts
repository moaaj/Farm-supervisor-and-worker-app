import { useMemo } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

/** Shortest side ≥ 600dp → tablet class (Android tablets, large phones in landscape, iPad). */
const TABLET_SHORTEST_SIDE_DP = 600;

export type ResponsiveWindow = {
  width: number;
  height: number;
  fontScale: number;
  scale: number;
  isLandscape: boolean;
  isPortrait: boolean;
  isTablet: boolean;
  isPhone: boolean;
  shortestSide: number;
  longestSide: number;
  /** Centered column max width on large screens */
  contentMaxWidth: number;
  /** Columns for dashboard-style card grids (stats, quick actions) */
  dashboardGridColumns: number;
  horizontalPadding: number;
  /** Extra scroll bottom space above the floating tab bar */
  scrollBottomInset: number;
  /**
   * Android: `useWindowDimensions` tracks rotation reliably; keep this flag for
   * call sites that need platform-specific layout tweaks.
   */
  isAndroid: boolean;
};

export function useResponsiveWindow(): ResponsiveWindow {
  const { width, height, fontScale, scale } = useWindowDimensions();
  const isLandscape = width > height;
  const shortestSide = Math.min(width, height);
  const longestSide = Math.max(width, height);
  const isAndroid = Platform.OS === 'android';

  const isTablet =
    (Platform.OS === 'ios' && Platform.isPad === true) ||
    shortestSide >= TABLET_SHORTEST_SIDE_DP;

  return useMemo(() => {
    let dashboardGridColumns = 2;
    if (isTablet) {
      dashboardGridColumns = isLandscape ? 4 : shortestSide >= 700 ? 3 : 2;
    } else if (isLandscape && width >= 568) {
      dashboardGridColumns = 4;
    }

    const horizontalPadding = isTablet
      ? isLandscape
        ? 32
        : 28
      : isLandscape
        ? 20
        : 24;

    const contentMaxWidth = isTablet ? Math.min(1120, width) : width;

    const scrollBottomInset =
      isLandscape && isAndroid ? 88 : isLandscape ? 84 : isAndroid ? 112 : 108;

    return {
      width,
      height,
      fontScale,
      scale,
      isLandscape,
      isPortrait: !isLandscape,
      isTablet,
      isPhone: !isTablet,
      shortestSide,
      longestSide,
      contentMaxWidth,
      dashboardGridColumns,
      horizontalPadding,
      scrollBottomInset,
      isAndroid,
    };
  }, [width, height, fontScale, scale, isLandscape, isTablet, isAndroid]);
}
