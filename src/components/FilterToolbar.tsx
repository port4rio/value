import { useEffect, useRef, useState } from 'react';
import { Download, LayoutGrid, Search, Table2, X } from 'lucide-react';

export type ViewMode = 'table' | 'card';

interface FilterToolbarProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  shownCount: number;
  totalCount: number;
  lastUpdatedAt: string;
  onExportCsv: () => void;
}

export function FilterToolbar({
  viewMode,
  onChangeViewMode,
  searchQuery,
  onChangeSearchQuery,
  shownCount,
  totalCount,
  lastUpdatedAt,
  onExportCsv,
}: FilterToolbarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const updatedTimeLabel = lastUpdatedAt
    ? new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastUpdatedAt))
    : '-';

  useEffect(() => {
    if (!searchOpen) return;
    const isMobile = window.innerWidth < 640;
    const el = isMobile ? mobileInputRef.current : desktopInputRef.current;
    el?.focus();
  }, [searchOpen]);

  const isExpanded = searchOpen || searchQuery.trim().length > 0;

  return (
    <div className="shrink-0 bg-[#0f2018] border-b border-[#1d392c]">
      <section
        aria-label="表示切替ツールバー"
        className="px-3 sm:px-4 lg:px-5 h-[38px] flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div
            role="group"
            aria-label="表示形式"
            className="inline-flex items-center p-0.5 bg-[#09140f] border border-[#234334] rounded-md shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#1b3a2b] text-[#bef264]'
                  : 'text-[#8fb09f] hover:text-[#ecfdf5]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>表</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('card')}
              aria-pressed={viewMode === 'card'}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'card'
                  ? 'bg-[#1b3a2b] text-[#bef264]'
                  : 'text-[#8fb09f] hover:text-[#ecfdf5]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>カード</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-expanded={isExpanded}
            aria-label="キーワード検索を開く"
            title="コード・銘柄名・AI診断内容から検索"
            className={`inline-flex items-center justify-center w-7 h-7 rounded-md border transition-colors shrink-0 cursor-pointer ${
              isExpanded
                ? 'bg-[#1b3a2b] border-[#386b51] text-[#bef264]'
                : 'bg-[#09140f] border-[#234334] text-[#8fb09f] hover:text-[#ecfdf5] hover:border-[#2e5a45]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {isExpanded && (
            <div className="hidden sm:flex items-center relative w-64 md:w-72">
              <input
                ref={desktopInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder="コード・銘柄名・AI診断内容で検索"
                aria-label="コード・銘柄名・AI診断内容で検索"
                className="w-full h-7 pl-2.5 pr-7 text-xs bg-[#09140f] border border-[#2d5843] rounded-md text-[#e6efe9] placeholder:text-[#638474] focus:outline-none focus:border-[#84cc16]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearchQuery('')}
                  aria-label="検索をクリア"
                  className="absolute right-1.5 p-0.5 text-[#8fb09f] hover:text-[#f8fafc] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs text-[#8fb09f] shrink-0">
          <span className="font-mono tabular-nums whitespace-nowrap">
            <span className="hidden sm:inline">表示 </span>
            <strong className="text-[#ecfdf5]">{shownCount}</strong>
            <span className="hidden sm:inline"> / {totalCount}社</span>
            <span className="sm:hidden">社</span>
          </span>
          <span className="font-mono tabular-nums text-[#a7c4b5] whitespace-nowrap">
            {updatedTimeLabel}
          </span>
          <button
            type="button"
            onClick={onExportCsv}
            title="CSVダウンロード"
            className="inline-flex items-center gap-1 h-7 px-2 sm:px-2.5 text-[11px] sm:text-xs font-medium text-[#d3e2d9] bg-[#13281e] border border-[#254737] rounded hover:bg-[#1a3729] hover:text-[#ecfdf5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>CSV</span>
          </button>
        </div>
      </section>

      {isExpanded && (
        <div className="sm:hidden px-3 pb-2 pt-0.5 flex items-center gap-1.5">
          <div className="relative flex-1">
            <input
              ref={mobileInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="コード・銘柄名・AI診断内容で検索"
              aria-label="キーワード検索"
              className="w-full h-8 pl-2.5 pr-7 text-xs bg-[#09140f] border border-[#2d5843] rounded-md text-[#e6efe9] placeholder:text-[#638474] focus:outline-none focus:border-[#84cc16]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearchQuery('')}
                aria-label="検索をクリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#8fb09f] hover:text-[#f8fafc] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onChangeSearchQuery('');
              setSearchOpen(false);
            }}
            aria-label="検索バーを閉じる"
            className="h-8 px-2 text-xs text-[#8fb09f] hover:text-[#f8fafc] bg-[#09140f] border border-[#234334] rounded-md shrink-0 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      )}
    </div>
  );
}
