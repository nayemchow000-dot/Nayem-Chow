import { TourStep } from '../tour/types';
import {
  COORDINATOR_MENU_ITEMS,
  MEMBER_MENU_ITEMS,
  isAllowedByAuth,
  type MenuAuthContext,
} from './menuConfig';

export const TOUR_VERSION = 4;

export const MEMBER_TOUR_STEPS: TourStep[] = [
  {
    id: 'member-welcome',
    title: 'স্বাগতম! পোর্টাল পরিচিতি',
    description:
      'আসসালামু আলাইকুম! এই সংক্ষিপ্ত গাইডে আপনি হোম লঞ্চার, দৈনিক আমল ও দাওয়াহ ট্র্যাক, স্ক্রিন টাইম বনাম প্রোডাক্টিভ সময় এবং নিজের প্রাইভেসি নিয়ন্ত্রণ করা শিখবেন।',
    actionHint: 'ট্যুর চলাকালীন নিরাপদ ডেমো মোড থাকবে — আপনার আসল কোনো তথ্য বদলাবে না।',
    route: '/',
    isIntro: true,
    versionAdded: 1,
  },
  {
    id: 'member-home-launcher',
    menuConfigId: 'home',
    title: 'হোম লঞ্চার ও দৈনিক অগ্রগতির রিং',
    description:
      'এখানে আজকের তারিখ, আপনার ধারাবাহিক স্ট্রিক, অগ্রগতির গোল রিং এবং ৬টি কাজের ঘর দেখা যায় — এক ট্যাপেই পছন্দের কাজে ঢুকতে পারবেন।',
    actionHint: 'উপরের অগ্রগতি রিং ও আজকের সারসংক্ষেপ দেখে পরের ধাপে যান।',
    route: '/',
    targetSelector: '[data-tour="member-home-overview"]',
    versionAdded: 2,
  },
  {
    id: 'member-home-quick-track',
    menuConfigId: 'my_track',
    title: 'দ্রুত আমল ও সময় যোগ (Home থেকেই)',
    description:
      'হোম থেকেই প্রতিদিনের আমলে টিক দিন এবং পাশের “+ সময়” ঘড়ি বাটনে ট্যাপ করে কত মিনিট সময় দিয়েছেন তা লিখে রাখুন।',
    actionHint: 'যেকোনো একটি আমলে টিক দিন বা “+ সময়” বাটনে সময় বেছে দেখুন।',
    route: '/',
    targetSelector: '[data-tour="member-quick-track"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'my-track-item',
      waitingLabel: 'যেকোনো একটি আমলে টিক দিন বা সময় যোগ করুন',
    },
    versionAdded: 1,
  },
  {
    id: 'member-screen-comparison',
    menuConfigId: 'my_time',
    title: 'স্ক্রিন টাইম বনাম প্রোডাক্টিভ সময়',
    description:
      'মোবাইলে কাটানো মোট সময় এবং আমল-দাওয়াহর প্রোডাক্টিভ সময় এখানে পাশাপাশি দেখা যায়। এক ক্লিকেই আজকের স্ক্রিন টাইম আপডেট করতে পারবেন।',
    actionHint: '“আজকের স্ক্রিন টাইম আপডেট” বাটনে ক্লিক করে ঘণ্টা-মিনিট লিখে সেভ করে দেখুন।',
    route: '/',
    targetSelector: '[data-tour="screen-time-comparison"]',
    practicalAction: {
      actionKey: 'screen-time-save',
      waitingLabel: 'স্ক্রিন টাইম আপডেট করে সেভ করুন',
    },
    versionAdded: 1,
  },
  {
    id: 'member-track-full',
    menuConfigId: 'my_track',
    title: 'আমার আমল ও AI ভয়েস আপডেট',
    description:
      'পূর্ণ চেকলিস্ট পেজে “AI ভয়েস আপডেট” বাটনে ট্যাপ করে কথা বললেই আমল, দাওয়াহ লগ এবং নোট স্বয়ংক্রিয়ভাবে পূরণ হয়ে যায়।',
    actionHint: 'উপরে থাকা “AI ভয়েস আপডেট” বাটন এবং নিচের চেকলিস্ট দেখে নিন।',
    route: '/my-track',
    targetSelector: '[data-tour="my-track-voice-btn"]',
    requiresFeature: 'featureMyDawahTrack',
    versionAdded: 1,
  },
  {
    id: 'member-track-submit',
    menuConfigId: 'my_track',
    title: 'আজকের রিপোর্ট জমা দিন বা বাদ দিন',
    description:
      'আমলগুলো টিক দেওয়ার পর “আজকের রিপোর্ট জমা দিন” চাপলে আপনার স্ট্রিক হিসাব হয়। কোনো কারণে না পারলে “আজ বাদ দিন” চাপতে পারেন।',
    actionHint: 'প্র্যাকটিস মোডে “আজকের রিপোর্ট জমা দিন” বাটনে চাপ দিয়ে ডেমো জমা দেখুন।',
    route: '/my-track',
    targetSelector: '[data-tour="member-submit-btn"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'my-track-submit',
      waitingLabel: '“আজকের রিপোর্ট জমা দিন” বাটনে ট্যাপ করুন',
    },
    versionAdded: 1,
  },
  {
    id: 'member-my-time',
    menuConfigId: 'my_time',
    title: 'আমার সময়: লক্ষ্য ও স্ক্রিনশট হিসাব',
    description:
      'এখানে ৭ দিন ও ৩০ দিনের স্ক্রিন টাইম গ্রাফ, দৈনিক লক্ষ্য নির্ধারণ এবং স্ক্রিনশট আপলোড করে স্বয়ংক্রিয়ভাবে সময় হিসাব করার সুবিধা আছে।',
    actionHint: 'সতর্কতা: “আমার ডেটা মুছুন” একটি স্থায়ী ডিলিট বাটন — ট্যুরে এটি ক্লিক করা হবে না।',
    route: '/my-time',
    targetSelector: '[data-tour="my-time-header"]',
    dangerousExplainOnly: true,
    versionAdded: 1,
  },
  {
    id: 'member-my-reports',
    menuConfigId: 'my_reports',
    title: 'আমার রিপোর্ট: সাপ্তাহিক ও মাসিক সারাংশ',
    description:
      'গত ৭ ও ৩০ দিনের গড় সম্পূর্ণতা, স্ট্রিক, দৈনিক অগ্রগতি চার্ট এবং “প্রিন্ট / PDF রিপোর্ট” সুবিধা এখান থেকে পাবেন।',
    actionHint: 'রিপোর্ট চার্ট ও প্রিন্ট অপশন দেখে পরের ধাপে এগোন।',
    route: '/my-reports',
    targetSelector: '[data-tour="track-reports-view"]',
    requiresFeature: 'featureMyDawahTrack',
    versionAdded: 1,
  },
  {
    id: 'member-privacy',
    menuConfigId: 'my_privacy',
    title: 'গোপনীয়তা ও মনিটরিং নিয়ন্ত্রণ',
    description:
      'আপনার রিপোর্ট ডিফল্টভাবে সম্পূর্ণ ব্যক্তিগত। এই পেজ থেকে আপনি মনিটরিং চালু বা বন্ধ করতে এবং কোন কোন তথ্য শেয়ার হবে তা আলাদাভাবে নিয়ন্ত্রণ করতে পারেন।',
    actionHint: '“মনিটরিং শেয়ারিং চালু করুন” সুইচে একবার ট্যাপ করে পরিবর্তন দেখুন।',
    route: '/my-settings',
    targetSelector: '[data-tour="privacy-consent-card"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'sharing-toggle',
      waitingLabel: 'মনিটরিং শেয়ারিং সুইচে ট্যাপ করুন',
    },
    versionAdded: 1,
  },
  {
    id: 'member-my-salah',
    menuConfigId: 'my_dashboard',
    title: 'আমার প্রোফাইল ও ৫ ওয়াক্ত সালাহ',
    description:
      'প্রোফাইল পেজে আপনার গ্রোথ স্টেজ, নির্ধারিত দায়িত্বশীল, পাবলিক লিংক এবং “আজকের ৫ ওয়াক্ত সালাহ ট্র্যাকিং” (ফজর থেকে এশা) রয়েছে।',
    actionHint: 'যেকোনো এক ওয়াক্ত সালাতের পাশে ট্যাপ করে ডেমো মার্ক করে দেখুন।',
    route: '/my-dashboard',
    targetSelector: '[data-tour="member-salah-card"]',
    practicalAction: {
      actionKey: 'salah-toggle',
      waitingLabel: 'যেকোনো এক ওয়াক্ত সালাহতে ট্যাপ করুন',
    },
    versionAdded: 1,
  },
  {
    id: 'member-my-circle',
    menuConfigId: 'my_circle',
    title: 'আমার তত্ত্বাবধানে: নতুন সদস্য ও আমল রেকর্ড',
    description:
      'এখানে আপনি নিজের দাওয়াতি সাথী ও পরিচিতদের যোগ করে প্রতিদিন তাঁদের আমল ও ফলোআপের হিসাব রাখতে পারেন। সম্মতি নিশ্চিত করে অ্যাডমিন নেটওয়ার্কে যুক্ত থাকবেন।',
    actionHint: 'উপরের “+ নতুন সদস্য” বাটন অথবা কার্ডের “আজকের আমল” বাটন চিনে রাখুন।',
    route: '/my-circle',
    targetSelector: '[data-tour="my-circle-add-btn"]',
    versionAdded: 3,
  },
  {
    id: 'member-islamic-qa',
    menuConfigId: 'islamic_qa',
    title: 'নতুন: মাসআলা ও প্রশ্নোত্তর (দলিলসহ)',
    description:
      'কুরআন, সহিহ হাদিস ও প্রামাণ্য ফিকহ থেকে সরাসরি আরবি, বাংলা অনুবাদ ও পূর্ণ রেফারেন্সসহ উত্তর জানুন। প্রয়োজন হলে আলেমকেও প্রশ্ন পাঠাতে পারবেন।',
    actionHint: 'ডান পাশের প্রশ্নোত্তর ঘর ও মাযহাব নির্বাচন দেখে পরের ধাপে যান।',
    route: '/islamic-qa',
    targetSelector: '[data-tour="islamic-qa-hero"]',
    requiresFeature: 'featureIslamicQa',
    versionAdded: 4,
  },
  {
    id: 'member-help-voice',
    menuConfigId: 'help',
    title: 'সাহায্য, ভয়েস কমান্ড ও গাইড',
    description:
      'যেকোনো সময় সাহায্য ও ট্যুর পেজে এসে বাংলা ভয়েস কমান্ডের তালিকা দেখতে, প্রশ্নোত্তর পড়তে এবং পুনরায় এই ট্যুর চালাতে পারবেন।',
    actionHint: 'এখানে থাকা ভয়েস কমান্ডের উদাহরণগুলো দেখে শেষ ধাপে যান।',
    route: '/help',
    targetSelector: '[data-tour="help-voice-commands"]',
    versionAdded: 2,
  },
  {
    id: 'member-finish',
    title: 'অভিনন্দন! আপনি সম্পূর্ণ প্রস্তুত',
    description:
      'মাশাআল্লাহ! আপনি কোটবাড়ি দাওয়াহ পোর্টালের সব মূল ফিচার সফলভাবে দেখে নিয়েছেন। প্রয়োজন হলে যেকোনো সময় উপরের “ট্যুর” বাটনে ক্লিক করে গাইডটি আবার চালু করতে পারবেন।',
    actionHint: 'এখন “অ্যাপে যান” বাটনে ক্লিক করে আপনার নিয়মিত কাজ শুরু করুন।',
    route: '/',
    isOutro: true,
    versionAdded: 1,
  },
];

