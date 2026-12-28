import { PinguState } from '../types/pingu';

export type PinguMascotId =
  | 'icedCoffee'
  | 'squadMvp'
  | 'puppyEyes'
  | 'chillVibes'
  | 'wave'
  | 'scan'
  | 'cheer'
  | 'nudge'
  | 'party'
  | 'sleepy'
  | 'shock'
  | 'heart'
  | 'chai'
  | 'goa'
  | 'pizza'
  | 'instantUpi'
  | 'splashZoom';

export interface PinguMascotMeta {
  id: PinguMascotId;
  label: string;
  subtitle: string;
  bubbleText: string;
  alt: string;
  animClass: string;
  tone: 'dark' | 'container' | 'card' | 'lilac' | 'warning' | 'blue';
  darkGlow?: boolean;
  url: string;
}

export const PINGU_MASCOTS: Record<PinguMascotId, PinguMascotMeta> = {
  icedCoffee: {
    id: 'icedCoffee',
    label: 'Iced Coffee',
    subtitle: 'Cafe & Boba',
    bubbleText: 'Coffee split? Easy!',
    alt: 'Pingu hugging iced coffee with lime straw',
    animClass: 'animate-pingu-bob',
    tone: 'dark',
    darkGlow: true,
    url: '/assets/mascots/iced-coffee.png',
  },
  squadMvp: {
    id: 'squadMvp',
    label: 'Squad MVP',
    subtitle: 'Top Payer Badge',
    bubbleText: 'Squad MVP! All paid!',
    alt: 'Pingu with glowing lime crown and coin',
    animClass: 'animate-pingu-cheer',
    tone: 'dark',
    darkGlow: true,
    url: '/assets/mascots/squad-mvp.png',
  },
  puppyEyes: {
    id: 'puppyEyes',
    label: 'Puppy Eyes',
    subtitle: 'Sweet Nudge',
    bubbleText: 'Pretty please? Pay up!',
    alt: 'Pingu blushing with heart-sparkle puppy eyes',
    animClass: 'animate-pingu-heart',
    tone: 'dark',
    darkGlow: true,
    url: '/assets/mascots/puppy-eyes.png',
  },
  chillVibes: {
    id: 'chillVibes',
    label: 'Chill Vibes',
    subtitle: 'Zero Dues State',
    bubbleText: 'Chill vibes, zero dues',
    alt: 'Pingu vibing with electric lime headphones',
    animClass: 'animate-pingu-party',
    tone: 'dark',
    darkGlow: true,
    url: '/assets/mascots/chill-vibes.png',
  },
  wave: {
    id: 'wave',
    label: 'Peek & Wave',
    subtitle: 'Home Greeting',
    bubbleText: 'Hey! Ready to split?',
    alt: 'Pingu waving hello',
    animClass: 'animate-pingu-bob',
    tone: 'container',
    url: '/assets/mascots/wave.png',
  },
  scan: {
    id: 'scan',
    label: 'Receipt Scan',
    subtitle: 'OCR Bill Split',
    bubbleText: 'Ooh, Truffles pasta?!',
    alt: 'Pingu inspecting receipt',
    animClass: 'animate-pingu-scan',
    tone: 'card',
    url: '/assets/mascots/scan.png',
  },
  cheer: {
    id: 'cheer',
    label: 'Starry Cheer',
    subtitle: 'Settled Card',
    bubbleText: 'Cha-ching! Settled!',
    alt: 'Pingu cheering with stars',
    animClass: 'animate-pingu-cheer',
    tone: 'dark',
    url: '/assets/mascots/cheer.png',
  },
  nudge: {
    id: 'nudge',
    label: 'Side-Eye Nudge',
    subtitle: 'Gentle Reminder',
    bubbleText: 'Psst... Priya paid?',
    alt: 'Pingu sassy side-eye',
    animClass: 'animate-pingu-nudge',
    tone: 'dark',
    url: '/assets/mascots/nudge.png',
  },
  party: {
    id: 'party',
    label: 'Party Horn',
    subtitle: '100% Cleared',
    bubbleText: 'Zero dues! Party!',
    alt: 'Pingu blowing party horn',
    animClass: 'animate-pingu-party',
    tone: 'card',
    url: '/assets/mascots/party.png',
  },
  sleepy: {
    id: 'sleepy',
    label: 'Cozy Nap',
    subtitle: 'Empty State',
    bubbleText: 'All quiet... nap time',
    alt: 'Pingu sleepy waiting',
    animClass: 'animate-pingu-sleepy',
    tone: 'lilac',
    url: '/assets/mascots/sleepy.png',
  },
  shock: {
    id: 'shock',
    label: 'Whoa! Shocked',
    subtitle: 'Big Expense Alert',
    bubbleText: 'Whoa! Big Goa bill!',
    alt: 'Pingu shocked surprise',
    animClass: 'animate-pingu-shock',
    tone: 'warning',
    url: '/assets/mascots/shock.png',
  },
  heart: {
    id: 'heart',
    label: 'Lime Heart',
    subtitle: 'Payment Thanks',
    bubbleText: "You're the best!",
    alt: 'Pingu hugging green heart',
    animClass: 'animate-pingu-heart',
    tone: 'blue',
    url: '/assets/mascots/heart.png',
  },
  chai: {
    id: 'chai',
    label: 'Chai & Samosa',
    subtitle: 'Quick Snack Split',
    bubbleText: 'Chai break? Split it!',
    alt: 'Pingu enjoying chai and samosa',
    animClass: 'animate-pingu-bob',
    tone: 'warning',
    url: '/assets/mascots/chai.png',
  },
  goa: {
    id: 'goa',
    label: 'Goa Vibes',
    subtitle: 'New Trip Header',
    bubbleText: "Goa trip! Who's in?",
    alt: 'Pingu with sunglasses and camera',
    animClass: 'animate-pingu-party',
    tone: 'blue',
    url: '/assets/mascots/goa.png',
  },
  pizza: {
    id: 'pizza',
    label: 'Pizza Math',
    subtitle: 'Itemized Split',
    bubbleText: 'Who ate 3 slices?!',
    alt: 'Pingu calculating pizza slices',
    animClass: 'animate-pingu-scan',
    tone: 'container',
    url: '/assets/mascots/pizza.png',
  },
  instantUpi: {
    id: 'instantUpi',
    label: 'Instant UPI',
    subtitle: 'Auto-Settle Match',
    bubbleText: 'Zoom! Paid in 2s!',
    alt: 'Pingu with electric lime UPI coin',
    animClass: 'animate-pingu-cheer',
    tone: 'dark',
    url: '/assets/mascots/instant-upi.png',
  },
  splashZoom: {
    id: 'splashZoom',
    label: 'Launch Zoom',
    subtitle: 'Splash Loader',
    bubbleText: 'Waking up Pingu!',
    alt: 'Pingu zooming with glowing electric lime coin',
    animClass: 'animate-pingu-float',
    tone: 'dark',
    darkGlow: true,
    url: '/assets/mascots/splash-zoom.png',
  },
};

