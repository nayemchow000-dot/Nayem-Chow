import type { MemberPermissions, PortalSettings, UserRole } from '../types';

export type MenuIconName =
  | 'home'
  | 'today'
  | 'contacts'
  | 'categories'
  | 'activities'
  | 'ai'
  | 'monitoring'
  | 'analytics'
  | 'admin'
  | 'settings'
  | 'help'
  | 'my_track'
  | 'my_circle'
  | 'my_dawah'
  | 'my_time'
  | 'my_reports'
  | 'my_privacy'
  | 'my_profile'
  | 'care'
  | 'voice'
  | 'followup'
  | 'plus'
  | 'islamic_qa'
  | 'knowledge_base';

export interface MenuAuthContext {
  role: UserRole;
  permissions?: MemberPermissions;
  featureFlags: PortalSettings;
}

export interface PageActionChip {
  id: string;
  label: string;
  route?: string;
  actionEvent?: 'open_followup_modal' | 'open_voice_center' | 'open_care_drawer' | 'start_tour' | 'page_new' | 'page_filter' | 'page_import' | 'page_voice';
  variant?: 'accent' | 'default';
  roles?: UserRole[];
  permissionKey?: keyof MemberPermissions;
  featureFlagKey?: keyof PortalSettings;
}

export interface MenuItemDef {
  id: string;
  titleBn: string;
  actionSubtitleBn: string;
  englishTooltip: string;
  route: string;
  matchPrefixes?: string[];
  iconName: MenuIconName;
  roles: UserRole[];
  permissionKey?: keyof MemberPermissions;
  featureFlagKey?: keyof PortalSettings;
  adminSection?: 'main' | 'footer';
  badgeType?: 'care' | 'voice' | 'reports';
  keywords: string[];
  pageActions?: PageActionChip[];
}

export interface LauncherChip {
  id: string;
  label: string;
  route?: string;
  actionEvent?: 'open_followup_modal' | 'open_voice_center' | 'open_care_drawer' | 'start_tour';
  roles?: UserRole[];
  permissionKey?: keyof MemberPermissions;
  featureFlagKey?: keyof PortalSettings;
  keywords: string[];
}

export interface LauncherRoom {
  id: string;
  menuId: string;
  titleBn: string;
  descriptionBn: string;
  route: string;
  iconName: MenuIconName;
  badgeType?: 'care' | 'voice' | 'reports';
  roles: UserRole[];
  permissionKey?: keyof MemberPermissions;
  featureFlagKey?: keyof PortalSettings;
  quickAdd?: {
    label: string;
    route?: string;
    actionEvent?: 'open_followup_modal' | 'open_voice_center';
    roles?: UserRole[];
    permissionKey?: keyof MemberPermissions;
  };
  chips: LauncherChip[];
}

export interface LauncherGroupCard {
  id: string;
  titleBn: string;
  subtitleBn: string;
  accentTone: 'emerald' | 'amber' | 'sky' | 'violet';
  roles: UserRole[];
  rooms: LauncherRoom[];
}

export interface QuickAddItem {
  id: string;
  labelBn: string;
  subtitleBn: string;
  iconName: MenuIconName;
  route?: string;
  actionEvent?: 'open_followup_modal' | 'open_voice_center';
  roles: UserRole[];
  permissionKey?: keyof MemberPermissions;
  featureFlagKey?: keyof PortalSettings;
  keywords: string[];
}

export interface SearchableMenuAction {
  id: string;
  titleBn: string;
  subtitleBn: string;
  groupLabel: string;
  route?: string;
  actionEvent?: 'open_followup_modal' | 'open_voice_center' | 'open_care_drawer' | 'start_tour';
  iconName: MenuIconName;
  keywords: string[];
}

export function isAllowedByAuth(
  item: {
    roles?: UserRole[];
    permissionKey?: keyof MemberPermissions;
    featureFlagKey?: keyof PortalSettings;
  },
  ctx: MenuAuthContext
): boolean {
  if (item.roles && !item.roles.includes(ctx.role)) return false;
  if (item.featureFlagKey && !ctx.featureFlags[item.featureFlagKey]) return false;
  if (item.permissionKey) {
    if (ctx.role === 'admin') return true;
    if (ctx.role !== 'responsible') return false;
    return Boolean(ctx.permissions?.[item.permissionKey]);
  }
  return true;
}

// ==========================================
// 1. CANONICAL MENU ITEMS (E2 & E3)
// ==========================================