export const COORDINATOR_TOUR_STEPS: TourStep[] = [
  {
    id: 'coord-welcome',
    title: 'স্বাগতম! দায়িত্বশীল ও অ্যাডমিন গাইড',
    description:
      'আসসালামু আলাইকুম! এই গাইডে আপনি নতুন হোম লঞ্চার, দ্রুত যোগ মেনু, স্মার্ট সার্চ, কেয়ার রাডার, সম্মতিপ্রাপ্ত মনিটরিং এবং অ্যাডমিন নিয়ন্ত্রণ সহজভাবে ব্যবহার করা শিখবেন।',
    actionHint: 'ট্যুর চলাকালীন ডেমো মোড চালু থাকবে — কোনো আসল সদস্যের তথ্য পরিবর্তিত হবে না।',
    route: '/',
    isIntro: true,
    versionAdded: 1,
  },
  {
    id: 'coord-home-launcher',
    menuConfigId: 'home',
    title: 'নতুন হোম লঞ্চার — সব ঘর এক জায়গায়',
    description:
      'আপনার প্রতিদিনের কাজগুলো ৬টি পরিষ্কার গ্রুপে সাজানো আছে: আজকের কাজ ও কেয়ার, সদস্য ও পরিচিতজন, কার্যক্রম, ভয়েস ও এআই, মনিটরিং এবং প্রশাসন।',
    actionHint: 'প্রতিটি কার্ডে থাকা দ্রুত কাজের বোতামগুলো (চিপস) একনজরে দেখে নিন।',
    route: '/',
    targetSelector: '[data-tour="home-launcher-groups"]',
    versionAdded: 2,
  },
  {
    id: 'coord-quick-add',
    title: 'স্থায়ী “+ নতুন যোগ করুন” বাটন',
    description:
      'যেকোনো পেজে থাকুন না কেন, উপরের ডানের এই সবুজ বাটন থেকে এক ক্লিকে নতুন সদস্য যোগ, ফলোআপ, কার্যক্রম লগ বা ভয়েস আপডেট শুরু করা যায়।',
    actionHint: 'ডেস্কটপে উপরের ডানে ও মোবাইলে নিচের “+ যোগ” বাটন চিনে রাখুন।',
    route: '/',
    targetSelector: '[data-tour="global-quick-add"]',
    mobileTargetSelector: '[data-tour="mobile-bottom-nav"]',
    versionAdded: 2,
  },
  {
    id: 'coord-search-bar',
    title: 'স্মার্ট সার্চ (⌘K) ও দ্রুত ভয়েস',
    description:
      'এখানে নাম, ফোন, এলাকা কিংবা সরাসরি কাজের নাম (যেমন “নতুন সদস্য” বা “পাসওয়ার্ড রিসেট”) লিখলেই সাথে সাথে ফলাফল পাবেন। পাশের মাইকে ক্লিক করে ভয়েস কমান্ডও চালু করা যায়।',
    actionHint: 'সার্চ বক্সে ক্লিক করে বা Ctrl/⌘+K চেপে যেকোনো কাজ খুঁজতে পারবেন।',
    route: '/',
    targetSelector: '[data-tour="global-search-bar"]',
    versionAdded: 2,
  },
  {
    id: 'coord-today-work',
    menuConfigId: 'today',
    title: 'আজকের কাজ, প্রায়োরিটি ও ১৬টি ধাপ',
    description:
      'এই পেজে মোট সদস্য সংখ্যা, ১৬টি দাওয়াহ ধাপের কার্ড এবং Priority Matrix টেবিল থাকে। যেকোনো ধাপের কার্ডে ক্লিক করলে সেই ধাপের সদস্যদের তালিকা খোলে।',
    actionHint: 'উপরের কেয়ার সারসংক্ষেপ ও ১৬-ধাপের গ্রিড দেখে পরের ধাপে যান।',
    route: '/today',
    targetSelector: '[data-tour="coord-dashboard-hero"]',
    versionAdded: 1,
  },
  {
    id: 'coord-care-radar',
    menuConfigId: 'today',
    title: 'কেয়ার রাডার বেল ও কেয়ার প্ল্যান',
    description:
      'উপরের বারে থাকা কেয়ার রাডার বেল আইকনে ক্লিক করলে “জরুরি” ও “শীঘ্রই” ফলোআপ বাকি থাকা সদস্যদের তালিকা খোলে এবং সেখান থেকে সরাসরি আপডেট করা যায়।',
    actionHint: 'উপরের কেয়ার রাডার বেল আইকনের অবস্থান চিনে রাখুন।',
    targetSelector: '[data-tour="care-radar-bell"]',
    requiresFeature: 'featureCareRadar',
    versionAdded: 1,
  },
  {
    id: 'coord-contacts',
    menuConfigId: 'contacts',
    title: 'সদস্য ও পরিচিতজন তালিকা',
    description:
      'এখান থেকে নতুন ভাই যোগ করা, নাম/এলাকা অনুযায়ী খোঁজা, কেয়ার ফিল্টার দেখা এবং প্রতিটি সদস্যের প্রোফাইল ও ভয়েস নোট খোলা যায়।',
    actionHint: 'ডান পাশের “নতুন সদস্য যোগ” বাটন ও নিচের সার্চ বার দেখে নিন।',
    route: '/contacts',
    targetSelector: '[data-tour="contacts-add-btn"]',
    versionAdded: 1,
  },
  {
    id: 'coord-supervisors-network',
    menuConfigId: 'contacts',
    title: 'তত্ত্বাবধায়ক ও নেটওয়ার্ক (নতুন)',
    description:
      'এখানে সকল তত্ত্বাবধায়কের অধীনে থাকা সদস্য সংখ্যা, অপেক্ষমাণ অনুমোদন, ডুপ্লিকেট সমাধান এবং সম্মতি-ভিত্তিক প্রোফাইল ড্রয়ার দেখা যায়।',
    actionHint: '“তত্ত্বাবধায়ক ও নেটওয়ার্ক” ট্যাব ও নিচের টেবিল দেখে নিন।',
    route: '/contacts?tab=supervisors',
    targetSelector: '[data-tour="admin-circles-table"]',
    versionAdded: 3,
  },
  {
    id: 'coord-contact-profile',
    menuConfigId: 'contacts',
    title: 'সদস্য প্রোফাইল: ভয়েস নোট, সালাত ও গ্রোথ',
    description:
      'সদস্যের প্রোফাইলে Overview, Self Report, Observation, AI Analysis, Growth Journey এবং Salah Tracking ট্যাব থাকে।',
    actionHint: 'সতর্কতা: লাল “Delete” বাটন সদস্যকে স্থায়ীভাবে মুছে ফেলে — ট্যুরে এটি ক্লিক করা হবে না।',
    route: '__FIRST_CONTACT__',
    targetSelector: '[data-tour="contact-profile-tabs"]',
    dangerousExplainOnly: true,
    versionAdded: 1,
  },
  {
    id: 'coord-categories',
    menuConfigId: 'categories',
    title: 'ক্যাটাগরি ও ক্যাম্পেইন ব্যবস্থাপনা',
    description:
      'বাম পাশে ক্যাম্পেইন বা ক্যাটাগরি তালিকা এবং ডান পাশে “Manage Members” বাটন দিয়ে একসাথে একাধিক সদস্য যুক্ত বা বাদ দেওয়া যায়।',
    actionHint: 'বাম ও ডান প্যানেলের বিন্যাস দেখে পরের ধাপে এগোন।',
    route: '/categories',
    targetSelector: '[data-tour="categories-workspace"]',
    versionAdded: 1,
  },
  {
    id: 'coord-activities',
    menuConfigId: 'activities',
    title: 'দাওয়াতি কার্যক্রম ও ফিল্ড লগ',
    description:
      '“My Dawah Priority” ট্যাবে ১৬টি ধাপে থাকা সদস্যদের তালিকা এবং “Activity Logs” ট্যাবে মসজিদ ভিজিট, হালাকা বা দাওয়াতি কাজের লগ সংরক্ষণ করা হয়।',
    actionHint: 'উপরের ট্যাব দুটি দেখে পরের ধাপে যান।',
    route: '/activities',
    targetSelector: '[data-tour="activities-tabs"]',
    versionAdded: 1,
  },
  {
    id: 'coord-ai-center',
    menuConfigId: 'ai_dashboard',
    title: 'ভয়েস ও এআই কমান্ড সেন্টার',
    description:
      'পেন্ডিং ভয়েস অনুমোদন, মেয়াদোত্তীর্ণ ফলোআপ, আসন্ন রিমাইন্ডার এবং অসম্পূর্ণ তথ্য থাকা সদস্যদের তালিকা এখানে একসাথে পাওয়া যায়।',
    actionHint: 'রিভিউ ও অনুমোদন অংশটি দেখে পরের ধাপে এগোন।',
    route: '/ai-dashboard',
    targetSelector: '[data-tour="ai-center-header"]',
    requiresAiCenter: true,
    versionAdded: 1,
  },
  {
    id: 'coord-islamic-qa',
    menuConfigId: 'islamic_qa',
    title: 'নতুন: মাসআলা ও প্রশ্নোত্তর (দলিলসহ)',
    description:
      'দাওয়াতি কাজে আসা ফিকহ ও আমল সংক্রান্ত প্রশ্নের দলিলভিত্তিক উত্তর কুরআন, সহিহ হাদিস ও বিশ্বস্ত উৎস থেকে দেখুন এবং আলেম-উত্তর যাচাই করুন।',
    actionHint: 'উপরের শিরোনাম ও মাযহাব নির্বাচন অংশ দেখে পরের ধাপে যান।',
    route: '/islamic-qa',
    targetSelector: '[data-tour="islamic-qa-hero"]',
    requiresFeature: 'featureIslamicQa',
    versionAdded: 4,
  },
  {
    id: 'coord-monitoring',
    menuConfigId: 'monitoring',
    title: 'মনিটরিং ও সম্মতিপ্রাপ্ত রিপোর্ট',
    description:
      'যেসব সদস্য নিজ ইচ্ছায় মনিটরিং চালু করেছেন শুধু তাদের দৈনিক আমল, প্রোডাক্টিভ সময় ও স্ক্রিন টাইম এখানে দেখা যায়। ৭/৩০ দিনের প্রিন্টযোগ্য সারাংশও এখানেই পাবেন।',
    actionHint: 'রিপোর্ট ফিড এবং “সারাংশ প্রিন্ট / PDF” বাটন দেখে নিন।',
    route: '/monitoring',
    targetSelector: '[data-tour="monitoring-overview"]',
    versionAdded: 1,
  },
  {
    id: 'coord-analytics',
    menuConfigId: 'analytics',
    title: 'অগ্রগতি বিশ্লেষণ ও চার্ট',
    description:
      'এখানে সাপ্তাহিক গ্রোথ ট্রেন্ড, ধাপ অনুযায়ী সদস্য বণ্টন এবং সম্পৃক্ততার তুলনামূলক চার্ট দেখা যায়।',
    actionHint: 'চার্টগুলোতে মাউস নিলে বা ট্যাপ করলে বিস্তারিত পরিসংখ্যান দেখাবে।',
    route: '/analytics',
    targetSelector: '[data-tour="analytics-charts"]',
    versionAdded: 1,
  },
  {
    id: 'admin-accounts',
    menuConfigId: 'admin_accounts',
    title: 'প্রশাসন: লগইন অ্যাকাউন্ট ও অনুমতি (Admin)',
    description:
      'অ্যাডমিন এখান থেকে নতুন লগইন অ্যাকাউন্ট তৈরি, কাউকে “দায়িত্বশীল” রোল দেওয়া, নির্দিষ্ট সদস্য বরাদ্দ করা এবং পাসওয়ার্ড রিসেট করতে পারেন।',
    actionHint: 'সতর্কতা: সারির ডিলিট আইকন অ্যাকাউন্ট মুছে ফেলে — ট্যুরে শুধু রোল ও পারমিশন অংশটি দেখুন।',
    route: '/admin/accounts',
    targetSelector: '[data-tour="admin-accounts-header"]',
    requiresAdmin: true,
    dangerousExplainOnly: true,
    versionAdded: 1,
  },
  {
    id: 'admin-settings',
    menuConfigId: 'settings',
    title: 'সেটিংস, ট্র্যাকার, AI চেক ও ট্যুর পরিসংখ্যান',
    description:
      'এখান থেকে ফিচার ফ্ল্যাগ, আমল ট্র্যাকার আইটেম, লোগো-ব্র্যান্ডিং, AI ভয়েস সিস্টেম চেক এবং সদস্যদের ট্যুর পরিসংখ্যান দেখা যায়।',
    actionHint: 'ফিচার সুইচ ও নিচের ট্যুর পরিসংখ্যান কার্ড দেখে পরের ধাপে যান।',
    route: '/settings',
    targetSelector: '[data-tour="admin-settings-flags"]',
    requiresAdmin: true,
    versionAdded: 1,
  },
  {
    id: 'coord-help',
    menuConfigId: 'help',
    title: 'সাহায্য ও গাইডেড ট্যুর কেন্দ্র',
    description:
      'এই পেজ থেকে যেকোনো সময় ট্যুর শুরু, প্র্যাকটিস মোডের ইন্টারসেপ্ট লগ যাচাই, হেলথ চেক এবং ভয়েস কমান্ড তালিকা দেখা যায়।',
    actionHint: 'ট্যুর কার্ডের বাটনগুলো দেখে শেষ ধাপে এগোন।',
    route: '/help',
    targetSelector: '[data-tour="help-tour-card"]',
    versionAdded: 2,
  },
  {
    id: 'coord-finish',
    title: 'অভিনন্দন! দায়িত্বশীল ও অ্যাডমিন গাইড সম্পন্ন',
    description:
      'মাশাআল্লাহ! আপনি পোর্টালের সব নতুন মেনু, হোম লঞ্চার ও টুলস সফলভাবে দেখে নিয়েছেন। প্রয়োজন হলে যেকোনো সময় উপরের “ট্যুর” বাটনে ক্লিক করে গাইডটি আবার চালু করতে পারবেন।',
    actionHint: 'এখন “অ্যাপে যান” বাটনে ক্লিক করে কাজ শুরু করুন।',
    route: '/',
    isOutro: true,
    versionAdded: 1,
  },
];

