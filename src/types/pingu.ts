export type SplitMode = 'equal' | 'exact' | 'percent' | 'itemized';
export type EntryMode = 'manual' | 'ocr';
export type ClayVariant = 'blue' | 'lilac' | 'lime' | 'frost';
export type ShareCardTheme = 'dark' | 'beach' | 'nudge';

export interface Friend {
  id: string;
  name: string;
  upiId: string;
  avatarUrl?: string;
  isSelf?: boolean;
}

export interface BillItem {
  id: string;
  name: string;
  price: number;
  assignedTo: string[]; // friend IDs
}

export interface Bill {
  id: string;
  groupId: string;
  title: string;
  merchant: string;
  date: string;
  paidBy: string; // friend ID
  splitMode: SplitMode;
  entryMode: EntryMode;
  ocrConfidence?: number;
  items: BillItem[];
  subtotal: number;
  taxAndFee: number;
  proportionalTax: boolean;
  exactAmounts: Record<string, number>;
  percentShares: Record<string, number>;
  participantIds: string[];
  createdAt: number;
  addedByGuest?: boolean;
  recurringMonthly?: boolean;
}

export interface Transfer {
  id: string;
  groupId: string;
  fromId: string;
  toId: string;
  amount: number;
  note: string;
  paid: boolean;
  guestFlagged?: boolean;
}

export interface Group {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  clay: ClayVariant;
  memberIds: string[];
  updatedAtLabel: string;
  updatedAt: number;
  organizerUid?: string;
  selfMemberId?: string;
}

export interface ActivityEntry {
  id: string;
  type:
    | 'bill_added'
    | 'bill_updated'
    | 'bill_deleted'
    | 'group_renamed'
    | 'settlement_paid'
    | 'group_created'
    | 'guest_flagged'
    | 'trip_joined';
  groupId: string;
  title: string;
  detail: string;
  amount?: number;
  timestamp: number;
}

export interface PinguSettings {
  userName: string;
  userUpiId: string;
  autoSimplifyDebts: boolean;
  defaultProportionalTax: boolean;
  magicAutoSettle: boolean;
  customSubdomain: string;
  currencySymbol: string;
  backupNudgeDismissed?: boolean;
  pushNotificationsEnabled?: boolean;
}

export interface PinguState {
  friends: Friend[];
  groups: Group[];
  bills: Bill[];
  paidTransferKeys: string[];
  guestFlaggedTransferKeys: string[];
  liveSyncGroupIds: string[];
  joinedGroupIds?: string[];
  unlockedCardThemes: ShareCardTheme[];
  activities: ActivityEntry[];
  settings: PinguSettings;
}

export interface FirestoreTripDoc {
  tripId: string;
  organizerUid: string;
  name: string;
  icon: string;
  updatedAt: number;
  friends: Pick<Friend, 'id' | 'name' | 'upiId'>[];
  expenses: Bill[];
  paidTransferKeys: string[];
  guestFlaggedTransferKeys: string[];
}

export interface AuthUserSummary {
  ready: boolean;
  uid: string | null;
  isAnonymous: boolean;
  isGoogleLinked: boolean;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}
