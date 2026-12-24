import { DEFAULT_CONFIG } from '../../dist/types.js';
import { GameStore } from '../../dist/state/game-store.js';
import { GoEngine } from '../../dist/go-engine.js';
import { HistoryManager } from '../../dist/history-manager.js';

const createBoard = (size) =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => 0));

const createState = (overrides = {}) => ({
  boardSize: 9,
  board: createBoard(9),
  mode: 'alt',
  eraseMode: false,
  history: [],
  turn: 0,
  sgfMoves: [],
  numberMode: false,
  startColor: 1,
  sgfIndex: 0,
  numberStartIndex: 0,
  komi: DEFAULT_CONFIG.DEFAULT_KOMI,
  handicapStones: 0,
  handicapPositions: [],
  answerMode: 'black',
  problemDiagramSet: false,
  problemDiagramBlack: [],
  problemDiagramWhite: [],
  sgfLoadedFromExternal: false,
  capturedCounts: { black: 0, white: 0 },
  markers: [],
  markerMode: false,
  activeMarkerKind: null,
  rootMarkers: [],
  nodeMarkers: [],
  koPoint: null,
  ...overrides,
});

/**
 * 9路盤の劫 (コウ) の形:
 *
 *        col: 3  4  5  6
 *   row2:       B  W
 *   row3:    B (W0) K W    K=(5,3) が黒の劫取り点
 *   row4:       B  W        W0=(4,3) が取られる白石
 *
 * 黒が K に打つと W0 を1子取って koPoint=(4,3) が発生する。
 * K の他の隣接点は全て白 (6,3),(5,2),(5,4) のため取り返しは劫で禁手。
 *
 * @param options.includeCapturedStone true なら W0 も初期配置に含める
 *   (黒番開始のテスト用)。false なら白が W0 を着手してから劫にする
 *   (白番開始のテスト用)。
 */
const setupKoShape = (state, { includeCapturedStone = false } = {}) => {
  const black = [
    { col: 3, row: 3 },
    { col: 4, row: 2 },
    { col: 4, row: 4 },
  ];
  const white = [
    { col: 6, row: 3 },
    { col: 5, row: 2 },
    { col: 5, row: 4 },
  ];
  if (includeCapturedStone) {
    white.push({ col: 4, row: 3 });
  }
  black.forEach((pos) => { state.board[pos.row][pos.col] = 1; });
  white.forEach((pos) => { state.board[pos.row][pos.col] = 2; });
};

const KO_CAPTURE = { col: 5, row: 3 }; // 黒の劫取り点 K
const KO_POINT = { col: 4, row: 3 };  // 取られた後の禁手位置