export const WHATS_NEW_STEPS: TourStep[] = [
  {
    id: 'wn-home-launcher',
    menuConfigId: 'home',
    title: 'নতুন কী এলো: সহজ হোম লঞ্চার',
    description:
      'অ্যাপের হোম স্ক্রিন এখন আরও গুছানো! আপনার ভূমিকার সব কাজ পরিষ্কার ঘরে ভাগ করা হয়েছে, যাতে এক ট্যাপেই দরকারি কাজে ঢোকা যায়।',
    actionHint: 'নতুন হোম ঘরগুলোর বিন্যাস দেখে পরের ধাপে যান।',
    route: '/',
    targetSelector: '[data-tour="home-launcher-header"]',
    versionAdded: 2,
  },
  {
    id: 'wn-quick-add',
    title: 'সব জায়গায় “+ নতুন যোগ করুন”',
    description:
      'হেডারের ডান পাশে (ও মোবাইলের নিচে) সবুজ “+” বোতাম যুক্ত হয়েছে — যেকোনো পেজ থেকেই নতুন কাজ শুরু করতে পারবেন।',
    actionHint: 'উপরের “+ নতুন যোগ করুন” বাটনটি চিনে রাখুন।',
    route: '/',
    targetSelector: '[data-tour="global-quick-add"]',
    mobileTargetSelector: '[data-tour="mobile-bottom-nav"]',
    versionAdded: 2,
  },
  {
    id: 'wn-search-bar',
    title: '⌘K স্মার্ট সার্চ ও ভয়েস বাটন',
    description:
      'এখন সার্চ বারে শুধু সদস্য নয় — “নতুন সদস্য”, “পাসওয়ার্ড রিসেট” বা “আজকের আমল” লিখে সরাসরি সেই কাজে চলে যাওয়া যায়।',
    actionHint: 'উপরের সার্চ বারের অবস্থান দেখে পরের ধাপে যান।',
    route: '/',
    targetSelector: '[data-tour="global-search-bar"]',
    versionAdded: 2,
  },
  {
    id: 'wn-my-circle',
    menuConfigId: 'my_circle',
    title: 'নতুন: “আমার তত্ত্বাবধানে” (My Circle)',
    description:
      'এখন সদস্যরা নিজের ব্যক্তিগত দাওয়াতি সাথীদের যোগ করে দৈনিক আমল (ভয়েস সহ) ও ফলোআপ রাখতে পারেন, আর অ্যাডমিন নেটওয়ার্ক ট্যাবে তা তদারকি করতে পারেন।',
    actionHint: 'হোম বা সাইডবার থেকে “আমার তত্ত্বাবধানে” খুলে দেখতে পারবেন।',
    route: '/my-circle',
    targetSelector: '[data-tour="my-circle-add-btn"]',
    versionAdded: 3,
  },
  {
    id: 'wn-islamic-qa',
    menuConfigId: 'islamic_qa',
    title: 'নতুন: দলিলভিত্তিক মাসআলা ও প্রশ্নোত্তর',
    description:
      'কুরআন ও সহিহ হাদিসের যাচাইকৃত সূত্র, ইনকগনিটো প্রাইভেসি মোড, ভয়েস প্রশ্ন এবং আলেম-উত্তর ডেস্কসহ নতুন ইসলামি প্রশ্নোত্তর বিভাগ যুক্ত হয়েছে।',
    actionHint: 'হোম লঞ্চার, সাইডবার বা ভয়েসে “মাসআলা: ...” বলে ব্যবহার শুরু করুন।',
    route: '/islamic-qa',
    targetSelector: '[data-tour="islamic-qa-hero"]',
    requiresFeature: 'featureIslamicQa',
    versionAdded: 4,
  },
  {
    id: 'wn-help-page',
    menuConfigId: 'help',
    title: 'নতুন “সাহায্য ও ট্যুর” পেজ',
    description:
      'ভয়েস কমান্ড তালিকা, সাধারণ প্রশ্নোত্তর, ট্যুর হেলথ চেক এবং প্র্যাকটিস মোডের প্রমাণ লগ এখন এক পেজেই পাবেন।',
    actionHint: '“অ্যাপে যান” চাপলে আপনি হোমে ফিরে যাবেন।',
    route: '/help',
    targetSelector: '[data-tour="help-tour-card"]',
    isOutro: true,
    versionAdded: 2,
  },
];

