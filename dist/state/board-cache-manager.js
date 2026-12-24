import { cloneBoard, createEmptyBoard, isValidPosition } from "./board-utils.js";
export class BoardCacheManager {
    constructor(state, engine, monitor) {
        this.state = state;
        this.engine = engine;
        this.monitor = monitor;
        this.cachedBoardState = null;
        this.cachedAppliedMoveIndex = null;
        this.cachedBoardTimeline = [];
        this.cachedMoveApplied = [];
        this.capturedCountsTimeline = [];
        /** 手数ごとのコウ禁手位置。index = 適用手数。null = 禁手なし。 */
        this.koPointTimeline = [];
    }
    // ============================================================
    // Public API
    // ============================================================
    /**
     * 盤面タイムラインを指定手数まで再構築し、結果を返す。
     * state は変更しない。内部キャッシュのみ更新する。
     */
    rebuildBoardFromMoves(limit) {
        var _a;
        const finalize = (_a = this.monitor) === null || _a === void 0 ? void 0 : _a.startRebuildProfiling(limit);
        this.cachedBoardTimeline = [];
        this.cachedMoveApplied = [];
        this.capturedCountsTimeline = [
            this.cloneCapturedCounts({ black: 0, white: 0 }),
        ];
        this.koPointTimeline = [null];
        const baseBoard = this.applyInitialSetup();
        this.cachedBoardTimeline[0] = baseBoard;
        const { board, newlyApplied } = this.ensureBoardForIndex(limit);
        const finalBoard = board !== null && board !== void 0 ? board : baseBoard;
        this.cachedBoardTimeline[limit] = finalBoard;
        this.cachedBoardState = finalBoard;
        this.cachedAppliedMoveIndex = limit;
        const history = this.buildHistoryFromCache(limit);
        const counts = this.pickCapturedCounts(limit);
        const turn = this.computeTurn(limit, this.state.numberStartIndex);
        finalize === null || finalize === void 0 ? void 0 : finalize(newlyApplied);
        return {
            board: cloneBoard(finalBoard),
            history,
            turn,
            counts: this.cloneCapturedCounts(counts),
            koPoint: this.pickKoPoint(limit),
            newlyApplied,
        };
    }
    /**
     * 指定手数の盤面へ移動する。state は変更しない。
     * キャッシュヒット時は ensureBoardForIndex で差分適用し、
     * キャッシュミス時は rebuildBoardFromMoves にフォールバックする。
     */
    setMoveIndex(index) {
        const clamped = Math.max(0, Math.min(index, this.state.sgfMoves.length));
        if (this.canUseCache()) {
            if (clamped === this.cachedAppliedMoveIndex &&
                this.cachedBoardState) {
                return this.buildResultFromCache(clamped, this.cachedBoardState);
            }
            const ensured = this.ensureBoardForIndex(clamped);
            if (ensured.board) {
                return this.buildResultFromCache(clamped, ensured.board);
            }
        }
        return this.rebuildBoardFromMoves(clamped);
    }
    /**
     * 履歴復元後にキャッシュを最小限再構築する。
     * 現在の state.board / state.capturedCounts を sgfIndex 地点として登録する。
     * sgfIndex より前のタイムラインは次回 setMoveIndex 時に遅延構築される。
     */
    rebuildCacheFromHistoryRestore(sgfIndex, numberStartIndex) {
        this.cachedBoardTimeline = [];
        this.cachedMoveApplied = [];
        this.capturedCountsTimeline = [];
        this.koPointTimeline = [];
        const boardSnapshot = cloneBoard(this.state.board);
        const countsSnapshot = this.cloneCapturedCounts(this.state.capturedCounts);
        // 履歴復元後の state.koPoint (HistoryManager が復元済み) をこの手数の
        // タイムライン値として登録する。
        const koSnapshot = this.state.koPoint
            ? { ...this.state.koPoint }
            : null;
        this.cachedBoardState = boardSnapshot;
        this.cachedAppliedMoveIndex = sgfIndex;
        this.cachedBoardTimeline[sgfIndex] = boardSnapshot;
        this.capturedCountsTimeline[sgfIndex] = countsSnapshot;
        this.koPointTimeline[sgfIndex] = koSnapshot;
        return {
            board: cloneBoard(boardSnapshot),
            history: [],
            turn: this.computeTurn(sgfIndex, numberStartIndex),
            counts: this.cloneCapturedCounts(countsSnapshot),
            koPoint: koSnapshot ? { ...koSnapshot } : null,
            newlyApplied: 0,
        };
    }
    /** キャッシュを完全に破棄する */
    invalidate() {
        this.cachedBoardState = null;
        this.cachedAppliedMoveIndex = null;
        this.cachedBoardTimeline = [];
        this.cachedMoveApplied = [];
        this.capturedCountsTimeline = [];
        this.koPointTimeline = [];
    }
    /** 現キャッシュが state.board と一致しているか */
    canUseCache() {
        if (this.cachedBoardState === null ||
            this.cachedAppliedMoveIndex === null ||
            !this.cachedBoardTimeline[this.cachedAppliedMoveIndex]) {
            return false;
        }
        return (this.boardsEqual(this.cachedBoardTimeline[this.cachedAppliedMoveIndex], this.cachedBoardState) && this.boardsEqual(this.state.board, this.cachedBoardState));
    }
    /** sgfMoves の末尾から指定の石位置を探す（編集用） */
    findLastMoveIndex(pos, color) {
        for (let i = this.state.sgfMoves.length - 1; i >= 0; i--) {
            const move = this.state.sgfMoves[i];
            if (move.col === pos.col &&
                move.row === pos.row &&
                move.color === color) {
                return i;
            }
        }
        return -1;
    }
    /** 内部タイムラインを新しい空配列に置き換える（resetToEmptyEditState 等で使用） */
    resetCapturedCountsTimeline() {
        const initial = this.cloneCapturedCounts({ black: 0, white: 0 });
        this.capturedCountsTimeline = [initial];
        this.koPointTimeline = [null];
        return initial;
    }
    /** 現 state.board から初期盤面（置石 + 問題図）を構築して返す */
    applyInitialSetup() {
        const size = this.state.boardSize;
        const board = createEmptyBoard(size);
        if (this.state.handicapPositions.length > 0) {
            this.state.handicapPositions.forEach((pos) => {
                if (isValidPosition(size, pos)) {
                    board[pos.row][pos.col] = 1;
                }
            });
        }
        if (this.state.problemDiagramSet) {
            this.state.problemDiagramBlack.forEach((pos) => {
                if (isValidPosition(size, pos)) {
                    board[pos.row][pos.col] = 1;
                }
            });
            this.state.problemDiagramWhite.forEach((pos) => {
                if (isValidPosition(size, pos)) {
                    board[pos.row][pos.col] = 2;
                }
            });
        }
        return board;
    }
    // ============================================================
    // Internal
    // ============================================================
    resolveBoardThroughCache(target) {
        if (!this.canUseCache()) {
            return null;
        }
        if (this.cachedAppliedMoveIndex === null) {
            return null;
        }
        if (target === this.cachedAppliedMoveIndex && this.cachedBoardState) {
            return this.cachedBoardState;
        }
        const { board } = this.ensureBoardForIndex(target);
        return board;
    }
    ensureBoardForIndex(target) {
        var _a, _b, _c;
        if (target < 0) {
            return { board: null, newlyApplied: 0 };
        }
        const nearest = this.findNearestCachedIndex(target);
        if (nearest === -1) {
            return { board: null, newlyApplied: 0 };
        }
        let board = this.cachedBoardTimeline[nearest];
        let counts = this.cloneCapturedCounts((_a = this.capturedCountsTimeline[nearest]) !== null && _a !== void 0 ? _a : { black: 0, white: 0 });
        let applied = 0;
        for (let index = nearest; index < target; index++) {
            const nextIndex = index + 1;
            const cached = this.cachedBoardTimeline[nextIndex];
            const cachedCounts = this.capturedCountsTimeline[nextIndex];
            if (cached && cachedCounts) {
                board = cached;
                counts = this.cloneCapturedCounts(cachedCounts);
                this.ensureKoPointTimelineAt(nextIndex, index);
                continue;
            }
            if (cached) {
                board = cached;
                this.capturedCountsTimeline[nextIndex] = counts;
                this.ensureKoPointTimelineAt(nextIndex, index);
                continue;
            }
            const move = this.state.sgfMoves[index];
            if (!move) {
                this.cachedBoardTimeline[nextIndex] = board;
                this.capturedCountsTimeline[nextIndex] = counts;
                this.ensureKoPointTimelineAt(nextIndex, index);
                this.cachedMoveApplied[index] = false;
                continue;
            }
            const workingBoard = cloneBoard(board);
            // 再生は「その手を打つ前」の koPoint (タイムライン[index]) で検証する。
            // state.koPoint は現在地 (未来の値かもしれない) なので使わない。
            const result = this.engine.playMove(this.state, move, move.color, workingBoard, (_b = this.koPointTimeline[index]) !== null && _b !== void 0 ? _b : null);
            if (!result) {
                this.cachedBoardTimeline[nextIndex] = board;
                this.capturedCountsTimeline[nextIndex] = counts;
                this.ensureKoPointTimelineAt(nextIndex, index);
                this.cachedMoveApplied[index] = false;
                continue;
            }
            board = result.board;
            counts = this.accumulateCapturedCounts(counts, move.color, result.captured);
            this.cachedBoardTimeline[nextIndex] = board;
            this.capturedCountsTimeline[nextIndex] = counts;
            this.koPointTimeline[nextIndex] = result.koPoint
                ? { ...result.koPoint }
                : null;
            this.cachedMoveApplied[index] = true;
            applied++;
        }
        return {
            board: (_c = this.cachedBoardTimeline[target]) !== null && _c !== void 0 ? _c : board,
            newlyApplied: applied,
        };
    }
    /** koPointTimeline[nextIndex] が未登録なら直前の値を引き継ぐ */
    ensureKoPointTimelineAt(nextIndex, prevIndex) {
        var _a;
        if (this.koPointTimeline[nextIndex] === undefined) {
            this.koPointTimeline[nextIndex] = (_a = this.koPointTimeline[prevIndex]) !== null && _a !== void 0 ? _a : null;
        }
    }
    findNearestCachedIndex(target) {
        for (let index = Math.min(target, this.cachedBoardTimeline.length - 1); index >= 0; index--) {
            if (this.cachedBoardTimeline[index]) {
                return index;
            }
        }
        return -1;
    }
    boardsEqual(a, b) {
        if (a.length !== b.length) {
            return false;
        }
        for (let row = 0; row < a.length; row++) {
            const rowA = a[row];
            const rowB = b[row];
            if (rowA.length !== rowB.length) {
                return false;
            }
            for (let col = 0; col < rowA.length; col++) {
                if (rowA[col] !== rowB[col]) {
                    return false;
                }
            }
        }
        return true;
    }
    buildHistoryFromCache(target) {
        const history = [];
        for (let i = 0; i < target; i++) {
            if (!this.cachedMoveApplied[i]) {
                continue;
            }
            const snapshot = this.cachedBoardTimeline[i];
            if (snapshot) {
                history.push(cloneBoard(snapshot));
            }
        }
        return history;
    }
    buildResultFromCache(target, board) {
        this.cachedBoardTimeline[target] = board;
        this.cachedBoardState = board;
        this.cachedAppliedMoveIndex = target;
        this.ensureKoPointTimelineAt(target, Math.max(0, target - 1));
        return {
            board: cloneBoard(board),
            history: this.buildHistoryFromCache(target),
            turn: this.computeTurn(target, this.state.numberStartIndex),
            counts: this.cloneCapturedCounts(this.pickCapturedCounts(target)),
            koPoint: this.pickKoPoint(target),
            newlyApplied: 0,
        };
    }
    pickCapturedCounts(target) {
        var _a, _b;
        return ((_b = (_a = this.capturedCountsTimeline[target]) !== null && _a !== void 0 ? _a : this.capturedCountsTimeline[this.capturedCountsTimeline.length - 1]) !== null && _b !== void 0 ? _b : { black: 0, white: 0 });
    }
    /** 該当手数時点のコウ禁手位置 (clone) を返す */
    pickKoPoint(target) {
        var _a;
        // null は「禁手なし」の正当な値のため ?? でフォールバックしては
        // いけない (undefined 判定で分岐する)。
        const picked = this.koPointTimeline[target] !== undefined
            ? this.koPointTimeline[target]
            : (_a = this.koPointTimeline[this.koPointTimeline.length - 1]) !== null && _a !== void 0 ? _a : null;
        return picked ? { ...picked } : null;
    }
    computeTurn(target, numberStartIndex) {
        return this.state.numberMode
            ? Math.max(0, target - numberStartIndex)
            : target;
    }
    accumulateCapturedCounts(previous, moveColor, captured) {
        if (!captured.length) {
            return previous;
        }
        const next = this.cloneCapturedCounts(previous);
        if (moveColor === 1) {
            next.white += captured.length;
        }
        else {
            next.black += captured.length;
        }
        return next;
    }
    cloneCapturedCounts(counts) {
        return { black: counts.black, white: counts.white };
    }
}
//# sourceMappingURL=board-cache-manager.js.map