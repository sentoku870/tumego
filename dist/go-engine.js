import { cloneBoard, isValidPosition } from './state/board-utils.js';
/**
 * Pure go board logic. All state mutations are delegated to {@link GameStore}.
 *
 * コウ (simple ko) 判定の状態は {@link GameState.koPoint} で管理する。
 * エンジンのインスタンス状態にはしないことで、同一エンジンを複数のゲームで
 * 共有しても禁手判定が漏れない（2026-08-12 修正）。
 */
export class GoEngine {
    /**
     * 着手を適用する。
     *
     * @param boardOverride 盤面を上書き指定する場合 (再生用の作業盤など)。
     * @param koPointOverride コウ禁手位置を上書き指定する場合。
     *   指定時 (null を含む) は state.koPoint を読み書きせず、この値で判定する。
     *   盤面タイムライン再生 (BoardCacheManager) が「該当手数時点の
     *   コウ禁手」で再生するために使用する。
     */
    playMove(state, pos, color, boardOverride, koPointOverride) {
        const board = boardOverride !== null && boardOverride !== void 0 ? boardOverride : cloneBoard(state.board);
        const koPoint = koPointOverride !== undefined ? koPointOverride : state.koPoint;
        const applied = this.tryApplyMove(board, state.boardSize, pos, color, koPoint);
        if (!applied) {
            return null;
        }
        if (koPointOverride === undefined) {
            state.koPoint = applied.koPoint;
        }
        return { board, koPoint: applied.koPoint, captured: applied.captured };
    }
    generateHandicapPositions(boardSize, stones) {
        const patterns = this.getHandicapPatterns(boardSize);
        if (!patterns) {
            return [];
        }
        const positions = patterns[stones];
        if (!positions) {
            return [];
        }
        return positions.map(pos => ({ ...pos }));
    }
    tryApplyMove(board, boardSize, pos, color, koPoint) {
        if (!isValidPosition(boardSize, pos) || board[pos.row][pos.col] !== 0) {
            return null;
        }
        // Simple ko: if the position matches the current ko point, the move is illegal.
        if (koPoint && this.positionsEqual(koPoint, pos)) {
            return null;
        }
        board[pos.row][pos.col] = color;
        const opponent = (3 - color);
        const captured = [];
        // Capture any opponent groups with zero liberties after the placement.
        for (const neighbor of this.getNeighbors(pos, boardSize)) {
            if (board[neighbor.row][neighbor.col] !== opponent) {
                continue;
            }
            const group = this.getGroup(board, neighbor, boardSize);
            if (group.libs === 0) {
                captured.push(...group.stones);
            }
        }
        if (captured.length > 0) {
            this.removeStones(board, captured);
        }
        // Suicide check for the newly placed stone's group after captures.
        const selfGroup = this.getGroup(board, pos, boardSize);
        if (selfGroup.libs === 0) {
            // Illegal suicide; no state updates.
            return null;
        }
        // Determine ko: a ko is only marked when a single opponent stone is
        // captured and the just-placed stone forms a single-stone group with
        // exactly one liberty (the captured point). When the capturing group
        // has multiple stones (e.g. the new stone merges into an existing
        // friendly group), a 1-stone / 1-liberty capture is a legitimate
        // snapback-style recapture scenario and must not be marked as ko.
        const newKoPoint = captured.length === 1 &&
            selfGroup.libs === 1 &&
            selfGroup.stones.length === 1
            ? captured[0]
            : null;
        return { board, koPoint: newKoPoint, captured };
    }
    removeStones(board, stones) {
        stones.forEach(stone => {
            board[stone.row][stone.col] = 0;
        });
    }
    getGroup(board, pos, boardSize) {
        const color = board[pos.row][pos.col];
        const visited = new Set();
        const stones = [];
        const stack = [pos];
        while (stack.length > 0) {
            const current = stack.pop();
            if (!current)
                break; // unreachable: guarded by stack.length > 0
            const key = `${current.col},${current.row}`;
            if (visited.has(key))
                continue;
            visited.add(key);
            stones.push(current);
            this.getNeighbors(current, boardSize)
                .filter(neighbor => board[neighbor.row][neighbor.col] === color)
                .forEach(neighbor => stack.push(neighbor));
        }
        return { stones, libs: this.getGroupLiberties(board, stones, boardSize).length };
    }
    getGroupLiberties(board, stones, boardSize) {
        const liberties = new Set();
        for (const stone of stones) {
            this.getNeighbors(stone, boardSize)
                .filter(neighbor => board[neighbor.row][neighbor.col] === 0)
                .forEach(liberty => liberties.add(`${liberty.col},${liberty.row}`));
        }
        return Array.from(liberties).map(key => {
            const [col, row] = key.split(',').map(Number);
            return { col, row };
        });
    }
    getNeighbors(pos, boardSize) {
        return [
            { col: pos.col - 1, row: pos.row },
            { col: pos.col + 1, row: pos.row },
            { col: pos.col, row: pos.row - 1 },
            { col: pos.col, row: pos.row + 1 }
        ].filter(neighbor => isValidPosition(boardSize, neighbor));
    }
    positionsEqual(a, b) {
        return a.col === b.col && a.row === b.row;
    }
    getHandicapPatterns(boardSize) {
        if (boardSize === 19) {
            const stars = this.createStarPoints(9, 3, 15);
            return {
                2: [stars.topRight, stars.bottomLeft],
                3: [stars.topRight, stars.bottomLeft, stars.bottomRight],
                4: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft],
                5: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.center],
                6: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide],
                7: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.center],
                8: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide],
                9: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide, stars.center]
            };
        }
        if (boardSize === 13) {
            const stars = this.createStarPoints(6, 3, 9);
            return {
                2: [stars.topRight, stars.bottomLeft],
                3: [stars.topRight, stars.bottomLeft, stars.bottomRight],
                4: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft],
                5: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.center],
                6: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide],
                7: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.center],
                8: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide],
                9: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide, stars.center]
            };
        }
        if (boardSize === 9) {
            const stars = this.createStarPoints(4, 2, 6);
            return {
                2: [stars.topRight, stars.bottomLeft],
                3: [stars.topRight, stars.bottomLeft, stars.bottomRight],
                4: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft],
                5: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.center],
                6: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide],
                7: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.center],
                8: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide],
                9: [stars.topRight, stars.topLeft, stars.bottomRight, stars.bottomLeft, stars.leftSide, stars.rightSide, stars.topSide, stars.bottomSide, stars.center]
            };
        }
        return null;
    }
    createStarPoints(center, near, far) {
        return {
            topRight: { col: far, row: near },
            topLeft: { col: near, row: near },
            bottomRight: { col: far, row: far },
            bottomLeft: { col: near, row: far },
            center: { col: center, row: center },
            leftSide: { col: near, row: center },
            rightSide: { col: far, row: center },
            topSide: { col: center, row: near },
            bottomSide: { col: center, row: far }
        };
    }
}
//# sourceMappingURL=go-engine.js.map