export function getTourStepsForAuth(
  ctx: MenuAuthContext,
  tourType: 'primary' | 'whats_new' = 'primary'
): TourStep[] {
  const isAdmin = ctx.role === 'admin';
  const isCoordinator = ctx.role === 'admin' || ctx.role === 'responsible';
  const canAiCenter =
    isAdmin || ctx.role === 'member' || Boolean(ctx.permissions?.useVoiceUpdate);

  const source =
    tourType === 'whats_new'
      ? WHATS_NEW_STEPS.map((s) =>
          s.id === 'wn-home-launcher' && ctx.role === 'member'
            ? { ...s, targetSelector: '[data-tour="member-home-overview"]' }
            : s
        )
      : isCoordinator
      ? COORDINATOR_TOUR_STEPS
      : MEMBER_TOUR_STEPS;

  return source.filter((step) => {
    if (step.requiresAdmin && !isAdmin) return false;
    if (step.requiresCoordinator && !isCoordinator) return false;
    if (step.requiresPermission && !isAdmin && !ctx.permissions?.[step.requiresPermission]) {
      return false;
    }
    if (step.requiresAiCenter && !canAiCenter) return false;
    if (step.requiresFeature === 'featureMyDawahTrack' && !ctx.featureFlags.featureMyDawahTrack) {
      return false;
    }
    if (step.requiresFeature === 'featureCareRadar' && !ctx.featureFlags.featureCareRadar) {
      return false;
    }
    if (step.requiresFeature === 'featureIslamicQa' && !ctx.featureFlags.featureIslamicQa) {
      return false;
    }
    if (step.menuConfigId) {
      const pool = ctx.role === 'member' ? MEMBER_MENU_ITEMS : COORDINATOR_MENU_ITEMS;
      const menuItem = pool.find((m) => m.id === step.menuConfigId);
      if (menuItem && !isAllowedByAuth(menuItem, ctx)) {
        return false;
      }
    }
    return true;
  });
}