export const COORDINATOR_MENU_ITEMS: MenuItemDef[] = [
  {
    id: 'home',
    titleBn: 'হোম',
    actionSubtitleBn: 'সব ঘর · দ্রুত কাজ',
    englishTooltip: 'Home Launcher',
    route: '/',
    iconName: 'home',
    roles: ['admin', 'responsible'],
    keywords: ['হোম', 'লঞ্চার', 'home', 'launcher', 'সব কাজ', 'শুরু'],
  },
  {
    id: 'today',
    titleBn: 'আজকের কাজ',
    actionSubtitleBn: 'করণীয় · কেয়ার · ফলোআপ',
    englishTooltip: 'Today Work & Care Radar',
    route: '/today',
    matchPrefixes: ['/today'],
    iconName: 'today',
    roles: ['admin', 'responsible'],
    badgeType: 'care',
    keywords: ['আজকের কাজ', 'প্রায়োরিটি', 'priority', 'care radar', 'কেয়ার রাডার', 'ফলোআপ', 'today'],
    pageActions: [
      { id: 'today_care', label: 'কেয়ার রাডার', actionEvent: 'open_care_drawer', variant: 'accent', featureFlagKey: 'featureCareRadar' },
      { id: 'today_followup', label: '+ ফলোআপ যোগ', actionEvent: 'open_followup_modal' },
      { id: 'today_contacts', label: 'সদস্য তালিকা', route: '/contacts' },
      { id: 'today_voice', label: 'ভয়েস কমান্ড', actionEvent: 'open_voice_center' },
    ],
  },
  {
    id: 'contacts',
    titleBn: 'সদস্য ও পরিচিতজন',
    actionSubtitleBn: 'তালিকা · নতুন যোগ · প্রোফাইল',
    englishTooltip: 'Dawah Members Directory',
    route: '/contacts',
    matchPrefixes: ['/contacts'],
    iconName: 'contacts',
    roles: ['admin', 'responsible'],
    keywords: ['সদস্য', 'পরিচিতজন', 'নতুন সদস্য', 'মেম্বার যোগ', 'সদস্য তালিকা', 'contacts', 'add member', 'brother'],
    pageActions: [
      { id: 'new_member', label: '+ নতুন সদস্য যোগ', actionEvent: 'page_new', variant: 'accent' },
      { id: 'import_csv', label: 'আমদানি', actionEvent: 'page_import', roles: ['admin'] },
      { id: 'filter_members', label: 'ফিল্টার', actionEvent: 'page_filter' },
      { id: 'voice_member', label: 'ভয়েস', actionEvent: 'open_voice_center' },
    ],
  },
  {
    id: 'categories',
    titleBn: 'ক্যাটাগরি ও ক্যাম্পেইন',
    actionSubtitleBn: 'বানান · যুক্ত করুন',
    englishTooltip: 'Categories & Campaigns',
    route: '/categories',
    matchPrefixes: ['/categories'],
    iconName: 'categories',
    roles: ['admin', 'responsible'],
    keywords: ['ক্যাটাগরি', 'ক্যাম্পেইন', 'ফজর', 'ট্যাগ', 'categories', 'campaign', 'নতুন ক্যাটাগরি'],
    pageActions: [
      { id: 'new_category', label: '+ নতুন ক্যাটাগরি', actionEvent: 'page_new', variant: 'accent', roles: ['admin'] },
      { id: 'assign_members', label: 'সদস্য যুক্ত/বাদ', route: '/categories' },
      { id: 'view_contacts', label: 'সদস্য তালিকা', route: '/contacts' },
    ],
  },
  {
    id: 'activities',
    titleBn: 'কার্যক্রম',
    actionSubtitleBn: 'মজলিস · জামাত · ক্যাম্পেইন',
    englishTooltip: 'Regular Dawah Activities',
    route: '/activities',
    matchPrefixes: ['/activities'],
    iconName: 'activities',
    roles: ['admin', 'responsible'],
    keywords: ['কার্যক্রম', 'মজলিস', 'জামাত', 'দাওয়াহ কাজ', 'উপস্থিতি', 'activities', 'লগ'],
    pageActions: [
      { id: 'log_activity', label: '+ কার্যক্রম লগ', actionEvent: 'page_new', variant: 'accent', permissionKey: 'logDawahForOthers' },
      { id: 'voice_log', label: 'ভয়েস কমান্ড', actionEvent: 'open_voice_center' },
      { id: 'view_analytics', label: 'অগ্রগতি চার্ট', route: '/analytics' },
    ],
  },
  {
    id: 'ai_dashboard',
    titleBn: 'ভয়েস ও এআই',
    actionSubtitleBn: 'বলুন · রিভিউ · প্রশ্ন করুন',
    englishTooltip: 'Voice & AI Center',
    route: '/ai-dashboard',
    matchPrefixes: ['/ai-dashboard'],
    iconName: 'ai',
    roles: ['admin', 'responsible'],
    permissionKey: 'useVoiceUpdate',
    badgeType: 'voice',
    keywords: ['ভয়েস', 'এআই', 'রিভিউ', 'পেন্ডিং', 'চ্যাট', 'ai', 'voice update', 'সহায়ক'],
    pageActions: [
      { id: 'voice_command', label: 'ভয়েস কমান্ড দিন', actionEvent: 'open_voice_center', variant: 'accent' },
      { id: 'ai_contacts', label: 'সদস্য প্রোফাইল', route: '/contacts' },
      { id: 'voice_help', label: 'কমান্ড তালিকা', route: '/help' },
    ],
  },
  {
    id: 'islamic_qa',
    titleBn: 'মাসআলা ও প্রশ্নোত্তর',
    actionSubtitleBn: 'জ্ঞানভান্ডার · FAQ · দলিল',
    englishTooltip: 'Evidence-Grounded Islamic Q&A',
    route: '/islamic-qa',
    matchPrefixes: ['/islamic-qa'],
    iconName: 'islamic_qa',
    roles: ['admin', 'responsible'],
    featureFlagKey: 'featureIslamicQa',
    keywords: ['মাসআলা', 'প্রশ্নোত্তর', 'ফতোয়া', 'দলিল', 'কুরআন', 'হাদিস', 'জ্ঞানভান্ডার', 'faq', 'islamic qa', 'masala', 'fatwa'],
    pageActions: [
      { id: 'qa_voice', label: 'ভয়েসে প্রশ্ন', actionEvent: 'open_voice_center', variant: 'accent' },
      { id: 'qa_kb_browse', label: 'জ্ঞানভান্ডার ও দলিল', route: '/islamic-qa?tab=kb' },
      { id: 'qa_faq_tab', label: 'যাচাইকৃত FAQ', route: '/islamic-qa?tab=faq' },
      { id: 'qa_kb_admin', label: 'KB ও ডকুমেন্ট পরিচালনা', route: '/knowledge-base' },
    ],
  },
  {
    id: 'monitoring',
    titleBn: 'মনিটরিং ও রিপোর্ট',
    actionSubtitleBn: 'রিপোর্ট · সম্মতি · স্ক্রিন টাইম',
    englishTooltip: 'Monitoring & Reports',
    route: '/monitoring',
    matchPrefixes: ['/monitoring'],
    iconName: 'monitoring',
    roles: ['admin', 'responsible'],
    badgeType: 'reports',
    keywords: ['মনিটরিং', 'রিপোর্ট', 'সম্মতি', 'স্ক্রিন টাইম', 'monitoring', 'summary', 'প্রিন্ট'],
    pageActions: [
      { id: 'care_drawer', label: 'কেয়ার রাডার', actionEvent: 'open_care_drawer', variant: 'accent', featureFlagKey: 'featureCareRadar' },
      { id: 'today_matrix', label: 'আজকের কাজ', route: '/today' },
      { id: 'analytics_page', label: 'গ্রোথ চার্ট', route: '/analytics' },
    ],
  },
  {
    id: 'analytics',
    titleBn: 'অগ্রগতি বিশ্লেষণ',
    actionSubtitleBn: 'চার্ট · স্টেজ · ট্রেন্ড',
    englishTooltip: 'Growth Analytics',
    route: '/analytics',
    matchPrefixes: ['/analytics'],
    iconName: 'analytics',
    roles: ['admin', 'responsible'],
    keywords: ['অগ্রগতি', 'বিশ্লেষণ', 'চার্ট', 'স্টেজ', 'গ্রোথ', 'analytics', 'trend'],
    pageActions: [
      { id: 'analytics_contacts', label: 'সদস্য তালিকা', route: '/contacts' },
      { id: 'analytics_monitoring', label: 'মনিটরিং রিপোর্ট', route: '/monitoring' },
    ],
  },
  {
    id: 'admin_accounts',
    titleBn: 'প্রশাসন',
    actionSubtitleBn: 'অ্যাকাউন্ট · অনুমতি',
    englishTooltip: 'Login Accounts & Permissions',
    route: '/admin/accounts',
    matchPrefixes: ['/admin/accounts'],
    iconName: 'admin',
    roles: ['admin'],
    keywords: ['প্রশাসন', 'লগইন অ্যাকাউন্ট', 'পাসওয়ার্ড রিসেট', 'অনুমতি', 'রোল', 'দায়িত্ব অ্যাসাইন', 'admin', 'accounts'],
    pageActions: [
      { id: 'new_account', label: '+ নতুন লগইন অ্যাকাউন্ট', actionEvent: 'page_new', variant: 'accent' },
      { id: 'members_link', label: 'সদস্য ও পরিচিতজন', route: '/contacts' },
      { id: 'portal_settings', label: 'সিস্টেম সেটিংস', route: '/settings' },
    ],
  },
  {
    id: 'knowledge_base',
    titleBn: 'জ্ঞানভান্ডার ও FAQ',
    actionSubtitleBn: 'উৎস · ডোমেইন · ফিডব্যাক',
    englishTooltip: 'Islamic Knowledge Base & Verification',
    route: '/admin/knowledge-base',
    matchPrefixes: ['/admin/knowledge-base', '/knowledge-base'],
    iconName: 'knowledge_base',
    roles: ['admin', 'responsible'],
    featureFlagKey: 'featureIslamicQa',
    keywords: ['জ্ঞানভান্ডার', 'ফতোয়া', 'ডোমেইন', 'উৎস', 'পিডিএফ', 'knowledge base', 'kb', 'faq'],
  },
  {
    id: 'settings',
    titleBn: 'সেটিংস',
    actionSubtitleBn: 'ব্র্যান্ড · ট্র্যাকার · থিম',
    englishTooltip: 'System Settings',
    route: '/settings',
    matchPrefixes: ['/settings'],
    iconName: 'settings',
    roles: ['admin'],
    adminSection: 'footer',
    keywords: ['সেটিংস', 'ব্র্যান্ড', 'লোগো', 'থিম', 'ট্র্যাকার', 'কেয়ার সীমা', 'settings', 'ট্যুর'],
    pageActions: [
      { id: 'open_tour', label: 'অ্যাপ ট্যুর দেখুন', actionEvent: 'start_tour', variant: 'accent' },
      { id: 'open_help', label: 'সাহায্য ও ভয়েস তালিকা', route: '/help' },
    ],
  },
  {
    id: 'help',
    titleBn: 'সাহায্য ও ট্যুর',
    actionSubtitleBn: 'ট্যুর · ভয়েস কমান্ড · FAQ',
    englishTooltip: 'Help & Guided Tour',
    route: '/help',
    matchPrefixes: ['/help'],
    iconName: 'help',
    roles: ['admin', 'responsible'],
    adminSection: 'footer',
    keywords: ['সাহায্য', 'ট্যুর', 'গাইড', 'ভয়েস কমান্ড', 'প্রশ্ন', 'help', 'tour', 'faq'],
  },
  // Personal items accessible to Responsible / Admin in secondary section
  {
    id: 'my_track',
    titleBn: 'আমার আমল',
    actionSubtitleBn: 'দৈনিক চেকলিস্ট · রিপোর্ট',
    englishTooltip: 'My Dawah Track',
    route: '/my-track',
    matchPrefixes: ['/my-track', '/my-reports', '/my-settings'],
    iconName: 'my_track',
    roles: ['responsible', 'admin'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['আমার আমল', 'দাওয়াহ ট্র্যাক', 'চেকলিস্ট', 'my track'],
  },
  {
    id: 'my_dashboard',
    titleBn: 'আমার প্রোফাইল',
    actionSubtitleBn: 'প্রোফাইল · থিম · পাসওয়ার্ড',
    englishTooltip: 'My Profile & Preferences',
    route: '/my-dashboard',
    matchPrefixes: ['/my-dashboard'],
    iconName: 'my_profile',
    roles: ['responsible', 'admin'],
    keywords: ['আমার প্রোফাইল', 'পাসওয়ার্ড', 'পাবলিক লিংক', 'my dashboard'],
  },
];

export const MEMBER_MENU_ITEMS: MenuItemDef[] = [
  {
    id: 'home',
    titleBn: 'হোম',
    actionSubtitleBn: 'অগ্রগতি রিং · আজকের কাজ',
    englishTooltip: 'Member Home',
    route: '/',
    iconName: 'home',
    roles: ['member'],
    keywords: ['হোম', 'হোম পেজ', 'home', 'অগ্রগতি', 'শুরু'],
  },
  {
    id: 'my_track',
    titleBn: 'আমার আমল',
    actionSubtitleBn: 'চেকলিস্ট · রিপোর্ট · ভয়েস',
    englishTooltip: 'My Daily Amal',
    route: '/my-track',
    matchPrefixes: ['/my-track'],
    iconName: 'my_track',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['আমার আমল', 'চেকলিস্ট', 'রিপোর্ট জমা', 'আজ বাদ দিন', 'ভয়েস', 'নোট', 'my track', 'amal'],
    pageActions: [
      { id: 'member_voice', label: 'ভয়েস কমান্ড', actionEvent: 'open_voice_center', variant: 'accent' },
      { id: 'member_dawah_tab', label: 'দাওয়াতি কাজ', route: '/my-track?tab=dawah' },
      { id: 'member_time_btn', label: 'আমার সময়', route: '/my-time' },
      { id: 'member_privacy_btn', label: 'গোপনীয়তা', route: '/my-settings' },
    ],
  },
  {
    id: 'my_dawah',
    titleBn: 'আমার দাওয়াতি কাজ',
    actionSubtitleBn: 'দাওয়াত লগ · ফলাফল · নোট',
    englishTooltip: 'My Dawah Logs',
    route: '/my-track?tab=dawah',
    iconName: 'my_dawah',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['দাওয়াতি কাজ', 'দাওয়াত লগ', 'কাকে দাওয়াত', 'ফলাফল', 'dawah log'],
  },
  {
    id: 'my_circle',
    titleBn: 'আমার তত্ত্বাবধানে',
    actionSubtitleBn: 'যোগ করুন · আমল রেকর্ড · ফলোআপ',
    englishTooltip: 'My Supervised Circle',
    route: '/my-circle',
    matchPrefixes: ['/my-circle'],
    iconName: 'my_circle',
    roles: ['member'],
    featureFlagKey: 'featureMemberAddPeople',
    keywords: ['আমার তত্ত্বাবধানে', 'তত্ত্বাবধান', 'নতুন সদস্য', 'সদস্য যোগ', 'আমল রেকর্ড', 'ফলোআপ', 'my circle', 'circle'],
    pageActions: [
      { id: 'circle_new', label: '+ নতুন সদস্য', actionEvent: 'page_new', variant: 'accent' },
      { id: 'circle_voice', label: 'ভয়েস কমান্ড', actionEvent: 'open_voice_center' },
      { id: 'circle_my_track', label: 'আমার আমল', route: '/my-track' },
    ],
  },
  {
    id: 'my_time',
    titleBn: 'আমার সময়',
    actionSubtitleBn: 'স্ক্রিন টাইম · লক্ষ্য · স্ক্রিনশট',
    englishTooltip: 'Screen Time & Productive Time',
    route: '/my-time',
    matchPrefixes: ['/my-time'],
    iconName: 'my_time',
    roles: ['member'],
    keywords: ['আমার সময়', 'স্ক্রিন টাইম', 'স্ক্রিনশট', 'প্রোডাক্টিভ', 'লক্ষ্য', 'my time', 'screen time'],
    pageActions: [
      { id: 'time_track', label: 'আজকের আমল', route: '/my-track', variant: 'accent' },
      { id: 'time_reports', label: 'সাপ্তাহিক রিপোর্ট', route: '/my-reports' },
      { id: 'time_privacy', label: 'শেয়ারিং সেটিংস', route: '/my-settings' },
    ],
  },
  {
    id: 'my_reports',
    titleBn: 'আমার রিপোর্ট',
    actionSubtitleBn: 'সাপ্তাহিক · মাসিক · স্ট্রিক',
    englishTooltip: 'Weekly & Monthly Reports',
    route: '/my-reports',
    matchPrefixes: ['/my-reports'],
    iconName: 'my_reports',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['আমার রিপোর্ট', 'সাপ্তাহিক', 'মাসিক', 'স্ট্রিক', 'my reports', 'weekly'],
  },
  {
    id: 'my_privacy',
    titleBn: 'গোপনীয়তা ও শেয়ারিং',
    actionSubtitleBn: 'মনিটরিং ON/OFF · ইতিহাস',
    englishTooltip: 'Privacy & Sharing Consent',
    route: '/my-settings',
    matchPrefixes: ['/my-settings'],
    iconName: 'my_privacy',
    roles: ['member'],
    keywords: ['গোপনীয়তা', 'শেয়ারিং', 'মনিটরিং', 'কারা দেখছে', 'সম্মতি', 'privacy', 'sharing'],
  },
  {
    id: 'my_dashboard',
    titleBn: 'আমার প্রোফাইল',
    actionSubtitleBn: 'প্রোফাইল · লিংক · থিম',
    englishTooltip: 'My Profile & Settings',
    route: '/my-dashboard',
    matchPrefixes: ['/my-dashboard'],
    iconName: 'my_profile',
    roles: ['member'],
    keywords: ['আমার প্রোফাইল', 'পাবলিক লিংক', 'পাসওয়ার্ড বদল', 'থিম', 'লেখার আকার', 'profile'],
    pageActions: [
      { id: 'prof_privacy', label: 'গোপনীয়তা ও শেয়ারিং', route: '/my-settings', variant: 'accent' },
      { id: 'prof_tour', label: 'অ্যাপ ট্যুর দেখুন', actionEvent: 'start_tour' },
    ],
  },
  {
    id: 'islamic_qa',
    titleBn: 'মাসআলা ও প্রশ্নোত্তর',
    actionSubtitleBn: 'জ্ঞানভান্ডার · FAQ · দলিল',
    englishTooltip: 'Evidence-Grounded Islamic Q&A & Knowledge Base',
    route: '/islamic-qa',
    matchPrefixes: ['/islamic-qa'],
    iconName: 'islamic_qa',
    roles: ['member'],
    featureFlagKey: 'featureIslamicQa',
    keywords: ['মাসআলা', 'প্রশ্নোত্তর', 'দলিল', 'কুরআন', 'হাদিস', 'ফতোয়া', 'জ্ঞানভান্ডার', 'faq', 'islamic qa', 'masala'],
    pageActions: [
      { id: 'member_qa_voice', label: 'ভয়েসে প্রশ্ন', actionEvent: 'open_voice_center', variant: 'accent' },
      { id: 'member_qa_kb', label: 'জ্ঞানভান্ডার ও দলিল', route: '/islamic-qa?tab=kb' },
      { id: 'member_qa_faq', label: 'যাচাইকৃত FAQ', route: '/islamic-qa?tab=faq' },
      { id: 'member_qa_scholar', label: 'আলেমকে জিজ্ঞেস', route: '/islamic-qa?tab=scholar' },
      { id: 'member_qa_workspace', label: 'KB ও ডকুমেন্ট পরিচালনা', route: '/knowledge-base' },
    ],
  },
  {
    id: 'member_knowledge_base',
    titleBn: 'জ্ঞানভান্ডার ও FAQ',
    actionSubtitleBn: 'ডকুমেন্ট · সূত্র · ডোমেইন',
    englishTooltip: 'Islamic Knowledge Base & Documents',
    route: '/knowledge-base',
    matchPrefixes: ['/knowledge-base', '/admin/knowledge-base'],
    iconName: 'knowledge_base',
    roles: ['member'],
    featureFlagKey: 'featureIslamicQa',
    keywords: ['জ্ঞানভান্ডার', 'ফতোয়া', 'ডোমেইন', 'উৎস', 'পিডিএফ', 'ডকুমেন্ট আপলোড', 'knowledge base', 'kb', 'faq'],
  },
  {
    id: 'help',
    titleBn: 'সাহায্য ও ট্যুর',
    actionSubtitleBn: 'ট্যুর · ভয়েস কমান্ড তালিকা',
    englishTooltip: 'Help & Guided Tour',
    route: '/help',
    matchPrefixes: ['/help'],
    iconName: 'help',
    roles: ['member'],
    keywords: ['সাহায্য', 'ট্যুর', 'গাইড', 'ভয়েস কমান্ড', 'প্রশ্ন', 'help', 'tour'],
  },
];

export function getSidebarMenuItems(ctx: MenuAuthContext): { main: MenuItemDef[]; footer: MenuItemDef[] } {
  const source = ctx.role === 'member' ? MEMBER_MENU_ITEMS : COORDINATOR_MENU_ITEMS;
  const visible = source.filter((item) => isAllowedByAuth(item, ctx));
  const main = visible.filter((i) => i.adminSection !== 'footer');
  const footer = visible.filter((i) => i.adminSection === 'footer');
  return { main, footer };
}

// ==========================================
// 2. HOME "ঘর ঘর" LAUNCHER GROUPS (E4)
// ==========================================

export const COORDINATOR_LAUNCHER_GROUPS: LauncherGroupCard[] = [
  {
    id: 'group_today',
    titleBn: 'আজকের কাজ ও কেয়ার',
    subtitleBn: 'অগ্রাধিকার তালিকা, কেয়ার রাডার ও ফলোআপ',
    accentTone: 'emerald',
    roles: ['admin', 'responsible'],
    rooms: [
      {
        id: 'room_today',
        menuId: 'today',
        titleBn: 'আজকের কাজ',
        descriptionBn: 'প্রায়োরিটি তালিকা ও ১৬-ধাপের অবস্থা এক নজরে দেখুন',
        route: '/today',
        iconName: 'today',
        roles: ['admin', 'responsible'],
        chips: [
          { id: 'c_priority', label: 'প্রায়োরিটি ম্যাট্রিক্স', route: '/today', keywords: ['প্রায়োরিটি', 'আজকের কাজ'] },
          { id: 'c_reminders', label: 'ফলোআপ ও রিমাইন্ডার', route: '/today', keywords: ['রিমাইন্ডার'] },
          { id: 'c_stage', label: 'স্টেজ পর্যালোচনা', route: '/analytics', keywords: ['স্টেজ'] },
        ],
      },
      {
        id: 'room_care',
        menuId: 'today',
        titleBn: 'কেয়ার রাডার ও ফলোআপ',
        descriptionBn: 'কার খোঁজ নেওয়া জরুরি এবং বাকি ফলোআপ পরিচালনা করুন',
        route: '/today',
        iconName: 'care',
        badgeType: 'care',
        roles: ['admin', 'responsible'],
        featureFlagKey: 'featureCareRadar',
        quickAdd: {
          label: 'ফলোআপ যোগ',
          actionEvent: 'open_followup_modal',
          roles: ['admin', 'responsible'],
        },
        chips: [
          { id: 'c_care_open', label: 'কেয়ার রাডার খুলুন', actionEvent: 'open_care_drawer', keywords: ['কেয়ার রাডার'] },
          { id: 'c_add_follow', label: 'ফলোআপ যোগ', actionEvent: 'open_followup_modal', keywords: ['ফলোআপ যোগ'] },
          { id: 'c_urgent_list', label: 'জরুরি তালিকা', route: '/today', keywords: ['জরুরি'] },
        ],
      },
    ],
  },
  {
    id: 'group_people',
    titleBn: 'সদস্য ও পরিচিতজন',
    subtitleBn: 'নতুন ভাই যোগ, প্রোফাইল ও ক্যাটাগরি',
    accentTone: 'sky',
    roles: ['admin', 'responsible'],
    rooms: [
      {
        id: 'room_contacts',
        menuId: 'contacts',
        titleBn: 'সদস্য ও পরিচিতজন',
        descriptionBn: 'দাওয়াহ তালিকার সব ভাই, প্রোফাইল, সালাত ও স্টেজ দেখুন',
        route: '/contacts',
        iconName: 'contacts',
        roles: ['admin', 'responsible'],
        quickAdd: {
          label: 'নতুন সদস্য যোগ',
          route: '/contacts?action=new',
          roles: ['admin', 'responsible'],
        },
        chips: [
          { id: 'c_new_member', label: 'নতুন সদস্য যোগ', route: '/contacts?action=new', keywords: ['নতুন সদস্য যোগ'] },
          { id: 'c_all_members', label: 'সদস্য তালিকা', route: '/contacts', keywords: ['সদস্য তালিকা'] },
          { id: 'c_supervisors', label: 'তত্ত্বাবধায়ক ও নেটওয়ার্ক', route: '/contacts?tab=supervisors', keywords: ['তত্ত্বাবধায়ক', 'নেটওয়ার্ক', 'supervisors'] },
        ],
      },
      {
        id: 'room_categories',
        menuId: 'categories',
        titleBn: 'ক্যাটাগরি ও ক্যাম্পেইন',
        descriptionBn: 'ফজর ক্যাম্পেইন বা ট্যাগ তৈরি করে একসাথে সদস্য যুক্ত করুন',
        route: '/categories',
        iconName: 'categories',
        roles: ['admin', 'responsible'],
        quickAdd: {
          label: 'নতুন ক্যাটাগরি',
          route: '/categories?action=new',
          roles: ['admin'],
        },
        chips: [
          { id: 'c_new_cat', label: 'নতুন ক্যাটাগরি', route: '/categories?action=new', roles: ['admin'], keywords: ['নতুন ক্যাটাগরি'] },
          { id: 'c_assign_cat', label: 'সদস্য যুক্ত/বাদ', route: '/categories', keywords: ['সদস্য যুক্ত'] },
          { id: 'c_view_cat', label: 'ক্যাম্পেইন তালিকা', route: '/categories', keywords: ['ক্যাম্পেইন'] },
        ],
      },
    ],
  },
  {
    id: 'group_activities',
    titleBn: 'কার্যক্রম ও আমল',
    subtitleBn: 'নিয়মিত মজলিস, জামাত এবং ব্যক্তিগত ট্র্যাক',
    accentTone: 'amber',
    roles: ['admin', 'responsible'],
    rooms: [
      {
        id: 'room_activities',
        menuId: 'activities',
        titleBn: 'দাওয়াতি কার্যক্রম',
        descriptionBn: 'মজলিস, জামাত, তালীম বা ইলমি মুহাজারা লগ ও উপস্থিতি',
        route: '/activities',
        iconName: 'activities',
        roles: ['admin', 'responsible'],
        quickAdd: {
          label: 'কার্যক্রম লগ',
          route: '/activities?action=new',
          roles: ['admin', 'responsible'],
          permissionKey: 'logDawahForOthers',
        },
        chips: [
          { id: 'c_log_act', label: 'কার্যক্রম লগ', route: '/activities?action=new', permissionKey: 'logDawahForOthers', keywords: ['কার্যক্রম লগ'] },
          { id: 'c_act_list', label: 'উপস্থিতি ও তালিকা', route: '/activities', keywords: ['উপস্থিতি'] },
          { id: 'c_salah_rec', label: 'সালাত ও লক্ষ্য', route: '/contacts', keywords: ['সালাত'] },
        ],
      },
      {
        id: 'room_my_track_coord',
        menuId: 'my_track',
        titleBn: 'আমার আমল ও প্রোফাইল',
        descriptionBn: 'নিজের দৈনিক আমল চেকলিস্ট ও ব্যক্তিগত অ্যাকাউন্ট',
        route: '/my-track',
        iconName: 'my_track',
        roles: ['admin', 'responsible'],
        featureFlagKey: 'featureMyDawahTrack',
        chips: [
          { id: 'c_my_amal', label: 'আজকের আমল', route: '/my-track', featureFlagKey: 'featureMyDawahTrack', keywords: ['আমার আমল'] },
          { id: 'c_my_time', label: 'আমার সময়', route: '/my-time', keywords: ['আমার সময়'] },
          { id: 'c_my_prof', label: 'আমার প্রোফাইল', route: '/my-dashboard', keywords: ['প্রোফাইল'] },
        ],
      },
    ],
  },
  {
    id: 'group_voice_ai',
    titleBn: 'ভয়েস ও এআই',
    subtitleBn: 'ভয়েসে নোট বলা, পেন্ডিং রিভিউ ও প্রশ্নোত্তর',
    accentTone: 'violet',
    roles: ['admin', 'responsible'],
    rooms: [
      {
        id: 'room_ai_center',
        menuId: 'ai_dashboard',
        titleBn: 'ভয়েস আপডেট ও রিভিউ',
        descriptionBn: 'ভয়েস এন্ট্রি বিশ্লেষণ, অনুমোদন (Pending) ও এআই পরামর্শ',
        route: '/ai-dashboard',
        iconName: 'ai',
        badgeType: 'voice',
        roles: ['admin', 'responsible'],
        permissionKey: 'useVoiceUpdate',
        quickAdd: {
          label: 'ভয়েস বলুন',
          actionEvent: 'open_voice_center',
          roles: ['admin', 'responsible'],
          permissionKey: 'useVoiceUpdate',
        },
        chips: [
          { id: 'c_voice_cmd', label: 'ভয়েস কমান্ড বলুন', actionEvent: 'open_voice_center', keywords: ['ভয়েস'] },
          { id: 'c_ai_review', label: 'রিভিউ ও অনুমোদন', route: '/ai-dashboard', keywords: ['রিভিউ', 'পেন্ডিং'] },
          { id: 'c_ai_guidance', label: 'এআই বিশ্লেষণ', route: '/ai-dashboard', keywords: ['এআই'] },
        ],
      },
      {
        id: 'room_islamic_qa',
        menuId: 'islamic_qa',
        titleBn: 'মাসআলা ও প্রশ্নোত্তর',
        descriptionBn: 'কুরআন, সহিহ হাদিস ও প্রামাণ্য ফিকহ থেকে দলিলসহ উত্তর জানুন',
        route: '/islamic-qa',
        iconName: 'islamic_qa',
        roles: ['admin', 'responsible'],
        featureFlagKey: 'featureIslamicQa',
        quickAdd: {
          label: 'প্রশ্ন করুন',
          route: '/islamic-qa',
          roles: ['admin', 'responsible'],
        },
        chips: [
          { id: 'c_qa_chat', label: 'মাসআলা জিজ্ঞেস করুন', route: '/islamic-qa', keywords: ['মাসআলা', 'প্রশ্ন'] },
          { id: 'c_qa_faq', label: 'যাচাইকৃত FAQ', route: '/islamic-qa', keywords: ['ফতোয়া', 'দলিল'] },
        ],
      },
      {
        id: 'room_voice_help',
        menuId: 'help',
        titleBn: 'সহায়তা ও ভয়েস গাইড',
        descriptionBn: 'ভয়েস কমান্ড তালিকা, FAQ এবং অ্যাপ ব্যবহারের ট্যুর',
        route: '/help',
        iconName: 'help',
        roles: ['admin', 'responsible'],
        chips: [
          { id: 'c_start_tour', label: 'ট্যুর শুরু করুন', actionEvent: 'start_tour', keywords: ['ট্যুর'] },
          { id: 'c_voice_list', label: 'ভয়েস কমান্ড তালিকা', route: '/help', keywords: ['ভয়েস কমান্ড'] },
          { id: 'c_faq_open', label: 'সাধারণ প্রশ্ন (FAQ)', route: '/help', keywords: ['প্রশ্ন'] },
        ],
      },
    ],
  },
  {
    id: 'group_monitoring',
    titleBn: 'মনিটরিং ও রিপোর্ট',
    subtitleBn: 'সম্মতিক্রমে সদস্যদের রিপোর্ট, স্ক্রিন টাইম ও চার্ট',
    accentTone: 'sky',
    roles: ['admin', 'responsible'],
    rooms: [
      {
        id: 'room_monitoring',
        menuId: 'monitoring',
        titleBn: 'মনিটরিং ও সম্মতি রিপোর্ট',
        descriptionBn: 'শেয়ারকৃত দৈনিক আমল, স্ক্রিন টাইম ও সাপ্তাহিক সারাংশ',
        route: '/monitoring',
        iconName: 'monitoring',
        badgeType: 'reports',
        roles: ['admin', 'responsible'],
        chips: [
          { id: 'c_mon_today', label: 'আজকের জমা রিপোর্ট', route: '/monitoring', keywords: ['রিপোর্ট'] },
          { id: 'c_mon_screen', label: 'স্ক্রিন টাইম তুলনা', route: '/monitoring', keywords: ['স্ক্রিন টাইম'] },
          { id: 'c_mon_print', label: 'সাপ্তাহিক/মাসিক সারাংশ', route: '/monitoring', keywords: ['প্রিন্ট', 'সারাংশ'] },
        ],
      },
      {
        id: 'room_analytics',
        menuId: 'analytics',
        titleBn: 'অগ্রগতি বিশ্লেষণ',
        descriptionBn: '১৬-স্টেজ প্রোগ্রেশন চার্ট, প্রবণতা ও তুলনামূলক পরিসংখ্যান',
        route: '/analytics',
        iconName: 'analytics',
        roles: ['admin', 'responsible'],
        chips: [
          { id: 'c_ana_chart', label: 'গ্রোথ চার্ট', route: '/analytics', keywords: ['চার্ট'] },
          { id: 'c_ana_stage', label: 'স্টেজ বিতরণ', route: '/analytics', keywords: ['স্টেজ'] },
          { id: 'c_ana_members', label: 'সদস্য ফলাফল', route: '/contacts', keywords: ['সদস্য'] },
        ],
      },
    ],
  },
  {
    id: 'group_admin',
    titleBn: 'প্রশাসন ও সেটিংস',
    subtitleBn: 'লগইন অ্যাকাউন্ট, অনুমতি, ব্র্যান্ড ও ট্র্যাকার',
    accentTone: 'amber',
    roles: ['admin'],
    rooms: [
      {
        id: 'room_admin_accounts',
        menuId: 'admin_accounts',
        titleBn: 'প্রশাসন (লগইন অ্যাকাউন্ট)',
        descriptionBn: 'নতুন লগইন অ্যাকাউন্ট, পাসওয়ার্ড রিসেট, রোল ও দায়িত্ব বণ্টন',
        route: '/admin/accounts',
        iconName: 'admin',
        roles: ['admin'],
        quickAdd: {
          label: 'নতুন অ্যাকাউন্ট',
          route: '/admin/accounts?action=new',
          roles: ['admin'],
        },
        chips: [
          { id: 'c_acc_new', label: 'নতুন লগইন অ্যাকাউন্ট', route: '/admin/accounts?action=new', keywords: ['নতুন অ্যাকাউন্ট'] },
          { id: 'c_acc_reset', label: 'পাসওয়ার্ড রিসেট ও রোল', route: '/admin/accounts', keywords: ['পাসওয়ার্ড রিসেট'] },
          { id: 'c_acc_assign', label: 'দায়িত্ব অ্যাসাইন', route: '/admin/accounts', keywords: ['দায়িত্ব'] },
        ],
      },
      {
        id: 'room_settings',
        menuId: 'settings',
        titleBn: 'সেটিংস ও ট্র্যাকার',
        descriptionBn: 'লোগো, আমল ট্র্যাকার আইটেম, ফিচার সুইচ ও ট্যুর পরিসংখ্যান',
        route: '/settings',
        iconName: 'settings',
        roles: ['admin'],
        chips: [
          { id: 'c_set_tracker', label: 'ট্র্যাকার ও ফিচার', route: '/settings', keywords: ['ট্র্যাকার'] },
          { id: 'c_set_brand', label: 'লোগো ও ব্র্যান্ড', route: '/settings', keywords: ['ব্র্যান্ড'] },
          { id: 'c_set_tour', label: 'ট্যুর পরিসংখ্যান', route: '/settings', keywords: ['ট্যুর'] },
        ],
      },
      {
        id: 'room_knowledge_base',
        menuId: 'knowledge_base',
        titleBn: 'জ্ঞানভান্ডার ও FAQ',
        descriptionBn: 'কুরআন-হাদিস ও ফিকহ দলিল, বিশ্বস্ত ডোমেইন ও ফিডব্যাক কিউ পরিচালনা করুন',
        route: '/admin/knowledge-base',
        iconName: 'knowledge_base',
        roles: ['admin'],
        chips: [
          { id: 'c_kb_upload', label: 'দলিল আপলোড', route: '/admin/knowledge-base', keywords: ['আপলোড', 'দলিল'] },
          { id: 'c_kb_domains', label: 'বিশ্বস্ত ডোমেইন', route: '/admin/knowledge-base', keywords: ['ডোমেইন'] },
          { id: 'c_kb_feedback', label: 'ফিডব্যাক ও FAQ', route: '/admin/knowledge-base', keywords: ['ফিডব্যাক', 'faq'] },
        ],
      },
    ],
  },
];

export const MEMBER_LAUNCHER_ROOMS: LauncherRoom[] = [
  {
    id: 'm_room_track',
    menuId: 'my_track',
    titleBn: 'আমার আমল',
    descriptionBn: 'আজকের চেকলিস্টে টিক দিন, রিপোর্ট জমা দিন বা ভয়েসে বলুন',
    route: '/my-track',
    iconName: 'my_track',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    quickAdd: { label: 'ভয়েসে বলুন', actionEvent: 'open_voice_center', roles: ['member'] },
    chips: [
      { id: 'm_c_check', label: 'আজকের চেকলিস্ট', route: '/my-track', keywords: ['চেকলিস্ট'] },
      { id: 'm_c_voice', label: 'ভয়েস দিয়ে বলুন', actionEvent: 'open_voice_center', keywords: ['ভয়েস'] },
      { id: 'm_c_note', label: 'দিনের নোট', route: '/my-track?tab=notes', keywords: ['নোট'] },
    ],
  },
  {
    id: 'm_room_dawah',
    menuId: 'my_dawah',
    titleBn: 'আমার দাওয়াতি কাজ',
    descriptionBn: 'কাকে কী দাওয়াত দিলেন ও ফলাফল সংরক্ষণ করুন',
    route: '/my-track?tab=dawah',
    iconName: 'my_dawah',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    chips: [
      { id: 'm_d_log', label: 'দাওয়াত লগ করুন', route: '/my-track?tab=dawah', keywords: ['দাওয়াত লগ'] },
      { id: 'm_d_note', label: 'ব্যক্তিগত নোট', route: '/my-track?tab=notes', keywords: ['নোট'] },
    ],
  },
  {
    id: 'm_room_circle',
    menuId: 'my_circle',
    titleBn: 'আমার তত্ত্বাবধানে',
    descriptionBn: 'নতুন সদস্য যোগ করুন, আমল রেকর্ড ও ফলোআপ রাখুন',
    route: '/my-circle',
    iconName: 'my_circle',
    roles: ['member'],
    featureFlagKey: 'featureMemberAddPeople',
    quickAdd: { label: '+ নতুন সদস্য', route: '/my-circle?action=new', roles: ['member'] },
    chips: [
      { id: 'm_c_add', label: '+ নতুন সদস্য', route: '/my-circle?action=new', keywords: ['নতুন সদস্য যোগ'] },
      { id: 'm_c_amal', label: 'আজকের আমল রেকর্ড', route: '/my-circle', keywords: ['আমল রেকর্ড'] },
      { id: 'm_c_followup', label: 'ফলোআপ ও খোঁজ', route: '/my-circle?filter=followup', keywords: ['ফলোআপ'] },
    ],
  },
  {
    id: 'm_room_time',
    menuId: 'my_time',
    titleBn: 'আমার সময়',
    descriptionBn: 'মোবাইল স্ক্রিন টাইম ও প্রোডাক্টিভ সময়ের তুলনা দেখুন',
    route: '/my-time',
    iconName: 'my_time',
    roles: ['member'],
    quickAdd: { label: 'সময় লিখুন', route: '/my-time', roles: ['member'] },
    chips: [
      { id: 'm_t_add', label: 'স্ক্রিন টাইম লিখুন', route: '/my-time', keywords: ['স্ক্রিন টাইম'] },
      { id: 'm_t_shot', label: 'স্ক্রিনশট আপলোড', route: '/my-time', keywords: ['স্ক্রিনশট'] },
    ],
  },
  {
    id: 'm_room_reports',
    menuId: 'my_reports',
    titleBn: 'আমার রিপোর্ট',
    descriptionBn: 'সাপ্তাহিক ও মাসিক ধারাবাহিকতা এবং স্ট্রিক দেখুন',
    route: '/my-reports',
    iconName: 'my_reports',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    chips: [
      { id: 'm_r_week', label: 'সাপ্তাহিক সারাংশ', route: '/my-reports', keywords: ['সাপ্তাহিক'] },
      { id: 'm_r_month', label: 'মাসিক রিপোর্ট', route: '/my-reports', keywords: ['মাসিক'] },
    ],
  },
  {
    id: 'm_room_privacy',
    menuId: 'my_privacy',
    titleBn: 'গোপনীয়তা ও শেয়ারিং',
    descriptionBn: 'মনিটরিং চালু/বন্ধ ও কোন তথ্য কারা দেখতে পারবে নিয়ন্ত্রণ করুন',
    route: '/my-settings',
    iconName: 'my_privacy',
    roles: ['member'],
    chips: [
      { id: 'm_p_toggle', label: 'মনিটরিং ON/OFF', route: '/my-settings', keywords: ['মনিটরিং'] },
      { id: 'm_p_who', label: 'এখন কারা দেখছে', route: '/my-settings', keywords: ['শেয়ারিং'] },
      { id: 'm_p_hist', label: 'পরিবর্তন ইতিহাস', route: '/my-settings', keywords: ['ইতিহাস'] },
    ],
  },
  {
    id: 'm_room_islamic_qa',
    menuId: 'islamic_qa',
    titleBn: 'মাসআলা, জ্ঞানভান্ডার ও FAQ',
    descriptionBn: 'কুরআন, সহিহ হাদিস ও ফিকহ দলিল, যাচাইকৃত FAQ এবং আলেম পরামর্শ',
    route: '/islamic-qa',
    iconName: 'islamic_qa',
    roles: ['member'],
    featureFlagKey: 'featureIslamicQa',
    quickAdd: { label: 'প্রশ্ন করুন', route: '/islamic-qa', roles: ['member'] },
    chips: [
      { id: 'm_qa_ask', label: 'মাসআলা জিজ্ঞেস', route: '/islamic-qa', keywords: ['মাসআলা', 'প্রশ্ন'] },
      { id: 'm_qa_kb', label: 'জ্ঞানভান্ডার ও দলিল', route: '/islamic-qa?tab=kb', keywords: ['জ্ঞানভান্ডার', 'দলিল'] },
      { id: 'm_qa_faq', label: 'যাচাইকৃত FAQ', route: '/islamic-qa?tab=faq', keywords: ['ফতোয়া', 'faq'] },
      { id: 'm_qa_manage', label: 'ডকুমেন্ট ও সূত্র যোগ', route: '/knowledge-base', keywords: ['আপলোড', 'ডোমেইন'] },
    ],
  },
  {
    id: 'm_room_profile_help',
    menuId: 'my_dashboard',
    titleBn: 'আমার প্রোফাইল ও সাহায্য',
    descriptionBn: 'পাবলিক লিংক, পাসওয়ার্ড বদল, থিম ও অ্যাপ ব্যবহারের ট্যুর',
    route: '/my-dashboard',
    iconName: 'my_profile',
    roles: ['member'],
    chips: [
      { id: 'm_ph_prof', label: 'প্রোফাইল ও পাসওয়ার্ড', route: '/my-dashboard', keywords: ['পাসওয়ার্ড'] },
      { id: 'm_ph_tour', label: 'ট্যুর শুরু করুন', actionEvent: 'start_tour', keywords: ['ট্যুর'] },
      { id: 'm_ph_help', label: 'সাহায্য ও ভয়েস তালিকা', route: '/help', keywords: ['সাহায্য'] },
    ],
  },
];

// ==========================================
// 3. GLOBAL "+ নতুন যোগ করুন" QUICK ADD MENU
// ==========================================

export const GLOBAL_QUICK_ADD_ITEMS: QuickAddItem[] = [
  {
    id: 'qa_add_member',
    labelBn: 'নতুন সদস্য যোগ',
    subtitleBn: 'দাওয়াহ তালিকায় নতুন ভাই যুক্ত করুন',
    iconName: 'contacts',
    route: '/contacts?action=new',
    roles: ['admin', 'responsible'],
    keywords: ['নতুন সদস্য', 'মেম্বার অ্যাড', 'সদস্য যোগ', 'add member', 'brother'],
  },
  {
    id: 'qa_add_followup',
    labelBn: 'ফলোআপ যোগ',
    subtitleBn: 'কোনো সদস্যের পরবর্তী যোগাযোগ নির্ধারণ করুন',
    iconName: 'followup',
    actionEvent: 'open_followup_modal',
    roles: ['admin', 'responsible'],
    keywords: ['ফলোআপ', 'ফলো-আপ যোগ', 'follow up', 'যোগাযোগ'],
  },
  {
    id: 'qa_log_activity',
    labelBn: 'কার্যক্রম লগ',
    subtitleBn: 'মজলিস, জামাত বা তালীমের উপস্থিতি লিখুন',
    iconName: 'activities',
    route: '/activities?action=new',
    roles: ['admin', 'responsible'],
    permissionKey: 'logDawahForOthers',
    keywords: ['কার্যক্রম লগ', 'জামাত', 'মজলিস', 'activity log'],
  },
  {
    id: 'qa_voice_update',
    labelBn: 'ভয়েস আপডেট',
    subtitleBn: 'কথা বলে এআই দিয়ে তথ্য/নোট আপডেট করুন',
    iconName: 'voice',
    actionEvent: 'open_voice_center',
    roles: ['admin', 'responsible', 'member'],
    permissionKey: 'useVoiceUpdate',
    keywords: ['ভয়েস আপডেট', 'ভয়েস বলুন', 'voice'],
  },
  {
    id: 'qa_new_category',
    labelBn: 'নতুন ক্যাটাগরি',
    subtitleBn: 'নতুন ট্যাগ বা ক্যাম্পেইন তৈরি করুন',
    iconName: 'categories',
    route: '/categories?action=new',
    roles: ['admin'],
    keywords: ['নতুন ক্যাটাগরি', 'ক্যাম্পেইন', 'new category'],
  },
  {
    id: 'qa_new_account',
    labelBn: 'নতুন লগইন অ্যাকাউন্ট',
    subtitleBn: 'সদস্য বা দায়িত্বশীলের জন্য অ্যাপ লগইন তৈরি করুন',
    iconName: 'admin',
    route: '/admin/accounts?action=new',
    roles: ['admin'],
    keywords: ['নতুন লগইন অ্যাকাউন্ট', 'অ্যাকাউন্ট তৈরি', 'user account', 'পাসওয়ার্ড'],
  },
  // Member quick actions
  {
    id: 'qa_member_amal',
    labelBn: 'আজকের আমল আপডেট',
    subtitleBn: 'দৈনিক চেকলিস্টে টিক দিন ও জমা দিন',
    iconName: 'my_track',
    route: '/my-track',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['আজকের আমল', 'চেকলিস্ট', 'রিপোর্ট'],
  },
  {
    id: 'qa_member_screen_time',
    labelBn: 'স্ক্রিন টাইম লিখুন',
    subtitleBn: 'আজকের মোবাইল ব্যবহার ও প্রোডাক্টিভ সময়',
    iconName: 'my_time',
    route: '/my-time',
    roles: ['member'],
    keywords: ['স্ক্রিন টাইম', 'সময়', 'screen time'],
  },
  {
    id: 'qa_member_dawah',
    labelBn: 'দাওয়াতি কাজ লগ',
    subtitleBn: 'কাকে দাওয়াত দিলেন ও ফলাফল লিখুন',
    iconName: 'my_dawah',
    route: '/my-track?tab=dawah',
    roles: ['member'],
    featureFlagKey: 'featureMyDawahTrack',
    keywords: ['দাওয়াতি কাজ', 'দাওয়াত লগ'],
  },
  {
    id: 'qa_member_circle_add',
    labelBn: 'নতুন সদস্য যোগ',
    subtitleBn: 'আমার তত্ত্বাবধানে পরিচিতজন যোগ করুন',
    iconName: 'my_circle',
    route: '/my-circle?action=new',
    roles: ['member'],
    featureFlagKey: 'featureMemberAddPeople',
    keywords: ['নতুন সদস্য যোগ', 'আমার তত্ত্বাবধানে', 'সদস্য যোগ'],
  },
  {
    id: 'qa_ask_islamic_qa',
    labelBn: 'মাসআলা জিজ্ঞেস করুন',
    subtitleBn: 'দলিলভিত্তিক কুরআন-হাদিস ও ফিকহ উত্তর',
    iconName: 'islamic_qa',
    route: '/islamic-qa',
    roles: ['admin', 'responsible', 'member'],
    featureFlagKey: 'featureIslamicQa',
    keywords: ['মাসআলা', 'প্রশ্নোত্তর', 'ফতোয়া', 'দলিল', 'islamic qa'],
  },
];

// ==========================================
// 4. SEARCHABLE ACTIONS FOR ⌘K COMMAND BAR
// ==========================================

export function searchMenuActions(query: string, ctx: MenuAuthContext): SearchableMenuAction[] {
  const pool: SearchableMenuAction[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: SearchableMenuAction) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    pool.push(item);
  };

  for (const qa of GLOBAL_QUICK_ADD_ITEMS) {
    if (!isAllowedByAuth(qa, ctx)) continue;
    pushUnique({
      id: qa.id,
      titleBn: qa.labelBn,
      subtitleBn: qa.subtitleBn,
      groupLabel: 'দ্রুত কাজ',
      route: qa.route,
      actionEvent: qa.actionEvent,
      iconName: qa.iconName,
      keywords: qa.keywords,
    });
  }

  const menus = ctx.role === 'member' ? MEMBER_MENU_ITEMS : COORDINATOR_MENU_ITEMS;
  for (const m of menus) {
    if (!isAllowedByAuth(m, ctx)) continue;
    pushUnique({
      id: `menu_${m.id}`,
      titleBn: m.titleBn,
      subtitleBn: m.actionSubtitleBn,
      groupLabel: 'মেনু ও ঘর',
      route: m.route,
      iconName: m.iconName,
      keywords: m.keywords,
    });
  }

  if (ctx.role !== 'member') {
    for (const grp of COORDINATOR_LAUNCHER_GROUPS) {
      if (!isAllowedByAuth(grp, ctx)) continue;
      for (const room of grp.rooms) {
        if (!isAllowedByAuth(room, ctx)) continue;
        for (const chip of room.chips) {
          if (!isAllowedByAuth(chip, ctx)) continue;
          pushUnique({
            id: chip.id,
            titleBn: chip.label,
            subtitleBn: `${room.titleBn} — ${room.descriptionBn}`,
            groupLabel: grp.titleBn,
            route: chip.route,
            actionEvent: chip.actionEvent,
            iconName: room.iconName,
            keywords: chip.keywords,
          });
        }
      }
    }
  } else {
    for (const room of MEMBER_LAUNCHER_ROOMS) {
      if (!isAllowedByAuth(room, ctx)) continue;
      for (const chip of room.chips) {
        if (!isAllowedByAuth(chip, ctx)) continue;
        pushUnique({
          id: chip.id,
          titleBn: chip.label,
          subtitleBn: room.titleBn,
          groupLabel: 'সদস্য কাজ',
          route: chip.route,
          actionEvent: chip.actionEvent,
          iconName: room.iconName,
          keywords: chip.keywords,
        });
      }
    }
  }

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return pool.slice(0, 7);
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const scored = pool
    .map((item) => {
      const haystack = `${item.titleBn} ${item.subtitleBn} ${item.keywords.join(' ')}`.toLowerCase();
      let score = 0;
      if (item.titleBn.toLowerCase().includes(trimmed)) score += 10;
      if (item.keywords.some((k) => k.toLowerCase().includes(trimmed))) score += 8;
      if (tokens.every((t) => haystack.includes(t))) score += 5;
      else if (tokens.some((t) => haystack.includes(t))) score += 2;
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 8).map((x) => x.item);
}

// ==========================================
// 5. BREADCRUMBS & PAGE ACTION BAR LOOKUP
// ==========================================

export function getBreadcrumbs(
  pathname: string,
  search: string,
  extraLabel?: string | null
): Array<{ label: string; route?: string }> {
  const crumbs: Array<{ label: string; route?: string }> = [{ label: 'হোম', route: '/' }];
  if (pathname === '/' || pathname === '/home') return crumbs;

  const params = new URLSearchParams(search);
  const action = params.get('action');
  const tab = params.get('tab');

  if (pathname.startsWith('/today')) {
    crumbs.push({ label: 'আজকের কাজ', route: '/today' });
  } else if (pathname === '/contacts') {
    crumbs.push({ label: 'সদস্য ও পরিচিতজন', route: '/contacts' });
    if (tab === 'supervisors') crumbs.push({ label: 'তত্ত্বাবধায়ক ও নেটওয়ার্ক' });
    else if (action === 'new') crumbs.push({ label: 'নতুন সদস্য' });
  } else if (pathname.startsWith('/contacts/')) {
    crumbs.push({ label: 'সদস্য ও পরিচিতজন', route: '/contacts' });
    crumbs.push({ label: extraLabel || 'সদস্য প্রোফাইল' });
  } else if (pathname === '/my-circle') {
    crumbs.push({ label: 'আমার তত্ত্বাবধানে', route: '/my-circle' });
    if (action === 'new') crumbs.push({ label: 'নতুন সদস্য যোগ' });
  } else if (pathname.startsWith('/my-circle/')) {
    crumbs.push({ label: 'আমার তত্ত্বাবধানে', route: '/my-circle' });
    crumbs.push({ label: extraLabel || 'সদস্য বিবরণ' });
  } else if (pathname.startsWith('/categories')) {
    crumbs.push({ label: 'ক্যাটাগরি ও ক্যাম্পেইন', route: '/categories' });
    if (action === 'new') crumbs.push({ label: 'নতুন ক্যাটাগরি' });
  } else if (pathname.startsWith('/activities')) {
    crumbs.push({ label: 'কার্যক্রম', route: '/activities' });
    if (action === 'new') crumbs.push({ label: 'কার্যক্রম লগ' });
  } else if (pathname.startsWith('/ai-dashboard')) {
    crumbs.push({ label: 'ভয়েস ও এআই' });
  } else if (pathname.startsWith('/monitoring')) {
    crumbs.push({ label: 'মনিটরিং ও রিপোর্ট' });
  } else if (pathname.startsWith('/analytics')) {
    crumbs.push({ label: 'অগ্রগতি বিশ্লেষণ' });
  } else if (pathname.startsWith('/admin/accounts')) {
    crumbs.push({ label: 'প্রশাসন (লগইন অ্যাকাউন্ট)', route: '/admin/accounts' });
    if (action === 'new') crumbs.push({ label: 'নতুন অ্যাকাউন্ট' });
  } else if (pathname.startsWith('/settings')) {
    crumbs.push({ label: 'সেটিংস' });
  } else if (pathname.startsWith('/help')) {
    crumbs.push({ label: 'সাহায্য ও ট্যুর' });
  } else if (pathname.startsWith('/my-track')) {
    if (tab === 'dawah') {
      crumbs.push({ label: 'আমার দাওয়াতি কাজ' });
    } else if (tab === 'privacy') {
      crumbs.push({ label: 'গোপনীয়তা ও শেয়ারিং' });
    } else {
      crumbs.push({ label: 'আমার আমল' });
    }
  } else if (pathname.startsWith('/my-time')) {
    crumbs.push({ label: 'আমার সময়' });
  } else if (pathname.startsWith('/my-reports')) {
    crumbs.push({ label: 'আমার রিপোর্ট' });
  } else if (pathname.startsWith('/my-settings')) {
    crumbs.push({ label: 'গোপনীয়তা ও শেয়ারিং' });
  } else if (pathname.startsWith('/my-dashboard')) {
    crumbs.push({ label: 'আমার প্রোফাইল' });
  } else if (pathname.startsWith('/islamic-qa')) {
    crumbs.push({ label: 'মাসআলা ও প্রশ্নোত্তর' });
  } else if (pathname.startsWith('/admin/knowledge-base')) {
    crumbs.push({ label: 'জ্ঞানভান্ডার ও FAQ' });
  }

  return crumbs;
}

export function getPageActionBar(
  pathname: string,
  ctx: MenuAuthContext
): { menuTitle: string; actions: PageActionChip[] } | null {
  const pool = ctx.role === 'member' ? MEMBER_MENU_ITEMS : COORDINATOR_MENU_ITEMS;
  const matched = pool.find((item) => {
    if (item.route === '/') return false;
    if (item.matchPrefixes) {
      return item.matchPrefixes.some((p) => pathname.startsWith(p));
    }
    return pathname === item.route;
  });
  if (!matched || !matched.pageActions || matched.pageActions.length === 0) return null;
  const actions = matched.pageActions.filter((a) => isAllowedByAuth(a, ctx));
  if (actions.length === 0) return null;
  return { menuTitle: matched.titleBn, actions };
}