describe('koPoint ライフサイクル (タイムライン管理)', () => {
  let engine, state, history, store;

  beforeEach(() => {
    engine = new GoEngine();
    history = new HistoryManager();
    state = createState();
    store = new GameStore(state, engine, history);
  });

  describe('解答モードでの劫 (白番開始)', () => {
    beforeEach(() => {
      setupKoShape(state);
      // 白先の問題: 白が W0=(4,3) を打つ → 黒が劫で取る、という流れ
      store.setAnswerMode('white');
      store.setProblemDiagram();
      store.enterSolveMode();
    });

    test('劫取りで koPoint が設定され、即時取り返しは拒否される', () => {
      // 白: W0 を打つ (1息のみだが着手としては合法)
      expect(store.tryMove(KO_POINT)).toBe(true);
      // 黒: K で1子取り → ko 発生
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      // 白: (4,3) への即時取り返しは禁手
      expect(store.tryMove(KO_POINT)).toBe(false);
      // 白は別の点なら打てる
      expect(store.tryMove({ col: 0, row: 0 })).toBe(true);
    });

    test('手順を戻すと koPoint がその時点の値へ更新される (stale 解消)', () => {
      expect(store.tryMove(KO_POINT)).toBe(true);   // 白 W0
      expect(store.tryMove(KO_CAPTURE)).toBe(true); // 黒 劫取り
      expect(state.koPoint).toEqual(KO_POINT);
      // 白: (4,3) への即時取り返しは禁手
      expect(store.tryMove(KO_POINT)).toBe(false);
      // 白が別の点に打つと禁手は解ける (simple ko は即時取り返しのみ禁止)
      expect(store.tryMove({ col: 0, row: 0 })).toBe(true);
      expect(state.koPoint).toBeNull();

      // 1手戻る (白の応手直前 = 黒の劫取り直後) → 再び禁手あり
      store.setMoveIndex(2);
      expect(state.koPoint).toEqual(KO_POINT);

      // 2手戻る (黒の劫取りの前) → 劫なし
      store.setMoveIndex(1);
      expect(state.koPoint).toBeNull();

      // 先頭へ戻った状態で W0 を打ち直せる (旧バグは stale な koPoint に
      // より合法手が黙って拒否された)
      store.setMoveIndex(0);
      expect(state.koPoint).toBeNull();
      expect(store.tryMove(KO_POINT)).toBe(true);
    });

    test('手順を進め直すと劫が再現される (再生の整合)', () => {
      expect(store.tryMove(KO_POINT)).toBe(true);
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      store.setMoveIndex(0);
      expect(state.koPoint).toBeNull();
      store.setMoveIndex(2);
      expect(state.koPoint).toEqual(KO_POINT);

      // その時点で白の取り返しは依然として禁手
      expect(store.tryMove(KO_POINT)).toBe(false);
    });
  });

  describe('モード遷移でのクリア (黒番開始)', () => {
    test('解答モードで劫を作って編集へ戻ると koPoint は null', () => {
      setupKoShape(state, { includeCapturedStone: true });
      store.setProblemDiagram();
      store.enterSolveMode();

      // 黒が直接 K で1子取り → ko 発生
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      // 解答モードから編集へ戻る → クリア
      store.exitSolveModeForEditing();
      expect(state.koPoint).toBeNull();
    });

    test('enterSolveMode は koPoint をクリアする', () => {
      setupKoShape(state, { includeCapturedStone: true });
      state.koPoint = { ...KO_POINT };
      store.enterSolveMode();
      expect(state.koPoint).toBeNull();
    });

    test('restoreProblemDiagram は koPoint をクリアする', () => {
      setupKoShape(state, { includeCapturedStone: true });
      store.setProblemDiagram();
      store.enterSolveMode();
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      store.restoreProblemDiagram();
      expect(state.koPoint).toBeNull();
    });

    test('編集モードの直接編集 (directPlace/directRemove) は koPoint をクリアする', () => {
      setupKoShape(state, { includeCapturedStone: true });
      store.setProblemDiagram();
      store.enterSolveMode();
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      // 編集へ戻って石を直接いじる
      store.exitSolveModeForEditing();
      expect(state.koPoint).toBeNull();
      state.koPoint = { ...KO_POINT }; // 説明用に汚す

      expect(store.directPlace({ col: 0, row: 0 }, 1)).toBe(true);
      expect(state.koPoint).toBeNull();

      state.koPoint = { ...KO_POINT };
      expect(store.directRemove({ col: 0, row: 0 })).toBe(true);
      expect(state.koPoint).toBeNull();
    });
  });

  describe('履歴スナップショット', () => {
    test('履歴復元で koPoint が復元される', () => {
      setupKoShape(state);
      store.setAnswerMode('white');
      store.setProblemDiagram();
      store.enterSolveMode();
      expect(store.tryMove(KO_POINT)).toBe(true);
      expect(store.tryMove(KO_CAPTURE)).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);

      // 劫の有効な状態を履歴に保存してから、状態を進める
      history.save('劫の状態', state);
      store.setMoveIndex(0);
      expect(state.koPoint).toBeNull();

      expect(store.undo()).toBe(true);
      expect(state.koPoint).toEqual(KO_POINT);
    });
  });

  describe('盤面再生での ko 上書き (GoEngine)', () => {
    test('koPointOverride 指定時は state.koPoint を読み書きしない', () => {
      setupKoShape(state, { includeCapturedStone: true });
      state.koPoint = null;

      // override で「劫あり」として再生すると、劫位置への着手は拒否される
      const result1 = engine.playMove(
        state,
        { col: 4, row: 3 },
        2,
        undefined,
        { col: 4, row: 3 }
      );
      expect(result1).toBeNull();
      // state.koPoint は読まれただけで変更されていない
      expect(state.koPoint).toBeNull();

      // override=null (禁手なし) なら置ける。state.koPoint への書込もない
      const result2 = engine.playMove(
        state,
        { col: 0, row: 0 },
        1,
        undefined,
        null
      );
      expect(result2).not.toBeNull();
      expect(state.koPoint).toBeNull();

      // override なし (従来動作) なら state.koPoint に反映される
      const result3 = engine.playMove(state, KO_CAPTURE, 1);
      expect(result3).not.toBeNull();
      expect(state.koPoint).toEqual(KO_POINT);
    });
  });
});