export function runTourHealthCheck(ctx: MenuAuthContext): {
  ok: boolean;
  totalSteps: number;
  invalidMenuIds: string[];
  presentNowCount: number;
  missingSelectors: Array<{ id: string; selector: string }>;
} {
  const steps = getTourStepsForAuth(ctx, 'primary');
  const pool = ctx.role === 'member' ? MEMBER_MENU_ITEMS : COORDINATOR_MENU_ITEMS;
  const validMenuIds = new Set(pool.map((m) => m.id));

  const invalidMenuIds: string[] = [];
  const missingSelectors: Array<{ id: string; selector: string }> = [];
  let presentNowCount = 0;

  for (const step of steps) {
    if (step.menuConfigId && !validMenuIds.has(step.menuConfigId)) {
      invalidMenuIds.push(step.menuConfigId);
    }
    const sel =
      typeof window !== 'undefined' && window.innerWidth < 1024 && step.mobileTargetSelector
        ? step.mobileTargetSelector
        : step.targetSelector;
    if (sel && typeof document !== 'undefined') {
      if (document.querySelector(sel)) {
        presentNowCount++;
      } else {
        missingSelectors.push({ id: step.id, selector: sel });
      }
    }
  }

  return {
    ok: invalidMenuIds.length === 0 && steps.length > 0,
    totalSteps: steps.length,
    invalidMenuIds,
    presentNowCount,
    missingSelectors,
  };
}
