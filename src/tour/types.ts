import { MemberPermissions } from '../types';

export type TourMode = 'watch' | 'practice';
export type TourType = 'member' | 'coordinator' | 'whats_new';

export interface TourPracticalConfig {
  /** Event key emitted via emitTourPracticeAction(actionKey) when completed */
  actionKey: string;
  /** Short Bengali badge shown while waiting for user interaction */
  waitingLabel?: string;
}

export interface TourStep {
  id: string;
  title: string;
  description: string;
  actionHint: string;
  /** Optional custom Bengali sentence for TTS ("শুনুন" button) */
  ttsTextBn?: string;
  /** Canonical item id in src/lib/menuConfig.ts used by Tour Health Check */
  menuConfigId?: string;
  /** Tour version in which this step was introduced */
  versionAdded?: number;
  /** Optional route to navigate to; '__FIRST_CONTACT__' resolves first visible contact dynamically */
  route?: string;
  /** Primary target CSS selector (usually `[data-tour="..."]`) */
  targetSelector?: string;
  /** Optional mobile (<1024px) alternate selector when layout differs */
  mobileTargetSelector?: string;
  /** Open the mobile drawer sidebar on <1024px so sidebar links are visible */
  mobileSidebar?: boolean;
  /** Optional safe selector to click before highlighting (e.g. tab switch) */
  prepareClickSelector?: string;
  /** Practical-mode interaction detector */
  practicalAction?: TourPracticalConfig;
  /** True for dangerous buttons (Delete / Wipe Data) — always explain only, block click-through */
  dangerousExplainOnly?: boolean;
  /** Feature/permission/role gates so disabled items skip cleanly */
  requiresFeature?: 'featureMyDawahTrack' | 'featureCareRadar' | 'featureIslamicQa';
  requiresPermission?: keyof MemberPermissions;
  requiresAiCenter?: boolean;
  requiresCoordinator?: boolean;
  requiresAdmin?: boolean;
  isIntro?: boolean;
  isOutro?: boolean;
}