export const PINGU_IMAGES: Record<PinguMascotId, string> = {
  icedCoffee: PINGU_MASCOTS.icedCoffee.url,
  squadMvp: PINGU_MASCOTS.squadMvp.url,
  puppyEyes: PINGU_MASCOTS.puppyEyes.url,
  chillVibes: PINGU_MASCOTS.chillVibes.url,
  wave: PINGU_MASCOTS.wave.url,
  scan: PINGU_MASCOTS.scan.url,
  cheer: PINGU_MASCOTS.cheer.url,
  nudge: PINGU_MASCOTS.nudge.url,
  party: PINGU_MASCOTS.party.url,
  sleepy: PINGU_MASCOTS.sleepy.url,
  shock: PINGU_MASCOTS.shock.url,
  heart: PINGU_MASCOTS.heart.url,
  chai: PINGU_MASCOTS.chai.url,
  goa: PINGU_MASCOTS.goa.url,
  pizza: PINGU_MASCOTS.pizza.url,
  instantUpi: PINGU_MASCOTS.instantUpi.url,
  splashZoom: PINGU_MASCOTS.splashZoom.url,
};

export const AVATAR_IMAGES = {
  rahul: '',
  priya: '',
  arjun: '',
  ananya: '',
};

export const INITIAL_STATE: PinguState = {
  friends: [
    {
      id: 'self',
      name: 'You',
      upiId: '',
      isSelf: true,
    },
  ],
  groups: [],
  bills: [],
  paidTransferKeys: [],
  guestFlaggedTransferKeys: [],
  liveSyncGroupIds: [],
  unlockedCardThemes: ['dark'],
  activities: [],
  settings: {
    userName: 'You',
    userUpiId: '',
    autoSimplifyDebts: true,
    defaultProportionalTax: false,
    magicAutoSettle: true,
    customSubdomain: 'pingusplit.untoldopinion.com',
    currencySymbol: '₹',
  },
};

