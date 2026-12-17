import { triggerHaptic } from '../utils/mobileFeedback';

export type AppTab = 'home' | 'groups' | 'activity' | 'settings';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenAddBill: () => void;
}

export function BottomNav({ activeTab, onSelectTab, onOpenAddBill }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-nav-safe left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[358px] z-30 select-none"
    >
      <div className="bg-charcoal text-on-charcoal rounded-full px-4 py-1.5 shadow-lg flex items-center justify-between relative">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onSelectTab('home');
          }}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`min-h-[44px] min-w-[48px] flex flex-col items-center justify-center gap-0.5 px-2 py-1 transition-colors cursor-pointer ${
            activeTab === 'home'
              ? 'text-electric-lime'
              : 'text-outline hover:text-on-charcoal'
          }`}
        >
          <span
            className={`material-symbols-outlined text-xl ${
              activeTab === 'home' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            home
          </span>
          <span className="font-label text-[12px] leading-4 font-bold">Home</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onSelectTab('groups');
          }}
          aria-current={activeTab === 'groups' ? 'page' : undefined}
          className={`min-h-[44px] min-w-[48px] flex flex-col items-center justify-center gap-0.5 px-2 py-1 transition-colors cursor-pointer ${
            activeTab === 'groups'
              ? 'text-electric-lime'
              : 'text-outline hover:text-on-charcoal'
          }`}
        >
          <span
            className={`material-symbols-outlined text-xl ${
              activeTab === 'groups' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            groups
          </span>
          <span className="font-label text-[12px] leading-4 font-bold">Groups</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onOpenAddBill();
          }}
          aria-label="Add or scan bill"
          className="-mt-6 w-14 h-14 rounded-full bg-electric-lime text-on-electric-lime shadow-lg border-4 border-surface flex items-center justify-center transition-transform duration-150 active:scale-90 hover:bg-lime-deep cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-3xl" aria-hidden="true">
            add
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onSelectTab('activity');
          }}
          aria-current={activeTab === 'activity' ? 'page' : undefined}
          className={`min-h-[44px] min-w-[48px] flex flex-col items-center justify-center gap-0.5 px-2 py-1 transition-colors cursor-pointer ${
            activeTab === 'activity'
              ? 'text-electric-lime'
              : 'text-outline hover:text-on-charcoal'
          }`}
        >
          <span
            className={`material-symbols-outlined text-xl ${
              activeTab === 'activity' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            bolt
          </span>
          <span className="font-label text-[12px] leading-4 font-bold">Activity</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onSelectTab('settings');
          }}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`min-h-[44px] min-w-[48px] flex flex-col items-center justify-center gap-0.5 px-2 py-1 transition-colors cursor-pointer ${
            activeTab === 'settings'
              ? 'text-electric-lime'
              : 'text-outline hover:text-on-charcoal'
          }`}
        >
          <span
            className={`material-symbols-outlined text-xl ${
              activeTab === 'settings' ? 'material-symbols-filled' : ''
            }`}
            aria-hidden="true"
          >
            settings
          </span>
          <span className="font-label text-[12px] leading-4 font-bold">Settings</span>
        </button>
      </div>
    </nav>
  );
}
