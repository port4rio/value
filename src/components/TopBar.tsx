import { Download, RefreshCw } from 'lucide-react';
import type { ViewTab } from '../types/stock';

interface TopBarProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  activeCount: number;
  alumniCount: number;
  historyCount: number;
  serverAvailable: boolean;
  isSyncing: boolean;
  onSync: () => void;
  onExportCsv: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  activeCount,
  alumniCount,
  historyCount,
  serverAvailable,
  isSyncing,
  onSync,
  onExportCsv,
}: TopBarProps) {
  const navItems: { id: ViewTab; label: string }[] = [
    { id: 'active', label: `現役銘柄 (${activeCount})` },
    { id: 'alumni', label: `卒業生 (${alumniCount})` },
    { id: 'history', label: `日次記録 (${historyCount})` },
    { id: 'criteria', label: '抽出条件' },
  ];

  return (
    <div className="bg-[#0d1c15] border-b border-[#1d392c] shrink-0 z-30">
      <header className="h-[44px] md:h-[50px] px-3 sm:px-4 lg:px-5 flex items-center justify-between gap-4 md:gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('active');
          }}
          className="text-base font-bold tracking-tight text-[#ecfdf5] whitespace-nowrap shrink-0 hover:text-[#a3e635] transition-colors"
        >
          🗿バリュー株同窓会
        </a>

        <nav
          aria-label="メインナビゲーション"
          className="hidden md:flex items-center gap-6 h-full"
        >
          {navItems.map((item) => {
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`relative h-full flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84cc16] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1c15] ${
                  isCurrent
                    ? 'text-[#bef264] font-semibold'
                    : 'text-[#8fb09f] hover:text-[#ecfdf5]'
                }`}
              >
                {item.label}
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#84cc16]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          {serverAvailable ? (
            <button
              type="button"
              onClick={onSync}
              disabled={isSyncing}
              aria-label={isSyncing ? '最新データを取得中' : '最新データ取得'}
              title="最新データ取得"
              className="inline-flex items-center justify-center p-1 text-[#8fb09f] hover:text-[#bef264] disabled:opacity-50 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#84cc16] rounded"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0a1610] bg-[#84cc16] hover:bg-[#a3e635] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#bef264]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV出力</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile navigation row */}
      <nav
        aria-label="モバイルナビゲーション"
        className="flex md:hidden items-center gap-4 px-3 border-t border-[#183024] overflow-x-auto h-[34px] bg-[#0b1812]"
      >
        {navItems.map((item) => {
          const isCurrent = activeTab === item.id;
          return (
            <button
              key={`m-${item.id}`}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative h-full flex items-center text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isCurrent
                  ? 'text-[#bef264] font-semibold'
                  : 'text-[#8fb09f] hover:text-[#ecfdf5]'
              }`}
            >
              {item.label}
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#84cc16]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