export const DEMO_STATE: PinguState = {
  friends: [
    {
      id: 'aarav',
      name: 'Aarav',
      upiId: 'aarav@okaxis',
      avatarUrl: AVATAR_IMAGES.arjun,
      isSelf: true,
    },
    {
      id: 'rahul',
      name: 'Rahul',
      upiId: 'rahul@okicici',
      avatarUrl: AVATAR_IMAGES.rahul,
    },
    {
      id: 'priya',
      name: 'Priya',
      upiId: 'priya@okaxis',
      avatarUrl: AVATAR_IMAGES.priya,
    },
    {
      id: 'arjun',
      name: 'Arjun',
      upiId: 'arjun@ybl',
      avatarUrl: AVATAR_IMAGES.arjun,
    },
    {
      id: 'ananya',
      name: 'Ananya',
      upiId: 'ananya@okhdfcbank',
      avatarUrl: AVATAR_IMAGES.ananya,
    },
  ],
  groups: [
    {
      id: 'goa-trip',
      name: 'Goa Weekend Trip',
      subtitle: '4 members • Updated 2h ago',
      icon: 'beach_access',
      clay: 'blue',
      memberIds: ['aarav', 'rahul', 'priya', 'ananya'],
      updatedAtLabel: 'Updated 2h ago',
      updatedAt: 1797480000000,
    },
    {
      id: 'zomato-order',
      name: 'Friday Zomato Order',
      subtitle: '4 members • Truffles Cafe',
      icon: 'lunch_dining',
      clay: 'lilac',
      memberIds: ['rahul', 'priya', 'ananya', 'arjun'],
      updatedAtLabel: 'Truffles Cafe',
      updatedAt: 1797475000000,
    },
  ],
  bills: [
    {
      id: 'bill-goa-villa',
      groupId: 'goa-trip',
      title: 'Baga Villa & Scooters',
      merchant: 'Airbnb • Goa Stay',
      date: '15 Dec 2026',
      paidBy: 'aarav',
      splitMode: 'equal',
      entryMode: 'manual',
      items: [],
      subtotal: 7630,
      taxAndFee: 0,
      proportionalTax: false,
      exactAmounts: {},
      percentShares: {},
      participantIds: ['aarav', 'rahul', 'priya', 'ananya'],
      createdAt: 1797420000000,
    },
    {
      id: 'bill-goa-shack',
      groupId: 'goa-trip',
      title: 'Brittos Beach Shack',
      merchant: 'Brittos • Baga Beach',
      date: '16 Dec 2026',
      paidBy: 'aarav',
      splitMode: 'equal',
      entryMode: 'ocr',
      ocrConfidence: 97,
      items: [
        { id: 'g1', name: 'Goan Fish Curry & Rice', price: 1450, assignedTo: ['aarav', 'rahul', 'priya', 'ananya'] },
        { id: 'g2', name: 'Grilled Prawns Platter', price: 1850, assignedTo: ['aarav', 'rahul', 'priya', 'ananya'] },
        { id: 'g3', name: 'Mocktails & Lime Soda', price: 1150, assignedTo: ['aarav', 'rahul', 'priya', 'ananya'] },
      ],
      subtotal: 4450,
      taxAndFee: 400,
      proportionalTax: true,
      exactAmounts: {},
      percentShares: {},
      participantIds: ['aarav', 'rahul', 'priya', 'ananya'],
      createdAt: 1797480000000,
    },
    {
      id: 'bill-zomato-truffles',
      groupId: 'zomato-order',
      title: 'Truffles Cafe Split',
      merchant: 'Zomato • Truffles Cafe',
      date: '16 Dec 2026',
      paidBy: 'priya',
      splitMode: 'itemized',
      entryMode: 'ocr',
      ocrConfidence: 99,
      items: [
        { id: 'item-pasta', name: 'Truffle Pasta', price: 840, assignedTo: ['rahul', 'priya'] },
        { id: 'item-pizza', name: 'Paneer Tikka Pizza', price: 680, assignedTo: ['rahul', 'priya', 'ananya'] },
        { id: 'item-fries', name: 'Peri Peri Fries', price: 320, assignedTo: ['arjun', 'ananya'] },
        { id: 'item-coffee', name: '2x Cold Coffee', price: 380, assignedTo: ['priya', 'ananya'] },
      ],
      subtotal: 2220,
      taxAndFee: 240,
      proportionalTax: true,
      exactAmounts: {},
      percentShares: {},
      participantIds: ['rahul', 'priya', 'arjun', 'ananya'],
      createdAt: 1797475000000,
    },
  ],
  paidTransferKeys: ['goa-trip:ananya->aarav', 'zomato-order:ananya->priya'],
  guestFlaggedTransferKeys: ['zomato-order:rahul->priya'],
  liveSyncGroupIds: ['goa-trip'],
  unlockedCardThemes: ['dark'],
  activities: [
    {
      id: 'act-1',
      type: 'bill_added',
      groupId: 'goa-trip',
      title: 'Added Brittos Beach Shack',
      detail: 'Split equally among 4 members • OCR 97% match',
      amount: 4850,
      timestamp: 1797480000000,
    },
    {
      id: 'act-2',
      type: 'bill_added',
      groupId: 'zomato-order',
      title: 'Scanned Zomato • Truffles Cafe',
      detail: 'Itemized split with GST & delivery',
      amount: 2460,
      timestamp: 1797475000000,
    },
  ],
  settings: {
    userName: 'Aarav',
    userUpiId: 'aarav@okaxis',
    autoSimplifyDebts: true,
    defaultProportionalTax: false,
    magicAutoSettle: true,
    customSubdomain: 'pingusplit.untoldopinion.com',
    currencySymbol: '₹',
    pushNotificationsEnabled: true,
  },
};

