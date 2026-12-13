import { TourStep } from './types';

/**
 * ১৬ ধাপের সম্পূর্ণ বাংলা মেম্বার গাইডেড ট্যুর (সদস্য ভূমিকা)
 */
export const MEMBER_TOUR_STEPS: TourStep[] = [
  {
    id: 'member-welcome',
    title: 'স্বাগতম! পোর্টাল পরিচিতি',
    description:
      'আসসালামু আলাইকুম! এই সংক্ষিপ্ত গাইডে আপনি দৈনিক আমল ও দাওয়াহ ট্র্যাক করা, মোবাইল স্ক্রিন টাইম বনাম প্রোডাক্টিভ সময় মাপা এবং নিজের প্রাইভেসি নিয়ন্ত্রণ করা শিখবেন।',
    actionHint: 'ট্যুর চলাকালীন আপনি নিরাপদ ডেমো মোডে থাকবেন — আপনার আসল কোনো তথ্য বদলাবে না।',
    route: '/',
    isIntro: true,
  },
  {
    id: 'member-home-overview',
    title: 'হোম পেজ, তারিখ ও মূল ৪টি কার্ড',
    description:
      'এখানে বাংলাদেশ সময় অনুযায়ী আজকের তারিখ, আপনার ধারাবাহিক স্ট্রিক এবং ৪টি মূল কার্ড দেখা যায় — আজকের স্ক্রিন টাইম, Productive Time, আমলের সংখ্যা ও দৈনিক অগ্রগতি।',
    actionHint: 'উপরের ব্যানার ও এই ৪টি সারসংক্ষেপ কার্ড একনজরে দেখে নিন।',
    route: '/',
    targetSelector: '[data-tour="member-home-overview"]',
  },
  {
    id: 'member-home-quick-track',
    title: 'আজকের My Dawah Track (দ্রুত আপডেট)',
    description:
      'হোম পেজ থেকেই প্রতিদিন করা আমল ও দাওয়াহ কাজে টিক দিতে পারেন এবং পাশের “+ সময়” ঘড়ি বাটনে ট্যাপ করে কত মিনিট সময় দিয়েছেন তা লিখতে পারেন।',
    actionHint:
      'যেকোনো একটি আমলের ওপর ক্লিক করে টিক দিন অথবা পাশের “+ সময়” বাটনে সময় বেছে নিন।',
    route: '/',
    targetSelector: '[data-tour="member-quick-track"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'my-track-item',
      waitingLabel: 'যেকোনো একটি আমলে টিক দিন বা সময় যোগ করুন',
    },
  },
  {
    id: 'member-screen-comparison',
    title: 'Screen Time বনাম Productive Time তুলনা',
    description:
      'মোবাইলে কাটানো মোট সময় এবং আমল-দাওয়াহর Productive Time এখানে পাশাপাশি দেখা যায়। এক ক্লিকেই “আজকের স্ক্রিন টাইম আপডেট” খুলে ঘণ্টা ও মিনিট লিখতে পারবেন।',
    actionHint:
      '“আজকের স্ক্রিন টাইম আপডেট” বাটনে ক্লিক করে ঘণ্টা-মিনিট লিখে সংরক্ষণ করে দেখুন।',
    route: '/',
    targetSelector: '[data-tour="screen-time-comparison"]',
    practicalAction: {
      actionKey: 'screen-time-save',
      waitingLabel: 'দ্রুত স্ক্রিন টাইম আপডেট করে সেভ করুন',
    },
  },
  {
    id: 'member-profile-sharing',
    title: 'আমার দাওয়াহ প্রোফাইল ও মনিটরিং সুইচ',
    description:
      'ডান পাশে আপনার বর্তমান ধাপ ও নির্ধারিত দায়িত্বশীলের তথ্য থাকে। নিচের সুইচ দিয়ে নিজের রিপোর্ট মনিটরিং চালু বা সম্পূর্ণ ব্যক্তিগত (Private) রাখতে পারেন।',
    actionHint:
      '“মনিটরিং ও শেয়ারিং নিয়ন্ত্রণ” সুইচটি চালু বা বন্ধ করে দেখুন কীভাবে অংশগুলো বদলায়।',
    route: '/',
    targetSelector: '[data-tour="member-right-panel"]',
    practicalAction: {
      actionKey: 'sharing-toggle',
      waitingLabel: 'মনিটরিং সুইচে একবার ট্যাপ করুন',
    },
  },
  {
    id: 'member-navigation',
    title: 'মেনু ও নেভিগেশন (ড্যাশবোর্ডের সব পেজ)',
    description:
      'ডেস্কটপে বাম পাশের সাইডবার মেনু এবং মোবাইলে নিচের ৫টি দ্রুত ট্যাব (Home, Track, Time, Reports, Profile) ও উপরের সেটিংস আইকন দিয়ে যেকোনো পেজে দ্রুত যাওয়া যায়।',
    actionHint: 'এখানে সব পেজের তালিকা দেখে রাখুন, তারপর পরের ধাপে যান।',
    targetSelector: '[data-tour="sidebar-nav"]',
    mobileTargetSelector: '[data-tour="sidebar-nav"]',
    mobileSidebar: true,
  },
  {
    id: 'member-track-today',
    title: 'পূর্ণ চেকলিস্ট: আজ ও গতকালের রিপোর্ট',
    description:
      'My Dawah Track পেজে গোল প্রগ্রেস রিং, আজ/গতকাল সুইচার, ব্যক্তিগত আমল ও দাওয়াহ-জামাআত গ্রুপ, সংক্ষিপ্ত নোট এবং দিনের রিপোর্ট জমা দেওয়ার বাটন থাকে।',
    actionHint:
      'একটি আমলে টিক দিন অথবা “আজকের রিপোর্ট জমা দিন” বাটনে চাপ দিয়ে ডেমো জমা দেখুন।',
    route: '/my-track',
    targetSelector: '[data-tour="track-today-section"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'my-track-submit',
      waitingLabel: 'একটি আইটেমে টিক দিন বা রিপোর্ট জমা দিন',
    },
  },
  {
    id: 'member-track-tabs',
    title: 'সাপ্তাহিক, মাসিক, দাওয়াহ ও নোট ট্যাবসমূহ',
    description:
      'উপরের এই ট্যাবগুলো দিয়ে সাপ্তাহিক (Weekly), মাসিক (Monthly), দাওয়াহ কার্যক্রম (My Dawah Activities), ব্যক্তিগত নোট (Notes), রিমাইন্ডার এবং প্রাইভেসি ট্যাবে যেতে পারবেন।',
    actionHint: 'যেকোনো একটি ট্যাবে (যেমন Notes বা My Dawah Activities) ক্লিক করে দেখুন।',
    route: '/my-track',
    targetSelector: '[data-tour="track-tabs"]',
    requiresFeature: 'featureMyDawahTrack',
    practicalAction: {
      actionKey: 'track-tab-click',
      waitingLabel: 'উপরের যেকোনো একটি ট্যাবে ক্লিক করুন',
    },
  },
  {
    id: 'member-my-time',
    title: 'My Time: স্ক্রিন টাইম, লক্ষ্য ও সতর্কতা',
    description:
      'এখানে ৭ দিন বা ৩০ দিনের পরিসংখ্যান, স্ক্রিন টাইম লক্ষ্য, পোর্টালে কাটানো সময় এবং দৈনিক ইতিহাস থাকে। পাশে থাকা “আমার ডেটা মুছুন” বাটন সব স্ক্রিন টাইম রেকর্ড মুছে ফেলে।',
    actionHint:
      'সতর্কতা: “আমার ডেটা মুছুন” একটি স্থায়ী ডিলিট বাটন — ট্যুরে এটি ক্লিক করা যাবে না, শুধু চিনে রাখুন।',
    route: '/my-time',
    targetSelector: '[data-tour="my-time-header"]',
    dangerousExplainOnly: true,
  },
  {
    id: 'member-my-reports',
    title: 'My Reports: সাপ্তাহিক ও মাসিক সারাংশ',
    description:
      'My Reports-এ আপনার গত ৭ দিন ও ৩০ দিনের গড় সম্পূর্ণতা, স্ট্রিক, দৈনিক অগ্রগতি চার্ট, শক্তিশালী আমল এবং “প্রিন্ট / PDF রিপোর্ট” সুবিধা পাবেন।',
    actionHint: 'আপনার রিপোর্ট চার্ট ও প্রিন্ট বাটনের অবস্থান দেখে পরের ধাপে যান।',
    route: '/my-reports',
    targetSelector: '[data-tour="track-reports-view"]',
    requiresFeature: 'featureMyDawahTrack',
  },
  {
    id: 'member-my-dashboard',
    title: 'My Profile ও আজকের ৫ ওয়াক্ত সালাহ ট্র্যাকার',
    description:
      'এখানে আপনার গ্রোথ স্টেজ, নির্ধারিত দায়িত্বশীল, পাবলিক প্রোফাইল লিংক এবং “আজকের ৫ ওয়াক্ত সালাহ ট্র্যাকিং” (ফজর থেকে এশা) রয়েছে।',
    actionHint: 'যেকোনো এক ওয়াক্তের (যেমন ফজর বা যোহর) পাশে ট্যাপ করে ডেমো মার্ক করে দেখুন।',
    route: '/my-dashboard',
    targetSelector: '[data-tour="member-salah-card"]',
    practicalAction: {
      actionKey: 'salah-toggle',
      waitingLabel: 'যেকোনো এক ওয়াক্ত সালাহতে ট্যাপ করুন',
    },
  },
  {
    id: 'member-my-settings',
    title: 'Settings: মনিটরিং সম্মতি ও স্ক্রিন টাইম মাত্রা',
    description:
      'এখান থেকে আপনি ঠিক করবেন দায়িত্বশীল আপনার দৈনিক আমল, Productive Time, স্ক্রিন টাইম, দাওয়াহ লগ বা নোট দেখবেন কি না। স্ক্রিন টাইম শেয়ারে “শুধু মোট”, “ক্যাটাগরি” বা “অ্যাপের নামসহ” বেছে নেওয়া যায়।',
    actionHint: 'নিচে মনিটরিং সম্মতি অপশনগুলো দেখে পরের ধাপে এগোন।',
    route: '/my-settings',
    targetSelector: '[data-tour="privacy-consent-card"]',
    requiresFeature: 'featureMyDawahTrack',
  },
  {
    id: 'member-header-tools',
    title: 'উপরের বার: থিম, লেখার আকার ও AI Center',
    description:
      'উপরের হেডারে সার্চ বার, থিম ও লেখার আকার পরিবর্তন (অন্ধকার/দিন/অর্কিড) এবং AI ভয়েস সেন্টারের দ্রুত বাটন রয়েছে। প্রয়োজনমতো যেকোনো সময় থিম বদলে নিতে পারবেন।',
    actionHint: 'উপরের বারের থিম ও টুলস বাটনগুলো চিনে রাখুন।',
    targetSelector: '[data-tour="header-tools"]',
  },
  {
    id: 'member-floating-ai',
    title: 'ভয়েস কমান্ড ও দাওয়াহ AI সহায়ক',
    description:
      'নিচের বাম কোণে ভয়েস কমান্ড (Ctrl/⌘+Shift+V) ও ডান কোণে দাওয়াহ AI সহায়ক আছে। ভয়েসে বা লিখে আমল আপডেট কিংবা দ্বীনি পরামর্শ নিতে পারবেন।',
    actionHint:
      '“ভয়েস কমান্ড” বা “দাওয়াহ AI সহায়ক” খুলে একটি নমুনা বার্তা চালিয়ে দেখুন (ডেমো উত্তর দেখাবে)।',
    targetSelector: '[data-tour="floating-voice-btn"]',
    practicalAction: {
      actionKey: 'voice-or-chat-demo',
      waitingLabel: 'ভয়েস কমান্ড বা চ্যাটবটে একটি ডেমো বার্তা চালান',
    },
  },
  {
    id: 'member-ai-center',
    title: 'AI ভয়েস সেন্টার ও পেন্ডিং পর্যবেক্ষণ',
    description:
      'AI ভয়েস সেন্টারে আপনার ভয়েস আপডেটের অবস্থা, আসন্ন ফলো-আপ রিমাইন্ডার এবং সাম্প্রতিক গ্রোথ পর্যবেক্ষণ এক জায়গায় দেখা যায়।',
    actionHint: 'AI সেন্টারের কার্ডগুলো দেখে শেষ ধাপে যান।',
    route: '/ai-dashboard',
    targetSelector: '[data-tour="ai-center-header"]',
    requiresAiCenter: true,
  },
  {
    id: 'member-finish',
    title: 'অভিনন্দন! আপনি সম্পূর্ণ প্রস্তুত',
    description:
      'মাশাআল্লাহ! আপনি কোটবাড়ি দাওয়াহ পোর্টালের সব মূল ফিচার সফলভাবে দেখে নিয়েছেন। যেকোনো সময় উপরের “অ্যাপ গাইড” বাটনে ক্লিক করে এই ট্যুর আবার দেখতে পারবেন।',
    actionHint: 'এখন “অ্যাপে যান” বাটনে ক্লিক করে আপনার নিয়মিত কাজ শুরু করুন।',
    route: '/',
    isOutro: true,
  },
];
