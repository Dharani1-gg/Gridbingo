import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Eraser, Lock, Send } from 'lucide-react';
import type { PrivatePlayerState, PublicRoomState } from '../shared/types';
import { PixelAvatar } from './PixelAvatar';

interface BoardSetupViewProps {
  room: PublicRoomState;
  privateState: PrivatePlayerState | null;
  myUid: string;
  onSubmitBoard: (board: number[]) => Promise<void>;
}

export function BoardSetupView({ room, privateState, myUid, onSubmitBoard }: BoardSetupViewProps) {
  const N = room.gridSize;
  const totalCells = N * N;
  const isLocked = Boolean(privateState?.boardSubmitted);

  const [cells, setCells] = useState<string[]>(() => {
    if (privateState?.boardSubmitted && privateState.board.length === totalCells) {
      return privateState.board.map(String);
    }
    return new Array(totalCells).fill('');
  });
  const [selectedCell, setSelectedCell] = useState<number | null>(0);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const displayedCells =
    isLocked && privateState?.board.length === totalCells
      ? privateState.board.map(String)
      : cells;

  const analysis = useMemo(() => {
    const counts = new Map<number, number[]>();
    const invalidIndices = new Set<number>();
    const duplicateIndices = new Set<number>();
    const duplicateNumbers = new Set<number>();
    const outOfRangeNumbers = new Set<number>();
    const usedNumbers = new Set<number>();

    displayedCells.forEach((raw, idx) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      const num = Number(trimmed);
      if (!Number.isInteger(num) || num < 1 || num > totalCells) {
        invalidIndices.add(idx);
        outOfRangeNumbers.add(num);
        return;
      }
      usedNumbers.add(num);
      const list = counts.get(num) ?? [];
      list.push(idx);
      counts.set(num, list);
    });

    for (const [num, indices] of counts.entries()) {
      if (indices.length > 1) {
        duplicateNumbers.add(num);
        indices.forEach((idx) => duplicateIndices.add(idx));
      }
    }

    const missingNumbers: number[] = [];
    for (let n = 1; n <= totalCells; n++) {
      if (!usedNumbers.has(n)) missingNumbers.push(n);
    }

    const validCount = usedNumbers.size;
    const isValid =
      invalidIndices.size === 0 &&
      duplicateIndices.size === 0 &&
      missingNumbers.length === 0 &&
      validCount === totalCells;

    return {
      invalidIndices,
      duplicateIndices,
      duplicateNumbers: Array.from(duplicateNumbers).sort((a, b) => a - b),
      outOfRangeNumbers: Array.from(outOfRangeNumbers),
      missingNumbers,
      validCount,
      isValid,
    };
  }, [displayedCells, totalCells]);

  const handleCellChange = (idx: number, raw: string) => {
    if (isLocked) return;
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 3);
    setCells((prev) => {
      const next = [...prev];
      next[idx] = digitsOnly;
      return next;
    });
    setServerError(null);
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isLocked) return;
    const row = Math.floor(idx / N);
    const col = idx % N;
    let targetIdx: number | null = null;

    if (e.key === 'ArrowRight') targetIdx = col + 1 < N ? idx + 1 : idx;
    else if (e.key === 'ArrowLeft') targetIdx = col - 1 >= 0 ? idx - 1 : idx;
    else if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      targetIdx = row + 1 < N ? idx + N : (idx + 1) % totalCells;
    } else if (e.key === 'ArrowUp') {
      targetIdx = row - 1 >= 0 ? idx - N : idx;
    }

    if (targetIdx !== null && targetIdx !== idx) {
      inputRefs.current[targetIdx]?.focus();
      setSelectedCell(targetIdx);
    }
  };

  const handlePickFromMissing = (num: number) => {
    if (isLocked) return;
    const targetIdx =
      selectedCell !== null && !cells[selectedCell]?.trim()
        ? selectedCell
        : cells.findIndex((c) => !c.trim());
    if (targetIdx < 0) return;

    const next = [...cells];
    next[targetIdx] = String(num);
    setCells(next);
    setServerError(null);

    const nextEmpty = next.findIndex((c, i) => i > targetIdx && !c.trim());
    const fallbackEmpty = next.findIndex((c) => !c.trim());
    const focusIdx = nextEmpty >= 0 ? nextEmpty : fallbackEmpty;
    if (focusIdx >= 0) {
      setSelectedCell(focusIdx);
    }
  };

  const handleClear = () => {
    if (isLocked) return;
    setCells(new Array(totalCells).fill(''));
    setServerError(null);
    setSelectedCell(0);
    inputRefs.current[0]?.focus();
  };

  const handleSubmit = async () => {
    if (!analysis.isValid || isLocked) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const numericBoard = cells.map((c) => Number(c.trim()));
      await onSubmitBoard(numericBoard);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to submit board.');
    } finally {
      setSubmitting(false);
    }
  };

  const submittedCount = room.players.filter((p) => p.boardSubmitted).length;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <section className="arcade-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#FF7A00]">
            MANUAL BOARD CREATION · LOCKED WORD: {room.word} ({N}×{N})
          </p>
          <h1 className="font-pixel text-2xl sm:text-3xl font-bold text-[#1C1917]">
            {isLocked ? 'Your Secret Board is Locked!' : `Place Numbers 1 to ${totalCells}`}
          </h1>
          <p className="text-sm text-stone-600">
            {isLocked
              ? 'Waiting for the remaining players to finish building their secret grids.'
              : 'Every player chooses their own layout manually. Your board stays 100% private.'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right font-mono-num">
            <p className="text-xs text-stone-500 font-semibold">BOARDS READY</p>
            <p className="font-pixel text-2xl font-bold text-[#10B981]">
              {submittedCount} / {room.players.length}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Grid Builder */}
        <section className="lg:col-span-8 arcade-card rounded-3xl p-4 sm:p-6 space-y-5">
          {/* Validation Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E7DFC8]">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {isLocked ? (
                <>
                  <Lock className="w-4 h-4 text-[#10B981]" />
                  <span className="text-[#10B981]">Board confirmed and locked for match</span>
                </>
              ) : analysis.isValid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  <span className="text-[#10B981]">All {totalCells} numbers valid — ready to submit!</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-[#FF7A00]" />
                  <span className="text-stone-700 font-mono-num">
                    {analysis.validCount} / {totalCells} unique numbers placed
                  </span>
                </>
              )}
            </div>

            {!isLocked && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-[#E7DFC8] hover:border-[#292524] text-xs font-bold text-stone-700 bg-[#FFFBF2] cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear Board
                </button>
                <button
                  type="button"
                  disabled={!analysis.isValid || submitting}
                  onClick={() => void handleSubmit()}
                  className="arcade-btn bg-[#10B981] text-white font-bold px-5 py-2 rounded-xl text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? 'Locking...' : 'Submit Board'}
                </button>
              </div>
            )}
          </div>

          {/* Specific Errors */}
          {(serverError || analysis.duplicateNumbers.length > 0 || analysis.outOfRangeNumbers.length > 0) && (
            <div className="rounded-2xl bg-[#FF5A5F]/10 border border-[#FF5A5F] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#B91C1C] space-y-1">
              {serverError && <p>{serverError}</p>}
              {analysis.duplicateNumbers.length > 0 && (
                <p>Duplicate number(s): {analysis.duplicateNumbers.join(', ')}</p>
              )}
              {analysis.outOfRangeNumbers.length > 0 && (
                <p>Out-of-range value(s) — only 1 to {totalCells} allowed.</p>
              )}
            </div>
          )}

          {/* Manual Number Grid */}
          <div
            className="grid gap-1.5 sm:gap-2 mx-auto max-w-[560px]"
            style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}
          >
            {displayedCells.map((val, idx) => {
              const hasError = analysis.invalidIndices.has(idx) || analysis.duplicateIndices.has(idx);
              const isSelected = selectedCell === idx && !isLocked;
              const compactText =
                N >= 9 ? 'text-xs sm:text-sm' : N >= 7 ? 'text-sm sm:text-base' : 'text-base sm:text-xl';

              return (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  disabled={isLocked}
                  value={val}
                  onFocus={() => setSelectedCell(idx)}
                  onChange={(e) => handleCellChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  aria-label={`Grid cell ${idx + 1}`}
                  placeholder="·"
                  className={`aspect-square w-full text-center font-mono-num font-bold rounded-xl border-2 outline-none transition-colors ${compactText} ${
                    isLocked
                      ? 'bg-[#FAF5E8] border-[#292524] text-[#1C1917] cursor-not-allowed'
                      : hasError
                        ? 'bg-[#FF5A5F]/15 border-[#FF5A5F] text-[#B91C1C]'
                        : isSelected
                          ? 'bg-[#FFB800]/20 border-[#292524] text-[#1C1917]'
                          : val.trim()
                            ? 'bg-white border-[#292524] text-[#1C1917]'
                            : 'bg-[#FFFBF2] border-[#E7DFC8] text-stone-400 focus:border-[#292524]'
                  }`}
                />
              );
            })}
          </div>

          {/* Manual Placement Helper: Click a remaining number to insert into selected cell */}
          {!isLocked && analysis.missingNumbers.length > 0 && (
            <div className="pt-3 border-t border-[#E7DFC8] space-y-2">
              <p className="text-xs font-semibold text-stone-500">
                Remaining numbers ({analysis.missingNumbers.length}) — type into cells or tap a number to place it into
                the highlighted cell:
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto py-1">
                {analysis.missingNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handlePickFromMissing(num)}
                    className="min-w-[34px] h-8 px-2 rounded-lg border border-[#E7DFC8] hover:border-[#292524] hover:bg-[#FFB800]/25 bg-[#FFFBF2] font-mono-num text-xs font-bold text-[#1C1917] cursor-pointer"
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right: Players Board Status */}
        <aside className="lg:col-span-4 arcade-card rounded-3xl p-5 space-y-4">
          <div>
            <h2 className="font-pixel text-xl font-bold text-[#1C1917]">Player Readiness</h2>
            <p className="text-xs text-stone-500">Match starts automatically once every player submits.</p>
          </div>
          <div className="space-y-2.5">
            {room.players.map((p) => (
              <div
                key={p.uid}
                className="arcade-card-soft rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PixelAvatar avatarId={p.avatarId} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1C1917] truncate">
                      {p.username}
                      {p.uid === myUid ? ' (You)' : ''}
                    </p>
                    <p className="text-xs text-stone-500">{p.online ? 'Online' : 'Offline'}</p>
                  </div>
                </div>
                <span
                  className={`text-xs font-bold whitespace-nowrap ${
                    p.boardSubmitted ? 'text-[#10B981]' : 'text-[#FF7A00]'
                  }`}
                >
                  {p.boardSubmitted ? 'Locked' : 'Filling...'}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
