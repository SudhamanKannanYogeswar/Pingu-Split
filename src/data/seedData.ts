import { PinguState } from '../types/pingu';

export const PINGU_IMAGES = {
  wave: 'https://lh3.googleusercontent.com/aida/ALJJyrCKL5wrkSImbK3d4f3JHzVgjHpfDnRgDY0TpRpjGzTVIxG_3SrJtbueBEoZLOgRggnG1_mZQLY9w662kT6Q7mm464ah3znVRGzhSsNVavx1RHavz0yOmCcXUjfRrkYPxMz2EzkG_SH6927teU6vpqXQqm1JnYmAa1n3o_OXQltxGVLeIfdYhwaN3l3nDrCP-STC8V7ktRk4H25JUE6TJiMb6ID3S4nXsCnziOdelvzu-5lgB1A7kF8Hl6o',
  scan: 'https://lh3.googleusercontent.com/aida/ALJJyrCydbsRTPQ6LroE_MGwegGTRqqUJaCVgiUaBpxFgk7Bk1JPtBHhqvi_ywMQ77-Kg6SOCcMcho84lA2j8IkzkG8JR-C3uxvYVupl9XVU5gWPi-VXtbSMCIz6TjdKf4tMwB9tz1NGVlMHG6_JQW24NQrwVPyMWyM_MTL4yCIISzGwuDZFw1s-bJAV-YycRQkXf4Q8n9fljBMde7juQZhe0J3nxUkZm3CT9Fk_Q0--80leObreP190L0Huvaz4Ytw',
  cheer: 'https://lh3.googleusercontent.com/aida/ALJJyrBhF3tRVK-fdAdxk0841vjBA2Vdi_bIUNKSQjp8iRUqSOaLaSnGtR11QmUS-BnHPtnx_e2WFyZfpG7hvZyoENTrz1UmC8_tya_ISYlxcCWyTSHEIkRm4iw2hVtpd9hicjkKfyJL6md5Is9UmJG8TpMC35LyWBzMkfhjh6rp_nrEYAF30QpJ3RAkWPLkjvabjFAzYMPzowrdTGO5Gae5ZT1np0eWyMmemLM0sX2TWDeB8ydvPKfi0oZ9LsQHuA',
};

export const AVATAR_IMAGES = {
  rahul: 'https://lh3.googleusercontent.com/aida/ALJJyrDHnuWlWTexzPcZrUAZVLBfnaIT3AcBBWxFoXQ68x760DWlS9Y0WtCAcAGMcZSMWlqW-mB6fh18cDsPsgXFtwduQZy5JvEvKvtaFCiTywk1hqepUBhYshLha1S_7rKu6t1MgnmXLEDRbgXGJ2kgeI0yIfdioHY8LlBArrbUwxkzrm0SlN_W_60cpo8qV5BsLPTLI35r71HkGD3spA2TtAmt2kh5UhhA8mDRw5FfB5cY8icOFVL4',
  priya: 'https://lh3.googleusercontent.com/aida/ALJJyrC6D0D6yIs3rXV-EJQGmtSK0_rxjAZ-Tg0ppPf26sL6PxMkoG3KMWhu3hyQD5InSM69RwfMnX3de8cZ3NnQa56po-utZc98aHypv1Oqj1SCJmtV_L8hk1-vNvassLG0dqVZIJ0CGctQO18wX9UxkW2konlAhCxgBbDaOg583pYuGvSNyrCN92E947S7MEM8IrquzQqAK000sQ0d-JqXVfozQ3FlGBt20YnIhJPRIsFxt4i3eBh8Lw',
  arjun: 'https://lh3.googleusercontent.com/aida/ALJJyrAZTt5xeuOFvYwCgBTmhfujAVvlBhR-5ffG7QO2BTFcQLao7oWJbf3irUvz-Q1b5Qd4AK4qqli4ZlmNZ3taqDPPzDMuzKV-d-jGHpxNHnqX0UyltDf3YkZECt_xzlnSldFT3M0eRJJxrcC4vEwuEsYf3Yep17L078hSq1XkUBWEtEqZ78N9Jyp-qQXEMXRoCQp4yGYi_rcsQYXrpWkkM0VOXqA80JYXp7QW5kPQfYkUPSEAnsRlPg',
  ananya: 'https://lh3.googleusercontent.com/aida/ALJJyrBKIN6jxA_NwrjGqRayRDJZuOUyZ3ige1f5gEtoko_qN6-gvs3l_Likd4nNueS_K3qfrsnLnOnZ8tdSolzvcpU-4MbiLpWklNDRJ2EP_6NF89HwUh9K01I9c-mikxk8qVsIULF-E9M3jJ4Cd2ibquEH9lxQoEjxl2cZDwVzroMMKOSLbx9iP5YnsHn2D2zoPx97HNTE1PoAzhvrmYNEqaGxViNSPdrv8yxO7Us8GgQ87Q4OK2pf8xRk',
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
    defaultProportionalTax: true,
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
      detail: 'Itemized split with proportional GST & delivery',
      amount: 2460,
      timestamp: 1797475000000,
    },
  ],
  settings: {
    userName: 'Aarav',
    userUpiId: 'aarav@okaxis',
    autoSimplifyDebts: true,
    defaultProportionalTax: true,
    magicAutoSettle: true,
    customSubdomain: 'pingusplit.untoldopinion.com',
    currencySymbol: '₹',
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