export interface SampleReceipt {
  id: string;
  label: string;
  merchant: string;
  date: string;
  taxAndFee: number;
  confidence: number;
  items: { name: string; price: number }[];
}

export const SAMPLE_RECEIPTS: SampleReceipt[] = [
  {
    id: 'sample-truffles',
    label: 'Zomato • Truffles Cafe',
    merchant: 'Zomato • Truffles Cafe',
    date: '16 Dec 2026',
    taxAndFee: 240,
    confidence: 99,
    items: [
      { name: 'Truffle Pasta', price: 840 },
      { name: 'Paneer Tikka Pizza', price: 680 },
      { name: 'Peri Peri Fries', price: 320 },
      { name: '2x Cold Coffee', price: 380 },
    ],
  },
  {
    id: 'sample-thirdwave',
    label: 'Third Wave Coffee',
    merchant: 'Third Wave Coffee',
    date: '16 Dec 2026',
    taxAndFee: 95,
    confidence: 98,
    items: [
      { name: 'Sea Salt Mocha (Large)', price: 340 },
      { name: 'Vietnamese Iced Brew', price: 310 },
      { name: 'Avocado Toast', price: 420 },
      { name: 'Almond Croissant', price: 245 },
    ],
  },
  {
    id: 'sample-bigbasket',
    label: 'BigBasket Groceries',
    merchant: 'BigBasket Now',
    date: '16 Dec 2026',
    taxAndFee: 45,
    confidence: 96,
    items: [
      { name: 'Organic Milk & Eggs', price: 380 },
      { name: 'Cold Brew & Snacks', price: 540 },
      { name: 'Fresh Fruits & Greens', price: 490 },
    ],
  },
];
