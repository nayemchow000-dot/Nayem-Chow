import { TourStep } from './types';

/**
 * দায়িত্বশীল (Responsible) ও অ্যাডমিন (Admin) ভূমিকার জন্য
 * প্রকৃত কোডবেসে থাকা UI ও বাটনের ওপর ভিত্তি করে তৈরি বাংলা গাইডেড ট্যুর
 */
export const COORDINATOR_TOUR_STEPS: TourStep[] = [
  {
    id: 'coord-welcome',
    title: 'স্বাগতম! দায়িত্বশীল ও অ্যাডমিন গাইড',
    description:
      'আসসালামু আলাইকুম! এই গাইডে আপনি সদস্যদের গ্রোথ ধাপ, Care Radar ফলো-আপ, সম্মতিপ্রাপ্ত মনিটরিং, ভয়েস আপডেট এবং অ্যাডমিন নিয়ন্ত্রণ সহজভাবে ব্যবহার করা শিখবেন।',
    actionHint: 'ট্যুর চলাকালীন ডেমো মোড চালু থাকবে — কোনো আসল সদস্যের তথ্য পরিবর্তিত হবে না।',
    route: '/',
    isIntro: true,
  },
  {
    id: 'coord-dashboard',
    title: 'My Dawah Priority ও ১৬টি ধাপের গ্রিড',
    description:
      'হোম ড্যাশবোর্ডে মোট সদস্য সংখ্যা, ১৬টি দাওয়াহ ধাপের কার্ড এবং নিচে Priority Matrix টেবিল থাকে। যেকোনো ধাপের কার্ডে ক্লিক করলে সেই ধাপের সদস্যদের তালিকা খোলে।',
    actionHint: 'উপরের সারাংশ, ১৬টি ধাপ এবং Priority Matrix অংশটি দেখে নিন।',
    route: '/',
    targetSelector: '[data-tour="coord-dashboard-hero"]',
  },
  {
    id: 'coord-care-radar',
    title: 'Care Radar বেল ও কেয়ার প্ল্যান ড্রয়ার',
    description:
      'উপরের বারে থাকা Care Radar বেল আইকনে ক্লিক করলে “জরুরি” ও “শীঘ্রই” ফলো-আপ বাকি থাকা সদস্যদের তালিকা খোলে। সেখান থেকে সরাসরি কেয়ার প্ল্যান ড্রয়ারে ফলাফল আপডেট করা যায়।',
    actionHint: 'Care Radar বেল বাটনে ক্লিক করে আজকের কেয়ার তালিকাটি দেখে নিতে পারেন।',
    targetSelector: '[data-tour="care-radar-bell"]',
    requiresFeature: 'featureCareRadar',
  },
  {
    id: 'coord-monitoring',
    title: 'Monitoring: সম্মতিপ্রাপ্ত সদস্যদের রিপোর্ট',
    description:
      'যেসব সদস্য নিজ ইচ্ছায় মনিটরিং চালু করেছেন শুধু তাদের দৈনিক আমল, Productive Time ও অনুমোদিত স্ক্রিন টাইম এখানে দেখা যায়। ৭/৩০ দিনের প্রিন্টযোগ্য সারাংশও এখানেই পাবেন।',
    actionHint: 'রিপোর্ট ফিড এবং “সারাংশ প্রিন্ট / PDF” অংশটি দেখে পরের ধাপে যান।',
    route: '/monitoring',
    targetSelector: '[data-tour="monitoring-overview"]',
  },
  {
    id: 'coord-contacts',
    title: 'Dawah Members: সদস্য তালিকা, সার্চ ও নতুন ভাই যোগ',
    description:
      'এখানে সকল সদস্যের তালিকা, নাম/এলাকা অনুযায়ী সার্চ, Care Radar ফিল্টার এবং “Add Brother” বাটন রয়েছে। প্রতিটি সারিতে Overview, Journey, Salah, Edit ও Voice বাটন পাবেন।',
    actionHint: 'সার্চ বা প্রায়োরিটি ফিল্টার বক্স দেখে রাখুন (ডিলিট বাটন এখানে শুধু দেখার জন্য)।',
    route: '/contacts',
    targetSelector: '[data-tour="contacts-toolbar"]',
    dangerousExplainOnly: true,
  },
  {
    id: 'coord-contact-profile',
    title: 'সদস্য প্রোফাইল: ভয়েস নোট ও সব ট্যাব',
    description:
      'একজন সদস্যের প্রোফাইলে Overview, Self Report, Admin Observation, AI Analysis, AI Gap & Guidance, Growth Journey, Salah Tracking ও Voice Audit Log ট্যাব থাকে।',
    actionHint:
      'সতর্কতা: ডান পাশে থাকা লাল “Delete” বাটন সদস্যকে স্থায়ীভাবে মুছে ফেলে — ট্যুরে এটি ক্লিক করা হবে না।',
    route: '__FIRST_CONTACT__',
    targetSelector: '[data-tour="contact-profile-tabs"]',
    dangerousExplainOnly: true,
  },
  {
    id: 'coord-categories',
    title: 'Brother Categories: ক্যাম্পেইন ও দল ব্যবস্থাপনা',
    description:
      'বাম পাশে ক্যাম্পেইন বা ক্যাটাগরি তালিকা (যেমন ফজর ক্যাম্পেইন) এবং ডান পাশে “Manage Members” বাটন দিয়ে একসাথে একাধিক সদস্য যুক্ত বা বাদ দেওয়া যায়।',
    actionHint: 'বাম ও ডান প্যানেলের বিন্যাস দেখে পরের ধাপে এগোন।',
    route: '/categories',
    targetSelector: '[data-tour="categories-workspace"]',
  },
  {
    id: 'coord-activities',
    title: 'Regular Dawah Activity ও ফিল্ড লগ',
    description:
      '“My Dawah Priority” ট্যাবে ১৬টি ধাপে থাকা সদস্যদের তালিকা এবং “Activity Logs” ট্যাবে মসজিদ ভিজিট, হালাকা বা দাওয়াতি কাজের লগ সংরক্ষণ করা হয়।',
    actionHint: 'উপরের দুটি ট্যাব ও কাজের তালিকা দেখে রাখুন।',
    route: '/activities',
    targetSelector: '[data-tour="activities-tabs"]',
  },
  {
    id: 'coord-analytics',
    title: 'Growth Analytics: অগ্রগতি চার্ট',
    description:
      'এখানে সাপ্তাহিক গ্রোথ ট্রেন্ড, ধাপ অনুযায়ী সদস্য বণ্টন এবং সম্পৃক্ততার তুলনামূলক চার্ট দেখা যায়।',
    actionHint: 'চার্টগুলোতে মাউস নিলে বা ট্যাপ করলে বিস্তারিত পরিসংখ্যান দেখাবে।',
    route: '/analytics',
    targetSelector: '[data-tour="analytics-charts"]',
  },
  {
    id: 'coord-ai-center',
    title: 'AI দাওয়াহ কমান্ড সেন্টার ও পেন্ডিং রিভিউ',
    description:
      'পেন্ডিং ভয়েস অনুমোদন, মেয়াদোত্তীর্ণ ফলো-আপ, আসন্ন রিমাইন্ডার এবং অসম্পূর্ণ তথ্য থাকা সদস্যদের তালিকা এখানে একসাথে পাওয়া যায়।',
    actionHint: '“রিভিউ ও অনুমোদন” ও রিমাইন্ডার কার্ডগুলো চিনে রাখুন।',
    route: '/ai-dashboard',
    targetSelector: '[data-tour="ai-center-header"]',
    requiresAiCenter: true,
  },
  {
    id: 'coord-my-dashboard',
    title: 'আমার ড্যাশবোর্ড ও ৫ ওয়াক্ত সালাহ',
    description:
      'দায়িত্বশীল ও অ্যাডমিন হিসেবে আপনার নিজের দাওয়াহ প্রোফাইল, ৫ ওয়াক্ত সালাহ ট্র্যাকিং এবং পাবলিক প্রোফাইল সেটিংস এখানে পাবেন।',
    actionHint: 'যেকোনো এক ওয়াক্ত সালাহতে ট্যাপ করে ডেমো মার্ক করে দেখতে পারেন।',
    route: '/my-dashboard',
    targetSelector: '[data-tour="member-salah-card"]',
    practicalAction: {
      actionKey: 'salah-toggle',
      waitingLabel: 'যেকোনো এক ওয়াক্ত সালাহতে ট্যাপ করুন',
    },
  },
  {
    id: 'admin-accounts',
    title: 'মেম্বার অ্যাকাউন্টস, দায়িত্বশীল ও পারমিশন (Admin)',
    description:
      'অ্যাডমিন এখান থেকে নতুন অ্যাকাউন্ট তৈরি, কাউকে “দায়িত্বশীল” রোল দেওয়া, নির্ধারিত সদস্য বরাদ্দ করা এবং পাসওয়ার্ড রিসেট করতে পারেন।',
    actionHint:
      'সতর্কতা: প্রতিটি সারির ডিলিট আইকন অ্যাকাউন্ট মুছে ফেলে — ট্যুরে শুধু “নতুন অ্যাকাউন্ট যোগ করুন” ও রোল ফিল্টার চিনে রাখুন।',
    route: '/admin/accounts',
    targetSelector: '[data-tour="admin-accounts-header"]',
    requiresAdmin: true,
    dangerousExplainOnly: true,
  },
  {
    id: 'admin-settings',
    title: 'System Settings: ফিচার ফ্ল্যাগ, ট্র্যাকার ও AI চেক',
    description:
      'এখান থেকে My Dawah Track ও Care Radar চালু/বন্ধ, ফলো-আপ দিনের সীমা, ট্র্যাকার আইটেম যোগ, ব্র্যান্ডিং এবং “AI / ভয়েস সিস্টেম চেক” পরিচালনা করা যায়।',
    actionHint: 'ফিচার সুইচ ও থ্রেশহোল্ড সেকশনটি দেখে রাখুন।',
    route: '/settings',
    targetSelector: '[data-tour="admin-settings-flags"]',
    requiresAdmin: true,
  },
  {
    id: 'coord-floating-voice',
    title: 'ভয়েস কমান্ড সেন্টার ও দাওয়াহ AI সহায়ক',
    description:
      'যেকোনো পেজে থেকেই নিচের বামের ভয়েস কমান্ড (Ctrl/⌘+Shift+V) বা ডানের দাওয়াহ AI সহায়ক ব্যবহার করে দ্রুত ফলো-আপ, সদস্য খোঁজা বা পরামর্শ নিতে পারবেন।',
    actionHint:
      'ভয়েস কমান্ড বা চ্যাটবটে একটি ডেমো বার্তা চালিয়ে দেখুন (আসল ডেটা বদলাবে না)।',
    targetSelector: '[data-tour="floating-voice-btn"]',
    practicalAction: {
      actionKey: 'voice-or-chat-demo',
      waitingLabel: 'ভয়েস কমান্ড বা চ্যাটবটে একটি ডেমো বার্তা চালান',
    },
  },
  {
    id: 'coord-finish',
    title: 'অভিনন্দন! দায়িত্বশীল ও অ্যাডমিন গাইড সম্পন্ন',
    description:
      'আপনি পোর্টালের সব দায়িত্বশীল ও অ্যাডমিন টুল সফলভাবে দেখে নিয়েছেন। প্রয়োজন হলে যেকোনো সময় উপরের “অ্যাপ গাইড” বাটনে ক্লিক করে গাইডটি আবার দেখতে পারবেন।',
    actionHint: 'এখন “অ্যাপে যান” বাটনে ক্লিক করে কাজ শুরু করুন।',
    route: '/',
    isOutro: true,
  },
];
